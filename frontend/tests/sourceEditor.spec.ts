// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { EditorSelection } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import MarkdownSourceEditor, {
  findLinkAtOffset,
  findLinksInLine,
} from '@/components/MarkdownSourceEditor.vue';
import type { ContextMenuTarget, ReaderSettings, TocHeading } from '@/types/vellum';

// jsdom does not implement ResizeObserver, Canvas 2D context, or Range.getClientRects completely
if (typeof HTMLCanvasElement !== 'undefined') {
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

if (typeof Range !== 'undefined' && !Range.prototype.getClientRects) {
  Range.prototype.getClientRects = () => ({
    length: 0,
    item: () => null,
    [Symbol.iterator]: function* () {},
  }) as unknown as DOMRectList;
}

if (typeof Range !== 'undefined' && !Range.prototype.getBoundingClientRect) {
  Range.prototype.getBoundingClientRect = () =>
    ({
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      width: 0,
      height: 0,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
}

describe('findLinksInLine & findLinkAtOffset', () => {
  it('detects relative Markdown links, line/section hashes, titles, and angle brackets', () => {
    const line =
      '参见 [指南](./doc.md)、[章节](../guide.md#sec)、[源码](README.md#L12)、[带标题](./intro.md "说明") 和 [空格](<./my docs/a.md> "t")';
    const links = findLinksInLine(line);
    expect(links.map((l) => l.target)).toEqual([
      './doc.md',
      '../guide.md#sec',
      'README.md#L12',
      './intro.md',
      './my docs/a.md',
    ]);
    expect(links.every((l) => l.kind === 'markdown' && !l.isExternal)).toBe(true);
  });

  it('detects Wiki-links and strips display aliases', () => {
    const line = '查看 [[doc.md]] 与 [[docs/guide|使用手册]] 以及 [[arch#overview]]';
    const links = findLinksInLine(line);
    expect(links.map((l) => ({ target: l.target, kind: l.kind }))).toEqual([
      { target: 'doc.md', kind: 'wiki' },
      { target: 'docs/guide', kind: 'wiki' },
      { target: 'arch#overview', kind: 'wiki' },
    ]);
  });

  it('detects external Markdown links and bare URLs while ignoring images', () => {
    const line =
      '![logo](./logo.png) ![[embed.png]] [Wiki](https://en.wikipedia.org/wiki/Foo_(bar)) 访问 https://vellum.app/docs. 或 file:///C:/docs/a.md';
    const links = findLinksInLine(line);
    expect(links.map((l) => ({ target: l.target, kind: l.kind, isExternal: l.isExternal }))).toEqual([
      { target: 'https://en.wikipedia.org/wiki/Foo_(bar)', kind: 'markdown', isExternal: true },
      { target: 'https://vellum.app/docs', kind: 'url', isExternal: true },
      { target: 'file:///C:/docs/a.md', kind: 'url', isExternal: false },
    ]);
  });

  it('resolves the link at a specific column offset', () => {
    const line = '打开 [文档](./guide.md) 继续';
    const hit = findLinkAtOffset(line, 6);
    expect(hit?.target).toBe('./guide.md');
    expect(findLinkAtOffset(line, 0)).toBeNull();
  });
});

describe('MarkdownSourceEditor.vue', () => {
  const wrappers: Array<ReturnType<typeof mount>> = [];

  function mountEditor(propsOverrides: Record<string, unknown> = {}) {
    const wrapper = mount(MarkdownSourceEditor, {
      props: {
        modelValue: '# 标题一\n\n正文内容\n\n## 标题二\n\n更多内容',
        resolvedTheme: 'dark' as const,
        filePath: 'D:\\docs\\readme.md',
        lineNumbers: false,
        wordWrap: true,
        centered: false,
        minimap: true,
        toolbarOpen: true,
        ...propsOverrides,
      },
      attachTo: document.body,
    });
    wrappers.push(wrapper);
    return wrapper;
  }

  afterEach(() => {
    while (wrappers.length > 0) {
      wrappers.pop()?.unmount();
    }
    vi.restoreAllMocks();
  });

  it('mounts CodeMirror 6, emits initial toc-change, and syncs external v-model changes', async () => {
    const wrapper = mountEditor();
    await nextTick();

    expect(wrapper.find('.cm-editor').exists()).toBe(true);
    expect(wrapper.find('.vellum-source-statusbar').exists()).toBe(true);

    const tocEvents = wrapper.emitted('toc-change');
    expect(tocEvents).toBeTruthy();
    const initialToc = tocEvents![0][0] as TocHeading[];
    expect(initialToc).toHaveLength(2);
    expect(initialToc[0]).toMatchObject({ text: '标题一', level: 1, line: 1 });
    expect(initialToc[1]).toMatchObject({ text: '标题二', level: 2, line: 5 });

    await wrapper.setProps({ modelValue: '# 新标题\n\n新正文' });
    await nextTick();

    const updatedToc = wrapper.emitted('toc-change')!.at(-1)![0] as TocHeading[];
    expect(updatedToc).toHaveLength(1);
    expect(updatedToc[0]).toMatchObject({ text: '新标题', level: 1, line: 1 });
  });

  it('inserts Markdown templates via insertTemplate and updates v-model', async () => {
    const wrapper = mountEditor({ modelValue: '' });
    await nextTick();

    const vm = wrapper.vm as unknown as {
      insertTemplate: (id: string, opts?: Record<string, unknown>) => void;
    };

    vm.insertTemplate('table', { rows: 2, cols: 2 });
    await nextTick();

    const updates = wrapper.emitted('update:modelValue');
    expect(updates).toBeTruthy();
    const latest = updates!.at(-1)![0] as string;
    expect(latest).toContain('|');
    expect(latest).toContain('---');

    vm.insertTemplate('code-block', { language: 'ts' });
    await nextTick();
    const afterCode = wrapper.emitted('update:modelValue')!.at(-1)![0] as string;
    expect(afterCode).toContain('```ts');
  });

  it('applies inline and block formatting via applyFormat', async () => {
    const wrapper = mountEditor({ modelValue: 'hello' });
    await nextTick();

    const vm = wrapper.vm as unknown as {
      applyFormat: (cmd: string) => void;
    };

    vm.applyFormat('heading-2');
    await nextTick();
    expect(wrapper.emitted('update:modelValue')!.at(-1)![0]).toBe('## hello');

    // Toggling heading-2 again removes the prefix
    vm.applyFormat('heading-2');
    await nextTick();
    expect(wrapper.emitted('update:modelValue')!.at(-1)![0]).toBe('hello');

    // Empty cursor bold inserts markers `****`
    vm.applyFormat('bold');
    await nextTick();
    expect(wrapper.emitted('update:modelValue')!.at(-1)![0]).toBe('****hello');
  });

  it('aligns a Markdown table under cursor with alignTable() and returns false outside tables', async () => {
    const rawTable = '| 名称 | 值 |\n| --- | ---: |\n| Vellum | 100 |\n\n普通段落';
    const wrapper = mountEditor({ modelValue: rawTable });
    await nextTick();

    const vm = wrapper.vm as unknown as {
      alignTable: () => boolean;
      scrollToLine: (line: number) => void;
    };

    // Cursor starts at line 1 (inside table)
    expect(vm.alignTable()).toBe(true);
    await nextTick();
    const aligned = wrapper.emitted('update:modelValue')!.at(-1)![0] as string;
    expect(aligned).toContain('| 名称   |  值 |');

    // Move cursor to line 5 (plain paragraph)
    vm.scrollToLine(5);
    await nextTick();
    expect(vm.alignTable()).toBe(false);
  });

  it('opens Find & Replace bar, counts matches, and supports Replace All', async () => {
    const wrapper = mountEditor({ modelValue: 'alpha beta alpha gamma alpha' });
    await nextTick();

    const vm = wrapper.vm as unknown as {
      openFind: (withReplace?: boolean, initialQuery?: string) => void;
    };

    vm.openFind(true, 'alpha');
    await nextTick();

    const findBar = wrapper.find('.vellum-source-findbar');
    expect(findBar.exists()).toBe(true);
    expect(findBar.text()).toContain('1 / 3');

    const replaceInput = findBar.find('input[placeholder="替换为..."]');
    expect(replaceInput.exists()).toBe(true);
    await replaceInput.setValue('omega');
    await nextTick();

    const replaceAllBtn = findBar.findAll('button').find((b) => b.text().includes('全部'));
    expect(replaceAllBtn).toBeTruthy();
    await replaceAllBtn!.trigger('click');
    await nextTick();

    const updated = wrapper.emitted('update:modelValue')!.at(-1)![0] as string;
    expect(updated).toBe('omega beta omega gamma omega');
  });

  it('emits contextmenu payload and status bar settings updates', async () => {
    const wrapper = mountEditor({ modelValue: '测试正文' });
    await nextTick();

    await wrapper.find('.vellum-cm-host').trigger('contextmenu');
    const ctxEvents = wrapper.emitted('contextmenu');
    expect(ctxEvents).toBeTruthy();
    const payload = ctxEvents![0][0] as { event: MouseEvent; target: ContextMenuTarget };
    expect(payload.target).toMatchObject({
      kind: 'document',
      filePath: 'D:\\docs\\readme.md',
      mode: 'source',
    });

    const lineNumBtn = wrapper
      .find('.vellum-source-statusbar')
      .findAll('button')
      .find((b) => b.text().includes('行号'));
    expect(lineNumBtn).toBeTruthy();
    await lineNumBtn!.trigger('click');

    const settingsEvents = wrapper.emitted('update:settings');
    expect(settingsEvents).toBeTruthy();
    expect(settingsEvents![0][0] as Partial<ReaderSettings>).toEqual({
      sourceLineNumbers: true,
    });
  });

  it('emits open-link when Ctrl+Clicking or clicking hover tooltip on a link', async () => {
    const wrapper = mountEditor({ modelValue: '请参考 [架构文档](./arch.md#design) 与 [[guide|指南]]' });
    await nextTick();

    const cmEditor = wrapper.find('.cm-editor').element as HTMLElement;
    const cmContent = wrapper.find('.cm-content').element as HTMLElement;
    const view = EditorView.findFromDOM(cmEditor);
    expect(view).toBeTruthy();

    // 1. Ctrl+Click on Markdown link `[架构文档](./arch.md#design)`
    vi.spyOn(view!, 'posAtCoords').mockReturnValue(8);
    cmContent.dispatchEvent(
      new MouseEvent('mousedown', {
        bubbles: true,
        cancelable: true,
        button: 0,
        ctrlKey: true,
        clientX: 40,
        clientY: 20,
      }),
    );
    await nextTick();
    expect(wrapper.emitted('open-link')?.[0]).toEqual(['./arch.md#design']);

    // 2. Hover tooltip pill + clicking "打开文档 ↗" on Wiki-link `[[guide|指南]]`
    vi.spyOn(view!, 'posAtCoords').mockReturnValue(36);
    vi.spyOn(view!, 'coordsAtPos').mockReturnValue({
      left: 120,
      right: 180,
      top: 100,
      bottom: 120,
    });
    cmContent.dispatchEvent(
      new MouseEvent('mousemove', {
        bubbles: true,
        clientX: 120,
        clientY: 110,
      }),
    );
    await nextTick();

    const tooltip = wrapper.find('.vellum-link-tooltip');
    expect(tooltip.exists()).toBe(true);
    expect(tooltip.text()).toContain('guide');
    const openBtn = tooltip.find('button');
    expect(openBtn.text()).toContain('打开文档');
    await openBtn.trigger('click');
    await nextTick();

    expect(wrapper.emitted('open-link')?.[1]).toEqual(['guide']);
  });

  it('supports smart paste (URL onto selected text) and slash command menu', async () => {
    const wrapper = mountEditor({ modelValue: 'Vellum' });
    await nextTick();

    const cmEditor = wrapper.find('.cm-editor').element as HTMLElement;
    const cmContent = wrapper.find('.cm-content').element as HTMLElement;
    const view = EditorView.findFromDOM(cmEditor)!;

    // Select "Vellum" and paste an https URL
    view.dispatch({ selection: EditorSelection.range(0, 6) });
    const pasteEvent = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: { getData: (type: string) => (type === 'text/plain' ? 'https://vellum.app' : '') },
    });
    cmContent.dispatchEvent(pasteEvent);
    await nextTick();

    expect(wrapper.emitted('update:modelValue')!.at(-1)![0]).toBe('[Vellum](https://vellum.app)');

    // Type `/code` on a fresh line to trigger slash command menu
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: '/code' },
      selection: EditorSelection.cursor(5),
    });
    await nextTick();

    const slashMenu = wrapper.find('.vellum-slash-menu');
    expect(slashMenu.exists()).toBe(true);
    const firstOption = slashMenu.find('button[role="option"]');
    expect(firstOption.exists()).toBe(true);
    await firstOption.trigger('click');
    await nextTick();

    expect(wrapper.emitted('update:modelValue')!.at(-1)![0]).toContain('```');
  });

  it('scrollToHeading matches exact slug, normalized slug (mixed-case/spaces/percent-encoded), and heading text', async () => {
    const doc = [
      '# Intro',
      '',
      'Line 3',
      '',
      '## My Heading',
      '',
      'Line 7',
      '',
      '### 架构 设计',
    ].join('\n');
    const wrapper = mountEditor({ modelValue: doc });
    await nextTick();

    const cmEditor = wrapper.find('.cm-editor').element as HTMLElement;
    const view = EditorView.findFromDOM(cmEditor)!;
    const vm = wrapper.vm as unknown as {
      scrollToHeading: (id: string) => void;
    };

    // Mixed-case with space (e.g. from [[doc#My Heading]])
    vm.scrollToHeading('My Heading');
    await nextTick();
    expect(view.state.doc.lineAt(view.state.selection.main.head).number).toBe(5);

    // Percent-encoded mixed-case (e.g. from [a](./doc.md#My%20Heading))
    vm.scrollToHeading('Intro');
    await nextTick();
    expect(view.state.doc.lineAt(view.state.selection.main.head).number).toBe(1);

    vm.scrollToHeading('My%20Heading');
    await nextTick();
    expect(view.state.doc.lineAt(view.state.selection.main.head).number).toBe(5);

    // CJK heading with space
    vm.scrollToHeading('架构 设计');
    await nextTick();
    expect(view.state.doc.lineAt(view.state.selection.main.head).number).toBe(9);
  });
});
