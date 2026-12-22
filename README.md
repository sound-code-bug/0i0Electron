# 0i0 Studio Desktop

0i0 Studio is an AI agent desktop workbench built with **Electron + React 19 + TypeScript + Vite + Tailwind CSS v4**. It brings together chat, agents (characters), skill & tool extensions, scheduled tasks, image / video generation, voice, memory and local desktop capabilities in a single client.

This document covers installation, startup, feature usage, as well as building, releasing and troubleshooting.

English | [简体中文](README.zh-CN.md)

---

## 1. Requirements

| Item | Requirement |
| --- | --- |
| OS | Windows 10 / 11 x64 (the desktop control helper and NSIS installer currently support Windows only) |
| Node.js | `>= 20.19.0` or `>= 22.12.0` |
| Package manager | pnpm |
| Backend | Development defaults to the local backend `http://127.0.0.1:8002`; can be switched to online endpoints |
| Desktop helper build | Windows built-in `.NET Framework 4.x` and `csc.exe`; no additional .NET SDK required |

---

## 2. Quick Start

```sh
# 1. Enter the project directory
cd 0i0Electron

# 2. Install dependencies
pnpm install

# 3. Start development
pnpm dev
```

`pnpm dev` runs the following steps:

1. Runs `scripts/build-desktop-helper.mjs` to compile the desktop control helper `DesktopHelper.exe` with the system `csc.exe` on Windows (skipped automatically on non-Windows platforms).
2. Starts the Vite dev server at `http://127.0.0.1:5173` (fixed port, no automatic fallback).
3. `vite-plugin-electron` compiles `electron/main` and `electron/preload` into `dist-electron/` and launches the Electron window.

Vite dev proxy rules (see `vite.config.ts`):

| Path | Target | Description |
| --- | --- | --- |
| `/Api` | `VITE_API_PROXY_TARGET` (default `http://127.0.0.1:8002/api/v1`) | Strips the `/Api` prefix and forwards, supporting WebSocket and SSE streams |
| `/attach` | `VITE_ATTACH_PROXY_TARGET` (default `http://127.0.0.1:8002`) | Serves avatars and attachments from the same origin |
| `/ws` | `wss://0i0.com.cn:8092` | Real-time messaging channel |

> If you land on the login page on first launch, click "填入演示账号" (fill demo account) to try it quickly: account `13800000000`, password `Story@1234`.

### Browser preview only (without Electron)

```sh
pnpm exec vite --config vite.web.config.ts
```

The browser preview runs at `http://127.0.0.1:5174`. It has no Electron main-process capabilities (settings open as a modal, and desktop control, WeChat binding, local file reading, etc. are unavailable). It is only for debugging pages and styles.

---

## 3. Environment Variables

Development config lives in `.env.development`, production config in `.env.production`.

### `.env.development` (defaults to the local backend)

| Variable | Default | Description |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `/Api` | Unified prefix for frontend requests |
| `VITE_API_PROXY_TARGET` | `http://127.0.0.1:8002/api/v1` | API target for the dev proxy |
| `VITE_ATTACH_BASE_URL` | `/` | Attachment prefix, served via same-origin `/attach` |
| `VITE_ATTACH_PROXY_TARGET` | `http://127.0.0.1:8002` | Attachment target for the dev proxy |
| `VITE_USE_MOCK` | `false` | Whether mock data is enabled |
| `VITE_REQUEST_TIMEOUT` | `60000` | Request timeout (ms) |
| `VITE_UPDATE_API_BASE` | `/Api` | Update check API prefix |

To temporarily debug against the online backend, switch `VITE_API_PROXY_TARGET`, `VITE_ATTACH_BASE_URL` and `VITE_ATTACH_PROXY_TARGET` back to the online addresses noted in the comments at the end of the file.

### `.env.production`

| Variable | Description |
| --- | --- |
| `VITE_API_BASE_URL` | Web build uses same-origin `/Api` |
| `VITE_API_PROXY_TARGET` | Nginx internal proxy target for web deployment |
| `VITE_DESKTOP_API_BASE_URL` | Independent backend entry used directly by the desktop client: `https://0i0.com.cn:8088/Api` |
| `VITE_ATTACH_BASE_URL` | Attachment base URL for the desktop client |
| `VITE_WS_URL` | Real-time messaging WebSocket URL |
| `VITE_UPDATE_API_BASE` / `VITE_UPDATE_ATTACH_BASE` | Auto-update API and attachment URLs |

In addition, the Google sign-in Client ID can be overridden via `VITE_GOOGLE_CLIENT_ID` (see `src/pages/login/README.md`).

---

## 4. Available Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Build the desktop control helper and start Vite + Electron dev environment |
| `pnpm helper:build` | Rebuild only the Windows desktop control helper `DesktopHelper.exe` |
| `pnpm build` | Build the renderer and package the desktop installer |
| `pnpm release:patch` | Bump the patch version, then build and package |
| `pnpm release:minor` | Bump the minor version, then build and package |
| `pnpm release:major` | Bump the major version, then build and package |
| `pnpm version:show` | Print the version resolved by the version management script |
| `pnpm preview` | Locally preview the `vite build` output |
| `pnpm typecheck` | Run TypeScript type checking for renderer and Electron configs separately |

Run tests (test files live next to source, named `*.test.ts`):

```sh
pnpm exec vitest run
```

---

## 5. Feature Guide

### 1. Login & Account

- Entry: `/login`. The login page keeps the top menu bar but hides the sidebar.
- Supports phone, email and username + password sign-in, with a plaintext / masked password toggle.
- Supports registration (phone / email verification code, 60-second cooldown), forgot password, and WeChat / Google third-party sign-in.
- Demo account: `13800000000` / `Story@1234` (one-click fill on the login page).
- Unauthenticated access to business pages is intercepted by `AuthGuard` and redirected to login; signing out clears local user state (notifications, message cache, pins, permissions, memory, etc.).

### 2. Main UI & Navigation

The left sidebar has three sections (collapses into a drawer on narrow screens ≤ 900px):

| Section | Pages |
| --- | --- |
| Workspace | Chat workbench `/`, Session center `/dialogue`, Scheduled tasks `/scheduled-tasks` |
| Discover & Create | Character plaza `/characters/agents`, Extension center `/extensions`, My creations `/scenes`, Image generation `/imageGeneration`, Video generation `/videoGeneration` |
| Account | My voice profiles `/voice-profiles`, Notifications `/notifications`, Credits recharge `/recharge`, Personal center `/personal` |

The desktop client also has a global menu bar (File / Edit / View / Tools / Window / Help) supporting theme switching (light / dark / system), zoom, fullscreen, developer tools, update check, etc.

Common shortcuts:

| Shortcut | Action |
| --- | --- |
| `Ctrl+1` ~ `Ctrl+9` | Switch to the 1st ~ 9th sidebar item |
| `Ctrl+N` | New conversation |
| `Ctrl+,` | Open settings |
| `Ctrl+B` | Show / hide sidebar |
| `Ctrl+Shift+B` | Show / hide application menu |
| `F11` | Toggle fullscreen |
| `F12` / `Ctrl+R` | Developer tools / reload |
| `F1` | Help & feedback |
| `Ctrl+Shift+U` | Check for updates |

### 3. Chat Workbench & Session Center

- **Chat workbench** `/`: Start or continue conversations with agents; supports attachment upload, emoji panel, model switching, tool call process display, reasoning display, file change cards, image / video messages, voice input, etc.
- **Session center** `/dialogue`: Manage conversation history with search, pinning, grouping and character switching; expand character info and browser tabs in the sidebar, and open a separate voice call window or Computer Use flow.
- **Scheduled tasks** `/scheduled-tasks`: Create and manage recurring or one-off tasks; the client polls in the background and notifies via messages.

### 4. Extension Center (Skills & Tools)

The extension center is the main entry for managing agent capabilities, with three pages: Discover, Installed and Create.

#### 4.1 Discover `/extensions`

- The page uses a "left categories + right content" layout: the left lists "All" and each category with counts; the right contains search, type switch, sorting and a card grid.
- Switch between **Skill / Tool**:
  - **Skill**: reusable methods and instructions; once installed they are written to the local skill directory and provide methods to agents on demand.
  - **Tool**: executable capabilities; once installed the model can call them directly.
- Supports keyword search, category filtering, sorting by default / install count, etc.
- Cards show icon, name, description, category and install count; actions include install, enable, disable and view details.

#### 4.2 Installed `/extensions/installed`

- Top filters: "All / Enabled / Disabled" with counts.
- Skills support enable, disable and uninstall; tool extensions support install / uninstall (disable).
- Load failures, state update failures and local directory sync failures all show explicit text messages, not color alone.
- Sync: after sign-in the client syncs server-enabled skills to the local directory; disabling or uninstalling removes the local copy in sync.

#### 4.3 Create Private Skill Extension `/extensions/create`

Used to create or edit your own skill extension and submit it for review:

- Basic info: name, invocation name (lowercase letters / digits / hyphens / underscores), description, icon, category, version.
- Triggers & instructions: up to 8 trigger words, each ≤ 12 chars; "When to use" ≤ 500 chars.
- Instruction body: ≤ 4000 chars, with a built-in template covering "Goal / When to use / Steps / Output requirements / Failure handling".
- Supports saving drafts (for editing existing extensions) and submitting for review.

#### 4.4 Local Skill Directory

- Development: `skill/uid-<UID>/<skill ID>-<name>/SKILL.md` under the project root.
- Installed build: `skill/` next to the executable.
- Skills are isolated per signed-in user UID; the main process watches the skill directory and hot-reloads the registry, and switching accounts does not carry over the previous account's skills.

### 5. Character Plaza, Creation & Generation

- **Character plaza** `/characters/agents`: Browse, search and create agent characters; open `/characters/agent` for details/editing, `/characters/skill` for character skills, and `/characters/story` for story characters.
- **My creations** `/scenes`: Manage creation scenes and story / character projects, with creation (`/scenes/create`) and detail views.
- **Image generation** `/imageGeneration`: Prompt, style selection, reference image selection (separate reference picker window), generation history and fullscreen preview.
- **Video generation** `/videoGeneration`: Choose models and reference materials to generate videos, with preview and download.
- **My voice profiles** `/voice-profiles`: Manage voice profiles used for voice calls / synthesis.
- **Memory** `/memory`: View and organize agent memory with memory core, 3D relation graph and memory nebula views.

### 6. Notifications, Recharge & Personal Center

- **Notifications** `/notifications` (also the bell popover in the menu bar): View unread notifications, mark all read, and jump to the related conversation or page.
- **Credits recharge** `/recharge`: Choose a plan and payment method and pay by QR code; recharge records at `/recharge/records`.
- **Personal center** `/personal`: View and edit profile, avatar and account info.

### 7. Settings

On desktop, clicking settings opens a separate settings window `/settings-window` that can be moved to a second monitor and used alongside the main window; in browser preview it falls back to a modal. Settings has 5 panels:

| Panel | Main features |
| --- | --- |
| Account | Profile, change password, third-party / WeChat binding, privacy & security |
| General | Theme, language, font size, model preferences, max output length, etc. |
| Models | Manage built-in providers and custom models; enter local API keys for custom models |
| Data & Memory | Memory management (cloud / local), data export, local data & cache |
| Help & Feedback | FAQ, feedback entry, version and update check |

### 8. Model API Keys (locally encrypted)

- The client contains **no hard-coded keys**; API endpoints come from environment variables and API keys are entered by users under "Settings → Models".
- Keys are encrypted by the Electron main process with `safeStorage` and stored in `<userData>/user-model-keys.enc` (DPAPI on Windows, bound to the current system user).
- The renderer only receives "configured or not" and masked info "first 3 chars … last 4 chars"; when calling models, the main process injects the plaintext key, so keys are never uploaded to the server.

### 9. WeChat Botclaw

- Open the "WeChat Botclaw" dialog via the QR icon in the menu bar / sidebar, then scan and confirm in WeChat to continue conversations there.
- After binding, the current WeChat nickname and listener status are shown; supports "Refresh QR code", "Save QR code" and "Unbind WeChat".
- Binding credentials are encrypted and stored by the main process; in server-hosted mode conversations continue even after closing the client.

### 10. Desktop Enhancements (Electron Main Process)

The main process exposes whitelisted APIs via preload, providing:

- Local file search, document reading (PDF / Word, etc.), recent file changes;
- System status, installed apps and running apps;
- Terminal command execution with approval, browser control, clipboard, notifications, system tray;
- Desktop control: screenshots, window observation, click / type / drag / launch app via `DesktopHelper.exe` (source and protocol in `electron/main/desktop-control/helper/README.md`);
- Auto-update (`electron-updater`, UI in `src/components/update`, notes in `src/components/update/README.zh-CN.md`).

---

## 6. Local Data & Directories

| Location | Contents |
| --- | --- |
| `%APPDATA%\0i0` (`app.getPath('userData')`) | Login state, window settings, `user-model-keys.enc` (model keys), `settings.enc`, message cache, WeChat binding credentials, etc.; on first launch data is migrated automatically from the old `electron-vite-react` / `0i0 Studio` directories |
| `skill/` (project root in dev, next to the exe in installed builds) | Local skill directory, organized as `uid-<UID>/<skill ID>-<name>/SKILL.md` |
| `soul/` | Character soul data (`SOUL.enc`, encrypted) |
| `agent/`, `logs/` | Runtime data and logs (ignored by the Vite watcher in dev) |
| Browser `localStorage` | Session data such as web login tokens |

> These local files are bound to the current Windows user; encrypted files cannot be decrypted after switching accounts or machines.

---

## 7. Project Structure

```tree
0i0Electron/
├── electron/
│   ├── main/                    Electron main process: windows, IPC, local storage, skill runtime, desktop control, etc.
│   │   └── desktop-control/     Windows desktop control (includes helper/ C# source and DesktopHelper.exe)
│   └── preload/index.ts          Preload script exposing controlled APIs to the renderer (window.ipcRenderer, etc.)
├── src/
│   ├── pages/                   File-based routed pages (routes generated by vite-plugin-pages)
│   ├── components/              Shared components (settings, UI, updates, browser, group chat, etc.)
│   ├── layout/                  Main layout, sidebar, top menu bar
│   ├── services/                API clients, tools, skills, memory, models, voice, etc.
│   ├── stores/                  Zustand state (auth, menu, notifications, models, etc.)
│   ├── utils/                   Request wrapper, Markdown, attachments, clipboard, etc.
│   ├── contexts/                React contexts such as theme
│   ├── styles/ / theme.css      Theme variables and page styles
│   └── assets/                  Built-in images and provider icons
├── public/                      Static assets (including digital-life and skill icons)
├── scripts/                     Desktop helper build, packaging, version management, health check scripts
├── build/                       Installer icons and NSIS script
├── docs/                        Design docs (desktop control, local skill routing)
├── skill/ / soul/               Local skills and character soul data (dev environment)
├── vite.config.ts               Desktop dev / build config (Vite + Electron plugins)
├── vite.web.config.ts           Browser preview config (port 5174)
├── vite.e2e.config.ts           End-to-end test build config
├── electron-builder.json        Installer config (app name 0i0 Studio, appId com.0i0.studio)
└── package.json
```

Notes:

- Files under `src/pages` are routes; `components/`, `caeate/` directories and `*.test.*` files are excluded from route generation.
- Sources under `electron/` are compiled into `dist-electron/` by `vite-plugin-electron` (the directory is cleared on each start/build).
- Unit tests live next to source (e.g. `electron/main/skill-registry.test.ts`, `src/stores/authStore.test.ts`); there is no separate `test/` directory.

---

## 8. Build & Release

```sh
# Regular build (version unchanged)
pnpm build

# Release build: bump version automatically and package
pnpm release:patch   # 1.2.6 -> 1.2.7
pnpm release:minor   # 1.2.6 -> 1.3.0
pnpm release:major   # 1.2.6 -> 2.0.0

# Show the current version only
pnpm version:show
```

Build pipeline: `build-desktop-helper.mjs` (compile desktop helper) → `vite build` (renderer) → `scripts/build-desktop.mjs` (run electron-builder packaging and write icon & version resources).

Windows artifacts are placed in `release/<version>/`:

- `win-unpacked/0i0 Studio.exe`: portable executable directory with a `skill/` directory reserved next to the exe;
- `0i0_<version>_Setup.exe`: NSIS installer with customizable install directory;
- `latest.yml` and `.blockmap`: auto-update metadata.

The packaging script uses the `npmmirror` electron-builder binary mirror by default; the local Electron distribution is taken from `node_modules/electron/dist`.

---

## 9. Security Notes

- `vite.config.ts` enables `vite-plugin-electron`'s renderer adapter, which is not the same as enabling `nodeIntegration`. The renderer accesses local capabilities through controlled APIs exposed by `preload`.
- Sensitive data such as model API keys, character `SOUL.enc`, message cache, settings and WeChat `bot_token` is encrypted with Electron `safeStorage`, never committed to the repository, and never uploaded with requests.
- The repository contains **no hard-coded API keys or third-party secrets**; `.env.*` only holds API endpoints and proxy config.
- The desktop control helper is invoked by the Electron main process via stdio only and does not listen on network ports; screenshots may contain private screen content, so do not save or commit them while debugging.
- The demo account on the login page is only for local demo and debugging; real authentication, verification codes and risk control are handled by the server.

---

## 10. FAQ

**Port 5173 is in use on startup**

The Vite dev server uses `strictPort`; close the process occupying `127.0.0.1:5173` before starting.

**All API requests fail / the app keeps loading**

Check that the local backend `http://127.0.0.1:8002` is running; or switch to the online proxy addresses noted in `.env.development` and restart `pnpm dev`.

**Desktop control unavailable**

Make sure `electron/main/desktop-control/helper/bin/DesktopHelper.exe` exists; if missing, run `pnpm helper:build` on Windows to rebuild it (uses system PowerShell and `csc.exe`).

**Settings window, voice call or reference picker window won't open**

These are Electron standalone window routes (`/settings-window`, `/voice-call-window`, `/reference-picker-window`). In browser preview settings falls back to a modal, and voice calls, WeChat binding, desktop control, etc. are unavailable. Use `pnpm dev` to start the desktop client.

**Local skill directory was emptied**

After sign-in the client automatically syncs server-enabled skills back to `skill/`; you can also refresh manually or re-enable/re-disable in "Extension Center → Installed".

**Model calls report no available key**

Open "Settings → Models" and enter an API key for the corresponding provider or custom model (stored encrypted locally).

---

## 11. Related Docs

- Auto update: [src/components/update/README.zh-CN.md](src/components/update/README.zh-CN.md) ([English](src/components/update/README.md))
- Login page: [src/pages/login/README.md](src/pages/login/README.md)
- Local skill routing: [docs/local-skill-routing.md](docs/local-skill-routing.md)
- Desktop control design: [docs/desktop-control-design.md](docs/desktop-control-design.md)
- Desktop control helper protocol: [electron/main/desktop-control/helper/README.md](electron/main/desktop-control/helper/README.md)
- Chinese documentation: [README.zh-CN.md](README.zh-CN.md)
- Product usage guide (Chinese): [PRODUCT.md](PRODUCT.md)
