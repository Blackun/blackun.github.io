---
layout: post
title: "자바 25 · 코틀린 · 스프링 부트용 Orca 워크트리 환경 자동 세팅하기"
date: 2026-12-04 01:05:00 +0900
category: AI
---

클로드코드(Claude Code)와 Orca를 함께 쓰면 작업마다 새 Git Worktree를 만들어 에이전트를 병렬로 돌리게 된다. 그런데 자바 25 · 코틀린 · 스프링 부트(Gradle) 프로젝트에서 새 워크트리를 열면 바로 막히는 지점이 있다. `.gitignore`에 묶여 있는 `application-local.yml`이나 `.env`가 없어서 스프링 부트가 뜨지 않고, 프로젝트 루트의 `.gradle` 캐시나 로컬 IDE 설정도 비어 있기 때문이다.

Git Worktree는 깔끔한 새 체크아웃이기 때문에 추적되지 않는 로컬 설정·비밀키·캐시 폴더는 자동으로 따라오지 않는다. 매번 손으로 복사하는 대신, 저장소 루트에 **`orca.yaml`**과 **`.worktreeinclude`** 두 파일만 커밋해 두면 새 워크트리를 열자마자 스프링 부트 실행·테스트 환경이 자동으로 갖춰진다.

## 1. 공유할 것 vs 복사할 것 나누기 (Spring Boot / Gradle 기준)

Orca는 gitignored 경로를 새 워크트리로 가져오는 두 가지 방식을 목적에 따라 나눈다.

- **`orca.yaml`의 `worktree.sharedDirectories` (공유 링크)**: `.gradle`, `.kotlin`처럼 용량이 크고 여러 워크트리가 함께 써도 되는 캐시 디렉터리에 쓴다. 원본(Primary Checkout) 폴더를 심볼릭 링크(Windows는 디렉터리 정션)로 연결한다. 단, **`build/` 폴더는 공유하지 않는 편이 안전**하다. 두 워크트리에서 동시에 `./gradlew test`를 돌릴 때 컴파일 결과물이 서로 덮어씌워져 충돌할 수 있기 때문이다.
- **`.worktreeinclude` (독립 복사본)**: `src/main/resources/application-local.yml`, `.env`, `.idea/runConfigurations`처럼 워크트리마다 따로 수정할 수도 있는 설정·프로파일 파일에 쓴다. macOS에서는 APFS clone-copy, 그 외에는 일반 복사로 각 워크트리만의 독립 사본을 만들어 준다.

특히 `.worktreeinclude`는 클로드코드에서도 그대로 읽는 규약이라, 파일 하나만 두면 클로드코드 단독 워크트리와 Orca 양쪽에서 똑같이 동작한다.

## 2. 저장소 루트에 넣을 설정 예시

먼저 `orca.yaml`에는 공유할 Gradle/Kotlin 캐시 디렉터리를 적는다.

```yaml
# orca.yaml
worktree:
  sharedDirectories:
    - .gradle
    - .kotlin
```

다음으로 `.worktreeinclude`에는 워크트리마다 복사해 갈 로컬 설정 경로를 한 줄에 하나씩 적는다. (실제 프로젝트의 `.gitignore`에 포함된 경로만 적어야 한다.)

```text
# .worktreeinclude
.env
src/main/resources/application-local.yml
src/test/resources/application-test-local.yml
.idea/runConfigurations
```

이 두 파일에는 DB 비밀번호나 API 키 자체가 아니라 **파일 경로 목록**만 들어가므로, Git에 커밋해 팀원이나 다른 PC와 그대로 공유해도 안전하다.

## 3. 적용할 때 자주 놓치는 3가지 조건

1. **기준은 메인 체크아웃(Primary Checkout)이다**: 새 워크트리를 만들 때 `worktree.sharedDirectories`와 `.worktreeinclude`는 피처 브랜치가 아니라 Orca에 등록된 **메인 체크아웃의 파일**을 읽는다. 규칙을 바꿨다면 메인 브랜치에도 반영해 두어야 다음 워크트리부터 적용된다.
2. **반드시 `.gitignore`에 포함되고 실제로 존재하는 경로여야 한다**: 추적 중인 파일이거나 메인 체크아웃에 파일이 없으면 건너뛴다. `git check-ignore -- src/main/resources/application-local.yml`로 무시 여부를 먼저 확인하면 깔끔하다.
3. **`.worktreeinclude`는 와일드카드(`*`, `?`)와 제외(`!`) 문법을 지원하지 않는다**: 정확한 상대 경로를 적어야 하며, 복사 한도(최대 2 GiB / 50,000개 항목)가 있으므로 무거운 캐시 폴더는 반드시 `orca.yaml`의 `sharedDirectories`로 빼야 한다.

## 4. 클로드코드·오르카봇에 바로 시키는 설정 프롬프트

저장소마다 `application-local.yml` 위치나 `.idea` 무시 범위가 다르므로, 메인 체크아웃에 연결된 에이전트에게 아래 프롬프트를 그대로 붙여 넣어 초안을 잡게 하면 편하다.

```text
현재 Java 25 / Kotlin / Spring Boot(Gradle) 저장소 루트에서 gitignored 파일·폴더를 점검해서 Orca용 `orca.yaml`과 `.worktreeinclude`를 세팅해 줘.

규칙:
1. `git status --ignored -s`와 `.gitignore`를 확인해 실제로 존재하는 gitignored 경로만 추린다.
2. `.gradle`, `.kotlin`처럼 용량이 큰 캐시 디렉터리는 `orca.yaml`의 `worktree.sharedDirectories`에 넣는다. 단, `build/`는 병렬 테스트 충돌 방지를 위해 제외한다. (기존 `orca.yaml` 설정이 있으면 유지)
3. `application-local.yml`, `application-local.properties`, `.env`, 로컬 `.idea` 설정처럼 워크트리마다 독립 사본이 필요한 파일·디렉터리는 `.worktreeinclude`에 정확한 상대 경로(와일드카드 `*`/`?`, `!` 제외 문법 금지)로 넣는다.
4. `git check-ignore`로 모든 경로가 무시 상태인지 검증하고, 실제 비밀 파일이 Git에 스테이징되지 않도록 확인한다.
5. 파일을 쓰기 전에 추가·변경할 두 파일의 내용과 제외된 경로 이유를 먼저 보여 주고 내 확인을 받은 뒤 반영한다.
```

## 마무리

워크트리 병렬 작업의 핵심은 '새 작업을 여는 마찰'을 없애는 데 있다. `orca.yaml`로 Gradle 캐시를 공유하고 `.worktreeinclude`로 `application-local.yml`을 자동 복사해 두면, 새 에이전트 탭을 열자마자 망설임 없이 `./gradlew test`와 스프링 부트 서버를 바로 실행할 수 있다.

## 참고 자료

- [Orca 공식 Worktrees 가이드](https://orca.dev/docs/model/worktrees)
- [Orca 공식 GitHub 레퍼런스 (orca.yaml & .worktreeinclude)](https://github.com/stablyai/orca/blob/main/docs/site/content/docs/model/orca-yaml.mdx)
- [실전 시연 영상 — Orca ADE: FREE Tool Running 5 Agents At Once (AI Stack Engineer)](https://www.youtube.com/watch?v=i2hw-Rjnqpo)
