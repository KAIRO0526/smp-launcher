# SMP Launcher

A free, non-commercial launcher for a private Minecraft: Java Edition server with up to 20 friends. It sets up the game, the mods and Java for our server.

- It is based on the open-source [Helios Launcher](https://github.com/dscalzi/HeliosLauncher) by Daniel Scalzi.
- Players sign in with their own Microsoft account on Microsoft's sign-in page. The launcher never sees their password.
- The access is only used to load the player's Minecraft profile and to start the game. Login tokens are stored only on the player's computer.
- When a player joins our server, the server asks which mods are loaded. Only their IDs and versions are sent, and only to our server.
- Players need their own copy of Minecraft: Java Edition.
- It is still in development.

NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.

---

친구들과 함께하는 마인크래프트 SMP 서버 전용 런처입니다.

Daniel Scalzi가 만든 [Helios Launcher](https://github.com/dscalzi/HeliosLauncher)를 바탕으로 만들었습니다.

## 설치하기

윈도우 10과 11(64비트)에서 쓸 수 있습니다.

1. [SMP-Launcher-setup.exe](https://github.com/KAIRO0526/smp-launcher/releases/latest/download/SMP-Launcher-setup.exe)를 내려받아 실행합니다.
2. "Windows의 PC 보호" 창이 나오면 **추가 정보**를 누르고 **실행**을 누릅니다. 설치 파일에 유료 서명이 없어서 나오는 창입니다.
3. 런처를 켜고 마인크래프트를 산 Microsoft 계정으로 로그인합니다. 게임과 모드, Java는 런처가 알아서 내려받습니다.

새 버전이 나오면 런처가 알아서 내려받고, 런처를 닫을 때 설치합니다. 바로 설치하려면 설정의 **업데이트**에서 **지금 설치**를 누르세요.

윈도우 11의 **스마트 앱 컨트롤**이 켜져 있으면 서명이 없는 프로그램은 설치할 수 없습니다. 이 앱만 허용하는 방법은 없고, [Microsoft의 안내](https://support.microsoft.com/ko-kr/windows/security/threat-malware-protection/smart-app-control-frequently-asked-questions)대로 끄면 설치할 수 있습니다. 끄면 다른 프로그램도 검사하지 않으므로 컴퓨터 주인이 직접 정하세요.

## 코드로 실행하기

맥에서는 이 방법으로 켭니다. [Node.js](https://nodejs.org/) 22가 필요합니다. 이 폴더에서 아래 명령을 차례로 실행하세요.

```console
npm install
npm start
```

## 서버 주소와 모드 바꾸기

서버 주소, 모드, 게임 버전은 [`distro/config.toml`](distro/config.toml)에서만 바꿉니다. 모드는 한 줄에 하나씩 적고, 뺄 때는 그 줄을 지웁니다.

바꾼 뒤에는 이 폴더에서 차례로 하세요.

1. `npm run distro`: 배포 파일을 새로 만듭니다. 버전과 함께 필요한 모드를 공식 출처에서 확인하고, 잘못 적은 곳이 있으면 알려 줍니다.
2. `npm run distro:test`: 올리기 전에 이 컴퓨터에서만 시험합니다.
3. 바뀐 `distro` 폴더를 GitHub의 `main` 브랜치에 올립니다. 몇 분 뒤에 런처를 다시 켜면 모두 새 설정을 받습니다.

`npm start`와 설치한 런처는 GitHub에 올라가 있는 배포 파일을 씁니다. 친구가 파일을 내려받지 못한다고 하면 `npm run distro`를 다시 실행해 보세요. Modrinth에서 지워진 모드가 있으면 이름이 나옵니다.

다른 사람이 만든 모드 파일은 이 저장소에 없습니다. 런처가 [Modrinth](https://modrinth.com)와 [Fabric](https://fabricmc.net)의 공식 주소에서 직접 내려받습니다. 우리가 직접 만든 모드만 `distro/own-mods`에 넣어 나눠 줍니다.

서버에서 모드 검사를 쓰고 있다면, 모드를 바꾼 뒤에 [서버의 허용 목록도 새로 저장](modcheck/README.md#런처의-모드를-바꿨을-때)하세요.

서버 주소는 배포 파일에 그대로 적히므로 누구나 볼 수 있습니다. 서버의 화이트리스트를 꼭 켜 두세요.

## 모드 검사

### 런처의 검사

유저는 런처에서 모드를 추가할 수 없습니다. 게임을 켜기 직전에 런처가 아래 내용을 확인하고, 문제가 있으면 게임을 켜지 않고 이유와 이름을 보여 줍니다. 유저의 파일은 지우지 않습니다.

- 인스턴스의 `mods` 폴더에 서버에서 정하지 않은 jar가 있는지
- 내려받은 모드, 라이브러리, 게임 본체의 해시가 정해진 값과 같은지
- 설정의 JVM 옵션이 메모리와 GC를 조정하는 옵션인지. 나머지는 모드를 끼워 넣는 데 쓸 수 있어서 모두 막습니다.

`JAVA_TOOL_OPTIONS` 같은 환경 변수에 적은 JVM 옵션은 게임에 전달하지 않습니다.

Fabric은 모드 안에 들어 있는 모드를 `.fabric/processedMods` 폴더에 풀어 둡니다. 그 파일의 내용이 원래와 다르면 런처가 이름 끝에 `.old`를 붙이고, Fabric이 올바른 파일을 다시 풉니다.

런처는 유저의 컴퓨터에서 돌아가므로 이 검사만으로 모드를 완전히 막을 수는 없습니다. 런처나 Java를 직접 고치는 사람, 다른 런처로 접속하는 사람은 막지 못합니다. 그래서 서버에서도 검사합니다.

### 서버의 검사

플레이어가 접속하면 서버 플러그인이 켜져 있는 모드의 ID와 버전을 물어보고 허용 목록과 비교합니다. 다르거나 10초 안에 답이 없으면 킥합니다. 설치와 명령어는 [`modcheck/README.md`](modcheck/README.md)에 있습니다.

**이 검사도 완벽한 핵 방지는 아닙니다.** 목록은 플레이어의 컴퓨터가 보내므로 조작할 수 있습니다. 허용된 모드와 같은 ID와 버전을 쓰는 핵, Fabric 모드가 아닌 핵이나 매크로도 찾지 못합니다. 실수로 모드를 넣은 사람과 다른 런처로 접속한 사람을 걸러 내는 용도로 쓰세요.

## 침대 우선 스폰

랜덤스폰 플러그인이 있어도 침대에서 살아나게 하는 서버 플러그인입니다. 설치 방법은 [`bedspawn/README.md`](bedspawn/README.md)에 있습니다.

## 새 버전 내기

런처의 코드나 그림을 바꿨을 때만 필요합니다. 서버 주소와 모드는 새 버전을 내지 않아도 바뀝니다.

1. 이 폴더에서 `npm version patch --no-git-tag-version`을 실행해 버전을 올리고, 바뀐 파일을 GitHub의 `main` 브랜치에 올립니다.
2. GitHub 저장소의 [Actions](https://github.com/KAIRO0526/smp-launcher/actions/workflows/build.yml)에서 **Run workflow**를 누릅니다. 윈도우 설치 파일이 몇 분 안에 만들어집니다.
3. [Releases](https://github.com/KAIRO0526/smp-launcher/releases)에 생긴 초안(Draft)을 열어 설명을 고치고 **Publish release**를 누릅니다. 그때부터 친구들이 내려받을 수 있고, 이미 설치한 런처도 새 버전을 받습니다.

윈도우 컴퓨터에서는 `npm run dist:win`으로도 만들 수 있습니다. 결과물은 `dist` 폴더에 생기고 어디에도 올라가지 않습니다.

## 바꿀 수 있는 것

| 내용 | 파일 |
| ---- | ---- |
| 서버 주소, 모드, 게임 버전 | `distro/config.toml` |
| 허용할 JVM 옵션 | `app/assets/js/launchguard.js`의 `TUNING_OPTIONS` |
| 배포 파일을 올린 주소 | `app/assets/js/distromanager.js`의 `REMOTE_DISTRO_URL` |
| 소식 주소(RSS). 비워 두면 "소식" 버튼이 보이지 않음 | `distro/build.js`의 `rss` |
| 런처 이름, 환영 문구, 링크 | `app/assets/lang/_custom.toml` |
| 그 밖의 화면 문구 | `app/assets/lang/ko_KR.toml` |
| 자동 업데이트 주소 | `electron-builder.yml`의 `publish` |
| Azure 클라이언트 ID | `app/assets/js/ipcconstants.js` |

## 이미지

같은 이름과 형식으로 덮어쓰면 됩니다.

| 파일 | 쓰이는 곳 | 크기 |
| ---- | --------- | ---- |
| `app/assets/images/SealCircle.png` | 화면 안의 로고, 서버 아이콘, macOS와 Linux의 창 아이콘 | 512×512 |
| `app/assets/images/SealCircle.ico` | Windows의 앱, 설치 파일, 창 아이콘 | 16, 24, 32, 48, 64, 128, 256 |
| `app/assets/images/Loading.png` | 로딩 화면의 움직이는 그림 (APNG). 화면에는 3배로 나옴 | 96×96 |
| `app/assets/images/minecraft.icns` | macOS에서 실행한 게임의 Dock 아이콘 | 16, 32, 48, 128, 256 |
| `app/assets/images/backgrounds/0.jpg` | 배경 | 16:9, 1920×1080 이상 권장 |
| `build/icon-mac.png` | macOS의 앱 아이콘. 둥근 모서리와 여백이 있어야 함 | 1024×1024 |
| `build/icon.png` | Linux의 앱 아이콘 | 1024×1024 |

배경을 여러 장 쓰려면 `1.jpg`, `2.jpg`처럼 번호를 이어서 넣으세요. 켤 때마다 하나를 무작위로 고릅니다.

## 콘솔

`Ctrl + Shift + I`를 누르면 개발자 콘솔이 열립니다. 무슨 내용인지 모르는 코드는 붙여 넣지 마세요. 계정을 빼앗길 수 있습니다.

## 원작과 라이선스

- 원작자: Daniel Scalzi
- 원본 저장소: https://github.com/dscalzi/HeliosLauncher
- 라이선스: [LICENSE.txt](LICENSE.txt) (MIT)
