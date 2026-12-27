<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch, type Component } from 'vue';
import {
  AlertTriangle,
  AlignJustify,
  Asterisk,
  Bold,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Code,
  FileText,
  GitBranch,
  Heading,
  Heading1,
  Heading2,
  Heading3,
  Image,
  Info,
  Italic,
  Lightbulb,
  Link,
  List,
  ListOrdered,
  ListTree,
  Minus,
  PanelTopOpen,
  Plus,
  Quote,
  Search,
  Sigma,
  SquareChevronRight,
  Strikethrough,
} from 'lucide-vue-next';
import type {
  EditViewMode,
  EditorFormatCommand,
  EditorTemplatePayload,
  MarkdownTemplateId,
} from '@/types/vellum';

const props = defineProps<{
  mode: EditViewMode;
  open: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'format', cmd: EditorFormatCommand): void;
  (e: 'insert-template', payload: EditorTemplatePayload): void;
  (e: 'open-find', withReplace: boolean): void;
  (e: 'align-table'): void;
}>();

type ActivePopover = 'heading' | 'insert' | null;

const rootRef = ref<HTMLElement | null>(null);
const activePopover = ref<ActivePopover>(null);

// Interactive table grid picker state (up to 6x6 + custom rows/cols)
const GRID_MAX = 6;
const hoverRows = ref(0);
const hoverCols = ref(0);
const customRows = ref(3);
const customCols = ref(3);

const HEADING_OPTIONS: Array<{ cmd: EditorFormatCommand; label: string; tag: string; icon: Component }> = [
  { cmd: 'heading-1', label: '一级标题', tag: 'H1', icon: Heading1 },
  { cmd: 'heading-2', label: '二级标题', tag: 'H2', icon: Heading2 },
  { cmd: 'heading-3', label: '三级标题', tag: 'H3', icon: Heading3 },
];

const INLINE_ACTIONS: Array<{ cmd: EditorFormatCommand; title: string; icon: Component }> = [
  { cmd: 'bold', title: '加粗 (Ctrl+B)', icon: Bold },
  { cmd: 'italic', title: '斜体 (Ctrl+I)', icon: Italic },
  { cmd: 'strikethrough', title: '删除线 (Ctrl+Shift+X)', icon: Strikethrough },
  { cmd: 'inline-code', title: '行内代码 (Ctrl+`)', icon: Code },
];

const BLOCK_ACTIONS: Array<{ cmd: EditorFormatCommand; title: string; icon: Component }> = [
  { cmd: 'blockquote', title: '引用块', icon: Quote },
  { cmd: 'bullet-list', title: '无序列表', icon: List },
  { cmd: 'ordered-list', title: '有序列表', icon: ListOrdered },
  { cmd: 'task-list', title: '任务清单', icon: CheckSquare },
  { cmd: 'link', title: '链接 (Ctrl+K)', icon: Link },
  { cmd: 'image', title: '图片', icon: Image },
];

const CODE_LANG_CHIPS: Array<{ id: string; label: string }> = [
  { id: 'ts', label: 'TS' },
  { id: 'js', label: 'JS' },
  { id: 'python', label: 'Python' },
  { id: 'rust', label: 'Rust' },
  { id: 'bash', label: 'Bash' },
  { id: 'json', label: 'JSON' },
  { id: 'sql', label: 'SQL' },
  { id: '', label: '纯文本' },
];

const QUICK_TEMPLATES: Array<{ id: MarkdownTemplateId; label: string; icon: Component }> = [
  { id: 'mermaid', label: 'Mermaid 流程图', icon: GitBranch },
  { id: 'math', label: 'KaTeX 公式块', icon: Sigma },
  { id: 'callout-note', label: '提示块 NOTE', icon: Info },
  { id: 'callout-tip', label: '技巧块 TIP', icon: Lightbulb },
  { id: 'callout-warning', label: '警告块 WARNING', icon: AlertTriangle },
  { id: 'details', label: '折叠详情块', icon: SquareChevronRight },
  { id: 'hr', label: '分割线', icon: Minus },
  { id: 'frontmatter', label: 'YAML Frontmatter', icon: FileText },
  { id: 'footnote', label: '脚注', icon: Asterisk },
  { id: 'toc', label: '目录 (TOC)', icon: ListTree },
];

function togglePopover(name: Exclude<ActivePopover, null>) {
  activePopover.value = activePopover.value === name ? null : name;
  if (activePopover.value === 'insert') {
    hoverRows.value = 0;
    hoverCols.value = 0;
  }
}

function closePopovers() {
  activePopover.value = null;
}

function handleFormat(cmd: EditorFormatCommand) {
  closePopovers();
  emit('format', cmd);
}

function handleGridPick(rows: number, cols: number) {
  closePopovers();
  emit('insert-template', { id: 'table', options: { rows, cols } });
}

function handleCustomTableInsert() {
  const rows = Math.min(20, Math.max(1, Math.round(Number(customRows.value) || 3)));
  const cols = Math.min(12, Math.max(1, Math.round(Number(customCols.value) || 3)));
  customRows.value = rows;
  customCols.value = cols;
  closePopovers();
  emit('insert-template', { id: 'table', options: { rows, cols } });
}

function handleCodeBlockInsert(language: string) {
  closePopovers();
  emit('insert-template', { id: 'code-block', options: { language } });
}

function handleQuickTemplate(id: MarkdownTemplateId) {
  closePopovers();
  emit('insert-template', { id });
}

function handleOutsidePointerDown(event: PointerEvent) {
  if (!activePopover.value) return;
  const target = event.target as Node | null;
  if (target && rootRef.value?.contains(target)) {
    return;
  }
  closePopovers();
}

function handleKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape' && activePopover.value) {
    event.preventDefault();
    event.stopPropagation();
    closePopovers();
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) {
      closePopovers();
    }
  },
);

onMounted(() => {
  window.addEventListener('pointerdown', handleOutsidePointerDown, true);
  window.addEventListener('keydown', handleKeyDown, true);
});

onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', handleOutsidePointerDown, true);
  window.removeEventListener('keydown', handleKeyDown, true);
});
</script>

<template>
  <div ref="rootRef" data-vellum-chrome="true" class="vellum-edit-toolbar-host">
    <!-- Expanded Top-Center Liquid Glass Pill -->
    <Transition name="vellum-toolbar-pill">
      <div
        v-if="open"
        role="toolbar"
        aria-label="编辑工具栏"
        class="vellum-edit-toolbar liquid-glass-elevated absolute top-3 left-1/2 z-30 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-0.5 rounded-[14px] px-1.5 py-1 select-none"
        @contextmenu.prevent.stop
      >
        <!-- Heading Dropdown -->
        <div class="relative">
          <button
            type="button"
            class="toolbar-btn toolbar-btn--labeled"
            :class="{ 'is-active': activePopover === 'heading' }"
            title="标题层级"
            aria-label="标题层级"
            :aria-expanded="activePopover === 'heading'"
            @mousedown.prevent
            @click="togglePopover('heading')"
          >
            <Heading :size="14.5" :stroke-width="1.85" />
            <ChevronDown :size="11.5" :stroke-width="2" class="opacity-70" />
          </button>

          <Transition name="vellum-tb-pop">
            <div
              v-if="activePopover === 'heading'"
              role="menu"
              aria-label="选择标题层级"
              class="vellum-tb-popover liquid-glass-elevated absolute left-0 top-[calc(100%+8px)] z-40 w-[148px] rounded-[13px] p-1"
            >
              <button
                v-for="item in HEADING_OPTIONS"
                :key="item.cmd"
                type="button"
                role="menuitem"
                class="tb-menu-row"
                @mousedown.prevent
                @click="handleFormat(item.cmd)"
              >
                <span class="flex items-center gap-2">
                  <component :is="item.icon" :size="14.5" :stroke-width="1.8" class="opacity-85" />
                  <span>{{ item.label }}</span>
                </span>
                <span class="text-[10.5px] font-medium text-[var(--vellum-ink-muted)]">
                  {{ item.tag }}
                </span>
              </button>
            </div>
          </Transition>
        </div>

        <!-- Inline Formatting -->
        <button
          v-for="act in INLINE_ACTIONS"
          :key="act.cmd"
          type="button"
          class="toolbar-btn"
          :title="act.title"
          :aria-label="act.title"
          @mousedown.prevent
          @click="handleFormat(act.cmd)"
        >
          <component :is="act.icon" :size="14.5" :stroke-width="1.8" />
        </button>

        <div class="toolbar-divider" />

        <!-- Block Formatting -->
        <button
          v-for="act in BLOCK_ACTIONS"
          :key="act.cmd"
          type="button"
          class="toolbar-btn"
          :title="act.title"
          :aria-label="act.title"
          @mousedown.prevent
          @click="handleFormat(act.cmd)"
        >
          <component :is="act.icon" :size="14.5" :stroke-width="1.8" />
        </button>

        <div class="toolbar-divider" />

        <!-- Insert Template Popover -->
        <div class="relative">
          <button
            type="button"
            class="toolbar-btn toolbar-btn--insert"
            :class="{ 'is-active': activePopover === 'insert' }"
            title="插入表格、代码块与常用模板"
            aria-label="插入模板"
            :aria-expanded="activePopover === 'insert'"
            @mousedown.prevent
            @click="togglePopover('insert')"
          >
            <Plus :size="13.5" :stroke-width="2" class="shrink-0" />
            <span>插入</span>
            <ChevronDown :size="11.5" :stroke-width="2" class="shrink-0 opacity-70" />
          </button>

          <Transition name="vellum-tb-pop">
            <div
              v-if="activePopover === 'insert'"
              role="dialog"
              aria-label="插入模板面板"
              class="vellum-tb-popover vellum-insert-popover liquid-glass-elevated absolute right-0 top-[calc(100%+8px)] z-40 w-[308px] rounded-[16px] p-3"
            >
              <!-- 1. Table Grid Picker + Custom Rows x Cols -->
              <div class="mb-3">
                <div class="mb-1.5 flex items-center justify-between">
                  <span class="tb-section-label">表格</span>
                  <span class="text-[11px] font-medium tabular-nums text-[var(--vellum-accent)]">
                    {{ hoverRows || customRows }} × {{ hoverCols || customCols }} 表格
                  </span>
                </div>

                <div
                  class="tb-table-grid mb-2"
                  @pointerleave="
                    hoverRows = 0;
                    hoverCols = 0;
                  "
                >
                  <template v-for="r in GRID_MAX" :key="`row-${r}`">
                    <button
                      v-for="c in GRID_MAX"
                      :key="`cell-${r}-${c}`"
                      type="button"
                      class="tb-grid-cell"
                      :class="{ 'is-lit': r <= hoverRows && c <= hoverCols }"
                      :title="`插入 ${r} × ${c} 表格`"
                      :aria-label="`插入 ${r} 行 ${c} 列表格`"
                      @pointerenter="
                        hoverRows = r;
                        hoverCols = c;
                      "
                      @mousedown.prevent
                      @click="handleGridPick(r, c)"
                    />
                  </template>
                </div>

                <form class="flex items-center gap-1.5" @submit.prevent="handleCustomTableInsert">
                  <label class="sr-only" for="vellum-tbl-rows">行数</label>
                  <input
                    id="vellum-tbl-rows"
                    v-model.number="customRows"
                    type="number"
                    min="1"
                    max="20"
                    class="tb-num-input"
                    aria-label="自定义表格行数"
                  />
                  <span class="text-[11px] text-[var(--vellum-ink-muted)]">×</span>
                  <label class="sr-only" for="vellum-tbl-cols">列数</label>
                  <input
                    id="vellum-tbl-cols"
                    v-model.number="customCols"
                    type="number"
                    min="1"
                    max="12"
                    class="tb-num-input"
                    aria-label="自定义表格列数"
                  />
                  <span class="text-[11px] text-[var(--vellum-ink-secondary)]">行×列</span>
                  <button type="submit" class="tb-inline-submit ml-auto">插入</button>
                </form>
              </div>

              <div class="tb-popover-sep" />

              <!-- 2. Code Block Language Chips -->
              <div class="my-2.5">
                <div class="tb-section-label mb-1.5">代码块</div>
                <div class="flex flex-wrap gap-1">
                  <button
                    v-for="lang in CODE_LANG_CHIPS"
                    :key="lang.label"
                    type="button"
                    class="tb-lang-chip"
                    @mousedown.prevent
                    @click="handleCodeBlockInsert(lang.id)"
                  >
                    {{ lang.label }}
                  </button>
                </div>
              </div>

              <div class="tb-popover-sep" />

              <!-- 3. Quick Templates -->
              <div class="mt-2.5">
                <div class="tb-section-label mb-1.5">快捷模板</div>
                <div class="grid grid-cols-2 gap-1">
                  <button
                    v-for="tpl in QUICK_TEMPLATES"
                    :key="tpl.id"
                    type="button"
                    class="tb-template-btn"
                    @mousedown.prevent
                    @click="handleQuickTemplate(tpl.id)"
                  >
                    <component :is="tpl.icon" :size="13.5" :stroke-width="1.8" class="shrink-0 opacity-80" />
                    <span class="truncate">{{ tpl.label }}</span>
                  </button>
                </div>
              </div>
            </div>
          </Transition>
        </div>

        <!-- Source-only Utility Buttons -->
        <template v-if="mode === 'source'">
          <div class="toolbar-divider" />
          <button
            type="button"
            class="toolbar-btn"
            title="对齐当前表格"
            aria-label="对齐当前表格"
            @mousedown.prevent
            @click="emit('align-table')"
          >
            <AlignJustify :size="14.5" :stroke-width="1.8" />
          </button>
          <button
            type="button"
            class="toolbar-btn"
            title="查找与替换 (Ctrl+H)"
            aria-label="查找与替换"
            @mousedown.prevent
            @click="emit('open-find', true)"
          >
            <Search :size="14.5" :stroke-width="1.8" />
          </button>
        </template>

        <div class="toolbar-divider" />

        <!-- Collapse Button -->
        <button
          type="button"
          class="toolbar-btn"
          title="收起编辑工具栏"
          aria-label="收起编辑工具栏"
          @mousedown.prevent
          @click="emit('update:open', false)"
        >
          <ChevronUp :size="14.5" :stroke-width="1.9" />
        </button>
      </div>
    </Transition>

    <!-- Collapsed Unobtrusive Pill Trigger -->
    <Transition name="vellum-toolbar-trigger">
      <button
        v-if="!open"
        type="button"
        class="vellum-toolbar-collapsed-btn liquid-glass-elevated absolute top-3 right-5 z-30 flex h-[30px] items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium text-[var(--vellum-ink-secondary)] select-none"
        title="展开编辑工具栏"
        aria-label="展开编辑工具栏"
        @mousedown.prevent
        @click="emit('update:open', true)"
        @contextmenu.prevent.stop
      >
        <PanelTopOpen :size="14" :stroke-width="1.8" />
        <span>工具栏</span>
      </button>
    </Transition>
  </div>
</template>

<style scoped>
.vellum-edit-toolbar {
  width: max-content;
  box-shadow:
    var(--vellum-glass-shadow),
    inset 0 1px 0 rgba(255, 255, 255, 0.52);
  color: var(--vellum-ink);
}

:global([data-resolved-theme="dark"]) .vellum-edit-toolbar {
  box-shadow:
    var(--vellum-glass-shadow),
    inset 0 1px 0 rgba(255, 255, 255, 0.11);
}

.toolbar-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  white-space: nowrap;
  height: 28px;
  min-width: 28px;
  padding: 0 6px;
  border: none;
  border-radius: 9px;
  background: transparent;
  color: var(--vellum-ink-secondary);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease, transform 90ms ease;
}

.toolbar-btn:hover {
  background: var(--vellum-surface-hover);
  color: var(--vellum-ink);
}

.toolbar-btn:active {
  transform: scale(0.95);
}

.toolbar-btn.is-active {
  background: var(--vellum-accent-soft);
  color: var(--vellum-accent);
}

.toolbar-btn--labeled {
  gap: 2px;
  padding: 0 7px;
}

.toolbar-btn--insert {
  gap: 4px;
  padding: 0 9px;
  color: var(--vellum-ink);
}

.toolbar-divider {
  width: 1px;
  height: 16px;
  margin: 0 3px;
  flex-shrink: 0;
  background: var(--vellum-border);
}

.vellum-toolbar-collapsed-btn {
  border: 1px solid var(--vellum-glass-border);
  box-shadow:
    0 6px 20px rgba(0, 0, 0, 0.09),
    inset 0 1px 0 rgba(255, 255, 255, 0.5);
  cursor: pointer;
  transition: color 140ms ease, background-color 140ms ease, transform 100ms ease;
}

.vellum-toolbar-collapsed-btn:hover {
  color: var(--vellum-ink);
}

.vellum-toolbar-collapsed-btn:active {
  transform: scale(0.96);
}

:global([data-resolved-theme="dark"]) .vellum-toolbar-collapsed-btn {
  box-shadow:
    0 8px 24px rgba(0, 0, 0, 0.42),
    inset 0 1px 0 rgba(255, 255, 255, 0.12);
}

.vellum-tb-popover {
  box-shadow:
    var(--vellum-glass-shadow),
    inset 0 1px 0 rgba(255, 255, 255, 0.52);
  color: var(--vellum-ink);
  transform-origin: top center;
}

.vellum-insert-popover {
  max-height: min(76vh, 460px);
  overflow-y: auto;
  transform-origin: top right;
}

:global([data-resolved-theme="dark"]) .vellum-tb-popover {
  box-shadow:
    var(--vellum-glass-shadow),
    inset 0 1px 0 rgba(255, 255, 255, 0.11);
}

.tb-menu-row {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 9px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--vellum-ink);
  font-size: 12.5px;
  cursor: pointer;
  transition: background-color 110ms ease, color 110ms ease, transform 90ms ease;
}

.tb-menu-row:hover {
  background: var(--vellum-accent-soft);
  color: var(--vellum-accent);
}

.tb-menu-row:active {
  transform: scale(0.98);
}

.tb-section-label {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--vellum-ink-secondary);
}

.tb-table-grid {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 4px;
}

.tb-grid-cell {
  height: 22px;
  border-radius: 5px;
  border: 1px solid var(--vellum-border);
  background: var(--vellum-surface-hover);
  cursor: pointer;
  transition: background-color 80ms ease, border-color 80ms ease, transform 80ms ease;
}

.tb-grid-cell.is-lit {
  background: var(--vellum-accent-soft);
  border-color: var(--vellum-accent);
}

.tb-grid-cell:active {
  transform: scale(0.94);
}

.tb-num-input {
  width: 46px;
  height: 24px;
  padding: 0 6px;
  border-radius: 7px;
  border: 1px solid var(--vellum-border);
  background: var(--vellum-surface);
  color: var(--vellum-ink);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.tb-inline-submit {
  height: 24px;
  padding: 0 10px;
  border: none;
  border-radius: 7px;
  background: var(--vellum-accent);
  color: #ffffff;
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  transition: filter 120ms ease, transform 90ms ease;
}

.tb-inline-submit:hover {
  filter: brightness(1.06);
}

.tb-inline-submit:active {
  transform: scale(0.96);
}

.tb-popover-sep {
  height: 1px;
  background: var(--vellum-border-subtle);
}

.tb-lang-chip {
  height: 23px;
  padding: 0 8px;
  border-radius: 7px;
  border: 1px solid var(--vellum-border);
  background: var(--vellum-surface-hover);
  color: var(--vellum-ink);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 110ms ease, border-color 110ms ease, color 110ms ease, transform 90ms ease;
}

.tb-lang-chip:hover {
  background: var(--vellum-accent-soft);
  border-color: var(--vellum-accent);
  color: var(--vellum-accent);
}

.tb-lang-chip:active {
  transform: scale(0.95);
}

.tb-template-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--vellum-ink);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  transition: background-color 110ms ease, color 110ms ease, transform 90ms ease;
}

.tb-template-btn:hover {
  background: var(--vellum-surface-hover);
  color: var(--vellum-accent);
}

.tb-template-btn:active {
  transform: scale(0.97);
}

/* Transitions */
.vellum-toolbar-pill-enter-active,
.vellum-toolbar-pill-leave-active {
  transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 190ms cubic-bezier(0.22, 1, 0.36, 1);
}

.vellum-toolbar-pill-enter-from,
.vellum-toolbar-pill-leave-to {
  opacity: 0;
  transform: translate(-50%, -8px) scale(0.96);
}

.vellum-toolbar-trigger-enter-active,
.vellum-toolbar-trigger-leave-active {
  transition: opacity 170ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.vellum-toolbar-trigger-enter-from,
.vellum-toolbar-trigger-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.94);
}

.vellum-tb-pop-enter-active,
.vellum-tb-pop-leave-active {
  transition: opacity 140ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 150ms cubic-bezier(0.22, 1, 0.36, 1);
}

.vellum-tb-pop-enter-from,
.vellum-tb-pop-leave-to {
  opacity: 0;
  transform: scale(0.96) translateY(-4px);
}

@media print {
  .vellum-edit-toolbar-host {
    display: none !important;
  }
}
</style>
