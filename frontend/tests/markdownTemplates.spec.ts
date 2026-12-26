import { describe, expect, it } from 'vitest';
import type { MarkdownTemplateId } from '@/types/vellum';
import {
  ALL_TEMPLATE_DESCRIPTORS,
  CODE_BLOCK_LANGUAGES,
  CONTEXT_MENU_TEMPLATE_IDS,
  alignMarkdownTable,
  buildMarkdownTable,
  buildMarkdownTemplate,
  computeDocumentStats,
  extractSourceToc,
  findMarkdownTableRange,
  isEditTabMode,
  isHttpUrl,
} from '@/utils/markdownTemplates';

const ALL_TEMPLATE_IDS: MarkdownTemplateId[] = [
  'table',
  'code-block',
  'blockquote',
  'task-list',
  'hr',
  'link',
  'image',
  'details',
  'mermaid',
  'math',
  'callout-note',
  'callout-tip',
  'callout-warning',
  'frontmatter',
  'footnote',
  'toc',
];

function displayWidthForTest(str: string): number {
  let width = 0;
  for (const ch of str) {
    const code = ch.codePointAt(0) ?? 0;
    width += code >= 0x2e80 && code <= 0xa4cf ? 2 : 1;
  }
  return width;
}

describe('isEditTabMode', () => {
  it('returns true for source and rich modes and false for read or undefined', () => {
    expect(isEditTabMode('source')).toBe(true);
    expect(isEditTabMode('rich')).toBe(true);
    expect(isEditTabMode('read')).toBe(false);
    expect(isEditTabMode(undefined)).toBe(false);
  });
});

describe('template metadata constants', () => {
  it('describes all 16 markdown templates with Chinese labels, descriptions, keywords, and icons', () => {
    expect(ALL_TEMPLATE_DESCRIPTORS).toHaveLength(ALL_TEMPLATE_IDS.length);
    const ids = ALL_TEMPLATE_DESCRIPTORS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ALL_TEMPLATE_IDS.length);
    for (const id of ALL_TEMPLATE_IDS) {
      expect(ids).toContain(id);
    }

    for (const desc of ALL_TEMPLATE_DESCRIPTORS) {
      expect(desc.label.trim().length).toBeGreaterThan(0);
      expect(desc.description.trim().length).toBeGreaterThan(0);
      expect(desc.icon.trim().length).toBeGreaterThan(0);
      expect(desc.keywords.length).toBeGreaterThanOrEqual(2);
      expect(['basic', 'media', 'advanced', 'meta']).toContain(desc.group);
    }
  });

  it('exposes expected context menu template ids and code block languages', () => {
    expect(CONTEXT_MENU_TEMPLATE_IDS).toEqual([
      'table',
      'code-block',
      'blockquote',
      'task-list',
      'callout-note',
      'mermaid',
      'math',
    ]);

    const langIds = CODE_BLOCK_LANGUAGES.map((l) => l.id);
    expect(langIds).toEqual([
      'ts',
      'js',
      'python',
      'rust',
      'bash',
      'json',
      'sql',
      'html',
      'css',
      '',
    ]);
  });
});

describe('buildMarkdownTable', () => {
  it('builds header, separator, and body rows and selects first header cell', () => {
    const res = buildMarkdownTable(2, 3);
    const lines = res.text.split('\n');
    expect(lines).toHaveLength(4); // 1 header + 1 separator + 2 body rows
    expect(lines[0]).toBe('| 列 1 | 列 2 | 列 3 |');
    expect(lines[1]).toBe('| --- | --- | --- |');
    expect(lines[2]).toBe('| 内容 | 内容 | 内容 |');
    expect(lines[3]).toBe('| 内容 | 内容 | 内容 |');
    expect(res.text.slice(res.selectFrom, res.selectTo)).toBe('列 1');
  });

  it('clamps rows to 1..20 and cols to 1..12', () => {
    const minTable = buildMarkdownTable(0, -5);
    const minLines = minTable.text.split('\n');
    expect(minLines).toHaveLength(3); // 1 header + 1 sep + 1 body
    expect(minLines[0]).toBe('| 列 1 |');

    const maxTable = buildMarkdownTable(99, 50);
    const maxLines = maxTable.text.split('\n');
    expect(maxLines).toHaveLength(22); // 1 header + 1 sep + 20 body
    expect(maxLines[0].split('|').filter((s) => s.trim().length > 0)).toHaveLength(12);
  });
});

describe('buildMarkdownTemplate', () => {
  it('generates valid markdown and bounded selection offsets for every template id', () => {
    for (const id of ALL_TEMPLATE_IDS) {
      const res = buildMarkdownTemplate(id);
      expect(res.text.length).toBeGreaterThan(0);
      expect(res.selectFrom).toBeGreaterThanOrEqual(0);
      expect(res.selectTo).toBeGreaterThanOrEqual(res.selectFrom);
      expect(res.selectTo).toBeLessThanOrEqual(res.text.length);
    }
  });

  it('supports table dimensions and code-block language options', () => {
    const table = buildMarkdownTemplate('table', { rows: 3, cols: 2 });
    expect(table.text.split('\n')).toHaveLength(5);

    const defaultCode = buildMarkdownTemplate('code-block');
    expect(defaultCode.text.startsWith('```ts\n')).toBe(true);
    expect(defaultCode.text.slice(defaultCode.selectFrom, defaultCode.selectTo)).toBe('ts');

    const pyCode = buildMarkdownTemplate('code-block', { language: 'python' });
    expect(pyCode.text.startsWith('```python\n')).toBe(true);
    expect(pyCode.text.slice(pyCode.selectFrom, pyCode.selectTo)).toBe('// 在此输入代码');

    const plainCode = buildMarkdownTemplate('code-block', { language: '' });
    expect(plainCode.text.startsWith('```\n')).toBe(true);
  });

  it('produces idiomatic callouts, mermaid, math, details, frontmatter, and footnote blocks', () => {
    expect(buildMarkdownTemplate('callout-note').text).toContain('[!NOTE]');
    expect(buildMarkdownTemplate('callout-tip').text).toContain('[!TIP]');
    expect(buildMarkdownTemplate('callout-warning').text).toContain('[!WARNING]');
    expect(buildMarkdownTemplate('mermaid').text).toContain('```mermaid');
    expect(buildMarkdownTemplate('math').text).toContain('$$');
    expect(buildMarkdownTemplate('details').text).toContain('<details>');
    expect(buildMarkdownTemplate('frontmatter').text).toMatch(/^---\ntitle: 文档标题\n/);
    expect(buildMarkdownTemplate('footnote').text).toContain('[^1]:');
    expect(buildMarkdownTemplate('toc').text).toContain('[TOC]');
  });
});

describe('alignMarkdownTable & findMarkdownTableRange', () => {
  it('aligns mixed CJK and ASCII columns accurately while preserving alignment colons', () => {
    const raw = [
      '| 名称 | Score | 备注 | Center |',
      '| :--- | ---: | --- | :---: |',
      '| Apple | 9 | 苹果 | ok |',
      '| 西瓜 | 100 | Sweet | 测试 |',
    ].join('\n');

    const aligned = alignMarkdownTable(raw);
    const lines = aligned.split('\n');
    expect(lines).toHaveLength(4);

    // Alignment markers preserved
    const sepCells = lines[1]
      .slice(1, -1)
      .split('|')
      .map((s) => s.trim());
    expect(sepCells[0].startsWith(':') && !sepCells[0].endsWith(':')).toBe(true);
    expect(!sepCells[1].startsWith(':') && sepCells[1].endsWith(':')).toBe(true);
    expect(!sepCells[2].startsWith(':') && !sepCells[2].endsWith(':')).toBe(true);
    expect(sepCells[3].startsWith(':') && sepCells[3].endsWith(':')).toBe(true);

    // Display widths of every row should match identically so pipes align vertically
    const widths = lines.map(displayWidthForTest);
    expect(new Set(widths).size).toBe(1);
  });

  it('handles escaped pipes and inline code pipes without breaking columns', () => {
    const raw = [
      '| Expr | Desc |',
      '| --- | --- |',
      '| `a | b` | bitwise \\| or |',
    ].join('\n');

    const aligned = alignMarkdownTable(raw);
    const lines = aligned.split('\n');
    expect(lines[2]).toContain('`a | b`');
    expect(lines[2]).toContain('bitwise \\| or');
    expect(lines.every((l) => l.startsWith('| ') && l.endsWith(' |'))).toBe(true);
  });

  it('returns non-table input unchanged', () => {
    const plain = 'Just a normal paragraph\nwith two lines.';
    expect(alignMarkdownTable(plain)).toBe(plain);
  });

  it('finds table range when cursor is anywhere inside a valid table and null otherwise', () => {
    const lines = [
      '# Heading',
      '',
      '| A | B |',
      '| --- | --- |',
      '| 1 | 2 |',
      '| 3 | 4 |',
      '',
      'Not | a | table',
      'because no separator row',
    ];

    expect(findMarkdownTableRange(lines, 0)).toBeNull();
    expect(findMarkdownTableRange(lines, 1)).toBeNull();
    expect(findMarkdownTableRange(lines, 2)).toEqual({ startLine: 2, endLine: 5 });
    expect(findMarkdownTableRange(lines, 3)).toEqual({ startLine: 2, endLine: 5 });
    expect(findMarkdownTableRange(lines, 5)).toEqual({ startLine: 2, endLine: 5 });
    expect(findMarkdownTableRange(lines, 7)).toBeNull();
    expect(findMarkdownTableRange(lines, -1)).toBeNull();
    expect(findMarkdownTableRange(lines, 100)).toBeNull();
  });
});

describe('extractSourceToc', () => {
  it('skips frontmatter and fenced code blocks and extracts 1-based line numbers with deduplicated slugs', () => {
    const md = [
      '---',
      'title: Demo',
      '# Ignored Frontmatter Heading',
      '---',
      '',
      '# 简介',
      'Some text #not-a-heading',
      '',
      '```ts',
      '# Ignored in backtick fence',
      '```',
      '',
      '~~~markdown',
      '## Ignored in tilde fence',
      '~~~',
      '',
      '## **核心** `API` 指南 ##',
      '### 简介',
      '#### 简介',
      '###### [链接标题](https://example.com)',
    ].join('\n');

    const toc = extractSourceToc(md);
    expect(toc).toEqual([
      { id: '简介', text: '简介', level: 1, line: 6 },
      { id: '核心-api-指南', text: '核心 API 指南', level: 2, line: 17 },
      { id: '简介-1', text: '简介', level: 3, line: 18 },
      { id: '简介-2', text: '简介', level: 4, line: 19 },
      { id: '链接标题', text: '链接标题', level: 6, line: 20 },
    ]);
  });

  it('does not treat unclosed leading --- as frontmatter', () => {
    const md = '---\n# Visible Heading';
    expect(extractSourceToc(md)).toEqual([
      { id: 'visible-heading', text: 'Visible Heading', level: 1, line: 2 },
    ]);
  });
});

describe('computeDocumentStats', () => {
  it('returns zeros for empty string', () => {
    expect(computeDocumentStats('')).toEqual({
      words: 0,
      chars: 0,
      lines: 0,
      readingMinutes: 0,
    });
  });

  it('counts CJK characters and Latin words accurately', () => {
    const text = '使用Vue3开发Markdown编辑器\nHello world 2026!';
    // CJK: 使 用 开 发 编 辑 器 (7)
    // Latin: Vue3, Markdown, Hello, world, 2026 (5)
    // Total words: 12
    const stats = computeDocumentStats(text);
    expect(stats.words).toBe(12);
    expect(stats.chars).toBe(text.length);
    expect(stats.lines).toBe(2);
    expect(stats.readingMinutes).toBe(1);
  });

  it('scales readingMinutes cleanly for longer documents', () => {
    const longText = Array.from({ length: 501 }, () => 'word').join(' ');
    const stats = computeDocumentStats(longText);
    expect(stats.words).toBe(501);
    expect(stats.readingMinutes).toBe(3);
  });
});

describe('isHttpUrl', () => {
  it('accepts valid http and https URLs and rejects other schemes or malformed strings', () => {
    expect(isHttpUrl('https://example.com')).toBe(true);
    expect(isHttpUrl('http://localhost:5173/docs?a=1#top')).toBe(true);
    expect(isHttpUrl('  https://github.com/org/repo  ')).toBe(true);

    expect(isHttpUrl('')).toBe(false);
    expect(isHttpUrl('ftp://example.com/file')).toBe(false);
    expect(isHttpUrl('file:///D:/docs/readme.md')).toBe(false);
    expect(isHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isHttpUrl('./relative/doc.md')).toBe(false);
    expect(isHttpUrl('https://example.com with spaces')).toBe(false);
  });
});
