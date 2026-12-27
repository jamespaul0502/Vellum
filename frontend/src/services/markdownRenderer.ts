import MarkdownIt from 'markdown-it';
import type StateBlock from 'markdown-it/lib/rules_block/state_block.mjs';
import type StateInline from 'markdown-it/lib/rules_inline/state_inline.mjs';
import type Token from 'markdown-it/lib/token.mjs';
import markdownItAnchor from 'markdown-it-anchor';
import markdownItFootnote from 'markdown-it-footnote';
import markdownItTaskLists from 'markdown-it-task-lists';
import hljs from 'highlight.js';
import DOMPurify from 'dompurify';
import { toAssetUrl } from '@/services/tauriApi';
import type { TocHeading } from '@/types/vellum';

export interface FrontmatterEntry {
  key: string;
  value: string;
}

export interface FrontmatterResult {
  rawBlock: string | null;
  entries: FrontmatterEntry[];
  body: string;
}

export interface RenderOptions {
  baseDir?: string;
  showLineNumbers?: boolean;
}

export interface ReadingStats {
  wordCount: number;
  charCount: number;
  readingTimeMinutes: number;
}

export interface RenderResult {
  html: string;
  toc: TocHeading[];
  frontmatter: FrontmatterResult;
  wordCount: number;
  charCount: number;
  readingTimeMinutes: number;
  hasMath: boolean;
  hasMermaid: boolean;
}

type CalloutType = 'note' | 'tip' | 'important' | 'warning' | 'caution';

const CALLOUT_LABELS: Record<CalloutType, string> = {
  note: 'Note',
  tip: 'Tip',
  important: 'Important',
  warning: 'Warning',
  caution: 'Caution',
};

const CALLOUT_ICONS: Record<CalloutType, string> = {
  note: '<svg class="vellum-callout-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
  tip: '<svg class="vellum-callout-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/></svg>',
  important:
    '<svg class="vellum-callout-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="15" x2="12.01" y2="15"/></svg>',
  warning:
    '<svg class="vellum-callout-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  caution:
    '<svg class="vellum-callout-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
};

const COPY_ICON_SVG =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/\r/g, '&#13;').replace(/\n/g, '&#10;');
}

/**
 * Pure YAML frontmatter extractor for reading mode.
 * Preserves the exact raw frontmatter block and parses key/value metadata entries.
 */
export function extractFrontmatter(markdown: string): FrontmatterResult {
  const input = markdown.charCodeAt(0) === 0xfeff ? markdown.slice(1) : markdown;
  const match = input.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  if (!match) {
    return {
      rawBlock: null,
      entries: [],
      body: input,
    };
  }

  const rawBlock = match[0];
  const yamlBody = match[1];
  const body = input.slice(rawBlock.length);
  const entries: FrontmatterEntry[] = [];

  const lines = yamlBody.split(/\r?\n/);
  let currentEntry: FrontmatterEntry | null = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const kvMatch = rawLine.match(/^([A-Za-z0-9_.\-\u4e00-\u9fff]+)[ \t]*:[ \t]*(.*)$/);
    if (kvMatch) {
      const key = kvMatch[1].trim();
      let value = kvMatch[2].trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      currentEntry = { key, value };
      entries.push(currentEntry);
    } else if (currentEntry && /^\s*-\s+(.+)$/.test(rawLine)) {
      const item = rawLine.replace(/^\s*-\s+/, '').trim().replace(/^['"]|['"]$/g, '');
      currentEntry.value = currentEntry.value ? `${currentEntry.value}, ${item}` : item;
    }
  }

  return {
    rawBlock,
    entries: entries.filter((item) => item.key.length > 0),
    body,
  };
}

export function isRelativeMediaSrc(src: string): boolean {
  const trimmed = src.trim();
  if (!trimmed) return false;
  if (
    /^(?:https?:|data:|blob:|asset:|tauri:|file:|mailto:|tel:|#|\/\/)/i.test(trimmed)
  ) {
    return false;
  }
  return true;
}

export function resolveLocalPath(baseDir: string, rawSrc: string): string {
  let decodedSrc = rawSrc.trim();
  try {
    decodedSrc = decodeURIComponent(decodedSrc);
  } catch {
    // Keep original if malformed URI component
  }

  // Strip query or hash suffix from local media reference
  const cleanSrc = decodedSrc.split(/[?#]/)[0];

  // Already an absolute Windows path (e.g., C:\img.png or D:/img.png)
  if (/^[a-zA-Z]:[\\/]/.test(cleanSrc)) {
    return cleanSrc.replace(/\//g, '\\');
  }

  const isWindowsBase = /^[a-zA-Z]:[\\/]/.test(baseDir) || baseDir.includes('\\');
  const normalizedBase = baseDir.replace(/\\/g, '/').replace(/\/+$/, '');
  const normalizedSrc = cleanSrc.replace(/\\/g, '/');

  // Rooted path on same drive
  const driveMatch = normalizedBase.match(/^([a-zA-Z]:)/);
  let combined: string;
  if (normalizedSrc.startsWith('/') && driveMatch) {
    combined = `${driveMatch[1]}${normalizedSrc}`;
  } else if (normalizedSrc.startsWith('/')) {
    combined = normalizedSrc;
  } else {
    combined = normalizedBase ? `${normalizedBase}/${normalizedSrc}` : normalizedSrc;
  }

  const hasLeadingSlash = combined.startsWith('/');
  const parts = combined.split('/');
  const stack: string[] = [];

  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (!part || part === '.') continue;
    if (part === '..') {
      if (stack.length > 0 && !/^[a-zA-Z]:$/.test(stack[stack.length - 1])) {
        stack.pop();
      }
    } else {
      stack.push(part);
    }
  }

  const joined = `${hasLeadingSlash ? '/' : ''}${stack.join('/')}`;
  return isWindowsBase ? joined.replace(/\//g, '\\') : joined;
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

function mathBlockRule(
  state: StateBlock,
  startLine: number,
  endLine: number,
  silent: boolean,
): boolean {
  const startPos = state.bMarks[startLine] + state.tShift[startLine];
  const maxPos = state.eMarks[startLine];

  if (startPos + 2 > maxPos) return false;
  if (state.src.slice(startPos, startPos + 2) !== '$$') return false;

  const firstLineRest = state.src.slice(startPos + 2, maxPos);

  // Single-line block: $$ ... $$
  const trimmedRest = firstLineRest.trim();
  if (trimmedRest.length > 0 && trimmedRest.endsWith('$$')) {
    const tex = trimmedRest.slice(0, -2).trim();
    if (!tex) return false;
    if (silent) return true;
    const token = state.push('math_block', 'div', 0);
    token.block = true;
    token.content = tex;
    token.map = [startLine, startLine + 1];
    state.line = startLine + 1;
    return true;
  }

  let nextLine = startLine + 1;
  let foundClose = false;
  let closeLineContent = '';

  while (nextLine < endLine) {
    const lineStart = state.bMarks[nextLine] + state.tShift[nextLine];
    const lineMax = state.eMarks[nextLine];
    const lineText = state.src.slice(lineStart, lineMax);
    const trimmed = lineText.trim();
    if (trimmed === '$$' || trimmed.endsWith('$$')) {
      foundClose = true;
      closeLineContent = trimmed === '$$' ? '' : trimmed.slice(0, -2);
      break;
    }
    nextLine += 1;
  }

  if (!foundClose) return false;
  if (silent) return true;

  const bodyLines: string[] = [];
  if (trimmedRest) bodyLines.push(trimmedRest);
  for (let i = startLine + 1; i < nextLine; i += 1) {
    bodyLines.push(state.src.slice(state.bMarks[i], state.eMarks[i]));
  }
  if (closeLineContent) bodyLines.push(closeLineContent);

  const token = state.push('math_block', 'div', 0);
  token.block = true;
  token.content = bodyLines.join('\n').trim();
  token.map = [startLine, nextLine + 1];
  state.line = nextLine + 1;
  return true;
}

function mathInlineRule(state: StateInline, silent: boolean): boolean {
  const start = state.pos;
  if (state.src[start] !== '$') return false;

  // Reject $$ in inline (handled by block or double-dollar inline)
  const isDouble = state.src[start + 1] === '$';
  if (isDouble) return false;

  // Escaped \$ is handled by markdown-it escape rule, but guard anyway
  if (start > 0 && state.src[start - 1] === '\\') return false;

  const afterOpen = state.src[start + 1];
  if (!afterOpen || /\s/.test(afterOpen)) return false;

  let pos = start + 1;
  while (pos < state.posMax) {
    if (state.src[pos] === '\\') {
      pos += 2;
      continue;
    }
    if (state.src[pos] === '$') {
      const beforeClose = state.src[pos - 1];
      const afterClose = state.src[pos + 1];
      // Prevent currency like "$5 and $10" or trailing whitespace
      if (/\s/.test(beforeClose) || (afterClose && /\d/.test(afterClose))) {
        return false;
      }
      const tex = state.src.slice(start + 1, pos).trim();
      if (!tex) return false;
      if (!silent) {
        const token = state.push('math_inline', 'span', 0);
        token.content = tex;
      }
      state.pos = pos + 1;
      return true;
    }
    pos += 1;
  }

  return false;
}

function mathPlugin(md: MarkdownIt): void {
  md.block.ruler.after('blockquote', 'math_block', mathBlockRule, {
    alt: ['paragraph', 'reference', 'blockquote', 'list'],
  });
  md.inline.ruler.after('escape', 'math_inline', mathInlineRule);

  md.renderer.rules.math_block = (tokens: Token[], idx: number, _options, env: RenderEnv) => {
    env.hasMath = true;
    const tex = tokens[idx].content;
    return `<div class="vellum-math vellum-math-block" data-math-display="true" data-math-tex="${escapeAttr(tex)}">${escapeHtml(tex)}</div>\n`;
  };

  md.renderer.rules.math_inline = (tokens: Token[], idx: number, _options, env: RenderEnv) => {
    env.hasMath = true;
    const tex = tokens[idx].content;
    return `<span class="vellum-math vellum-math-inline" data-math-display="false" data-math-tex="${escapeAttr(tex)}">${escapeHtml(tex)}</span>`;
  };
}

function calloutPlugin(md: MarkdownIt): void {
  md.core.ruler.after('inline', 'vellum_callout', (state) => {
    const tokens = state.tokens;
    for (let i = 0; i < tokens.length; i += 1) {
      if (tokens[i].type !== 'blockquote_open') continue;

      const pOpen = tokens[i + 1];
      const inlineToken = tokens[i + 2];
      if (!pOpen || pOpen.type !== 'paragraph_open' || !inlineToken || inlineToken.type !== 'inline') {
        continue;
      }

      const match = inlineToken.content.match(
        /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:[ \t]+([^\r\n]*))?(?:\r?\n|$)/i,
      );
      if (!match) continue;

      const type = match[1].toLowerCase() as CalloutType;
      const customTitle = match[2]?.trim();
      const titleText = customTitle || CALLOUT_LABELS[type];

      // Find matching blockquote_close at same nesting depth
      let depth = 0;
      let closeIdx = -1;
      for (let j = i; j < tokens.length; j += 1) {
        if (tokens[j].type === 'blockquote_open') depth += 1;
        else if (tokens[j].type === 'blockquote_close') {
          depth -= 1;
          if (depth === 0) {
            closeIdx = j;
            break;
          }
        }
      }
      if (closeIdx === -1) continue;

      // Replace blockquote open/close tokens with callout HTML wrappers
      const openHtml = new state.Token('html_block', '', 0);
      openHtml.content = `<div class="vellum-callout vellum-callout--${type}" data-callout="${type}"><div class="vellum-callout-title">${CALLOUT_ICONS[type]}<span>${escapeHtml(titleText)}</span></div><div class="vellum-callout-body">\n`;

      const closeHtml = new state.Token('html_block', '', 0);
      closeHtml.content = `</div></div>\n`;

      tokens[i] = openHtml;
      tokens[closeIdx] = closeHtml;

      // Strip the [!TYPE] header line from the first inline token
      const remaining = inlineToken.content.slice(match[0].length);
      if (!remaining.trim()) {
        // Remove empty first paragraph (pOpen, inline, pClose)
        const pClose = tokens[i + 3];
        if (pClose && pClose.type === 'paragraph_close') {
          tokens.splice(i + 1, 3);
        }
      } else {
        inlineToken.content = remaining;
        inlineToken.children = [];
        md.inline.parse(remaining, md, state.env, inlineToken.children);
      }
    }
  });
}

function wikiLinkPlugin(md: MarkdownIt): void {
  md.inline.ruler.before('link', 'vellum_wikilink', (state: StateInline, silent: boolean) => {
    const start = state.pos;
    const max = state.posMax;
    const src = state.src;

    if (start + 4 > max) return false;
    if (src.charCodeAt(start) !== 0x5b || src.charCodeAt(start + 1) !== 0x5b) return false;
    if (start > 0 && src.charCodeAt(start - 1) === 0x21) return false; // skip ![[embed]]

    const closeIdx = src.indexOf(']]', start + 2);
    if (closeIdx < 0 || closeIdx >= max) return false;

    const rawInner = src.slice(start + 2, closeIdx);
    if (!rawInner.trim() || rawInner.includes('\n') || rawInner.includes('[') || rawInner.includes(']')) {
      return false;
    }

    const pipeIdx = rawInner.indexOf('|');
    const rawTarget = (pipeIdx >= 0 ? rawInner.slice(0, pipeIdx) : rawInner).trim();
    const rawLabel = (pipeIdx >= 0 ? rawInner.slice(pipeIdx + 1) : rawTarget).trim();

    if (!rawTarget) return false;
    const normalizedTarget = rawTarget.replace(/[\u0000-\u0020]+/g, '');
    if (/^(?:javascript|vbscript|data):/i.test(normalizedTarget)) {
      return false;
    }

    if (!silent) {
      const openToken = state.push('link_open', 'a', 1);
      openToken.attrSet('class', 'vellum-wikilink');
      openToken.attrSet('href', rawTarget);
      if (!rawTarget.startsWith('#') && !/^(?:https?:|mailto:|tel:)/i.test(rawTarget)) {
        openToken.attrSet('data-relative-href', rawTarget);
      }

      const textToken = state.push('text', '', 0);
      textToken.content = rawLabel || rawTarget;

      state.push('link_close', 'a', -1);
    }

    state.pos = closeIdx + 2;
    return true;
  });
}

interface RenderEnv {
  baseDir: string;
  showLineNumbers: boolean;
  hasMath: boolean;
  hasMermaid: boolean;
}

const SAFE_DATA_IMAGE_LINK_RE = /^data:image\/(?:png|jpeg|jpg|gif|webp|avif|svg\+xml);/i;
const BLOCKED_LINK_PROTO_RE = /^(?:javascript|vbscript|data):/i;

function createMarkdownEngine(): MarkdownIt {
  const md = new MarkdownIt({
    html: true,
    linkify: true,
    typographer: true,
    breaks: false,
  });

  // Allow local file:/// and Windows drive paths while still blocking dangerous protocols
  md.validateLink = (url: string): boolean => {
    const trimmed = url.trim();
    const normalized = trimmed.replace(/[\u0000-\u0020]+/g, '');
    if (BLOCKED_LINK_PROTO_RE.test(normalized)) {
      return SAFE_DATA_IMAGE_LINK_RE.test(trimmed);
    }
    return true;
  };

  md.use(markdownItFootnote);
  md.use(markdownItTaskLists, {
    enabled: false,
    label: true,
    labelAfter: true,
  });
  md.use(markdownItAnchor, {
    slugify: slugifyHeading,
    uniqueSlugStartIndex: 2,
  });
  md.use(mathPlugin);
  md.use(calloutPlugin);
  md.use(wikiLinkPlugin);

  // Wrap tables in scrollable rounded container
  const defaultTableOpen =
    md.renderer.rules.table_open ||
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
  const defaultTableClose =
    md.renderer.rules.table_close ||
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

  md.renderer.rules.table_open = (tokens, idx, options, env, self) =>
    `<div class="vellum-table-wrap">${defaultTableOpen(tokens, idx, options, env, self)}`;
  md.renderer.rules.table_close = (tokens, idx, options, env, self) =>
    `${defaultTableClose(tokens, idx, options, env, self)}</div>`;

  // Fenced code blocks with language badge, line numbers, Copy button & lazy Mermaid hook
  md.renderer.rules.fence = (tokens, idx, _options, env: RenderEnv) => {
    const token = tokens[idx];
    const info = token.info ? md.utils.unescapeAll(token.info).trim() : '';
    const lang = info.split(/\s+/)[0]?.toLowerCase() || '';
    const rawCode = token.content.replace(/\r\n/g, '\n');
    const trimmedCode = rawCode.endsWith('\n') ? rawCode.slice(0, -1) : rawCode;

    if (lang === 'mermaid') {
      env.hasMermaid = true;
      return `<div class="vellum-mermaid-wrapper" data-code-lang="mermaid" data-raw-code="${escapeAttr(trimmedCode)}"><pre class="vellum-mermaid-source"><code class="language-mermaid">${escapeHtml(trimmedCode)}</code></pre></div>\n`;
    }

    let highlightedHtml: string;
    const isPlain = !lang || lang === 'text' || lang === 'plaintext' || lang === 'txt';

    if (!isPlain && hljs.getLanguage(lang)) {
      try {
        highlightedHtml = hljs.highlight(trimmedCode, {
          language: lang,
          ignoreIllegals: true,
        }).value;
      } catch {
        highlightedHtml = escapeHtml(trimmedCode);
      }
    } else if (!isPlain) {
      try {
        highlightedHtml = hljs.highlightAuto(trimmedCode).value;
      } catch {
        highlightedHtml = escapeHtml(trimmedCode);
      }
    } else {
      highlightedHtml = escapeHtml(trimmedCode);
    }

    const lineCount = trimmedCode ? trimmedCode.split('\n').length : 1;
    const showGutter = env.showLineNumbers !== false && lineCount >= 2;
    let gutterHtml = '';
    if (showGutter) {
      const nums: string[] = [];
      for (let n = 1; n <= lineCount; n += 1) {
        nums.push(`<span>${n}</span>`);
      }
      gutterHtml = `<div class="vellum-code-gutter" aria-hidden="true">${nums.join('')}</div>`;
    }

    const displayLang = lang || 'text';
    const langClass = lang ? ` language-${escapeAttr(lang)}` : '';

    return [
      `<div class="vellum-code-block" data-code-lang="${escapeAttr(displayLang)}" data-raw-code="${escapeAttr(trimmedCode)}">`,
      `<div class="vellum-code-header">`,
      `<span class="vellum-code-lang">${escapeHtml(displayLang)}</span>`,
      `<button type="button" class="vellum-code-copy-btn" data-code-copy="true" data-raw-code="${escapeAttr(trimmedCode)}" data-code-lang="${escapeAttr(displayLang)}" aria-label="复制代码">${COPY_ICON_SVG}<span>复制</span></button>`,
      `</div>`,
      `<div class="vellum-code-body">${gutterHtml}<pre class="vellum-code-pre"><code class="hljs${langClass}">${highlightedHtml}</code></pre></div>`,
      `</div>\n`,
    ].join('');
  };

  // Relative local image path rewriting
  const defaultImageRule =
    md.renderer.rules.image ||
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

  md.renderer.rules.image = (tokens, idx, options, env: RenderEnv, self) => {
    const token = tokens[idx];
    const rawSrc = token.attrGet('src') || '';
    token.attrSet('data-raw-src', rawSrc);
    token.attrSet('loading', 'lazy');
    token.attrSet('decoding', 'async');

    if (env.baseDir && isRelativeMediaSrc(rawSrc)) {
      const absPath = resolveLocalPath(env.baseDir, rawSrc);
      token.attrSet('data-abs-path', absPath);
      token.attrSet('src', toAssetUrl(absPath));
    }

    return defaultImageRule(tokens, idx, options, env, self);
  };

  // Link classification (external vs relative .md vs anchor)
  const defaultLinkOpen =
    md.renderer.rules.link_open ||
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const href = (token.attrGet('href') || '').trim();
    if (/^https?:\/\//i.test(href)) {
      token.attrSet('data-external-href', href);
      token.attrSet('rel', 'noopener noreferrer');
    } else if (href && !href.startsWith('#') && !/^(?:mailto|tel):/i.test(href)) {
      token.attrSet('data-relative-href', href);
    }
    return defaultLinkOpen(tokens, idx, options, env, self);
  };

  return md;
}

const mdEngine = createMarkdownEngine();

function rewriteHtmlImages(html: string, baseDir: string): string {
  if (!baseDir || !html.includes('<img')) return html;
  return html.replace(/<img\b([^>]*?)>/gi, (full, attrs: string) => {
    if (/\bdata-raw-src=/i.test(attrs)) return full;
    const srcMatch = attrs.match(/\bsrc=(["'])([^"']+)\1/i);
    if (!srcMatch) return full;
    const rawSrc = srcMatch[2];
    if (!isRelativeMediaSrc(rawSrc)) return full;
    const absPath = resolveLocalPath(baseDir, rawSrc);
    const assetUrl = toAssetUrl(absPath);
    const updatedAttrs = attrs.replace(
      /\bsrc=(["'])([^"']+)\1/i,
      `src="${escapeAttr(assetUrl)}" data-raw-src="${escapeAttr(rawSrc)}" data-abs-path="${escapeAttr(absPath)}"`,
    );
    return `<img${updatedAttrs}>`;
  });
}

function extractTocFromTokens(tokens: Token[]): TocHeading[] {
  const toc: TocHeading[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.type !== 'heading_open') continue;
    const level = Number.parseInt(token.tag.slice(1), 10) || 1;
    const id = token.attrGet('id') || '';
    const inlineToken = tokens[i + 1];
    let text = '';
    if (inlineToken && inlineToken.type === 'inline') {
      text = (inlineToken.children || [])
        .filter((child) => child.type === 'text' || child.type === 'code_inline')
        .map((child) => child.content)
        .join('')
        .trim();
      if (!text) {
        text = inlineToken.content.trim();
      }
    }
    if (id && text) {
      toc.push({ id, text, level });
    }
  }
  return toc;
}

const SANITIZE_CONFIG = {
  USE_PROFILES: { html: true, svg: true },
  ADD_TAGS: ['input', 'button'],
  ADD_ATTR: [
    'class',
    'id',
    'href',
    'src',
    'alt',
    'title',
    'type',
    'checked',
    'disabled',
    'target',
    'rel',
    'loading',
    'decoding',
    'viewBox',
    'fill',
    'stroke',
    'stroke-width',
    'stroke-linecap',
    'stroke-linejoin',
    'd',
    'x',
    'y',
    'x1',
    'y1',
    'x2',
    'y2',
    'cx',
    'cy',
    'r',
    'rx',
    'ry',
    'points',
    'width',
    'height',
    'aria-label',
    'aria-hidden',
    'data-raw-src',
    'data-abs-path',
    'data-code-copy',
    'data-raw-code',
    'data-code-lang',
    'data-callout',
    'data-math-display',
    'data-math-tex',
    'data-external-href',
    'data-relative-href',
  ],
  FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
  FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'onblur'],
  ALLOW_UNKNOWN_PROTOCOLS: false,
  ALLOWED_URI_REGEXP:
    /^(?:(?:https?|mailto|tel|asset|tauri|blob|file):|data:image\/(?:png|jpeg|jpg|gif|webp|avif|svg\+xml)|[a-z]:(?:[\\/]|%5c)|[^a-z]|[a-z+.-]+(?:[^a-z+.:-]|$))/i,
};

export function sanitizeHtml(html: string): string {
  return DOMPurify.sanitize(html, SANITIZE_CONFIG);
}

/**
 * Computes accurate CJK + Latin word count and estimated reading time in minutes.
 */
export function computeReadingStats(markdownBody: string): ReadingStats {
  const cleaned = markdownBody
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_~|=-]/g, ' ');

  const cjkMatches = cleaned.match(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/g);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;

  const nonCjkText = cleaned.replace(
    /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/g,
    ' ',
  );
  const latinMatches = nonCjkText.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g);
  const latinCount = latinMatches ? latinMatches.length : 0;

  const wordCount = cjkCount + latinCount;
  const charCount = markdownBody.replace(/\s/g, '').length;
  const minutesRaw = cjkCount / 320 + latinCount / 220;
  const readingTimeMinutes = wordCount === 0 ? 0 : Math.max(1, Math.ceil(minutesRaw));

  return {
    wordCount,
    charCount,
    readingTimeMinutes,
  };
}

/**
 * Fast synchronous Markdown rendering pipeline (zero eager KaTeX or Mermaid load).
 */
export function renderMarkdown(markdown: string, options: RenderOptions = {}): RenderResult {
  const frontmatter = extractFrontmatter(markdown);
  const env: RenderEnv = {
    baseDir: options.baseDir ?? '',
    showLineNumbers: options.showLineNumbers ?? true,
    hasMath: false,
    hasMermaid: false,
  };

  const tokens = mdEngine.parse(frontmatter.body, env);
  const toc = extractTocFromTokens(tokens);
  let rawHtml = mdEngine.renderer.render(tokens, mdEngine.options, env);

  if (env.baseDir) {
    rawHtml = rewriteHtmlImages(rawHtml, env.baseDir);
  }

  const html = sanitizeHtml(rawHtml);
  const stats = computeReadingStats(frontmatter.body);

  return {
    html,
    toc,
    frontmatter,
    wordCount: stats.wordCount,
    charCount: stats.charCount,
    readingTimeMinutes: stats.readingTimeMinutes,
    hasMath: env.hasMath,
    hasMermaid: env.hasMermaid,
  };
}

let mermaidSeq = 0;

/**
 * Lazily hydrates KaTeX formulas and Mermaid diagrams ONLY when matching nodes exist in the DOM.
 */
export async function hydrateLazyMedia(
  container: HTMLElement,
  theme: 'light' | 'dark',
): Promise<void> {
  const mathNodes = Array.from(container.querySelectorAll<HTMLElement>('.vellum-math'));
  const mermaidCodeNodes = Array.from(
    container.querySelectorAll<HTMLElement>('code.language-mermaid'),
  );

  const tasks: Promise<void>[] = [];

  if (mathNodes.length > 0) {
    tasks.push(
      (async () => {
        const [katexModule] = await Promise.all([
          import('katex'),
          import('katex/dist/katex.min.css'),
        ]);
        const katex = katexModule.default;

        for (const el of mathNodes) {
          if (el.dataset.katexRendered === 'true') continue;
          const tex = el.dataset.mathTex ?? el.textContent ?? '';
          const displayMode = el.dataset.mathDisplay === 'true';
          try {
            katex.render(tex, el, {
              displayMode,
              throwOnError: false,
              strict: false,
            });
            el.dataset.katexRendered = 'true';
          } catch {
            // Keep raw fallback text on parse failure
          }
        }
      })(),
    );
  }

  if (mermaidCodeNodes.length > 0) {
    tasks.push(
      (async () => {
        const mermaidModule = await import('mermaid');
        const mermaid = mermaidModule.default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          htmlLabels: false,
          flowchart: { htmlLabels: false },
          theme: theme === 'dark' ? 'dark' : 'default',
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Microsoft YaHei UI", sans-serif',
        });

        for (const codeEl of mermaidCodeNodes) {
          const wrapper = codeEl.closest<HTMLElement>('.vellum-mermaid-wrapper');
          if (!wrapper) continue;
          if (wrapper.dataset.mermaidTheme === theme && wrapper.dataset.mermaidRendered === 'true') {
            continue;
          }

          const diagramSource = wrapper.dataset.rawCode ?? codeEl.textContent ?? '';
          if (!diagramSource.trim()) continue;

          try {
            mermaidSeq += 1;
            const renderId = `vellum-mermaid-${Date.now()}-${mermaidSeq}`;
            const { svg } = await mermaid.render(renderId, diagramSource);
            let target = wrapper.querySelector<HTMLElement>('.vellum-mermaid-rendered');
            if (!target) {
              target = document.createElement('div');
              target.className = 'vellum-mermaid-rendered';
              wrapper.appendChild(target);
            }
            target.innerHTML = DOMPurify.sanitize(svg, {
              USE_PROFILES: { svg: true, svgFilters: true },
            });
            wrapper.dataset.mermaidRendered = 'true';
            wrapper.dataset.mermaidTheme = theme;
          } catch {
            // Keep source block visible if diagram syntax is invalid
            wrapper.dataset.mermaidRendered = 'false';
          }
        }
      })(),
    );
  }

  await Promise.all(tasks);
}
