# Common GUI 동기화 기록

> 원본: https://iseohyun.com/#/sh-standard/webapp-common-gui/rules/changes.md (계열: `…/series/quizquiz/rules/changes.md`)
> 이 파일은 `common-gui-sync` 절차가 고친다. 「확인한 판」 · 「계열 판」 뒤에 나온 항목과 「보류」 항목만 다음에 묻는다.

- 확인한 판: v0.7.0 (2026-12-21) — 그 전 v0.5.7 (2026-11-18)
- 화면 틀: 쓰지 않음 (자체 모드 카드·모달 화면. 화면 틀에 딸린 항목은 「해당 없음」이 기본)
- 계열: QuizQuiz 계열
- 계열 판: v0.3.0 (2026-12-21) — 그 전 v0.2.0 (2026-11-19)
- 앱의 표시: `index.html`의 `window.QUIZAPP_GUI_VERSION = "v0.3.0"`(도움말 맨 아래 「QuizQuiz 계열」 줄)

## Common 항목

| 항목 ID | 판 | 결정 | 날짜 | 메모 |
| :--- | :--- | :--- | :--- | :--- |
| auto-manual-version-sync | 다음 판(미정) | 적용 | 2026-12-22 | 유휴 시점 항상 자동 업데이트 + 도움말 버전 박스 클릭 수동 맞춤 (components/update-checker.js, main.js) |
| byos-data-standard | 다음 판(미정) | 적용 | 2026-12-22 | components/byos-core.js, components/byos-deck-store.js로 BYOS 로컬 IndexedDB + 서버 기본 정보 병렬 연동 |
| share-sheet-owner-and-mode | 다음 판(미정) | 적용 | 2026-12-22 | components/deck-studio-ui.js 공유 서랍(원본 사용자 · 업링크 새로고침/끊기 · 링크/파일복사 · 100% 폭 공유/취소) |
| series | v0.7.0 | 적용 | 2026-12-21 | 옛 계열 기록 `quizapp-common-gui.md`를 이 파일의 「계열」 · 「계열 판」 줄과 「계열 항목」 표로 합치고 지움. 도움말의 판 줄 이름 · 코드 주석을 QuizQuiz 계열로 |
| screen-axis | v0.7.0 | 해당 없음 | 2026-12-21 | 화면 틀(레일 · 패널) 없음 |
| shared-files | v0.7.0 | 보류 | 2026-12-21 | tokens.css는 쓰지 않음(퀴즈 앱은 자체 색 · 테마 체계(계열 accent-color). Common 토큰 · 테마로 옮기는 일은 따로 정함). 역할 아이콘 짝 `icon-roles.json`만 받음 |
| icon-roles | v0.7.0 | 적용 | 2026-12-21 | `icon-roles.json` 복사. 로그인 · 설정 아이콘은 이미 맞음(적합성 검사에 어긋남 없음) |
| check-app | v0.7.0 | 적용 | 2026-12-21 | 동기화 때 `check-app.mjs`로 확인(배포 단계에는 아직 안 넣음) |
| rail-icon-only | v0.6.7 | 해당 없음 | 2026-12-21 | 화면 틀(레일 · 패널) 없음 |
| docs-standard | v0.6.6 | 보류 | 2026-12-21 | 이번엔 계열 구조 동기화만(plans와 같게) |
| theme-icon | v0.6.5 | 보류 | 2026-12-21 | 퀴즈 앱은 자체 색 · 테마 체계(계열 accent-color). Common 토큰 · 테마로 옮기는 일은 따로 정함 |
| toast | v0.6.5 | 보류 | 2026-12-21 | 다음 동기화에서 |
| narrow-no-box | v0.6.5 | 보류 | 2026-12-21 | 다음 동기화에서 |
| report-card-narrow | v0.6.5 | 해당 없음 | 2026-12-21 | 슬라이드 · 보고서 · 읽어 주기 없음 |
| theme-set-2 | v0.6.4 | 보류 | 2026-12-21 | 퀴즈 앱은 자체 색 · 테마 체계(계열 accent-color). Common 토큰 · 테마로 옮기는 일은 따로 정함 |
| custom-theme | v0.6.4 | 보류 | 2026-12-21 | 퀴즈 앱은 자체 색 · 테마 체계(계열 accent-color). Common 토큰 · 테마로 옮기는 일은 따로 정함 |
| alert-dark | v0.6.4 | 보류 | 2026-12-21 | 퀴즈 앱은 자체 색 · 테마 체계(계열 accent-color). Common 토큰 · 테마로 옮기는 일은 따로 정함 |
| sea-pick | v0.6.4 | 해당 없음 | 2026-12-21 | 지도 · 일정 화면 없음 |
| map-sea | v0.6.4 | 해당 없음 | 2026-12-21 | 지도 · 일정 화면 없음 |
| map-alert | v0.6.4 | 해당 없음 | 2026-12-21 | 지도 · 일정 화면 없음 |
| map-bg | v0.6.4 | 해당 없음 | 2026-12-21 | 지도 · 일정 화면 없음 |
| map-data | v0.6.4 | 해당 없음 | 2026-12-21 | 지도 · 일정 화면 없음 |
| map-source | v0.6.4 | 해당 없음 | 2026-12-21 | 지도 · 일정 화면 없음 |
| map-download | v0.6.4 | 해당 없음 | 2026-12-21 | 지도 · 일정 화면 없음 |
| map-prefetch-setting | v0.6.4 | 해당 없음 | 2026-12-21 | 지도 · 일정 화면 없음 |
| map-edge | v0.6.4 | 해당 없음 | 2026-12-21 | 지도 · 일정 화면 없음 |
| icon-change | v0.6.3 | 보류 | 2026-12-21 | 아이콘을 바꿀 때 다시 봄 |
| system-bars | v0.6.2 | 보류 | 2026-12-21 | 계열 `system-bar-white`(흰 시스템 바)와 함께 다음에 봄 |
| cue-circle | v0.6.1 | 해당 없음 | 2026-12-21 | 슬라이드 · 보고서 · 읽어 주기 없음 |
| sentence-dblclick | v0.6.1 | 해당 없음 | 2026-12-21 | 슬라이드 · 보고서 · 읽어 주기 없음 |
| container-breakpoints | v0.6.0 | 해당 없음 | 2026-12-21 | 화면 틀(레일 · 패널) 없음 |
| overview-screen | v0.6.0 | 해당 없음 | 2026-12-21 | 지도 · 일정 화면 없음 |
| schedule-layers | v0.6.0 | 해당 없음 | 2026-12-21 | 지도 · 일정 화면 없음 |
| year-view | v0.6.0 | 해당 없음 | 2026-12-21 | 지도 · 일정 화면 없음 |
| map-zoom-pan | v0.6.0 | 해당 없음 | 2026-12-21 | 지도 · 일정 화면 없음 |
| map-edge-drawing | v0.6.0 | 해당 없음 | 2026-12-21 | 지도 · 일정 화면 없음 |
| map-tiles-prefetch | v0.6.0 | 해당 없음 | 2026-12-21 | 지도 · 일정 화면 없음 |
| map-offline | v0.6.0 | 해당 없음 | 2026-12-21 | 지도 · 일정 화면 없음 |
| map-pin | v0.6.0 | 해당 없음 | 2026-12-21 | 지도 · 일정 화면 없음 |
| autoplay-scroll-end | v0.5.9 | 해당 없음 | 2026-12-21 | 슬라이드 · 보고서 · 읽어 주기 없음 |
| item-cards | v0.5.9 | 해당 없음 | 2026-12-21 | 슬라이드 · 보고서 · 읽어 주기 없음 |
| native-overlays | v0.5.9 | 해당 없음 | 2026-12-21 | 슬라이드 · 보고서 · 읽어 주기 없음 |
| slides-palette | v0.5.9 | 해당 없음 | 2026-12-21 | 슬라이드 · 보고서 · 읽어 주기 없음 |
| slide-rate-keys | v0.5.8 | 해당 없음 | 2026-12-21 | 슬라이드 · 보고서 · 읽어 주기 없음 |
| speech-words | v0.5.8 | 해당 없음 | 2026-12-21 | 슬라이드 · 보고서 · 읽어 주기 없음 |
| caption-lines | v0.5.7 | 해당 없음 | 2026-12-21 | 슬라이드 · 보고서 · 읽어 주기 없음 |
| push | v0.5.7 | 적용 | 2026-11-18 | CharQuiz에서 옮김. 별도 Firebase 웹 앱(appId `…213177f4c7f6035ebd3881`)으로 CharQuiz와 토큰 저장소를 나눔. 서버 함수는 CharQuiz 것을 같이 씀 |
| install | v0.5.6 | 적용 | 2026-11-18 | 판을 거치지 않고 먼저 가져옴. 매니페스트·아이콘 3종 |
| update-notice | v0.5.6 | 적용 | 2026-11-18 | `components/update-checker.js`, 안내 띠는 상세 프로필 모달보다 위 |
| slide-keys | v0.5.6 | 해당 없음 | 2026-11-18 | 보고서 슬라이드가 없음 (관전 모드의 자동 넘김은 별개) |
| image-viewer | v0.5.5 | 적용 안 함 | 2026-11-18 | 도감은 자체 상세 프로필 모달을 그대로 씀 |
| report | v0.5.5 | 해당 없음 | 2026-11-18 | 발표 자료로 쓰는 문서가 없음 |

## 계열 항목

| 항목 ID | 판 | 결정 | 날짜 | 메모 |
| :--- | :--- | :--- | :--- | :--- |
| quiz-auto-manual-update | 다음 판(미정) | 적용 | 2026-12-22 | 유휴 시점 자동 맞춤(항상 적용) + 도움말 .app-version-box 클릭 수동 맞춤 |
| quiz-byos-parallel | 다음 판(미정) | 적용 | 2026-12-22 | 커스텀 문제집 제작·공유 스튜디오(deck-studio-ui.js), 불변 UUID 추적, #s/q/·#s/z/·#s/gd/·#s/url/ 수신 |
| series-quizquiz | v0.3.0 | 적용 | 2026-12-21 | Common `series`와 함께. 도움말 맨 아래 판 줄 이름을 「QuizQuiz 계열」로, `window.QUIZAPP_GUI_VERSION`을 v0.3.0으로 |
| quiz-base | v0.1.0 | 적용 | 2026-11-19 | 전체 화면 설정·리더보드·학습현황·도움말과 설정 도구 줄(알림함·도움말·공유·설치), 톱니 new 점(헤더 종은 뺌), 학습 결과표, 30초 타임어택(질문 방식이면 교차로 냄), 도감 캐릭터 길게 누르기로 힌트. 그림 문제·질문 퀴즈·상세 프로필·기록 뒤 리더보드 강조는 NameQuiz 고유로 유지. 설정의 접는 묶음은 아직 아님 |
| firebase-shared | v0.1.0 | 적용 | 2026-11-19 | quizquiz-quiz, namequiz_* 순위 |
| legacy-users | v0.1.0 | 적용 | 2026-11-19 | |
| season-stage | v0.2.0 | 적용 | 2026-11-19 | 계절 무대는 NameQuiz 고유의 캐릭터 무대 그대로, 그 위에 날씨 층(components/weather-layer.js)과 「날씨 반영」 설정 |
| guest-ranking | v0.2.0 | 적용 | 2026-11-19 | 학습 결과표·30초 결과 창 아래 로그인 안내 |
| accent-color | v0.2.0 | 적용 | 2026-11-19 | 토큰에 --accent-strong, --accent-softer 를 더 둠(NameQuiz 의 분홍 단계가 많아서) |
| combo-record | v0.2.0 | 적용 | 2026-11-19 | namequizCombo, namequizMaxCombo |
| review-always | v0.2.0 | 적용 | 2026-11-19 | 티니핑 시즌 필터를 범위로 보고 다른 시즌의 복습 캐릭터도 냄, 복습 배지는 도메인 전체 |
| notify-throttle | v0.2.0 | 적용 | 2026-11-19 | 서버 함수(QuizQuiz)라 앱은 할 일 없음 |
| combo | v0.2.0 | 적용 | 2026-11-19 | |
| install-sister | v0.2.0 | 적용 | 2026-11-19 | 자매품 링크는 사용자 요청으로 알림함이 아니라 도움말 맨 위(quiz_apps DB) |
| help-version | v0.2.0 | 적용 | 2026-11-19 | |
| system-bar-white | v0.2.0 | 적용 | 2026-11-19 | |
