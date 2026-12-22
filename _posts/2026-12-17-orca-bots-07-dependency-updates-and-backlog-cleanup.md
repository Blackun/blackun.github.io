---
layout: post
title: "[Orca Bots 시리즈 ⑦] Dependency updates · Backlog cleanup 봇 — 취약점 패키지 PR을 자동 분류하고 오래된 이슈·중복 티켓 정리하기"
date: 2026-12-17 23:30:00 +0900
category: AI
tags: [Orca-Bots-시리즈, Orca, Dependency, Backlog, Gradle, SpringBoot]
---

> **📌 Orca Bots 시리즈**
> - ① [CI failures 봇 — 깨진 빌드가 일시적 오류인지 진짜 버그인지 가려내기](https://blackun.github.io/2026/12/08/orca-bots-01-ci-failures/) (완료)
> - ② [Security check 봇 — PR 머지마다 시크릿 유출·인증 누락·인젝션 자동 감시하기](https://blackun.github.io/2026/12/10/orca-bots-02-security-check/) (완료)
> - ③ [Pull request review 봇 — 리뷰 요청마다 위험 변경·누락 테스트 짚어내기](https://blackun.github.io/2026/12/11/orca-bots-03-pr-review/) (완료)
> - ④ [Docs upkeep · Release notes 봇 — 머지된 PR과 어긋난 문서를 자동 탐지하고 릴리스 노트 초안 뽑기](https://blackun.github.io/2026/12/14/orca-bots-04-docs-upkeep-and-release-notes/) (완료)
> - ⑤ [Deploy watch · Webhook 봇 — 배포 직후 장애·포함 PR 요약과 웹훅 보안 챙기기](https://blackun.github.io/2026/12/15/orca-bots-05-deploy-watch-and-webhook/) (완료)
> - ⑥ [Daily standup notes · Linear 이슈 트리아지 봇 — 워크트리·PR·이슈 활동을 자동 요약하고 중복 이슈 분류하기](https://blackun.github.io/2026/12/16/orca-bots-06-daily-standup-and-linear-triage/) (완료)
> - ⑦ **Dependency updates · Backlog cleanup 봇 — 취약점 패키지 PR을 자동 분류하고 오래된 이슈·중복 티켓 정리하기 (현재 글)**
> - ⑧ [Replies you owe · Email digest 봇 — 퇴근 전 밀린 Slack·Linear 답장과 답장 필요한 이메일만 골라내기](https://blackun.github.io/2026/12/22/orca-bots-08-replies-you-owe-and-email-digest/) (완료)

의존성 업데이트 PR과 오래된 이슈는 닮은 점이 있습니다. 둘 다 당장 급하지 않아서 미뤄 두기 쉽고, 미뤄 둘수록 한 번에 봐야 할 양이 불어납니다. 그러다 어느 날 취약점 알림이 뜨거나 백로그를 정리해야 하는 날이 오면, 무엇부터 봐야 할지 정하는 데만 한참이 걸립니다.

이번 글에서는 그 목록을 주기적으로 추려 오는 `Dependency updates`와 `Backlog cleanup` 템플릿을 묶어 봅니다. 둘 다 [Orca 공식 문서의 Bot use cases](https://orca.dev/docs/bots/use-cases)에 실린 템플릿이고, 다른 템플릿과 마찬가지로 스케줄은 꺼진 상태로 만들어지니 어느 저장소를 볼지 알려 준 뒤 봇 패널에서 직접 켜 줘야 합니다.

---

### 월요일 아침, 취약한 패키지부터 줄 세우기

`Dependency updates`는 월요일 오전 9시에 도는 템플릿입니다. 오래된 패키지와 취약점이 있는 패키지를 급한 순서대로 목록으로 만들어 보고하고, 제가 동의하면 그룹마다 PR을 하나씩 엽니다. 여기서 중요한 건 순서입니다. 업데이트가 열 개 쌓여 있을 때 전부 같은 무게로 보이면 결국 아무것도 안 보게 되니까요.

제 환경인 Java·Kotlin·Gradle·Spring 기준으로 이 목록을 받아 본다면, 저는 세 갈래로 나눠 달라고 규칙을 정할 것 같습니다. 보안 패치가 포함된 업데이트는 가장 앞에 두고, 패치·마이너 업데이트는 묶어서 한 번에, Spring Boot나 Kotlin처럼 메이저 버전이 바뀌는 업데이트는 따로 떼어 놓는 식입니다. 메이저 업데이트는 릴리스 노트를 읽고 깨지는 변경이 있는지 확인하는 시간이 따로 필요해서, 패치 업데이트와 같은 PR에 섞으면 리뷰가 어려워집니다.

동의한 뒤에 그룹마다 PR이 열린다는 점도 이 구분과 잘 맞습니다. 보안 패치 PR은 테스트가 통과하면 바로 머지 후보로 올리고, 메이저 업데이트 PR은 워크트리에서 빌드와 테스트를 돌려 본 결과를 붙여 두고 천천히 보는 식으로 나눌 수 있으니까요. 봇에게 맡길 때 처음부터 이런 경계를 말해 두면 목록이 훨씬 쓸 만해집니다.

```text
List outdated and vulnerable packages,
most urgent first. Group security patches,
minor updates, and major updates separately.
Ask me before opening any pull request.
Never merge anything yourself.
```

자동 머지는 여기서 분명히 선을 긋고 싶습니다. 의존성 업데이트는 테스트가 통과해도 런타임 동작이 달라질 수 있는 변경이라, 머지는 사람이 PR을 보고 결정하는 쪽이 맞다고 봅니다. 봇은 분류와 PR 준비까지, 머지 버튼은 사람 몫으로 남겨 두는 겁니다.

---

### 매월 1일, 백로그에서 낡은 것들 골라내기

`Backlog cleanup`은 매월 1일에 도는 템플릿으로, 오래된 이슈와 중복으로 보이는 이슈, 담당자가 없는 이슈를 목록으로 만들어 보고합니다. 지난 글의 Linear 트리아지가 이슈가 들어오는 순간을 다뤘다면, 이쪽은 쌓인 뒤를 한 번씩 훑는 쪽입니다. 들어올 때 분류를 잘해도 시간이 지나면 낡는 이슈는 생기니까요.

목록을 받는 것까지가 템플릿의 기본 동작이고, 그다음을 어떻게 할지는 제가 정할 몫입니다. 제 기준으로는 라벨을 붙이거나 정리 코멘트 초안을 남기는 것처럼 되돌리기 쉬운 일은 맡겨도 되지만, 이슈를 닫는 일은 이야기가 다릅니다. 오래됐다고 해서 가치가 없는 건 아니고, 중복으로 보이는 두 이슈가 사실은 다른 환경에서만 재현되는 별개 버그일 수도 있으니까요.

그래서 규칙을 정한다면 이런 모양이 됩니다. 재현 정보가 부족한 이슈는 무엇이 빠졌는지 코멘트 초안으로 정리해 두고, 중복 후보는 어느 이슈와 겹치는지 근거를 붙여 목록으로만 올리고, 닫을지는 제가 목록을 보고 정하는 겁니다. 담당자 없는 이슈도 마찬가지여서, 최근 같은 영역을 고친 사람을 후보로 제안받는 것까지는 좋지만 바로 할당해 버리면 그 사람 일정과 어긋날 수 있습니다.

```yaml
# 봇 첫 채팅에 전달할 백로그 정리 규칙 예시
backlog_cleanup:
  report:
    - 오래된 이슈 (마지막 활동 기준)
    - 중복으로 보이는 이슈와 그 근거
    - 담당자 없는 이슈와 담당 후보
    - 재현 정보가 부족한 이슈와 빠진 항목
  draft_only:
    - 라벨 제안
    - 정리 코멘트 초안
  ask_first:
    - 이슈 닫기
    - 담당자 할당
    - 우선순위 변경
```

---

### 목록을 만드는 봇, 결정은 사람이

두 템플릿을 같이 놓고 보면 역할이 분명합니다. 월요일에는 패키지 목록이, 매월 1일에는 이슈 목록이 도착하고, 저는 그 목록을 보고 무엇을 할지 정합니다. 봇이 대신 정해 주는 게 아니라, 정하기 좋은 형태로 추려 오는 겁니다.

공식 문서가 좋은 첫 지시로 꼽는 네 가지, 언제 실행할지, 무엇을 할지, 어디에 보고할지, 무엇을 물어보고 해야 할지를 이 두 봇에도 그대로 적용할 수 있습니다. 특히 마지막 항목, 즉 PR을 열기 전과 이슈를 닫기 전에 물어보라는 경계를 처음에 정해 두는 게 핵심이라고 봅니다. 그 경계만 잘 그어 두면, 미뤄 두기 쉬운 두 가지 일이 최소한 목록으로는 매주·매달 눈앞에 도착하게 됩니다.

---

### 참고 링크
- [Orca Docs — Bot use cases (More templates: Dependency updates · Backlog cleanup)](https://orca.dev/docs/bots/use-cases)
- [Orca Docs — Bots quickstart](https://orca.dev/docs/bots)
