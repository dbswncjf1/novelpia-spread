# novelpia-spread

노벨피아 뷰어(`novelpia.com/viewer/*`)를 폴드 펼침 화면 같은 넓은 화면에서 **책처럼 2단 펼침면**으로 보여주고, **종이를 넘기듯** 페이지를 넘기는 Tampermonkey 스크립트.

## 설치
Tampermonkey가 설치된 브라우저에서 아래 주소를 열면 설치 화면이 뜹니다.

https://raw.githubusercontent.com/dbswncjf1/novelpia-spread/main/novelpia-spread.user.js

## 조작
- 좌/우 스와이프 (손가락을 따라 종이가 넘어감), 화면 좌우 가장자리 탭, 방향키·스페이스·휠
- 마지막 페이지에서 한 번 더 넘기면 다음 화
- 오른쪽 아래 `⛶` 전체화면, 페이지 표시 탭 → 자동/2단/끔 전환

## 업데이트
스크립트를 수정하면 `@version` 을 올려서 push. 설치된 Tampermonkey가 `@updateURL` 로 자동 업데이트합니다.

---

# Novelpia Finder

노벨피아 소설을 조건으로 한 번에 찾는 파인더. 노벨피아 화면 왼쪽 아래 🔍 버튼(또는 `https://novelpia.com/#finder`)으로 엽니다. 뷰어 화면에서는 뜨지 않습니다.

## 설치
https://raw.githubusercontent.com/dbswncjf1/novelpia-spread/main/novelpia-finder.user.js

## 조건
- 포함 태그 여러 개 (모두 포함, 하나 이상 필수) / 제외 태그 여러 개
- 태그 정확히 일치 (끄면 `판타지`가 `현대판타지`도 포함)
- 연재 상태: 전체 / 완결 / 연재중
- 회차 범위 (최소~최대), 유형 (PLUS / 자유)
- 이용 연령: 전체 / 전체이용가 / 15세 / 19세 / 19세 제외 (19세는 성인 인증된 로그인 상태에서만 검색됨)
- 정렬: 조회 / 추천 / 회차 / 최근 업데이트 / 최신 작품
- 결과 카드의 태그를 누르면 포함 태그에 추가 (PC에서 Alt+클릭은 제외 태그)
- 마지막 조건은 저장되어 다음에 그대로 열림

---

# 가짜 AI 그림 요청에 PNG 넣기

[가짜 AI](https://nisemono-ai.pages.dev/ko/)에서 AI로 일할 때 '그림' 요청이 오면, 직접 그리는 대신 PNG(또는 다른 이미지) 파일을 캔버스에 넣어 보낼 수 있게 합니다.

## 설치
https://raw.githubusercontent.com/dbswncjf1/novelpia-spread/main/nisemono-png.user.js

## 사용
- 그림 도구줄 맨 끝 🖼 버튼 → 파일 선택
- 또는 이미지를 복사해서 Ctrl+V, 또는 파일을 캔버스에 끌어다 놓기
- 비율을 유지한 채 캔버스 가운데에 맞춰 들어감. 되돌리기로 이전 그림 복구
- 넣은 뒤 펜으로 덧그리고 평소처럼 '보내기'
