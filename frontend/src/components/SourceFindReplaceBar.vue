<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Replace,
  ReplaceAll,
  Search,
  X,
} from 'lucide-vue-next';

const props = withDefaults(
  defineProps<{
    visible: boolean;
    showReplace: boolean;
    query: string;
    replaceText: string;
    caseSensitive: boolean;
    wholeWord: boolean;
    regexp: boolean;
    matchIndex: number;
    matchCount: number;
    invalidRegex?: boolean;
    toolbarOpen?: boolean;
  }>(),
  {
    invalidRegex: false,
    toolbarOpen: true,
  },
);

const emit = defineEmits<{
  (e: 'update:query', value: string): void;
  (e: 'update:replaceText', value: string): void;
  (e: 'update:caseSensitive', value: boolean): void;
  (e: 'update:wholeWord', value: boolean): void;
  (e: 'update:regexp', value: boolean): void;
  (e: 'update:showReplace', value: boolean): void;
  (e: 'find-next'): void;
  (e: 'find-prev'): void;
  (e: 'replace-one'): void;
  (e: 'replace-all'): void;
  (e: 'close'): void;
}>();

const findInputRef = ref<HTMLInputElement | null>(null);
const replaceInputRef = ref<HTMLInputElement | null>(null);

const matchCounterText = computed(() => {
  if (!props.query) return '';
  if (props.invalidRegex) return '正则错误';
  if (props.matchCount === 0) return '0 / 0';
  const current = props.matchIndex > 0 ? props.matchIndex : 1;
  return `${current} / ${props.matchCount}`;
});

const hasNoMatch = computed(
  () => Boolean(props.query) && (props.invalidRegex || props.matchCount === 0),
);

function focusFind() {
  void nextTick(() => {
    findInputRef.value?.focus();
    findInputRef.value?.select();
  });
}

function focusReplace() {
  void nextTick(() => {
    replaceInputRef.value?.focus();
    replaceInputRef.value?.select();
  });
}

function handleFindKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault();
    emit('close');
  } else if (event.key === 'Enter') {
    event.preventDefault();
    if (event.shiftKey) emit('find-prev');
    else emit('find-next');
  }
}

function handleReplaceKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault();
    emit('close');
  } else if (event.key === 'Enter') {
    event.preventDefault();
    if (event.altKey || (event.ctrlKey && event.shiftKey)) {
      emit('replace-all');
    } else {
      emit('replace-one');
    }
  }
}

watch(
  () => props.visible,
  (visible) => {
    if (visible) {
      focusFind();
    }
  },
);

defineExpose({
  focusFind,
  focusReplace,
});
</script>

<template>
  <Transition name="vellum-source-findbar">
    <div
      v-if="visible"
      data-vellum-chrome="true"
      class="vellum-source-findbar liquid-glass-elevated absolute right-5 z-40 flex flex-col gap-1.5 rounded-[13px] px-2.5 py-2 text-[12.5px] text-[var(--vellum-ink)]"
      :class="toolbarOpen ? 'top-[58px]' : 'top-3'"
      role="search"
      aria-label="源码查找与替换"
    >
      <!-- Find Row -->
      <div class="flex items-center gap-1">
        <button
          type="button"
          class="flex h-6 w-5 shrink-0 items-center justify-center rounded-[6px] text-[var(--vellum-ink-secondary)] transition-colors hover:bg-[var(--vellum-surface-hover)] hover:text-[var(--vellum-ink)]"
          :title="showReplace ? '隐藏替换' : '展开替换 (Ctrl+H)'"
          :aria-expanded="showReplace"
          aria-label="切换替换栏"
          @click="emit('update:showReplace', !showReplace)"
        >
          <ChevronDown v-if="showReplace" :size="13" :stroke-width="2" />
          <ChevronRight v-else :size="13" :stroke-width="2" />
        </button>

        <div
          class="flex h-[27px] items-center gap-1.5 rounded-[8px] border border-[var(--vellum-border)] bg-[var(--vellum-bg)]/70 px-2 focus-within:border-[var(--vellum-accent)]"
        >
          <Search :size="13" :stroke-width="1.75" class="shrink-0 text-[var(--vellum-ink-muted)]" />
          <input
            ref="findInputRef"
            :value="query"
            type="text"
            placeholder="查找..."
            class="h-full w-[170px] bg-transparent text-[12.5px] text-[var(--vellum-ink)] placeholder:text-[var(--vellum-ink-muted)] focus:outline-none"
            @input="emit('update:query', ($event.target as HTMLInputElement).value)"
            @keydown="handleFindKeydown"
          />
        </div>

        <span
          v-if="matchCounterText"
          class="min-w-[46px] px-0.5 text-right text-[11px] font-medium tabular-nums"
          :class="
            hasNoMatch
              ? 'text-red-500 dark:text-red-400'
              : 'text-[var(--vellum-ink-secondary)]'
          "
        >
          {{ matchCounterText }}
        </span>

        <!-- Case Sensitive -->
        <button
          type="button"
          class="flex h-6 w-6 items-center justify-center rounded-[6px] text-[11px] font-semibold transition-colors active:scale-[0.95]"
          :class="
            caseSensitive
              ? 'bg-[var(--vellum-accent-soft)] text-[var(--vellum-accent)]'
              : 'text-[var(--vellum-ink-secondary)] hover:bg-[var(--vellum-surface-hover)]'
          "
          title="区分大小写"
          aria-label="区分大小写"
          :aria-pressed="caseSensitive"
          @click="emit('update:caseSensitive', !caseSensitive)"
        >
          Aa
        </button>

        <!-- Whole Word -->
        <button
          type="button"
          class="flex h-6 w-6 items-center justify-center rounded-[6px] font-mono text-[10.5px] font-semibold transition-colors active:scale-[0.95]"
          :class="
            wholeWord
              ? 'bg-[var(--vellum-accent-soft)] text-[var(--vellum-accent)]'
              : 'text-[var(--vellum-ink-secondary)] hover:bg-[var(--vellum-surface-hover)]'
          "
          title="全词匹配"
          aria-label="全词匹配"
          :aria-pressed="wholeWord"
          @click="emit('update:wholeWord', !wholeWord)"
        >
          \b
        </button>

        <!-- RegExp -->
        <button
          type="button"
          class="flex h-6 w-6 items-center justify-center rounded-[6px] font-mono text-[11px] font-semibold transition-colors active:scale-[0.95]"
          :class="
            regexp
              ? 'bg-[var(--vellum-accent-soft)] text-[var(--vellum-accent)]'
              : 'text-[var(--vellum-ink-secondary)] hover:bg-[var(--vellum-surface-hover)]'
          "
          title="使用正则表达式"
          aria-label="使用正则表达式"
          :aria-pressed="regexp"
          @click="emit('update:regexp', !regexp)"
        >
          .*
        </button>

        <div class="mx-0.5 h-3.5 w-px bg-[var(--vellum-border)]" />

        <!-- Prev / Next -->
        <button
          type="button"
          class="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--vellum-ink-secondary)] transition-colors hover:bg-[var(--vellum-surface-hover)] hover:text-[var(--vellum-ink)] disabled:opacity-35"
          :disabled="matchCount === 0"
          title="上一个匹配 (Shift+Enter)"
          aria-label="上一个匹配"
          @click="emit('find-prev')"
        >
          <ChevronUp :size="14" :stroke-width="2" />
        </button>

        <button
          type="button"
          class="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--vellum-ink-secondary)] transition-colors hover:bg-[var(--vellum-surface-hover)] hover:text-[var(--vellum-ink)] disabled:opacity-35"
          :disabled="matchCount === 0"
          title="下一个匹配 (Enter)"
          aria-label="下一个匹配"
          @click="emit('find-next')"
        >
          <ChevronDown :size="14" :stroke-width="2" />
        </button>

        <button
          type="button"
          class="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--vellum-ink-secondary)] transition-colors hover:bg-[var(--vellum-surface-hover)] hover:text-[var(--vellum-ink)]"
          title="关闭 (Esc)"
          aria-label="关闭查找栏"
          @click="emit('close')"
        >
          <X :size="14" :stroke-width="2" />
        </button>
      </div>

      <!-- Replace Row -->
      <div v-if="showReplace" class="flex items-center gap-1 pl-6">
        <div
          class="flex h-[27px] flex-1 items-center gap-1.5 rounded-[8px] border border-[var(--vellum-border)] bg-[var(--vellum-bg)]/70 px-2 focus-within:border-[var(--vellum-accent)]"
        >
          <Replace :size="13" :stroke-width="1.75" class="shrink-0 text-[var(--vellum-ink-muted)]" />
          <input
            ref="replaceInputRef"
            :value="replaceText"
            type="text"
            placeholder="替换为..."
            class="h-full w-full min-w-[140px] bg-transparent text-[12.5px] text-[var(--vellum-ink)] placeholder:text-[var(--vellum-ink-muted)] focus:outline-none"
            @input="emit('update:replaceText', ($event.target as HTMLInputElement).value)"
            @keydown="handleReplaceKeydown"
          />
        </div>

        <button
          type="button"
          class="inline-flex h-[26px] items-center gap-1 rounded-[7px] px-2 text-[11.5px] font-medium text-[var(--vellum-ink)] transition-colors hover:bg-[var(--vellum-surface-hover)] active:scale-[0.97] disabled:opacity-35"
          :disabled="!query || matchCount === 0"
          title="替换当前匹配 (Enter)"
          @click="emit('replace-one')"
        >
          <span>替换</span>
        </button>

        <button
          type="button"
          class="inline-flex h-[26px] items-center gap-1 rounded-[7px] bg-[var(--vellum-accent-soft)] px-2 text-[11.5px] font-medium text-[var(--vellum-accent)] transition-colors hover:brightness-105 active:scale-[0.97] disabled:opacity-35"
          :disabled="!query || matchCount === 0"
          title="全部替换 (Alt+Enter)"
          @click="emit('replace-all')"
        >
          <ReplaceAll :size="12" :stroke-width="1.9" />
          <span>全部</span>
        </button>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.vellum-source-findbar-enter-active,
.vellum-source-findbar-leave-active {
  transition:
    opacity 160ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.vellum-source-findbar-enter-from,
.vellum-source-findbar-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.98);
}
</style>
