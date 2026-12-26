<script setup lang="ts">
import { computed, nextTick, ref, watch, type Component } from 'vue';
import {
  AlertTriangle,
  Asterisk,
  CheckSquare,
  ChevronRightSquare,
  Code2,
  FileCode2,
  FileText,
  GitBranch,
  Image,
  Info,
  Lightbulb,
  Link,
  Link2,
  ListTodo,
  ListTree,
  Minus,
  Quote,
  Sigma,
  Sparkles,
  Table,
} from 'lucide-vue-next';
import type { MarkdownTemplateId } from '@/types/vellum';
import type { TemplateDescriptor } from '@/utils/markdownTemplates';

const props = defineProps<{
  visible: boolean;
  query: string;
  x: number;
  y: number;
  items: readonly TemplateDescriptor[];
  activeIndex: number;
}>();

const emit = defineEmits<{
  (e: 'select', id: MarkdownTemplateId): void;
  (e: 'update:activeIndex', index: number): void;
  (e: 'close'): void;
}>();

const listRef = ref<HTMLElement | null>(null);

const ICON_MAP: Record<string, Component> = {
  Table,
  FileCode2,
  Code2,
  Quote,
  CheckSquare,
  ListTodo,
  Minus,
  Link,
  Link2,
  Image,
  ChevronRightSquare,
  GitBranch,
  Sigma,
  Info,
  Lightbulb,
  AlertTriangle,
  FileText,
  Asterisk,
  ListTree,
};

function resolveIcon(name: string): Component {
  return ICON_MAP[name] ?? Sparkles;
}

const MENU_WIDTH = 276;
const MENU_MAX_HEIGHT = 310;
const EDGE_MARGIN = 10;

const positionStyle = computed(() => {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  let left = props.x;
  let top = props.y + 6;

  if (left + MENU_WIDTH > vw - EDGE_MARGIN) {
    left = vw - MENU_WIDTH - EDGE_MARGIN;
  }
  if (left < EDGE_MARGIN) {
    left = EDGE_MARGIN;
  }

  if (top + MENU_MAX_HEIGHT > vh - EDGE_MARGIN) {
    // Flip above cursor line
    const flipped = props.y - MENU_MAX_HEIGHT - 26;
    top = flipped >= EDGE_MARGIN ? flipped : Math.max(EDGE_MARGIN, vh - MENU_MAX_HEIGHT - EDGE_MARGIN);
  }
  if (top < EDGE_MARGIN) {
    top = EDGE_MARGIN;
  }

  return {
    left: `${Math.round(left)}px`,
    top: `${Math.round(top)}px`,
    width: `${MENU_WIDTH}px`,
  };
});

watch(
  () => [props.visible, props.activeIndex] as const,
  ([visible, idx]) => {
    if (!visible) return;
    void nextTick(() => {
      const container = listRef.value;
      if (!container) return;
      const activeEl = container.querySelector<HTMLElement>(`[data-slash-index="${idx}"]`);
      if (activeEl && typeof activeEl.scrollIntoView === 'function') {
        activeEl.scrollIntoView({ block: 'nearest' });
      }
    });
  },
);
</script>

<template>
  <Transition name="vellum-slash-menu">
    <div
      v-if="visible"
      data-vellum-chrome="true"
      class="vellum-slash-menu liquid-glass-elevated fixed z-50 overflow-hidden rounded-[14px] text-[var(--vellum-ink)]"
      :style="positionStyle"
      role="listbox"
      aria-label="斜杠命令菜单"
      @mousedown.prevent
    >
      <!-- Header -->
      <div
        class="flex items-center justify-between border-b border-[var(--vellum-border-subtle)] px-3 py-1.5 text-[11px] text-[var(--vellum-ink-muted)]"
      >
        <span class="flex items-center gap-1.5 font-medium">
          <span
            class="inline-flex h-4 min-w-[16px] items-center justify-center rounded bg-[var(--vellum-accent-soft)] px-1 font-mono text-[10.5px] font-semibold text-[var(--vellum-accent)]"
          >
            /{{ query }}
          </span>
          <span>插入模板</span>
        </span>
        <span class="text-[10.5px]">↑↓ · Enter</span>
      </div>

      <!-- Command List -->
      <div ref="listRef" class="max-h-[268px] overflow-y-auto p-1">
        <template v-if="items.length > 0">
          <button
            v-for="(item, index) in items"
            :key="item.id"
            type="button"
            role="option"
            :aria-selected="index === activeIndex"
            :data-slash-index="index"
            class="flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-1.5 text-left transition-colors"
            :class="
              index === activeIndex
                ? 'bg-[var(--vellum-accent-soft)] text-[var(--vellum-accent)]'
                : 'text-[var(--vellum-ink)] hover:bg-[var(--vellum-surface-hover)]'
            "
            @mouseenter="emit('update:activeIndex', index)"
            @click="emit('select', item.id)"
          >
            <span
              class="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border border-[var(--vellum-border-subtle)]"
              :class="
                index === activeIndex
                  ? 'border-[var(--vellum-accent)]/25 bg-[var(--vellum-bg)]/80 text-[var(--vellum-accent)]'
                  : 'bg-[var(--vellum-surface)]/80 text-[var(--vellum-ink-secondary)]'
              "
            >
              <component :is="resolveIcon(item.icon)" :size="14" :stroke-width="1.8" />
            </span>

            <span class="min-w-0 flex-1">
              <span class="block truncate text-[12.5px] font-medium leading-tight">
                {{ item.label }}
              </span>
              <span
                class="mt-0.5 block truncate text-[11px] leading-tight"
                :class="
                  index === activeIndex
                    ? 'text-[var(--vellum-accent)]/80'
                    : 'text-[var(--vellum-ink-muted)]'
                "
              >
                {{ item.description }}
              </span>
            </span>

            <span
              class="shrink-0 font-mono text-[10px]"
              :class="
                index === activeIndex
                  ? 'text-[var(--vellum-accent)]/80'
                  : 'text-[var(--vellum-ink-muted)]'
              "
            >
              /{{ item.id }}
            </span>
          </button>
        </template>

        <div
          v-else
          class="px-3 py-5 text-center text-[12px] text-[var(--vellum-ink-muted)]"
        >
          未找到匹配的命令 “/{{ query }}”
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.vellum-slash-menu-enter-active,
.vellum-slash-menu-leave-active {
  transition:
    opacity 130ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 150ms cubic-bezier(0.22, 1, 0.36, 1);
}

.vellum-slash-menu-enter-from,
.vellum-slash-menu-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.98);
}
</style>
