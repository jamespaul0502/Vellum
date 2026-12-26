<script setup lang="ts">
import { AlignLeft, Hash, Map, Maximize2, Minimize2, WrapText } from 'lucide-vue-next';
import type { ReaderSettings } from '@/types/vellum';

defineProps<{
  line: number;
  column: number;
  selectionLength: number;
  words: number;
  chars: number;
  readingMinutes: number;
  lineNumbers: boolean;
  wordWrap: boolean;
  centered: boolean;
  minimap: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:settings', patch: Partial<ReaderSettings>): void;
  (e: 'align-table'): void;
}>();
</script>

<template>
  <footer
    data-vellum-chrome="true"
    class="vellum-source-statusbar flex h-[28px] shrink-0 items-center justify-between gap-3 border-t border-[var(--vellum-border)] bg-[var(--vellum-surface)]/80 px-3 text-[11.5px] text-[var(--vellum-ink-secondary)] select-none"
    aria-label="源码编辑器状态栏"
  >
    <!-- Left: Cursor & Document Statistics -->
    <div class="flex min-w-0 items-center gap-2 truncate tabular-nums">
      <span class="font-medium text-[var(--vellum-ink)]/85">
        行 {{ line }}, 列 {{ column }}
      </span>
      <template v-if="selectionLength > 0">
        <span class="text-[var(--vellum-ink-muted)]">·</span>
        <span class="text-[var(--vellum-accent)]">已选 {{ selectionLength }} 字符</span>
      </template>
      <span class="text-[var(--vellum-ink-muted)]">·</span>
      <span>{{ words }} 字</span>
      <span class="hidden text-[var(--vellum-ink-muted)] sm:inline">·</span>
      <span class="hidden sm:inline">{{ chars }} 字符</span>
      <span class="hidden text-[var(--vellum-ink-muted)] md:inline">·</span>
      <span class="hidden md:inline">约 {{ readingMinutes }} 分钟</span>
    </div>

    <!-- Right: Compact Toggle Pills & Table Alignment -->
    <div class="flex shrink-0 items-center gap-1">
      <button
        type="button"
        class="inline-flex h-[20px] items-center gap-1 rounded-[5px] px-1.5 text-[11px] transition-colors active:scale-[0.97]"
        :class="
          lineNumbers
            ? 'bg-[var(--vellum-accent-soft)] font-medium text-[var(--vellum-accent)]'
            : 'text-[var(--vellum-ink-secondary)] hover:bg-[var(--vellum-surface-hover)] hover:text-[var(--vellum-ink)]'
        "
        :aria-pressed="lineNumbers"
        title="切换行号显示"
        @click="emit('update:settings', { sourceLineNumbers: !lineNumbers })"
      >
        <Hash :size="11" :stroke-width="1.9" />
        <span>行号</span>
      </button>

      <button
        type="button"
        class="inline-flex h-[20px] items-center gap-1 rounded-[5px] px-1.5 text-[11px] transition-colors active:scale-[0.97]"
        :class="
          wordWrap
            ? 'bg-[var(--vellum-accent-soft)] font-medium text-[var(--vellum-accent)]'
            : 'text-[var(--vellum-ink-secondary)] hover:bg-[var(--vellum-surface-hover)] hover:text-[var(--vellum-ink)]'
        "
        :aria-pressed="wordWrap"
        title="切换自动换行"
        @click="emit('update:settings', { sourceWordWrap: !wordWrap })"
      >
        <WrapText :size="11" :stroke-width="1.9" />
        <span>换行</span>
      </button>

      <button
        type="button"
        class="inline-flex h-[20px] items-center gap-1 rounded-[5px] px-1.5 text-[11px] transition-colors active:scale-[0.97]"
        :class="
          centered
            ? 'bg-[var(--vellum-accent-soft)] font-medium text-[var(--vellum-accent)]'
            : 'text-[var(--vellum-ink-secondary)] hover:bg-[var(--vellum-surface-hover)] hover:text-[var(--vellum-ink)]'
        "
        :aria-pressed="centered"
        :title="centered ? '当前居中排版，点击切换为全宽' : '当前全宽排版，点击切换为居中'"
        @click="emit('update:settings', { sourceCentered: !centered })"
      >
        <Minimize2 v-if="centered" :size="11" :stroke-width="1.9" />
        <Maximize2 v-else :size="11" :stroke-width="1.9" />
        <span>{{ centered ? '居中' : '全宽' }}</span>
      </button>

      <button
        type="button"
        class="inline-flex h-[20px] items-center gap-1 rounded-[5px] px-1.5 text-[11px] transition-colors active:scale-[0.97]"
        :class="
          minimap
            ? 'bg-[var(--vellum-accent-soft)] font-medium text-[var(--vellum-accent)]'
            : 'text-[var(--vellum-ink-secondary)] hover:bg-[var(--vellum-surface-hover)] hover:text-[var(--vellum-ink)]'
        "
        :aria-pressed="minimap"
        title="切换右侧代码缩略图"
        @click="emit('update:settings', { sourceMinimap: !minimap })"
      >
        <Map :size="11" :stroke-width="1.9" />
        <span>缩略图</span>
      </button>

      <div class="mx-0.5 h-3 w-px bg-[var(--vellum-border)]" />

      <button
        type="button"
        class="inline-flex h-[20px] items-center gap-1 rounded-[5px] px-1.5 text-[11px] text-[var(--vellum-ink-secondary)] transition-colors hover:bg-[var(--vellum-surface-hover)] hover:text-[var(--vellum-ink)] active:scale-[0.97]"
        title="对齐光标所在的 Markdown 表格列宽"
        @click="emit('align-table')"
      >
        <AlignLeft :size="11" :stroke-width="1.9" />
        <span>对齐表格</span>
      </button>
    </div>
  </footer>
</template>
