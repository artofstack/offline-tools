# Offline Tools

오프라인망 PC에 옮길 설치 exe 를 만드는 데스크톱 앱입니다. 인터넷이 되는 PC에서 실행합니다. 도구마다 최신 버전을 확인하고, "업데이트 exe 만들기"나 "전체 exe 만들기"를 누르면 고른 도구의 설치 파일을 받아 체크섬과 코드 서명을 검증한 뒤 설치 프로그램 하나(`offline-tools-setup-<날짜>-<시각>.exe`)로 묶습니다.

오프라인 PC 사용자는 이 exe 하나만 받아 실행합니다. 도구 목록에 설치된 버전과 exe 에 든 버전이 나오고, 고른 도구를 설치하거나 업데이트합니다. 관리자 권한은 필요 없습니다.

## 내려받기

[Releases](https://github.com/artofstack/offline-tools/releases) 에서 `OfflineTools-Setup-<버전>.exe` 를 받아 실행합니다. Windows 64비트용이고 관리자 권한은 필요 없습니다. 화면은 한국어만 지원합니다(Korean UI only).

코드 서명이 없어서 처음 실행할 때 "Windows의 PC 보호" 창이 뜰 수 있습니다. Releases 에 적힌 SHA-256 값이 받은 파일과 같은지 확인한 다음 **추가 정보 → 실행**을 누르세요.

```powershell
Get-FileHash .\OfflineTools-Setup-*.exe -Algorithm SHA256
```

## 소스로 실행

```bash
npm install
node node_modules/electron/install.js
npm start
```

`npm install` 이 Electron 실행 파일을 받지 않는 환경이 있어서 두 번째 명령으로 직접 받습니다. 이미 받았다면 건너뛰어도 됩니다. 바탕화면에 바로가기를 만들려면 `npm run shortcut` 을 실행합니다.

## 앱 설치 파일과 버전

버전은 `package.json` 의 `version` 하나로 관리하고, 창 제목에 나옵니다. 새 버전은 변경을 모두 커밋한 뒤 다음을 실행합니다.

```bash
npm run release
```

패치 버전을 올려 `버전 x.y.z` 커밋과 `vx.y.z` 태그를 만들고, `release\OfflineTools-Setup-<버전>.exe` 를 만듭니다. 커밋하지 않은 변경이 있으면 멈춥니다. 버전을 올리지 않고 설치 파일만 다시 만들려면 `npm run dist` 입니다.

설치 파일은 관리자 권한 없이 `%LOCALAPPDATA%\Programs\OfflineTools` 에 설치하고(위치는 바꿀 수 있음) 시작 메뉴와 바탕화면에 **Offline Tools** 바로가기를 만듭니다. 새 버전은 같은 방법으로 덮어 설치합니다. 설정과 배포 기록(`%APPDATA%\offline-tools`)은 개발 실행과 함께 쓰고, 지워도 남습니다. 설치본의 기본 저장 위치는 `문서\Offline Tools` 입니다(개발 실행은 이 프로젝트의 `dist`). 앱 폴더 안은 업데이트할 때 지워지기 때문입니다.

## 쓰는 법

- 앱은 도구마다 마지막으로 배포한 버전을 기억하고 최신 버전과 비교해 상태를 정합니다. 만든 exe 는 배포한 것으로 봅니다. 가장 최근 exe 하나가 아니라 도구별 마지막 배포로 판단하므로, 일부 도구만 담은 업데이트 exe 를 만들어도 나머지 도구의 상태는 바뀌지 않습니다.

  | 상태 | 뜻 | 처음에 체크 |
  |---|---|---|
  | 새 버전 | 배포한 버전보다 새 버전이 나왔습니다. 상세 화면에 배포한 버전이 나옵니다 | 예 |
  | 배포 안 함 | 아직 배포한 적이 없습니다 | 예 |
  | ✓ 배포함 | 최신 버전을 배포했습니다 | 아니요 |
  | 확인 실패 | 최신 버전을 확인하지 못했습니다 | 아니요 |

- 왼쪽 목록은 "배포할 새 버전", "확인 실패", "최신 버전 배포함" 순서로 묶여 있습니다. 앱을 켜거나 새로고침할 때마다 "새 버전" 과 "배포 안 함" 도구가 체크됩니다. 체크는 저장하지 않으므로, 체크를 해제한 도구도 다음에는 다시 체크된 채로 나옵니다.
- "업데이트 exe 만들기" 는 체크한 도구만 exe 하나에 담습니다. 앞선 exe 를 모두 설치한 PC 용입니다. "전체 exe 만들기" 는 체크와 상관없이 모든 도구를 담습니다. 새 PC 나 업데이트를 건너뛴 PC 에는 전체 exe 를 주세요.
- 도구마다 크기와 고른 도구의 합계가 나와서, 너무 커지면 빼고 만들 수 있습니다. 크기는 받아 둔 파일이 있으면 그 크기, 없으면 `latest()` 가 `downloads` 의 `size` 로 알려 준 크기입니다. 둘 다 없으면 "받은 뒤 표시" 입니다.
- 왼쪽 목록에서 도구를 고르면 최신 버전, exe 에 넣을 파일, 배포 이력(배포한 버전, 시각, exe 와 위치)이 나옵니다. 이미 지워진 exe 는 "지워짐" 으로 나옵니다. 도구를 고른 뒤에는 위아래 방향키로 옮겨 다닐 수 있습니다. 체크박스에서 누르면 체크박스끼리 옮기고, 스페이스로 체크합니다.
- 배포 기록은 `%APPDATA%\offline-tools\history.json` 에 남습니다. 새로 불러올 때마다 저장 위치에 있는 exe 중 기록에 없는 것을 덧붙입니다. 그래서 처음 실행하면 저장 위치에 있는 exe 로 기록이 채워지고, exe 를 만든 직후 앱이 꺼져도 다음 실행 때 채워집니다. 이 파일이 깨지면 앱은 덮어쓰지 않고 오류를 보여 줍니다. 백업이 있으면 되돌리고, 없으면 파일을 지웁니다. 그러면 저장 위치에 남은 exe 로 다시 채워집니다(이미 지워진 exe 의 이력은 사라집니다).
- exe 는 만든 날짜 폴더에 `<저장 위치>\<YYYY-MM-DD>\offline-tools-setup-<YYYY-MM-DD-HHmmss>.exe` 로 생깁니다. 파일 이름이 배포 기록의 키라서 초까지 넣어, 연달아 만들어도 앞의 exe 를 덮어쓰지 않습니다. 만든 지 일주일 지난 exe 는 다음에 exe 를 만들 때 자동으로 지워집니다(비게 된 날짜 폴더도 함께). 실행 중이라 지우지 못한 exe 는 그다음에 다시 지웁니다. exe 를 지워도 배포 기록은 남습니다. 앱은 날짜 폴더 안의 exe 만 목록에 보여 주고 기록에 덧붙입니다.
- Git, DBeaver, Heynote 의 최신 버전은 GitHub API 로 확인합니다. GitHub 는 로그인 없는 조회를 공인 IP 하나에 1시간 60회까지만 받고, 같은 IP 를 쓰는 PC 가 이 횟수를 나눠 씁니다. 그래서 확인한 결과를 `%APPDATA%\offline-tools\github` 에 두고 10분 동안 다시 씁니다. 10분 안에는 새로고침해도 GitHub 에 다시 묻지 않습니다. 한도를 다 쓰면 마지막으로 확인한 버전에 "이전 확인" 을 붙여 보여 주고, 다시 확인할 수 있는 시각을 상세 화면에 알려 줍니다. 이 버전으로도 exe 를 만들 수 있습니다. 확인한 적이 없는 도구는 "확인 실패" 로 나옵니다.
- 받은 설치 파일은 `%APPDATA%\offline-tools\cache` 에 남아서, 버전이 그대로인 도구는 다시 받지 않습니다.
- 받은 설치 파일은 공식 체크섬이 있으면 그 값과 비교하고, 도구가 서명한 곳을 정해 둔 파일은 코드 서명도 확인합니다. 서명이 없거나, 서명된 뒤 바뀌었거나, 다른 곳이 서명했으면 그 파일을 지우고 exe 만들기를 멈춥니다. 받아 둔 파일도 exe 를 만들 때마다 서명을 다시 확인합니다. 체크섬은 파일과 같은 사이트에서 가져오므로 사이트가 뚫리면 함께 바뀌지만, 개발사의 서명 인증서 없이는 서명 검사를 통과하지 못합니다.

  | 도구 | 서명 확인 |
  |---|---|
  | DBeaver | `DBeaver-Setup.exe`: DBeaver Corp |
  | Git | `Git-Setup.exe`: Johannes Schindelin (Git for Windows 관리자) |
  | Node.js | `node-x64.msi`: OpenJS Foundation. zip 은 확인하지 않습니다 |
  | Python | `Python-Setup.exe`: Python Software Foundation |
  | Heynote | 없음. 공식 설치 파일이 서명돼 있지 않습니다 |
  | Herdr | 없음. 압축 파일 둘은 공식 체크섬과 비교합니다. 함께 받는 공식 코어 설치 스크립트(`core-install.ps1`)는 서명도 체크섬도 확인하지 않고 HTTPS 로만 받으며, 오프라인 PC 에서 실행됩니다. 받으면서 계산한 SHA-256 으로 옮기는 중 손상됐는지만 확인합니다 |
  | Microsoft OpenJDK 25 | 없음. zip 만 받습니다 |
  | Playwright Chromium | 없음. 서명된 파일도 공개된 체크섬도 없고, HTTPS 로만 받습니다. 받으면서 계산한 SHA-256 을 exe 에 넣어 오프라인 PC 에서 옮기는 중 손상됐는지만 확인합니다 |
- 저장 위치의 기본값은 이 프로젝트의 `dist` 폴더이고, 위쪽 "변경" 으로 바꿉니다. 바꾼 값은 `%APPDATA%\offline-tools\config.json` 에 남습니다.

## 오프라인 PC에서

- exe 를 실행하고 도구에 체크한 뒤 "설치 / 업데이트" 를 누릅니다. 설치된 버전이 다른 도구는 처음부터 체크돼 있습니다.
- 설치된 버전은 이 exe 로 설치할 때 `%LOCALAPPDATA%\Offline Tools\installed.json` 에 남긴 기록으로 압니다. 예전 zip 으로 설치했거나 직접 설치한 도구는 "설치 기록 없음" 으로 나오고, 한 번 설치하면 그 뒤로는 기록됩니다.
- exe 는 서명돼 있지 않아서 SmartScreen 이 "Windows의 PC 보호" 를 띄울 수 있습니다. "추가 정보" 에서 "실행" 을 누릅니다.

## 도구별 참고

### DBeaver

[DBeaver Community](https://github.com/dbeaver/dbeaver/releases) 의 공식 Windows x64 설치 파일(`dbeaver-ce-<버전>-windows-x86_64.exe`, JRE 포함, 약 110MB)을 넣습니다. 체크섬은 GitHub 릴리스에 공개된 SHA-256 과 비교합니다.

오프라인 PC 에서는 공식 설치 파일이 레지스트리(`...\CurrentVersion\Uninstall\DBeaver` 의 `InstallLocation`)에 남긴 위치를 찾아 그 자리를 조용히 업데이트합니다.

| 이미 설치된 DBeaver | 하는 일 |
|---|---|
| 모든 사용자용 (보통 `C:\Program Files\DBeaver`) | 관리자 권한 창(UAC)을 띄우고 `/S /allusers /D=<그 위치>` 로 업데이트합니다 |
| 현재 사용자용 (보통 `%LOCALAPPDATA%\DBeaver`) | 관리자 권한 없이 `/S /currentuser /D=<그 위치>` 로 업데이트합니다 |
| 둘 다 | 둘 다 업데이트합니다 |
| 없음 | 관리자 권한 없이 현재 사용자용으로 새로 설치합니다 (`%LOCALAPPDATA%\DBeaver`) |

- DBeaver 가 실행 중이면 설치하지 않고 멈춥니다. 닫고 다시 실행하세요.
- 연결 정보와 스크립트(`%APPDATA%\DBeaverData`)는 그대로 남습니다. 설치 폴더의 `dbeaver.ini` 를 직접 고쳤다면(메모리 설정 등) 업데이트할 때 기본값으로 돌아갑니다.
- 공식 설치 파일 없이 zip 을 직접 풀어 둔 DBeaver 는 찾지 못하고, 현재 사용자용으로 따로 설치합니다.
- 설치 옵션과 종료 코드는 DBeaver 문서 [Windows Silent Install](https://github.com/dbeaver/dbeaver/wiki/Windows-Silent-Install) 을 따릅니다.

### Microsoft OpenJDK

[Microsoft Build of OpenJDK](https://learn.microsoft.com/java/openjdk/download) 25 의 최신 빌드 zip(약 220MB)을 넣습니다. `https://aka.ms/download-jdk/microsoft-jdk-25-windows-x64.zip` 이 가리키는 파일을 받고, 같은 자리의 `.sha256sum.txt` 와 비교합니다. 버전도 이 체크섬 파일에 적힌 파일 이름에서 읽습니다.

오프라인 PC 에서는 관리자 권한 없이 `%LOCALAPPDATA%\Programs\Microsoft\jdk-25` 에 풀고, 사용자 `JAVA_HOME` 을 그 폴더로, 사용자 PATH 에 `bin` 을 넣습니다. 이전 빌드는 그 자리에서 바뀝니다.

- 사용자 `JAVA_HOME` 이 다른 JDK 를 가리키고 있었으면 바꾸고 이전 값을 로그에 남깁니다.
- 시스템 PATH 에 다른 java(예: Oracle `javapath`, MSI 로 설치한 JDK)가 있으면 그쪽이 먼저 잡힙니다. 설치 로그에 안내가 나옵니다.
- 다른 메이저 버전(21 등)을 추가하려면 `tools/msjdk/` 를 복사해 `MAJOR` 만 바꾸면 됩니다. 설치 폴더가 `jdk-<메이저>` 라서 함께 설치되지만, `JAVA_HOME` 은 마지막에 설치한 것을 가리킵니다.

### Playwright Chromium

오프라인 PC 에서는 `npx playwright install chromium` 이 Playwright CDN 에 닿지 못합니다. 그 명령이 Windows 에서 받는 브라우저 넷(Chromium, chromium-headless-shell, ffmpeg, winldd, 합쳐서 약 460MB)을 넣습니다. 버전은 이렇게 찾습니다.

1. npm 의 [`playwright-core/latest`](https://registry.npmjs.org/playwright-core/latest) 에서 Playwright 최신 버전을 읽습니다.
2. 그 릴리스 태그의 `packages/playwright-core/browsers.json` (GitHub `microsoft/playwright`)에서 브라우저별 revision 과 Chromium 의 `browserVersion` 을 읽습니다.
3. `cdn.playwright.dev` 에서 zip 을 받습니다. Chromium 두 개는 CDN 이 Google 의 Chrome for Testing 저장소로 넘겨 줍니다.

zip 에는 서명도 공개된 체크섬도 없어서 서명 검사는 하지 않습니다. 앱이 받으면서 계산한 SHA-256 을 exe 에 넣고, 오프라인 PC 는 풀기 전에 그 값과 비교합니다. 받은 zip 안에 기대한 exe 가 있는지는 exe 를 만들 때 확인하고, 없으면 Playwright 의 다운로드 구성이 바뀐 것이니 `tools/playwright-chromium/index.js` 의 표를 다시 확인해야 합니다.

오프라인 PC 에서는 관리자 권한 없이 `%LOCALAPPDATA%\ms-playwright` 에 Playwright 가 쓰는 폴더 이름으로 풉니다.

```
%LOCALAPPDATA%\ms-playwright\
  chromium-1259\                   chrome-win64\chrome.exe
  chromium_headless_shell-1259\    chrome-headless-shell-win64\chrome-headless-shell.exe
  ffmpeg-1013\                     ffmpeg-win64.exe
  winldd-1007\                     PrintDeps.exe
```

각 폴더에는 Playwright 가 설치를 마쳤다는 표시로 쓰는 빈 파일 `INSTALLATION_COMPLETE` 을 만듭니다. 그래서 오프라인 PC 에서 `npx playwright install chromium` 을 실행해도 CDN 에 접속하지 않고 "이미 설치됨" 으로 끝납니다. `DEPENDENCIES_VALIDATED` 는 만들지 않습니다. Playwright 가 의존 DLL 을 확인해야 할 때 직접 만드는 파일입니다. 이미 설치된 폴더는 건너뛰어서 다시 실행해도 같은 결과입니다. 풀다가 멈춘 폴더는 표시가 없으니 다음에 새로 풉니다.

- 프로젝트의 `playwright` 는 exe 에 든 Playwright 버전과 같아야 합니다. 브라우저 폴더 이름의 revision 이 Playwright 버전마다 정해져 있어서, 다른 버전은 이 폴더를 찾지 못합니다. 설치 창에 나오는 버전(예: `1.66.0`)을 오프라인망의 npm 저장소에서 설치하세요(`npm install -D playwright@<버전>` 또는 `@playwright/test@<버전>`).
- tag 는 Playwright 버전이 아니라 브라우저 revision 넷(`windows-x64-1259-1259-1013-1007`)입니다. Playwright 패치 버전은 브라우저가 그대로인 경우가 많아서, 그때마다 460MB 를 다시 배포하지 않습니다. 브라우저가 바뀐 릴리스만 "새 버전" 으로 나옵니다. 목록에 보이는 버전은 Playwright 와 Chromium 입니다.
- 예전 버전의 브라우저 폴더는 지우지 않습니다. 옛 Playwright 를 쓰는 프로젝트가 아직 있을 수 있어서, 설치가 끝나면 남은 폴더와 크기만 알려 줍니다. 쓰는 프로젝트가 없으면 직접 지우세요. 오프라인 PC 에서 `npx playwright install` 을 실행하면 Playwright 가 쓰지 않는다고 판단한 예전 폴더를 스스로 지우기도 합니다.
- `PLAYWRIGHT_BROWSERS_PATH` 가 있으면 그 폴더에 설치합니다(프로세스, 사용자, 시스템 순으로 찾습니다). `0`(프로젝트마다 `node_modules` 안에 설치)이나 상대 경로는 설치할 곳을 정할 수 없어서 멈추고 이유를 알려 줍니다.
- Firefox, WebKit, Edge 같은 다른 브라우저는 넣지 않습니다.

## 설치 exe 의 구조

`launcher/Setup.cs` 는 Windows 에 들어 있는 .NET Framework 4 의 `csc.exe` 로 exe 를 만들 때마다 컴파일합니다. 따로 설치할 것이 없고, C# 5 문법만 씁니다. exe 는 다음을 이어 붙인 파일입니다.

```
[런처 exe][payload.zip][manifest.json][zip 길이 u64][manifest 길이 u32]["OTSETUP1"]
```

`payload.zip` 에는 도구마다 `<id>/` 폴더가 있고, 런처는 고른 도구의 `<id>/install-offline.ps1` 을 PowerShell 로 실행해서 종료 코드 0 이면 설치 기록을 남깁니다. `manifest.json` 은 도구의 id, 이름, 설명, 버전, tag 입니다. 앱도 이 manifest 를 읽어서 각 exe 에 어떤 버전이 들었는지 배포 기록에 남깁니다.

## 도구 추가

`tools/<id>/` 폴더 하나가 도구 하나입니다. 폴더를 추가하고 앱을 다시 켜면 목록에 나옵니다. `tools/herdr/` 를 복사해서 고치는 것이 가장 빠릅니다.

```
tools/<id>/
  index.js        최신 버전과 받을 파일을 알려 준다
  bundle/         exe 에 함께 넣을 파일. install-offline.ps1 이 꼭 있어야 한다
```

`install-offline.ps1` 은 자기 폴더(`$PSScriptRoot`)의 파일로 설치하고, 실패하면 throw 해서 0 이 아닌 종료 코드로 끝나야 합니다. 출력은 설치 창의 로그에 그대로 나옵니다.

`index.js` 는 앱의 메인 프로세스(Node)에서 실행됩니다.

```js
import { fetchJson } from '../../lib/http.js';

export default {
  name: '도구 이름',
  description: '한 줄 설명',
  platform: 'Windows x64',
  homepage: 'https://example.com',

  async latest() {
    const info = await fetchJson('https://example.com/latest.json');
    return {
      version: info.version,                 // 목록에 크게 보이는 버전
      tag: `windows-x64-${info.version}`,     // 설치 여부를 이 값으로 비교한다. 버전이 바뀌면 달라져야 한다
      components: [{ name: '앱', version: info.version }], // 생략하면 version 하나만 보인다. 둘 이상이면 설치 창에 "앱 1.0, 코어 2.0" 처럼 보인다
      downloads: [
        { file: 'tool-setup.exe', url: info.url, sha256: info.sha256, size: info.size, signer: 'Example Corp' }, // sha256 은 있으면 비교한다. size 는 화면의 크기 표시용. signer 는 아래를 보세요
      ],
      vars: { VERSION_NOTE: '...' },          // bundle/ 파일의 {{이름}} 에 채울 값
      notice: undefined,                      // 있으면 상세 화면에 보여 주고 목록에 "이전 확인" 을 붙인다. 아래 GitHub 설명을 보세요
    };
  },

  // 선택. 받은 파일이 기대한 모양인지 확인하고, 아니면 throw 한다.
  async check(dir, { listArchive }) {},
};
```

GitHub 릴리스를 확인하는 도구는 `fetchJson` 대신 `lib/github.js` 의 `fetchLatestRelease('소유자/이름')` 을 쓰고, 결과의 `notice` 를 그대로 돌려주세요. 조회 한도를 아끼고, 한도에 걸리면 마지막으로 확인한 릴리스를 돌려줍니다. `tools/git/` 이 예입니다.

`signer` 는 exe, msi 에 서명한 곳의 이름(인증서의 CN)입니다. 받은 파일이 그곳의 유효한 서명을 갖지 않으면 exe 만들기가 실패합니다. 공식 설치 파일이 서명돼 있으면 꼭 넣으세요. 이름은 받은 파일의 속성 → 디지털 서명 탭이나 `(Get-AuthenticodeSignature <파일>).SignerCertificate.Subject` 로 확인합니다. 서명 없는 파일에는 넣지 않습니다.

`bundle/` 의 파일은 `{{이름}}` 자리를 채워 도구 폴더에 넣습니다. 받을 파일과 같은 이름은 쓸 수 없습니다. `vars` 말고도 다음 값을 쓸 수 있습니다. 없는 이름을 쓰면 exe 만들기가 실패합니다.

| 이름 | 값 |
|---|---|
| `{{VERSION}}`, `{{TAG}}` | `latest()` 가 돌려준 값 |
| `{{BUILT_AT}}` | 만든 날짜 (YYYY-MM-DD) |
| `{{SHA256:<파일>}}` | 받은 파일의 SHA-256. 설치 스크립트에서 옮기거나 푸는 중 손상됐는지 확인할 때 씁니다 |

줄바꿈은 CRLF 로 바뀝니다. `.cmd`, `.bat` 은 영문(ASCII)만 쓸 수 있고, 그 밖의 파일(`.ps1`, `.txt` 등)은 UTF-8 BOM 으로 저장돼서 Windows PowerShell 5.1 에서도 한글이 깨지지 않습니다.

## 라이선스

소스 코드는 [MIT](LICENSE) 입니다. 함께 넣은 Pretendard 글꼴은 [SIL OFL 1.1](public/fonts/Pretendard-LICENSE.txt) 을 따릅니다.

만든 설치 exe 에는 각 도구의 공식 설치 파일이 들어갑니다. 다른 사람에게 배포할 때는 그 도구의 라이선스와 재배포 조건을 확인하세요.
