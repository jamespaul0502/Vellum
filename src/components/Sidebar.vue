<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  ListTree,
  RefreshCw,
  Search,
  X,
} from 'lucide-vue-next';
import { getFileName, normalizePathKey, type SidebarTab } from '@/composables/useTabs';
import type { DirEntryNode, TocHeading } from '@/types/vellum';

const props = defineProps<{
  open: boolean;
  activeSection: SidebarTab;
  toc: TocHeading[];
  activeHeadingId: string | null;
  dirTree: DirEntryNode[];
  workspaceDir: string | null;
  activeFilePath: string | null;
}>();

const emit = defineEmits<{
  (e: 'update:activeSection', section: SidebarTab): void;
  (e: 'select-heading', id: string): void;
  (e: 'open-file', path: string): void;
  (e: 'open-folder'): void;
  (e: 'refresh-tree'): void;
  (e: 'file-contextmenu', payload: { event: MouseEvent; node: DirEntryNode }): void;
}>();

const WIDTH_STORAGE_KEY = 'vellum:sidebar-width:v1';
const MIN_WIDTH = 220;
const MAX_WIDTH = 380;

function loadWidth(): number {
  if (typeof window === 'undefined' || !window.localStorage) return 260;
  const raw = Number(window.localStorage.getItem(WIDTH_STORAGE_KEY));
  if (!Number.isFinite(raw)) return 260;
  return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, raw));
}

const width = ref<number>(loadWidth());
const isResizing = ref<boolean>(false);
const tocFilter = ref<string>('');
const expandedDirs = ref<Set<string>>(new Set());

const minHeadingLevel = computed(() => {
  if (props.toc.length === 0) return 1;
  return Math.min(...props.toc.map((h) => h.level));
});

const filteredToc = computed(() => {
  const query = tocFilter.value.trim().toLowerCase();
  if (!query) return props.toc;
  return props.toc.filter((h) => h.text.toLowerCase().includes(query));
});

const workspaceName = computed(() => {
  if (!props.workspaceDir) return '未打开目录';
  return getFileName(props.workspaceDir) || props.workspaceDir;
});

const activePathKey = computed(() =>
  props.activeFilePath ? normalizePathKey(props.activeFilePath) : '',
);

interface FlatTreeRow {
  node: DirEntryNode;
  depth: number;
  expanded: boolean;
  isActive: boolean;
}

function autoExpandToActive(nodes: DirEntryNode[], targetKey: string): boolean {
  let found = false;
  for (const node of nodes) {
    if (node.isDir) {
      const childFound = node.children ? autoExpandToActive(node.children, targetKey) : false;
      if (childFound) {
        expandedDirs.value.add(normalizePathKey(node.path));
        found = true;
      }
    } else if (normalizePathKey(node.path) === targetKey) {
      found = true;
    }
  }
  return found;
}

watch(
  () => [props.dirTree, props.activeFilePath] as const,
  ([tree, activePath]) => {
    // Auto-expand top-level folders if few
    if (tree.length <= 3) {
      for (const node of tree) {
        if (node.isDir) {
          expandedDirs.value.add(normalizePathKey(node.path));
        }
      }
    }
    if (activePath && tree.length > 0) {
      autoExpandToActive(tree, normalizePathKey(activePath));
    }
  },
  { immediate: true },
);

const flatTreeRows = computed<FlatTreeRow[]>(() => {
  const rows: FlatTreeRow[] = [];
  const walk = (nodes: DirEntryNode[], depth: number) => {
    for (const node of nodes) {
      const key = normalizePathKey(node.path);
      const expanded = node.isDir ? expandedDirs.value.has(key) : false;
      rows.push({
        node,
        depth,
        expanded,
        isActive: !node.isDir && key === activePathKey.value,
      });
      if (node.isDir && expanded && node.children && node.children.length > 0) {
        walk(node.children, depth + 1);
      }
    }
  };
  walk(props.dirTree, 0);
  return rows;
});

function toggleDir(node: DirEntryNode) {
  const key = normalizePathKey(node.path);
  const next = new Set(expandedDirs.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  expandedDirs.value = next;
}

function handleRowClick(row: FlatTreeRow) {
  if (row.node.isDir) {
    toggleDir(row.node);
  } else {
    emit('open-file', row.node.path);
  }
}

function handleRowContextMenu(event: MouseEvent, node: DirEntryNode) {
  event.preventDefault();
  event.stopPropagation();
  emit('file-contextmenu', { event, node });
}

// Smooth pointer drag resizing
let startX = 0;
let startWidth = 260;

function onResizePointerDown(event: PointerEvent) {
  event.preventDefault();
  isResizing.value = true;
  startX = event.clientX;
  startWidth = width.value;
  window.addEventListener('pointermove', onResizePointerMove);
  window.addEventListener('pointerup', onResizePointerUp);
}

function onResizePointerMove(event: PointerEvent) {
  if (!isResizing.value) return;
  const delta = event.clientX - startX;
  width.value = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, startWidth + delta));
}

function onResizePointerUp() {
  if (!isResizing.value) return;
  isResizing.value = false;
  window.removeEventListener('pointermove', onResizePointerMove);
  window.removeEventListener('pointerup', onResizePointerUp);
  try {
    window.localStorage.setItem(WIDTH_STORAGE_KEY, String(Math.round(width.value)));
  } catch {
    // Ignore storage error
  }
}

onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onResizePointerMove);
  window.removeEventListener('pointerup', onResizePointerUp);
});
</script>

<template>
  <aside
    data-vellum-chrome="true"
    class="vellum-sidebar relative flex h-full shrink-0 select-none flex-col overflow-hidden border-r border-[var(--vellum-border)] bg-[var(--vellum-surface)]"
    :class="[
      open ? 'opacity-100' : 'w-0 border-r-0 opacity-0 pointer-events-none',
      !isResizing ? 'transition-[width,opacity] duration-200 ease-out' : '',
    ]"
    :style="open ? { width: `${width}px` } : { width: '0px' }"
    :aria-hidden="!open"
  >
    <!-- Segmented View Switcher -->
    <div class="shrink-0 px-3 pt-3 pb-2">
      <div
        class="grid grid-cols-2 rounded-[9px] bg-[var(--vellum-surface-hover)] p-[2px]"
        role="tablist"
        aria-label="侧边栏视图切换"
      >
        <button
          type="button"
          role="tab"
          :aria-selected="activeSection === 'toc'"
          class="flex h-[26px] items-center justify-center gap-1.5 rounded-[7px] text-[12px] font-medium transition-all active:scale-[0.97]"
          :class="
            activeSection === 'toc'
              ? 'bg-[var(--vellum-surface-elevated)] text-[var(--vellum-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.07)]'
              : 'text-[var(--vellum-ink-secondary)] hover:text-[var(--vellum-ink)]'
          "
          @click="emit('update:activeSection', 'toc')"
        >
          <ListTree :size="13.5" :stroke-width="1.75" />
          <span>大纲</span>
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="activeSection === 'files'"
          class="flex h-[26px] items-center justify-center gap-1.5 rounded-[7px] text-[12px] font-medium transition-all active:scale-[0.97]"
          :class="
            activeSection === 'files'
              ? 'bg-[var(--vellum-surface-elevated)] text-[var(--vellum-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.07)]'
              : 'text-[var(--vellum-ink-secondary)] hover:text-[var(--vellum-ink)]'
          "
          @click="emit('update:activeSection', 'files')"
        >
          <Folder :size="13.5" :stroke-width="1.75" />
          <span>文件</span>
        </button>
      </div>
    </div>

    <!-- TOC View -->
    <div v-if="activeSection === 'toc'" class="flex min-h-0 flex-1 flex-col">
      <!-- TOC Filter -->
      <div v-if="toc.length > 0" class="shrink-0 px-3 pb-2">
        <div class="relative flex items-center">
          <Search
            :size="13"
            :stroke-width="1.75"
            class="pointer-events-none absolute left-2.5 text-[var(--vellum-ink-muted)]"
          />
          <input
            v-model="tocFilter"
            type="text"
            placeholder="筛选标题..."
            class="h-[28px] w-full rounded-[8px] border border-[var(--vellum-border-subtle)] bg-[var(--vellum-bg)] pl-7 pr-7 text-[12px] text-[var(--vellum-ink)] placeholder:text-[var(--vellum-ink-muted)] focus:border-[var(--vellum-accent)] focus:outline-none"
          />
          <button
            v-if="tocFilter"
            type="button"
            class="absolute right-2 text-[var(--vellum-ink-muted)] hover:text-[var(--vellum-ink)]"
            aria-label="清空筛选"
            @click="tocFilter = ''"
          >
            <X :size="12" :stroke-width="2" />
          </button>
        </div>
      </div>

      <!-- TOC List -->
      <nav
        v-if="filteredToc.length > 0"
        class="flex-1 overflow-y-auto px-2 pb-4"
        aria-label="文档目录大纲"
      >
        <button
          v-for="heading in filteredToc"
          :key="heading.id"
          type="button"
          class="group relative mb-0.5 flex w-full items-center rounded-[7px] py-1.5 pr-2.5 text-left text-[12.5px] leading-snug transition-colors active:scale-[0.99]"
          :class="
            heading.id === activeHeadingId
              ? 'bg-[var(--vellum-accent-soft)] font-medium text-[var(--vellum-accent)]'
              : 'text-[var(--vellum-ink-secondary)] hover:bg-[var(--vellum-surface-hover)] hover:text-[var(--vellum-ink)]'
          "
          :style="{ paddingLeft: `${10 + Math.max(0, heading.level - minHeadingLevel) * 12}px` }"
          :title="heading.text"
          @click="emit('select-heading', heading.id)"
        >
          <span
            v-if="heading.id === activeHeadingId"
            class="absolute left-1 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-[var(--vellum-accent)]"
          />
          <span class="truncate">{{ heading.text }}</span>
        </button>
      </nav>

      <div
        v-else
        class="flex flex-1 flex-col items-center justify-center px-4 text-center text-[12.5px] text-[var(--vellum-ink-muted)]"
      >
        <span>{{ toc.length === 0 ? '当前文档暂无标题大纲' : '未找到匹配的标题' }}</span>
      </div>
    </div>

    <!-- Files Tree View -->
    <div v-else class="flex min-h-0 flex-1 flex-col">
      <!-- Workspace Header -->
      <div
        class="flex shrink-0 items-center justify-between border-b border-[var(--vellum-border-subtle)] px-3 pb-2"
      >
        <span
          class="truncate text-[11.5px] font-semibold tracking-tight text-[var(--vellum-ink-secondary)]"
          :title="workspaceDir || undefined"
        >
          {{ workspaceName }}
        </span>
        <div class="flex shrink-0 items-center gap-0.5">
          <button
            v-if="workspaceDir"
            type="button"
            class="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--vellum-ink-secondary)] hover:bg-[var(--vellum-surface-hover)] hover:text-[var(--vellum-ink)] active:scale-[0.95]"
            title="刷新目录"
            aria-label="刷新目录"
            @click="emit('refresh-tree')"
          >
            <RefreshCw :size="12.5" :stroke-width="1.75" />
          </button>
          <button
            type="button"
            class="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--vellum-ink-secondary)] hover:bg-[var(--vellum-surface-hover)] hover:text-[var(--vellum-ink)] active:scale-[0.95]"
            title="切换文件夹"
            aria-label="打开文件夹"
            @click="emit('open-folder')"
          >
            <FolderOpen :size="13" :stroke-width="1.75" />
          </button>
        </div>
      </div>

      <!-- Tree List -->
      <div v-if="flatTreeRows.length > 0" class="flex-1 overflow-y-auto px-2 py-2">
        <button
          v-for="row in flatTreeRows"
          :key="row.node.path"
          type="button"
          class="mb-0.5 flex w-full items-center gap-1.5 rounded-[7px] py-1.5 pr-2 text-left text-[12.5px] transition-colors active:scale-[0.99]"
          :class="
            row.isActive
              ? 'bg-[var(--vellum-accent-soft)] font-medium text-[var(--vellum-accent)]'
              : 'text-[var(--vellum-ink-secondary)] hover:bg-[var(--vellum-surface-hover)] hover:text-[var(--vellum-ink)]'
          "
          :style="{ paddingLeft: `${8 + row.depth * 14}px` }"
          :title="row.node.path"
          @click="handleRowClick(row)"
          @contextmenu="handleRowContextMenu($event, row.node)"
        >
          <template v-if="row.node.isDir">
            <ChevronDown
              v-if="row.expanded"
              :size="13"
              :stroke-width="1.75"
              class="shrink-0 opacity-70"
            />
            <ChevronRight v-else :size="13" :stroke-width="1.75" class="shrink-0 opacity-70" />
            <FolderOpen
              v-if="row.expanded"
              :size="14"
              :stroke-width="1.75"
              class="shrink-0 text-[var(--vellum-accent)] opacity-85"
            />
            <Folder v-else :size="14" :stroke-width="1.75" class="shrink-0 opacity-75" />
          </template>
          <template v-else>
            <span class="w-[13px] shrink-0" />
            <FileText :size="13.5" :stroke-width="1.75" class="shrink-0 opacity-75" />
          </template>
          <span class="truncate">{{ row.node.name }}</span>
        </button>
      </div>

      <div
        v-else
        class="flex flex-1 flex-col items-center justify-center gap-2.5 px-4 text-center text-[12.5px] text-[var(--vellum-ink-muted)]"
      >
        <span>{{ workspaceDir ? '此目录中没有 Markdown 文件' : '尚未打开文件夹' }}</span>
        <button
          type="button"
          class="rounded-full bg-[var(--vellum-accent-soft)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--vellum-accent)] transition-all hover:opacity-90 active:scale-[0.97]"
          @click="emit('open-folder')"
        >
          打开文件夹
        </button>
      </div>
    </div>

    <!-- Right Resize Handle -->
    <div
      class="absolute top-0 right-0 bottom-0 w-[5px] cursor-col-resize transition-colors hover:bg-[var(--vellum-accent)]/30"
      :class="{ 'bg-[var(--vellum-accent)]/40': isResizing }"
      @pointerdown="onResizePointerDown"
    />
  </aside>
</template>
