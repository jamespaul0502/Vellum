import { describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import ContextMenu from '@/components/ContextMenu.vue';
import EditFloatingToolbar from '@/components/EditFloatingToolbar.vue';
import {
  buildContextMenuItems,
  computeMenuPosition,
  computeSubmenuPosition,
  useContextMenu,
  type ContextMenuHandlers,
} from '@/composables/useContextMenu';
import type { ContextMenuItem } from '@/types/vellum';

type ActionItem = Extract<ContextMenuItem, { action: () => void | Promise<void> }>;
type SubmenuItem = Extract<ContextMenuItem, { type: 'submenu' }>;

function itemIds(items: ContextMenuItem[]): string[] {
  return items.filter((item) => item.type !== 'separator').map((item) => item.id);
}

function findAction(items: ContextMenuItem[], id: string): ActionItem {
  const found = items.find(
    (item): item is ActionItem =>
      item.type !== 'separator' && item.type !== 'submenu' && item.id === id,
  );
  if (!found) {
    throw new Error(`Expected action item with id "${id}"`);
  }
  return found;
}

function findSubmenu(items: ContextMenuItem[], id: string): SubmenuItem {
  const found = items.find(
    (item): item is SubmenuItem => item.type === 'submenu' && item.id === id,
  );
  if (!found) {
    throw new Error(`Expected submenu item with id "${id}"`);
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

describe('computeSubmenuPosition viewport clamping', () => {
  const subW = 210;
  const subH = 240;
  const vpW = 1200;
  const vpH = 800;

  it('opens to the right by default with optical top alignment', () => {
    const pos = computeSubmenuPosition(
      { left: 200, right: 420, top: 180, bottom: 212 },
      subW,
      subH,
      vpW,
      vpH,
    );
    expect(pos).toEqual({ x: 424, y: 175, placement: 'right' });
  });

  it('flips to the left when right side would overflow the viewport', () => {
    const pos = computeSubmenuPosition(
      { left: 950, right: 1170, top: 160, bottom: 192 },
      subW,
      subH,
      vpW,
      vpH,
    );
    expect(pos.placement).toBe('left');
    expect(pos.x).toBe(950 - subW - 4);
    expect(pos.x).toBeGreaterThanOrEqual(8);
  });

  it('clamps top and bottom within 8px safety margin', () => {
    const topPos = computeSubmenuPosition(
      { left: 100, right: 320, top: 4, bottom: 36 },
      subW,
      subH,
      vpW,
      vpH,
    );
    expect(topPos.y).toBe(8);

    const bottomPos = computeSubmenuPosition(
      { left: 100, right: 320, top: 720, bottom: 752 },
      subW,
      subH,
      vpW,
      vpH,
    );
    expect(bottomPos.y).toBe(vpH - subH - 8);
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
      insertTemplate: vi.fn(),
      applyFormat: vi.fn(),
      switchEditView: vi.fn(),
      openFindReplace: vi.fn(),
      alignTable: vi.fn(),
      closeTab: vi.fn(),
      closeOtherTabs: vi.fn(),
      closeTabsToRight: vi.fn(),
      copyFilePath: vi.fn(),
      openFile: vi.fn(),
      openFileInNewTab: vi.fn(),
    };
  }

  it('builds selection target items in read mode without format submenu', () => {
    const handlers = createMockHandlers();
    const items = buildContextMenuItems(
      { kind: 'selection', selectedText: 'Vellum', markdownText: '**Vellum**', mode: 'read' },
      handlers,
    );

    expect(itemIds(items)).toEqual([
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

  it('builds selection format submenu in source and rich edit modes', () => {
    for (const mode of ['source', 'rich'] as const) {
      const handlers = createMockHandlers();
      const items = buildContextMenuItems(
        { kind: 'selection', selectedText: 'hello', mode },
        handlers,
      );

      expect(itemIds(items)).toEqual([
        'selection-copy',
        'selection-copy-markdown',
        'selection-format-wrap',
        'selection-find',
      ]);

      const formatSubmenu = findSubmenu(items, 'selection-format-wrap');
      expect(formatSubmenu.label).toBe('格式包裹');
      expect(itemIds(formatSubmenu.children)).toEqual([
        'selection-fmt-bold',
        'selection-fmt-italic',
        'selection-fmt-strikethrough',
        'selection-fmt-inline-code',
        'selection-fmt-link',
      ]);

      findAction(formatSubmenu.children, 'selection-fmt-bold').action();
      findAction(formatSubmenu.children, 'selection-fmt-italic').action();
      findAction(formatSubmenu.children, 'selection-fmt-strikethrough').action();
      findAction(formatSubmenu.children, 'selection-fmt-inline-code').action();
      findAction(formatSubmenu.children, 'selection-fmt-link').action();

      expect(handlers.applyFormat).toHaveBeenNthCalledWith(1, 'bold');
      expect(handlers.applyFormat).toHaveBeenNthCalledWith(2, 'italic');
      expect(handlers.applyFormat).toHaveBeenNthCalledWith(3, 'strikethrough');
      expect(handlers.applyFormat).toHaveBeenNthCalledWith(4, 'inline-code');
      expect(handlers.applyFormat).toHaveBeenNthCalledWith(5, 'link');
    }
  });

  it('builds code target items and invokes copy + fenced markdown handlers', () => {
    const handlers = createMockHandlers();
    const items = buildContextMenuItems(
      { kind: 'code', code: 'const x = 1;', language: 'ts' },
      handlers,
    );

    expect(itemIds(items)).toEqual(['code-copy', 'code-copy-markdown']);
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

    expect(itemIds(localItems)).toEqual(['image-lightbox', 'image-copy-path', 'image-reveal']);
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

  it('builds clean document target items in read mode', () => {
    const handlers = createMockHandlers();

    const readItems = buildContextMenuItems(
      { kind: 'document', tabId: 't1', filePath: 'D:\\Docs\\a.md', mode: 'read' },
      handlers,
    );
    expect(itemIds(readItems)).toEqual([
      'doc-toggle-mode',
      'doc-toggle-sidebar',
      'doc-focus-mode',
      'doc-reload',
      'doc-export-html',
      'doc-print-pdf',
      'doc-reveal',
    ]);
    expect(readItems.some((i) => i.id === 'doc-save')).toBe(false);
    expect(readItems.some((i) => i.id === 'edit-insert-template')).toBe(false);

    const noPathItems = buildContextMenuItems({ kind: 'document', mode: 'read' }, handlers);
    expect(findAction(noPathItems, 'doc-reload').disabled).toBe(true);
    expect(findAction(noPathItems, 'doc-reveal').disabled).toBe(true);
  });

  it('builds document target items in source mode with template submenu and source utilities', () => {
    const handlers = createMockHandlers();

    const sourceItems = buildContextMenuItems(
      { kind: 'document', tabId: 't1', filePath: 'D:\\Docs\\a.md', mode: 'source' },
      handlers,
    );

    expect(itemIds(sourceItems)).toEqual([
      'edit-insert-template',
      'edit-align-table',
      'edit-find-replace',
      'doc-switch-edit-view',
      'doc-toggle-mode',
      'doc-save',
      'doc-toggle-sidebar',
      'doc-focus-mode',
      'doc-reload',
      'doc-export-html',
      'doc-print-pdf',
      'doc-reveal',
    ]);

    const tplSubmenu = findSubmenu(sourceItems, 'edit-insert-template');
    expect(tplSubmenu.label).toBe('插入模板');
    expect(itemIds(tplSubmenu.children)).toEqual([
      'tpl-table',
      'tpl-code-block',
      'tpl-blockquote',
      'tpl-task-list',
      'tpl-callout',
      'tpl-mermaid',
      'tpl-math',
    ]);

    findAction(tplSubmenu.children, 'tpl-table').action();
    findAction(tplSubmenu.children, 'tpl-code-block').action();
    findAction(tplSubmenu.children, 'tpl-blockquote').action();
    findAction(tplSubmenu.children, 'tpl-task-list').action();
    findAction(tplSubmenu.children, 'tpl-callout').action();
    findAction(tplSubmenu.children, 'tpl-mermaid').action();
    findAction(tplSubmenu.children, 'tpl-math').action();

    expect(handlers.insertTemplate).toHaveBeenNthCalledWith(1, 'table', { rows: 3, cols: 3 });
    expect(handlers.insertTemplate).toHaveBeenNthCalledWith(2, 'code-block');
    expect(handlers.insertTemplate).toHaveBeenNthCalledWith(3, 'blockquote');
    expect(handlers.insertTemplate).toHaveBeenNthCalledWith(4, 'task-list');
    expect(handlers.insertTemplate).toHaveBeenNthCalledWith(5, 'callout-note');
    expect(handlers.insertTemplate).toHaveBeenNthCalledWith(6, 'mermaid');
    expect(handlers.insertTemplate).toHaveBeenNthCalledWith(7, 'math');

    findAction(sourceItems, 'edit-align-table').action();
    findAction(sourceItems, 'edit-find-replace').action();
    findAction(sourceItems, 'doc-switch-edit-view').action();
    findAction(sourceItems, 'doc-toggle-mode').action();
    findAction(sourceItems, 'doc-save').action();

    expect(handlers.alignTable).toHaveBeenCalledTimes(1);
    expect(handlers.openFindReplace).toHaveBeenCalledTimes(1);
    expect(handlers.switchEditView).toHaveBeenCalledWith('rich');
    expect(handlers.toggleMode).toHaveBeenCalledTimes(1);
    expect(handlers.saveDocument).toHaveBeenCalledTimes(1);
  });

  it('builds document target items in rich mode with template submenu and switch-to-source', () => {
    const handlers = createMockHandlers();

    const richItems = buildContextMenuItems(
      { kind: 'document', tabId: 't1', filePath: 'D:\\Docs\\a.md', mode: 'rich' },
      handlers,
    );

    expect(itemIds(richItems)).toEqual([
      'edit-insert-template',
      'doc-switch-edit-view',
      'doc-toggle-mode',
      'doc-save',
      'doc-toggle-sidebar',
      'doc-focus-mode',
      'doc-reload',
      'doc-export-html',
      'doc-print-pdf',
      'doc-reveal',
    ]);
    expect(richItems.some((i) => i.id === 'edit-align-table')).toBe(false);
    expect(richItems.some((i) => i.id === 'edit-find-replace')).toBe(false);

    const switchItem = findAction(richItems, 'doc-switch-edit-view');
    expect(switchItem.label).toBe('切换到源码视图');
    switchItem.action();
    expect(handlers.switchEditView).toHaveBeenCalledWith('source');
  });

  it('builds tab target items and respects canCloseOthers / canCloseRight flags', () => {
    const handlers = createMockHandlers();
    const items = buildContextMenuItems(
      { kind: 'tab', tabId: 'tab-2', filePath: 'D:\\Docs\\b.md', title: 'b.md', index: 1 },
      { ...handlers, canCloseOthers: true, canCloseRight: false },
    );

    expect(itemIds(items)).toEqual([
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
    expect(itemIds(fileItems)).toEqual([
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
    expect(itemIds(dirItems)).toEqual(['tree-copy-path', 'tree-reveal']);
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

describe('ContextMenu.vue nested submenu rendering & interactions', () => {
  it('opens nested submenu on click, triggers child action, and supports ArrowRight/ArrowLeft/Escape', async () => {
    const insertTemplate = vi.fn();
    const items = buildContextMenuItems(
      { kind: 'document', tabId: 't1', filePath: 'D:\\Docs\\a.md', mode: 'source' },
      { insertTemplate },
    );

    const wrapper = mount(ContextMenu, {
      props: {
        visible: true,
        x: 100,
        y: 100,
        items,
      },
      global: {
        stubs: {
          teleport: true,
        },
      },
    });

    await nextTick();

    const submenuTrigger = wrapper.find('.vellum-context-submenu-trigger');
    expect(submenuTrigger.exists()).toBe(true);
    expect(submenuTrigger.attributes('aria-haspopup')).toBe('menu');
    expect(submenuTrigger.attributes('aria-expanded')).toBe('false');
    expect(wrapper.find('.vellum-submenu-panel').exists()).toBe(false);

    // Open via click
    await submenuTrigger.trigger('click');
    await nextTick();

    expect(submenuTrigger.attributes('aria-expanded')).toBe('true');
    const submenuPanel = wrapper.find('.vellum-submenu-panel');
    expect(submenuPanel.exists()).toBe(true);
    const subButtons = submenuPanel.findAll('button[role="menuitem"]');
    expect(subButtons).toHaveLength(7);

    // ArrowLeft closes submenu without closing parent
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    await nextTick();
    expect(wrapper.find('.vellum-submenu-panel').exists()).toBe(false);
    expect(wrapper.emitted('close')).toBeUndefined();

    // ArrowDown focuses first enabled item (edit-insert-template), ArrowRight opens submenu
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    await nextTick();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await nextTick();
    expect(wrapper.find('.vellum-submenu-panel').exists()).toBe(true);

    // Escape closes open submenu first
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await nextTick();
    expect(wrapper.find('.vellum-submenu-panel').exists()).toBe(false);
    expect(wrapper.emitted('close')).toBeUndefined();

    // Click submenu trigger again, then click first child (表格 3x3)
    await submenuTrigger.trigger('click');
    await nextTick();
    const tableBtn = wrapper.findAll('.vellum-submenu-panel button[role="menuitem"]')[0];
    await tableBtn.trigger('click');

    expect(insertTemplate).toHaveBeenCalledWith('table', { rows: 3, cols: 3 });
    expect(wrapper.emitted('close')).toHaveLength(1);

    wrapper.unmount();
  });
});

describe('EditFloatingToolbar.vue formatting, table picker, and collapse behavior', () => {
  it('emits format commands, table grid/custom inserts, code chips, and collapses cleanly', async () => {
    const wrapper = mount(EditFloatingToolbar, {
      props: {
        mode: 'source',
        open: true,
      },
    });

    // Source-only align-table & find-replace buttons exist in source mode
    expect(wrapper.find('button[aria-label="对齐当前表格"]').exists()).toBe(true);
    expect(wrapper.find('button[aria-label="查找与替换"]').exists()).toBe(true);

    // Click Bold format button
    await wrapper.find('button[aria-label="加粗 (Ctrl+B)"]').trigger('click');
    expect(wrapper.emitted('format')?.[0]).toEqual(['bold']);

    // Open heading dropdown and select H2
    await wrapper.find('button[aria-label="标题层级"]').trigger('click');
    await nextTick();
    const h2Btn = wrapper.findAll('button[role="menuitem"]').find((b) => b.text().includes('二级标题'));
    expect(h2Btn).toBeDefined();
    await h2Btn!.trigger('click');
    expect(wrapper.emitted('format')?.[1]).toEqual(['heading-2']);

    // Open insert popover, pick 2x4 table cell from grid
    await wrapper.find('button[aria-label="插入模板"]').trigger('click');
    await nextTick();
    await wrapper.find('button[aria-label="插入 2 行 4 列表格"]').trigger('click');
    expect(wrapper.emitted('insert-template')?.[0]).toEqual([
      { id: 'table', options: { rows: 2, cols: 4 } },
    ]);

    // Open insert popover again, submit custom 5x6 table
    await wrapper.find('button[aria-label="插入模板"]').trigger('click');
    await nextTick();
    await wrapper.find('#vellum-tbl-rows').setValue(5);
    await wrapper.find('#vellum-tbl-cols').setValue(6);
    await wrapper.find('form').trigger('submit');
    expect(wrapper.emitted('insert-template')?.[1]).toEqual([
      { id: 'table', options: { rows: 5, cols: 6 } },
    ]);

    // Open insert popover, click Rust code block chip
    await wrapper.find('button[aria-label="插入模板"]').trigger('click');
    await nextTick();
    const rustChip = wrapper.findAll('.tb-lang-chip').find((b) => b.text() === 'Rust');
    expect(rustChip).toBeDefined();
    await rustChip!.trigger('click');
    expect(wrapper.emitted('insert-template')?.[2]).toEqual([
      { id: 'code-block', options: { language: 'rust' } },
    ]);

    // Source-only actions
    await wrapper.find('button[aria-label="对齐当前表格"]').trigger('click');
    expect(wrapper.emitted('align-table')).toHaveLength(1);
    await wrapper.find('button[aria-label="查找与替换"]').trigger('click');
    expect(wrapper.emitted('open-find')?.[0]).toEqual([true]);

    // Collapse toolbar
    await wrapper.find('button[aria-label="收起编辑工具栏"]').trigger('click');
    expect(wrapper.emitted('update:open')?.[0]).toEqual([false]);

    // In rich mode + collapsed state, hides source-only buttons and shows expand pill
    await wrapper.setProps({ mode: 'rich', open: false });
    await nextTick();
    expect(wrapper.find('button[aria-label="展开编辑工具栏"]').exists()).toBe(true);
    await wrapper.find('button[aria-label="展开编辑工具栏"]').trigger('click');
    expect(wrapper.emitted('update:open')?.[1]).toEqual([true]);

    await wrapper.setProps({ open: true });
    await nextTick();
    expect(wrapper.find('button[aria-label="对齐当前表格"]').exists()).toBe(false);
    expect(wrapper.find('button[aria-label="查找与替换"]').exists()).toBe(false);

    wrapper.unmount();
  });
});
