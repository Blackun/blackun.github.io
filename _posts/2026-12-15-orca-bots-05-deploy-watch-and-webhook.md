---
layout: post
title: "[Orca Bots 시리즈 ⑤] Deploy watch · Webhook 봇 — 배포 직후 장애·포함 PR 요약과 웹훅 보안 챙기기"
date: 2026-12-15 22:50:00 +0900
category: AI
tags: [Orca-Bots-시리즈, Orca, ClaudeCode, Webhook, AI, SpringBoot]
---

> **📌 Orca Bots 시리즈**
> - ① [CI failures 봇 — 깨진 빌드가 일시적 오류인지 진짜 버그인지 가려내기](https://blackun.github.io/2026/12/08/orca-bots-01-ci-failures/) (완료)
> - ② [Security check 봇 — PR 머지마다 시크릿 유출·인증 누락·인젝션 자동 감시하기](https://blackun.github.io/2026/12/10/orca-bots-02-security-check/) (완료)
> - ③ [Pull request review 봇 — 리뷰 요청마다 위험 변경·누락 테스트 짚어내기](https://blackun.github.io/2026/12/11/orca-bots-03-pr-review/) (완료)
> - ④ [Docs upkeep · Release notes 봇 — 머지된 PR과 어긋난 문서를 자동 탐지하고 릴리스 노트 초안 뽑기](https://blackun.github.io/2026/12/14/orca-bots-04-docs-upkeep-and-release-notes/) (완료)
> - ⑤ **Deploy watch · Webhook 봇 — 배포 직후 장애·포함 PR 요약과 웹훅 보안 챙기기 (현재 글)**
> - ⑥ [Daily standup notes · Linear 이슈 트리아지 봇 — 워크트리·PR·이슈 활동을 자동 요약하고 중복 이슈 분류하기](https://blackun.github.io/2026/12/16/orca-bots-06-daily-standup-and-linear-triage/) (완료)
> - ⑦ [Dependency updates · Backlog cleanup 봇 — 취약점 패키지 PR을 자동 분류하고 오래된 이슈·중복 티켓 정리하기](https://blackun.github.io/2026/12/17/orca-bots-07-dependency-updates-and-backlog-cleanup/) (완료)
> - ⑧ [Replies you owe · Email digest 봇 — 퇴근 전 밀린 Slack·Linear 답장과 답장 필요한 이메일만 골라내기](https://blackun.github.io/2026/12/22/orca-bots-08-replies-you-owe-and-email-digest/) (완료)

> 이 글의 **Deploy watch 템플릿·Webhook·보안 동작**은 [Orca 공식 문서(Use cases · Connectors · Security)](https://orca.dev/docs/bots/use-cases)를 바탕으로 정리했고, **GitHub Actions·Spring Boot 배포 파이프라인 적용 예시**는 제 개발 환경(Java 25 · Kotlin · Spring Boot)에 맞춰 덧붙였습니다.

코드가 `main`에 머지되고 배포 파이프라인이 돌기 시작하면, 정작 개발자가 가장 번거롭게 느끼는 순간은 **"방금 나간 배포에 정확히 어떤 PR이 들어갔지?"**와 **"배포가 깨졌는데 어느 커밋부터 확인해야 하지?"**를 다시 뒤적이는 때입니다.

Orca Bots의 **Deploy watch** 템플릿과 **Webhook 커넥터**를 붙이면, 배포 도구가 쏘는 HTTP 요청 한 번으로 봇이 깨어나 **이번 배포에 실린 PR 목록을 요약하고 실패한 배포를 바로 플래깅**해 줍니다.

---

### 1. Deploy watch · Webhook 동작 방식 (공식 문서 기준)

Orca 문서에 따르면 Deploy watch는 **GitHub 커넥터**와 **Webhook**을 함께 쓰는 구조입니다.

1. 봇 채팅에서 `"Set up a webhook for our deploys."`라고 말하면 자동화 카드가 생성됩니다.
2. 카드의 **Copy URL**로 웹훅 주소를 복사해 배포 도구(GitHub Actions, ArgoCD, Jenkins 등)에 붙여 넣습니다. 이때 **서명 시크릿(signing secret)**을 함께 설정할 수 있습니다.
3. 배포가 끝날 때마다 도구가 해당 URL로 POST 요청을 보내면, Orca Cloud가 요청을 받아 내 컴퓨터(또는 페어링된 서버)의 봇에게 전달합니다. (내 컴퓨터에 포트를 열 필요 없이 아웃바운드 연결로 가져옵니다.)
4. 봇은 GitHub 커넥터를 통해 **이번 배포에 포함된 PR**을 읽어 봇 채팅에 요약을 올리고, 배포가 실패했으면 이상 징후를 표시합니다.

---

### 2. Spring Boot(Gradle) 배포 워크플로에 붙이기 (활용 예시)

Java 25 · Spring Boot 프로젝트의 GitHub Actions 배포 잡 마지막 단계에 `if: always()`로 웹훅 알림 스텝을 달아 두면 성공·실패 모두 봇이 바로 받아볼 수 있습니다.

{% raw %}
```yaml
- name: Notify Orca Deploy Watch
  if: always()
  env:
    ORCA_URL: ${{ secrets.ORCA_DEPLOY_WEBHOOK_URL }}
    ORCA_KEY: ${{ secrets.ORCA_WEBHOOK_SECRET }}
  run: |
    PAYLOAD=$(jq -cn \
      --arg svc settlement-batch \
      --arg env prod \
      --arg st "${{ job.status }}" \
      --arg sha "${{ github.sha }}" \
      '{service:$svc,env:$env,status:$st,sha:$sha}')
    SIG=$(printf '%s' "$PAYLOAD" \
      | openssl dgst -sha256 -hmac "$ORCA_KEY" -hex \
      | awk '{print $2}')
    curl -sS -X POST "$ORCA_URL" \
      -H "Content-Type: application/json" \
      -H "X-Orca-Signature: sha256=$SIG" \
      -d "$PAYLOAD"
```
{% endraw %}

이렇게 보내 두면 봇 채팅에 매 배포마다 아래처럼 정리된 요약이 남습니다.

- `settlement-batch (prod)` 성공/실패 여부
- 직전 배포 SHA 이후 포함된 PR 목록 (예: 정산 배치 멱등성 키 보완, Gradle 빌드 캐시 수정 등)
- 실패 시 확인해 볼 PR·변경 파일 후보

---

### 3. 웹훅 운영 시 꼭 챙길 보안 경계 3가지

Orca 공식 보안 가이드(`Bot security`)는 웹훅이 외부 입력을 받는 통로인 만큼 세 가지를 분명히 짚니다.

1. **웹훅 URL = 실행 권한**: `Who can ask` 목록과 별개로, **웹훅 URL을 아는 사람은 누구나** 해당 자동화를 실행할 수 있습니다. URL은 반드시 GitHub Secrets 등에 숨기고, 서명 시크릿을 켜 두어야 합니다.
2. **프롬프트 인젝션 격리**: Orca는 웹훅 본문(body)을 **지시(instructions)가 아니라 정보(information)로** 표시해 봇에게 넘깁니다. 그래도 모델이 속을 가능성을 줄이려면 외부 웹훅을 받는 봇은 권한 모드를 `Ask for approval`로 두는 편이 안전합니다.
3. **유출 시 즉시 키 회전 & 보관 기간 인지**: URL이 실수로 노출됐으면 웹훅 카드의 **`Rotate key…`**로 바로 교체합니다. 또한 웹훅 요청 본문은 조회용으로 Orca Cloud에 **최대 7일** 보관되므로, 웹훅 페이로드 안에는 DB 비밀번호나 API 키 같은 민감한 값을 절대 넣지 않는 것이 좋습니다.

---

### 참고 링크
- [Orca Docs — Bot use cases (Respond to a webhook)](https://orca.dev/docs/bots/use-cases)
- [Orca Docs — Bot connectors](https://orca.dev/docs/bots/connectors)
- [Orca Docs — Bot security](https://orca.dev/docs/bots/security)
