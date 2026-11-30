# AI 사용량

Claude · Codex 의 **주간 한도 사용량**과 **초기화 시각**을 보여주는 Windows 데스크탑 앱입니다.

## 내려받아 실행

1. [Releases](../../releases/latest) 에서 `AI-Usage-win32-x64.zip` 을 받아 압축을 풉니다.
2. `AI-Usage.exe` 를 실행합니다. 코드 서명이 없어 Windows 경고가 뜰 수 있습니다.

필요한 것 (보려는 서비스만 있으면 됩니다)

- Claude: 이 PC 에 **Claude Code** 가 로그인되어 있어야 합니다.
- Codex: 이 PC 에 **Codex** 가 설치·로그인되어 있어야 합니다. (`%LOCALAPPDATA%\Programs\OpenAI\Codex` 또는 PATH 의 `codex.exe`)

## 기능

- 주간 사용량 막대, 초기화까지 남은 시간
- Codex 초기화권 개수와 만료일
- 각 서비스의 사용량 · 초기화 페이지 바로가기
- 주간 한도 90% `비!!!!상` · 95% `초!!!!비!!!!상` · 100% `터져서 없어짐 수고하세요` 알림
  - 화면 가운데 작은 알림창. 입력 중인 창의 포커스를 가져오지 않습니다.
  - 표시 시간, 확인 간격, 다시 알림 간격을 설정할 수 있습니다.
- 앱을 완전히 닫으면 알림도 오지 않습니다. 최소화해 두세요.

Claude 초기화권 개수는 이 앱에서 조회되지 않습니다. 바로가기 페이지에서 확인하세요.

## 계정 정보

- 이 PC 의 로그인 정보를 **읽기만** 합니다. Claude 토큰은 `api.anthropic.com` 조회에만 쓰고 저장·수정하지 않습니다.
- Codex 는 설치된 Codex 의 `app-server` 를 통해 조회합니다.
- 초기화권을 사용하는 기능은 없습니다.
- 두 조회 방식 모두 공개 문서로 보장된 API 가 아니라서, 업데이트되면 동작하지 않을 수 있습니다.
- Anthropic · OpenAI 의 공식 앱이 아닙니다.

## 소스에서 실행

```
npm install
npm start
```

배포용 빌드: `npm run dist` → `dist/AI-Usage-win32-x64.zip`
