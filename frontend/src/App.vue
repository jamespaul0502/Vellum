<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue';
import type { UnlistenFn } from '@tauri-apps/api/event';
import TitleBar from '@/components/TitleBar.vue';
import Sidebar from '@/components/Sidebar.vue';
import MarkdownReader from '@/components/MarkdownReader.vue';
import EditFloatingToolbar from '@/components/EditFloatingToolbar.vue';
import ImageLightbox from '@/components/ImageLightbox.vue';
import FindBar from '@/components/FindBar.vue';
import EmptyState from '@/components/EmptyState.vue';
import ContextMenu from '@/components/ContextMenu.vue';
import SettingsModal from '@/components/SettingsModal.vue';
import UnsavedModal from '@/components/UnsavedModal.vue';
import ExternalChangeBanner from '@/components/ExternalChangeBanner.vue';
import { DEFAULT_READER_SETTINGS, useSettings } from '@/composables/useSettings';
import { useTabs } from '@/composables/useTabs';
import {
  buildContextMenuItems,
  useContextMenu,
  type ContextMenuHandlers,
} from '@/composables/useContextMenu';
import { renderMarkdown } from '@/services/markdownRenderer';
import { exportStandaloneHtml, printDocument } from '@/services/exporter';
import {
  closeWindow,
  getStartupArgs,
  isWindowMaximized,
  minimizeWindow,
  onDragDropFiles,
  onFileChanged,
  onOpenPaths,
  onWindowResized,
  openExternalUrl,
  openFileDialog,
  openFolderDialog,
  resolveRelativePath,
  revealInExplorer,
  toggleMaximizeWindow,
} from '@/services/tauriApi';
import { isEditTabMode } from '@/utils/markdownTemplates';
import type {
  ContextMenuTarget,
  DirEntryNode,
  EditViewMode,
  EditorFormatCommand,
  EditorTemplatePayload,
  InsertTemplateOptions,
  MarkdownTemplateId,
  TabMode,
  TabState,
  TocHeading,
} from '@/types/vellum';

// Lazy-load editors ONLY when entering their respective edit views
const MarkdownSourceEditor = defineAsyncComponent(
  () => import('@/components/MarkdownSourceEditor.vue'),
);
const MarkdownEditor = defineAsyncComponent(() => import('@/components/MarkdownEditor.vue'));

interface SourceEditorHandle {
  focus: () => void;
  applyFormat: (cmd: EditorFormatCommand) => void;
  insertTemplate: (id: MarkdownTemplateId, options?: InsertTemplateOptions) => void;
  openFind: (withReplace?: boolean, initialQuery?: string) => void;
  alignTable: () => boolean;
  scrollToLine: (line: number) => void;
  scrollToHeading: (id: string) => void;
}

interface RichEditorHandle {
  focus: () => void;
  getMarkdown: () => string;
  applyFormat: (cmd: EditorFormatCommand) => void;
  insertTemplate: (id: MarkdownTemplateId, options?: InsertTemplateOptions) => void;
}

const {
  settings,
  resolvedTheme,
  updateSettings,
  resetSettings,
  toggleFocusMode,
} = useSettings();

const {
  tabs,
  activeTabId,
  activeTab,
  recentFiles,
  workspaceDir,
  dirTree,
  sidebarOpen,
  sidebarTab,
  openFile,
  openDirectory,
  refreshDirectoryTree,
  openPaths,
  activateTab,
  setTabMode,
  toggleActiveTabMode,
  updateTabContent,
  updateTabToc,
  updateTabScrollTop,
  saveTab,
  reloadTab,
  dismissExternalChange,
  handleExternalFileChanged,
  closeTab,
  closeOtherTabs,
  closeTabsToRight,
  removeRecentFile,
  clearRecentFiles,
} = useTabs();

const contextMenu = useContextMenu();

const readerRef = ref<InstanceType<typeof MarkdownReader> | null>(null);
const sourceEditorRef = ref<SourceEditorHandle | null>(null);
const richEditorRef = ref<RichEditorHandle | null>(null);
const findBarRef = ref<InstanceType<typeof FindBar> | null>(null);

const activeHeadingId = ref<string | null>(null);
const isMaximized = ref<boolean>(false);
const settingsOpen = ref<boolean>(false);
const findVisible = ref<boolean>(false);
const findTargetElement = ref<HTMLElement | null>(null);

// Image Lightbox state
const lightbox = ref<{ visible: boolean; src: string; alt?: string }>({
  visible: false,
  src: '',
  alt: undefined,
});

// Unsaved confirmation workflow (single tab, batch close, or window exit)
type PendingCloseTask =
  | { kind: 'tab'; tabId: string; queue: string[] }
  | { kind: 'window'; dirtyTabIds: string[] };

const pendingClose = ref<PendingCloseTask | null>(null);

const unsavedPromptTab = computed<TabState | null>(() => {
  const task = pendingClose.value;
  if (!task) return null;
  const targetId = task.kind === 'tab' ? task.tabId : task.dirtyTabIds[0];
  return tabs.value.find((t) => t.id === targetId) ?? null;
});

// Apple-style subtle transient toast
const toastState = ref<{ message: string; kind: 'info' | 'success' | 'error' } | null>(null);
let toastTimer: number | null = null;

function showToast(message: string, kind: 'info' | 'success' | 'error' = 'info', duration = 2200) {
  toastState.value = { message, kind };
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
  }
  toastTimer = window.setTimeout(() => {
    toastState.value = null;
    toastTimer = null;
  }, duration);
}

async function copyToClipboard(text: string, label = '已复制'): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label, 'success');
  } catch {
    showToast('复制失败，请检查剪贴板权限', 'error');
  }
}

function syncFindTarget() {
  if (activeTab.value?.mode === 'read') {
    findTargetElement.value = readerRef.value?.getContentElement() ?? null;
  } else {
    findTargetElement.value = null;
  }
}

watch(
  () => [activeTab.value?.id, activeTab.value?.mode, activeTab.value?.content] as const,
  async () => {
    await nextTick();
    syncFindTarget();
    if (isEditTabMode(activeTab.value?.mode) && findVisible.value) {
      findVisible.value = false;
    }
  },
);

// File & Folder Actions
async function handleOpenFileDialog() {
  try {
    const selected = await openFileDialog();
    for (const filePath of selected) {
      await openFile(filePath, { focus: true });
    }
  } catch (err) {
    showToast(err instanceof Error ? err.message : '打开文件失败', 'error');
  }
}

async function handleOpenFolderDialog() {
  try {
    const folder = await openFolderDialog();
    if (folder) {
      await openDirectory(folder);
    }
  } catch (err) {
    showToast(err instanceof Error ? err.message : '打开文件夹失败', 'error');
  }
}

async function handleOpenSingleFile(path: string, openInBackground = false) {
  try {
    await openFile(path, { focus: !openInBackground, openInBackground });
  } catch (err) {
    showToast(err instanceof Error ? err.message : '无法读取该 Markdown 文件', 'error');
  }
}

async function handleDroppedPaths(paths: string[]) {
  const mdRegex = /\.(md|markdown|mdown|mkd)$/i;
  let openedAny = false;

  for (const path of paths) {
    if (mdRegex.test(path)) {
      await handleOpenSingleFile(path);
      openedAny = true;
    } else {
      try {
        await openDirectory(path);
        openedAny = true;
      } catch {
        // Ignore non-markdown files cleanly
      }
    }
  }

  if (!openedAny && paths.length > 0) {
    showToast('仅支持拖入 Markdown 文件或文件夹', 'info');
  }
}

async function waitForSourceEditor(): Promise<SourceEditorHandle | null> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await nextTick();
    if (sourceEditorRef.value) {
      return sourceEditorRef.value;
    }
    await new Promise((resolve) => window.setTimeout(resolve, 25));
  }
  return sourceEditorRef.value;
}

async function scrollToAnchorInActiveView(hashPart: string): Promise<void> {
  const trimmedHash = hashPart.trim();
  if (!trimmedHash) return;

  const current = activeTab.value;
  if (!current) return;

  const lineMatch = trimmedHash.match(/^L(\d+)(?:-L?\d+)?$/i);
  if (lineMatch) {
    const lineNumber = Number.parseInt(lineMatch[1], 10);
    if (Number.isFinite(lineNumber) && lineNumber > 0) {
      if (current.mode !== 'source') {
        setTabMode(current.id, 'source');
      }
      const sourceEditor = await waitForSourceEditor();
      sourceEditor?.scrollToLine(lineNumber);
      return;
    }
  }

  let decoded = trimmedHash;
  try {
    decoded = decodeURIComponent(trimmedHash);
  } catch {
    decoded = trimmedHash;
  }

  await nextTick();
  if (current.mode === 'read') {
    readerRef.value?.scrollToHeading(decoded);
  } else if (current.mode === 'source') {
    const sourceEditor = await waitForSourceEditor();
    sourceEditor?.scrollToHeading(decoded);
  }
}

async function handleRelativeLink(href: string) {
  let cleaned = href.trim();
  if (!cleaned) return;
  if (cleaned.startsWith('<') && cleaned.endsWith('>') && cleaned.length > 2) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  if (/^(?:https?:|mailto:)/i.test(cleaned)) {
    try {
      await openExternalUrl(cleaned);
    } catch {
      showToast(`无法打开链接：${cleaned}`, 'error');
    }
    return;
  }

  const tab = activeTab.value;
  if (!tab) return;

  const hashIdx = cleaned.indexOf('#');
  const rawPathPart = hashIdx >= 0 ? cleaned.slice(0, hashIdx).trim() : cleaned;
  const hashPart = hashIdx >= 0 ? cleaned.slice(hashIdx + 1).trim() : '';

  if (!rawPathPart && hashPart) {
    await scrollToAnchorInActiveView(hashPart);
    return;
  }

  try {
    const resolved = await resolveRelativePath(tab.path, rawPathPart);
    const mdExtRegex = /\.(md|markdown|mdown|mkd)$/i;
    const pathWithoutQuery = rawPathPart.split('?')[0];
    const hasExtension = /[^/\\]\.[A-Za-z0-9]{1,10}$/.test(pathWithoutQuery);
    const isLineAnchor = Boolean(hashPart && /^L(\d+)(?:-L?\d+)?$/i.test(hashPart));

    let openedTab: TabState | null = null;

    if (mdExtRegex.test(resolved)) {
      openedTab = await openFile(resolved, { focus: true });
    } else if (!hasExtension) {
      try {
        openedTab = await openFile(resolved, { focus: true });
      } catch {
        openedTab = await openFile(`${resolved}.md`, { focus: true });
      }
    } else {
      await openExternalUrl(resolved);
      return;
    }

    if (openedTab) {
      if (isLineAnchor) {
        setTabMode(openedTab.id, 'source');
        await scrollToAnchorInActiveView(hashPart);
      } else if (hashPart) {
        await scrollToAnchorInActiveView(hashPart);
      }
    }
  } catch {
    showToast(`无法打开文档：${href}`, 'error');
  }
}

// Save, Reload, Export, Print
async function handleSaveActiveTab() {
  const tab = activeTab.value;
  if (!tab) return;
  try {
    await saveTab(tab.id);
    showToast(`已保存 ${tab.title}`, 'success');
  } catch (err) {
    showToast(err instanceof Error ? err.message : '保存文件失败', 'error');
  }
}

async function handleReloadActiveTab() {
  const tab = activeTab.value;
  if (!tab) return;
  try {
    await reloadTab(tab.id);
    showToast('已从磁盘重新加载', 'info');
  } catch (err) {
    showToast(err instanceof Error ? err.message : '重新加载失败', 'error');
  }
}

async function handleExportHtml() {
  const tab = activeTab.value;
  if (!tab) return;
  try {
    const html =
      tab.mode === 'read' && readerRef.value
        ? readerRef.value.getRenderedHtml()
        : renderMarkdown(tab.content, { baseDir: tab.baseDir }).html;
    const savedPath = await exportStandaloneHtml(tab.title, html, resolvedTheme.value);
    if (savedPath) {
      showToast('已导出独立 HTML 文件', 'success');
    }
  } catch (err) {
    showToast(err instanceof Error ? err.message : '导出 HTML 失败', 'error');
  }
}

function handlePrintPdf() {
  if (!activeTab.value) return;
  printDocument();
}

// Mode, Editor Commands & Search
function handleSetMode(nextMode: TabMode) {
  const tab = activeTab.value;
  if (!tab) return;
  setTabMode(tab.id, nextMode);
  if (isEditTabMode(nextMode) && settings.defaultEditView !== nextMode) {
    updateSettings({ defaultEditView: nextMode });
  }
}

function handleToggleMode() {
  if (!activeTab.value) return;
  toggleActiveTabMode(settings.defaultEditView);
}

function handleSwitchEditView(view?: EditViewMode) {
  const tab = activeTab.value;
  if (!tab) return;
  const nextView: EditViewMode =
    view ??
    (tab.mode === 'source'
      ? 'rich'
      : tab.mode === 'rich'
        ? 'source'
        : settings.defaultEditView === 'source'
          ? 'rich'
          : 'source');
  handleSetMode(nextView);
}

function handleAlignTable() {
  if (activeTab.value?.mode !== 'source') return;
  const aligned = sourceEditorRef.value?.alignTable() ?? false;
  showToast(
    aligned ? '已对齐表格列宽' : '请将光标放在 Markdown 表格内',
    aligned ? 'success' : 'info',
  );
}

function handleEditorFormat(cmd: EditorFormatCommand) {
  const tab = activeTab.value;
  if (!tab) return;
  if (cmd === 'align-table') {
    handleAlignTable();
    return;
  }
  if (tab.mode === 'source') {
    sourceEditorRef.value?.applyFormat(cmd);
  } else if (tab.mode === 'rich') {
    richEditorRef.value?.applyFormat(cmd);
  }
}

function handleInsertTemplate(payload: EditorTemplatePayload) {
  const tab = activeTab.value;
  if (!tab) return;
  if (tab.mode === 'source') {
    sourceEditorRef.value?.insertTemplate(payload.id, payload.options);
  } else if (tab.mode === 'rich') {
    richEditorRef.value?.insertTemplate(payload.id, payload.options);
  }
}

function handleOpenSourceFind(withReplace = false, initialQuery?: string) {
  if (activeTab.value?.mode !== 'source') return;
  sourceEditorRef.value?.openFind(withReplace, initialQuery);
}

function handleOpenFind(initialQuery?: string) {
  const tab = activeTab.value;
  if (!tab) return;
  if (tab.mode === 'source') {
    handleOpenSourceFind(false, initialQuery);
    return;
  }
  if (tab.mode === 'rich') {
    showToast('富文本视图暂不支持内建搜索，可按 Ctrl+Shift+E 切到源码视图搜索', 'info');
    return;
  }
  syncFindTarget();
  findVisible.value = true;
  void nextTick(() => {
    if (initialQuery) {
      findBarRef.value?.setQuery(initialQuery);
    } else {
      findBarRef.value?.focus();
    }
  });
}

function handleToggleSidebar() {
  sidebarOpen.value = !sidebarOpen.value;
}

// Close Tab & Window Unsaved Protection
async function requestCloseTab(tabId: string) {
  const result = await closeTab(tabId, false);
  if (result === 'needs-confirm') {
    pendingClose.value = { kind: 'tab', tabId, queue: [] };
  }
}

async function requestCloseOtherTabs(keepId: string) {
  const { dirtyIds } = await closeOtherTabs(keepId);
  if (dirtyIds.length > 0) {
    pendingClose.value = { kind: 'tab', tabId: dirtyIds[0], queue: dirtyIds.slice(1) };
  }
}

async function requestCloseTabsToRight(tabId: string) {
  const { dirtyIds } = await closeTabsToRight(tabId);
  if (dirtyIds.length > 0) {
    pendingClose.value = { kind: 'tab', tabId: dirtyIds[0], queue: dirtyIds.slice(1) };
  }
}

async function requestCloseWindow() {
  const dirtyIds = tabs.value.filter((t) => t.isDirty).map((t) => t.id);
  if (dirtyIds.length === 0) {
    await closeWindow();
    return;
  }
  pendingClose.value = { kind: 'window', dirtyTabIds: dirtyIds };
}

async function advancePendingClose(action: 'save' | 'discard') {
  const task = pendingClose.value;
  if (!task) return;

  const currentId = task.kind === 'tab' ? task.tabId : task.dirtyTabIds[0];
  if (action === 'save') {
    try {
      await saveTab(currentId);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存失败，已取消关闭', 'error');
      return;
    }
  }

  await closeTab(currentId, true);

  if (task.kind === 'tab') {
    if (task.queue.length > 0) {
      pendingClose.value = {
        kind: 'tab',
        tabId: task.queue[0],
        queue: task.queue.slice(1),
      };
    } else {
      pendingClose.value = null;
    }
  } else {
    const remaining = task.dirtyTabIds.slice(1);
    if (remaining.length > 0) {
      pendingClose.value = { kind: 'window', dirtyTabIds: remaining };
    } else {
      pendingClose.value = null;
      await closeWindow();
    }
  }
}

function cancelPendingClose() {
  pendingClose.value = null;
}

// Context Menu Orchestration (All 6 Targets)
function createContextMenuHandlers(target: ContextMenuTarget): ContextMenuHandlers {
  const tabIndex = target.kind === 'tab' ? target.index : -1;
  return {
    copyText: (text) => copyToClipboard(text, '已复制文本'),
    copyMarkdown: (md) => copyToClipboard(md, '已复制 Markdown'),
    findInDocument: (q) => handleOpenFind(q),
    copyCode: (code) => copyToClipboard(code, '已复制代码'),
    copyCodeAsMarkdown: (code, lang) =>
      copyToClipboard(`\`\`\`${lang ?? ''}\n${code}\n\`\`\``, '已复制带语言标记的 Markdown'),
    openLightbox: (src, alt) => {
      lightbox.value = { visible: true, src, alt };
    },
    copyImagePath: (path) => copyToClipboard(path, '已复制图片路径'),
    revealInExplorer: async (path) => {
      try {
        await revealInExplorer(path);
      } catch {
        showToast('无法在资源管理器中显示该路径', 'error');
      }
    },
    toggleMode: handleToggleMode,
    saveDocument: handleSaveActiveTab,
    toggleSidebar: () => {
      sidebarTab.value = 'toc';
      sidebarOpen.value = !sidebarOpen.value;
    },
    toggleFocusMode,
    reloadDocument: handleReloadActiveTab,
    exportHtml: handleExportHtml,
    printPdf: handlePrintPdf,
    insertTemplate: (id, options) => handleInsertTemplate({ id, options }),
    applyFormat: (cmd) => handleEditorFormat(cmd),
    switchEditView: (view) => handleSetMode(view),
    openFindReplace: () => handleOpenSourceFind(true),
    alignTable: handleAlignTable,
    closeTab: (id) => {
      void requestCloseTab(id);
    },
    closeOtherTabs: (id) => {
      void requestCloseOtherTabs(id);
    },
    closeTabsToRight: (id) => {
      void requestCloseTabsToRight(id);
    },
    copyFilePath: (path) => copyToClipboard(path, '已复制文件路径'),
    openFile: (path) => handleOpenSingleFile(path, false),
    openFileInNewTab: (path) => handleOpenSingleFile(path, true),
    isDirty: activeTab.value?.isDirty ?? false,
    canCloseOthers: tabs.value.length > 1,
    canCloseRight: tabIndex >= 0 && tabIndex < tabs.value.length - 1,
  };
}

function openTargetContextMenu(event: MouseEvent, target: ContextMenuTarget) {
  const items = buildContextMenuItems(target, createContextMenuHandlers(target));
  contextMenu.openMenu(event, items);
}

function handleTabContextMenu(payload: { event: MouseEvent; tab: TabState; index: number }) {
  openTargetContextMenu(payload.event, {
    kind: 'tab',
    tabId: payload.tab.id,
    filePath: payload.tab.path,
    title: payload.tab.title,
    index: payload.index,
  });
}

function handleFileTreeContextMenu(payload: { event: MouseEvent; node: DirEntryNode }) {
  openTargetContextMenu(payload.event, {
    kind: 'fileTree',
    node: payload.node,
  });
}

function handleContentContextMenu(payload: { event: MouseEvent; target: ContextMenuTarget }) {
  openTargetContextMenu(payload.event, payload.target);
}

function handleGlobalContextMenu(event: MouseEvent) {
  // Always suppress WebView native context menu
  event.preventDefault();

  const el = event.target as HTMLElement | null;
  if (el?.closest('[data-vellum-chrome="true"], .vellum-context-menu, .vellum-modal')) {
    contextMenu.closeMenu();
    return;
  }

  const tab = activeTab.value;
  if (!tab) {
    contextMenu.closeMenu();
    return;
  }

  openTargetContextMenu(event, {
    kind: 'document',
    tabId: tab.id,
    filePath: tab.path,
    mode: tab.mode,
  });
}

// Global Keyboard Shortcuts
function handleGlobalKeydown(event: KeyboardEvent) {
  if (event.key === 'F11') {
    event.preventDefault();
    toggleFocusMode();
    return;
  }

  const isMod = event.ctrlKey || event.metaKey;
  if (!isMod) return;

  const key = event.key.toLowerCase();

  if (key === 'o' && event.shiftKey) {
    event.preventDefault();
    void handleOpenFolderDialog();
  } else if (key === 'o') {
    event.preventDefault();
    void handleOpenFileDialog();
  } else if (key === 'e' && event.shiftKey) {
    event.preventDefault();
    handleSwitchEditView();
  } else if (key === 'e') {
    event.preventDefault();
    handleToggleMode();
  } else if (key === 's') {
    if (!event.defaultPrevented) {
      event.preventDefault();
      void handleSaveActiveTab();
    }
  } else if (key === 'f') {
    if (!event.defaultPrevented) {
      event.preventDefault();
      handleOpenFind();
    }
  } else if (key === 'h') {
    if (activeTab.value?.mode === 'source' && !event.defaultPrevented) {
      event.preventDefault();
      handleOpenSourceFind(true);
    }
  } else if (key === 'w') {
    if (activeTab.value) {
      event.preventDefault();
      void requestCloseTab(activeTab.value.id);
    }
  } else if (key === '\\') {
    event.preventDefault();
    handleToggleSidebar();
  } else if (key === 'b') {
    if (!isEditTabMode(activeTab.value?.mode) && !event.defaultPrevented) {
      event.preventDefault();
      handleToggleSidebar();
    }
  } else if (key === ',') {
    event.preventDefault();
    settingsOpen.value = !settingsOpen.value;
  } else if (key === 'p') {
    if (activeTab.value) {
      event.preventDefault();
      handlePrintPdf();
    }
  } else if (key === 'r') {
    event.preventDefault();
    if (activeTab.value) {
      void handleReloadActiveTab();
    }
  } else if (key === '=' || key === '+') {
    event.preventDefault();
    updateSettings({ fontSize: settings.fontSize + 1 });
  } else if (key === '-') {
    event.preventDefault();
    updateSettings({ fontSize: settings.fontSize - 1 });
  } else if (key === '0') {
    event.preventDefault();
    updateSettings({ fontSize: DEFAULT_READER_SETTINGS.fontSize });
  }
}

// Reader & Sidebar Callbacks
function handleTocChange(toc: TocHeading[]) {
  if (activeTab.value) {
    updateTabToc(activeTab.value.id, toc);
  }
}

function handleScrollChange(scrollTop: number) {
  if (activeTab.value) {
    updateTabScrollTop(activeTab.value.id, scrollTop);
  }
}

function handleSelectHeading(headingId: string) {
  activeHeadingId.value = headingId;
  if (activeTab.value?.mode === 'read') {
    readerRef.value?.scrollToHeading(headingId);
  } else if (activeTab.value?.mode === 'source') {
    sourceEditorRef.value?.scrollToHeading(headingId);
  }
}

function handleOpenLightbox(payload: {
  src: string;
  alt?: string;
  absPath?: string;
  rawSrc?: string;
}) {
  lightbox.value = {
    visible: true,
    src: payload.src,
    alt: payload.alt,
  };
}

// Lifecycle & Tauri Event Subscriptions
const unlisteners: UnlistenFn[] = [];

async function syncMaximizedState() {
  try {
    isMaximized.value = await isWindowMaximized();
  } catch {
    // Non-Tauri environment
  }
}

onMounted(async () => {
  window.addEventListener('contextmenu', handleGlobalContextMenu);
  window.addEventListener('keydown', handleGlobalKeydown);

  await syncMaximizedState();

  const [uOpen, uChange, uDrop, uResize] = await Promise.all([
    onOpenPaths((payload) => {
      void openPaths(payload);
    }),
    onFileChanged((event) => {
      void handleExternalFileChanged(event);
    }),
    onDragDropFiles((paths) => {
      void handleDroppedPaths(paths);
    }),
    onWindowResized(() => {
      void syncMaximizedState();
    }),
  ]);

  unlisteners.push(uOpen, uChange, uDrop, uResize);

  try {
    const startup = await getStartupArgs();
    if (startup.files.length > 0 || startup.directories.length > 0) {
      await openPaths(startup);
    }
  } catch {
    // Startup args unavailable in browser dev preview
  }
});

onBeforeUnmount(() => {
  window.removeEventListener('contextmenu', handleGlobalContextMenu);
  window.removeEventListener('keydown', handleGlobalKeydown);
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
  }
  while (unlisteners.length > 0) {
    const unlisten = unlisteners.pop();
    unlisten?.();
  }
});
</script>

<template>
  <div class="flex h-screen w-screen flex-col overflow-hidden bg-[var(--vellum-bg)] text-[var(--vellum-ink)]">
    <!-- Frameless Liquid Glass TitleBar -->
    <TitleBar
      :tabs="tabs"
      :active-tab-id="activeTabId"
      :active-tab="activeTab"
      :sidebar-open="sidebarOpen"
      :settings="settings"
      :is-maximized="isMaximized"
      @toggle-sidebar="handleToggleSidebar"
      @open-file="handleOpenFileDialog"
      @open-folder="handleOpenFolderDialog"
      @select-tab="activateTab"
      @close-tab="requestCloseTab"
      @tab-contextmenu="handleTabContextMenu"
      @set-mode="handleSetMode"
      @toggle-mode="handleToggleMode"
      @toggle-focus="toggleFocusMode"
      @update-settings="updateSettings"
      @open-settings="settingsOpen = true"
      @open-find="handleOpenFind()"
      @save="handleSaveActiveTab"
      @minimize="minimizeWindow"
      @toggle-maximize="toggleMaximizeWindow"
      @close-window="requestCloseWindow"
    />

    <!-- Main Workspace Area -->
    <div class="relative flex min-h-0 flex-1 overflow-hidden">
      <!-- Collapsible Sidebar (hidden in focus mode) -->
      <Sidebar
        :open="sidebarOpen && !settings.focusMode"
        :active-section="sidebarTab"
        :toc="activeTab?.toc ?? []"
        :active-heading-id="activeHeadingId"
        :dir-tree="dirTree"
        :workspace-dir="workspaceDir"
        :active-file-path="activeTab?.path ?? null"
        @update:active-section="sidebarTab = $event"
        @select-heading="handleSelectHeading"
        @open-file="handleOpenSingleFile($event)"
        @open-folder="handleOpenFolderDialog"
        @refresh-tree="refreshDirectoryTree"
        @file-contextmenu="handleFileTreeContextMenu"
      />

      <!-- Document Stage -->
      <main class="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-[var(--vellum-bg)]">
        <!-- External File Modification Banner -->
        <ExternalChangeBanner
          :visible="Boolean(activeTab?.externalChanged)"
          :file-name="activeTab?.title ?? ''"
          @reload="handleReloadActiveTab"
          @keep="activeTab && dismissExternalChange(activeTab.id)"
        />

        <!-- Floating Liquid Glass Edit Toolbar (Source & Rich Modes) -->
        <EditFloatingToolbar
          v-if="activeTab && isEditTabMode(activeTab.mode)"
          :mode="activeTab.mode"
          :open="settings.sourceToolbarOpen"
          @update:open="updateSettings({ sourceToolbarOpen: $event })"
          @format="handleEditorFormat"
          @insert-template="handleInsertTemplate"
          @open-find="handleOpenSourceFind"
          @align-table="handleAlignTable"
        />

        <!-- Active Document: Read Mode vs Pure Source Mode (CM6) vs Rich WYSIWYG Mode (Tiptap) -->
        <template v-if="activeTab">
          <MarkdownReader
            v-if="activeTab.mode === 'read'"
            ref="readerRef"
            :tab="activeTab"
            :resolved-theme="resolvedTheme"
            :focus-mode="settings.focusMode"
            @toc-change="handleTocChange"
            @active-heading-change="activeHeadingId = $event"
            @scroll-change="handleScrollChange"
            @open-relative-link="handleRelativeLink"
            @open-lightbox="handleOpenLightbox"
            @contextmenu="handleContentContextMenu"
          />

          <Suspense v-else-if="activeTab.mode === 'source'">
            <MarkdownSourceEditor
              ref="sourceEditorRef"
              :key="`source-${activeTab.id}`"
              :model-value="activeTab.content"
              :resolved-theme="resolvedTheme"
              :file-path="activeTab.path"
              :base-dir="activeTab.baseDir"
              :line-numbers="settings.sourceLineNumbers"
              :word-wrap="settings.sourceWordWrap"
              :centered="settings.sourceCentered"
              :minimap="settings.sourceMinimap"
              :toolbar-open="settings.sourceToolbarOpen"
              @update:model-value="updateTabContent(activeTab.id, $event)"
              @save="handleSaveActiveTab"
              @toc-change="handleTocChange"
              @active-heading-change="activeHeadingId = $event"
              @contextmenu="handleContentContextMenu"
              @update:settings="updateSettings"
              @open-link="handleRelativeLink"
            />
            <template #fallback>
              <div
                class="flex flex-1 items-center justify-center text-[13px] text-[var(--vellum-ink-secondary)]"
              >
                正在按需加载源码编辑器...
              </div>
            </template>
          </Suspense>

          <Suspense v-else>
            <MarkdownEditor
              ref="richEditorRef"
              :key="`rich-${activeTab.id}`"
              :model-value="activeTab.content"
              :base-dir="activeTab.baseDir"
              :file-path="activeTab.path"
              :toolbar-open="settings.sourceToolbarOpen"
              @update:model-value="updateTabContent(activeTab.id, $event)"
              @save="handleSaveActiveTab"
              @open-relative-link="handleRelativeLink"
              @contextmenu="handleContentContextMenu"
            />
            <template #fallback>
              <div
                class="flex flex-1 items-center justify-center text-[13px] text-[var(--vellum-ink-secondary)]"
              >
                正在按需加载富文本编辑器...
              </div>
            </template>
          </Suspense>
        </template>

        <!-- Welcome Canvas when No Tabs Open -->
        <EmptyState
          v-else
          :recent-files="recentFiles"
          @open-file="handleOpenFileDialog"
          @open-folder="handleOpenFolderDialog"
          @open-recent="handleOpenSingleFile($event)"
          @remove-recent="removeRecentFile"
          @clear-recent="clearRecentFiles"
          @open-settings="settingsOpen = true"
        />
      </main>
    </div>

    <!-- In-Document Search Bar -->
    <FindBar
      ref="findBarRef"
      :visible="findVisible && activeTab?.mode === 'read'"
      :target-element="findTargetElement"
      @close="findVisible = false"
    />

    <!-- Image Preview Lightbox -->
    <ImageLightbox
      :visible="lightbox.visible"
      :src="lightbox.src"
      :alt="lightbox.alt"
      @close="lightbox.visible = false"
    />

    <!-- In-App Context Menu -->
    <ContextMenu
      :visible="contextMenu.visible.value"
      :x="contextMenu.x.value"
      :y="contextMenu.y.value"
      :items="contextMenu.items.value"
      @close="contextMenu.closeMenu"
    />

    <!-- Settings & Windows System Integration Modal -->
    <SettingsModal
      :visible="settingsOpen"
      :settings="settings"
      @close="settingsOpen = false"
      @update:settings="updateSettings"
      @reset="resetSettings"
    />

    <!-- Unsaved Changes Confirmation Dialog -->
    <UnsavedModal
      :visible="Boolean(unsavedPromptTab)"
      :file-name="unsavedPromptTab?.title ?? ''"
      @save="advancePendingClose('save')"
      @discard="advancePendingClose('discard')"
      @cancel="cancelPendingClose"
    />

    <!-- Transient Bottom-Center Apple Toast -->
    <Transition name="vellum-toast">
      <div
        v-if="toastState"
        data-vellum-chrome="true"
        role="status"
        aria-live="polite"
        class="liquid-glass-elevated pointer-events-none fixed bottom-7 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2 text-[12.5px] font-medium"
        :class="
          toastState.kind === 'error'
            ? 'text-red-600 dark:text-red-400'
            : 'text-[var(--vellum-ink)]'
        "
      >
        <span
          class="h-1.5 w-1.5 rounded-full"
          :class="
            toastState.kind === 'error'
              ? 'bg-red-500'
              : toastState.kind === 'success'
                ? 'bg-emerald-500'
                : 'bg-[var(--vellum-accent)]'
          "
        />
        <span>{{ toastState.message }}</span>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.vellum-toast-enter-active,
.vellum-toast-leave-active {
  transition: opacity 160ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.vellum-toast-enter-from,
.vellum-toast-leave-to {
  opacity: 0;
  transform: translate(-50%, 8px) scale(0.96);
}
</style>
