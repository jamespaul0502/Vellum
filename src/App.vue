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
import type { ContextMenuTarget, DirEntryNode, TabState, TocHeading } from '@/types/vellum';

// Lazy-load Tiptap WYSIWYG editor ONLY when entering edit mode
const MarkdownEditor = defineAsyncComponent(() => import('@/components/MarkdownEditor.vue'));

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
    if (activeTab.value?.mode === 'edit' && findVisible.value) {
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

async function handleRelativeLink(href: string) {
  const tab = activeTab.value;
  if (!tab) return;

  const [rawPathPart, hashPart] = href.split('#');
  if (!rawPathPart && hashPart) {
    readerRef.value?.scrollToHeading(decodeURIComponent(hashPart));
    return;
  }

  try {
    const resolved = await resolveRelativePath(tab.path, rawPathPart);
    if (/\.(md|markdown|mdown|mkd)$/i.test(resolved)) {
      await openFile(resolved, { focus: true });
      if (hashPart) {
        await nextTick();
        readerRef.value?.scrollToHeading(decodeURIComponent(hashPart));
      }
    } else {
      await openExternalUrl(resolved);
    }
  } catch {
    showToast(`无法打开链接：${href}`, 'error');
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

// Mode & Search
function handleToggleMode() {
  if (!activeTab.value) return;
  toggleActiveTabMode();
}

function handleOpenFind(initialQuery?: string) {
  const tab = activeTab.value;
  if (!tab) return;
  if (tab.mode === 'edit') {
    showToast('文档搜索仅在阅读模式下可用（按 Ctrl+E 切换）', 'info');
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
  } else if (key === 'e') {
    event.preventDefault();
    handleToggleMode();
  } else if (key === 's') {
    event.preventDefault();
    void handleSaveActiveTab();
  } else if (key === 'f') {
    event.preventDefault();
    handleOpenFind();
  } else if (key === 'w') {
    if (activeTab.value) {
      event.preventDefault();
      void requestCloseTab(activeTab.value.id);
    }
  } else if (key === '\\' || key === 'b') {
    event.preventDefault();
    handleToggleSidebar();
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
  readerRef.value?.scrollToHeading(headingId);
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

        <!-- Active Document: Read Mode (Fast Engine) vs Lazy Edit Mode (Tiptap) -->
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

          <Suspense v-else>
            <MarkdownEditor
              :key="activeTab.id"
              :model-value="activeTab.content"
              :base-dir="activeTab.baseDir"
              :file-path="activeTab.path"
              @update:model-value="updateTabContent(activeTab.id, $event)"
              @save="handleSaveActiveTab"
              @contextmenu="handleContentContextMenu"
            />
            <template #fallback>
              <div
                class="flex flex-1 items-center justify-center text-[13px] text-[var(--vellum-ink-secondary)]"
              >
                正在按需加载编辑器内核...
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
