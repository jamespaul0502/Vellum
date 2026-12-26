<script lang="ts">
export interface DetectedSourceLink {
  from: number;
  to: number;
  target: string;
  kind: 'markdown' | 'wiki' | 'url';
  isExternal: boolean;
}

const EXTERNAL_SCHEME_RE = /^(?:https?:|mailto:)/i;

function cleanMarkdownTarget(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('<')) {
    const closeIdx = trimmed.indexOf('>');
    if (closeIdx > 1) {
      return trimmed.slice(1, closeIdx).trim();
    }
  }
  // Strip optional title suffix: "title", 'title', or (title)
  const withoutTitle = trimmed.replace(/\s+(?:"[^"]*"|'[^']*'|\([^)]*\))\s*$/, '').trim();
  return withoutTitle;
}

function overlapsRange(ranges: DetectedSourceLink[], from: number, to: number): boolean {
  return ranges.some((r) => from < r.to && to > r.from);
}

/**
 * Extracts Markdown links `[text](target)`, Wiki-links `[[target|label]]`,
 * and bare `http(s)://` / `file:///` URLs from a single Markdown source line.
 */
export function findLinksInLine(lineText: string): DetectedSourceLink[] {
  const results: DetectedSourceLink[] = [];
  const len = lineText.length;

  // 1. Markdown links: [text](target) — skip image syntax ![alt](src)
  let idx = 0;
  while (idx < len) {
    const openBracket = lineText.indexOf('[', idx);
    if (openBracket === -1) break;

    // Skip Wiki-links `[[...]]` and image embeds `![...]`
    if (lineText[openBracket + 1] === '[') {
      idx = openBracket + 2;
      continue;
    }
    if (openBracket > 0 && lineText[openBracket - 1] === '!' && lineText[openBracket - 2] !== '\\') {
      idx = openBracket + 1;
      continue;
    }
    if (openBracket > 0 && lineText[openBracket - 1] === '\\') {
      idx = openBracket + 1;
      continue;
    }

    // Find matching closing bracket `]`
    let depth = 1;
    let closeBracket = -1;
    for (let i = openBracket + 1; i < len; i++) {
      if (lineText[i] === '\\') {
        i++;
        continue;
      }
      if (lineText[i] === '[') depth++;
      else if (lineText[i] === ']') {
        depth--;
        if (depth === 0) {
          closeBracket = i;
          break;
        }
      }
    }

    if (closeBracket === -1 || lineText[closeBracket + 1] !== '(') {
      idx = openBracket + 1;
      continue;
    }

    // Find matching closing paren `)` allowing balanced parens or `<...>`
    let parenDepth = 1;
    let inAngle = false;
    let closeParen = -1;
    for (let i = closeBracket + 2; i < len; i++) {
      const ch = lineText[i];
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === '<' && i === closeBracket + 2) {
        inAngle = true;
        continue;
      }
      if (inAngle) {
        if (ch === '>') inAngle = false;
        continue;
      }
      if (ch === '(') parenDepth++;
      else if (ch === ')') {
        parenDepth--;
        if (parenDepth === 0) {
          closeParen = i;
          break;
        }
      }
    }

    if (closeParen === -1) {
      idx = closeBracket + 1;
      continue;
    }

    const rawDest = lineText.slice(closeBracket + 2, closeParen);
    const target = cleanMarkdownTarget(rawDest);
    if (target) {
      results.push({
        from: openBracket,
        to: closeParen + 1,
        target,
        kind: 'markdown',
        isExternal: EXTERNAL_SCHEME_RE.test(target),
      });
    }
    idx = closeParen + 1;
  }

  // 2. Wiki-links: [[doc.md]] / [[docs/guide|label]] / [[doc#heading]]
  const wikiRe = /\[\[([^\[\]\n]+)\]\]/g;
  let match: RegExpExecArray | null = wikiRe.exec(lineText);
  while (match !== null) {
    const start = match.index;
    const end = start + match[0].length;
    const isEmbed = start > 0 && lineText[start - 1] === '!';
    if (!isEmbed && !overlapsRange(results, start, end)) {
      const rawInner = match[1] ?? '';
      const pipeIdx = rawInner.indexOf('|');
      const target = (pipeIdx === -1 ? rawInner : rawInner.slice(0, pipeIdx)).trim();
      if (target) {
        results.push({
          from: start,
          to: end,
          target,
          kind: 'wiki',
          isExternal: EXTERNAL_SCHEME_RE.test(target),
        });
      }
    }
    match = wikiRe.exec(lineText);
  }

  // 3. Bare URLs: https://..., http://..., file:///...
  const urlRe = /(?:https?:\/\/|file:\/\/\/)[^\s<>)"'`]+/gi;
  match = urlRe.exec(lineText);
  while (match !== null) {
    const start = match.index;
    let rawUrl = match[0];
    // Trim trailing sentence punctuation while preserving balanced parentheses
    while (rawUrl.length > 0 && /[.,;:!?]/.test(rawUrl[rawUrl.length - 1])) {
      rawUrl = rawUrl.slice(0, -1);
    }
    const end = start + rawUrl.length;
    if (rawUrl && !overlapsRange(results, start, end)) {
      results.push({
        from: start,
        to: end,
        target: rawUrl,
        kind: 'url',
        isExternal: EXTERNAL_SCHEME_RE.test(rawUrl),
      });
    }
    match = urlRe.exec(lineText);
  }

  results.sort((a, b) => a.from - b.from);
  return results;
}

export function findLinkAtOffset(lineText: string, col: number): DetectedSourceLink | null {
  const links = findLinksInLine(lineText);
  for (const link of links) {
    if (col >= link.from && col <= link.to) {
      return link;
    }
  }
  return null;
}
</script>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import {
  Compartment,
  EditorSelection,
  EditorState,
  Prec,
  RangeSetBuilder,
  StateEffect,
  StateField,
  type Extension,
} from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers as cmLineNumbers,
} from '@codemirror/view';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentLess,
  indentMore,
} from '@codemirror/commands';
import {
  HighlightStyle,
  bracketMatching,
  foldGutter,
  foldKeymap,
  foldService,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import {
  SearchQuery,
  findNext,
  findPrevious,
  highlightSelectionMatches,
  replaceAll,
  replaceNext,
  search,
  setSearchQuery,
} from '@codemirror/search';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { tags } from '@lezer/highlight';
import { ExternalLink, FileText } from 'lucide-vue-next';
import type {
  ContextMenuTarget,
  EditorFormatCommand,
  InsertTemplateOptions,
  MarkdownTemplateId,
  ReaderSettings,
  TocHeading,
} from '@/types/vellum';
import {
  ALL_TEMPLATE_DESCRIPTORS,
  alignMarkdownTable,
  buildMarkdownTemplate,
  computeDocumentStats,
  extractSourceToc,
  findMarkdownTableRange,
  isHttpUrl,
} from '@/utils/markdownTemplates';
import SourceFindReplaceBar from './SourceFindReplaceBar.vue';
import SourceMinimap from './SourceMinimap.vue';
import SourceStatusBar from './SourceStatusBar.vue';
import SlashCommandMenu from './SlashCommandMenu.vue';

const props = withDefaults(
  defineProps<{
    modelValue: string;
    resolvedTheme: 'light' | 'dark' | 'sepia';
    filePath?: string;
    baseDir?: string;
    lineNumbers?: boolean;
    wordWrap?: boolean;
    centered?: boolean;
    minimap?: boolean;
    toolbarOpen?: boolean;
  }>(),
  {
    filePath: '',
    baseDir: '',
    lineNumbers: false,
    wordWrap: true,
    centered: false,
    minimap: true,
    toolbarOpen: true,
  },
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'save'): void;
  (e: 'toc-change', headings: TocHeading[]): void;
  (e: 'active-heading-change', id: string): void;
  (e: 'contextmenu', payload: { event: MouseEvent; target: ContextMenuTarget }): void;
  (e: 'update:settings', patch: Partial<ReaderSettings>): void;
  (e: 'open-link', target: string): void;
}>();

const editorHostRef = ref<HTMLElement | null>(null);
const findBarRef = ref<InstanceType<typeof SourceFindReplaceBar> | null>(null);
const viewRef = shallowRef<EditorView | null>(null);

// Compartments for reactive reconfiguration without recreating EditorView
const themeCompartment = new Compartment();
const lineNumbersCompartment = new Compartment();
const wordWrapCompartment = new Compartment();
const layoutCompartment = new Compartment();

// Jump highlight flash effect/field
const setFlashLineEffect = StateEffect.define<number | null>();
const flashLineField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decorations, tr) {
    let next = decorations.map(tr.changes);
    for (const effect of tr.effects) {
      if (effect.is(setFlashLineEffect)) {
        if (effect.value === null) {
          next = Decoration.none;
        } else if (effect.value >= 1 && effect.value <= tr.state.doc.lines) {
          const line = tr.state.doc.line(effect.value);
          next = Decoration.set([
            Decoration.line({ class: 'cm-vellum-jump-flash' }).range(line.from),
          ]);
        }
      }
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

// Status bar & scroll state
const docText = ref(props.modelValue);
const cursorLine = ref(1);
const cursorColumn = ref(1);
const selectionLength = ref(0);
const scrollTop = ref(0);
const scrollHeight = ref(1);
const clientHeight = ref(1);
const tocHeadings = ref<TocHeading[]>([]);
const activeHeadingId = ref('');

// Modifier key state for link underline + pointer cursor
const modKeyHeld = ref(false);
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);

// Hover link tooltip state
const linkTooltip = ref<{
  visible: boolean;
  target: string;
  isExternal: boolean;
  x: number;
  y: number;
}>({
  visible: false,
  target: '',
  isExternal: false,
  x: 0,
  y: 0,
});
let linkTooltipHideTimer: ReturnType<typeof setTimeout> | null = null;
let pointerInsideTooltip: boolean = false;

// Find & Replace state
const findVisible = ref(false);
const findShowReplace = ref(false);
const findQuery = ref('');
const findReplaceText = ref('');
const findCaseSensitive = ref(false);
const findWholeWord = ref(false);
const findRegexp = ref(false);
const findMatchIndex = ref(0);
const findMatchCount = ref(0);
const findInvalidRegex = ref(false);

// Slash Command state
const slashVisible = ref(false);
const slashQuery = ref('');
const slashRange = ref<{ from: number; to: number }>({ from: 0, to: 0 });
const slashCoords = ref<{ x: number; y: number }>({ x: 80, y: 120 });
const slashActiveIndex = ref(0);

const filteredSlashItems = computed(() => {
  const q = slashQuery.value.trim().toLowerCase();
  if (!q) return ALL_TEMPLATE_DESCRIPTORS;
  return ALL_TEMPLATE_DESCRIPTORS.filter((item) => {
    if (item.id.toLowerCase().includes(q)) return true;
    if (item.label.toLowerCase().includes(q)) return true;
    if (item.description.toLowerCase().includes(q)) return true;
    return item.keywords.some((kw) => kw.toLowerCase().includes(q));
  });
});

const docStats = computed(() => computeDocumentStats(docText.value));

let isSyncingFromProp = false;
let tocDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let flashClearTimer: ReturnType<typeof setTimeout> | null = null;

// ============================================================================
// Themes & Syntax Highlighting (Dark / Light / Sepia)
// ============================================================================

function buildThemeExtension(theme: 'light' | 'dark' | 'sepia'): Extension {
  if (theme === 'dark') {
    const darkHighlight = HighlightStyle.define([
      {
        tag: tags.heading1,
        color: '#e5a07b',
        fontWeight: '600',
        fontSize: '1.35em',
        lineHeight: '1.35',
      },
      {
        tag: tags.heading2,
        color: '#e8b882',
        fontWeight: '600',
        fontSize: '1.2em',
        lineHeight: '1.4',
      },
      {
        tag: tags.heading3,
        color: '#ebd09e',
        fontWeight: '600',
        fontSize: '1.08em',
      },
      {
        tag: [tags.heading4, tags.heading5, tags.heading6, tags.heading],
        color: '#d9b89c',
        fontWeight: '600',
      },
      { tag: tags.strong, color: '#e8c28a', fontWeight: '600' },
      { tag: tags.emphasis, color: '#dce0e8', fontStyle: 'italic' },
      { tag: tags.strikethrough, color: '#7f8794', textDecoration: 'line-through' },
      {
        tag: tags.monospace,
        color: '#c9d8ff',
        backgroundColor: 'rgba(255, 255, 255, 0.06)',
        borderRadius: '4px',
        padding: '0.06em 0.28em',
      },
      { tag: [tags.link, tags.url], color: '#58a6ff' },
      { tag: tags.quote, color: '#9da5b4', fontStyle: 'italic' },
      { tag: tags.list, color: '#9ca3af' },
      { tag: tags.contentSeparator, color: '#585e6b' },
      { tag: [tags.processingInstruction, tags.meta], color: '#778091' },
      { tag: tags.comment, color: '#6e7685', fontStyle: 'italic' },
      { tag: [tags.keyword, tags.operatorKeyword], color: '#c678dd' },
      { tag: [tags.string, tags.special(tags.string)], color: '#98c379' },
      { tag: [tags.number, tags.bool, tags.atom], color: '#d19a66' },
      { tag: [tags.function(tags.variableName), tags.labelName], color: '#61afef' },
      { tag: [tags.typeName, tags.className], color: '#e5c07b' },
      { tag: [tags.propertyName, tags.attributeName], color: '#e06c75' },
      { tag: tags.tagName, color: '#e06c75' },
      { tag: tags.operator, color: '#56b6c2' },
    ]);

    const darkEditorTheme = EditorView.theme(
      {
        '&': {
          backgroundColor: '#1b1c1f',
          color: '#d8dce4',
          '--source-indent-guide': 'rgba(255, 255, 255, 0.08)',
          '--source-fold-color': '#7f8794',
          '--source-fold-active': '#e5a07b',
        },
        '.cm-content': {
          caretColor: '#e5a07b',
        },
        '.cm-cursor, .cm-dropCursor': {
          borderLeftColor: '#e5a07b',
          borderLeftWidth: '2px',
        },
        '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
          {
            backgroundColor: 'rgba(41, 151, 255, 0.28)',
          },
        '.cm-activeLine': {
          backgroundColor: 'rgba(255, 255, 255, 0.045)',
          borderRadius: '4px',
        },
        '.cm-gutters': {
          backgroundColor: '#1b1c1f',
          color: '#636976',
          borderRight: 'none',
        },
        '.cm-activeLineGutter': {
          backgroundColor: 'transparent',
          color: '#a9b1be',
        },
        '.cm-selectionMatch': {
          backgroundColor: 'rgba(229, 160, 123, 0.18)',
          borderRadius: '3px',
        },
        '.cm-searchMatch': {
          backgroundColor: 'rgba(255, 214, 10, 0.28)',
          borderRadius: '3px',
        },
        '.cm-searchMatch.cm-searchMatch-selected': {
          backgroundColor: 'rgba(255, 159, 10, 0.72)',
          color: '#141416',
        },
        '.cm-foldPlaceholder': {
          backgroundColor: 'rgba(255, 255, 255, 0.08)',
          border: '1px solid rgba(255, 255, 255, 0.14)',
          color: '#a9b1be',
          borderRadius: '5px',
          padding: '0 6px',
          margin: '0 4px',
        },
      },
      { dark: true },
    );

    return [darkEditorTheme, syntaxHighlighting(darkHighlight)];
  }

  if (theme === 'sepia') {
    const sepiaHighlight = HighlightStyle.define([
      {
        tag: tags.heading1,
        color: '#8c4a1c',
        fontWeight: '600',
        fontSize: '1.35em',
        lineHeight: '1.35',
      },
      {
        tag: tags.heading2,
        color: '#a35d28',
        fontWeight: '600',
        fontSize: '1.2em',
        lineHeight: '1.4',
      },
      {
        tag: tags.heading3,
        color: '#7d4e24',
        fontWeight: '600',
        fontSize: '1.08em',
      },
      {
        tag: [tags.heading4, tags.heading5, tags.heading6, tags.heading],
        color: '#6e4320',
        fontWeight: '600',
      },
      { tag: tags.strong, color: '#2b2520', fontWeight: '600' },
      { tag: tags.emphasis, color: '#3f362e', fontStyle: 'italic' },
      { tag: tags.strikethrough, color: '#8a7e71', textDecoration: 'line-through' },
      {
        tag: tags.monospace,
        color: '#8c3d2b',
        backgroundColor: 'rgba(94, 72, 48, 0.09)',
        borderRadius: '4px',
        padding: '0.06em 0.28em',
      },
      { tag: [tags.link, tags.url], color: '#704620' },
      { tag: tags.quote, color: '#685d52', fontStyle: 'italic' },
      { tag: tags.list, color: '#8a7e71' },
      { tag: tags.contentSeparator, color: '#bfb09c' },
      { tag: [tags.processingInstruction, tags.meta], color: '#948678' },
      { tag: tags.comment, color: '#8a7e71', fontStyle: 'italic' },
      { tag: [tags.keyword, tags.operatorKeyword], color: '#8b3a62' },
      { tag: [tags.string, tags.special(tags.string)], color: '#9b3d26' },
      { tag: [tags.number, tags.bool, tags.atom], color: '#5b4b8a' },
      { tag: [tags.function(tags.variableName), tags.labelName], color: '#2f5d8a' },
      { tag: [tags.typeName, tags.className], color: '#2f6b5f' },
      { tag: [tags.propertyName, tags.attributeName], color: '#7d4e24' },
    ]);

    const sepiaEditorTheme = EditorView.theme({
      '&': {
        backgroundColor: 'var(--vellum-bg, #f7f2e7)',
        color: '#2b2520',
        '--source-indent-guide': 'rgba(94, 72, 48, 0.12)',
        '--source-fold-color': '#8a7e71',
        '--source-fold-active': '#8c4a1c',
      },
      '.cm-content': {
        caretColor: '#8c5a2b',
      },
      '.cm-cursor, .cm-dropCursor': {
        borderLeftColor: '#8c5a2b',
        borderLeftWidth: '2px',
      },
      '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
        {
          backgroundColor: 'rgba(140, 90, 43, 0.22)',
        },
      '.cm-activeLine': {
        backgroundColor: 'rgba(140, 90, 43, 0.055)',
        borderRadius: '4px',
      },
      '.cm-gutters': {
        backgroundColor: 'var(--vellum-bg, #f7f2e7)',
        color: '#9c8f80',
        borderRight: 'none',
      },
      '.cm-activeLineGutter': {
        backgroundColor: 'transparent',
        color: '#5d5043',
      },
      '.cm-selectionMatch': {
        backgroundColor: 'rgba(140, 90, 43, 0.14)',
        borderRadius: '3px',
      },
      '.cm-searchMatch': {
        backgroundColor: 'rgba(226, 173, 46, 0.36)',
        borderRadius: '3px',
      },
      '.cm-searchMatch.cm-searchMatch-selected': {
        backgroundColor: 'rgba(212, 120, 26, 0.65)',
        color: '#ffffff',
      },
      '.cm-foldPlaceholder': {
        backgroundColor: 'rgba(94, 72, 48, 0.09)',
        border: '1px solid rgba(94, 72, 48, 0.16)',
        color: '#685d52',
        borderRadius: '5px',
        padding: '0 6px',
        margin: '0 4px',
      },
    });

    return [sepiaEditorTheme, syntaxHighlighting(sepiaHighlight)];
  }

  // Light theme (default)
  const lightHighlight = HighlightStyle.define([
    {
      tag: tags.heading1,
      color: '#0055b3',
      fontWeight: '600',
      fontSize: '1.35em',
      lineHeight: '1.35',
    },
    {
      tag: tags.heading2,
      color: '#0b63c5',
      fontWeight: '600',
      fontSize: '1.2em',
      lineHeight: '1.4',
    },
    {
      tag: tags.heading3,
      color: '#b45309',
      fontWeight: '600',
      fontSize: '1.08em',
    },
    {
      tag: [tags.heading4, tags.heading5, tags.heading6, tags.heading],
      color: '#92400e',
      fontWeight: '600',
    },
    { tag: tags.strong, color: '#1d1d1f', fontWeight: '600' },
    { tag: tags.emphasis, color: '#3a3a3c', fontStyle: 'italic' },
    { tag: tags.strikethrough, color: '#86868b', textDecoration: 'line-through' },
    {
      tag: tags.monospace,
      color: '#b8336a',
      backgroundColor: 'rgba(29, 29, 31, 0.055)',
      borderRadius: '4px',
      padding: '0.06em 0.28em',
    },
    { tag: [tags.link, tags.url], color: '#0066cc' },
    { tag: tags.quote, color: '#6e6e73', fontStyle: 'italic' },
    { tag: tags.list, color: '#6e6e73' },
    { tag: tags.contentSeparator, color: '#c7c7cc' },
    { tag: [tags.processingInstruction, tags.meta], color: '#8e8e93' },
    { tag: tags.comment, color: '#6e6e73', fontStyle: 'italic' },
    { tag: [tags.keyword, tags.operatorKeyword], color: '#9b2393' },
    { tag: [tags.string, tags.special(tags.string)], color: '#c41a16' },
    { tag: [tags.number, tags.bool, tags.atom], color: '#1c00cf' },
    { tag: [tags.function(tags.variableName), tags.labelName], color: '#0066cc' },
    { tag: [tags.typeName, tags.className], color: '#326d74' },
    { tag: [tags.propertyName, tags.attributeName], color: '#643820' },
  ]);

  const lightEditorTheme = EditorView.theme({
    '&': {
      backgroundColor: 'var(--vellum-bg, #ffffff)',
      color: '#1d1d1f',
      '--source-indent-guide': 'rgba(29, 29, 31, 0.085)',
      '--source-fold-color': '#86868b',
      '--source-fold-active': '#0066cc',
    },
    '.cm-content': {
      caretColor: '#0066cc',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: '#0066cc',
      borderLeftWidth: '2px',
    },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
      {
        backgroundColor: 'rgba(0, 102, 204, 0.18)',
      },
    '.cm-activeLine': {
      backgroundColor: 'rgba(0, 102, 204, 0.045)',
      borderRadius: '4px',
    },
    '.cm-gutters': {
      backgroundColor: 'var(--vellum-bg, #ffffff)',
      color: '#a1a1a6',
      borderRight: 'none',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'transparent',
      color: '#515154',
    },
    '.cm-selectionMatch': {
      backgroundColor: 'rgba(0, 102, 204, 0.12)',
      borderRadius: '3px',
    },
    '.cm-searchMatch': {
      backgroundColor: 'rgba(255, 204, 0, 0.38)',
      borderRadius: '3px',
    },
    '.cm-searchMatch.cm-searchMatch-selected': {
      backgroundColor: 'rgba(255, 149, 0, 0.72)',
      color: '#1d1d1f',
    },
    '.cm-foldPlaceholder': {
      backgroundColor: 'rgba(29, 29, 31, 0.06)',
      border: '1px solid rgba(29, 29, 31, 0.12)',
      color: '#6e6e73',
      borderRadius: '5px',
      padding: '0 6px',
      margin: '0 4px',
    },
  });

  return [lightEditorTheme, syntaxHighlighting(lightHighlight)];
}

function buildLayoutExtension(centered: boolean, toolbarOpen: boolean): Extension {
  const topPadding = toolbarOpen ? '60px' : '28px';
  return EditorView.theme({
    '&': {
      height: '100%',
      fontSize: 'var(--vellum-font-size, 15px)',
    },
    '.cm-scroller': {
      fontFamily: 'var(--font-mono-reader), var(--font-text)',
      lineHeight: 'var(--vellum-line-height, 1.72)',
      overflow: 'auto',
    },
    '.cm-content': {
      padding: `${topPadding} 28px 140px 20px`,
      maxWidth: centered ? 'var(--vellum-max-width, 780px)' : 'none',
      marginLeft: centered ? 'auto' : '0',
      marginRight: centered ? 'auto' : '0',
      width: centered ? '100%' : 'auto',
      boxSizing: 'border-box',
    },
    '.cm-gutters': {
      paddingTop: topPadding,
      paddingLeft: '8px',
    },
  });
}

// ============================================================================
// Indentation Guides & Hyperlink Decorations
// ============================================================================

const indentGuideMark = Decoration.mark({ class: 'cm-vellum-indent-guide' });
const linkHighlightMark = Decoration.mark({ class: 'cm-vellum-link' });

function buildVisualDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const seenLines = new Set<number>();
  const items: Array<{ from: number; to: number; deco: Decoration }> = [];

  for (const { from, to } of view.visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = view.state.doc.lineAt(pos);
      if (!seenLines.has(line.number)) {
        seenLines.add(line.number);
        const text = line.text;

        // 1. Subtle leading indentation guides (2 spaces or tab)
        const leadingMatch = /^([ \t]+)/.exec(text);
        if (leadingMatch && text.trim().length > 0) {
          const ws = leadingMatch[1];
          let offset = 0;
          while (offset < ws.length) {
            if (ws[offset] === '\t') {
              items.push({
                from: line.from + offset,
                to: line.from + offset + 1,
                deco: indentGuideMark,
              });
              offset += 1;
            } else if (ws[offset] === ' ' && ws[offset + 1] === ' ') {
              items.push({
                from: line.from + offset,
                to: line.from + offset + 2,
                deco: indentGuideMark,
              });
              offset += 2;
            } else {
              offset += 1;
            }
          }
        }

        // 2. Link highlights for Markdown links, Wiki-links, and bare URLs
        const links = findLinksInLine(text);
        for (const link of links) {
          items.push({
            from: line.from + link.from,
            to: line.from + link.to,
            deco: linkHighlightMark,
          });
        }
      }
      if (line.to >= to) break;
      pos = line.to + 1;
    }
  }

  items.sort((a, b) => a.from - b.from || a.to - b.to);
  for (const item of items) {
    if (item.from < item.to) {
      builder.add(item.from, item.to, item.deco);
    }
  }
  return builder.finish();
}

const visualDecorationsPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildVisualDecorations(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = buildVisualDecorations(update.view);
      }
    }
  },
  {
    decorations: (v) => v.decorations,
  },
);

// ============================================================================
// Markdown Heading & Fenced Code Block Folding Service
// ============================================================================

const markdownFoldService = foldService.of((state, lineStart, lineEnd) => {
  const doc = state.doc;
  const startLine = doc.lineAt(lineStart);
  const text = startLine.text;

  // Check if line is inside an already-open fenced code block
  let inFence = false;
  let openFenceChar = '';
  let openFenceLen = 0;
  for (let ln = 1; ln < startLine.number; ln++) {
    const t = doc.line(ln).text.trimStart();
    const m = /^(`{3,}|~{3,})/.exec(t);
    if (m) {
      const ch = m[1][0];
      const len = m[1].length;
      if (!inFence) {
        inFence = true;
        openFenceChar = ch;
        openFenceLen = len;
      } else if (ch === openFenceChar && len >= openFenceLen && t.slice(len).trim() === '') {
        inFence = false;
      }
    }
  }

  if (inFence) return null;

  // 1. Fenced code block fold
  const fenceStart = /^(`{3,}|~{3,})/.exec(text.trimStart());
  if (fenceStart) {
    const ch = fenceStart[1][0];
    const len = fenceStart[1].length;
    for (let ln = startLine.number + 1; ln <= doc.lines; ln++) {
      const t = doc.line(ln).text.trimStart();
      const closeMatch = /^(`{3,}|~{3,})\s*$/.exec(t);
      if (closeMatch && closeMatch[1][0] === ch && closeMatch[1].length >= len) {
        return { from: lineEnd, to: doc.line(ln).to };
      }
    }
    return null;
  }

  // 2. ATX Heading section fold
  const headingMatch = /^(#{1,6})\s+\S/.exec(text);
  if (headingMatch) {
    const level = headingMatch[1].length;
    let endLineNum = doc.lines;
    let scanningFence = false;
    let scanChar = '';
    let scanLen = 0;

    for (let ln = startLine.number + 1; ln <= doc.lines; ln++) {
      const t = doc.line(ln).text;
      const trimmed = t.trimStart();
      const fm = /^(`{3,}|~{3,})/.exec(trimmed);
      if (fm) {
        if (!scanningFence) {
          scanningFence = true;
          scanChar = fm[1][0];
          scanLen = fm[1].length;
        } else if (
          fm[1][0] === scanChar &&
          fm[1].length >= scanLen &&
          trimmed.slice(fm[1].length).trim() === ''
        ) {
          scanningFence = false;
        }
        continue;
      }
      if (scanningFence) continue;

      const nextHeading = /^(#{1,6})\s+\S/.exec(t);
      if (nextHeading && nextHeading[1].length <= level) {
        endLineNum = ln - 1;
        break;
      }
    }

    // Trim trailing blank lines from folded section
    while (endLineNum > startLine.number && doc.line(endLineNum).text.trim() === '') {
      endLineNum--;
    }

    if (endLineNum > startLine.number) {
      return { from: lineEnd, to: doc.line(endLineNum).to };
    }
  }

  return null;
});

function createFoldMarker(open: boolean): HTMLElement {
  const el = document.createElement('span');
  el.className = `cm-vellum-fold-marker ${open ? 'is-open' : 'is-folded'}`;
  el.setAttribute('aria-label', open ? '折叠区块' : '展开区块');
  el.innerHTML = open
    ? '<svg width="11" height="11" viewBox="0 0 16 16" fill="none"><path d="M4.5 6.25L8 9.75L11.5 6.25" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    : '<svg width="11" height="11" viewBox="0 0 16 16" fill="none"><path d="M6.25 4.5L9.75 8L6.25 11.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  return el;
}

// ============================================================================
// TOC & Active Heading Sync
// ============================================================================

function syncActiveHeading(lineNum?: number) {
  const headings = tocHeadings.value;
  if (headings.length === 0) {
    if (activeHeadingId.value !== '') {
      activeHeadingId.value = '';
      emit('active-heading-change', '');
    }
    return;
  }

  const targetLine = lineNum ?? cursorLine.value;
  let currentId = headings[0].id;
  for (const h of headings) {
    if ((h.line ?? 1) <= targetLine) {
      currentId = h.id;
    } else {
      break;
    }
  }
  if (currentId !== activeHeadingId.value) {
    activeHeadingId.value = currentId;
    emit('active-heading-change', currentId);
  }
}

function updateTocNow(text: string) {
  const nextHeadings = extractSourceToc(text);
  tocHeadings.value = nextHeadings;
  emit('toc-change', nextHeadings);
  syncActiveHeading();
}

function scheduleTocUpdate(text: string) {
  if (tocDebounceTimer) clearTimeout(tocDebounceTimer);
  tocDebounceTimer = setTimeout(() => {
    tocDebounceTimer = null;
    updateTocNow(text);
  }, 150);
}

// ============================================================================
// Slash Command Menu Logic
// ============================================================================

function closeSlashMenu() {
  slashVisible.value = false;
  slashQuery.value = '';
  slashActiveIndex.value = 0;
}

function updateSlashMenuFromState(view: EditorView) {
  const sel = view.state.selection.main;
  if (!sel.empty) {
    if (slashVisible.value) closeSlashMenu();
    return;
  }

  const line = view.state.doc.lineAt(sel.head);
  const textBefore = view.state.sliceDoc(line.from, sel.head);
  const textAfter = view.state.sliceDoc(sel.head, line.to);

  // Trigger only when `/` starts the line (optionally after whitespace) and nothing follows
  const match = /^(\s*)\/([^\s/]*)$/.exec(textBefore);
  if (!match || textAfter.trim().length > 0) {
    if (slashVisible.value) closeSlashMenu();
    return;
  }

  const slashPos = line.from + match[1].length;
  slashRange.value = { from: slashPos, to: sel.head };
  slashQuery.value = match[2] ?? '';
  slashActiveIndex.value = 0;

  let coords: { left: number; bottom: number } | null = null;
  try {
    coords = view.coordsAtPos(sel.head);
  } catch {
    coords = null;
  }
  if (coords) {
    slashCoords.value = { x: coords.left, y: coords.bottom };
  } else {
    const rect = editorHostRef.value?.getBoundingClientRect();
    slashCoords.value = {
      x: (rect?.left ?? 40) + 28,
      y: (rect?.top ?? 80) + 64,
    };
  }
  slashVisible.value = true;
}

function selectSlashCommand(id: MarkdownTemplateId) {
  const view = viewRef.value;
  if (!view) return;
  const { from, to } = slashRange.value;
  const res = buildMarkdownTemplate(id);

  closeSlashMenu();
  view.dispatch({
    changes: { from, to, insert: res.text },
    selection: EditorSelection.range(from + res.selectFrom, from + res.selectTo),
    scrollIntoView: true,
  });
  view.focus();
}

// ============================================================================
// Smart List Continuation & Indentation
// ============================================================================

function handleSmartEnter(view: EditorView): boolean {
  if (slashVisible.value) {
    const item = filteredSlashItems.value[slashActiveIndex.value];
    if (item) {
      selectSlashCommand(item.id);
      return true;
    }
    closeSlashMenu();
  }

  const sel = view.state.selection.main;
  if (!sel.empty || view.state.selection.ranges.length > 1) {
    return false;
  }

  const line = view.state.doc.lineAt(sel.head);
  const beforeCursor = view.state.sliceDoc(line.from, sel.head);
  const afterCursor = view.state.sliceDoc(sel.head, line.to);

  // 1. Task list: `- [ ] `, `* [x] `
  const taskMatch = /^(\s*)([-*+])\s+\[([ xX])\]\s?(.*)$/.exec(beforeCursor);
  if (taskMatch) {
    const [, indent, marker, , content] = taskMatch;
    if (content.trim() === '' && afterCursor.trim() === '') {
      view.dispatch({
        changes: { from: line.from, to: line.to, insert: '' },
        selection: EditorSelection.cursor(line.from),
      });
      return true;
    }
    const insert = `\n${indent}${marker} [ ] `;
    view.dispatch({
      changes: { from: sel.from, to: sel.to, insert },
      selection: EditorSelection.cursor(sel.from + insert.length),
      scrollIntoView: true,
    });
    return true;
  }

  // 2. Unordered list: `- `, `* `, `+ `
  const ulMatch = /^(\s*)([-*+])\s(.*)$/.exec(beforeCursor);
  if (ulMatch) {
    const [, indent, marker, content] = ulMatch;
    if (content.trim() === '' && afterCursor.trim() === '') {
      view.dispatch({
        changes: { from: line.from, to: line.to, insert: '' },
        selection: EditorSelection.cursor(line.from),
      });
      return true;
    }
    const insert = `\n${indent}${marker} `;
    view.dispatch({
      changes: { from: sel.from, to: sel.to, insert },
      selection: EditorSelection.cursor(sel.from + insert.length),
      scrollIntoView: true,
    });
    return true;
  }

  // 3. Ordered list: `1. `, `2) `
  const olMatch = /^(\s*)(\d+)([.)])\s(.*)$/.exec(beforeCursor);
  if (olMatch) {
    const [, indent, numStr, delim, content] = olMatch;
    if (content.trim() === '' && afterCursor.trim() === '') {
      view.dispatch({
        changes: { from: line.from, to: line.to, insert: '' },
        selection: EditorSelection.cursor(line.from),
      });
      return true;
    }
    const nextNum = Number(numStr) + 1;
    const insert = `\n${indent}${nextNum}${delim} `;
    view.dispatch({
      changes: { from: sel.from, to: sel.to, insert },
      selection: EditorSelection.cursor(sel.from + insert.length),
      scrollIntoView: true,
    });
    return true;
  }

  // 4. Blockquote: `> `
  const quoteMatch = /^(\s*(?:>\s*)+)(.*)$/.exec(beforeCursor);
  if (quoteMatch) {
    const [, rawPrefix, content] = quoteMatch;
    if (content.trim() === '' && afterCursor.trim() === '') {
      view.dispatch({
        changes: { from: line.from, to: line.to, insert: '' },
        selection: EditorSelection.cursor(line.from),
      });
      return true;
    }
    const prefix = rawPrefix.endsWith(' ') ? rawPrefix : `${rawPrefix} `;
    const insert = `\n${prefix}`;
    view.dispatch({
      changes: { from: sel.from, to: sel.to, insert },
      selection: EditorSelection.cursor(sel.from + insert.length),
      scrollIntoView: true,
    });
    return true;
  }

  return false;
}

function handleSmartTab(view: EditorView): boolean {
  if (slashVisible.value) {
    const item = filteredSlashItems.value[slashActiveIndex.value];
    if (item) {
      selectSlashCommand(item.id);
      return true;
    }
  }

  const sel = view.state.selection.main;
  const startLine = view.state.doc.lineAt(sel.from);
  const endLine = view.state.doc.lineAt(sel.to);
  const isListLine = /^\s*(?:[-*+]|\d+[.)]|>)\s/.test(startLine.text);

  if (startLine.number !== endLine.number || isListLine) {
    const changes: Array<{ from: number; to: number; insert: string }> = [];
    for (let ln = startLine.number; ln <= endLine.number; ln++) {
      const line = view.state.doc.line(ln);
      changes.push({ from: line.from, to: line.from, insert: '  ' });
    }
    view.dispatch({ changes });
    return true;
  }

  return indentMore(view);
}

function handleSmartShiftTab(view: EditorView): boolean {
  const sel = view.state.selection.main;
  const startLine = view.state.doc.lineAt(sel.from);
  const endLine = view.state.doc.lineAt(sel.to);

  const changes: Array<{ from: number; to: number; insert: string }> = [];
  for (let ln = startLine.number; ln <= endLine.number; ln++) {
    const line = view.state.doc.line(ln);
    if (line.text.startsWith('  ')) {
      changes.push({ from: line.from, to: line.from + 2, insert: '' });
    } else if (line.text.startsWith('\t') || line.text.startsWith(' ')) {
      changes.push({ from: line.from, to: line.from + 1, insert: '' });
    }
  }

  if (changes.length > 0) {
    view.dispatch({ changes });
    return true;
  }
  return indentLess(view);
}

// ============================================================================
// Formatting Commands, Templates & Table Alignment
// ============================================================================

function toggleInlineWrap(view: EditorView, marker: string) {
  const sel = view.state.selection.main;
  const markerLen = marker.length;

  if (sel.empty) {
    const docLen = view.state.doc.length;
    const before = sel.from >= markerLen ? view.state.sliceDoc(sel.from - markerLen, sel.from) : '';
    const after = sel.to + markerLen <= docLen ? view.state.sliceDoc(sel.to, sel.to + markerLen) : '';
    if (before === marker && after === marker) {
      view.dispatch({
        changes: { from: sel.from - markerLen, to: sel.to + markerLen, insert: '' },
        selection: EditorSelection.cursor(sel.from - markerLen),
      });
      return;
    }
    view.dispatch({
      changes: { from: sel.from, to: sel.to, insert: `${marker}${marker}` },
      selection: EditorSelection.cursor(sel.from + markerLen),
    });
    return;
  }

  const selectedText = view.state.sliceDoc(sel.from, sel.to);
  // Case 1: Selection itself includes markers (`**foo**`)
  if (
    selectedText.length >= markerLen * 2 &&
    selectedText.startsWith(marker) &&
    selectedText.endsWith(marker)
  ) {
    const inner = selectedText.slice(markerLen, selectedText.length - markerLen);
    view.dispatch({
      changes: { from: sel.from, to: sel.to, insert: inner },
      selection: EditorSelection.range(sel.from, sel.from + inner.length),
    });
    return;
  }

  // Case 2: Markers sit immediately outside the selection
  const docLen = view.state.doc.length;
  const before = sel.from >= markerLen ? view.state.sliceDoc(sel.from - markerLen, sel.from) : '';
  const after = sel.to + markerLen <= docLen ? view.state.sliceDoc(sel.to, sel.to + markerLen) : '';
  if (before === marker && after === marker) {
    view.dispatch({
      changes: [
        { from: sel.from - markerLen, to: sel.from, insert: '' },
        { from: sel.to, to: sel.to + markerLen, insert: '' },
      ],
      selection: EditorSelection.range(sel.from - markerLen, sel.to - markerLen),
    });
    return;
  }

  // Case 3: Wrap selection
  const wrapped = `${marker}${selectedText}${marker}`;
  view.dispatch({
    changes: { from: sel.from, to: sel.to, insert: wrapped },
    selection: EditorSelection.range(sel.from + markerLen, sel.from + markerLen + selectedText.length),
  });
}

function toggleHeadingPrefix(view: EditorView, level: 1 | 2 | 3) {
  const prefix = `${'#'.repeat(level)} `;
  const sel = view.state.selection.main;
  const startLine = view.state.doc.lineAt(sel.from);
  const endLine = view.state.doc.lineAt(sel.to);
  const changes: Array<{ from: number; to: number; insert: string }> = [];

  for (let ln = startLine.number; ln <= endLine.number; ln++) {
    const line = view.state.doc.line(ln);
    const existing = /^(#{1,6})\s+/.exec(line.text);
    if (existing) {
      if (existing[1].length === level) {
        changes.push({ from: line.from, to: line.from + existing[0].length, insert: '' });
      } else {
        changes.push({ from: line.from, to: line.from + existing[0].length, insert: prefix });
      }
    } else {
      changes.push({ from: line.from, to: line.from, insert: prefix });
    }
  }

  view.dispatch({ changes });
}

function toggleLinePrefix(view: EditorView, prefix: string, matchRe: RegExp) {
  const sel = view.state.selection.main;
  const startLine = view.state.doc.lineAt(sel.from);
  const endLine = view.state.doc.lineAt(sel.to);

  let allMatched = true;
  for (let ln = startLine.number; ln <= endLine.number; ln++) {
    const line = view.state.doc.line(ln);
    if (!matchRe.test(line.text)) {
      allMatched = false;
      break;
    }
  }

  const changes: Array<{ from: number; to: number; insert: string }> = [];
  for (let ln = startLine.number; ln <= endLine.number; ln++) {
    const line = view.state.doc.line(ln);
    if (allMatched) {
      const m = matchRe.exec(line.text);
      if (m) {
        changes.push({ from: line.from, to: line.from + m[0].length, insert: '' });
      }
    } else {
      changes.push({ from: line.from, to: line.from, insert: prefix });
    }
  }

  view.dispatch({ changes });
}

function toggleOrderedList(view: EditorView) {
  const sel = view.state.selection.main;
  const startLine = view.state.doc.lineAt(sel.from);
  const endLine = view.state.doc.lineAt(sel.to);
  const olRe = /^\s*\d+[.)]\s+/;

  let allMatched = true;
  for (let ln = startLine.number; ln <= endLine.number; ln++) {
    if (!olRe.test(view.state.doc.line(ln).text)) {
      allMatched = false;
      break;
    }
  }

  const changes: Array<{ from: number; to: number; insert: string }> = [];
  let seq = 1;
  for (let ln = startLine.number; ln <= endLine.number; ln++) {
    const line = view.state.doc.line(ln);
    if (allMatched) {
      const m = olRe.exec(line.text);
      if (m) {
        changes.push({ from: line.from, to: line.from + m[0].length, insert: '' });
      }
    } else {
      changes.push({ from: line.from, to: line.from, insert: `${seq}. ` });
      seq++;
    }
  }

  view.dispatch({ changes });
}

function applyFormat(cmd: EditorFormatCommand) {
  const view = viewRef.value;
  if (!view) return;

  switch (cmd) {
    case 'bold':
      toggleInlineWrap(view, '**');
      break;
    case 'italic':
      toggleInlineWrap(view, '*');
      break;
    case 'strikethrough':
      toggleInlineWrap(view, '~~');
      break;
    case 'inline-code':
      toggleInlineWrap(view, '`');
      break;
    case 'heading-1':
      toggleHeadingPrefix(view, 1);
      break;
    case 'heading-2':
      toggleHeadingPrefix(view, 2);
      break;
    case 'heading-3':
      toggleHeadingPrefix(view, 3);
      break;
    case 'blockquote':
      toggleLinePrefix(view, '> ', /^>\s?/);
      break;
    case 'bullet-list':
      toggleLinePrefix(view, '- ', /^[-*+]\s+/);
      break;
    case 'task-list':
      toggleLinePrefix(view, '- [ ] ', /^[-*+]\s+\[[ xX]\]\s+/);
      break;
    case 'ordered-list':
      toggleOrderedList(view);
      break;
    case 'link': {
      const sel = view.state.selection.main;
      if (!sel.empty) {
        const selected = view.state.sliceDoc(sel.from, sel.to);
        if (isHttpUrl(selected.trim())) {
          const text = `[链接文字](${selected.trim()})`;
          view.dispatch({
            changes: { from: sel.from, to: sel.to, insert: text },
            selection: EditorSelection.range(sel.from + 1, sel.from + 5),
          });
        } else {
          const text = `[${selected}](https://)`;
          const urlStart = sel.from + selected.length + 3;
          view.dispatch({
            changes: { from: sel.from, to: sel.to, insert: text },
            selection: EditorSelection.range(urlStart, urlStart + 8),
          });
        }
      } else {
        insertTemplate('link');
        return;
      }
      break;
    }
    case 'image': {
      const sel = view.state.selection.main;
      if (!sel.empty) {
        const selected = view.state.sliceDoc(sel.from, sel.to);
        const text = `![${selected}](https://)`;
        const urlStart = sel.from + selected.length + 4;
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert: text },
          selection: EditorSelection.range(urlStart, urlStart + 8),
        });
      } else {
        insertTemplate('image');
        return;
      }
      break;
    }
    case 'align-table':
      alignTable();
      break;
  }

  view.focus();
}

const INLINE_TEMPLATES = new Set<MarkdownTemplateId>(['link', 'image', 'footnote']);

function insertTemplate(id: MarkdownTemplateId, options?: InsertTemplateOptions) {
  const view = viewRef.value;
  if (!view) return;

  const res = buildMarkdownTemplate(id, options);
  const sel = view.state.selection.main;
  let insertPos = sel.from;
  let insertEnd = sel.to;
  let prefix = '';
  let suffix = '';

  if (id === 'frontmatter' && !view.state.doc.toString().startsWith('---\n')) {
    insertPos = 0;
    insertEnd = 0;
    suffix = view.state.doc.length > 0 ? '\n\n' : '';
  } else if (!INLINE_TEMPLATES.has(id)) {
    const line = view.state.doc.lineAt(sel.from);
    const beforeOnLine = view.state.sliceDoc(line.from, sel.from);
    if (beforeOnLine.trim().length > 0) {
      prefix = '\n\n';
    }
  }

  const finalInsert = `${prefix}${res.text}${suffix}`;
  const baseOffset = insertPos + prefix.length;

  view.dispatch({
    changes: { from: insertPos, to: insertEnd, insert: finalInsert },
    selection: EditorSelection.range(baseOffset + res.selectFrom, baseOffset + res.selectTo),
    scrollIntoView: true,
  });
  view.focus();
}

function alignTable(): boolean {
  const view = viewRef.value;
  if (!view) return false;

  const doc = view.state.doc;
  const lines = doc.toString().split('\n');
  const cursorLineIndex = doc.lineAt(view.state.selection.main.head).number - 1;
  const range = findMarkdownTableRange(lines, cursorLineIndex);
  if (!range) return false;

  const from = doc.line(range.startLine + 1).from;
  const to = doc.line(range.endLine + 1).to;
  const original = view.state.sliceDoc(from, to);
  const aligned = alignMarkdownTable(original);

  if (aligned !== original) {
    const newHead = Math.min(view.state.selection.main.head, from + aligned.length);
    view.dispatch({
      changes: { from, to, insert: aligned },
      selection: EditorSelection.cursor(Math.max(from, newHead)),
    });
  }
  view.focus();
  return true;
}

// ============================================================================
// Find & Replace Powered by @codemirror/search
// ============================================================================

function syncSearchQuery() {
  const view = viewRef.value;
  if (!view) return;

  if (!findVisible.value || !findQuery.value) {
    findInvalidRegex.value = false;
    findMatchCount.value = 0;
    findMatchIndex.value = 0;
    view.dispatch({
      effects: setSearchQuery.of(new SearchQuery({ search: '' })),
    });
    return;
  }

  if (findRegexp.value) {
    try {
      new RegExp(findQuery.value);
      findInvalidRegex.value = false;
    } catch {
      findInvalidRegex.value = true;
      findMatchCount.value = 0;
      findMatchIndex.value = 0;
      view.dispatch({
        effects: setSearchQuery.of(new SearchQuery({ search: '' })),
      });
      return;
    }
  } else {
    findInvalidRegex.value = false;
  }

  const sq = new SearchQuery({
    search: findQuery.value,
    replace: findReplaceText.value,
    caseSensitive: findCaseSensitive.value,
    regexp: findRegexp.value,
    wholeWord: findWholeWord.value,
  });

  view.dispatch({
    effects: setSearchQuery.of(sq),
  });
  recountSearchMatches(view, sq);
}

function recountSearchMatches(view: EditorView, sq?: SearchQuery) {
  if (!findVisible.value || !findQuery.value || findInvalidRegex.value) {
    findMatchCount.value = 0;
    findMatchIndex.value = 0;
    return;
  }

  const activeQuery =
    sq ??
    new SearchQuery({
      search: findQuery.value,
      replace: findReplaceText.value,
      caseSensitive: findCaseSensitive.value,
      regexp: findRegexp.value,
      wholeWord: findWholeWord.value,
    });

  let total = 0;
  let activeIdx = 0;
  const sel = view.state.selection.main;
  const cursor = activeQuery.getCursor(view.state.doc);
  let next = cursor.next();
  while (!next.done) {
    total++;
    if (next.value.from === sel.from && next.value.to === sel.to) {
      activeIdx = total;
    } else if (activeIdx === 0 && next.value.from >= sel.from) {
      activeIdx = total;
    }
    if (total >= 9999) break;
    next = cursor.next();
  }

  findMatchCount.value = total;
  findMatchIndex.value = total > 0 ? Math.max(1, activeIdx) : 0;
}

function openFind(withReplace = false, initialQuery?: string) {
  const view = viewRef.value;
  if (typeof initialQuery === 'string') {
    findQuery.value = initialQuery;
  } else if (view) {
    const sel = view.state.selection.main;
    if (!sel.empty) {
      const selected = view.state.sliceDoc(sel.from, sel.to);
      if (selected.length > 0 && selected.length <= 120 && !selected.includes('\n')) {
        findQuery.value = selected;
      }
    }
  }

  findShowReplace.value = withReplace;
  findVisible.value = true;
  syncSearchQuery();
  findBarRef.value?.focusFind();
}

function closeFind() {
  findVisible.value = false;
  syncSearchQuery();
  viewRef.value?.focus();
}

function handleFindNext() {
  const view = viewRef.value;
  if (!view || !findQuery.value || findInvalidRegex.value) return;
  findNext(view);
  recountSearchMatches(view);
}

function handleFindPrev() {
  const view = viewRef.value;
  if (!view || !findQuery.value || findInvalidRegex.value) return;
  findPrevious(view);
  recountSearchMatches(view);
}

function handleReplaceOne() {
  const view = viewRef.value;
  if (!view || !findQuery.value || findInvalidRegex.value) return;
  syncSearchQuery();
  // Ensure current selection is on a match before replacing
  const sel = view.state.selection.main;
  const sq = new SearchQuery({
    search: findQuery.value,
    replace: findReplaceText.value,
    caseSensitive: findCaseSensitive.value,
    regexp: findRegexp.value,
    wholeWord: findWholeWord.value,
  });
  const cursor = sq.getCursor(view.state.doc, sel.from, sel.to);
  const first = cursor.next();
  if (first.done || first.value.from !== sel.from || first.value.to !== sel.to) {
    findNext(view);
  }
  replaceNext(view);
  recountSearchMatches(view);
}

function handleReplaceAll() {
  const view = viewRef.value;
  if (!view || !findQuery.value || findInvalidRegex.value) return;
  syncSearchQuery();
  replaceAll(view);
  recountSearchMatches(view);
}

watch(
  () => [
    findQuery.value,
    findReplaceText.value,
    findCaseSensitive.value,
    findWholeWord.value,
    findRegexp.value,
  ] as const,
  () => {
    if (findVisible.value) {
      syncSearchQuery();
    }
  },
);

// ============================================================================
// Link Hover Tooltip & Navigation
// ============================================================================

function clearLinkHideTimer() {
  if (linkTooltipHideTimer) {
    clearTimeout(linkTooltipHideTimer);
    linkTooltipHideTimer = null;
  }
}

function hideLinkTooltip() {
  clearLinkHideTimer();
  linkTooltip.value.visible = false;
}

function scheduleHideLinkTooltip() {
  clearLinkHideTimer();
  linkTooltipHideTimer = setTimeout(() => {
    if (!pointerInsideTooltip) {
      linkTooltip.value.visible = false;
    }
  }, 180);
}

function showLinkTooltipFor(view: EditorView, docPos: number, link: DetectedSourceLink) {
  clearLinkHideTimer();
  let coords: { left: number; top: number; bottom: number } | null = null;
  try {
    coords = view.coordsAtPos(docPos);
  } catch {
    coords = null;
  }
  if (!coords) return;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const tooltipW = 300;
  const x = Math.max(12, Math.min(coords.left, vw - tooltipW - 12));
  const y = coords.top > 56 ? coords.top - 38 : coords.bottom + 6;

  linkTooltip.value = {
    visible: true,
    target: link.target,
    isExternal: link.isExternal,
    x,
    y,
  };
}

function handleOpenHoveredLink() {
  const target = linkTooltip.value.target;
  hideLinkTooltip();
  if (target) {
    emit('open-link', target);
  }
}

function handleTooltipMouseEnter() {
  pointerInsideTooltip = true;
  clearLinkHideTimer();
}

function handleTooltipMouseLeave() {
  pointerInsideTooltip = false;
  scheduleHideLinkTooltip();
}

function resolveLinkAtMouseEvent(view: EditorView, event: MouseEvent): {
  link: DetectedSourceLink;
  docPos: number;
} | null {
  let pos: number | null = null;
  try {
    pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
  } catch {
    pos = null;
  }
  if (pos === null) return null;

  const line = view.state.doc.lineAt(pos);
  const col = pos - line.from;
  const link = findLinkAtOffset(line.text, col);
  if (!link) return null;
  return { link, docPos: line.from + link.from };
}

// ============================================================================
// Navigation, Scroll & Focus API
// ============================================================================

function focus() {
  viewRef.value?.focus();
}

function scrollToLine(line: number) {
  const view = viewRef.value;
  if (!view) return;
  const clamped = Math.max(1, Math.min(view.state.doc.lines, Math.round(line)));
  const lineObj = view.state.doc.line(clamped);

  view.dispatch({
    selection: EditorSelection.cursor(lineObj.from),
    effects: [
      EditorView.scrollIntoView(lineObj.from, { y: 'start', yMargin: 56 }),
      setFlashLineEffect.of(clamped),
    ],
  });

  if (flashClearTimer) clearTimeout(flashClearTimer);
  flashClearTimer = setTimeout(() => {
    flashClearTimer = null;
    viewRef.value?.dispatch({ effects: setFlashLineEffect.of(null) });
  }, 900);

  syncActiveHeading(clamped);
  view.focus();
}

function normalizeHeadingAnchor(raw: string): string {
  let decoded = raw.replace(/^#+/, '').trim();
  try {
    decoded = decodeURIComponent(decoded).trim();
  } catch {
    // Keep original string if malformed percent-encoding
  }
  return decoded;
}

function slugifyHeadingAnchor(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s]+/g, '-')
    .replace(/[^\p{L}\p{N}_-]+/gu, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function findMatchingHeading(headings: TocHeading[], rawId: string): TocHeading | undefined {
  const decoded = normalizeHeadingAnchor(rawId);
  if (!decoded) return undefined;

  const lowerDecoded = decoded.toLowerCase();
  const normalizedSlug = slugifyHeadingAnchor(decoded);

  return (
    headings.find((h) => h.id === rawId || h.id === decoded) ??
    headings.find((h) => h.id.toLowerCase() === lowerDecoded) ??
    (normalizedSlug
      ? headings.find(
          (h) =>
            h.id.toLowerCase() === normalizedSlug ||
            slugifyHeadingAnchor(h.text) === normalizedSlug,
        )
      : undefined) ??
    headings.find((h) => h.text.trim().toLowerCase() === lowerDecoded)
  );
}

function scrollToHeading(id: string) {
  const view = viewRef.value;
  if (!view) return;
  let heading = findMatchingHeading(tocHeadings.value, id);
  if (!heading) {
    const fresh = extractSourceToc(view.state.doc.toString());
    tocHeadings.value = fresh;
    heading = findMatchingHeading(fresh, id);
  }
  if (heading?.line) {
    scrollToLine(heading.line);
  }
}

function handleMinimapScrollTo(nextScrollTop: number) {
  const scroller = viewRef.value?.scrollDOM;
  if (!scroller) return;
  scroller.scrollTop = nextScrollTop;
  syncScrollMetrics();
}

function syncScrollMetrics() {
  const scroller = viewRef.value?.scrollDOM;
  if (!scroller) return;
  scrollTop.value = scroller.scrollTop;
  scrollHeight.value = Math.max(1, scroller.scrollHeight);
  clientHeight.value = Math.max(1, scroller.clientHeight);
}

// ============================================================================
// Context Menu
// ============================================================================

function handleContextMenu(event: MouseEvent) {
  event.preventDefault();
  event.stopPropagation();
  const view = viewRef.value;
  if (view) {
    const sel = view.state.selection.main;
    if (!sel.empty) {
      const selectedText = view.state.sliceDoc(sel.from, sel.to);
      emit('contextmenu', {
        event,
        target: {
          kind: 'selection',
          selectedText,
          markdownText: selectedText,
          mode: 'source',
        },
      });
      return;
    }
  }
  emit('contextmenu', {
    event,
    target: {
      kind: 'document',
      filePath: props.filePath,
      mode: 'source',
    },
  });
}

// ============================================================================
// CodeMirror Lifecycle
// ============================================================================

let scrollListener: (() => void) | null = null;

function handleWindowKeyDown(event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey) {
    modKeyHeld.value = true;
  }
}

function handleWindowKeyUp(event: KeyboardEvent) {
  if (!event.ctrlKey && !event.metaKey) {
    modKeyHeld.value = false;
  }
}

function handleWindowBlur() {
  modKeyHeld.value = false;
}

onMounted(() => {
  const host = editorHostRef.value;
  if (!host) return;

  const customKeymap = Prec.high(
    keymap.of([
      {
        key: 'Mod-b',
        run: () => {
          applyFormat('bold');
          return true;
        },
      },
      {
        key: 'Mod-i',
        run: () => {
          applyFormat('italic');
          return true;
        },
      },
      {
        key: 'Mod-k',
        run: () => {
          applyFormat('link');
          return true;
        },
      },
      {
        key: 'Mod-Shift-x',
        run: () => {
          applyFormat('strikethrough');
          return true;
        },
      },
      {
        key: 'Mod-`',
        run: () => {
          applyFormat('inline-code');
          return true;
        },
      },
      {
        key: 'Mod-s',
        run: () => {
          emit('save');
          return true;
        },
      },
      {
        key: 'Mod-f',
        run: () => {
          openFind(false);
          return true;
        },
      },
      {
        key: 'Mod-h',
        run: () => {
          openFind(true);
          return true;
        },
      },
      {
        key: 'Enter',
        run: handleSmartEnter,
      },
      {
        key: 'Tab',
        run: handleSmartTab,
      },
      {
        key: 'Shift-Tab',
        run: handleSmartShiftTab,
      },
      {
        key: 'ArrowDown',
        run: () => {
          if (!slashVisible.value) return false;
          const total = filteredSlashItems.value.length;
          if (total > 0) {
            slashActiveIndex.value = (slashActiveIndex.value + 1) % total;
          }
          return true;
        },
      },
      {
        key: 'ArrowUp',
        run: () => {
          if (!slashVisible.value) return false;
          const total = filteredSlashItems.value.length;
          if (total > 0) {
            slashActiveIndex.value = (slashActiveIndex.value - 1 + total) % total;
          }
          return true;
        },
      },
      {
        key: 'Escape',
        run: () => {
          if (slashVisible.value) {
            closeSlashMenu();
            return true;
          }
          if (findVisible.value) {
            closeFind();
            return true;
          }
          return false;
        },
      },
    ]),
  );

  const domHandlers = EditorView.domEventHandlers({
    paste(event, view) {
      const pasted = event.clipboardData?.getData('text/plain')?.trim() ?? '';
      if (!pasted || !isHttpUrl(pasted)) return false;

      const sel = view.state.selection.main;
      if (sel.empty) return false;

      const selectedText = view.state.sliceDoc(sel.from, sel.to);
      if (!selectedText.trim() || selectedText.includes('\n') || isHttpUrl(selectedText.trim())) {
        return false;
      }

      event.preventDefault();
      const inserted = `[${selectedText}](${pasted})`;
      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert: inserted },
        selection: EditorSelection.cursor(sel.from + inserted.length),
      });
      return true;
    },
    mousedown(event, view) {
      if (event.button === 0 && (event.ctrlKey || event.metaKey)) {
        const hit = resolveLinkAtMouseEvent(view, event);
        if (hit) {
          event.preventDefault();
          event.stopPropagation();
          hideLinkTooltip();
          emit('open-link', hit.link.target);
          return true;
        }
      }
      return false;
    },
    mousemove(event, view) {
      const hit = resolveLinkAtMouseEvent(view, event);
      if (hit) {
        showLinkTooltipFor(view, hit.docPos, hit.link);
      } else if (linkTooltip.value.visible) {
        scheduleHideLinkTooltip();
      }
      return false;
    },
    mouseleave() {
      if (linkTooltip.value.visible) {
        scheduleHideLinkTooltip();
      }
      return false;
    },
  });

  const updateListener = EditorView.updateListener.of((update) => {
    const sel = update.state.selection.main;
    const lineObj = update.state.doc.lineAt(sel.head);
    cursorLine.value = lineObj.number;
    cursorColumn.value = sel.head - lineObj.from + 1;
    selectionLength.value = Math.abs(sel.to - sel.from);

    if (update.docChanged) {
      const nextValue = update.state.doc.toString();
      docText.value = nextValue;
      if (!isSyncingFromProp) {
        emit('update:modelValue', nextValue);
      }
      scheduleTocUpdate(nextValue);
      if (findVisible.value) {
        recountSearchMatches(update.view);
      }
      syncScrollMetrics();
    }

    if (update.selectionSet || update.docChanged) {
      syncActiveHeading(lineObj.number);
      updateSlashMenuFromState(update.view);
      if (findVisible.value && !update.docChanged) {
        recountSearchMatches(update.view);
      }
    }
  });

  const state = EditorState.create({
    doc: props.modelValue,
    extensions: [
      markdown({ base: markdownLanguage, codeLanguages: languages }),
      history(),
      drawSelection(),
      dropCursor(),
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      highlightActiveLine(),
      highlightActiveLineGutter(),
      highlightSelectionMatches(),
      search({ top: true }),
      markdownFoldService,
      foldGutter({ markerDOM: createFoldMarker }),
      flashLineField,
      visualDecorationsPlugin,
      themeCompartment.of(buildThemeExtension(props.resolvedTheme)),
      lineNumbersCompartment.of(props.lineNumbers ? cmLineNumbers() : []),
      wordWrapCompartment.of(props.wordWrap ? EditorView.lineWrapping : []),
      layoutCompartment.of(buildLayoutExtension(props.centered, props.toolbarOpen)),
      customKeymap,
      keymap.of([...closeBracketsKeymap, ...foldKeymap, ...defaultKeymap, ...historyKeymap]),
      domHandlers,
      updateListener,
    ],
  });

  const view = new EditorView({
    state,
    parent: host,
  });
  viewRef.value = view;

  scrollListener = () => {
    syncScrollMetrics();
    if (linkTooltip.value.visible) {
      hideLinkTooltip();
    }
  };
  view.scrollDOM.addEventListener('scroll', scrollListener, { passive: true });
  syncScrollMetrics();

  // Emit initial TOC immediately so sidebar stays in sync on open
  updateTocNow(props.modelValue);

  window.addEventListener('keydown', handleWindowKeyDown);
  window.addEventListener('keyup', handleWindowKeyUp);
  window.addEventListener('blur', handleWindowBlur);
});

watch(
  () => props.modelValue,
  (nextValue) => {
    const view = viewRef.value;
    if (!view) return;
    const current = view.state.doc.toString();
    if (nextValue === current) return;

    isSyncingFromProp = true;
    try {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: nextValue },
      });
      docText.value = nextValue;
      updateTocNow(nextValue);
    } finally {
      isSyncingFromProp = false;
    }
  },
);

watch(
  () => props.resolvedTheme,
  (theme) => {
    viewRef.value?.dispatch({
      effects: themeCompartment.reconfigure(buildThemeExtension(theme)),
    });
  },
);

watch(
  () => props.lineNumbers,
  (enabled) => {
    viewRef.value?.dispatch({
      effects: lineNumbersCompartment.reconfigure(enabled ? cmLineNumbers() : []),
    });
  },
);

watch(
  () => props.wordWrap,
  (enabled) => {
    viewRef.value?.dispatch({
      effects: wordWrapCompartment.reconfigure(enabled ? EditorView.lineWrapping : []),
    });
  },
);

watch(
  () => [props.centered, props.toolbarOpen] as const,
  ([centered, toolbarOpen]) => {
    viewRef.value?.dispatch({
      effects: layoutCompartment.reconfigure(buildLayoutExtension(centered, toolbarOpen)),
    });
  },
);

onBeforeUnmount(() => {
  if (tocDebounceTimer) clearTimeout(tocDebounceTimer);
  if (flashClearTimer) clearTimeout(flashClearTimer);
  clearLinkHideTimer();

  const view = viewRef.value;
  if (view && scrollListener) {
    view.scrollDOM.removeEventListener('scroll', scrollListener);
  }
  view?.destroy();
  viewRef.value = null;

  window.removeEventListener('keydown', handleWindowKeyDown);
  window.removeEventListener('keyup', handleWindowKeyUp);
  window.removeEventListener('blur', handleWindowBlur);
});

defineExpose({
  focus,
  applyFormat,
  insertTemplate,
  openFind,
  alignTable,
  scrollToLine,
  scrollToHeading,
});
</script>

<template>
  <div
    class="vellum-source-editor relative flex h-full w-full flex-col overflow-hidden"
    :class="{ 'is-mod-held': modKeyHeld }"
  >
    <!-- Floating In-Editor Find & Replace Bar -->
    <SourceFindReplaceBar
      ref="findBarRef"
      :visible="findVisible"
      :show-replace="findShowReplace"
      :query="findQuery"
      :replace-text="findReplaceText"
      :case-sensitive="findCaseSensitive"
      :whole-word="findWholeWord"
      :regexp="findRegexp"
      :match-index="findMatchIndex"
      :match-count="findMatchCount"
      :invalid-regex="findInvalidRegex"
      :toolbar-open="toolbarOpen"
      @update:query="findQuery = $event"
      @update:replace-text="findReplaceText = $event"
      @update:case-sensitive="findCaseSensitive = $event"
      @update:whole-word="findWholeWord = $event"
      @update:regexp="findRegexp = $event"
      @update:show-replace="findShowReplace = $event"
      @find-next="handleFindNext"
      @find-prev="handleFindPrev"
      @replace-one="handleReplaceOne"
      @replace-all="handleReplaceAll"
      @close="closeFind"
    />

    <!-- Main Editor + Minimap Split -->
    <div class="relative flex min-h-0 flex-1 overflow-hidden">
      <div
        ref="editorHostRef"
        class="vellum-cm-host min-w-0 flex-1 overflow-hidden"
        @contextmenu="handleContextMenu"
      />

      <SourceMinimap
        v-if="minimap"
        :content="docText"
        :resolved-theme="resolvedTheme"
        :scroll-top="scrollTop"
        :scroll-height="scrollHeight"
        :client-height="clientHeight"
        :active-line="cursorLine"
        @scroll-to="handleMinimapScrollTo"
      />
    </div>

    <!-- Compact Hover Tooltip Pill for Path / URL Hyperlinks -->
    <Transition name="vellum-link-tip">
      <div
        v-if="linkTooltip.visible"
        data-vellum-chrome="true"
        class="vellum-link-tooltip liquid-glass-elevated fixed z-50 flex items-center gap-2 rounded-[10px] px-2.5 py-1 text-[11.5px] text-[var(--vellum-ink)]"
        :style="{ left: `${Math.round(linkTooltip.x)}px`, top: `${Math.round(linkTooltip.y)}px` }"
        @mouseenter="handleTooltipMouseEnter"
        @mouseleave="handleTooltipMouseLeave"
      >
        <ExternalLink
          v-if="linkTooltip.isExternal"
          :size="12"
          :stroke-width="1.9"
          class="shrink-0 text-[var(--vellum-accent)]"
        />
        <FileText
          v-else
          :size="12"
          :stroke-width="1.9"
          class="shrink-0 text-[var(--vellum-accent)]"
        />

        <span
          class="max-w-[180px] truncate font-mono text-[11px] text-[var(--vellum-ink-secondary)]"
          :title="linkTooltip.target"
        >
          {{ linkTooltip.target }}
        </span>

        <button
          type="button"
          class="inline-flex shrink-0 items-center gap-1 rounded-[6px] bg-[var(--vellum-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--vellum-accent)] transition-colors hover:brightness-105 active:scale-[0.97]"
          @mousedown.prevent
          @click="handleOpenHoveredLink"
        >
          {{ linkTooltip.isExternal ? '打开链接 ↗' : '打开文档 ↗' }}
        </button>

        <span class="shrink-0 text-[10.5px] text-[var(--vellum-ink-muted)]">
          {{ isMac ? '⌘+点击' : 'Ctrl+点击' }}
        </span>
      </div>
    </Transition>

    <!-- Slash Command Menu -->
    <SlashCommandMenu
      :visible="slashVisible"
      :query="slashQuery"
      :x="slashCoords.x"
      :y="slashCoords.y"
      :items="filteredSlashItems"
      :active-index="slashActiveIndex"
      @select="selectSlashCommand"
      @update:active-index="slashActiveIndex = $event"
      @close="closeSlashMenu"
    />

    <!-- Minimal Bottom Status Bar -->
    <SourceStatusBar
      :line="cursorLine"
      :column="cursorColumn"
      :selection-length="selectionLength"
      :words="docStats.words"
      :chars="docStats.chars"
      :reading-minutes="docStats.readingMinutes"
      :line-numbers="lineNumbers"
      :word-wrap="wordWrap"
      :centered="centered"
      :minimap="minimap"
      @update:settings="emit('update:settings', $event)"
      @align-table="alignTable()"
    />
  </div>
</template>

<style scoped>
.vellum-cm-host :deep(.cm-editor) {
  height: 100%;
  outline: none;
}

.vellum-cm-host :deep(.cm-editor.cm-focused) {
  outline: none;
}

.vellum-cm-host :deep(.cm-line) {
  padding-left: 4px;
  padding-right: 6px;
}

/* Subtle indentation guides */
.vellum-cm-host :deep(.cm-vellum-indent-guide) {
  display: inline-block;
  border-left: 1px solid var(--source-indent-guide, rgba(128, 128, 128, 0.12));
  box-sizing: border-box;
}

/* Subtle fold gutter — hidden until gutter hover or folded */
.vellum-cm-host :deep(.cm-foldGutter) {
  width: 18px;
}

.vellum-cm-host :deep(.cm-foldGutter .cm-gutterElement) {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 2px;
}

.vellum-cm-host :deep(.cm-vellum-fold-marker) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  border-radius: 4px;
  color: var(--source-fold-color, #86868b);
  cursor: pointer;
  opacity: 0;
  transition: opacity 150ms ease, color 150ms ease, background-color 150ms ease;
}

.vellum-cm-host :deep(.cm-gutters:hover .cm-vellum-fold-marker.is-open),
.vellum-cm-host :deep(.cm-vellum-fold-marker.is-folded) {
  opacity: 0.78;
}

.vellum-cm-host :deep(.cm-vellum-fold-marker.is-folded) {
  color: var(--source-fold-active, var(--vellum-accent));
  opacity: 0.95;
}

.vellum-cm-host :deep(.cm-vellum-fold-marker:hover) {
  opacity: 1;
  background-color: var(--vellum-surface-hover);
}

/* Clickable path & URL link styling */
.vellum-cm-host :deep(.cm-vellum-link) {
  border-radius: 3px;
  transition: text-decoration-color 120ms ease, background-color 120ms ease;
}

.vellum-cm-host :deep(.cm-vellum-link:hover) {
  text-decoration: underline;
  text-decoration-style: dotted;
  text-underline-offset: 3px;
}

.vellum-source-editor.is-mod-held .vellum-cm-host :deep(.cm-vellum-link) {
  cursor: pointer;
  text-decoration: underline;
  text-decoration-style: solid;
  text-underline-offset: 3px;
}

/* Heading / line jump subtle highlight flash */
.vellum-cm-host :deep(.cm-vellum-jump-flash) {
  background-color: var(--vellum-accent-soft) !important;
  border-radius: 4px;
  transition: background-color 350ms ease;
}

/* Hide CodeMirror's built-in search panel in favor of Apple Liquid Glass bar */
.vellum-cm-host :deep(.cm-panels) {
  display: none;
}

.vellum-link-tip-enter-active,
.vellum-link-tip-leave-active {
  transition:
    opacity 130ms ease,
    transform 150ms cubic-bezier(0.22, 1, 0.36, 1);
}

.vellum-link-tip-enter-from,
.vellum-link-tip-leave-to {
  opacity: 0;
  transform: translateY(3px) scale(0.98);
}
</style>
