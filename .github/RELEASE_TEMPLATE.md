# English

## What's changed

<!-- app-update-notes:en:start -->
### Added
- **13 more AI tools tracked:** Gemini CLI, Amp, Oh My Pi, OmO Native, Goose, MiniMax Code, Jcode, Junie, OpenCodeReview, Augment Code, fx, Prime Agent, and Devin (CLI + Desktop) — 43 tools in total. (#10261d1)
- **More model brands recognized:** ERNIE, LongCat, StepFun, NVIDIA Nemotron, Devin/SWE, Thinking Machines (Inkling); Kimi's bare k2/k3 ids, Qwen qmodel, and the Muse Wonder/Glimmer/Image/Voice families. (#4811bd5)
- **5 more quota providers:** Hermes and Muse (both automatic), Gemini (web cookie), StepFun (token), and Vercel AI Gateway (API key) — 29 in total. (#45564a9)
- **Local 14-day quota history:** one sample per account per hour, kept on this machine only. Quota rows with enough history draw a sparkline and a depletion ETA. (#ec7b36b)
- **Subscription ROI in share captions:** the best plan's price vs its API-equivalent usage this month. (#3d25177)
- **Model rows auto-merge:** openrouter/claude-sonnet-4.5-20250929 and claude-sonnet-4.5 now read as one row; channel and billing data stay intact. (#3d25177)

### Fixed
- OpenCode subagent sessions (optional `parent_id`) are tagged and sorted right after their parent session. (#4811bd5)
- The share card's brand mark is the app's M, and its tagline states the real counts (43 tools · 29 quota providers, local-first).
<!-- app-update-notes:en:end -->

## Download

- **macOS Apple Silicon** — [Mini-Token-Monitor-0.1.6-arm64.dmg](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-0.1.6-arm64.dmg)
- **macOS Intel** — [Mini-Token-Monitor-0.1.6-x64.dmg](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-0.1.6-x64.dmg)
- **Windows Installer** — [Mini-Token-Monitor-Setup-0.1.6.exe](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-Setup-0.1.6.exe) (recommended)
- **Windows Portable** — [Mini-Token-Monitor-0.1.6.exe](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-0.1.6.exe) (no install required)
- **Linux x64** — [Mini-Token-Monitor-0.1.6.AppImage](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-0.1.6.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**macOS:** the app is Developer ID-signed and notarized by Apple. Open the `.dmg`, then drag Mini Token Monitor to Applications.

**Windows:** both executables are signed ([how to verify](https://github.com/clawovo/mini-token-monitor/blob/main/docs/code-signing.md#verify-a-download)).

**Linux:** mark the AppImage executable, then run it:

```bash
chmod +x "Mini Token Monitor"*.AppImage
./"Mini Token Monitor"*.AppImage
```

### Other notes

Other platforms are not pre-built — run from source per the [README](https://github.com/clawovo/mini-token-monitor#readme). The macOS `.zip` is the same app repackaged; ignore it unless you specifically need it.

### tokscale dependency

Tokscale is bundled with this app. See **Settings → Tokscale** for the exact version
and the option to download a newer version directly from npm. Tokscale is MIT,
open-source: https://github.com/junhoyeo/tokscale

</details>

---

# 中文

## 更新内容

<!-- app-update-notes:zh:start -->
### 新增
- **新增 13 款工具追蹤：** Gemini CLI、Amp、Oh My Pi、OmO Native、Goose、MiniMax Code、Jcode、Junie、OpenCodeReview、Augment Code、fx、Prime Agent、Devin（CLI 與桌面版）——共 43 款。（#10261d1）
- **新增模型品牌識別：** ERNIE、LongCat、StepFun、NVIDIA Nemotron、Devin/SWE、Thinking Machines（Inkling）；Kimi 的 k2/k3 簡寫、Qwen qmodel、Muse Wonder/Glimmer/Image/Voice 系列。（#4811bd5）
- **新增 5 個额度提供方：** Hermes 與 Muse（自動讀取本機登入）、Gemini（網頁 Cookie）、StepFun（Token）、Vercel AI Gateway（API 金鑰）——共 29 家。
- **本機 14 天额度歷史：** 每個帳號每小時取樣一次，只保存在本機。樣本足夠的额度行會顯示走勢圖與預計耗盡時間。
- **分享配文加入訂閱回本：** 訂閱月費與本月 API 等價用量的對比。（#3d25177）
- **模型行自動合併：** openrouter/claude-sonnet-4.5-20250929 與 claude-sonnet-4.5 合併為一行；渠道與計費資料保持完整。（#3d25177）

### 修复
- OpenCode 子任務會話（可選的 `parent_id`）會標記並緊跟在父會話後面。（#4811bd5）
- 分享卡片的品牌標記改為應用的 M，副標題使用真實數量（43 款工具 · 29 家额度提供方，本機優先）。
<!-- app-update-notes:zh:end -->

## 下载

- **macOS Apple Silicon** — [Mini-Token-Monitor-0.1.6-arm64.dmg](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-0.1.6-arm64.dmg)
- **macOS Intel** — [Mini-Token-Monitor-0.1.6-x64.dmg](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-0.1.6-x64.dmg)
- **Windows 安装版** — [Mini-Token-Monitor-Setup-0.1.6.exe](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-Setup-0.1.6.exe)（推荐）
- **Windows 便携版** — [Mini-Token-Monitor-0.1.6.exe](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-0.1.6.exe)（免安装）
- **Linux x64** — [Mini-Token-Monitor-0.1.6.AppImage](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-0.1.6.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**macOS：** 应用已使用 Developer ID 签名并通过 Apple 公证。打开 `.dmg`，然后把 Mini Token Monitor 拖到 Applications。

**Windows：** 两个可执行文件均已签名（[查看验证方法](https://github.com/clawovo/mini-token-monitor/blob/main/docs/code-signing.md#verify-a-download)）。

**Linux：** 先给 AppImage 执行权限，然后运行：

```bash
chmod +x "Mini Token Monitor"*.AppImage
./"Mini Token Monitor"*.AppImage
```

### 其他说明

其他平台暂不提供预构建版本，请参考 [README](https://github.com/clawovo/mini-token-monitor#readme) 从源码运行。macOS 的 `.zip` 只是同一个 app 的重新打包版本，除非你明确需要，否则可以忽略。

### tokscale 依赖

Tokscale 已随应用内置。你可以在 **设置 → Tokscale** 查看确切版本，
也可以直接从 npm 下载更新版本。Tokscale 是 MIT 开源项目：
https://github.com/junhoyeo/tokscale

</details>

---

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/clawovo/mini-token-monitor/compare/v0.1.4...v0.1.6">v0.1.4...v0.1.6</a></summary>

<!-- github-generated-release-notes -->

</details>

<details>
<summary>繁體中文 · 한국어 · 日本語</summary>

<details>
<summary><strong>繁體中文</strong></summary>

## 繁體中文

## 更新內容

<!-- app-update-notes:zh-TW:start -->
### 新增
- **新增 13 款工具追蹤：** Gemini CLI、Amp、Oh My Pi、OmO Native、Goose、MiniMax Code、Jcode、Junie、OpenCodeReview、Augment Code、fx、Prime Agent、Devin（CLI 與桌面版）——共 43 款。
- **新增模型品牌識別：** ERNIE、LongCat、StepFun、NVIDIA Nemotron、Devin/SWE、Thinking Machines（Inkling）；Kimi 的 k2/k3 簡寫、Qwen qmodel、Muse Wonder/Glimmer/Image/Voice 系列。
- **新增 5 個額度提供方：** Hermes 與 Muse（自動讀取本機登入）、Gemini（網頁 Cookie）、StepFun（Token）、Vercel AI Gateway（API 金鑰）——共 29 家。（#45564a9）
- **本機 14 天額度歷史：** 每個帳號每小時取樣一次，只保存在本機。樣本足夠的額度行會顯示走勢圖與預計耗盡時間。（#ec7b36b）
- **分享配文加入訂閱回本：** 訂閱月費與本月 API 等價用量的對比。
- **模型行自動合併：** openrouter/claude-sonnet-4.5-20250929 與 claude-sonnet-4.5 合併為一行；渠道與計費資料保持完整。

### 修復
- OpenCode 子任務會話（可選的 `parent_id`）會標記並緊跟在父會話後面。
- 分享卡片的品牌標記改為應用的 M，副標題使用真實數量（43 款工具 · 29 家額度提供方，本機優先）。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **macOS Apple Silicon** — [Mini-Token-Monitor-0.1.6-arm64.dmg](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-0.1.6-arm64.dmg)
- **macOS Intel** — [Mini-Token-Monitor-0.1.6-x64.dmg](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-0.1.6-x64.dmg)
- **Windows 安裝版** — [Mini-Token-Monitor-Setup-0.1.6.exe](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-Setup-0.1.6.exe)（推薦）
- **Windows 便攜版** — [Mini-Token-Monitor-0.1.6.exe](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-0.1.6.exe)（免安裝）
- **Linux x64** — [Mini-Token-Monitor-0.1.6.AppImage](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-0.1.6.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 추가
- **13개 도구 추적 추가:** Gemini CLI, Amp, Oh My Pi, OmO Native, Goose, MiniMax Code, Jcode, Junie, OpenCodeReview, Augment Code, fx, Prime Agent, Devin(CLI·데스크톱) — 총 43개. (#10261d1)
- **모델 브랜드 인식 추가:** ERNIE, LongCat, StepFun, NVIDIA Nemotron, Devin/SWE, Thinking Machines(Inkling); Kimi k2/k3 축약 id, Qwen qmodel, Muse Wonder/Glimmer/Image/Voice 계열. (#4811bd5)
- **할당량 공급자 5곳 추가:** Hermes와 Muse(자동), Gemini(웹 쿠키), StepFun(토큰), Vercel AI Gateway(API 키) — 총 29곳. (#45564a9)
- **로컬 14일 할당량 히스토리:** 계정별 1시간마다 샘플을 기록하며 이 기기에만 저장합니다. 히스토리가 충분한 할당량 행에 스파크라인과 소진 예상 시각이 표시됩니다. (#ec7b36b)
- **공유 문구에 구독 ROI:** 이번 달 API 환산 사용량 대비 플랜 가격. (#3d25177)
- **모델 행 자동 병합:** openrouter/claude-sonnet-4.5-20250929과 claude-sonnet-4.5가 한 행으로 표시됩니다. 채널·과금 데이터는 그대로 유지됩니다. (#3d25177)

### 수정
- OpenCode 하위 작업 세션(선택적 `parent_id`)에 태그를 붙여 부모 세션 바로 뒤에 정렬합니다. (#4811bd5)
- 공유 카드 브랜드 마크가 앱의 M으로 바뀌었고 부제목에 실제 수치(43개 도구 · 29개 공급자, 로컬 우선)를 표시합니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **macOS Apple Silicon** — [Mini-Token-Monitor-0.1.6-arm64.dmg](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-0.1.6-arm64.dmg)
- **macOS Intel** — [Mini-Token-Monitor-0.1.6-x64.dmg](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-0.1.6-x64.dmg)
- **Windows 설치 버전** — [Mini-Token-Monitor-Setup-0.1.6.exe](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-Setup-0.1.6.exe) (권장)
- **Windows 포터블 버전** — [Mini-Token-Monitor-0.1.6.exe](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-0.1.6.exe) (설치 필요 없음)
- **Linux x64** — [Mini-Token-Monitor-0.1.6.AppImage](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-0.1.6.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 追加
- **13 ツールの追跡を追加：** Gemini CLI、Amp、Oh My Pi、OmO Native、Goose、MiniMax Code、Jcode、Junie、OpenCodeReview、Augment Code、fx、Prime Agent、Devin（CLI・デスクトップ）— 計 43。（#10261d1）
- **モデルブランド認識を追加：** ERNIE、LongCat、StepFun、NVIDIA Nemotron、Devin/SWE、Thinking Machines（Inkling）。Kimi の k2/k3 短縮 id、Qwen qmodel、Muse Wonder/Glimmer/Image/Voice 系列。（#4811bd5）
- **クォータ提供元を 5 つ追加：** Hermes と Muse（自動）、Gemini（Web Cookie）、StepFun（トークン）、Vercel AI Gateway（API キー）— 計 29。（#45564a9）
- **ローカル 14 日間のクォータ履歴：** アカウントごとに 1 時間おきにサンプリングし、この端末にのみ保存します。履歴が十分な行にはスパークラインと枯渇見込み時刻を表示します。（#ec7b36b）
- **共有文にサブスクリプション ROI を追加：** プラン料金と今月の API 換算使用量の対比。（#3d25177）
- **モデル行の自動マージ：** openrouter/claude-sonnet-4.5-20250929 と claude-sonnet-4.5 を 1 行に。チャネル・課金データはそのまま保持します。（#3d25177）

### 修正
- OpenCode のサブエージェントセッション（任意の `parent_id`）にタグを付け、親セッションの直後に並べます。（#4811bd5）
- 共有カードのブランドマークをアプリの M に変更し、サブタイトルに実数（43 ツール · 29 提供元、ローカル優先）を表示します。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **macOS Apple Silicon** — [Mini-Token-Monitor-0.1.6-arm64.dmg](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-0.1.6-arm64.dmg)
- **macOS Intel** — [Mini-Token-Monitor-0.1.6-x64.dmg](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-0.1.6-x64.dmg)
- **Windows インストーラー** — [Mini-Token-Monitor-Setup-0.1.6.exe](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-Setup-0.1.6.exe)（推奨）
- **Windows ポータブル版** — [Mini-Token-Monitor-0.1.6.exe](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-0.1.6.exe)（インストール不要）
- **Linux x64** — [Mini-Token-Monitor-0.1.6.AppImage](https://github.com/clawovo/mini-token-monitor/releases/download/v0.1.6/Mini-Token-Monitor-0.1.6.AppImage)

</details>

</details>
