---
layout: post
title: "[Orca Bots 시리즈 ④] Docs upkeep · Release notes 봇 — 머지된 PR과 어긋난 문서를 자동 탐지하고 릴리스 노트 초안 뽑기"
date: 2026-12-14 23:00:00 +0900
category: AI
tags: [Orca-Bots-시리즈, Orca, ClaudeCode, Docs, ReleaseNotes]
---

> **📌 Orca Bots 시리즈**
> - ① [CI failures 봇 — 깨진 빌드가 일시적 오류인지 진짜 버그인지 가려내기](https://blackun.github.io/2026/12/08/orca-bots-01-ci-failures/) (완료)
> - ② [Security check 봇 — PR 머지마다 시크릿 유출·인증 누락·인젝션 자동 감시하기](https://blackun.github.io/2026/12/10/orca-bots-02-security-check/) (완료)
> - ③ [Pull request review 봇 — 리뷰 요청마다 위험 변경·누락 테스트 짚어내기](https://blackun.github.io/2026/12/11/orca-bots-03-pr-review/) (완료)
> - ④ **Docs upkeep · Release notes 봇 — 머지된 PR과 어긋난 문서를 자동 탐지하고 릴리스 노트 초안 뽑기 (현재 글)**
> - ⑤ [Deploy watch · Webhook 봇 — 배포 직후 장애·포함 PR 요약과 웹훅 보안 챙기기](https://blackun.github.io/2026/12/15/orca-bots-05-deploy-watch-and-webhook/) (완료)
> - ⑥ [Daily standup notes · Linear 이슈 트리아지 봇 — 워크트리·PR·이슈 활동을 자동 요약하고 중복 이슈 분류하기](https://blackun.github.io/2026/12/16/orca-bots-06-daily-standup-and-linear-triage/) (완료)
> - ⑦ [Dependency updates · Backlog cleanup 봇 — 취약점 패키지 PR을 자동 분류하고 오래된 이슈·중복 티켓 정리하기](https://blackun.github.io/2026/12/17/orca-bots-07-dependency-updates-and-backlog-cleanup/) (완료)
> - ⑧ [Replies you owe · Email digest 봇 — 퇴근 전 밀린 Slack·Linear 답장과 답장 필요한 이메일만 골라내기](https://blackun.github.io/2026/12/22/orca-bots-08-replies-you-owe-and-email-digest/) (완료)

코드가 바뀌었는데 문서와 릴리스 노트가 뒤처지는 문제는 팀 규모와 상관없이 매주 반복됩니다. 라인 하나 바꾼 API 응답 필드가 README에는 그대로 남아 있고, 이번 배포에 뭐가 들어갔는지는 머지된 PR 목록을 다시 훑어야 알 수 있죠.

이번 글에서는 Orca Bots 24개 템플릿 중 **`Docs upkeep`**과 **`Release notes`** 두 개를 묶어, 문서 드리프트 감지와 배포 정리까지 **사람 승인 경계 안에서** 자동화하는 흐름을 정리합니다.

---

### 1. Docs upkeep 봇 — 코드와 어긋난 문서 줄 단위 탐지 (공식 문서 기반)

Orca 공식 문서([Bot use cases — Keep docs in sync with the code](https://orca.dev/docs/bots/use-cases)) 기준 `Docs upkeep` 템플릿은 **GitHub 커넥터**만 연결하면 바로 쓸 수 있습니다.

1. **트리거 조건**: 템플릿 기본값은 **매주 수요일 오전 10시**, 대상은 내가 고른 저장소입니다.
2. **대조 작업**: 최근 머지된 PR을 문서와 비교해, **더 이상 맞지 않는 페이지 목록**과 **지금 틀어진 줄(line)**을 뽑아 봇 채팅에 올립니다.
3. **사람이 고르는 지점**: 봇이 문서를 바로 고치지 않습니다. 내가 "이 페이지를 고쳐 줘"라고 페이지를 고르면, **별도 git worktree의 워커**가 문서를 수정하고 리뷰용 PR을 엽니다.

| 단계 | 누가 | 무엇을 |
| --- | --- | --- |
| 탐지 | 봇 | 머지 PR ↔ 문서 대조, 틀어진 페이지·줄 보고 |
| 선택 | 사람 | 고칠 페이지 지정 |
| 수정 | 워커 | 자기 worktree에서 문서 수정 + PR 생성 |
| 검토 | 사람 | PR 리뷰 후 머지 |

> **팁**: 템플릿의 스케줄도 ①·②편과 마찬가지로 처음에는 **꺼진 상태**로 생성됩니다. 저장소를 지정한 뒤 봇 패널에서 스케줄을 켜 주세요.

---

### 2. Release notes 봇 — 머지 PR 3그룹 자동 분류 (공식 문서 기반)

`Release notes` 템플릿도 **GitHub 커넥터** 기반이고, 타임 트리거가 아니라 **내가 말을 걸 때** 시작됩니다.

1. **요청**: 봇 채팅에서 `"Draft the notes for 4.12"`처럼 요청합니다. Slack을 연결해 두었다면 채널에서 `@scout draft the notes for 4.12`처럼 불러도 됩니다.
2. **초안 생성**: 마지막 릴리스 이후 **머지된 PR을 읽고**, 사용자 관점의 문장으로 **New / Fixed / Changed** 세 그룹에 나눠 초안을 씁니다.
3. **반영**: 채팅에서 문구를 다듬은 뒤, `CHANGELOG.md` 등에 초안을 넣는 **PR을 열어 달라고** 요청하거나, 원하는 곳에 그대로 복사해 붙이면 됩니다.

배포 직전에 "무엇이 바뀌었는지"를 커밋 로그가 아니라 **사용자 말투**로 정리해 두는 게 릴리스 노트의 핵심인데, 이 초안 뽑기 단계가 가장 시간이 많이 드는 부분입니다.

---

### 3. Java 25 · Spring Boot(Gradle) 정산 프로젝트 적용 예시 (필자 환경 응용)

정산 배치나 API 스펙이 자주 바뀌는 Spring Boot 저장소에서는 `Docs upkeep` 봇 첫 채팅에 대조할 문서 범위를 아래처럼 좁혀 두면 노이즈가 줄어듭니다.

```yaml
# 봇 첫 채팅에 전달할 감시 규칙 예시
target_docs:
  - README.md
  - docs/settlement-policy.md
  - docs/api-error-codes.md
compare_with:
  - src/main/kotlin/**/controller/**
  - src/main/java/**/batch/**
approval_rule:
  - "불일치 줄만 먼저 보고하고, 수정 PR은 내 승인 후 생성"
```

이렇게 두면 API 응답 필드명이나 정산 수수료 정책 코드가 머지된 주에 문서 누락을 바로 잡을 수 있고, 배포 전에는 `Release notes` 봇으로 변경 내역을 한 번에 묶어 팀에 공유할 수 있습니다.

---

### 4. 두 봇을 같이 쓸 때의 역할 나누기

- **정기 점검(수요일)**: `Docs upkeep` 봇이 머지된 PR과 문서의 간격을 줄 단위로 추려 줍니다.
- **배포 직전**: `Release notes` 봇에 버전을 말해 New / Fixed / Changed 초안을 받고, 문구만 다듬어 반영 PR을 엽니다.
- **권한 경계**: 공식 문서가 말하는 기본 원칙은 "먼저 보고하고, 바꾸기 전에 묻는다"입니다. 봇 설정은 `Full access` 대신 **`Ask for approval`**로 두고, 수정 PR은 승인 후 워크트리에서 열리게 하는 편이 안전합니다.
- **주의**: 스케줄은 봇이 연결된 **컴퓨터가 켜져 있고 깨어 있을 때만** 동작합니다. 수요일 오전 10시 작업은 그 시간에 봇의 컴퓨터가 살아 있어야 실제로 돕니다.

문서와 릴리스 노트는 "나중에 하지"로 미루기 가장 쉬운 일이고, 그래서 늘 가장 낡아 있는 부분입니다. 두 봇을 붙여 두면 최소한 **어긋난 지점을 매주 한 번은 보게** 됩니다.

---

### 참고 자료
- [Bot use cases — Orca Docs](https://orca.dev/docs/bots/use-cases)
- [Bots quickstart — Orca Docs](https://orca.dev/docs/bots)
