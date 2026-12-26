<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { BubbleMenu, EditorContent, mergeAttributes, useEditor } from '@tiptap/vue-3';
import StarterKit from '@tiptap/starter-kit';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Link from '@tiptap/extension-link';
import Image, { type ImageOptions } from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import { Markdown } from 'tiptap-markdown';
import {
  Bold,
  Check,
  ChevronDown,
  ChevronRight,
  Code,
  ExternalLink,
  FileCode2,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListTodo,
  Strikethrough,
  Unlink,
  X,
} from 'lucide-vue-next';
import type {
  ContextMenuTarget,
  EditorFormatCommand,
  InsertTemplateOptions,
  MarkdownTemplateId,
} from '@/types/vellum';
import { toAssetUrl } from '@/services/tauriApi';
import {
  extractFrontmatterInner,
  joinFrontmatter,
  parseFrontmatterEntries,
  replaceFrontmatterInner,
  splitFrontmatter,
} from '@/utils/frontmatter';
import { buildMarkdownTemplate } from '@/utils/markdownTemplates';

const props = defineProps<{
  modelValue: string;
  baseDir: string;
  filePath: string;
  toolbarOpen?: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'save'): void;
  (e: 'open-relative-link', href: string): void;
  (e: 'contextmenu', payload: { event: MouseEvent; target: ContextMenuTarget }): void;
}>();

interface MarkdownStorageShape {
  markdown?: {
    getMarkdown: () => string;
  };
}

interface VellumImageOptions extends ImageOptions {
  getBaseDir: () => string;
}

function resolveLocalImageSrc(
  rawSrc: string,
  baseDir: string,
): { displaySrc: string; absPath?: string } {
  const trimmed = rawSrc.trim();
  if (!trimmed) {
    return { displaySrc: '' };
  }

  // Remote URLs, data URIs, blob URLs, or already-converted asset URLs
  if (/^(https?:|data:|blob:|asset:|tauri:)/i.test(trimmed)) {
    return { displaySrc: trimmed };
  }

  // Strip query/hash when resolving local file path
  const cleanPart = trimmed.split(/[?#]/)[0];
  let decoded = cleanPart;
  try {
    decoded = decodeURIComponent(cleanPart);
  } catch {
    decoded = cleanPart;
  }

  // Windows absolute drive path or UNC path
  if (/^[A-Za-z]:[\\/]/.test(decoded) || decoded.startsWith('\\\\')) {
    const absPath = decoded.replace(/\//g, '\\');
    return { displaySrc: toAssetUrl(absPath), absPath };
  }

  // POSIX absolute path
  if (decoded.startsWith('/')) {
    return { displaySrc: toAssetUrl(decoded), absPath: decoded };
  }

  // Relative path against baseDir
  if (!baseDir) {
    return { displaySrc: trimmed };
  }

  const usesBackslash = baseDir.includes('\\');
  const normBase = baseDir.replace(/\\/g, '/').replace(/\/+$/, '');
  const normRel = decoded.replace(/\\/g, '/');
  const combined = `${normBase}/${normRel}`.split('/');
  const stack: string[] = [];

  for (const part of combined) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (stack.length > 1 || (stack.length === 1 && !/^[A-Za-z]:$/.test(stack[0]))) {
        stack.pop();
      }
    } else {
      stack.push(part);
    }
  }

  const leadingSlash = normBase.startsWith('/') ? '/' : '';
  const joined = `${leadingSlash}${stack.join('/')}`;
  const absPath = usesBackslash ? joined.replace(/\//g, '\\') : joined;
  return { displaySrc: toAssetUrl(absPath), absPath };
}

const VellumImage = Image.extend<VellumImageOptions>({
  addOptions() {
    return {
      inline: false,
      allowBase64: true,
      HTMLAttributes: {},
      getBaseDir: () => '',
    };
  },

  parseHTML() {
    return [
      {
        tag: this.options.allowBase64 ? 'img[src]' : 'img[src]:not([src^="data:"])',
        getAttrs: (node) => {
          if (typeof node === 'string') return false;
          const el = node as HTMLElement;
          return {
            src: el.getAttribute('data-raw-src') || el.getAttribute('src'),
            alt: el.getAttribute('alt'),
            title: el.getAttribute('title'),
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const rawSrc = typeof HTMLAttributes.src === 'string' ? HTMLAttributes.src : '';
    const resolved = resolveLocalImageSrc(rawSrc, this.options.getBaseDir());
    const attrs: Record<string, unknown> = {
      ...HTMLAttributes,
      src: resolved.displaySrc || rawSrc,
      'data-raw-src': rawSrc,
    };
    if (resolved.absPath) {
      attrs['data-abs-path'] = resolved.absPath;
    }
    return ['img', mergeAttributes(this.options.HTMLAttributes, attrs)];
  },
});

interface EditorWithStorage {
  storage: unknown;
}

function readEditorBodyMarkdown(ed: EditorWithStorage | undefined | null): string {
  if (!ed) return '';
  const storage = ed.storage as MarkdownStorageShape;
  return storage.markdown?.getMarkdown() ?? '';
}

const initialSplit = splitFrontmatter(props.modelValue);
const rawFrontmatter = ref<string | null>(initialSplit.rawBlock);
const frontmatterInner = ref<string>(
  initialSplit.rawBlock ? extractFrontmatterInner(initialSplit.rawBlock) : '',
);
const frontmatterExpanded = ref(false);
const lastSyncedValue = ref<string>(props.modelValue);

const frontmatterEntries = computed(() => parseFrontmatterEntries(frontmatterInner.value));

// Inline link editor inside BubbleMenu
const linkInputActive = ref(false);
const linkUrlInput = ref('');
const linkInputEl = ref<HTMLInputElement | null>(null);

const editor = useEditor({
  content: initialSplit.body,
  editorProps: {
    attributes: {
      class: 'vellum-prosemirror',
      spellcheck: 'false',
    },
  },
  extensions: [
    StarterKit.configure({
      heading: {
        levels: [1, 2, 3, 4, 5, 6],
      },
    }),
    Table.configure({
      resizable: false,
      HTMLAttributes: {
        class: 'vellum-editor-table',
      },
    }),
    TableRow,
    TableHeader,
    TableCell,
    TaskList,
    TaskItem.configure({
      nested: true,
    }),
    Link.configure({
      openOnClick: false,
      autolink: true,
      linkOnPaste: true,
      HTMLAttributes: {
        rel: 'noopener noreferrer',
      },
    }),
    VellumImage.configure({
      inline: false,
      allowBase64: true,
      getBaseDir: () => props.baseDir,
    }),
    Placeholder.configure({
      placeholder: '开始输入 Markdown，支持 # 标题、- [ ] 任务、``` 代码块、> 引用…',
    }),
    Markdown.configure({
      html: true,
      tightLists: true,
      bulletListMarker: '-',
      linkify: true,
      breaks: false,
      transformPastedText: true,
      transformCopiedText: true,
    }),
  ],
  onUpdate({ editor: ed }) {
    const body = readEditorBodyMarkdown(ed);
    const full = joinFrontmatter(rawFrontmatter.value, body);
    if (full !== lastSyncedValue.value) {
      lastSyncedValue.value = full;
      emit('update:modelValue', full);
    }
  },
});

function getMarkdown(): string {
  const body = readEditorBodyMarkdown(editor.value);
  return joinFrontmatter(rawFrontmatter.value, body);
}

function focus() {
  editor.value?.commands.focus();
}

function onFrontmatterInput(event: Event) {
  const target = event.target as HTMLTextAreaElement;
  frontmatterInner.value = target.value;
  if (rawFrontmatter.value !== null) {
    rawFrontmatter.value = replaceFrontmatterInner(rawFrontmatter.value, target.value);
    const full = getMarkdown();
    lastSyncedValue.value = full;
    emit('update:modelValue', full);
  }
}

watch(
  () => [props.modelValue, props.filePath, props.baseDir] as const,
  ([newVal, , newBase], [, oldPath, oldBase]) => {
    const ed = editor.value;
    if (!ed) return;

    const pathOrBaseChanged = newBase !== oldBase || props.filePath !== oldPath;
    if (newVal === lastSyncedValue.value && !pathOrBaseChanged) {
      return;
    }

    const nextSplit = splitFrontmatter(newVal);
    rawFrontmatter.value = nextSplit.rawBlock;
    frontmatterInner.value = nextSplit.rawBlock
      ? extractFrontmatterInner(nextSplit.rawBlock)
      : '';
    lastSyncedValue.value = newVal;
    linkInputActive.value = false;

    ed.commands.setContent(nextSplit.body, false);
  },
);

function shouldShowBubbleMenu({
  editor: ed,
  state,
  from,
  to,
}: {
  editor: { isEditable: boolean; isActive: (name: string) => boolean };
  state: { doc: { textBetween: (from: number, to: number, blockSeparator?: string) => string } };
  from: number;
  to: number;
}): boolean {
  if (linkInputActive.value) return true;
  if (!ed.isEditable) return false;
  if (ed.isActive('codeBlock') || ed.isActive('image')) return false;
  if (from === to) return ed.isActive('link');
  return state.doc.textBetween(from, to, ' ').trim().length > 0;
}

function openLinkEditor() {
  const ed = editor.value;
  if (!ed) return;
  const previousUrl = (ed.getAttributes('link').href as string | undefined) ?? '';
  linkUrlInput.value = previousUrl;
  linkInputActive.value = true;
  requestAnimationFrame(() => {
    linkInputEl.value?.focus();
    linkInputEl.value?.select();
  });
}

function applyLink() {
  const ed = editor.value;
  if (!ed) return;
  const url = linkUrlInput.value.trim();
  if (!url) {
    ed.chain().focus().extendMarkRange('link').unsetLink().run();
  } else if (ed.state.selection.empty && !ed.isActive('link')) {
    ed.chain()
      .focus()
      .insertContent({
        type: 'text',
        text: url,
        marks: [{ type: 'link', attrs: { href: url } }],
      })
      .run();
  } else {
    ed.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  }
  linkInputActive.value = false;
}

function openActiveLink() {
  const ed = editor.value;
  if (!ed) return;
  const href = ((ed.getAttributes('link').href as string | undefined) ?? '').trim();
  if (!href) return;
  emit('open-relative-link', href);
}

function handleEditorClick(event: MouseEvent) {
  if (!(event.ctrlKey || event.metaKey)) return;
  const target = event.target as HTMLElement | null;
  const anchor = target?.closest<HTMLAnchorElement>('a[href]');
  if (!anchor) return;
  const href = anchor.getAttribute('href')?.trim() ?? '';
  if (!href) return;
  event.preventDefault();
  event.stopPropagation();
  emit('open-relative-link', href);
}

function applyFormat(cmd: EditorFormatCommand) {
  const ed = editor.value;
  if (!ed) return;

  switch (cmd) {
    case 'heading-1':
      ed.chain().focus().toggleHeading({ level: 1 }).run();
      break;
    case 'heading-2':
      ed.chain().focus().toggleHeading({ level: 2 }).run();
      break;
    case 'heading-3':
      ed.chain().focus().toggleHeading({ level: 3 }).run();
      break;
    case 'bold':
      ed.chain().focus().toggleBold().run();
      break;
    case 'italic':
      ed.chain().focus().toggleItalic().run();
      break;
    case 'strikethrough':
      ed.chain().focus().toggleStrike().run();
      break;
    case 'inline-code':
      ed.chain().focus().toggleCode().run();
      break;
    case 'blockquote':
      ed.chain().focus().toggleBlockquote().run();
      break;
    case 'bullet-list':
      ed.chain().focus().toggleBulletList().run();
      break;
    case 'ordered-list':
      ed.chain().focus().toggleOrderedList().run();
      break;
    case 'task-list':
      ed.chain().focus().toggleTaskList().run();
      break;
    case 'link':
      openLinkEditor();
      break;
    case 'image':
      ed.chain()
        .focus()
        .setImage({
          src: 'https://example.com/image.png',
          alt: '图片描述',
        })
        .run();
      break;
    case 'align-table':
      // Rich editor tables are structured ProseMirror nodes; nothing to re-align.
      break;
  }
}

function insertTemplate(id: MarkdownTemplateId, options?: InsertTemplateOptions) {
  const ed = editor.value;
  if (!ed) return;

  switch (id) {
    case 'table': {
      const safeRows = Math.max(2, Math.min(21, Math.trunc(options?.rows ?? 3)));
      const safeCols = Math.max(1, Math.min(12, Math.trunc(options?.cols ?? 3)));
      ed.chain().focus().insertTable({ rows: safeRows, cols: safeCols, withHeaderRow: true }).run();
      break;
    }

    case 'code-block': {
      const language = (options?.language ?? 'ts').trim();
      ed.chain().focus().toggleCodeBlock({ language }).run();
      break;
    }

    case 'blockquote':
      ed.chain().focus().toggleBlockquote().run();
      break;

    case 'task-list':
      ed.chain().focus().toggleTaskList().run();
      break;

    case 'hr':
      ed.chain().focus().setHorizontalRule().run();
      break;

    case 'link':
      if (!ed.state.selection.empty || ed.isActive('link')) {
        openLinkEditor();
      } else {
        ed.chain()
          .focus()
          .insertContent({
            type: 'text',
            text: '链接文本',
            marks: [{ type: 'link', attrs: { href: 'https://example.com' } }],
          })
          .run();
      }
      break;

    case 'image':
      ed.chain()
        .focus()
        .setImage({
          src: 'https://example.com/image.png',
          alt: '图片描述',
        })
        .run();
      break;

    case 'frontmatter': {
      if (rawFrontmatter.value === null) {
        const tmpl = buildMarkdownTemplate('frontmatter');
        const eol = props.modelValue.includes('\r\n') ? '\r\n' : '\n';
        const rawBlock = `${tmpl.text.replace(/\r?\n/g, eol)}${eol}${eol}`;
        rawFrontmatter.value = rawBlock;
        frontmatterInner.value = extractFrontmatterInner(rawBlock);
        const full = getMarkdown();
        lastSyncedValue.value = full;
        emit('update:modelValue', full);
      }
      frontmatterExpanded.value = true;
      break;
    }

    case 'mermaid':
      ed.chain()
        .focus()
        .insertContent({
          type: 'codeBlock',
          attrs: { language: 'mermaid' },
          content: [
            {
              type: 'text',
              text: 'flowchart TD\n  A[开始] --> B[处理]\n  B --> C[结束]',
            },
          ],
        })
        .run();
      break;

    case 'math':
      ed.chain()
        .focus()
        .insertContent({
          type: 'paragraph',
          content: [{ type: 'text', text: '$$\nE = mc^2\n$$' }],
        })
        .run();
      break;

    case 'callout-note':
    case 'callout-tip':
    case 'callout-warning': {
      const labelMap = {
        'callout-note': { tag: '[!NOTE]', body: '在此输入提示信息。' },
        'callout-tip': { tag: '[!TIP]', body: '在此输入技巧或建议。' },
        'callout-warning': { tag: '[!WARNING]', body: '在此输入警告或注意事项。' },
      } as const;
      const entry = labelMap[id];
      ed.chain()
        .focus()
        .insertContent({
          type: 'blockquote',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: `${entry.tag}\n${entry.body}` }],
            },
          ],
        })
        .run();
      break;
    }

    case 'details':
      ed.chain()
        .focus()
        .insertContent(buildMarkdownTemplate('details').text)
        .run();
      break;

    case 'footnote':
      ed.chain()
        .focus()
        .insertContent({
          type: 'paragraph',
          content: [{ type: 'text', text: '[^1]' }],
        })
        .insertContent({
          type: 'paragraph',
          content: [{ type: 'text', text: '[^1]: 脚注说明内容' }],
        })
        .run();
      break;

    case 'toc':
      ed.chain()
        .focus()
        .insertContent({
          type: 'paragraph',
          content: [{ type: 'text', text: '[TOC]' }],
        })
        .run();
      break;
  }
}

function removeLink() {
  editor.value?.chain().focus().extendMarkRange('link').unsetLink().run();
  linkInputActive.value = false;
}

function cancelLinkEdit() {
  linkInputActive.value = false;
  editor.value?.commands.focus();
}

function handleKeydown(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault();
    event.stopPropagation();
    emit('save');
  }
}

function extractSelectionTarget(): ContextMenuTarget | null {
  const ed = editor.value;
  if (ed) {
    const { from, to } = ed.state.selection;
    if (from !== to) {
      const selectedText = ed.state.doc.textBetween(from, to, '\n').trim();
      if (selectedText) {
        return {
          kind: 'selection',
          selectedText,
          markdownText: selectedText,
          mode: 'rich',
        };
      }
    }
  }
  const domSelection = typeof window !== 'undefined' ? window.getSelection()?.toString().trim() : '';
  if (domSelection) {
    return {
      kind: 'selection',
      selectedText: domSelection,
      markdownText: domSelection,
      mode: 'rich',
    };
  }
  return null;
}

function handleContextMenu(event: MouseEvent) {
  const targetEl = event.target as HTMLElement | null;

  // 1. Image right-click
  const imgEl = targetEl?.closest('img') as HTMLImageElement | null;
  if (imgEl) {
    const rawSrc = imgEl.getAttribute('data-raw-src') ?? imgEl.getAttribute('src') ?? '';
    const absPath = imgEl.getAttribute('data-abs-path') ?? undefined;
    emit('contextmenu', {
      event,
      target: {
        kind: 'image',
        src: imgEl.currentSrc || imgEl.src || rawSrc,
        rawSrc,
        absPath,
        alt: imgEl.alt || undefined,
      },
    });
    return;
  }

  // 2. Non-empty text selection
  const selectionTarget = extractSelectionTarget();
  if (selectionTarget) {
    emit('contextmenu', {
      event,
      target: selectionTarget,
    });
    return;
  }

  // 3. Code block right-click
  const preEl = targetEl?.closest('pre');
  if (preEl) {
    const codeEl = preEl.querySelector('code');
    const code = codeEl?.textContent ?? preEl.textContent ?? '';
    const className = codeEl?.className ?? preEl.className ?? '';
    const langMatch = className.match(/language-([A-Za-z0-9_+-]+)/);
    emit('contextmenu', {
      event,
      target: {
        kind: 'code',
        code,
        language: langMatch?.[1],
      },
    });
    return;
  }

  // 4. Document canvas right-click
  emit('contextmenu', {
    event,
    target: {
      kind: 'document',
      filePath: props.filePath,
      mode: 'rich',
    },
  });
}

onBeforeUnmount(() => {
  editor.value?.destroy();
});

defineExpose({
  focus,
  getMarkdown,
  applyFormat,
  insertTemplate,
});
</script>

<template>
  <div
    class="vellum-editor-shell"
    :class="{ 'has-floating-toolbar': toolbarOpen }"
    @keydown="handleKeydown"
    @contextmenu.prevent.stop="handleContextMenu"
  >
    <div class="vellum-editor-inner">
      <!-- Collapsible YAML Frontmatter Drawer -->
      <section v-if="rawFrontmatter !== null" class="vellum-fm-drawer">
        <button
          type="button"
          class="vellum-fm-header"
          :aria-expanded="frontmatterExpanded"
          @click="frontmatterExpanded = !frontmatterExpanded"
        >
          <span class="vellum-fm-header-left">
            <ChevronDown v-if="frontmatterExpanded" :size="15" :stroke-width="1.75" />
            <ChevronRight v-else :size="15" :stroke-width="1.75" />
            <FileCode2 :size="14" :stroke-width="1.75" class="vellum-fm-icon" />
            <span class="vellum-fm-title">YAML Frontmatter</span>
            <span class="vellum-fm-count">{{ frontmatterEntries.length }} 项</span>
          </span>
          <span v-if="!frontmatterExpanded && frontmatterEntries.length > 0" class="vellum-fm-preview">
            <span
              v-for="entry in frontmatterEntries.slice(0, 3)"
              :key="entry.key"
              class="vellum-fm-chip"
            >
              <strong>{{ entry.key }}:</strong> {{ entry.value }}
            </span>
          </span>
        </button>

        <div v-if="frontmatterExpanded" class="vellum-fm-body">
          <textarea
            :value="frontmatterInner"
            class="vellum-fm-textarea"
            rows="5"
            spellcheck="false"
            aria-label="YAML Frontmatter 内容"
            @input="onFrontmatterInput"
          />
          <p class="vellum-fm-hint">Frontmatter 已独立保护，保存时将无损拼回文档头部。</p>
        </div>
      </section>

      <!-- Floating Apple Liquid Glass Selection BubbleMenu -->
      <BubbleMenu
        v-if="editor"
        :editor="editor"
        :should-show="shouldShowBubbleMenu"
        :tippy-options="{ duration: 130, placement: 'top', offset: [0, 10] }"
        class="vellum-bubble-menu"
      >
        <template v-if="linkInputActive">
          <div class="vellum-bubble-link-form">
            <input
              ref="linkInputEl"
              v-model="linkUrlInput"
              type="url"
              placeholder="输入链接地址 https://..."
              class="vellum-bubble-link-input"
              @keydown.enter.prevent="applyLink"
              @keydown.esc.prevent="cancelLinkEdit"
            />
            <button
              type="button"
              class="vellum-bubble-btn is-accent"
              title="应用链接"
              @click="applyLink"
            >
              <Check :size="14" :stroke-width="2" />
            </button>
            <button
              v-if="editor.isActive('link')"
              type="button"
              class="vellum-bubble-btn"
              title="移除链接"
              @click="removeLink"
            >
              <Unlink :size="14" :stroke-width="1.75" />
            </button>
            <button
              type="button"
              class="vellum-bubble-btn"
              title="取消"
              @click="cancelLinkEdit"
            >
              <X :size="14" :stroke-width="1.75" />
            </button>
          </div>
        </template>

        <template v-else>
          <button
            type="button"
            class="vellum-bubble-btn"
            :class="{ 'is-active': editor.isActive('heading', { level: 1 }) }"
            title="一级标题"
            @click="editor.chain().focus().toggleHeading({ level: 1 }).run()"
          >
            <Heading1 :size="15" :stroke-width="1.75" />
          </button>
          <button
            type="button"
            class="vellum-bubble-btn"
            :class="{ 'is-active': editor.isActive('heading', { level: 2 }) }"
            title="二级标题"
            @click="editor.chain().focus().toggleHeading({ level: 2 }).run()"
          >
            <Heading2 :size="15" :stroke-width="1.75" />
          </button>
          <button
            type="button"
            class="vellum-bubble-btn"
            :class="{ 'is-active': editor.isActive('heading', { level: 3 }) }"
            title="三级标题"
            @click="editor.chain().focus().toggleHeading({ level: 3 }).run()"
          >
            <Heading3 :size="15" :stroke-width="1.75" />
          </button>

          <span class="vellum-bubble-divider" />

          <button
            type="button"
            class="vellum-bubble-btn"
            :class="{ 'is-active': editor.isActive('bold') }"
            title="加粗 (Ctrl+B)"
            @click="editor.chain().focus().toggleBold().run()"
          >
            <Bold :size="14" :stroke-width="2" />
          </button>
          <button
            type="button"
            class="vellum-bubble-btn"
            :class="{ 'is-active': editor.isActive('italic') }"
            title="斜体 (Ctrl+I)"
            @click="editor.chain().focus().toggleItalic().run()"
          >
            <Italic :size="14" :stroke-width="1.75" />
          </button>
          <button
            type="button"
            class="vellum-bubble-btn"
            :class="{ 'is-active': editor.isActive('strike') }"
            title="删除线"
            @click="editor.chain().focus().toggleStrike().run()"
          >
            <Strikethrough :size="14" :stroke-width="1.75" />
          </button>
          <button
            type="button"
            class="vellum-bubble-btn"
            :class="{ 'is-active': editor.isActive('code') }"
            title="行内代码"
            @click="editor.chain().focus().toggleCode().run()"
          >
            <Code :size="14" :stroke-width="1.75" />
          </button>

          <span class="vellum-bubble-divider" />

          <button
            type="button"
            class="vellum-bubble-btn"
            :class="{ 'is-active': editor.isActive('link') }"
            title="插入或编辑链接"
            @click="openLinkEditor"
          >
            <Link2 :size="14" :stroke-width="1.75" />
          </button>
          <button
            v-if="editor.isActive('link')"
            type="button"
            class="vellum-bubble-btn vellum-bubble-open-link"
            title="打开链接 (Ctrl+点击)"
            @click="openActiveLink"
          >
            <ExternalLink :size="13" :stroke-width="1.75" />
            <span>打开</span>
          </button>
          <button
            type="button"
            class="vellum-bubble-btn"
            :class="{ 'is-active': editor.isActive('bulletList') }"
            title="无序列表"
            @click="editor.chain().focus().toggleBulletList().run()"
          >
            <List :size="14" :stroke-width="1.75" />
          </button>
          <button
            type="button"
            class="vellum-bubble-btn"
            :class="{ 'is-active': editor.isActive('taskList') }"
            title="任务列表"
            @click="editor.chain().focus().toggleTaskList().run()"
          >
            <ListTodo :size="14" :stroke-width="1.75" />
          </button>
        </template>
      </BubbleMenu>

      <!-- Typora-like WYSIWYG Canvas -->
      <EditorContent
        :editor="editor"
        class="vellum-editor-content"
        @click="handleEditorClick"
      />
    </div>
  </div>
</template>

<style scoped>
.vellum-editor-shell {
  flex: 1;
  width: 100%;
  min-height: 0;
  overflow-y: auto;
  padding: 32px 24px 120px;
  box-sizing: border-box;
  background: var(--vellum-bg, transparent);
  color: var(--vellum-ink, #1d1d1f);
  transition: padding-top 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.vellum-editor-shell.has-floating-toolbar {
  padding-top: 72px;
}

.vellum-editor-inner {
  width: 100%;
  max-width: var(--vellum-max-width, 780px);
  margin: 0 auto;
}

/* Frontmatter Drawer */
.vellum-fm-drawer {
  margin-bottom: 24px;
  border-radius: 14px;
  border: 1px solid var(--vellum-border, rgba(0, 0, 0, 0.08));
  background: var(--vellum-surface-soft, rgba(0, 0, 0, 0.025));
  overflow: hidden;
}

:global([data-resolved-theme="dark"]) .vellum-fm-drawer {
  border-color: var(--vellum-border, rgba(255, 255, 255, 0.1));
  background: var(--vellum-surface-soft, rgba(255, 255, 255, 0.04));
}

:global([data-resolved-theme="sepia"]) .vellum-fm-drawer {
  border-color: var(--vellum-border, rgba(90, 68, 42, 0.14));
  background: var(--vellum-surface-soft, rgba(140, 90, 43, 0.05));
}

.vellum-fm-header {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border: none;
  background: transparent;
  color: var(--vellum-ink-secondary, #6e6e73);
  font-size: 12px;
  cursor: pointer;
  text-align: left;
  transition: background-color 140ms ease;
}

.vellum-fm-header:hover {
  background: rgba(128, 128, 128, 0.06);
}

.vellum-fm-header-left {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.vellum-fm-icon {
  opacity: 0.78;
}

.vellum-fm-title {
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--vellum-ink, #1d1d1f);
}

:global([data-resolved-theme="dark"]) .vellum-fm-title {
  color: var(--vellum-ink, #f5f5f7);
}

.vellum-fm-count {
  padding: 1px 6px;
  border-radius: 9999px;
  background: rgba(128, 128, 128, 0.12);
  font-size: 11px;
}

.vellum-fm-preview {
  display: flex;
  align-items: center;
  gap: 8px;
  overflow: hidden;
  min-width: 0;
}

.vellum-fm-chip {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 180px;
  font-size: 11.5px;
  opacity: 0.85;
}

.vellum-fm-body {
  padding: 0 14px 12px;
  border-top: 1px solid var(--vellum-border, rgba(0, 0, 0, 0.06));
}

.vellum-fm-textarea {
  width: 100%;
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--vellum-border, rgba(0, 0, 0, 0.09));
  background: var(--vellum-surface, #ffffff);
  color: var(--vellum-ink, #1d1d1f);
  font-family: ui-monospace, "Cascadia Code", "JetBrains Mono", Consolas, monospace;
  font-size: 12.5px;
  line-height: 1.55;
  resize: vertical;
  outline: none;
  box-sizing: border-box;
}

:global([data-resolved-theme="dark"]) .vellum-fm-textarea {
  background: var(--vellum-surface, #1d1d1f);
  color: var(--vellum-ink, #f5f5f7);
  border-color: rgba(255, 255, 255, 0.12);
}

.vellum-fm-textarea:focus {
  border-color: var(--vellum-accent, #0066cc);
}

.vellum-fm-hint {
  margin: 6px 0 0;
  font-size: 11.5px;
  color: var(--vellum-ink-secondary, #6e6e73);
}

/* Liquid Glass Floating BubbleMenu */
.vellum-bubble-menu {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 4px 6px;
  border-radius: 9999px;
  background: var(--vellum-glass-bg, rgba(255, 255, 255, 0.82));
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  border: 1px solid var(--vellum-border, rgba(0, 0, 0, 0.09));
  box-shadow:
    0 10px 30px rgba(0, 0, 0, 0.14),
    0 2px 6px rgba(0, 0, 0, 0.06),
    inset 0 1px 0 rgba(255, 255, 255, 0.6);
  color: var(--vellum-ink, #1d1d1f);
}

:global([data-resolved-theme="dark"]) .vellum-bubble-menu {
  background: var(--vellum-glass-bg, rgba(36, 36, 40, 0.88));
  border-color: rgba(255, 255, 255, 0.14);
  box-shadow:
    0 12px 32px rgba(0, 0, 0, 0.45),
    inset 0 1px 0 rgba(255, 255, 255, 0.12);
  color: var(--vellum-ink, #f5f5f7);
}

.vellum-bubble-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 9999px;
  background: transparent;
  color: inherit;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease, transform 90ms ease;
}

.vellum-bubble-btn:hover {
  background: rgba(128, 128, 128, 0.14);
}

.vellum-bubble-btn:active {
  transform: scale(0.93);
}

.vellum-bubble-open-link {
  width: auto;
  gap: 3px;
  padding: 0 8px;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--vellum-accent, #0066cc);
}

:global([data-resolved-theme="dark"]) .vellum-bubble-open-link {
  color: var(--vellum-accent, #2997ff);
}

.vellum-bubble-btn.is-active,
.vellum-bubble-btn.is-accent {
  background: var(--vellum-accent, #0066cc);
  color: #ffffff;
}

:global([data-resolved-theme="dark"]) .vellum-bubble-btn.is-active,
:global([data-resolved-theme="dark"]) .vellum-bubble-btn.is-accent {
  background: var(--vellum-accent, #2997ff);
}

.vellum-bubble-divider {
  width: 1px;
  height: 16px;
  margin: 0 3px;
  background: var(--vellum-border, rgba(0, 0, 0, 0.1));
}

:global([data-resolved-theme="dark"]) .vellum-bubble-divider {
  background: rgba(255, 255, 255, 0.14);
}

.vellum-bubble-link-form {
  display: flex;
  align-items: center;
  gap: 4px;
  padding-left: 4px;
}

.vellum-bubble-link-input {
  width: 200px;
  height: 26px;
  padding: 0 8px;
  border: none;
  border-radius: 9999px;
  background: rgba(128, 128, 128, 0.1);
  color: inherit;
  font-size: 12px;
  outline: none;
}

/* Seamless ProseMirror Reading/Editing Typography */
.vellum-editor-content :deep(.vellum-prosemirror) {
  min-height: 60vh;
  outline: none;
  font-family: var(
    --vellum-font-family,
    -apple-system,
    BlinkMacSystemFont,
    "SF Pro Text",
    "PingFang SC",
    "Microsoft YaHei",
    system-ui,
    sans-serif
  );
  font-size: var(--vellum-font-size, 17px);
  line-height: var(--vellum-line-height, 1.72);
  color: var(--vellum-ink, #1d1d1f);
  letter-spacing: -0.005em;
  word-wrap: break-word;
}

:global([data-resolved-theme="dark"]) .vellum-editor-content :deep(.vellum-prosemirror) {
  color: var(--vellum-ink, #f5f5f7);
}

:global([data-resolved-theme="sepia"]) .vellum-editor-content :deep(.vellum-prosemirror) {
  color: var(--vellum-ink, #2b2520);
}

.vellum-editor-content :deep(.vellum-prosemirror p.is-editor-empty:first-child::before) {
  content: attr(data-placeholder);
  float: left;
  color: var(--vellum-ink-secondary, #86868b);
  opacity: 0.65;
  pointer-events: none;
  height: 0;
}

.vellum-editor-content :deep(h1),
.vellum-editor-content :deep(h2),
.vellum-editor-content :deep(h3),
.vellum-editor-content :deep(h4),
.vellum-editor-content :deep(h5),
.vellum-editor-content :deep(h6) {
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.02em;
  margin-top: 1.6em;
  margin-bottom: 0.6em;
}

.vellum-editor-content :deep(h1) {
  font-size: 2em;
  margin-top: 0.4em;
  padding-bottom: 0.28em;
  border-bottom: 1px solid var(--vellum-border, rgba(0, 0, 0, 0.08));
}

.vellum-editor-content :deep(h2) {
  font-size: 1.52em;
  padding-bottom: 0.2em;
  border-bottom: 1px solid var(--vellum-border, rgba(0, 0, 0, 0.06));
}

.vellum-editor-content :deep(h3) {
  font-size: 1.24em;
}

.vellum-editor-content :deep(p) {
  margin: 0.85em 0;
}

.vellum-editor-content :deep(a) {
  color: var(--vellum-accent, #0066cc);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.vellum-editor-content :deep(blockquote) {
  margin: 1.1em 0;
  padding: 0.45em 1em;
  border-left: 3px solid var(--vellum-accent, #0066cc);
  background: var(--vellum-surface-soft, rgba(128, 128, 128, 0.05));
  border-radius: 0 10px 10px 0;
  color: var(--vellum-ink-secondary, #6e6e73);
}

.vellum-editor-content :deep(code) {
  padding: 0.16em 0.42em;
  border-radius: 6px;
  background: var(--vellum-code-bg, rgba(128, 128, 128, 0.12));
  font-family: ui-monospace, "Cascadia Code", "JetBrains Mono", Consolas, monospace;
  font-size: 0.88em;
}

.vellum-editor-content :deep(pre) {
  margin: 1.2em 0;
  padding: 14px 16px;
  border-radius: 12px;
  background: var(--vellum-code-bg, rgba(128, 128, 128, 0.09));
  border: 1px solid var(--vellum-border, rgba(0, 0, 0, 0.06));
  overflow-x: auto;
  font-family: ui-monospace, "Cascadia Code", "JetBrains Mono", Consolas, monospace;
  font-size: 0.88em;
  line-height: 1.6;
}

.vellum-editor-content :deep(pre code) {
  padding: 0;
  background: transparent;
  border-radius: 0;
  font-size: inherit;
}

.vellum-editor-content :deep(ul),
.vellum-editor-content :deep(ol) {
  padding-left: 1.55em;
  margin: 0.8em 0;
}

.vellum-editor-content :deep(ul) {
  list-style-type: disc;
}

.vellum-editor-content :deep(ol) {
  list-style-type: decimal;
}

.vellum-editor-content :deep(ul[data-type="taskList"]) {
  list-style: none;
  padding-left: 0.2em;
}

.vellum-editor-content :deep(ul[data-type="taskList"] li) {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0.35em 0;
}

.vellum-editor-content :deep(ul[data-type="taskList"] li > label) {
  flex-shrink: 0;
  margin-top: 0.25em;
  user-select: none;
}

.vellum-editor-content :deep(ul[data-type="taskList"] li > label input[type="checkbox"]) {
  width: 15px;
  height: 15px;
  accent-color: var(--vellum-accent, #0066cc);
  cursor: pointer;
}

.vellum-editor-content :deep(ul[data-type="taskList"] li > div) {
  flex: 1;
}

.vellum-editor-content :deep(ul[data-type="taskList"] li > div > p) {
  margin: 0;
}

.vellum-editor-content :deep(hr) {
  border: none;
  border-top: 1px solid var(--vellum-border, rgba(0, 0, 0, 0.1));
  margin: 1.8em 0;
}

.vellum-editor-content :deep(img) {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 1.2em auto;
  border-radius: 12px;
}

.vellum-editor-content :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 1.25em 0;
  font-size: 0.94em;
  overflow: hidden;
  border-radius: 10px;
}

.vellum-editor-content :deep(th),
.vellum-editor-content :deep(td) {
  border: 1px solid var(--vellum-border, rgba(0, 0, 0, 0.12));
  padding: 8px 12px;
  text-align: left;
  vertical-align: top;
}

.vellum-editor-content :deep(th) {
  font-weight: 600;
  background: var(--vellum-surface-soft, rgba(128, 128, 128, 0.07));
}

@media (prefers-reduced-transparency: reduce) {
  .vellum-bubble-menu {
    background: var(--vellum-surface, #ffffff);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }
}
</style>
