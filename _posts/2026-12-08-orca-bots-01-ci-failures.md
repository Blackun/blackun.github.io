---
layout: post
title: "[Orca Bots 시리즈 ①] CI failures 봇 붙이기 — 실패 원인 분류부터 승인 후 수정 PR까지"
date: 2026-12-08 00:00:00 +0900
category: AI
tags: [Orca-Bots-시리즈, Orca, ClaudeCode, CI, SpringBoot]
---

> **📌 Orca Bots 시리즈**
> - ① **CI failures 봇 — 깨진 빌드가 일시적 오류인지 진짜 버그인지 가려내기 (현재 글)**
> - ② [Security check 봇 — PR 머지마다 시크릿 유출·인증 누락·인젝션 자동 감시하기](https://blackun.github.io/2026/12/10/orca-bots-02-security-check/) (완료)
> - ③ [Pull request review 봇 — 리뷰 요청마다 위험 변경·누락 테스트 짚어내기](https://blackun.github.io/2026/12/11/orca-bots-03-pr-review/) (완료)
> - ④ [Docs upkeep · Release notes 봇 — 머지된 PR과 어긋난 문서를 자동 탐지하고 릴리스 노트 초안 뽑기](https://blackun.github.io/2026/12/14/orca-bots-04-docs-upkeep-and-release-notes/) (완료)
> - ⑤ [Deploy watch · Webhook 봇 — 배포 직후 장애·포함 PR 요약과 웹훅 보안 챙기기](https://blackun.github.io/2026/12/15/orca-bots-05-deploy-watch-and-webhook/) (완료)
> - ⑥ [Daily standup notes · Linear 이슈 트리아지 봇 — 워크트리·PR·이슈 활동을 자동 요약하고 중복 이슈 분류하기](https://blackun.github.io/2026/12/16/orca-bots-06-daily-standup-and-linear-triage/) (완료)
> - ⑦ [Dependency updates · Backlog cleanup 봇 — 취약점 패키지 PR을 자동 분류하고 오래된 이슈·중복 티켓 정리하기](https://blackun.github.io/2026/12/17/orca-bots-07-dependency-updates-and-backlog-cleanup/) (완료)
> - ⑧ [Replies you owe · Email digest 봇 — 퇴근 전 밀린 Slack·Linear 답장과 답장 필요한 이메일만 골라내기](https://blackun.github.io/2026/12/22/orca-bots-08-replies-you-owe-and-email-digest/) (완료)

![Orca Bots 사이드바(CI 감시 포함)와 승인 필요 화면 (한글화 예시)](/assets/images/orca-bots-01-hero-kr.png)

PR을 올리고 10분 뒤 GitHub Actions에서 빨간 X가 떴을 때, 가장 귀찮은 건 "이게 진짜 내 코드 버그인지, 아니면 일시적인 테스트 타임아웃(flaky)인지" 로그를 뒤져 확인하는 시간입니다.

Orca의 **CI failures** 템플릿은 이 분류와 초기 원인 파악을 대신 맡아 줍니다. (위 화면 왼쪽 사이드바의 `CI 감시`처럼 봇이 `flaky` 여부를 먼저 보고합니다.)

---

### 1. 봇 생성과 기본 동작 (`CI failures`)

Orca 사이드바의 `+ → New bot → Browse templates`에서 **CI failures**를 고르고 GitHub 커넥터를 연결하면 바로 쓸 수 있습니다. (공식 문서 기준)

- **트리거**: 내가 지정한 저장소에서 CI 체크가 실패할 때
- **1차 분석**: 실패 로그를 읽어 **일시적 플래키(flaky)인지 실제 실패(real)인지** 구분하고, 원인을 봇 채팅에 요약
- **주간 리포트**: 플래키로 판정된 체크 목록을 쌓아 두었다가 **매주 월요일 오전 9시**에 한 번에 보고

> **팁**: 템플릿의 주간 리포트 스케줄은 처음에 **OFF 상태**로 생성됩니다. 저장소 연결을 마친 뒤 봇 패널에서 스케줄을 켜 주세요.

---

### 2. 한 줄 추가로 완성하는 "원인 보고 → 승인 후 수정 PR" 루프

공식 문서에서 권장하는 가장 실용적인 패턴은, 봇과의 첫 채팅에서 아래 한 줄을 덧붙이는 것입니다.

```text
If it's real, ask me before you start a fix.
(실제 버그면 수정 시작 전에 먼저 물어봐.)
```

![Orca 봇 홈 패널: 승인 필요 · 진행 중 · 자동화 (한글화 예시)](/assets/images/orca-bots-01-needs-you-kr.png)

이렇게 두면 흐름이 안전하게 나뉩니다.

1. **원인 보고**: CI 실패 시 봇 채팅에 로그 요약과 `Flaky / Real` 판정이 올라옵니다.
2. **승인 대기 (`Needs you`)**: 실제 버그라고 판단되면 바로 코드를 고치지 않고 `Needs you` 대기열에 확인을 요청합니다.
3. **워크트리 수정 PR**: 내가 승인하면 내 현재 체크아웃을 건드리지 않고, **독립 git worktree 워커**(Claude Code/Codex)가 코드를 고치고 테스트를 돌린 뒤 **PR을 열어 돌려줍니다**.

---

### 3. Java 25 · Spring Boot(Gradle) 저장소 실전 세팅 예시

*(아래는 Orca의 `CLAUDE.md` 승계 기능을 Gradle 환경에 맞춘 적용 예시입니다.)*

Orca는 저장소의 `.claude/` 훅과 `CLAUDE.md`를 그대로 읽습니다. 저장소 루트 `CLAUDE.md`에 아래처럼 기준을 적어 두면 봇이 훨씬 정확하게 분류합니다.

```markdown
# CLAUDE.md (CI 실패 분석 기준)
- Java 25 / Kotlin / Gradle 프로젝트
- 로컬 재현 명령:
  ./gradlew test --no-daemon
- Flaky 후보: Testcontainers 기동 타임아웃,
  외부 mock 포트 충돌
- Real로 간주: 도메인/정산 테스트 실패,
  컴파일·타입 오류 (assert 완화 금지)
```

여기에 `Settings → Repository → Hooks`의 **Worktree setup hooks**에 로컬 `.env` 복사 스크립트를 걸어 두면, 봇이 띄우는 워커도 바로 테스트를 돌려볼 수 있습니다.

> **주의**: 봇의 자동 감지와 스케줄은 **봇이 연결된 컴퓨터가 켜져 있고 깨어 있을 때만** 동작합니다.

---

### 참고 링크
- Orca Docs · Watch CI and fix a failing check: https://orca.dev/docs/bots/use-cases#watch-ci-and-fix-a-failing-check
- Orca Docs · Agent hooks & memory: https://orca.dev/docs/agents/hooks-memory
