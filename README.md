# Blackun's Log

GitHub Pages + Jekyll로 돌아가는 초간단 블로그입니다.
마크다운 파일만 올리면 자동으로 글이 올라갑니다.

- 주소: <https://blackun.github.io/>
- 예전(2021) 사이트 코드는 `backup-2021` 브랜치에 그대로 보관되어 있습니다.

## 글 쓰기

`_posts/` 폴더에 아래 형식으로 파일을 만들면 끝입니다.

```
_posts/2026-12-05-글-제목.md
```

파일 맨 위에 이렇게 적고 본문을 이어 씁니다. (`title`과 `date`만 있으면 됩니다.)

```markdown
---
layout: post
title: "글 제목"
date: 2026-12-05 09:00:00 +0900
category: 일상
---

본문을 마크다운으로 작성합니다.
```

- 파일 이름은 반드시 `YYYY-MM-DD-제목.md` 형식이어야 합니다. 날짜가 없으면 목록에 나오지 않습니다.
- `layout: post`는 생략해도 자동으로 적용됩니다. (`title`, `date`만 있어도 됩니다.)
- `category`는 선택입니다. `일상`이나 `AI`라고 적으면 글 목록과 글 화면에 작게 표시되고, 해당 분류 페이지(`/life/`, `/ai/`)에 모입니다. 적지 않은 글은 첫 화면에만 나옵니다.
- 파일 이름의 날짜와 frontmatter의 `date`가 다르면 `date`가 우선입니다.
- 커밋해서 `master` 브랜치에 올리면 1~2분 안에 자동으로 배포됩니다. 따로 명령을 실행할 필요가 없습니다.

## 자주 고치는 곳

| 하고 싶은 일 | 고칠 파일 |
| --- | --- |
| 블로그 제목·설명 바꾸기 | `_config.yml`의 `title`, `description` |
| 소개 페이지 내용 채우기 | `about.md` |
| 색·글꼴·폭 바꾸기 | `assets/css/style.css` 위쪽 `:root` 값 |
| 글 목록에 미리보기 문장 넣기 | 글 frontmatter에 `excerpt: "..."` |
| 머리말 메뉴 추가 | `_layouts/default.html`의 `<nav>` |
| 분류 추가 | `life.md`·`ai.md`를 본떠 분류 페이지를 만들고, `_includes/post-categories.html`의 `case` 문에 주소를 더하기 |

## 분류

글 frontmatter의 `category` 값으로 분류를 붙입니다.

| 분류 | 주소 | 그 밖에 |
| --- | --- | --- |
| `일상` | `/life/` | 일상의 기록 |
| `AI` | `/ai/` | AI와 함께 해 본 것 |
| (없음) | — | 첫 화면(`/`)에만 표시 |

## 폴더 구조

```
_config.yml          사이트 설정
index.html           글 목록 (첫 화면)
about.md             소개 페이지 (/about/)
life.md              일상 글 모음 (/life/)
ai.md                AI 글 모음 (/ai/)
_posts/              글 모음 (여기에 .md 파일 추가)
_layouts/            공통 틀 (default / post / page / section)
_includes/           날짜 옆 분류 표시 (post-categories.html)
assets/css/style.css 스타일
assets/images/       글에 넣는 사진
```

## 로컬에서 미리 보기 (선택)

Ruby와 Bundler가 설치되어 있다면:

```bash
bundle exec jekyll serve
```

`http://localhost:4000` 에서 확인할 수 있습니다. 설치 없이 바로 올리고 싶다면 그냥 GitHub에 커밋해도 됩니다.
