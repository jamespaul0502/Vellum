import { describe, expect, it, vi } from 'vitest';
import {
  buildContextMenuItems,
  computeMenuPosition,
  useContextMenu,
  type ContextMenuHandlers,
} from '@/composables/useContextMenu';
import type { ContextMenuItem } from '@/types/vellum';

function actionIds(items: ContextMenuItem[]): string[] {
  return items.filter((item) => item.type !== 'separator').map((item) => item.id);
}

function findAction(items: ContextMenuItem[], id: string) {
  const found = items.find((item) => item.type !== 'separator' && item.id === id);
  if (!found || found.type === 'separator') {
    throw new Error(`Expected action item with id "${id}"`);
  }
  return found;
}

describe('computeMenuPosition viewport clamping', () => {
  const menuW = 220;
  const menuH = 260;
  const vpW = 1200;
  const vpH = 800;

  it('keeps normal interior coordinates unchanged', () => {
    expect(computeMenuPosition(300, 200, menuW, menuH, vpW, vpH)).toEqual({ x: 300, y: 200 });
  });

  it('clamps top-left corner and negative coordinates to 8px margin', () => {
    expect(computeMenuPosition(0, 0, menuW, menuH, vpW, vpH)).toEqual({ x: 8, y: 8 });
    expect(computeMenuPosition(-50, -30, menuW, menuH, vpW, vpH)).toEqual({ x: 8, y: 8 });
  });

  it('flips left at top-right corner so menu never overflows right edge', () => {
    const pos = computeMenuPosition(1190, 4, menuW, menuH, vpW, vpH);
    expect(pos.x).toBe(1190 - menuW);
    expect(pos.x + menuW).toBeLessThanOrEqual(vpW - 8);
    expect(pos.y).toBe(8);
  });

  it('flips upward at bottom-left corner so menu never overflows bottom edge', () => {
    const pos = computeMenuPosition(2, 790, menuW, menuH, vpW, vpH);
    expect(pos.x).toBe(8);
    expect(pos.y).toBe(790 - menuH);
    expect(pos.y + menuH).toBeLessThanOrEqual(vpH - 8);
  });

  it('flips both axes at bottom-right corner and enforces 8px margin', () => {
    const pos = computeMenuPosition(1195, 795, menuW, menuH, vpW, vpH);
    expect(pos.x).toBe(vpW - menuW - 8);
    expect(pos.y).toBe(vpH - menuH - 8);
    expect(pos.x + menuW).toBeLessThanOrEqual(vpW - 8);
    expect(pos.y + menuH).toBeLessThanOrEqual(vpH - 8);
  });

  it('clamps safely inside a tiny viewport smaller than the menu', () => {
    const pos = computeMenuPosition(150, 120, 300, 400, 200, 200);
    expect(pos).toEqual({ x: 8, y: 8 });
  });
});

describe('buildContextMenuItems across all 6 targets', () => {
  function createMockHandlers(): Required<
    Omit<ContextMenuHandlers, 'isDirty' | 'canCloseOthers' | 'canCloseRight'>
  > {
    return {
      copyText: vi.fn(),
      copyMarkdown: vi.fn(),
      findInDocument: vi.fn(),
      copyCode: vi.fn(),
      copyCodeAsMarkdown: vi.fn(),
      openLightbox: vi.fn(),
      copyImagePath: vi.fn(),
      revealInExplorer: vi.fn(),
      toggleMode: vi.fn(),
      saveDocument: vi.fn(),
      toggleSidebar: vi.fn(),
      toggleFocusMode: vi.fn(),
      reloadDocument: vi.fn(),
      exportHtml: vi.fn(),
      printPdf: vi.fn(),
      closeTab: vi.fn(),
      closeOtherTabs: vi.fn(),
      closeTabsToRight: vi.fn(),
      copyFilePath: vi.fn(),
      openFile: vi.fn(),
      openFileInNewTab: vi.fn(),
    };
  }

  it('builds selection target items and triggers handlers', () => {
    const handlers = createMockHandlers();
    const items = buildContextMenuItems(
      { kind: 'selection', selectedText: 'Vellum', markdownText: '**Vellum**' },
      handlers,
    );

    expect(actionIds(items)).toEqual([
      'selection-copy',
      'selection-copy-markdown',
      'selection-find',
    ]);

    findAction(items, 'selection-copy').action();
    findAction(items, 'selection-copy-markdown').action();
    findAction(items, 'selection-find').action();

    expect(handlers.copyText).toHaveBeenCalledWith('Vellum');
    expect(handlers.copyMarkdown).toHaveBeenCalledWith('**Vellum**');
    expect(handlers.findInDocument).toHaveBeenCalledWith('Vellum');
  });

  it('builds code target items and invokes copy + fenced markdown handlers', () => {
    const handlers = createMockHandlers();
    const items = buildContextMenuItems(
      { kind: 'code', code: 'const x = 1;', language: 'ts' },
      handlers,
    );

    expect(actionIds(items)).toEqual(['code-copy', 'code-copy-markdown']);
    findAction(items, 'code-copy').action();
    findAction(items, 'code-copy-markdown').action();

    expect(handlers.copyCode).toHaveBeenCalledWith('const x = 1;');
    expect(handlers.copyCodeAsMarkdown).toHaveBeenCalledWith('const x = 1;', 'ts');
  });

  it('builds image target items and disables reveal when absPath is absent', () => {
    const handlers = createMockHandlers();
    const localItems = buildContextMenuItems(
      {
        kind: 'image',
        src: 'asset://localhost/pic.png',
        rawSrc: './pic.png',
        absPath: 'D:\\Docs\\pic.png',
        alt: 'Diagram',
      },
      handlers,
    );

    expect(actionIds(localItems)).toEqual(['image-lightbox', 'image-copy-path', 'image-reveal']);
    expect(findAction(localItems, 'image-reveal').disabled).toBe(false);

    findAction(localItems, 'image-lightbox').action();
    findAction(localItems, 'image-copy-path').action();
    findAction(localItems, 'image-reveal').action();

    expect(handlers.openLightbox).toHaveBeenCalledWith('asset://localhost/pic.png', 'Diagram');
    expect(handlers.copyImagePath).toHaveBeenCalledWith('D:\\Docs\\pic.png');
    expect(handlers.revealInExplorer).toHaveBeenCalledWith('D:\\Docs\\pic.png');

    const remoteItems = buildContextMenuItems(
      {
        kind: 'image',
        src: 'https://example.com/a.png',
      },
      handlers,
    );
    expect(findAction(remoteItems, 'image-reveal').disabled).toBe(true);
  });

  it('builds document target items with read vs edit mode differences', () => {
    const handlers = createMockHandlers();

    const readItems = buildContextMenuItems(
      { kind: 'document', tabId: 't1', filePath: 'D:\\Docs\\a.md', mode: 'read' },
      handlers,
    );
    expect(actionIds(readItems)).toEqual([
      'doc-toggle-mode',
      'doc-toggle-sidebar',
      'doc-focus-mode',
      'doc-reload',
      'doc-export-html',
      'doc-print-pdf',
      'doc-reveal',
    ]);
    expect(readItems.some((i) => i.id === 'doc-save')).toBe(false);

    const editItems = buildContextMenuItems(
      { kind: 'document', tabId: 't1', filePath: 'D:\\Docs\\a.md', mode: 'edit' },
      handlers,
    );
    expect(actionIds(editItems)).toContain('doc-save');
    findAction(editItems, 'doc-save').action();
    expect(handlers.saveDocument).toHaveBeenCalledTimes(1);

    const noPathItems = buildContextMenuItems({ kind: 'document', mode: 'read' }, handlers);
    expect(findAction(noPathItems, 'doc-reload').disabled).toBe(true);
    expect(findAction(noPathItems, 'doc-reveal').disabled).toBe(true);
  });

  it('builds tab target items and respects canCloseOthers / canCloseRight flags', () => {
    const handlers = createMockHandlers();
    const items = buildContextMenuItems(
      { kind: 'tab', tabId: 'tab-2', filePath: 'D:\\Docs\\b.md', title: 'b.md', index: 1 },
      { ...handlers, canCloseOthers: true, canCloseRight: false },
    );

    expect(actionIds(items)).toEqual([
      'tab-close',
      'tab-close-others',
      'tab-close-right',
      'tab-copy-path',
      'tab-reveal',
    ]);
    expect(findAction(items, 'tab-close-others').disabled).toBe(false);
    expect(findAction(items, 'tab-close-right').disabled).toBe(true);

    findAction(items, 'tab-close').action();
    findAction(items, 'tab-close-others').action();
    findAction(items, 'tab-copy-path').action();
    findAction(items, 'tab-reveal').action();

    expect(handlers.closeTab).toHaveBeenCalledWith('tab-2');
    expect(handlers.closeOtherTabs).toHaveBeenCalledWith('tab-2');
    expect(handlers.copyFilePath).toHaveBeenCalledWith('D:\\Docs\\b.md');
    expect(handlers.revealInExplorer).toHaveBeenCalledWith('D:\\Docs\\b.md');
  });

  it('builds fileTree target items differently for files vs directories', () => {
    const handlers = createMockHandlers();

    const fileItems = buildContextMenuItems(
      {
        kind: 'fileTree',
        node: { name: 'guide.md', path: 'D:\\Docs\\guide.md', isDir: false },
      },
      handlers,
    );
    expect(actionIds(fileItems)).toEqual([
      'tree-open',
      'tree-open-new-tab',
      'tree-copy-path',
      'tree-reveal',
    ]);
    findAction(fileItems, 'tree-open').action();
    findAction(fileItems, 'tree-open-new-tab').action();
    expect(handlers.openFile).toHaveBeenCalledWith('D:\\Docs\\guide.md');
    expect(handlers.openFileInNewTab).toHaveBeenCalledWith('D:\\Docs\\guide.md');

    const dirItems = buildContextMenuItems(
      {
        kind: 'fileTree',
        node: { name: 'notes', path: 'D:\\Docs\\notes', isDir: true, children: [] },
      },
      handlers,
    );
    expect(actionIds(dirItems)).toEqual(['tree-copy-path', 'tree-reveal']);
  });
});

describe('useContextMenu reactive state', () => {
  it('opens and closes menu cleanly and ignores empty item lists', () => {
    const menu = useContextMenu();
    expect(menu.visible.value).toBe(false);

    const preventDefault = vi.fn();
    menu.openMenu({ clientX: 120, clientY: 240, preventDefault }, []);
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(menu.visible.value).toBe(false);

    const items = buildContextMenuItems({ kind: 'code', code: 'x' });
    menu.openMenu({ clientX: 120, clientY: 240, preventDefault }, items);
    expect(menu.visible.value).toBe(true);
    expect(menu.x.value).toBe(120);
    expect(menu.y.value).toBe(240);
    expect(menu.items.value).toHaveLength(2);

    menu.closeMenu();
    expect(menu.visible.value).toBe(false);
  });
});
