# 두근두근 한글쓰기 (병아리의 글씨 정원)

초등 특수학급·저학년 학생이 아이패드·스마트폰에서 글자 이전 단계(선 긋기)와 자음·모음·가~하를 따라 쓰는 놀이형 앱. 정적 사이트(빌드 없음).

## 실행·확인
- 로컬: `python3 tools/serve.py` → http://localhost:5190/ (`vercel.json`의 보안 헤더를 그대로 붙여 배포와 같은 조건)
- 자동 테스트는 아직 없다. 화면을 바꾸면 1024×768, 768×1024, 375×812, 812×375에서 스크린샷으로 확인한다.
- 배포: GitHub `KimKyungmin-7788/special-hangeul-writing-app`의 `main`에 올리면 Vercel이 https://writing-in-korean.vercel.app 에 배포한다.

## 폴더 지도
- `index.html` 화면(랜딩·동의·지도·쓰기·완료, 쓰기 화면은 글자와 글자 이전 단계가 함께 씀), `app.js` 동작, `app.css` 모양
- `privacy.html`·`terms.html` 방침·약관(`/privacy`·`/terms`), `og.png` 링크 미리보기, `vercel.json` 보안 헤더(CSP)
- 지도 '📊 나의 기록'(`#report`, `renderReport`): 어디까지·최근 14일 그래프·한 줄 평가, `window.print()`로 PDF. 날마다 기록은 `dugeun-hangeul-days-v1`(이 기기에만), `logDay`가 채점마다 더한다
- `sheet.html`·`sheet.js`·`sheet.css` 펜으로 쓰는 A4 종이 활동지(`?ch=ㄱ` 글자, `?p=05` 모양). 쓰기 화면의 '종이 활동지'가 지금 글자·모양으로 새 탭에 연다(처음 실력 보기 중에만 숨김), 지도 화면에도 단추가 있다. 저장·전송 없음
- `public/img/garden/` 그림 에셋, `public/fonts/` 학교안심 둥근미소
- `design/` 컨셉 시안과 에셋 기록 — 그림을 고치거나 새로 넣을 때 `design/garden-assets.md`를 먼저 읽는다

## 절대 금지
- 쓰기 칸·채점 엔진을 복사하지 않는다. `https://hangeul-one.vercel.app/stable/hangul-writer.js`를 주소로만 불러온다.
- 엔진 저장소(`~/한글쓰기엔진`) 파일은 고치지 않는다. 엔진에 필요한 변경은 알리기만 한다.
- 학생 실명·출석 번호를 받지 않는다. 표본 작성자 코드는 서버가 매긴 `앱-고-1-001` 형식뿐이다.
- 만 14세 미만 글씨는 보내지 않는다(보호자 동의가 필요).

## 서버
- 엔진 DB(Supabase `kyungmin-main-seoul`)의 `hw_submit`(글씨·글자 이전 단계 선 보내기, 글자 이전 단계는 `P05`~`P25`와 `p_prep_step`)과 `hw_app_writer`(학년별 번호 받기)만 쓴다. 새 표·함수나 규칙 변경은 사용자 확인 뒤에 한다.
- 보내는 정보나 외부 주소를 늘리면 `privacy.html`과 `vercel.json`의 CSP를 같이 고친다.

## 학생 화면
- 학생에게 보이는 문구에 판독·서버·전송·연구 같은 개발자 말을 쓰지 않는다. 동의는 "더 좋은 한글 쓰기 자료로 써도 될까요?"처럼 묻는다.
- 점수·메달 같은 연출은 짧게 하고, 다 되면 다음 글자로 저절로 넘긴다.
- 동의는 앱을 열 때가 아니라 처음 글자를 눌러 쓰기를 시작할 때 묻는다.

## 글자 이전 단계(쓰기 준비)
- 엔진에 붙여 쓰는 부품이 없어 앱이 직접 활동지를 그린다(2026-12-09 결정). 모양·채점은 `stable/prewrite.js`를 주소로 불러오고, 4걸음·숙달 기준·연출은 `app.js`에 있다. 엔진 근거는 `~/한글쓰기엔진/docs/prewrite.md`.
- 글자 쓰기와 같은 정원 흐름(두근두근 → 꽃 도장 → 선반 → 배너 → 메달 → 저절로 다음)을 지킨다. 새 연출을 따로 만들지 않는다.
- 엔진 stable에 `stepDecision`·`MASTERY`가 올라오면 `app.js`의 `decide`·`MASTER`를 그것으로 바꾼다.

## 안내 음성
- 실력 보기 전 슬라이드 음성은 `public/audio/intro-1~4.mp3`(일레븐랩스에서 설계한 목소리 "두근두근 병아리" `TtPRIgJRQSSI3XmQK7Ln`, `eleven_v4`, 2026-12-09. 실제 어린이 목소리는 일레븐랩스가 막아서 성인 성우의 병아리 캐릭터 연기로 설계함). 앱에 파일로 넣어 두고 실행 중에는 외부를 부르지 않는다.
- `index.html`의 슬라이드 문구를 고치면 같은 목소리로 그 장의 음성을 다시 만든다.
- 채점 뒤 피드백 목소리는 `public/audio/fb/`(같은 목소리, `eleven_v4`, 2026-12-09). 엔진의 소리용 문장(`speechKo`, 모양은 `sayFor`)과 칭찬 문장 122개를 미리 만들어 두고 `index.json`(문장 → 파일)으로 찾는다. 표에 없는 문장은 글로만 보인다. 엔진이 문장을 바꾸거나 글자를 늘리면 빠진 문장을 같은 방식으로 더 만든다.
- 쓸 때 나는 연필 소리는 `public/audio/pencil.mp3`(일레븐랩스 효과음 `eleven_text_to_sound_v3`, 2026-12-09, 후보 A). `app.js`의 `pencil`이 이음매를 녹여 되풀이하고 펜 빠르기만큼 키운다. 크기는 `PENCIL_VOL`.
