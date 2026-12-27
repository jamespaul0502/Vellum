<div align="center">
  <img src="./src-tauri/icons/128x128@2x.png" alt="Vellum Logo" width="104" height="104" />

  <h1>Vellum</h1>

  <p>
    <strong>轻量、极简、秒开的 Windows 桌面 Markdown 阅读与编辑器</strong><br />
    基于 Tauri v2 · Rust · Vue 3 · TypeScript 构建，默认锁定阅读态，集 CodeMirror 6 源码编辑与类 Typora WYSIWYG 于一体
  </p>

  <p>
    <strong>简体中文</strong> · <a href="./README.en.md">English</a>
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

## 界面预览

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/screenshots/reader-light.png" alt="浅色锁定阅读模式" width="100%" /><br />
      <sub><strong>浅色锁定阅读模式</strong> · 毛玻璃顶栏、文件树、Frontmatter、Callout 与 GFM 表格</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/screenshots/reader-dark.png" alt="深色阅读模式：大纲、代码块、KaTeX 与 Mermaid" width="100%" /><br />
      <sub><strong>深色阅读模式</strong> · 章节大纲（TOC）、代码高亮、KaTeX 公式与 Mermaid 流程图</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/screenshots/editor-source.png" alt="CodeMirror 6 源码编辑模式" width="100%" /><br />
      <sub><strong>CodeMirror 6 源码编辑</strong> · 悬浮工具栏、语法高亮、右侧小地图与状态栏</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/screenshots/editor-wysiwyg-sepia.png" alt="护眼羊皮纸主题与 WYSIWYG 富文本编辑" width="100%" /><br />
      <sub><strong>护眼羊皮纸主题 · WYSIWYG 编辑</strong> · 类 Typora 即时排版与 Frontmatter 保护</sub>
    </td>
  </tr>
</table>

---

## 核心特性

- **极速秒开 & 默认锁定阅读态**
  - 冷启动仅加载高速 `markdown-it` 阅读渲染管线；**KaTeX**、**Mermaid**、**CodeMirror 6** 与 **Tiptap WYSIWYG 编辑器**全部按需动态懒加载，避免不必要的主包开销。
  - 默认只读防误改，支持一键或 `Ctrl+E` 进入编辑，并可在设置中指定默认编辑视图（源码 / 富文本），或随时按 `Ctrl+Shift+E` 切换。
- **Apple 极简视觉与 4 套主题**
  - 无原生菜单栏与标题栏，自定义 Liquid Glass 集成顶栏（支持拖拽移动、双击最大化、多标签页与常用排版操作）。
  - 内置 **跟随系统（System）**、**浅色（Light）**、**深色（Dark）**、**护眼羊皮纸（Sepia）** 四套主题，支持字号、行高、正文最大宽度与字体族调节及专注阅读模式（`F11`）。
- **完整 Markdown 阅读能力**
  - 支持 GFM 表格、任务列表、删除线、自动链接、脚注、YAML Frontmatter 属性卡片、GitHub/Obsidian Callout（`[!NOTE]` / `[!TIP]` / `[!IMPORTANT]` / `[!WARNING]` / `[!CAUTION]`）。
  - 代码块自动语法高亮（`highlight.js`）、行号、语言角标与一键复制。
  - 按需渲染 LaTeX 数学公式（KaTeX）与 Mermaid 图表（自动适配明暗主题）。
  - 本地相对路径图片安全加载（Tauri Asset Protocol）、内置可缩放平移图片灯箱、相对 `.md` 链接内部跳转、`DOMPurify` XSS 净化。
- **双模式编辑（CodeMirror 6 源码 + 类 Typora WYSIWYG）与无损保存**
  - **CodeMirror 6 源码模式**：支持 Markdown 语法高亮、行号、软换行、居中排版、代码小地图（Minimap）、底部状态栏、查找与替换（`Ctrl+H`）、`/` 斜杠命令菜单、悬浮快捷格式工具栏、Markdown 表格自动对齐、16 种快捷结构模板（表格、代码块、Callout、Mermaid、公式、Frontmatter、折叠详情等）以及内联链接检测跳转。
  - **类 Typora WYSIWYG 模式**：基于 Tiptap v2 + `tiptap-markdown`，支持即时输入转换（标题、列表、任务复选框、代码块、表格等）与浮动选区格式气泡工具条。
  - 独立保护 YAML Frontmatter（折叠可编辑，保存时原样无损拼回头部，兼容 LF / CRLF）。
  - Rust 后端采用**同目录临时文件 + 原子替换**写盘，防止异常中断损坏原文件。
- **多标签页、大纲与实时热重载**
  - 支持多标签页去重打开、滚动位置记忆、未保存关闭三态确认框、拖拽文件/文件夹打开。
  - 可折叠双视图侧边栏：章节大纲（TOC ScrollSpy 高亮 + 过滤）与目录 `.md` 文件树（自动过滤 `.git` / `node_modules` / `target` 等目录）。
  - 基于 `notify` 的防抖文件监听：阅读态外部修改自动热重载；编辑态存在未保存改动时弹出非阻塞冲突横幅，绝不覆写用户草稿。
- **全场景应用内右键菜单**
  - 屏蔽 WebView 原生菜单，根据右键对象自动呈现 6 种场景菜单：**选中文本**、**代码块**、**图片**、**正文空白处**、**标签页**、**文件树节点**。
- **Windows 原生系统集成与导出**
  - 单实例防多开：双击或右键打开新 `.md` 时复用已有窗口并新增标签页。
  - 设置页一键注册/卸载 **Windows 资源管理器右键菜单**（`.md`/`.markdown` 文件 + 文件夹 + 文件夹空白处），以及注册 `.md` `ProgID` 快捷关联双击打开。
  - 支持 `Ctrl+F` 文档内实时搜索高亮、导出单文件独立 HTML 与打印 / 另存为 PDF。

---

## 技术栈

| 层级 | 技术选型 |
| :--- | :--- |
| 桌面框架 & 后端 | Tauri v2, Rust (`notify`, `winreg`, `tauri-plugin-single-instance`, `tauri-plugin-dialog`, `tauri-plugin-opener`) |
| 前端框架 | Vue 3 (`<script setup>`), TypeScript 5, Vite 6, Tailwind CSS v4 |
| 阅读引擎 | `markdown-it`, `markdown-it-footnote`, `markdown-it-task-lists`, `markdown-it-anchor`, `highlight.js`, `dompurify`, `katex` (lazy), `mermaid` (lazy) |
| WYSIWYG 编辑 | `@tiptap/vue-3`, `@tiptap/starter-kit`, `@tiptap/extension-table`, `@tiptap/extension-task-list`, `@tiptap/extension-link`, `@tiptap/extension-image`, `tiptap-markdown` (lazy) |
| 源码编辑 | CodeMirror 6 (`@codemirror/view`, `@codemirror/state`, `@codemirror/lang-markdown`, `@codemirror/language-data`, `@codemirror/search`, `@codemirror/autocomplete`, `@lezer/highlight`) (lazy) |
| 图标与工具 | `lucide-vue-next`, `@vueuse/core`, `motion-v` |
| 测试 | Vitest, `@vue/test-utils`, `jsdom`, Rust `cargo test` |

---

## 目录结构

```text
vellum/
├── LICENSE                           # MIT 开源协议
├── README.md                         # 简体中文说明文档
├── README.en.md                      # 英文说明文档
├── docs/screenshots/                 # README 界面预览截图
├── build-installer.bat               # 双击一键打包 Windows 安装程序入口
├── release/                          # 打包输出的 Windows .exe 安装程序目录
├── scripts/
│   ├── package-installer.ps1         # 一键类型检查、Tauri 打包与安装包归集脚本
│   └── tauri-with-msvc.ps1           # 自动导入 VS 2022 MSVC (vcvars64.bat) 的构建包装脚本
├── frontend/                         # 全部前端源码、测试与 Node/pnpm 依赖（构建输出至 frontend/dist）
│   ├── package.json                  # 前端依赖（含 @tauri-apps/cli）与 dev/build/typecheck/test 脚本
│   ├── pnpm-lock.yaml                # pnpm 锁文件
│   ├── pnpm-workspace.yaml           # pnpm allowBuilds 配置
│   ├── index.html                    # 前端入口 HTML
│   ├── tsconfig.json                 # TypeScript 编译配置
│   ├── vite.config.ts                # Vite 构建配置
│   ├── vitest.config.ts              # Vitest 单元测试配置
│   ├── src/
│   │   ├── main.ts                   # Vue 入口
│   │   ├── App.vue                   # 主工作区集成（快捷键、IPC、事件与浮层协调）
│   │   ├── types/vellum.ts           # 前后端共享 TypeScript 类型契约
│   │   ├── assets/
│   │   │   ├── apple-tokens.css      # Apple Design Unified 设计 Token 与毛玻璃样式
│   │   │   └── reader-themes.css     # 4 套阅读主题、排版、代码高亮与打印样式
│   │   ├── services/
│   │   │   ├── tauriApi.ts           # Tauri v2 IPC / Dialog / Window / Event 强类型封装
│   │   │   ├── markdownRenderer.ts   # 高速 Markdown 渲染、Frontmatter/Callout/TOC 与懒加载水合
│   │   │   └── exporter.ts           # 独立 HTML 打包导出与打印/PDF 触发
│   │   ├── utils/
│   │   │   ├── frontmatter.ts        # YAML Frontmatter 无损分离/拼回工具
│   │   │   └── markdownTemplates.ts  # 16 种 Markdown 快捷模板与表格对齐工具
│   │   ├── composables/
│   │   │   ├── useSettings.ts        # 主题与排版设置持久化与 CSS 变量同步
│   │   │   ├── useTabs.ts            # 多标签页、文件树、热重载与关闭守卫状态机
│   │   │   └── useContextMenu.ts     # 6 场景右键菜单构建与视口防溢出定位
│   │   └── components/
│   │       ├── TitleBar.vue          # 无边框 Liquid Glass 集成顶栏与窗口控制
│   │       ├── Sidebar.vue           # TOC 大纲与目录文件树双视图边栏
│   │       ├── MarkdownReader.vue    # 阅读视图、进度条、Frontmatter 卡片与交互
│   │       ├── MarkdownEditor.vue    # 按需懒加载 Tiptap WYSIWYG 编辑器
│   │       ├── MarkdownSourceEditor.vue # 按需懒加载 CodeMirror 6 源码编辑器
│   │       ├── EditFloatingToolbar.vue  # 可折叠悬浮编辑格式与模板工具栏
│   │       ├── SlashCommandMenu.vue  # 源码编辑器 `/` 斜杠命令插入菜单
│   │       ├── SourceFindReplaceBar.vue # 源码模式查找与替换工具条
│   │       ├── SourceMinimap.vue     # 源码右侧缩略小地图
│   │       ├── SourceStatusBar.vue   # 源码底部光标行列、字数与模式状态栏
│   │       ├── ContextMenu.vue       # 应用内毛玻璃右键菜单组件
│   │       ├── ImageLightbox.vue     # 图片缩放/平移灯箱
│   │       ├── FindBar.vue           # Ctrl+F 文档内实时搜索条
│   │       ├── EmptyState.vue        # 空状态欢迎页与最近打开列表
│   │       ├── SettingsModal.vue     # 外观排版、编辑偏好与 Windows 系统集成设置面板
│   │       ├── UnsavedModal.vue      # 未保存文档关闭确认弹窗
│   │       └── ExternalChangeBanner.vue # 外部文件冲突非阻塞提示条
│   └── tests/
│       ├── markdownRenderer.spec.ts  # 阅读渲染、GFM/Callout/XSS/TOC/懒加载单测
│       ├── editorRoundtrip.spec.ts   # Frontmatter 与 WYSIWYG 往返序列化单测
│       ├── sourceEditor.spec.ts      # CodeMirror 6 源码编辑器与链接解析单测
│       ├── markdownTemplates.spec.ts # Markdown 快捷模板与表格对齐单测
│       ├── contextMenu.spec.ts       # 右键菜单边界定位与 6 场景组装单测
│       └── tabs.spec.ts              # 多标签页去重、脏状态、热重载与冲突单测
└── src-tauri/
    ├── Cargo.toml                    # Rust 依赖配置
    ├── tauri.conf.json               # 窗口无边框、Asset Protocol、文件关联与打包配置
    ├── capabilities/default.json     # Tauri v2 权限声明
    ├── icons/                        # Windows 应用图标
    └── src/
        ├── main.rs / lib.rs          # 应用入口、单实例插件与命令注册
        ├── commands/files.rs         # 文件原子读写、目录扫描、相对路径解析、HTML 导出
        ├── watcher.rs                # notify 文件监听、防抖与自身写入过滤
        └── win_registry.rs           # HKCU 右键菜单与 ProgID 注册/卸载模块
```

---

## 开发与构建指南

### 前置环境

- **Node.js** `>= 20` 与 **pnpm**
- **Rust** (`x86_64-pc-windows-msvc`)
- **Visual Studio 2022 C++ Build Tools** 与 **Windows 10/11 SDK**
- **Microsoft Edge WebView2 Runtime**（Windows 10/11 通常已预装）

### 安装依赖

所有前端依赖（含 `@tauri-apps/cli`）均集中管理在 `frontend/` 目录下，根目录不保留 `node_modules` 或 `package.json`：

```powershell
pnpm --dir frontend install
```

### 启动开发模式

如果终端未预载 Visual Studio 开发者环境，请通过内置脚本 `.\scripts\tauri-with-msvc.ps1` 自动导入 `vcvars64.bat`：

```powershell
# 仅启动前端开发服务器（浏览器预览）
pnpm --dir frontend dev

# 启动完整 Tauri 桌面开发窗口（自动加载 MSVC 工具链）
.\scripts\tauri-with-msvc.ps1 .\frontend\node_modules\.bin\tauri.cmd dev
```

### 一键打包 Windows `.exe` 安装程序

项目内置了打包脚本，会自动导入 MSVC 环境、构建 NSIS `.exe` 安装程序，并将最终产物集中输出到项目根目录的 `release/` 文件夹：

```powershell
# 方式 1：在资源管理器中直接双击根目录的 build-installer.bat

# 方式 2：直接运行 PowerShell 打包脚本（支持 -Bundles nsis|msi|all、-IncludePortable）
.\scripts\package-installer.ps1
.\scripts\package-installer.ps1 -Bundles all -IncludePortable
```

打包完成后，安装程序输出位于：
- Windows `.exe` 安装程序：`release/Vellum_<version>_x64-setup.exe`
- 底层原始构建目录：`src-tauri/target/release/vellum.exe` 与 `src-tauri/target/release/bundle/nsis/`

安装程序已内置 **自动覆盖安装钩子**（`src-tauri/windows/hooks.nsh`）：
- **安装前（`NSIS_HOOK_PREINSTALL`）**：自动关闭正在运行的 `vellum.exe` 防止文件占用、开启强制覆盖，并在更换安装目录时自动清理旧目录残余；
- **安装后（`NSIS_HOOK_POSTINSTALL`）**：自动注册/同步更新 `HKCU` 资源管理器右键菜单与 `Vellum.Markdown` 关联到最新安装路径并刷新图标缓存；
- **卸载前后（`NSIS_HOOK_PREUNINSTALL` / `NSIS_HOOK_POSTUNINSTALL`）**：卸载前关闭运行中进程，完全卸载时自动清理右键菜单与关联注册表项（静默覆盖升级 `/S` 或 `/P /UPDATE` 亦无缝支持）。

---

## Windows 右键菜单与 `.md` 双击关联指南

Vellum 的所有 Windows 集成均写入**当前用户级注册表**（`HKCU\Software\Classes`），**无需管理员权限（无 UAC 弹窗）**，卸载时仅清理 Vellum 自身写入的键项，不会破坏系统其他应用配置。

### 1. 注册 / 卸载资源管理器右键菜单

1. 启动 Vellum，点击右上角齿轮图标（或按 `Ctrl+,`）打开 **设置**。
2. 切换到 **Windows 系统集成** 标签页。
3. 点击 **一键注册 Windows 右键菜单**，将自动注册：
   - `.md` / `.markdown` 文件右键：**使用 Vellum 打开**
   - 文件夹与文件夹空白处右键：**使用 Vellum 打开目录**
   - `Vellum.Markdown` ProgID 与 `OpenWithProgids` 关联项
4. 如需移除，随时在同一页面点击 **卸载右键菜单** 即可彻底清理。

### 2. 设置双击 `.md` 默认使用 Vellum 打开

1. 完成上述注册后，在 **Windows 系统集成** 页面点击 **打开 Windows 默认应用设置**（将拉起系统 `ms-settings:defaultapps`）。
2. 搜索 `.md`（或 `.markdown`），选择 **Vellum** 作为默认应用。
3. 之后双击任意本地 `.md` 文件即可秒开，再次双击其他 `.md` 文件将自动在已有 Vellum 窗口中以新标签页打开。

---

## 常用快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `Ctrl+O` | 打开 Markdown 文件 |
| `Ctrl+Shift+O` | 打开文件夹目录树 |
| `Ctrl+E` | 切换阅读态 / 编辑态 |
| `Ctrl+Shift+E` | 在源码编辑与 WYSIWYG 富文本编辑之间切换 |
| `Ctrl+S` | 保存当前文档（原子写盘） |
| `Ctrl+F` | 文档内搜索与高亮跳转 |
| `Ctrl+H` | 源码模式查找与替换 |
| `Ctrl+P` | 打印 / 另存为 PDF |
| `Ctrl+R` | 重新加载当前文档 |
| `Ctrl+W` | 关闭当前标签页（未保存时弹出确认） |
| `Ctrl+\` | 展开 / 收起左侧边栏 |
| `Ctrl+,` | 打开设置面板 |
| `F11` | 切换专注阅读模式 |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | 放大 / 缩小 / 重置正文字号 |

---

## 测试与质量校验

```powershell
# TypeScript 与 Vue SFC 类型检查
pnpm --dir frontend typecheck

# 运行全部前端 Vitest 单元测试
pnpm --dir frontend test

# 验证前端生产构建与懒加载分包（输出至 frontend/dist）
pnpm --dir frontend build

# 运行 Rust 后端单元测试（通过 MSVC 包装脚本）
.\scripts\tauri-with-msvc.ps1 cargo test --manifest-path src-tauri/Cargo.toml
```

---

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
