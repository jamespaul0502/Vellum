import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { describe, expect, it } from 'vitest';
import MarkdownEditor from '@/components/MarkdownEditor.vue';
import {
  extractFrontmatterInner,
  joinFrontmatter,
  parseFrontmatterEntries,
  replaceFrontmatterInner,
  splitFrontmatter,
} from '@/utils/frontmatter';

describe('frontmatter utilities', () => {
  it('performs lossless splitFrontmatter + joinFrontmatter roundtrip for LF', () => {
    const original = [
      '---',
      'title: Vellum Guide',
      'date: 2026-12-26',
      'tags: [vue, tauri, "markdown"]',
      '---',
      '',
      '# Heading 1',
      '',
      'Body content.',
    ].join('\n');

    const split = splitFrontmatter(original);
    expect(split.rawBlock).toBe(
      ['---', 'title: Vellum Guide', 'date: 2026-12-26', 'tags: [vue, tauri, "markdown"]', '---', '', ''].join(
        '\n',
      ),
    );
    expect(split.entries).toEqual([
      { key: 'title', value: 'Vellum Guide' },
      { key: 'date', value: '2026-12-26' },
      { key: 'tags', value: 'vue, tauri, markdown' },
    ]);
    expect(split.body).toBe('# Heading 1\n\nBody content.');
    expect(joinFrontmatter(split.rawBlock, split.body)).toBe(original);
  });

  it('performs lossless splitFrontmatter + joinFrontmatter roundtrip for CRLF', () => {
    const original = [
      '---',
      'title: Windows CRLF Doc',
      'author: James',
      '---',
      '',
      '# 标题',
      '内容段落',
    ].join('\r\n');

    const split = splitFrontmatter(original);
    expect(split.rawBlock).not.toBeNull();
    expect(split.rawBlock?.includes('\r\n')).toBe(true);
    expect(joinFrontmatter(split.rawBlock, split.body)).toBe(original);
  });

  it('replaces inner YAML while preserving CRLF line endings and trailing separator', () => {
    const rawBlock = '---\r\ntitle: Old\r\n---\r\n\r\n';
    expect(extractFrontmatterInner(rawBlock)).toBe('title: Old');

    const replaced = replaceFrontmatterInner(rawBlock, 'title: New\ndraft: false');
    expect(replaced).toBe('---\r\ntitle: New\r\ndraft: false\r\n---\r\n\r\n');
    expect(parseFrontmatterEntries(extractFrontmatterInner(replaced))).toEqual([
      { key: 'title', value: 'New' },
      { key: 'draft', value: 'false' },
    ]);
  });

  it('returns original markdown when no frontmatter is present', () => {
    const md = '# No Frontmatter\n\nParagraph.';
    const split = splitFrontmatter(md);
    expect(split.rawBlock).toBeNull();
    expect(split.entries).toEqual([]);
    expect(joinFrontmatter(split.rawBlock, split.body)).toBe(md);
  });
});

describe('MarkdownEditor WYSIWYG roundtrip serialization', () => {
  it('roundtrips headings, inline formatting, lists, task lists, code blocks, tables, and frontmatter', async () => {
    const source = [
      '---',
      'title: Roundtrip Spec',
      'version: 1',
      '---',
      '',
      '# Main Heading',
      '',
      '## Sub Heading',
      '',
      'This has **bold**, *italic*, ~~strike~~, and `inlineCode`.',
      '',
      '- Bullet one',
      '- Bullet two',
      '',
      '1. First step',
      '2. Second step',
      '',
      '- [x] Completed task',
      '- [ ] Pending task',
      '',
      '```ts',
      'export const sum = (a: number, b: number) => a + b;',
      '```',
      '',
      '| Name | Role |',
      '| --- | --- |',
      '| Vellum | Reader |',
      '| Tiptap | Editor |',
    ].join('\n');

    const wrapper = mount(MarkdownEditor, {
      props: {
        modelValue: source,
        baseDir: 'D:\\Project\\vellum\\docs',
        filePath: 'D:\\Project\\vellum\\docs\\spec.md',
      },
    });

    await nextTick();
    await nextTick();

    const vm = wrapper.vm as unknown as { getMarkdown: () => string; focus: () => void };
    const serialized = vm.getMarkdown();

    // Frontmatter preserved verbatim at document head
    expect(serialized.startsWith('---\ntitle: Roundtrip Spec\nversion: 1\n---\n\n')).toBe(true);

    // Headings
    expect(serialized).toContain('# Main Heading');
    expect(serialized).toContain('## Sub Heading');

    // Inline styles
    expect(serialized).toContain('**bold**');
    expect(serialized).toMatch(/(\*italic\*|_italic_)/);
    expect(serialized).toContain('~~strike~~');
    expect(serialized).toContain('`inlineCode`');

    // Bullet & ordered lists
    expect(serialized).toContain('- Bullet one');
    expect(serialized).toContain('- Bullet two');
    expect(serialized).toContain('1. First step');
    expect(serialized).toContain('2. Second step');

    // Task lists
    expect(serialized).toContain('- [x] Completed task');
    expect(serialized).toContain('- [ ] Pending task');

    // Fenced code block
    expect(serialized).toContain('```ts');
    expect(serialized).toContain('export const sum = (a: number, b: number) => a + b;');

    // GFM table
    expect(serialized).toContain('| Name | Role |');
    expect(serialized).toContain('| Vellum | Reader |');
    expect(serialized).toContain('| Tiptap | Editor |');

    wrapper.unmount();
  });

  it('preserves relative image src in serialized Markdown while resolving abs path in DOM', async () => {
    const source = '![Architecture](./images/arch.png)';

    const wrapper = mount(MarkdownEditor, {
      props: {
        modelValue: source,
        baseDir: 'D:\\Docs\\guide',
        filePath: 'D:\\Docs\\guide\\index.md',
      },
    });

    await nextTick();
    await nextTick();

    const img = wrapper.find('img');
    expect(img.exists()).toBe(true);
    expect(img.attributes('data-raw-src')).toBe('./images/arch.png');
    expect(img.attributes('data-abs-path')).toBe('D:\\Docs\\guide\\images\\arch.png');

    const vm = wrapper.vm as unknown as { getMarkdown: () => string };
    expect(vm.getMarkdown()).toContain('![Architecture](./images/arch.png)');

    wrapper.unmount();
  });

  it('emits updated full Markdown when editing the YAML frontmatter drawer', async () => {
    const source = '---\r\ntitle: Original\r\n---\r\n\r\nHello body';

    const wrapper = mount(MarkdownEditor, {
      props: {
        modelValue: source,
        baseDir: 'D:\\Docs',
        filePath: 'D:\\Docs\\note.md',
      },
    });

    await nextTick();

    // Expand frontmatter drawer
    await wrapper.find('.vellum-fm-header').trigger('click');
    const textarea = wrapper.find<HTMLTextAreaElement>('.vellum-fm-textarea');
    expect(textarea.exists()).toBe(true);

    await textarea.setValue('title: Updated');
    const emitted = wrapper.emitted('update:modelValue');
    expect(emitted).toBeTruthy();
    const latest = emitted?.[emitted.length - 1]?.[0] as string;
    expect(latest.startsWith('---\r\ntitle: Updated\r\n---\r\n\r\n')).toBe(true);
    expect(latest).toContain('Hello body');

    wrapper.unmount();
  });

  it('emits save event on Ctrl+S keydown', async () => {
    const wrapper = mount(MarkdownEditor, {
      props: {
        modelValue: '# Hello',
        baseDir: 'D:\\Docs',
        filePath: 'D:\\Docs\\hello.md',
      },
    });

    await nextTick();
    await wrapper.find('.vellum-editor-shell').trigger('keydown', { key: 's', ctrlKey: true });
    expect(wrapper.emitted('save')).toHaveLength(1);

    wrapper.unmount();
  });
});
