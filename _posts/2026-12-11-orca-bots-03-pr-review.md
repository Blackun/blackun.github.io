---
layout: post
title: "[Orca Bots 시리즈 ③] Pull request review 봇 — 리뷰 요청마다 위험 변경·누락 테스트 짚어내기"
date: 2026-12-11 00:00:00 +0900
category: AI
tags: [Orca-Bots-시리즈, Orca, ClaudeCode, CodeReview, SpringBoot]
---

> **📌 Orca Bots 시리즈**
> - ① [CI failures 봇 — 깨진 빌드가 일시적 오류인지 진짜 버그인지 가려내기](https://blackun.github.io/2026/12/08/orca-bots-01-ci-failures/) (완료)
> - ② [Security check 봇 — PR 머지마다 시크릿 유출·인증 누락·인젝션 자동 감시하기](https://blackun.github.io/2026/12/10/orca-bots-02-security-check/) (완료)
> - ③ **Pull request review 봇 — 리뷰 요청마다 위험 변경·누락 테스트 짚어내기 (현재 글)**
> - ④ [Docs upkeep · Release notes 봇 — 머지된 PR과 어긋난 문서를 자동 탐지하고 릴리스 노트 초안 뽑기](https://blackun.github.io/2026/12/14/orca-bots-04-docs-upkeep-and-release-notes/) (완료)
> - ⑤ [Deploy watch · Webhook 봇 — 배포 직후 장애·포함 PR 요약과 웹훅 보안 챙기기](https://blackun.github.io/2026/12/15/orca-bots-05-deploy-watch-and-webhook/) (완료)
> - ⑥ [Daily standup notes · Linear 이슈 트리아지 봇 — 워크트리·PR·이슈 활동을 자동 요약하고 중복 이슈 분류하기](https://blackun.github.io/2026/12/16/orca-bots-06-daily-standup-and-linear-triage/) (완료)
> - ⑦ [Dependency updates · Backlog cleanup 봇 — 취약점 패키지 PR을 자동 분류하고 오래된 이슈·중복 티켓 정리하기](https://blackun.github.io/2026/12/17/orca-bots-07-dependency-updates-and-backlog-cleanup/) (완료)
> - ⑧ [Replies you owe · Email digest 봇 — 퇴근 전 밀린 Slack·Linear 답장과 답장 필요한 이메일만 골라내기](https://blackun.github.io/2026/12/22/orca-bots-08-replies-you-owe-and-email-digest/) (완료)

---

PR 리뷰 요청이 쌓이기 시작하면 가장 먼저 피곤해지는 부분은 "이 변경이 어디를 건드렸는지" 파악하는 초반 10분입니다. 테스트가 빠진 메서드나 재시도·트랜잭션 예외 처리가 비어 있는 줄을 찾는 데 시간을 쓰고 나면, 정작 비즈니스 로직의 타당성을 볼 에너지가 남지 않곤 합니다.

이번 글에서는 Orca Bots 24개 템플릿 중 **`Pull request review`** 봇을 붙여서, 내 리뷰가 요청된 PR마다 위험 변경과 누락된 테스트를 **파일·라인 단위**로 먼저 추려 받고 내가 고른 지적만 GitHub에 올리는 흐름을 정리합니다.

---

### 1. Pull request review 봇의 실제 동작 흐름

Orca 공식 문서([Bot use cases](https://orca.dev/docs/bots/use-cases)) 기준 `Pull request review` 템플릿은 **GitHub 커넥터**만 연결하면 바로 쓸 수 있습니다.

1. **트리거 조건**: 내가 지정한 저장소에서 누군가 내 GitHub 계정에 **리뷰를 요청(Review requested)** 할 때 자동 실행됩니다.
2. **초안 분석**: 봇이 PR의 변경 diff를 읽고, 위험한 변경점과 빠진 테스트를 **파일·라인 기준**으로 정리해 봇 채팅에 보고합니다.
   - 공식 문서 예시: `#4121: the retry counter is never reset, so a second outage stops retries.`
3. **사람 승인 후 게시**: 봇이 찾은 내용을 곧바로 GitHub PR에 달지 않습니다. 내가 채팅에서 "1번, 3번만 코멘트로 올려줘"라고 고르면 그때 내 GitHub 계정 권한으로 코멘트를 게시합니다.

---

### 2. 왜 "자동 코멘트"가 아니라 "초안 보고"가 기본값일까?

AI 코드 리뷰 도구를 팀에 도입할 때 가장 반발이 큰 지점은 **노이즈 코멘트 도배**입니다. 사소한 스타일 지적이나 맥락을 오해한 코멘트가 내 이름으로 PR에 자동으로 달리면 리뷰 신뢰도가 순식간에 떨어집니다.

Orca Bots는 공식 규칙([Bot security](https://orca.dev/docs/bots/security))상 다음 두 가지를 기본 경계로 둡니다.

- **코멘트 게시 전 사용자 확인**: 봇 채팅에 먼저 결과를 올리고, 사용자가 지정한 항목만 GitHub에 게시합니다.
- **Approve · Request changes · Merge 금지**: PR 승인, 변경 요청, 머지는 **사용자가 명시적으로 요청했을 때만** 실행하도록 제한됩니다.

게다가 남이 올린 PR 코드와 본문을 읽는 작업은 외부 입력(프롬프트 인젝션 가능성)을 다루는 셈이므로, 봇 설정의 권한 모드는 `Full access` 대신 **`Ask for approval`**(명령 실행·파일 수정 전 승인)로 두는 편이 안전합니다.

---

### 3. Java 25 · Spring Boot 저장소용 `CLAUDE.md` 리뷰 기준 넣기

템플릿을 켠 뒤 저장소 루트의 `CLAUDE.md`에 팀에서 자주 놓치는 Spring Boot 리뷰 포인트를 적어 두면, 봇이 일반 문법이 아니라 실무 사고 지점을 우선 짚어줍니다.

```markdown
## PR 리뷰 체크리스트 (Java 25 / Spring Boot)
- `@Transactional` 메서드에서 checked 예외 발생 시
  `rollbackFor` 누락 여부 확인
- 정산·금액 계산에 `double`/`float` 사용 금지
  (`BigDecimal` 및 RoundingMode 명시 확인)
- 외부 HTTP 호출(`RestClient`/`WebClient`) 시
  connect/read timeout 설정 누락 여부
- 신규 public 서비스 메서드·분기 추가 시
  단위 테스트 또는 슬라이스 테스트 동반 여부
```

---

### 4. 실전 운영 팁: 2편 Security check 봇과 역할 나누기

- **리뷰 단계(머지 전)**: `Pull request review` 봇이 로직·재시도·트랜잭션·테스트 누락을 파일/라인으로 추려 리뷰 시간을 줄여줍니다.
- **머지 후·정기 점검**: 2편에서 붙인 `Security check` 봇이 시크릿 노출, `@PreAuthorize` 누락, 쿼리 인젝션을 한 번 더 걸러줍니다.

리뷰 요청이 올 때마다 봇이 먼저 1차 요약을 만들어 두면, 사람은 "이걸 진짜 코멘트로 남길지, 설계 의도가 맞는지" 판단하는 데만 집중할 수 있습니다.

---

### 참고 자료
- [Orca Docs — Bot use cases (Review a pull request when you're asked)](https://orca.dev/docs/bots/use-cases)
- [Orca Docs — Bot security (Permissions & Rules)](https://orca.dev/docs/bots/security)
