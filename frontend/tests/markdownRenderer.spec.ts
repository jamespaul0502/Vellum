import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeReadingStats,
  extractFrontmatter,
  isRelativeMediaSrc,
  renderMarkdown,
  resolveLocalPath,
  sanitizeHtml,
} from '@/services/markdownRenderer';

describe('markdownRenderer', () => {
  describe('YAML frontmatter extraction', () => {
    it('extracts frontmatter entries and preserves exact raw block', () => {
      const md = [
        '---',
        'title: "Vellum 阅读器"',
        "author: 'James'",
        'tags:',
        '  - markdown',
        '  - tauri',
        '# comment ignored',
        '---',
        '',
        '# 正文标题',
      ].join('\n');

      const result = extractFrontmatter(md);
      expect(result.rawBlock).toBe(
        [
          '---',
          'title: "Vellum 阅读器"',
          "author: 'James'",
          'tags:',
          '  - markdown',
          '  - tauri',
          '# comment ignored',
          '---',
          '',
        ].join('\n'),
      );
      expect(result.entries).toEqual([
        { key: 'title', value: 'Vellum 阅读器' },
        { key: 'author', value: 'James' },
        { key: 'tags', value: 'markdown, tauri' },
      ]);
      expect(result.body.trim()).toBe('# 正文标题');
    });

    it('strips UTF-8 BOM before extracting frontmatter', () => {
      const md = '\uFEFF---\ntitle: BOM Test\n---\nHello';
      const result = extractFrontmatter(md);
      expect(result.entries).toEqual([{ key: 'title', value: 'BOM Test' }]);
      expect(result.body).toBe('Hello');
    });

    it('returns null rawBlock when no frontmatter exists', () => {
      const md = '# Plain Document\n\nParagraph text.';
      const result = extractFrontmatter(md);
      expect(result.rawBlock).toBeNull();
      expect(result.entries).toEqual([]);
      expect(result.body).toBe(md);
    });
  });

  describe('GFM tables, task lists, and footnotes', () => {
    it('renders GFM tables inside scrollable container', () => {
      const md = [
        '| Feature | Status |',
        '| --- | --- |',
        '| Tables | Ready |',
        '| Footnotes | Ready |',
      ].join('\n');

      const { html } = renderMarkdown(md);
      expect(html).toContain('class="vellum-table-wrap"');
      expect(html).toContain('<table>');
      expect(html).toContain('<th>Feature</th>');
      expect(html).toContain('<td>Ready</td>');
    });

    it('renders GFM task lists with checkboxes', () => {
      const md = ['- [x] 已完成任务', '- [ ] 待办任务'].join('\n');
      const { html } = renderMarkdown(md);
      expect(html).toContain('task-list-item');
      expect(html).toContain('type="checkbox"');
      expect(html).toContain('checked=""');
      expect(html).toContain('已完成任务');
      expect(html).toContain('待办任务');
    });

    it('renders footnotes and reference links', () => {
      const md = ['正文引用[^1]。', '', '[^1]: 这是脚注内容。'].join('\n');
      const { html } = renderMarkdown(md);
      expect(html).toContain('footnote-ref');
      expect(html).toContain('footnotes');
      expect(html).toContain('这是脚注内容。');
    });
  });

  describe('GitHub / Obsidian Callouts', () => {
    it('renders [!NOTE] and [!WARNING] callouts with icons and classes', () => {
      const md = [
        '> [!NOTE]',
        '> 这是一条提示信息。',
        '',
        '> [!WARNING] 自定义标题',
        '> 请注意备份文件。',
      ].join('\n');

      const { html } = renderMarkdown(md);
      expect(html).toContain('vellum-callout--note');
      expect(html).toContain('data-callout="note"');
      expect(html).toContain('<span>Note</span>');
      expect(html).toContain('这是一条提示信息。');

      expect(html).toContain('vellum-callout--warning');
      expect(html).toContain('data-callout="warning"');
      expect(html).toContain('<span>自定义标题</span>');
      expect(html).toContain('请注意备份文件。');
    });

    it('leaves regular blockquotes untouched', () => {
      const { html } = renderMarkdown('> Ordinary blockquote');
      expect(html).toContain('<blockquote>');
      expect(html).not.toContain('vellum-callout');
    });
  });

  describe('code highlighting and copy metadata', () => {
    it('highlights code blocks and attaches copy metadata + line numbers', () => {
      const md = ['```ts', 'const answer: number = 42;', 'console.log(answer);', '```'].join('\n');
      const { html, hasMermaid } = renderMarkdown(md);

      expect(hasMermaid).toBe(false);
      expect(html).toContain('vellum-code-block');
      expect(html).toContain('data-code-lang="ts"');
      expect(html).toContain('data-code-copy="true"');
      expect(html).toContain('data-raw-code="const answer: number = 42;\nconsole.log(answer);"');
      expect(html).toContain('class="hljs language-ts"');
      expect(html).toContain('vellum-code-gutter');
      expect(html).toContain('hljs-keyword');
    });

    it('emits mermaid placeholder and marks hasMermaid without executing mermaid', () => {
      const md = ['```mermaid', 'graph TD;', '  A-->B;', '```'].join('\n');
      const result = renderMarkdown(md);
      expect(result.hasMermaid).toBe(true);
      expect(result.html).toContain('vellum-mermaid-wrapper');
      expect(result.html).toContain('class="language-mermaid"');
    });

    it('emits math placeholders and marks hasMath without executing katex', () => {
      const md = 'Inline $E=mc^2$ and block:\n\n$$\n\\int_0^1 x^2 dx\n$$';
      const result = renderMarkdown(md);
      expect(result.hasMath).toBe(true);
      expect(result.html).toContain('vellum-math-inline');
      expect(result.html).toContain('vellum-math-block');
      expect(result.html).toContain('data-math-tex="E=mc^2"');
    });
  });

  describe('relative image path rewriting', () => {
    it('classifies relative vs non-relative media sources', () => {
      expect(isRelativeMediaSrc('./assets/pic.png')).toBe(true);
      expect(isRelativeMediaSrc('../img/a.webp')).toBe(true);
      expect(isRelativeMediaSrc('images/photo.jpg')).toBe(true);
      expect(isRelativeMediaSrc('https://example.com/a.png')).toBe(false);
      expect(isRelativeMediaSrc('data:image/png;base64,AAA')).toBe(false);
      expect(isRelativeMediaSrc('asset://localhost/a.png')).toBe(false);
    });

    it('resolves Windows relative paths cleanly', () => {
      expect(resolveLocalPath('D:\\Docs\\notes', './img/demo.png')).toBe(
        'D:\\Docs\\notes\\img\\demo.png',
      );
      expect(resolveLocalPath('D:\\Docs\\notes', '../shared/logo%201.png?v=1')).toBe(
        'D:\\Docs\\shared\\logo 1.png',
      );
    });

    it('rewrites Markdown and raw HTML relative images with data-raw-src and data-abs-path', () => {
      const md = [
        '![Diagram](./assets/arch.png)',
        '',
        '<img src="../cover/hero.webp" alt="Hero">',
        '',
        '![Remote](https://example.com/remote.png)',
      ].join('\n');

      const { html } = renderMarkdown(md, { baseDir: 'D:\\Project\\docs\\guide' });
      expect(html).toContain('data-raw-src="./assets/arch.png"');
      expect(html).toContain('data-abs-path="D:\\Project\\docs\\guide\\assets\\arch.png"');
      expect(html).toContain('data-raw-src="../cover/hero.webp"');
      expect(html).toContain('data-abs-path="D:\\Project\\docs\\cover\\hero.webp"');
      expect(html).toContain('src="https://example.com/remote.png"');
      expect(html).not.toContain('data-abs-path="https://example.com/remote.png"');
    });
  });

  describe('XSS sanitization', () => {
    it('strips <script> tags, inline event handlers, iframes, and javascript: URIs', () => {
      const malicious = [
        '# Safe Title',
        '',
        '<script>alert("xss")</script>',
        '<img src="x" onerror="alert(1)" onclick="steal()">',
        '<a href="javascript:alert(2)">Click me</a>',
        '<iframe src="https://evil.example"></iframe>',
      ].join('\n');

      const { html } = renderMarkdown(malicious);
      expect(html).toContain('Safe Title');
      expect(html).not.toContain('<script');
      expect(html).not.toContain('alert("xss")');
      expect(html).not.toContain('onerror');
      expect(html).not.toContain('onclick');
      expect(html).not.toContain('javascript:');
      expect(html).not.toContain('<iframe');
    });

    it('sanitizes arbitrary raw HTML directly via sanitizeHtml', () => {
      const dirty = '<div onmouseover="evil()"><script>bad()</script><p>ok</p></div>';
      const clean = sanitizeHtml(dirty);
      expect(clean).toContain('<p>ok</p>');
      expect(clean).not.toContain('script');
      expect(clean).not.toContain('onmouseover');
    });
  });

  describe('TOC heading extraction and reading stats', () => {
    it('extracts nested headings including CJK, inline code, and duplicate slugs', () => {
      const md = [
        '# 快速开始 Quick Start',
        '## 安装 `Vellum`',
        '### 常见问题',
        '### 常见问题',
      ].join('\n');

      const { toc } = renderMarkdown(md);
      expect(toc).toHaveLength(4);
      expect(toc[0]).toMatchObject({ level: 1, text: '快速开始 Quick Start' });
      expect(toc[0].id).toContain('快速开始');
      expect(toc[1]).toMatchObject({ level: 2, text: '安装 Vellum' });
      expect(toc[2].id).toBe('常见问题');
      expect(toc[3].id).toBe('常见问题-2');
    });

    it('computes CJK + Latin word count and estimated reading time', () => {
      expect(computeReadingStats('')).toEqual({
        wordCount: 0,
        charCount: 0,
        readingTimeMinutes: 0,
      });

      const stats = computeReadingStats('你好世界 Hello world from Vellum');
      // 4 CJK chars + 4 Latin words = 8 words
      expect(stats.wordCount).toBe(8);
      expect(stats.readingTimeMinutes).toBe(1);

      const longText = '中文内容测试'.repeat(120); // 720 CJK chars => ceil(720/320) = 3 min
      const longStats = computeReadingStats(longText);
      expect(longStats.wordCount).toBe(720);
      expect(longStats.readingTimeMinutes).toBe(3);
    });
  });

  describe('local path hyperlinks and wiki-links', () => {
    it('preserves file:/// and Windows drive path links while stripping dangerous URIs', () => {
      const md = [
        '[Local File URI](file:///D:/Docs/guide.md#intro)',
        '[Windows Slash](C:/Docs/notes.md)',
        '[Windows Backslash](D:\\Docs\\readme.md)',
        '[XSS Link](javascript:alert(1))',
        '<a href="javascript:alert(2)">Raw JS</a>',
        '<a href="vbscript:msgbox(1)">Raw VBS</a>',
        '<a href="data:text/html,<script>alert(1)</script>">Raw Data</a>',
      ].join('\n\n');

      const { html } = renderMarkdown(md);
      expect(html).toContain('href="file:///D:/Docs/guide.md#intro"');
      expect(html).toContain('href="C:/Docs/notes.md"');
      expect(html).toContain('href="D:%5CDocs%5Creadme.md"');
      // Markdown javascript: link is not turned into an anchor; raw HTML dangerous hrefs are stripped
      expect(html).not.toMatch(/href\s*=\s*["']\s*javascript:/i);
      expect(html).not.toMatch(/href\s*=\s*["']\s*vbscript:/i);
      expect(html).not.toMatch(/href\s*=\s*["']\s*data:text\/html/i);
      expect(html).toContain('<a>Raw JS</a>');
      expect(html).toContain('<a>Raw VBS</a>');
      expect(html).toContain('<a>Raw Data</a>');
    });

    it('renders [[wikilink]] and [[target|label]] as clickable links outside code spans/blocks', () => {
      const md = [
        'See [[docs/guide.md]] and [[README.md#L12|View README line 12]].',
        '',
        'Inline code `[[not-a-wikilink]]` stays literal.',
        '',
        '```md',
        '[[also-not-a-wikilink]]',
        '```',
      ].join('\n');

      const { html } = renderMarkdown(md);
      expect(html).toContain(
        '<a class="vellum-wikilink" href="docs/guide.md" data-relative-href="docs/guide.md">docs/guide.md</a>',
      );
      expect(html).toContain(
        '<a class="vellum-wikilink" href="README.md#L12" data-relative-href="README.md#L12">View README line 12</a>',
      );
      expect(html).toContain('<code>[[not-a-wikilink]]</code>');
      expect(html).not.toContain('href="not-a-wikilink"');
      expect(html).not.toContain('href="also-not-a-wikilink"');
    });
  });

  describe('lazy-loading architecture guard', () => {
    it('does not eagerly import katex or mermaid at top level', () => {
      const sourcePath = resolve(process.cwd(), 'src/services/markdownRenderer.ts');
      const source = readFileSync(sourcePath, 'utf8');

      // Must NOT have static top-level imports for katex or mermaid
      expect(source).not.toMatch(/^\s*import\s+.*['"]katex(?:\/[^'"]*)?['"]/m);
      expect(source).not.toMatch(/^\s*import\s+.*['"]mermaid(?:\/[^'"]*)?['"]/m);

      // Must use dynamic import() for lazy hydration
      expect(source).toContain("import('katex')");
      expect(source).toContain("import('mermaid')");
    });
  });
});
