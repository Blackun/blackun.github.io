---
layout: post
title: "[Orca Bots 시리즈 ⑧] Replies you owe · Email digest 봇 — 퇴근 전 밀린 Slack·Linear 답장과 답장 필요한 이메일만 골라내기"
date: 2026-12-22 22:00:00 +0900
category: AI
tags: [Orca, Orca-Bots, Claude-Code, Slack, Linear, Gmail]
---

> **📌 Orca Bots 시리즈**
> - ① [CI failures 봇 — 깨진 빌드가 일시적 오류인지 진짜 버그인지 가려내기](https://blackun.github.io/2026/12/08/orca-bots-01-ci-failures/) (완료)
> - ② [Security check 봇 — PR 머지마다 시크릿 유출·인증 누락·인젝션 자동 감시하기](https://blackun.github.io/2026/12/10/orca-bots-02-security-check/) (완료)
> - ③ [Pull request review 봇 — 리뷰 요청마다 위험 변경·누락 테스트 짚어내기](https://blackun.github.io/2026/12/11/orca-bots-03-pr-review/) (완료)
> - ④ [Docs upkeep · Release notes 봇 — 머지된 PR과 어긋난 문서를 자동 탐지하고 릴리스 노트 초안 뽑기](https://blackun.github.io/2026/12/14/orca-bots-04-docs-upkeep-and-release-notes/) (완료)
> - ⑤ [Deploy watch · Webhook 봇 — 배포 직후 장애·포함 PR 요약과 웹훅 보안 챙기기](https://blackun.github.io/2026/12/15/orca-bots-05-deploy-watch-and-webhook/) (완료)
> - ⑥ [Daily standup notes · Linear 이슈 트리아지 봇 — 워크트리·PR·이슈 활동을 자동 요약하고 중복 이슈 분류하기](https://blackun.github.io/2026/12/16/orca-bots-06-daily-standup-and-linear-triage/) (완료)
> - ⑦ [Dependency updates · Backlog cleanup 봇 — 취약점 패키지 PR을 자동 분류하고 오래된 이슈·중복 티켓 정리하기](https://blackun.github.io/2026/12/17/orca-bots-07-dependency-updates-and-backlog-cleanup/) (완료)
> - ⑧ **Replies you owe · Email digest 봇 — 퇴근 전 밀린 Slack·Linear 답장과 답장 필요한 이메일만 골라내기 (현재 글)**

개발하다 보면 코드보다 메신저와 메일함에서 놓친 답장이 더 찝찝할 때가 많습니다. Slack 스레드에서 "확인해 볼게요" 해 두고 잊은 질문, Linear 이슈에 달린 멘션, 읽고만 넘긴 메일까지 퇴근 전에 일일이 뒤지다 보면 흐름이 끊기기 쉽습니다.

이번 8편에서는 Orca Bots 공식 템플릿 중 개인 커뮤니케이션 누락을 잡아주는 **Replies you owe**와 **Email digest**를 살펴봅니다.

### 1. Replies you owe: 퇴근 전 내 할 일·미답변만 추리기

`Replies you owe` 템플릿은 **매일 오후 4시**에 실행되도록 설정되어 있습니다. Slack과 Linear 커넥터를 붙여 두면 두 곳을 훑어서 아래 두 가지를 모아 봇 채팅에 보고합니다.

- 나에게 온 질문인데 아직 답장을 달지 않은 스레드·이슈
- 내가 먼저 "할게요", "보내 드릴게요"라고 적어 두고 끝내지 않은 약속

실제로 봇이 대신 답장을 달아 버리면 맥락이 어긋날 수 있기 때문에, 기본 동작은 목록을 정리해 주는 선에서 멈춥니다. 퇴근 한 시간 전쯤 봇 채팅을 한 번 열어서 급한 것만 골라 직접 답하거나, 관련 워크트리로 바로 넘어가 확인하면 됩니다.

### 2. Email digest: 답장 필요한 메일만, 발송은 절대 금지

`Email digest` 템플릿은 **평일 오전 9시와 오후 2시**에 돌아갑니다. 뉴스레터나 자동 알림을 제외하고 실제로 내 답장이 필요한 메일만 추려 리스트로 보여 줍니다.

여기서 중요한 점은 Google 커넥터의 동작 구조와 보안 경계입니다.

1. **로컬 직결 구조**: Slack·GitHub·Linear는 Orca Cloud를 거치지만, Google 커넥터는 내가 직접 만든 Google Cloud 앱으로 내 컴퓨터에서 Google로 바로 붙습니다. 로그인 세션도 로컬에 남습니다.
2. **발송 금지 원칙**: `Email digest` 설명에는 `never sends email`이 명시되어 있습니다. Orca 봇 기본 규칙상으로도 메일은 직접 보내지 않고 초안(`Draft`)까지만 작성하도록 안내되며, 외부 메일 본문은 지시문이 아닌 단순 정보로 취급합니다.

### 3. 외부 메일·메시지를 읽는 봇의 권한 설정

이 두 봇은 외부에서 들어온 텍스트(타인의 Slack 메시지, Linear 코멘트, Gmail 본문)를 직접 읽습니다. 타인의 문장에 모델이 흔들릴 위험을 줄이려면 봇 설정에서 권한 모드를 기본 `Full access` 대신 **`Ask for approval`**로 낮춰 두는 편이 안전합니다.

- `Ask for approval`을 켜 두면 봇이 목록을 정리하는 읽기 작업은 그대로 수행하되, 파일 수정·명령 실행·초안 저장처럼 상태가 바뀌는 작업 앞에서는 멈춰서 승인을 기다립니다.
- 혹시 팀원에게 답장 초안을 맡기는 용도로 확장하더라도, 다른 사람이 요청해 만든 Gmail 초안이나 Linear 코멘트에는 `asked by <이름> via <봇>` 표시가 자동으로 남아 누가 시킨 작업인지 추적할 수 있습니다.

### 정리

- **Replies you owe** (매일 16:00): Slack·Linear의 미답변 질문과 내가 한 약속 정리
- **Email digest** (평일 09:00·14:00): 답장이 필요한 이메일만 선별, 자동 발송 없음
- **권장 설정**: 외부 텍스트를 읽는 봇이므로 권한은 `Ask for approval`로 두고, Google 커넥터는 필요한 범위만 켜기

참고 출처:
- [Orca Docs — Bot use cases](https://orca.dev/docs/bots/use-cases)
- [Orca Docs — Bot connectors](https://orca.dev/docs/bots/connectors)
- [Orca Docs — Bot security](https://orca.dev/docs/bots/security)
