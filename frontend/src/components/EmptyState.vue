<script setup lang="ts">
import { Clock, FileText, FolderOpen, Settings, Sparkles, Upload, X } from 'lucide-vue-next';
import { getDirName, type RecentFileEntry } from '@/composables/useTabs';

defineProps<{
  recentFiles: RecentFileEntry[];
}>();

const emit = defineEmits<{
  (e: 'open-file'): void;
  (e: 'open-folder'): void;
  (e: 'open-recent', path: string): void;
  (e: 'remove-recent', path: string): void;
  (e: 'clear-recent'): void;
  (e: 'open-settings'): void;
}>();
</script>

<template>
  <div
    class="flex h-full w-full flex-col items-center justify-center overflow-y-auto bg-[var(--vellum-bg)] px-6 py-10 select-none"
  >
    <div class="flex w-full max-w-[540px] flex-col items-center">
      <!-- Subtle Vellum Brand Emblem -->
      <div
        class="mb-5 flex h-14 w-14 items-center justify-center rounded-[16px] border border-[var(--vellum-border)] bg-[var(--vellum-surface)] text-[var(--vellum-accent)] shadow-xs"
      >
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" />
          <path d="M8 7h8" />
          <path d="M8 11h5" />
        </svg>
      </div>

      <h1 class="apple-display text-[28px] text-[var(--vellum-ink)]">Vellum</h1>
      <p class="mt-1.5 text-[14px] text-[var(--vellum-ink-secondary)]">
        轻量、秒开的本地 Markdown 阅读与即时渲染写作空间
      </p>

      <!-- Primary & Secondary Pill Actions -->
      <div class="mt-7 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          class="inline-flex h-[38px] items-center gap-2 rounded-full bg-[var(--vellum-accent)] px-5 text-[13.5px] font-medium text-white shadow-xs transition-all hover:bg-[var(--vellum-accent-hover)] active:scale-[0.97]"
          @click="emit('open-file')"
        >
          <FileText :size="15.5" :stroke-width="1.75" />
          <span>打开 Markdown 文件</span>
        </button>

        <button
          type="button"
          class="inline-flex h-[38px] items-center gap-2 rounded-full border border-[var(--vellum-border)] bg-[var(--vellum-surface)] px-5 text-[13.5px] font-medium text-[var(--vellum-ink)] transition-all hover:bg-[var(--vellum-surface-hover)] active:scale-[0.97]"
          @click="emit('open-folder')"
        >
          <FolderOpen :size="15.5" :stroke-width="1.75" />
          <span>打开文件夹</span>
        </button>
      </div>

      <!-- Quiet Drag & Drop Hint -->
      <div
        class="mt-6 flex w-full items-center justify-center gap-2 rounded-[14px] border border-dashed border-[var(--vellum-border)] bg-[var(--vellum-surface)]/55 px-4 py-3 text-[12.5px] text-[var(--vellum-ink-secondary)]"
      >
        <Upload :size="14" :stroke-width="1.75" class="text-[var(--vellum-ink-muted)]" />
        <span>将 .md 文件或文件夹直接拖入窗口即可瞬时阅读</span>
      </div>

      <!-- Recent Files List -->
      <section
        v-if="recentFiles.length > 0"
        class="mt-7 w-full overflow-hidden rounded-[16px] border border-[var(--vellum-border)] bg-[var(--vellum-surface)]/65"
      >
        <div
          class="flex items-center justify-between border-b border-[var(--vellum-border-subtle)] px-4 py-2.5"
        >
          <div class="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--vellum-ink-secondary)]">
            <Clock :size="13" :stroke-width="1.75" />
            <span>最近打开</span>
          </div>
          <button
            type="button"
            class="text-[11.5px] text-[var(--vellum-ink-muted)] transition-colors hover:text-[var(--vellum-ink)]"
            @click="emit('clear-recent')"
          >
            清空记录
          </button>
        </div>

        <ul class="m-0 max-h-[224px] list-none divide-y divide-[var(--vellum-border-subtle)] overflow-y-auto p-0">
          <li
            v-for="item in recentFiles"
            :key="item.path"
            class="group flex items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-[var(--vellum-surface-hover)]"
          >
            <button
              type="button"
              class="flex min-w-0 flex-1 items-center gap-2.5 text-left"
              @click="emit('open-recent', item.path)"
            >
              <FileText
                :size="15"
                :stroke-width="1.75"
                class="shrink-0 text-[var(--vellum-accent)] opacity-85"
              />
              <div class="min-w-0 flex-1">
                <div class="truncate text-[13px] font-medium text-[var(--vellum-ink)]">
                  {{ item.title }}
                </div>
                <div class="truncate text-[11.5px] text-[var(--vellum-ink-muted)]">
                  {{ getDirName(item.path) || item.path }}
                </div>
              </div>
            </button>

            <button
              type="button"
              class="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[var(--vellum-ink-muted)] opacity-0 transition-opacity hover:bg-[var(--vellum-surface-active)] hover:text-[var(--vellum-ink)] group-hover:opacity-100"
              title="从最近记录移除"
              aria-label="从最近记录移除"
              @click.stop="emit('remove-recent', item.path)"
            >
              <X :size="13" :stroke-width="1.75" />
            </button>
          </li>
        </ul>
      </section>

      <!-- Windows Context Menu Integration Hint -->
      <button
        type="button"
        class="mt-6 inline-flex items-center gap-2 rounded-full border border-[var(--vellum-border-subtle)] bg-[var(--vellum-surface)]/80 px-4 py-2 text-[12px] text-[var(--vellum-ink-secondary)] transition-all hover:border-[var(--vellum-border)] hover:text-[var(--vellum-ink)] active:scale-[0.98]"
        @click="emit('open-settings')"
      >
        <Sparkles :size="13.5" :stroke-width="1.75" class="text-[var(--vellum-accent)]" />
        <span>配置 Windows 右键菜单与 .md 双击关联</span>
        <Settings :size="13" :stroke-width="1.75" class="opacity-65" />
      </button>
    </div>
  </div>
</template>
