import type {
  EditViewMode,
  InsertTemplateOptions,
  MarkdownTemplateId,
  TabMode,
  TocHeading,
} from '@/types/vellum';

export interface TemplateInsertionResult {
  text: string;
  selectFrom: number;
  selectTo: number;
}

export interface TemplateDescriptor {
  id: MarkdownTemplateId;
  label: string;
  description: string;
  keywords: string[];
  icon: string;
  group: 'basic' | 'media' | 'advanced' | 'meta';
  shortcut?: string;
}

export function isEditTabMode(mode?: TabMode): mode is EditViewMode {
  return mode === 'source' || mode === 'rich';
}

export const CONTEXT_MENU_TEMPLATE_IDS: readonly MarkdownTemplateId[] = [
  'table',
  'code-block',
  'blockquote',
  'task-list',
  'callout-note',
  'mermaid',
  'math',
] as const;

export const ALL_TEMPLATE_DESCRIPTORS: readonly TemplateDescriptor[] = [
  {
    id: 'table',
    label: '表格',
    description: '插入自定义行列的 Markdown 表格',
    keywords: ['table', 'grid', 'tabular', '表格', '矩阵'],
    icon: 'Table',
    group: 'basic',
  },
  {
    id: 'code-block',
    label: '代码块',
    description: '插入带语法高亮的围栏代码块',
    keywords: ['code', 'codeblock', 'fence', 'snippet', '代码', '代码块'],
    icon: 'FileCode2',
    group: 'basic',
  },
  {
    id: 'blockquote',
    label: '引用块',
    description: '插入一段 Markdown 引用文本',
    keywords: ['quote', 'blockquote', 'citation', '引用', '引文'],
    icon: 'Quote',
    group: 'basic',
  },
  {
    id: 'task-list',
    label: '任务列表',
    description: '插入带复选框的待办事项列表',
    keywords: ['task', 'todo', 'checklist', 'checkbox', '任务', '待办', '清单'],
    icon: 'CheckSquare',
    group: 'basic',
  },
  {
    id: 'hr',
    label: '分隔线',
    description: '插入水平主题分隔线',
    keywords: ['hr', 'divider', 'line', 'separator', 'rule', '分隔线', '分割线'],
    icon: 'Minus',
    group: 'basic',
  },
  {
    id: 'link',
    label: '超链接',
    description: '插入 Markdown 文本超链接',
    keywords: ['link', 'url', 'href', 'anchor', '链接', '超链接', '网址'],
    icon: 'Link',
    group: 'media',
  },
  {
    id: 'image',
    label: '图片',
    description: '插入 Markdown 图片引用语法',
    keywords: ['image', 'img', 'picture', 'photo', '图片', '图像'],
    icon: 'Image',
    group: 'media',
  },
  {
    id: 'details',
    label: '折叠详情',
    description: '插入可展开与收起的 details 折叠块',
    keywords: ['details', 'summary', 'collapse', 'toggle', 'accordion', '折叠', '详情', '展开'],
    icon: 'ChevronRightSquare',
    group: 'advanced',
  },
  {
    id: 'mermaid',
    label: 'Mermaid 图表',
    description: '插入流程图、时序图等 Mermaid 图表块',
    keywords: ['mermaid', 'diagram', 'flowchart', 'chart', 'graph', '流程图', '图表', '时序图'],
    icon: 'GitBranch',
    group: 'advanced',
  },
  {
    id: 'math',
    label: '数学公式块',
    description: '插入 KaTeX / LaTeX 块级数学公式',
    keywords: ['math', 'latex', 'katex', 'formula', 'equation', '数学', '公式'],
    icon: 'Sigma',
    group: 'advanced',
  },
  {
    id: 'callout-note',
    label: '提示块（Note）',
    description: '插入信息提示标注块',
    keywords: ['callout', 'note', 'info', 'admonition', 'alert', '提示', '注意', '信息'],
    icon: 'Info',
    group: 'advanced',
  },
  {
    id: 'callout-tip',
    label: '技巧块（Tip）',
    description: '插入技巧与建议标注块',
    keywords: ['callout', 'tip', 'hint', 'suggestion', '技巧', '建议', '小贴士'],
    icon: 'Lightbulb',
    group: 'advanced',
  },
  {
    id: 'callout-warning',
    label: '警告块（Warning）',
    description: '插入注意事项与警告标注块',
    keywords: ['callout', 'warning', 'caution', 'danger', 'warn', '警告', '小心', '风险'],
    icon: 'AlertTriangle',
    group: 'advanced',
  },
  {
    id: 'frontmatter',
    label: 'YAML Frontmatter',
    description: '插入文档顶部 YAML 元数据块',
    keywords: ['frontmatter', 'yaml', 'meta', 'metadata', 'header', '元数据', '属性', '文档头'],
    icon: 'FileText',
    group: 'meta',
  },
  {
    id: 'footnote',
    label: '脚注',
    description: '插入脚注引用标记与注释定义',
    keywords: ['footnote', 'ref', 'reference', 'note', '脚注', '注释'],
    icon: 'Asterisk',
    group: 'meta',
  },
  {
    id: 'toc',
    label: '目录占位（TOC）',
    description: '插入文档目录占位标记',
    keywords: ['toc', 'outline', 'contents', 'index', '目录', '大纲'],
    icon: 'ListTree',
    group: 'meta',
  },
] as const;

export const CODE_BLOCK_LANGUAGES: readonly { id: string; label: string }[] = [
  { id: 'ts', label: 'TypeScript' },
  { id: 'js', label: 'JavaScript' },
  { id: 'python', label: 'Python' },
  { id: 'rust', label: 'Rust' },
  { id: 'bash', label: 'Bash / Shell' },
  { id: 'json', label: 'JSON' },
  { id: 'sql', label: 'SQL' },
  { id: 'html', label: 'HTML' },
  { id: 'css', label: 'CSS' },
  { id: '', label: '纯文本 (Plain Text)' },
] as const;

function clampInt(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function selectPlaceholder(text: string, placeholder: string): TemplateInsertionResult {
  const start = text.indexOf(placeholder);
  if (start < 0) {
    return { text, selectFrom: text.length, selectTo: text.length };
  }
  return {
    text,
    selectFrom: start,
    selectTo: start + placeholder.length,
  };
}

export function buildMarkdownTable(rows: number, cols: number): TemplateInsertionResult {
  const safeRows = clampInt(rows, 1, 20, 2);
  const safeCols = clampInt(cols, 1, 12, 3);

  const firstHeader = '列 1';
  const headers = Array.from({ length: safeCols }, (_, i) => `列 ${i + 1}`);
  const separators = Array.from({ length: safeCols }, () => '---');
  const bodyRow = `| ${Array.from({ length: safeCols }, () => '内容').join(' | ')} |`;

  const lines = [
    `| ${headers.join(' | ')} |`,
    `| ${separators.join(' | ')} |`,
    ...Array.from({ length: safeRows }, () => bodyRow),
  ];

  const text = lines.join('\n');
  return selectPlaceholder(text, firstHeader);
}

export function buildMarkdownTemplate(
  id: MarkdownTemplateId,
  options?: InsertTemplateOptions,
): TemplateInsertionResult {
  switch (id) {
    case 'table':
      return buildMarkdownTable(options?.rows ?? 2, options?.cols ?? 3);

    case 'code-block': {
      const hasExplicitLanguage = options?.language !== undefined;
      const lang = hasExplicitLanguage ? options.language!.trim() : 'ts';
      const placeholderCode = '// 在此输入代码';
      const text = `\`\`\`${lang}\n${placeholderCode}\n\`\`\``;
      if (hasExplicitLanguage) {
        return selectPlaceholder(text, placeholderCode);
      }
      return selectPlaceholder(text, 'ts');
    }

    case 'blockquote':
      return selectPlaceholder('> 引用内容', '引用内容');

    case 'task-list':
      return selectPlaceholder('- [ ] 待办事项 1\n- [ ] 待办事项 2', '待办事项 1');

    case 'hr': {
      const text = '---\n';
      return { text, selectFrom: text.length, selectTo: text.length };
    }

    case 'link':
      return selectPlaceholder('[链接文本](https://example.com)', '链接文本');

    case 'image':
      return selectPlaceholder(
        '![图片描述](https://example.com/image.png)',
        'https://example.com/image.png',
      );

    case 'details': {
      const text = '<details>\n<summary>点击展开详情</summary>\n\n在此输入详细内容\n\n</details>';
      return selectPlaceholder(text, '点击展开详情');
    }

    case 'mermaid': {
      const text = [
        '```mermaid',
        'flowchart TD',
        '  A[开始] --> B[处理]',
        '  B --> C[结束]',
        '```',
      ].join('\n');
      return selectPlaceholder(text, 'A[开始] --> B[处理]');
    }

    case 'math': {
      const text = '$$\nE = mc^2\n$$';
      return selectPlaceholder(text, 'E = mc^2');
    }

    case 'callout-note': {
      const text = '> [!NOTE]\n> 在此输入提示信息。';
      return selectPlaceholder(text, '在此输入提示信息。');
    }

    case 'callout-tip': {
      const text = '> [!TIP]\n> 在此输入技巧或建议。';
      return selectPlaceholder(text, '在此输入技巧或建议。');
    }

    case 'callout-warning': {
      const text = '> [!WARNING]\n> 在此输入警告或注意事项。';
      return selectPlaceholder(text, '在此输入警告或注意事项。');
    }

    case 'frontmatter': {
      const today = new Date().toISOString().slice(0, 10);
      const text = `---\ntitle: 文档标题\ndate: ${today}\ntags: []\n---`;
      return selectPlaceholder(text, '文档标题');
    }

    case 'footnote': {
      const text = '[^1]\n\n[^1]: 脚注说明内容';
      return selectPlaceholder(text, '脚注说明内容');
    }

    case 'toc': {
      const text = '[TOC]\n';
      return { text, selectFrom: text.length, selectTo: text.length };
    }
  }
}

type ColumnAlign = 'none' | 'left' | 'center' | 'right';

const COMBINING_MARK_RE = /\p{M}/u;

function isWideCodePoint(code: number): boolean {
  return (
    (code >= 0x1100 && code <= 0x115f) ||
    code === 0x2329 ||
    code === 0x232a ||
    (code >= 0x2e80 && code <= 0x303e) ||
    (code >= 0x3040 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe10 && code <= 0xfe19) ||
    (code >= 0xfe30 && code <= 0xfe6f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    (code >= 0x1f300 && code <= 0x1faff) ||
    (code >= 0x20000 && code <= 0x3fffd)
  );
}

function getDisplayWidth(str: string): number {
  let width = 0;
  for (const ch of str) {
    const code = ch.codePointAt(0);
    if (code === undefined) continue;
    if (code === 0x200b || code === 0x200c || code === 0x200d || code === 0xfeff) {
      continue;
    }
    if (COMBINING_MARK_RE.test(ch)) {
      continue;
    }
    width += isWideCodePoint(code) ? 2 : 1;
  }
  return width;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim();
  const cells: string[] = [];
  let current = '';
  let escaped = false;
  let inCode = false;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      current += ch;
      escaped = true;
      continue;
    }
    if (ch === '`') {
      inCode = !inCode;
      current += ch;
      continue;
    }
    if (ch === '|' && !inCode) {
      cells.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current);

  if (trimmed.startsWith('|') && cells.length > 0) {
    cells.shift();
  }
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|') && cells.length > 0) {
    cells.pop();
  }

  return cells.map((cell) => cell.trim());
}

function hasUnescapedPipe(line: string): boolean {
  let escaped = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '|') {
      return true;
    }
  }
  return false;
}

function isSeparatorCell(cell: string): boolean {
  return /^:?-{1,}:?$/.test(cell.trim());
}

function isSeparatorRow(cells: string[]): boolean {
  return cells.length > 0 && cells.every(isSeparatorCell);
}

function parseColumnAlign(cell: string): ColumnAlign {
  const trimmed = cell.trim();
  const startsColon = trimmed.startsWith(':');
  const endsColon = trimmed.endsWith(':');
  if (startsColon && endsColon) return 'center';
  if (startsColon) return 'left';
  if (endsColon) return 'right';
  return 'none';
}

function formatSeparatorCell(width: number, align: ColumnAlign): string {
  const target = Math.max(3, width);
  switch (align) {
    case 'left':
      return `:${'-'.repeat(Math.max(2, target - 1))}`;
    case 'right':
      return `${'-'.repeat(Math.max(2, target - 1))}:`;
    case 'center':
      return `:${'-'.repeat(Math.max(1, target - 2))}:`;
    case 'none':
      return '-'.repeat(target);
  }
}

function padCell(cell: string, targetWidth: number, align: ColumnAlign): string {
  const cellWidth = getDisplayWidth(cell);
  const pad = Math.max(0, targetWidth - cellWidth);
  if (pad === 0) return cell;
  if (align === 'right') {
    return `${' '.repeat(pad)}${cell}`;
  }
  if (align === 'center') {
    const leftPad = Math.floor(pad / 2);
    const rightPad = pad - leftPad;
    return `${' '.repeat(leftPad)}${cell}${' '.repeat(rightPad)}`;
  }
  return `${cell}${' '.repeat(pad)}`;
}

export function alignMarkdownTable(tableText: string): string {
  const eol = tableText.includes('\r\n') ? '\r\n' : '\n';
  const rawLines = tableText.split(/\r?\n/);

  // Trim outer blank lines while preserving them if present
  let firstIdx = 0;
  while (firstIdx < rawLines.length && !rawLines[firstIdx].trim()) firstIdx += 1;
  let lastIdx = rawLines.length - 1;
  while (lastIdx >= firstIdx && !rawLines[lastIdx].trim()) lastIdx -= 1;

  const tableLines = rawLines.slice(firstIdx, lastIdx + 1);
  if (tableLines.length < 2) {
    return tableText;
  }

  const parsedRows = tableLines.map(splitTableRow);
  if (!isSeparatorRow(parsedRows[1])) {
    return tableText;
  }

  const indentMatch = tableLines[0].match(/^([ \t]*)/);
  const indent = indentMatch ? indentMatch[1] : '';

  const colCount = Math.max(...parsedRows.map((row) => row.length));
  if (colCount === 0) {
    return tableText;
  }

  const normalizedRows = parsedRows.map((row) =>
    Array.from({ length: colCount }, (_, c) => row[c] ?? ''),
  );
  const alignments: ColumnAlign[] = normalizedRows[1].map((cell) =>
    isSeparatorCell(cell) ? parseColumnAlign(cell) : 'none',
  );

  const colWidths = Array.from({ length: colCount }, (_, c) => {
    let maxW = 3;
    for (let r = 0; r < normalizedRows.length; r += 1) {
      if (r === 1) continue;
      const w = getDisplayWidth(normalizedRows[r][c]);
      if (w > maxW) maxW = w;
    }
    return maxW;
  });

  const formattedLines = normalizedRows.map((row, rowIdx) => {
    if (rowIdx === 1) {
      const sepCells = colWidths.map((width, c) => formatSeparatorCell(width, alignments[c]));
      return `${indent}| ${sepCells.join(' | ')} |`;
    }
    const paddedCells = row.map((cell, c) => padCell(cell, colWidths[c], alignments[c]));
    return `${indent}| ${paddedCells.join(' | ')} |`;
  });

  const resultLines = [
    ...rawLines.slice(0, firstIdx),
    ...formattedLines,
    ...rawLines.slice(lastIdx + 1),
  ];
  return resultLines.join(eol);
}

function isCandidateTableLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (/^(?:`{3,}|~{3,})/.test(trimmed)) return false;
  return hasUnescapedPipe(trimmed);
}

export function findMarkdownTableRange(
  lines: string[],
  cursorLineIndex: number,
): { startLine: number; endLine: number } | null {
  if (cursorLineIndex < 0 || cursorLineIndex >= lines.length) {
    return null;
  }
  if (!isCandidateTableLine(lines[cursorLineIndex])) {
    return null;
  }

  let startLine = cursorLineIndex;
  while (startLine > 0 && isCandidateTableLine(lines[startLine - 1])) {
    startLine -= 1;
  }

  let endLine = cursorLineIndex;
  while (endLine < lines.length - 1 && isCandidateTableLine(lines[endLine + 1])) {
    endLine += 1;
  }

  if (endLine - startLine + 1 < 2) {
    return null;
  }

  const headerCells = splitTableRow(lines[startLine]);
  const separatorCells = splitTableRow(lines[startLine + 1]);
  if (headerCells.length === 0 || !isSeparatorRow(separatorCells)) {
    return null;
  }

  return { startLine, endLine };
}

function slugifyHeading(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[\s]+/g, '-')
    .replace(/[^\p{L}\p{N}_-]+/gu, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || 'section';
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .trim();
}

export function extractSourceToc(markdown: string): TocHeading[] {
  if (!markdown) return [];

  const lines = markdown.split(/\r?\n/);
  let startIdx = 0;

  // Skip leading YAML frontmatter block if properly closed
  if (lines.length > 1 && /^---[ \t]*$/.test(lines[0])) {
    for (let i = 1; i < lines.length; i += 1) {
      if (/^---[ \t]*$/.test(lines[i])) {
        startIdx = i + 1;
        break;
      }
    }
  }

  const toc: TocHeading[] = [];
  const usedIds = new Set<string>();
  let openFence: { char: '`' | '~'; length: number } | null = null;

  for (let i = startIdx; i < lines.length; i += 1) {
    const line = lines[i];

    if (openFence) {
      const closeMatch = line.match(/^[ ]{0,3}(`{3,}|~{3,})[ \t]*$/);
      if (
        closeMatch &&
        closeMatch[1][0] === openFence.char &&
        closeMatch[1].length >= openFence.length
      ) {
        openFence = null;
      }
      continue;
    }

    const fenceOpenMatch = line.match(/^[ ]{0,3}(`{3,}|~{3,})(.*)$/);
    if (fenceOpenMatch) {
      const fenceToken = fenceOpenMatch[1];
      const infoString = fenceOpenMatch[2] ?? '';
      const fenceChar = fenceToken[0] as '`' | '~';
      // CommonMark: backtick fence info strings cannot contain backticks
      if (fenceChar === '~' || !infoString.includes('`')) {
        openFence = { char: fenceChar, length: fenceToken.length };
        continue;
      }
    }

    const headingMatch = line.match(/^[ ]{0,3}(#{1,6})[ \t]+(.+)$/);
    if (!headingMatch) continue;

    const level = headingMatch[1].length;
    const rawHeading = headingMatch[2].replace(/[ \t]+#+[ \t]*$/, '').trim();
    const text = stripInlineMarkdown(rawHeading);
    if (!text) continue;

    const baseSlug = slugifyHeading(text);
    let id = baseSlug;
    let suffix = 1;
    while (usedIds.has(id)) {
      id = `${baseSlug}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(id);

    toc.push({
      id,
      text,
      level,
      line: i + 1,
    });
  }

  return toc;
}

const CJK_CHAR_RE =
  /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff\u3040-\u309f\u30a0-\u30ff\uac00-\ud7af]/g;
const LATIN_WORD_RE = /[\p{L}\p{N}]+(?:['’_-][\p{L}\p{N}]+)*/gu;

export function computeDocumentStats(text: string): {
  words: number;
  chars: number;
  lines: number;
  readingMinutes: number;
} {
  if (!text) {
    return { words: 0, chars: 0, lines: 0, readingMinutes: 0 };
  }

  const chars = text.length;
  const lines = text.split(/\r?\n/).length;

  const cjkMatches = text.match(CJK_CHAR_RE);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;

  const withoutCjk = text.replace(CJK_CHAR_RE, ' ');
  const latinMatches = withoutCjk.match(LATIN_WORD_RE);
  const latinCount = latinMatches ? latinMatches.length : 0;

  const words = cjkCount + latinCount;
  const readingMinutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / 250));

  return {
    words,
    chars,
    lines,
    readingMinutes,
  };
}

export function isHttpUrl(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}
