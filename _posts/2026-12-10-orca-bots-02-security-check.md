---
layout: post
title: "[Orca Bots 시리즈 ②] Security check 봇 붙이기 — PR 머지마다 시크릿·인증 누락 감시"
date: 2026-12-10 07:00:00 +0900
category: AI
tags: [Orca-Bots-시리즈, Orca, ClaudeCode, Security, SpringBoot]
---

> **📌 Orca Bots 시리즈**
> - ① [CI failures 봇 — 깨진 빌드가 일시적 오류인지 진짜 버그인지 가려내기](https://blackun.github.io/2026/12/08/orca-bots-01-ci-failures/) (완료)
> - ② **Security check 봇 — PR 머지마다 시크릿 유출·인증 누락·인젝션 자동 감시하기 (현재 글)**
> - ③ [Pull request review 봇 — 리뷰 요청마다 위험 변경·누락 테스트 짚어내기](https://blackun.github.io/2026/12/11/orca-bots-03-pr-review/) (완료)
> - ④ [Docs upkeep · Release notes 봇 — 머지된 PR과 어긋난 문서를 자동 탐지하고 릴리스 노트 초안 뽑기](https://blackun.github.io/2026/12/14/orca-bots-04-docs-upkeep-and-release-notes/) (완료)
> - ⑤ [Deploy watch · Webhook 봇 — 배포 직후 장애·포함 PR 요약과 웹훅 보안 챙기기](https://blackun.github.io/2026/12/15/orca-bots-05-deploy-watch-and-webhook/) (완료)
> - ⑥ [Daily standup notes · Linear 이슈 트리아지 봇 — 워크트리·PR·이슈 활동을 자동 요약하고 중복 이슈 분류하기](https://blackun.github.io/2026/12/16/orca-bots-06-daily-standup-and-linear-triage/) (완료)
> - ⑦ [Dependency updates · Backlog cleanup 봇 — 취약점 패키지 PR을 자동 분류하고 오래된 이슈·중복 티켓 정리하기](https://blackun.github.io/2026/12/17/orca-bots-07-dependency-updates-and-backlog-cleanup/) (완료)
> - ⑧ [Replies you owe · Email digest 봇 — 퇴근 전 밀린 Slack·Linear 답장과 답장 필요한 이메일만 골라내기](https://blackun.github.io/2026/12/22/orca-bots-08-replies-you-owe-and-email-digest/) (완료)

1편에서 PR이 깨질 때마다 원인을 짚어 주는 `CI failures` 봇을 붙였다면, 2편에서는 **코드가 이미 머지된 뒤**를 지키는 **`Security check` 봇**을 다룹니다.

테스트와 빌드가 모두 통과했더라도 시크릿 하드코딩이나 인증 어노테이션 누락은 CI에서 걸러지지 않는 경우가 많습니다. `Security check`는 이 빈틈을 자동으로 훑어 주는 템플릿입니다.

---

### 1. Security check 봇이 하는 일과 실행 시점

Orca 공식 템플릿 목록(`orca.dev/docs/bots/use-cases`) 기준 `Security check` 봇의 역할은 명확합니다.

- **검사 대상**: 유출된 시크릿(API 키·토큰), 인젝션(SQL·명령어 등), 인증 누락, 안전하지 않은 기본값
- **실행 시점**: **PR이 머지될 때마다** + **매주 월요일 오전 9시** 정기 점검

빌드를 멈추는 정적 분석 툴과 달리, 머지된 diff 맥락을 AI 에이전트(Claude Code / Codex)가 읽고 비즈니스 로직상 위험한 변경만 추려 알려 주는 것이 강점입니다.

---

### 2. 저장소에 붙이는 순서

1. Orca 사이드바 **Bots → `+` → New bot → Browse templates**에서 **`Security check`** 선택
2. 실행 컴퓨터와 에이전트(Claude Code 등) 확인 후 **Create**
3. 첫 채팅에서 감시할 GitHub 저장소와 보고 채널 지정 (예: `blackun/settlement-api 저장소 PR 머지될 때마다 점검하고 내 봇 채팅으로만 보고해`)

템플릿을 만들면 스케줄은 기본적으로 **꺼진(paused)** 상태로 생성되므로, 첫 대화에서 저장소와 보고 방식을 정한 뒤 자동화를 켜면 됩니다.

---

### 3. Java 25 · Spring Boot 프로젝트용 체크리스트 예시

일반적인 보안 스캐너는 언어 불문 공통 규칙만 봅니다. 저장소 루트의 `CLAUDE.md`에 스프링 부트 특화 기준을 적어 두면 오탐이 크게 줄어듭니다.

```markdown
## Security Check Rules (Spring Boot / Kotlin & Java 25)
- 인증 누락: 신규 Controller 엔드포인트에
  @PreAuthorize 또는 SecurityFilterChain 경로 제한이 빠졌는지 확인
- 시크릿 유출: application*.yml, .env, 테스트 코드에
  실제 API 키·PG 시크릿·DB 비밀번호 평문 포함 여부 확인
- 인젝션 위험: JDBC Template / EntityManager / MyBatis에서
  파라미터 바인딩 대신 문자열 결합(+)으로 쿼리를 조립하는지 확인
- 안전하지 않은 기본값: permitAll() 과도 허용,
  CSRF 비활성화 확대, 운영 프로필의 CORS "*" 허용 여부 확인
```

이렇게 기준을 주면 정산·결제 API처럼 권한과 시크릿이 민감한 저장소에서도 맥락에 맞는 경고만 올라옵니다.

---

### 4. 보안 봇일수록 권한은 최소로 두기

Orca 공식 보안 문서(`orca.dev/docs/bots/security`)에서도 외부 PR·이슈·코드를 읽는 봇은 **프롬프트 인젝션** 위험을 따로 경고합니다. PR 본문이나 커밋 메시지에 악의적인 지시가 섞여 들어올 수 있기 때문입니다.

- **권한 모드**: 봇 설정에서 기본 `Full access` 대신 **`Ask for approval`**로 전환
- **행동 제한**: 코드를 직접 수정하거나 핫픽스 PR을 자동으로 열지 말고 **리포트·이슈 초안 작성까지만** 허용
- **접근 범위**: Google(메일/드라이브) 등 불필요한 커넥터는 끄고 GitHub 저장소만 연결

점검은 봇에게 맡기되, 실제 수정과 배포 판단은 개발자가 승인한 뒤 진행하는 편이 안전합니다.

---

### 참고 링크
- [Orca Docs — Bot use cases](https://orca.dev/docs/bots/use-cases)
- [Orca Docs — Bot security](https://orca.dev/docs/bots/security)
