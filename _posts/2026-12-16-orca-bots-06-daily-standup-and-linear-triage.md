---
layout: post
title: "[Orca Bots 시리즈 ⑥] Daily standup notes · Linear 이슈 트리아지 봇 — 워크트리·PR·이슈 활동을 자동 요약하고 중복 이슈 분류하기"
date: 2026-12-16 23:00:00 +0900
category: AI
tags: [Orca-Bots-시리즈, Orca, Linear, Standup, Slack]
---

> **📌 Orca Bots 시리즈**
> - ① [CI failures 봇 — 깨진 빌드가 일시적 오류인지 진짜 버그인지 가려내기](https://blackun.github.io/2026/12/08/orca-bots-01-ci-failures/) (완료)
> - ② [Security check 봇 — PR 머지마다 시크릿 유출·인증 누락·인젝션 자동 감시하기](https://blackun.github.io/2026/12/10/orca-bots-02-security-check/) (완료)
> - ③ [Pull request review 봇 — 리뷰 요청마다 위험 변경·누락 테스트 짚어내기](https://blackun.github.io/2026/12/11/orca-bots-03-pr-review/) (완료)
> - ④ [Docs upkeep · Release notes 봇 — 머지된 PR과 어긋난 문서를 자동 탐지하고 릴리스 노트 초안 뽑기](https://blackun.github.io/2026/12/14/orca-bots-04-docs-upkeep-and-release-notes/) (완료)
> - ⑤ [Deploy watch · Webhook 봇 — 배포 직후 장애·포함 PR 요약과 웹훅 보안 챙기기](https://blackun.github.io/2026/12/15/orca-bots-05-deploy-watch-and-webhook/) (완료)
> - ⑥ **Daily standup notes · Linear 이슈 트리아지 봇 — 워크트리·PR·이슈 활동을 자동 요약하고 중복 이슈 분류하기 (현재 글)**
> - ⑦ [Dependency updates · Backlog cleanup 봇 — 취약점 패키지 PR을 자동 분류하고 오래된 이슈·중복 티켓 정리하기](https://blackun.github.io/2026/12/17/orca-bots-07-dependency-updates-and-backlog-cleanup/) (완료)
> - ⑧ [Replies you owe · Email digest 봇 — 퇴근 전 밀린 Slack·Linear 답장과 답장 필요한 이메일만 골라내기](https://blackun.github.io/2026/12/22/orca-bots-08-replies-you-owe-and-email-digest/) (완료)

아침에 출근해서 어제 뭘 했는지 떠올리는 일은 생각보다 시간이 걸립니다. 에이전트 몇 개를 워크트리마다 돌려 놓은 날이면 더 그렇습니다. 어느 워커가 어디까지 했고, 어떤 PR이 리뷰를 기다리고 있고, Linear 이슈는 뭐가 새로 들어왔는지 탭을 오가며 맞춰 봐야 하니까요.

이번 글에서는 그 아침 정리를 맡기는 `Daily standup notes` 템플릿과, 새 이슈가 들어올 때마다 분류를 도와주는 Linear 트리아지 봇을 묶어 봅니다. 둘 다 [Orca 공식 문서의 Bot use cases](https://orca.dev/docs/bots/use-cases)에 실린 흐름을 기준으로 정리했습니다.

---

### 평일 아침 9시, 어제 한 일을 모아 오게 하기

`Daily standup notes`는 GitHub와 Linear를 연결해 두면 바로 쓸 수 있는 템플릿입니다. Slack까지 연결하면 결과를 채널에도 올릴 수 있고요. 템플릿 기본값은 평일 오전 9시 실행인데, 다른 템플릿과 마찬가지로 스케줄은 꺼진 상태로 만들어지니 봇 패널에서 직접 켜 줘야 합니다. 어느 저장소와 채널을 볼지도 먼저 알려 준 뒤에 켜는 편이 낫습니다.

켜 두면 봇이 워크스페이스와 PR, 이슈를 훑어서 어제 나와 에이전트들이 한 일과 다음에 할 일을 정리해 봇 채팅에 올립니다. 팀 채널에도 공유하고 싶으면 채팅에서 한 줄만 덧붙이면 됩니다.

```text
Also post it in #standup.
(#standup 채널에도 올려 줘.)
```

이렇게 하면 같은 노트가 봇 채팅과 Slack `#standup`에 봇 자신의 Slack 앱으로 함께 올라갑니다. 개인 기록용으로만 쓸 거면 채팅에만 남겨 두는 것도 방법입니다. 어제 한 일을 솔직하게 적는 메모와 팀에 공유하는 보고는 톤이 다르니까요.

한 가지 제약은 분명히 알고 있어야 합니다. 스케줄은 봇이 사는 컴퓨터가 깨어 있을 때만 돕니다. 노트북을 덮어 두고 출근하면 9시 노트는 오지 않습니다. 항상 켜 두는 데스크톱이나 페어링해 둔 서버에 봇을 올려 두는 구성이 아니라면, 아침에 컴퓨터를 켠 뒤 노트가 올라오는 흐름으로 기대치를 맞추는 게 현실적입니다.

---

### Linear 새 이슈는 들어오는 순간 분류하기

스탠드업이 하루를 모아 보는 쪽이라면, Linear 트리아지는 이슈가 생기는 순간을 다룹니다. 이쪽은 전용 템플릿이 없어서 봇 채팅에서 원하는 동작을 말로 설명해 자동화를 만드는 방식입니다. 공식 문서의 예시 문장이 거의 그대로 쓸 만합니다.

```text
When a new issue is filed for the ENG team
in Linear, check it has steps to reproduce,
look for duplicates, and suggest a label
and an owner. Ask me before you close anything.
```

이렇게 지시하면 Linear의 new-issue 이벤트에 자동화가 걸립니다. 새 이슈가 생길 때마다 봇이 설명을 읽어 재현 단계가 빠져 있는지 확인하고, 중복으로 보이는 이슈를 찾고, 라벨과 담당자를 제안합니다. 허용해 둔 변경은 내 계정 권한으로 직접 반영하고, 이슈마다 한 줄씩 무엇을 찾았고 무엇을 바꿨는지 봇 채팅에 남깁니다.

여기서 경계를 어디에 긋느냐가 중요합니다. 라벨 붙이기나 담당자 추천처럼 되돌리기 쉬운 일은 맡겨도 되지만, 중복이라고 판단해 이슈를 닫는 일은 이야기가 다릅니다. 비슷한 제목의 이슈가 사실은 다른 환경에서만 재현되는 별개 버그일 수 있으니까요. 그래서 예시 문장 마지막의 "닫기 전에는 물어봐"가 핵심입니다. 닫기처럼 되돌리기 번거로운 변경은 `Needs you` 대기열에 올려 두고, 사람이 확인한 뒤에야 실행되게 묶어 두는 겁니다.

자동화가 아니라 이슈 하나만 맡기고 싶을 때도 방법이 있습니다. Linear 이슈에서 `@Orca scout`처럼 Orca 앱을 거쳐 봇을 멘션하거나(봇 이름이 scout인 경우), `bot:scout` 라벨을 붙이면 됩니다. 평소에는 자동화로 흘려보내고, 애매한 이슈만 골라서 맡기는 식으로 섞어 쓸 수 있습니다.

제 환경에 맞춰 규칙을 조금 더 구체화한다면 이런 모양이 됩니다.

```yaml
# 봇 첫 채팅에 전달할 트리아지 규칙 예시
linear_triage:
  team: ENG
  check:
    - 재현 단계와 기대 동작이 적혀 있는지
    - 같은 증상의 열린 이슈가 이미 있는지
  suggest:
    - 라벨 (bug / improvement / question)
    - 담당자 (최근 같은 영역을 고친 사람 우선)
  ask_first:
    - 이슈 닫기
    - 우선순위 변경
```

---

### 고쳐 준 내용이 다음 날 노트를 바꾸는 구조

두 봇을 같이 쓰면 재미있는 지점이 생깁니다. 스탠드업 노트에서 틀린 부분을 채팅으로 고쳐 주면, 봇이 그 교정을 자기 메모리에 남겨 두고 다음 날 노트는 거기서 출발합니다. 봇의 기억은 `MEMORY.md`라는 평문 파일에 쌓이니, 무엇을 배웠는지 직접 열어 보고 손댈 수도 있습니다.

예를 들어 "정산 배치 PR은 머지된 것만 완료로 적어 줘"라거나 "워크트리에서 아직 커밋 안 한 작업은 진행 중으로만 표시해 줘" 같은 교정을 몇 번 해 주면, 노트가 점점 제가 쓰는 말투와 기준에 가까워집니다. Linear 쪽도 마찬가지여서, 중복으로 잘못 묶었던 사례를 알려 주면 다음 분류에서 그 패턴을 피하게 됩니다.

물론 메모리에 쌓인다고 해서 무조건 좋아지는 건 아닙니다. 한 번의 예외를 규칙처럼 외워 버리면 오히려 노이즈가 되니, 가끔 `MEMORY.md`를 열어 보고 낡은 항목은 지워 주는 관리가 필요합니다. 그래도 매일 아침 같은 설명을 반복하지 않아도 된다는 점에서, 이 피드백 루프가 스탠드업 봇을 오래 쓰게 만드는 부분이라고 봅니다.

결국 이번 편의 두 봇은 새로운 일을 시키는 봇이라기보다, 흩어진 활동 기록을 사람이 판단하기 좋은 형태로 모아 오는 봇에 가깝습니다. 요약과 분류는 맡기고, 닫기와 공유 같은 결정은 사람이 쥐고 있는 구조요. 그 경계만 잘 그어 두면 아침 10분이 꽤 가벼워집니다.

---

### 참고 링크
- [Orca Docs — Bot use cases (Triage new Linear issues · A weekday standup on a schedule)](https://orca.dev/docs/bots/use-cases)
- [Orca Docs — Bots quickstart](https://orca.dev/docs/bots)
