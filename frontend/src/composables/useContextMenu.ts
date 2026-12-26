import { ref, shallowRef } from 'vue';
import type {
  ContextMenuItem,
  ContextMenuTarget,
  EditViewMode,
  EditorFormatCommand,
  InsertTemplateOptions,
  MarkdownTemplateId,
} from '@/types/vellum';

export interface ContextMenuHandlers {
  // selection
  copyText?: (text: string) => void | Promise<void>;
  copyMarkdown?: (markdown: string) => void | Promise<void>;
  findInDocument?: (query: string) => void;
  // code
  copyCode?: (code: string) => void | Promise<void>;
  copyCodeAsMarkdown?: (code: string, language?: string) => void | Promise<void>;
  // image
  openLightbox?: (src: string, alt?: string) => void;
  copyImagePath?: (path: string) => void | Promise<void>;
  revealInExplorer?: (path: string) => void | Promise<void>;
  // document & editor
  toggleMode?: () => void;
  saveDocument?: () => void | Promise<void>;
  toggleSidebar?: () => void;
  toggleFocusMode?: () => void;
  reloadDocument?: () => void | Promise<void>;
  exportHtml?: () => void | Promise<void>;
  printPdf?: () => void;
  insertTemplate?: (id: MarkdownTemplateId, options?: InsertTemplateOptions) => void;
  applyFormat?: (cmd: EditorFormatCommand) => void;
  switchEditView?: (view: EditViewMode) => void;
  openFindReplace?: () => void;
  alignTable?: () => void;
  // tab
  closeTab?: (tabId: string) => void;
  closeOtherTabs?: (tabId: string) => void;
  closeTabsToRight?: (tabId: string) => void;
  copyFilePath?: (path: string) => void | Promise<void>;
  // fileTree
  openFile?: (path: string) => void | Promise<void>;
  openFileInNewTab?: (path: string) => void | Promise<void>;
  // optional UI state hints
  isDirty?: boolean;
  canCloseOthers?: boolean;
  canCloseRight?: boolean;
}

const VIEWPORT_MARGIN = 8;
const SUBMENU_GAP = 4;
const SUBMENU_TOP_OFFSET = 5;

async function writeClipboardFallback(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
  }
}

/**
 * Pure viewport clamping calculation so context menus never clip outside
 * any screen edge (enforces an 8px safety margin).
 */
export function computeMenuPosition(
  x: number,
  y: number,
  menuWidth: number,
  menuHeight: number,
  viewportWidth: number,
  viewportHeight: number,
): { x: number; y: number } {
  const maxX = Math.max(VIEWPORT_MARGIN, viewportWidth - menuWidth - VIEWPORT_MARGIN);
  const maxY = Math.max(VIEWPORT_MARGIN, viewportHeight - menuHeight - VIEWPORT_MARGIN);

  let nextX = x;
  if (nextX + menuWidth + VIEWPORT_MARGIN > viewportWidth) {
    nextX = x - menuWidth;
    if (nextX < VIEWPORT_MARGIN) {
      nextX = maxX;
    }
  }
  nextX = Math.min(Math.max(nextX, VIEWPORT_MARGIN), maxX);

  let nextY = y;
  if (nextY + menuHeight + VIEWPORT_MARGIN > viewportHeight) {
    nextY = y - menuHeight;
    if (nextY < VIEWPORT_MARGIN) {
      nextY = maxY;
    }
  }
  nextY = Math.min(Math.max(nextY, VIEWPORT_MARGIN), maxY);

  return {
    x: Math.round(nextX),
    y: Math.round(nextY),
  };
}

/**
 * Computes nested flyout submenu placement relative to its parent menu row.
 * Opens to the right by default, flips to the left if overflowing the viewport's
 * right edge, and clamps top/bottom within an 8px safety margin.
 */
export function computeSubmenuPosition(
  anchorRect: { left: number; right: number; top: number; bottom: number },
  submenuWidth: number,
  submenuHeight: number,
  viewportWidth: number,
  viewportHeight: number,
): { x: number; y: number; placement: 'right' | 'left' } {
  const maxX = Math.max(VIEWPORT_MARGIN, viewportWidth - submenuWidth - VIEWPORT_MARGIN);
  const maxY = Math.max(VIEWPORT_MARGIN, viewportHeight - submenuHeight - VIEWPORT_MARGIN);

  const rightCandidate = anchorRect.right + SUBMENU_GAP;
  const leftCandidate = anchorRect.left - submenuWidth - SUBMENU_GAP;

  let placement: 'right' | 'left' = 'right';
  let nextX = rightCandidate;

  if (rightCandidate + submenuWidth + VIEWPORT_MARGIN > viewportWidth) {
    placement = 'left';
    nextX = leftCandidate;
    if (nextX < VIEWPORT_MARGIN) {
      nextX = VIEWPORT_MARGIN;
    }
  }
  nextX = Math.min(Math.max(nextX, VIEWPORT_MARGIN), maxX);

  const rawY = anchorRect.top - SUBMENU_TOP_OFFSET;
  const nextY = Math.min(Math.max(rawY, VIEWPORT_MARGIN), maxY);

  return {
    x: Math.round(nextX),
    y: Math.round(nextY),
    placement,
  };
}

function buildEditTemplateSubmenu(handlers: ContextMenuHandlers): ContextMenuItem {
  return {
    type: 'submenu',
    id: 'edit-insert-template',
    label: '插入模板',
    icon: 'Sparkles',
    disabled: !handlers.insertTemplate,
    children: [
      {
        id: 'tpl-table',
        label: '表格 (3×3)',
        icon: 'Table',
        action: () => handlers.insertTemplate?.('table', { rows: 3, cols: 3 }),
      },
      {
        id: 'tpl-code-block',
        label: '代码块',
        icon: 'FileCode2',
        action: () => handlers.insertTemplate?.('code-block'),
      },
      {
        id: 'tpl-blockquote',
        label: '引用块',
        icon: 'Quote',
        action: () => handlers.insertTemplate?.('blockquote'),
      },
      {
        id: 'tpl-task-list',
        label: '任务清单',
        icon: 'CheckSquare',
        action: () => handlers.insertTemplate?.('task-list'),
      },
      {
        id: 'tpl-callout',
        label: '提示块 (Callout)',
        icon: 'Info',
        action: () => handlers.insertTemplate?.('callout-note'),
      },
      {
        id: 'tpl-mermaid',
        label: 'Mermaid 图表',
        icon: 'GitBranch',
        action: () => handlers.insertTemplate?.('mermaid'),
      },
      {
        id: 'tpl-math',
        label: '数学公式块',
        icon: 'Sigma',
        action: () => handlers.insertTemplate?.('math'),
      },
    ],
  };
}

function buildSelectionFormatSubmenu(
  selectedText: string,
  handlers: ContextMenuHandlers,
): ContextMenuItem {
  return {
    type: 'submenu',
    id: 'selection-format-wrap',
    label: '格式包裹',
    icon: 'Edit3',
    disabled: !selectedText,
    children: [
      {
        id: 'selection-fmt-bold',
        label: '加粗',
        shortcut: 'Ctrl+B',
        icon: 'Bold',
        action: () => handlers.applyFormat?.('bold'),
      },
      {
        id: 'selection-fmt-italic',
        label: '斜体',
        shortcut: 'Ctrl+I',
        icon: 'Italic',
        action: () => handlers.applyFormat?.('italic'),
      },
      {
        id: 'selection-fmt-strikethrough',
        label: '删除线',
        shortcut: 'Ctrl+Shift+X',
        icon: 'Strikethrough',
        action: () => handlers.applyFormat?.('strikethrough'),
      },
      {
        id: 'selection-fmt-inline-code',
        label: '行内代码',
        shortcut: 'Ctrl+`',
        icon: 'Code',
        action: () => handlers.applyFormat?.('inline-code'),
      },
      {
        id: 'selection-fmt-link',
        label: '插入链接',
        shortcut: 'Ctrl+K',
        icon: 'Link',
        action: () => handlers.applyFormat?.('link'),
      },
    ],
  };
}

/**
 * Dynamically builds the context menu items for all 6 Vellum right-click targets:
 * selection, code, image, document, tab, and fileTree.
 */
export function buildContextMenuItems(
  target: ContextMenuTarget,
  handlers: ContextMenuHandlers = {},
): ContextMenuItem[] {
  switch (target.kind) {
    case 'selection': {
      const selectedText = target.selectedText;
      const markdownText = target.markdownText ?? selectedText;
      const isEditSelection = target.mode === 'source' || target.mode === 'rich';

      const items: ContextMenuItem[] = [
        {
          id: 'selection-copy',
          label: '复制',
          shortcut: 'Ctrl+C',
          icon: 'Copy',
          disabled: !selectedText,
          action: () =>
            handlers.copyText
              ? handlers.copyText(selectedText)
              : writeClipboardFallback(selectedText),
        },
        {
          id: 'selection-copy-markdown',
          label: '复制为 Markdown',
          icon: 'FileCode2',
          disabled: !markdownText,
          action: () =>
            handlers.copyMarkdown
              ? handlers.copyMarkdown(markdownText)
              : writeClipboardFallback(markdownText),
        },
      ];

      if (isEditSelection && handlers.applyFormat) {
        items.push(buildSelectionFormatSubmenu(selectedText, handlers));
      }

      items.push(
        { type: 'separator', id: 'selection-sep-1' },
        {
          id: 'selection-find',
          label: '在文档中搜索',
          shortcut: 'Ctrl+F',
          icon: 'Search',
          disabled: !selectedText || !handlers.findInDocument,
          action: () => handlers.findInDocument?.(selectedText),
        },
      );

      return items;
    }

    case 'code': {
      const lang = target.language?.trim() ?? '';
      const fenced = `\`\`\`${lang}\n${target.code}\n\`\`\``;
      return [
        {
          id: 'code-copy',
          label: '复制代码',
          icon: 'Copy',
          action: () =>
            handlers.copyCode
              ? handlers.copyCode(target.code)
              : writeClipboardFallback(target.code),
        },
        {
          id: 'code-copy-markdown',
          label: '复制带语言标记的 Markdown',
          icon: 'Code2',
          action: () =>
            handlers.copyCodeAsMarkdown
              ? handlers.copyCodeAsMarkdown(target.code, lang || undefined)
              : writeClipboardFallback(fenced),
        },
      ];
    }

    case 'image': {
      const copyablePath = target.absPath || target.rawSrc || target.src;
      const revealPath = target.absPath;
      return [
        {
          id: 'image-lightbox',
          label: '灯箱查看大图',
          icon: 'ZoomIn',
          disabled: !target.src || !handlers.openLightbox,
          action: () => handlers.openLightbox?.(target.src, target.alt),
        },
        {
          id: 'image-copy-path',
          label: '复制图片路径',
          icon: 'Copy',
          disabled: !copyablePath,
          action: () =>
            handlers.copyImagePath
              ? handlers.copyImagePath(copyablePath)
              : writeClipboardFallback(copyablePath),
        },
        { type: 'separator', id: 'image-sep-1' },
        {
          id: 'image-reveal',
          label: '在资源管理器中显示图片',
          icon: 'FolderOpen',
          disabled: !revealPath || !handlers.revealInExplorer,
          action: () => {
            if (revealPath) {
              return handlers.revealInExplorer?.(revealPath);
            }
          },
        },
      ];
    }

    case 'document': {
      const isSourceMode = target.mode === 'source';
      const isRichMode = target.mode === 'rich';
      const isEditMode = isSourceMode || isRichMode;
      const hasFilePath = Boolean(target.filePath);
      const items: ContextMenuItem[] = [];

      if (isEditMode) {
        items.push(buildEditTemplateSubmenu(handlers));

        if (isSourceMode) {
          items.push(
            {
              id: 'edit-align-table',
              label: '对齐当前表格',
              icon: 'AlignJustify',
              disabled: !handlers.alignTable,
              action: () => handlers.alignTable?.(),
            },
            {
              id: 'edit-find-replace',
              label: '查找与替换',
              shortcut: 'Ctrl+H',
              icon: 'Search',
              disabled: !handlers.openFindReplace,
              action: () => handlers.openFindReplace?.(),
            },
          );
        }

        items.push(
          { type: 'separator', id: 'doc-sep-edit' },
          {
            id: 'doc-switch-edit-view',
            label: isSourceMode ? '切换到富文本视图' : '切换到源码视图',
            shortcut: 'Ctrl+Shift+E',
            icon: isSourceMode ? 'FileEdit' : 'Code2',
            disabled: !handlers.switchEditView,
            action: () => handlers.switchEditView?.(isSourceMode ? 'rich' : 'source'),
          },
          {
            id: 'doc-toggle-mode',
            label: '切换到阅读模式',
            shortcut: 'Ctrl+E',
            icon: 'BookOpen',
            disabled: !handlers.toggleMode,
            action: () => handlers.toggleMode?.(),
          },
          {
            id: 'doc-save',
            label: '保存文档',
            shortcut: 'Ctrl+S',
            icon: 'Save',
            disabled: !handlers.saveDocument,
            action: () => handlers.saveDocument?.(),
          },
        );
      } else {
        items.push({
          id: 'doc-toggle-mode',
          label: '切换编辑/阅读',
          shortcut: 'Ctrl+E',
          icon: 'Edit3',
          disabled: !handlers.toggleMode,
          action: () => handlers.toggleMode?.(),
        });
      }

      items.push(
        { type: 'separator', id: 'doc-sep-1' },
        {
          id: 'doc-toggle-sidebar',
          label: '切换目录大纲',
          shortcut: 'Ctrl+\\',
          icon: 'PanelLeft',
          disabled: !handlers.toggleSidebar,
          action: () => handlers.toggleSidebar?.(),
        },
        {
          id: 'doc-focus-mode',
          label: '专注阅读模式',
          shortcut: 'F11',
          icon: 'Maximize2',
          disabled: !handlers.toggleFocusMode,
          action: () => handlers.toggleFocusMode?.(),
        },
        {
          id: 'doc-reload',
          label: '重新加载',
          shortcut: 'Ctrl+R',
          icon: 'RefreshCw',
          disabled: !hasFilePath || !handlers.reloadDocument,
          action: () => handlers.reloadDocument?.(),
        },
        { type: 'separator', id: 'doc-sep-2' },
        {
          id: 'doc-export-html',
          label: '导出独立 HTML',
          icon: 'FileDown',
          disabled: !handlers.exportHtml,
          action: () => handlers.exportHtml?.(),
        },
        {
          id: 'doc-print-pdf',
          label: '打印 / 导出 PDF',
          shortcut: 'Ctrl+P',
          icon: 'Printer',
          disabled: !handlers.printPdf,
          action: () => handlers.printPdf?.(),
        },
        { type: 'separator', id: 'doc-sep-3' },
        {
          id: 'doc-reveal',
          label: '在资源管理器中显示',
          icon: 'FolderOpen',
          disabled: !hasFilePath || !handlers.revealInExplorer,
          action: () => {
            if (target.filePath) {
              return handlers.revealInExplorer?.(target.filePath);
            }
          },
        },
      );

      return items;
    }

    case 'tab': {
      return [
        {
          id: 'tab-close',
          label: '关闭当前标签',
          shortcut: 'Ctrl+W',
          icon: 'X',
          disabled: !handlers.closeTab,
          action: () => handlers.closeTab?.(target.tabId),
        },
        {
          id: 'tab-close-others',
          label: '关闭其他标签',
          disabled: handlers.canCloseOthers === false || !handlers.closeOtherTabs,
          action: () => handlers.closeOtherTabs?.(target.tabId),
        },
        {
          id: 'tab-close-right',
          label: '关闭右侧标签',
          disabled: handlers.canCloseRight === false || !handlers.closeTabsToRight,
          action: () => handlers.closeTabsToRight?.(target.tabId),
        },
        { type: 'separator', id: 'tab-sep-1' },
        {
          id: 'tab-copy-path',
          label: '复制文件路径',
          icon: 'Copy',
          disabled: !target.filePath,
          action: () =>
            handlers.copyFilePath
              ? handlers.copyFilePath(target.filePath)
              : writeClipboardFallback(target.filePath),
        },
        {
          id: 'tab-reveal',
          label: '在资源管理器中显示',
          icon: 'FolderOpen',
          disabled: !target.filePath || !handlers.revealInExplorer,
          action: () => handlers.revealInExplorer?.(target.filePath),
        },
      ];
    }

    case 'fileTree': {
      const nodePath = target.node.path;
      const isDir = target.node.isDir;
      const items: ContextMenuItem[] = [];

      if (!isDir) {
        items.push(
          {
            id: 'tree-open',
            label: '打开文档',
            icon: 'FileText',
            disabled: !handlers.openFile,
            action: () => handlers.openFile?.(nodePath),
          },
          {
            id: 'tree-open-new-tab',
            label: '在新标签页打开',
            icon: 'ExternalLink',
            disabled: !handlers.openFileInNewTab && !handlers.openFile,
            action: () =>
              handlers.openFileInNewTab
                ? handlers.openFileInNewTab(nodePath)
                : handlers.openFile?.(nodePath),
          },
          { type: 'separator', id: 'tree-sep-1' },
        );
      }

      items.push(
        {
          id: 'tree-copy-path',
          label: '复制路径',
          icon: 'Copy',
          disabled: !nodePath,
          action: () =>
            handlers.copyFilePath
              ? handlers.copyFilePath(nodePath)
              : writeClipboardFallback(nodePath),
        },
        {
          id: 'tree-reveal',
          label: '在资源管理器中显示',
          icon: 'FolderOpen',
          disabled: !nodePath || !handlers.revealInExplorer,
          action: () => handlers.revealInExplorer?.(nodePath),
        },
      );

      return items;
    }
  }
}

export function useContextMenu() {
  const visible = ref(false);
  const x = ref(0);
  const y = ref(0);
  const items = shallowRef<ContextMenuItem[]>([]);

  function openMenu(
    event: MouseEvent | { clientX: number; clientY: number; preventDefault?: () => void },
    menuItems: ContextMenuItem[],
  ) {
    event.preventDefault?.();
    if (menuItems.length === 0) {
      visible.value = false;
      return;
    }

    items.value = menuItems;
    x.value = event.clientX;
    y.value = event.clientY;
    visible.value = true;
  }

  function closeMenu() {
    visible.value = false;
  }

  return {
    visible,
    x,
    y,
    items,
    openMenu,
    closeMenu,
  };
}
