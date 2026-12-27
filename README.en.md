<div align="center">
  <img src="./src-tauri/icons/128x128@2x.png" alt="Vellum Logo" width="104" height="104" />

  <h1>Vellum</h1>

  <p>
    <strong>Lightweight, Minimalist, Fast-Startup Windows Markdown Reader &amp; Editor</strong><br />
    Built with Tauri v2 · Rust · Vue 3 · TypeScript — read-locked by default, uniting CodeMirror 6 source mode &amp; Typora-like WYSIWYG
  </p>

  <p>
    <a href="./README.md">简体中文</a> · <strong>English</strong>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11%20(x64)-0078D6?style=flat-square" alt="Platform: Windows 10/11 (x64)" />
    <a href="https://v2.tauri.app/"><img src="https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square&logo=tauri&logoColor=white" alt="Tauri v2" /></a>
    <a href="https://www.rust-lang.org/"><img src="https://img.shields.io/badge/Rust-2021-DEA584?style=flat-square&logo=rust&logoColor=white" alt="Rust 2021" /></a>
    <a href="https://vuejs.org/"><img src="https://img.shields.io/badge/Vue-3.5-4FC08D?style=flat-square&logo=vuedotjs&logoColor=white" alt="Vue 3.5" /></a>
    <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.7" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-brightgreen?style=flat-square" alt="License: MIT" /></a>
  </p>
</div>

---

## Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/screenshots/reader-light.png" alt="Light Read-Locked Mode" width="100%" /><br />
      <sub><strong>Light Read-Locked Mode</strong> · Liquid Glass title bar, file tree, Frontmatter, Callout &amp; GFM tables</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/screenshots/reader-dark.png" alt="Dark Reader Mode with TOC, Code, KaTeX and Mermaid" width="100%" /><br />
      <sub><strong>Dark Reader Mode</strong> · TOC outline, syntax highlighting, KaTeX math &amp; Mermaid diagrams</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/screenshots/editor-source.png" alt="CodeMirror 6 Source Editor" width="100%" /><br />
      <sub><strong>CodeMirror 6 Source Mode</strong> · Floating toolbar, syntax highlighting, minimap &amp; status bar</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/screenshots/editor-wysiwyg-sepia.png" alt="Sepia Theme and WYSIWYG Editor" width="100%" /><br />
      <sub><strong>Sepia Theme · WYSIWYG Mode</strong> · Typora-like live editing &amp; lossless Frontmatter card</sub>
    </td>
  </tr>
</table>

---

## Key Features

- **Instant Startup & Read-Locked by Default**
  - Cold startup loads only the lightweight `markdown-it` reading pipeline; **KaTeX**, **Mermaid**, **CodeMirror 6**, and the **Tiptap WYSIWYG Editor** are all dynamically lazy-loaded on demand to keep the core bundle lean.
  - Opens in read-only mode by default to prevent accidental modifications. Click or press `Ctrl+E` to enter editing, configure your preferred default edit view (Source / Rich Text) in Settings, or press `Ctrl+Shift+E` to switch on the fly.
- **Minimalist Apple-Inspired UI & 4 Built-in Themes**
  - Frameless window with a custom Liquid Glass integrated title bar (window dragging, double-click maximize, multi-tab management, and quick typography controls).
  - Includes **System**, **Light**, **Dark**, and eye-friendly **Sepia** themes, with customizable font size, line height, content max width, font family, and Focus Reading Mode (`F11`).
- **Complete Markdown Reading Experience**
  - Supports GFM tables, task lists, strikethrough, autolinks, footnotes, YAML Frontmatter metadata cards, and GitHub/Obsidian Callouts (`[!NOTE]` / `[!TIP]` / `[!IMPORTANT]` / `[!WARNING]` / `[!CAUTION]`).
  - Automatic syntax highlighting for code blocks (`highlight.js`) with line numbers, language badges, and one-click copy.
  - On-demand LaTeX math rendering (KaTeX) and Mermaid diagrams (auto-adapting to light/dark themes).
  - Secure loading of relative local images (via Tauri Asset Protocol), built-in zoomable/pannable image lightbox, internal navigation for relative `.md` links, and `DOMPurify` XSS sanitization.
- **Dual-Mode Editing (CodeMirror 6 Source + Typora-like WYSIWYG) & Lossless Saving**
  - **CodeMirror 6 Source Mode**: Markdown syntax highlighting, line numbers, soft wrap, centered layout, minimap, status bar, find & replace (`Ctrl+H`), `/` slash command menu, collapsible floating formatting toolbar, automatic Markdown table alignment, 16 quick-insert templates (table, code block, callout, Mermaid, math, frontmatter, collapsible details, etc.), and inline link detection/navigation.
  - **Typora-like WYSIWYG Mode**: Powered by Tiptap v2 + `tiptap-markdown`, featuring live Markdown input rules (headings, lists, task checkboxes, code blocks, tables, etc.) and a floating selection bubble menu.
  - Lossless YAML Frontmatter protection (collapsible and editable, re-attached verbatim on save with LF / CRLF preservation).
  - Atomic disk writes in the Rust backend (**temp file in the same directory + atomic replace**) to protect files from corruption on unexpected interruption.
- **Multi-Tab Workspace, Outline & Live Reload**
  - Tab deduplication, scroll position memory, 3-way unsaved close confirmation dialog, and drag-and-drop for files and folders.
  - Collapsible dual-view sidebar: document Table of Contents (TOC with ScrollSpy highlight & filter) and folder `.md` file tree (automatically ignoring `.git`, `node_modules`, `target`, etc.).
  - Debounced file watching via `notify`: external changes auto-reload in read mode; if unsaved edits exist in edit mode, a non-blocking conflict banner appears without ever overwriting your draft.
- **Context-Aware In-App Right-Click Menus**
  - Replaces the native WebView context menu with 6 tailored in-app menus: **Selected Text**, **Code Block**, **Image**, **Document Area**, **Tab**, and **File Tree Node**.
- **Native Windows Integration & Export**
  - Single-instance enforcement: double-clicking or opening another `.md` file reuses the existing window and opens it in a new tab.
  - One-click registration/uninstallation of **Windows Explorer Context Menus** (`.md`/`.markdown` files, folders, and folder backgrounds) and `.md` `ProgID` file association right from Settings.
  - Live in-document search (`Ctrl+F`), standalone single-file HTML export, and Print / Save as PDF (`Ctrl+P`).

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| Desktop & Backend | Tauri v2, Rust (`notify`, `winreg`, `tauri-plugin-single-instance`, `tauri-plugin-dialog`, `tauri-plugin-opener`) |
| Frontend | Vue 3 (`<script setup>`), TypeScript 5, Vite 6, Tailwind CSS v4 |
| Reading Engine | `markdown-it`, `markdown-it-footnote`, `markdown-it-task-lists`, `markdown-it-anchor`, `highlight.js`, `dompurify`, `katex` (lazy), `mermaid` (lazy) |
| WYSIWYG Editor | `@tiptap/vue-3`, `@tiptap/starter-kit`, `@tiptap/extension-table`, `@tiptap/extension-task-list`, `@tiptap/extension-link`, `@tiptap/extension-image`, `tiptap-markdown` (lazy) |
| Source Editor | CodeMirror 6 (`@codemirror/view`, `@codemirror/state`, `@codemirror/lang-markdown`, `@codemirror/language-data`, `@codemirror/search`, `@codemirror/autocomplete`, `@lezer/highlight`) (lazy) |
| Icons & Utilities | `lucide-vue-next`, `@vueuse/core`, `motion-v` |
| Testing | Vitest, `@vue/test-utils`, `jsdom`, Rust `cargo test` |

---

## Project Structure

```text
vellum/
├── LICENSE                           # MIT License
├── README.md                         # Simplified Chinese documentation
├── README.en.md                      # English documentation
├── docs/screenshots/                 # README UI preview screenshots
├── build-installer.bat               # Double-click entry to build Windows installer
├── release/                          # Output directory for packaged Windows .exe installers
├── scripts/
│   ├── package-installer.ps1         # Typecheck, Tauri build & installer collection script
│   └── tauri-with-msvc.ps1           # Build wrapper that auto-loads VS 2022 MSVC (vcvars64.bat)
├── frontend/                         # Frontend source, tests & Node/pnpm workspace (outputs to frontend/dist)
│   ├── package.json                  # Dependencies (incl. @tauri-apps/cli) & scripts
│   ├── pnpm-lock.yaml                # pnpm lockfile
│   ├── pnpm-workspace.yaml           # pnpm allowBuilds configuration
│   ├── index.html                    # Frontend HTML entry
│   ├── tsconfig.json                 # TypeScript configuration
│   ├── vite.config.ts                # Vite build configuration
│   ├── vitest.config.ts              # Vitest unit test configuration
│   ├── src/
│   │   ├── main.ts                   # Vue entry point
│   │   ├── App.vue                   # Main workspace (shortcuts, IPC, events & overlays)
│   │   ├── types/vellum.ts           # Shared frontend/backend TypeScript contracts
│   │   ├── assets/
│   │   │   ├── apple-tokens.css      # Apple Design Unified tokens & Liquid Glass styles
│   │   │   └── reader-themes.css     # 4 reading themes, typography, highlight & print CSS
│   │   ├── services/
│   │   │   ├── tauriApi.ts           # Strongly typed Tauri v2 IPC / Dialog / Window wrappers
│   │   │   ├── markdownRenderer.ts   # Fast Markdown rendering, Frontmatter/Callout/TOC & lazy hydration
│   │   │   └── exporter.ts           # Standalone HTML export & Print/PDF helper
│   │   ├── utils/
│   │   │   ├── frontmatter.ts        # Lossless YAML Frontmatter split/join utilities
│   │   │   └── markdownTemplates.ts  # 16 Markdown quick templates & table alignment helpers
│   │   ├── composables/
│   │   │   ├── useSettings.ts        # Theme & typography persistence + CSS variable sync
│   │   │   ├── useTabs.ts            # Multi-tab, file tree, live reload & close guard state machine
│   │   │   └── useContextMenu.ts     # 6-context menu builder & viewport-safe positioning
│   │   └── components/
│   │       ├── TitleBar.vue          # Frameless Liquid Glass title bar & window controls
│   │       ├── Sidebar.vue           # Dual-view TOC outline & folder tree sidebar
│   │       ├── MarkdownReader.vue    # Reader view, progress bar & Frontmatter card
│   │       ├── MarkdownEditor.vue    # Lazy-loaded Tiptap WYSIWYG editor
│   │       ├── MarkdownSourceEditor.vue # Lazy-loaded CodeMirror 6 source editor
│   │       ├── EditFloatingToolbar.vue  # Collapsible floating formatting & template toolbar
│   │       ├── SlashCommandMenu.vue  # `/` slash command menu in source editor
│   │       ├── SourceFindReplaceBar.vue # Source editor find & replace bar
│   │       ├── SourceMinimap.vue     # Code minimap for source editor
│   │       ├── SourceStatusBar.vue   # Cursor position, word count & mode status bar
│   │       ├── ContextMenu.vue       # In-app frosted-glass context menu
│   │       ├── ImageLightbox.vue     # Zoomable/pannable image lightbox
│   │       ├── FindBar.vue           # Ctrl+F in-document search bar
│   │       ├── EmptyState.vue        # Welcome screen & recent files list
│   │       ├── SettingsModal.vue     # Appearance, editor & Windows integration settings
│   │       ├── UnsavedModal.vue      # Unsaved changes confirmation dialog
│   │       └── ExternalChangeBanner.vue # Non-blocking external modification banner
│   └── tests/
│       ├── markdownRenderer.spec.ts  # Reader rendering, GFM/Callout/XSS/TOC/lazy tests
│       ├── editorRoundtrip.spec.ts   # Frontmatter & WYSIWYG roundtrip tests
│       ├── sourceEditor.spec.ts      # CodeMirror 6 source editor & link parsing tests
│       ├── markdownTemplates.spec.ts # Markdown templates & table alignment tests
│       ├── contextMenu.spec.ts       # Context menu positioning & 6-scenario tests
│       └── tabs.spec.ts              # Tab deduplication, dirty state, reload & conflict tests
└── src-tauri/
    ├── Cargo.toml                    # Rust crate manifest
    ├── tauri.conf.json               # Frameless window, Asset Protocol, file associations & bundle config
    ├── capabilities/default.json     # Tauri v2 capability permissions
    ├── icons/                        # Windows application icons
    └── src/
        ├── main.rs / lib.rs          # App entry, single-instance plugin & command registration
        ├── commands/files.rs         # Atomic file I/O, directory scanning, path resolution & HTML export
        ├── watcher.rs                # notify file watcher with debouncing & self-write filtering
        └── win_registry.rs           # HKCU Explorer context menu & ProgID registration module
```

---

## Development & Build Guide

### Prerequisites

- **Node.js** `>= 20` and **pnpm**
- **Rust** (`x86_64-pc-windows-msvc`)
- **Visual Studio 2022 C++ Build Tools** and **Windows 10/11 SDK**
- **Microsoft Edge WebView2 Runtime** (pre-installed on most Windows 10/11 machines)

### Install Dependencies

All frontend dependencies (including `@tauri-apps/cli`) live inside `frontend/`, keeping the repository root free of `node_modules` and `package.json`:

```powershell
pnpm --dir frontend install
```

### Run in Development Mode

If your terminal does not have the Visual Studio developer environment preloaded, use `.\scripts\tauri-with-msvc.ps1` to automatically initialize `vcvars64.bat`:

```powershell
# Frontend dev server only (browser preview)
pnpm --dir frontend dev

# Full Tauri desktop dev window (auto-loads MSVC toolchain)
.\scripts\tauri-with-msvc.ps1 .\frontend\node_modules\.bin\tauri.cmd dev
```

### Build Windows `.exe` Installer

The built-in packaging scripts automatically initialize MSVC, build the NSIS `.exe` installer, and collect artifacts into `release/`:

```powershell
# Option 1: Double-click build-installer.bat in File Explorer

# Option 2: Run the PowerShell packaging script (supports -Bundles nsis|msi|all, -IncludePortable)
.\scripts\package-installer.ps1
.\scripts\package-installer.ps1 -Bundles all -IncludePortable
```

Build outputs:
- Windows `.exe` installer: `release/Vellum_<version>_x64-setup.exe`
- Raw Cargo/Tauri output: `src-tauri/target/release/vellum.exe` and `src-tauri/target/release/bundle/nsis/`

The NSIS installer includes **automatic upgrade & cleanup hooks** (`src-tauri/windows/hooks.nsh`):
- **Pre-install (`NSIS_HOOK_PREINSTALL`)**: Gracefully closes running `vellum.exe` instances, enables overwrite, and cleans up leftover files if the install directory changes.
- **Post-install (`NSIS_HOOK_POSTINSTALL`)**: Registers/updates `HKCU` Explorer context menus and `Vellum.Markdown` file association to the latest path and refreshes the shell icon cache.
- **Pre/Post-uninstall (`NSIS_HOOK_PREUNINSTALL` / `NSIS_HOOK_POSTUNINSTALL`)**: Closes running instances before removal and cleanly removes Vellum's registry entries on full uninstall (silent upgrades via `/S` or `/P /UPDATE` are also supported).

---

## Windows Context Menu & `.md` File Association

All Windows integrations write exclusively to the **current-user registry** (`HKCU\Software\Classes`), requiring **no administrator privileges (no UAC prompt)** and removing only Vellum's own keys on uninstall.

### 1. Register / Unregister Explorer Context Menu

1. Launch Vellum and click the gear icon in the top-right corner (or press `Ctrl+,`) to open **Settings**.
2. Go to the **Windows Integration** tab.
3. Click **Register Windows Context Menu** to add:
   - `.md` / `.markdown` file context menu: **Open with Vellum**
   - Folder & folder background context menu: **Open Folder with Vellum**
   - `Vellum.Markdown` ProgID and `OpenWithProgids` entries
4. Click **Unregister Context Menu** on the same page at any time for complete cleanup.

### 2. Set Vellum as the Default App for `.md` Files

1. After registering above, click **Open Windows Default Apps Settings** (`ms-settings:defaultapps`).
2. Search for `.md` (or `.markdown`) and choose **Vellum** as the default app.
3. Double-clicking any local `.md` file will now open instantly in Vellum, reusing the active window with a new tab.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+O` | Open Markdown file |
| `Ctrl+Shift+O` | Open folder in sidebar file tree |
| `Ctrl+E` | Toggle Read / Edit mode |
| `Ctrl+Shift+E` | Switch between Source and WYSIWYG edit views |
| `Ctrl+S` | Save current document (atomic write) |
| `Ctrl+F` | Find in document |
| `Ctrl+H` | Find & replace in Source mode |
| `Ctrl+P` | Print / Save as PDF |
| `Ctrl+R` | Reload current document |
| `Ctrl+W` | Close current tab (prompts if unsaved) |
| `Ctrl+\` | Toggle left sidebar |
| `Ctrl+,` | Open Settings |
| `F11` | Toggle Focus Reading Mode |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | Increase / Decrease / Reset font size |

---

## Testing & Verification

```powershell
# TypeScript & Vue SFC type check
pnpm --dir frontend typecheck

# Run frontend Vitest unit tests
pnpm --dir frontend test

# Verify frontend production build (outputs to frontend/dist)
pnpm --dir frontend build

# Run Rust backend unit tests (via MSVC wrapper)
.\scripts\tauri-with-msvc.ps1 cargo test --manifest-path src-tauri/Cargo.toml
```

---

## License

This project is licensed under the [MIT License](./LICENSE).
