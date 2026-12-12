# DF Tube (Distraction Free for YouTube™)

YouTube 시청 시 홈 피드, 추천 사이드바, Shorts, 댓글, 자동재생 등 방해 요소를 선택적으로 숨길 수 있는 Chrome/Chromium 확장 프로그램입니다.

## 설치 및 업데이트 방법 (`git clone` / `git pull`)

### 1. 소스 코드 받기

처음 설치할 때:
```bash
git clone https://github.com/ropering/df.git
```

이미 받은 폴더를 최신 버전으로 업데이트할 때:
```bash
git pull
```

### 2. 브라우저에 설치하기 (Chrome / Edge)

1. 브라우저 주소창에 `chrome://extensions` (Edge는 `edge://extensions`)를 입력해 이동합니다.
2. 오른쪽 위의 **개발자 모드** 스위치를 켭니다.
3. 왼쪽 위의 **압축해제된 확장 프로그램을 로드합니다**(Edge: **압축 풀린 파일 로드**) 버튼을 클릭합니다.
4. `git clone`으로 받은 프로젝트 폴더(`manifest.json`이 있는 최상위 폴더)를 선택합니다.
5. 브라우저 우측 상단 확장 프로그램(퍼즐) 아이콘에서 **DF Tube**를 고정해 사용합니다.

> **업데이트 후 반영 방법**: `git pull`로 새 코드를 받은 뒤 `chrome://extensions` 페이지에서 **DF Tube** 카드의 **새로고침(↻)** 버튼을 누르면 즉시 반영됩니다.
