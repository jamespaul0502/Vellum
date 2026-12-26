import { computed, ref } from 'vue';
import {
  listMarkdownDirectory,
  readMarkdownFile,
  saveMarkdownFile,
  unwatchFile,
  watchFile,
} from '@/services/tauriApi';
import type {
  DirEntryNode,
  EditViewMode,
  FileChangedEvent,
  StartupPayload,
  TabMode,
  TabState,
  TocHeading,
} from '@/types/vellum';

export interface RecentFileEntry {
  path: string;
  title: string;
  openedAt: number;
}

export type SidebarTab = 'toc' | 'files';

export type CloseTabResult = 'closed' | 'needs-confirm' | 'not-found';

const RECENT_STORAGE_KEY = 'vellum:recent-files:v1';
const MAX_RECENT_FILES = 15;

/**
 * Normalizes a filesystem path for deduplication.
 * On Windows drive paths (e.g. D:\Docs\A.md), comparison is slash- and case-insensitive.
 */
export function normalizePathKey(path: string): string {
  const unified = path.trim().replace(/\\/g, '/').replace(/\/+$/, '');
  if (/^[a-zA-Z]:/.test(unified) || unified.startsWith('//')) {
    return unified.toLowerCase();
  }
  return unified;
}

export function getFileName(path: string): string {
  const normalized = path.replace(/\\/g, '/').replace(/\/+$/, '');
  const idx = normalized.lastIndexOf('/');
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

export function getDirName(path: string): string {
  const isWindows = /^[a-zA-Z]:[\\/]/.test(path) || path.includes('\\');
  const normalized = path.replace(/\\/g, '/').replace(/\/+$/, '');
  const idx = normalized.lastIndexOf('/');
  if (idx < 0) return '';
  const dir = normalized.slice(0, idx);
  return isWindows ? dir.replace(/\//g, '\\') : dir;
}

function loadRecentFiles(): RecentFileEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentFileEntry =>
          Boolean(item) && typeof item.path === 'string' && typeof item.title === 'string',
      )
      .slice(0, MAX_RECENT_FILES);
  } catch {
    return [];
  }
}

let tabUid = 0;
function createTabId(): string {
  tabUid += 1;
  return `tab-${Date.now()}-${tabUid}`;
}

export function useTabs() {
  const tabs = ref<TabState[]>([]);
  const activeTabId = ref<string | null>(null);
  const recentFiles = ref<RecentFileEntry[]>(loadRecentFiles());
  const workspaceDir = ref<string | null>(null);
  const dirTree = ref<DirEntryNode[]>([]);
  const sidebarOpen = ref<boolean>(false);
  const sidebarTab = ref<SidebarTab>('toc');

  const activeTab = computed<TabState | null>(
    () => tabs.value.find((tab) => tab.id === activeTabId.value) ?? null,
  );

  function persistRecentFiles(): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(recentFiles.value));
    } catch {
      // Ignore storage quota errors
    }
  }

  function recordRecentFile(path: string, title: string): void {
    const key = normalizePathKey(path);
    const filtered = recentFiles.value.filter((entry) => normalizePathKey(entry.path) !== key);
    filtered.unshift({ path, title, openedAt: Date.now() });
    recentFiles.value = filtered.slice(0, MAX_RECENT_FILES);
    persistRecentFiles();
  }

  function removeRecentFile(path: string): void {
    const key = normalizePathKey(path);
    recentFiles.value = recentFiles.value.filter((entry) => normalizePathKey(entry.path) !== key);
    persistRecentFiles();
  }

  function clearRecentFiles(): void {
    recentFiles.value = [];
    persistRecentFiles();
  }

  function findTabByPath(path: string): TabState | undefined {
    const key = normalizePathKey(path);
    return tabs.value.find((tab) => normalizePathKey(tab.path) === key);
  }

  function findTabById(id: string): TabState | undefined {
    return tabs.value.find((tab) => tab.id === id);
  }

  async function populateSiblingTreeQuietly(baseDir: string): Promise<void> {
    if (!baseDir || workspaceDir.value) return;
    try {
      const nodes = await listMarkdownDirectory(baseDir);
      if (!workspaceDir.value) {
        workspaceDir.value = baseDir;
        dirTree.value = nodes;
      }
    } catch {
      // Non-fatal background enrichment
    }
  }

  async function openFile(
    path: string,
    options: { focus?: boolean; openInBackground?: boolean } = {},
  ): Promise<TabState | null> {
    const shouldFocus = options.openInBackground ? false : (options.focus ?? true);
    const existing = findTabByPath(path);
    if (existing) {
      if (shouldFocus) {
        activeTabId.value = existing.id;
      }
      recordRecentFile(existing.path, existing.title);
      return existing;
    }

    const doc = await readMarkdownFile(path);
    const baseDir = getDirName(doc.path);
    const title = doc.name || getFileName(doc.path);

    const newTab: TabState = {
      id: createTabId(),
      path: doc.path,
      title,
      content: doc.content,
      savedContent: doc.content,
      mode: 'read',
      isDirty: false,
      externalChanged: false,
      scrollTop: 0,
      toc: [],
      baseDir,
      mtimeMs: doc.mtimeMs,
    };

    tabs.value.push(newTab);
    if (shouldFocus || !activeTabId.value) {
      activeTabId.value = newTab.id;
    }

    recordRecentFile(doc.path, title);

    // Watch file for live external changes (ignore watch errors cleanly)
    void watchFile(doc.path).catch(() => {});

    // Populate sibling directory tree quietly without opening sidebar
    if (baseDir && !workspaceDir.value) {
      void populateSiblingTreeQuietly(baseDir);
    }

    return newTab;
  }

  async function openDirectory(dirPath: string): Promise<void> {
    if (!dirPath) return;
    workspaceDir.value = dirPath;
    const nodes = await listMarkdownDirectory(dirPath);
    dirTree.value = nodes;
    sidebarOpen.value = true;
    sidebarTab.value = 'files';
  }

  async function refreshDirectoryTree(): Promise<void> {
    if (!workspaceDir.value) return;
    dirTree.value = await listMarkdownDirectory(workspaceDir.value);
  }

  async function openPaths(payload: StartupPayload): Promise<void> {
    if (payload.directories && payload.directories.length > 0) {
      await openDirectory(payload.directories[0]);
    }
    if (payload.files && payload.files.length > 0) {
      for (const filePath of payload.files) {
        try {
          await openFile(filePath, { focus: true });
        } catch {
          // Continue opening remaining files if one fails
        }
      }
    }
  }

  function activateTab(id: string): void {
    if (findTabById(id)) {
      activeTabId.value = id;
    }
  }

  function setTabMode(id: string, mode: TabMode): void {
    const tab = findTabById(id);
    if (!tab) return;
    tab.mode = mode;
  }

  function toggleActiveTabMode(preferredEditView: EditViewMode = 'source'): void {
    const tab = activeTab.value;
    if (!tab) return;
    tab.mode = tab.mode === 'read' ? preferredEditView : 'read';
  }

  function updateTabContent(id: string, content: string): void {
    const tab = findTabById(id);
    if (!tab) return;
    tab.content = content;
    tab.isDirty = tab.content !== tab.savedContent;
  }

  function updateTabToc(id: string, toc: TocHeading[]): void {
    const tab = findTabById(id);
    if (!tab) return;
    tab.toc = toc;
  }

  function updateTabScrollTop(id: string, scrollTop: number): void {
    const tab = findTabById(id);
    if (!tab) return;
    tab.scrollTop = Math.max(0, scrollTop);
  }

  async function saveTab(id: string): Promise<boolean> {
    const tab = findTabById(id);
    if (!tab) return false;
    const savedDoc = await saveMarkdownFile(tab.path, tab.content);
    tab.savedContent = tab.content;
    tab.isDirty = false;
    tab.externalChanged = false;
    tab.mtimeMs = savedDoc.mtimeMs;
    return true;
  }

  async function reloadTab(id: string): Promise<boolean> {
    const tab = findTabById(id);
    if (!tab) return false;
    const doc = await readMarkdownFile(tab.path);
    tab.content = doc.content;
    tab.savedContent = doc.content;
    tab.isDirty = false;
    tab.externalChanged = false;
    tab.mtimeMs = doc.mtimeMs;
    return true;
  }

  function dismissExternalChange(id: string): void {
    const tab = findTabById(id);
    if (!tab) return;
    tab.externalChanged = false;
  }

  async function handleExternalFileChanged(event: FileChangedEvent): Promise<void> {
    const tab = findTabByPath(event.path);
    if (!tab) return;

    // Only silently reload in clean 'read' mode; any edit mode ('source' | 'rich')
    // or dirty tab flags an external change without overwriting user state.
    if (tab.mode === 'read' && !tab.isDirty) {
      try {
        const doc = await readMarkdownFile(tab.path);
        tab.content = doc.content;
        tab.savedContent = doc.content;
        tab.mtimeMs = doc.mtimeMs;
        tab.externalChanged = false;
      } catch {
        // File might be transiently locked during external atomic save
      }
      return;
    }

    // Never overwrite unsaved user edits or yank cursor during active editing
    tab.externalChanged = true;
  }

  async function closeTab(id: string, force = false): Promise<CloseTabResult> {
    const idx = tabs.value.findIndex((tab) => tab.id === id);
    if (idx === -1) return 'not-found';

    const target = tabs.value[idx];
    if (!force && target.isDirty) {
      return 'needs-confirm';
    }

    tabs.value.splice(idx, 1);
    void unwatchFile(target.path).catch(() => {});

    if (activeTabId.value === id) {
      const nextTab = tabs.value[idx] ?? tabs.value[idx - 1] ?? null;
      activeTabId.value = nextTab ? nextTab.id : null;
    }

    return 'closed';
  }

  async function closeOtherTabs(keepId: string): Promise<{ closedIds: string[]; dirtyIds: string[] }> {
    const closedIds: string[] = [];
    const dirtyIds: string[] = [];
    const candidateIds = tabs.value.filter((t) => t.id !== keepId).map((t) => t.id);

    for (const id of candidateIds) {
      const res = await closeTab(id, false);
      if (res === 'closed') closedIds.push(id);
      else if (res === 'needs-confirm') dirtyIds.push(id);
    }

    if (findTabById(keepId)) {
      activeTabId.value = keepId;
    }

    return { closedIds, dirtyIds };
  }

  async function closeTabsToRight(id: string): Promise<{ closedIds: string[]; dirtyIds: string[] }> {
    const idx = tabs.value.findIndex((t) => t.id === id);
    if (idx === -1) return { closedIds: [], dirtyIds: [] };

    const closedIds: string[] = [];
    const dirtyIds: string[] = [];
    const candidateIds = tabs.value.slice(idx + 1).map((t) => t.id);

    for (const targetId of candidateIds) {
      const res = await closeTab(targetId, false);
      if (res === 'closed') closedIds.push(targetId);
      else if (res === 'needs-confirm') dirtyIds.push(targetId);
    }

    return { closedIds, dirtyIds };
  }

  return {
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
  };
}
