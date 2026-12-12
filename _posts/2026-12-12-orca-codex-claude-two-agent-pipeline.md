---
layout: post
title: "Codex가 짜고 Claude Code가 리뷰하는 Orca 2-에이전트 교차 파이프라인"
date: 2026-12-12 22:00:00 +0900
category: AI
tags: [Orca, ClaudeCode, Codex, AI, SpringBoot]
---

같은 에이전트에게 구현과 리뷰를 모두 맡기면 놓치는 부분이 생기기 쉽습니다. 코드를 짠 모델이 방금 세운 가정을 리뷰 단계에서도 그대로 믿어 버리기 때문입니다.

GitHub의 엔지니어링 매니저 Jeff Steinbok은 2026년 11월, 집 Mac mini에 띄운 Orca 봇 `Steward`로 오픈소스 저장소 유지보수를 맡겨 화요일 이후에만 PR 46건을 머지하고 이슈 22건을 닫았습니다. 비결은 역할을 둘로 쪼갠 파이프라인입니다.

### 1. 왜 구현과 리뷰 모델을 나누는가

`Steward`의 규칙은 단순합니다. 구현은 Codex가, 리뷰는 Claude가 맡고, 버그를 고칠 때마다 포스트모템을 남기며, 최종 머지는 반드시 사람이 승인합니다. 한 모델이 짠 코드의 맹점을 다른 모델의 시각으로 먼저 걸러 내니, 사람이 PR을 열었을 때 이미 1차 검증이 끝난 상태가 됩니다.

### 2. Orca 워크트리에서 2-에이전트 흐름 만들기

Orca 봇은 코드 수정이 필요하면 메인 체크아웃을 건드리지 않고 새 Git 워크트리에 워커(Claude Code 또는 Codex 세션)를 띄웁니다. 여기에 봇 그룹이나 `Assignee` 핸드오프를 붙이면 역할을 분리할 수 있습니다.

- **빌더 봇(Codex)**: 이슈를 받아 새 워크트리에서 구현하고 `./gradlew test` 통과까지 확인한 뒤 PR 초안을 올립니다.
- **리뷰어 봇(Claude Code)**: 올라온 Diff를 읽고 경계 조건·예외 처리·누락 테스트만 짚어 코멘트를 남깁니다.

Java 25 · Spring Boot 정산 프로젝트라면 리뷰어 봇의 `SOUL.md`나 `CLAUDE.md`에 아래처럼 검증 기준을 못 박아 두는 편이 효과적입니다.

```markdown
## 리뷰 체크리스트 (Spring Boot)
- 금액 연산에 double/float 대신 BigDecimal 사용 여부
- @Transactional 범위 안에 외부 HTTP 호출 포함 여부
- Controller 요청 DTO의 Bean Validation 누락 여부
- ./gradlew test 실행 결과 및 신규 테스트 포함 여부
```

### 3. 한도 초과·권한 사고 막는 안전장치

24시간 돌리는 봇일수록 두 가지를 챙겨야 합니다.

첫째, 사용량 한도나 재시작 대응입니다. Orca v1.4.274부터는 사용량 한도 도달·계정 전환·재시작 이후에도 대화를 이어갈 수 있고, 터미널 워커는 `Resume work on restart`로 끊긴 지점부터 다시 붙일 수 있습니다.

둘째, 승인 경계(`Ask for approval`)입니다. Orca 채팅의 기본 권한은 `Full access`이지만, 외부 이슈나 팀원 요청을 받는 봇은 `Ask for approval`로 두어야 합니다. 봇이 판단이나 머지 승인이 필요할 때는 Orca 홈의 `Needs you` 큐에 대기하므로, 사람은 그 항목만 확인해 승인하면 됩니다.

---

**출처 및 참고**
- Jeff Steinbok LinkedIn 포스트 (2026-11-27): https://www.linkedin.com/posts/jeffsteinbok_orca-bots-are-now-maintaining-my-oss-repos-activity-7532205940792569856-ZWZt
- Orca Bots 공식 문서: https://orca.dev/docs/bots
- Rank Agents Orca Bots 리뷰 (2026-11-28): https://rankagents.app/blog/orca-bots-review
