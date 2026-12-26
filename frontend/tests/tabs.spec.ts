import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileDocument } from '@/types/vellum';

const mockApi = vi.hoisted(() => ({
  readMarkdownFile: vi.fn<(path: string) => Promise<FileDocument>>(),
  saveMarkdownFile: vi.fn<(path: string, content: string) => Promise<FileDocument>>(),
  listMarkdownDirectory: vi.fn().mockResolvedValue([]),
  watchFile: vi.fn().mockResolvedValue(undefined),
  unwatchFile: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/services/tauriApi', () => ({
  readMarkdownFile: mockApi.readMarkdownFile,
  saveMarkdownFile: mockApi.saveMarkdownFile,
  listMarkdownDirectory: mockApi.listMarkdownDirectory,
  watchFile: mockApi.watchFile,
  unwatchFile: mockApi.unwatchFile,
}));

import { getDirName, getFileName, normalizePathKey, useTabs } from '@/composables/useTabs';
import { DEFAULT_READER_SETTINGS, useSettings } from '@/composables/useSettings';

function makeDoc(path: string, content: string, mtimeMs = 1000): FileDocument {
  return {
    path,
    name: getFileName(path),
    content,
    mtimeMs,
    sizeBytes: content.length,
    encoding: 'utf-8',
  };
}

describe('useTabs path helpers', () => {
  it('normalizes Windows paths case-insensitively and unifies slashes', () => {
    expect(normalizePathKey('D:\\Docs\\Guide.MD')).toBe('d:/docs/guide.md');
    expect(normalizePathKey('d:/docs/guide.md/')).toBe('d:/docs/guide.md');
    expect(normalizePathKey('/home/user/Readme.md')).toBe('/home/user/Readme.md');
  });

  it('extracts filename and parent directory correctly', () => {
    expect(getFileName('D:\\Docs\\notes\\intro.md')).toBe('intro.md');
    expect(getDirName('D:\\Docs\\notes\\intro.md')).toBe('D:\\Docs\\notes');
    expect(getDirName('/docs/intro.md')).toBe('/docs');
  });
});

describe('useTabs multi-tab workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mockApi.listMarkdownDirectory.mockResolvedValue([]);
    mockApi.watchFile.mockResolvedValue(undefined);
    mockApi.unwatchFile.mockResolvedValue(undefined);
  });

  it('deduplicates tabs across Windows case and slash variations and focuses existing tab', async () => {
    mockApi.readMarkdownFile.mockImplementation(async (p) => makeDoc(p, `# Content of ${p}`));

    const store = useTabs();
    const first = await store.openFile('D:\\Docs\\Notes\\Guide.md');
    const second = await store.openFile('D:\\Docs\\Notes\\Other.md');
    expect(store.tabs.value).toHaveLength(2);
    expect(store.activeTabId.value).toBe(second?.id);

    // Re-opening with different casing & forward slashes reuses first tab without re-reading disk
    const reopened = await store.openFile('d:/docs/notes/guide.md');
    expect(reopened?.id).toBe(first?.id);
    expect(store.tabs.value).toHaveLength(2);
    expect(store.activeTabId.value).toBe(first?.id);
    expect(mockApi.readMarkdownFile).toHaveBeenCalledTimes(2);
    expect(mockApi.watchFile).toHaveBeenCalledTimes(2);
  });

  it('tracks dirty state accurately and resets dirty state on revert or save', async () => {
    mockApi.readMarkdownFile.mockResolvedValue(makeDoc('D:\\Docs\\a.md', 'Initial', 100));
    mockApi.saveMarkdownFile.mockImplementation(async (p, content) => makeDoc(p, content, 200));

    const store = useTabs();
    const tab = await store.openFile('D:\\Docs\\a.md');
    expect(tab).not.toBeNull();
    expect(tab?.mode).toBe('read');
    expect(tab?.isDirty).toBe(false);

    store.updateTabContent(tab!.id, 'Modified');
    expect(tab?.isDirty).toBe(true);

    // Reverting back to savedContent clears dirty flag
    store.updateTabContent(tab!.id, 'Initial');
    expect(tab?.isDirty).toBe(false);

    // Saving persists content and updates mtime
    store.updateTabContent(tab!.id, 'Final saved');
    expect(tab?.isDirty).toBe(true);

    const saved = await store.saveTab(tab!.id);
    expect(saved).toBe(true);
    expect(mockApi.saveMarkdownFile).toHaveBeenCalledWith('D:\\Docs\\a.md', 'Final saved');
    expect(tab?.isDirty).toBe(false);
    expect(tab?.savedContent).toBe('Final saved');
    expect(tab?.mtimeMs).toBe(200);
  });

  it('silently reloads external changes in clean read mode', async () => {
    mockApi.readMarkdownFile
      .mockResolvedValueOnce(makeDoc('D:\\Docs\\live.md', 'Version 1', 100))
      .mockResolvedValueOnce(makeDoc('D:\\Docs\\live.md', 'Version 2 from disk', 200));

    const store = useTabs();
    const tab = await store.openFile('D:\\Docs\\live.md');
    expect(tab?.content).toBe('Version 1');

    await store.handleExternalFileChanged({ path: 'd:/docs/live.md', mtimeMs: 200 });

    expect(tab?.content).toBe('Version 2 from disk');
    expect(tab?.savedContent).toBe('Version 2 from disk');
    expect(tab?.externalChanged).toBe(false);
    expect(tab?.mtimeMs).toBe(200);
  });

  it('toggles active tab mode between read and preferred edit view (source or rich)', async () => {
    mockApi.readMarkdownFile.mockResolvedValue(makeDoc('D:\\Docs\\toggle.md', '# Toggle', 100));

    const store = useTabs();
    const tab = await store.openFile('D:\\Docs\\toggle.md');
    expect(tab?.mode).toBe('read');

    // Default toggle enters 'source'
    store.toggleActiveTabMode();
    expect(tab?.mode).toBe('source');

    // Toggling from any edit mode returns to 'read'
    store.toggleActiveTabMode('rich');
    expect(tab?.mode).toBe('read');

    // Explicit preferred edit view enters 'rich'
    store.toggleActiveTabMode('rich');
    expect(tab?.mode).toBe('rich');

    // Toggling from 'rich' returns to 'read'
    store.toggleActiveTabMode('source');
    expect(tab?.mode).toBe('read');
  });

  it('sets externalChanged conflict flag in source and rich edit modes without overwriting', async () => {
    mockApi.readMarkdownFile
      .mockResolvedValueOnce(makeDoc('D:\\Docs\\edit.md', 'Original', 100))
      .mockResolvedValueOnce(makeDoc('D:\\Docs\\edit.md', 'Disk updated', 300));

    const store = useTabs();
    const tab = await store.openFile('D:\\Docs\\edit.md');
    store.setTabMode(tab!.id, 'source');
    store.updateTabContent(tab!.id, 'Unsaved local draft');

    await store.handleExternalFileChanged({ path: 'D:\\Docs\\edit.md', mtimeMs: 300 });

    expect(tab?.externalChanged).toBe(true);
    expect(tab?.content).toBe('Unsaved local draft');
    expect(mockApi.readMarkdownFile).toHaveBeenCalledTimes(1);

    // Dismissing keeps local draft
    store.dismissExternalChange(tab!.id);
    expect(tab?.externalChanged).toBe(false);
    expect(tab?.content).toBe('Unsaved local draft');

    // Even a clean tab in 'rich' edit mode flags externalChanged rather than yanking cursor
    await store.reloadTab(tab!.id);
    expect(tab?.content).toBe('Disk updated');
    expect(tab?.savedContent).toBe('Disk updated');
    expect(tab?.isDirty).toBe(false);
    expect(tab?.externalChanged).toBe(false);

    store.setTabMode(tab!.id, 'rich');
    await store.handleExternalFileChanged({ path: 'D:\\Docs\\edit.md', mtimeMs: 400 });
    expect(tab?.externalChanged).toBe(true);
    expect(mockApi.readMarkdownFile).toHaveBeenCalledTimes(2);
  });

  it('guards closing dirty tabs unless force=true and unwatches on close', async () => {
    mockApi.readMarkdownFile.mockImplementation(async (p) => makeDoc(p, `Body ${p}`));

    const store = useTabs();
    const t1 = (await store.openFile('D:\\Docs\\1.md'))!;
    const t2 = (await store.openFile('D:\\Docs\\2.md'))!;

    store.updateTabContent(t2.id, 'Unsaved change');

    const blocked = await store.closeTab(t2.id);
    expect(blocked).toBe('needs-confirm');
    expect(store.tabs.value).toHaveLength(2);
    expect(mockApi.unwatchFile).not.toHaveBeenCalled();

    const forced = await store.closeTab(t2.id, true);
    expect(forced).toBe('closed');
    expect(store.tabs.value).toHaveLength(1);
    expect(store.activeTabId.value).toBe(t1.id);
    expect(mockApi.unwatchFile).toHaveBeenCalledWith('D:\\Docs\\2.md');
  });

  it('closes other tabs and tabs to right while preserving dirty tabs for confirmation', async () => {
    mockApi.readMarkdownFile.mockImplementation(async (p) => makeDoc(p, `Body ${p}`));

    const store = useTabs();
    const t1 = (await store.openFile('D:\\Docs\\1.md'))!;
    const t2 = (await store.openFile('D:\\Docs\\2.md'))!;
    const t3 = (await store.openFile('D:\\Docs\\3.md'))!;
    const t4 = (await store.openFile('D:\\Docs\\4.md'))!;

    // Make t3 dirty
    store.updateTabContent(t3.id, 'Dirty 3');

    const rightRes = await store.closeTabsToRight(t2.id);
    expect(rightRes.closedIds).toEqual([t4.id]);
    expect(rightRes.dirtyIds).toEqual([t3.id]);
    expect(store.tabs.value.map((t) => t.id)).toEqual([t1.id, t2.id, t3.id]);

    const othersRes = await store.closeOtherTabs(t2.id);
    expect(othersRes.closedIds).toEqual([t1.id]);
    expect(othersRes.dirtyIds).toEqual([t3.id]);
    expect(store.tabs.value.map((t) => t.id)).toEqual([t2.id, t3.id]);
    expect(store.activeTabId.value).toBe(t2.id);
  });
});

describe('useSettings source editor preferences', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('provides defaults and validates/persists new edit view & source editor fields', async () => {
    expect(DEFAULT_READER_SETTINGS.defaultEditView).toBe('source');
    expect(DEFAULT_READER_SETTINGS.sourceLineNumbers).toBe(false);
    expect(DEFAULT_READER_SETTINGS.sourceWordWrap).toBe(true);
    expect(DEFAULT_READER_SETTINGS.sourceCentered).toBe(false);
    expect(DEFAULT_READER_SETTINGS.sourceMinimap).toBe(true);
    expect(DEFAULT_READER_SETTINGS.sourceToolbarOpen).toBe(true);

    const store = useSettings();
    store.updateSettings({
      defaultEditView: 'rich',
      sourceLineNumbers: true,
      sourceWordWrap: false,
      sourceCentered: true,
      sourceMinimap: false,
      sourceToolbarOpen: false,
    });

    // Wait a microtask for reactive watch persistence
    await Promise.resolve();

    const reloaded = useSettings();
    expect(reloaded.settings.defaultEditView).toBe('rich');
    expect(reloaded.settings.sourceLineNumbers).toBe(true);
    expect(reloaded.settings.sourceWordWrap).toBe(false);
    expect(reloaded.settings.sourceCentered).toBe(true);
    expect(reloaded.settings.sourceMinimap).toBe(false);
    expect(reloaded.settings.sourceToolbarOpen).toBe(false);
  });

  it('falls back to defaults when persisted values are invalid', () => {
    window.localStorage.setItem(
      'vellum:reader-settings:v1',
      JSON.stringify({
        defaultEditView: 'invalid-mode',
        sourceLineNumbers: 'yes',
        sourceWordWrap: 123,
        sourceCentered: null,
        sourceMinimap: 'no',
        sourceToolbarOpen: 0,
      }),
    );

    const store = useSettings();
    expect(store.settings.defaultEditView).toBe('source');
    expect(store.settings.sourceLineNumbers).toBe(false);
    expect(store.settings.sourceWordWrap).toBe(true);
    expect(store.settings.sourceCentered).toBe(false);
    expect(store.settings.sourceMinimap).toBe(true);
    expect(store.settings.sourceToolbarOpen).toBe(true);
  });
});
