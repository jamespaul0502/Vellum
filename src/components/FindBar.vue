<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-vue-next';

const props = defineProps<{
  visible: boolean;
  targetElement: HTMLElement | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const inputRef = ref<HTMLInputElement | null>(null);
const query = ref('');
const caseSensitive = ref(false);
const matches = ref<HTMLElement[]>([]);
const currentIndex = ref(-1);

const matchCounterText = computed(() => {
  if (!query.value.trim()) return '';
  if (matches.value.length === 0) return '0 / 0';
  return `${currentIndex.value + 1} / ${matches.value.length}`;
});

function clearHighlights(root?: HTMLElement | null) {
  const container = root ?? props.targetElement;
  if (container) {
    const marks = container.querySelectorAll<HTMLElement>('mark.vellum-find-hit');
    marks.forEach((mark) => {
      const parent = mark.parentNode;
      if (!parent) return;
      parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
      parent.normalize();
    });
  }
  matches.value = [];
  currentIndex.value = -1;
}

function shouldSkipElement(el: HTMLElement | null): boolean {
  if (!el) return true;
  return Boolean(
    el.closest(
      'script, style, noscript, .vellum-code-header, .vellum-code-gutter, mark.vellum-find-hit',
    ),
  );
}

function activateMatch(index: number) {
  if (matches.value.length === 0) {
    currentIndex.value = -1;
    return;
  }
  const normalized = ((index % matches.value.length) + matches.value.length) % matches.value.length;
  matches.value.forEach((el, idx) => {
    el.classList.toggle('is-current', idx === normalized);
  });
  currentIndex.value = normalized;
  matches.value[normalized]?.scrollIntoView({
    behavior: 'smooth',
    block: 'center',
  });
}

function runSearch() {
  clearHighlights();
  const root = props.targetElement;
  const term = query.value;
  if (!props.visible || !root || !term) return;

  const needle = caseSensitive.value ? term : term.toLowerCase();
  const textNodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue) return NodeFilter.FILTER_REJECT;
      const parentEl = node.parentElement;
      if (shouldSkipElement(parentEl)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let currentNode = walker.nextNode();
  while (currentNode) {
    textNodes.push(currentNode as Text);
    currentNode = walker.nextNode();
  }

  const foundMarks: HTMLElement[] = [];

  for (const textNode of textNodes) {
    const text = textNode.nodeValue || '';
    const haystack = caseSensitive.value ? text : text.toLowerCase();
    let startIndex = 0;
    let matchPos = haystack.indexOf(needle, startIndex);
    if (matchPos === -1) continue;

    const fragment = document.createDocumentFragment();
    while (matchPos !== -1) {
      if (matchPos > startIndex) {
        fragment.appendChild(document.createTextNode(text.slice(startIndex, matchPos)));
      }
      const mark = document.createElement('mark');
      mark.className = 'vellum-find-hit';
      mark.textContent = text.slice(matchPos, matchPos + term.length);
      fragment.appendChild(mark);
      foundMarks.push(mark);

      startIndex = matchPos + term.length;
      matchPos = haystack.indexOf(needle, startIndex);
    }

    if (startIndex < text.length) {
      fragment.appendChild(document.createTextNode(text.slice(startIndex)));
    }
    textNode.parentNode?.replaceChild(fragment, textNode);
  }

  matches.value = foundMarks;
  if (foundMarks.length > 0) {
    activateMatch(0);
  }
}

function nextMatch() {
  if (matches.value.length === 0) return;
  activateMatch(currentIndex.value + 1);
}

function prevMatch() {
  if (matches.value.length === 0) return;
  activateMatch(currentIndex.value - 1);
}

function handleClose() {
  clearHighlights();
  emit('close');
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault();
    handleClose();
  } else if (event.key === 'Enter') {
    event.preventDefault();
    if (event.shiftKey) prevMatch();
    else nextMatch();
  }
}

function focus() {
  void nextTick(() => {
    inputRef.value?.focus();
    inputRef.value?.select();
  });
}

function setQuery(newQuery: string) {
  query.value = newQuery;
  focus();
}

watch(
  () => [query.value, caseSensitive.value] as const,
  () => {
    runSearch();
  },
);

watch(
  () => props.visible,
  (visible) => {
    if (visible) {
      focus();
      if (query.value) {
        void nextTick(() => runSearch());
      }
    } else {
      clearHighlights();
    }
  },
);

watch(
  () => props.targetElement,
  (nextEl, prevEl) => {
    if (prevEl && prevEl !== nextEl) {
      clearHighlights(prevEl);
    }
    if (props.visible && nextEl && query.value) {
      void nextTick(() => runSearch());
    }
  },
);

onBeforeUnmount(() => {
  clearHighlights();
});

defineExpose({
  focus,
  setQuery,
  clearHighlights,
});
</script>

<template>
  <Transition name="vellum-findbar">
    <div
      v-if="visible"
      data-vellum-chrome="true"
      class="vellum-findbar liquid-glass-elevated fixed top-[52px] right-5 z-40 flex items-center gap-1.5 rounded-[12px] px-2.5 py-1.5 text-[12.5px] text-[var(--vellum-ink)]"
      role="search"
      aria-label="文档内搜索"
    >
      <Search :size="14" :stroke-width="1.75" class="shrink-0 text-[var(--vellum-ink-muted)]" />

      <input
        ref="inputRef"
        v-model="query"
        type="text"
        placeholder="在文档中查找..."
        class="h-[26px] w-[180px] bg-transparent text-[12.5px] text-[var(--vellum-ink)] placeholder:text-[var(--vellum-ink-muted)] focus:outline-none"
        @keydown="handleKeydown"
      />

      <span
        v-if="matchCounterText"
        class="min-w-[42px] text-right text-[11.5px] font-medium tabular-nums"
        :class="
          matches.length === 0 ? 'text-red-500 dark:text-red-400' : 'text-[var(--vellum-ink-secondary)]'
        "
      >
        {{ matchCounterText }}
      </span>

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
        @click="caseSensitive = !caseSensitive"
      >
        Aa
      </button>

      <div class="h-3.5 w-[1px] bg-[var(--vellum-border)]" />

      <button
        type="button"
        class="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--vellum-ink-secondary)] transition-colors hover:bg-[var(--vellum-surface-hover)] hover:text-[var(--vellum-ink)] active:scale-[0.95] disabled:opacity-35"
        :disabled="matches.length === 0"
        title="上一个 (Shift+Enter)"
        aria-label="上一个匹配项"
        @click="prevMatch"
      >
        <ChevronUp :size="14.5" :stroke-width="1.75" />
      </button>

      <button
        type="button"
        class="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--vellum-ink-secondary)] transition-colors hover:bg-[var(--vellum-surface-hover)] hover:text-[var(--vellum-ink)] active:scale-[0.95] disabled:opacity-35"
        :disabled="matches.length === 0"
        title="下一个 (Enter)"
        aria-label="下一个匹配项"
        @click="nextMatch"
      >
        <ChevronDown :size="14.5" :stroke-width="1.75" />
      </button>

      <button
        type="button"
        class="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--vellum-ink-secondary)] transition-colors hover:bg-[var(--vellum-surface-hover)] hover:text-[var(--vellum-ink)] active:scale-[0.95]"
        title="关闭搜索 (Esc)"
        aria-label="关闭搜索"
        @click="handleClose"
      >
        <X :size="14" :stroke-width="1.75" />
      </button>
    </div>
  </Transition>
</template>

<style scoped>
.vellum-findbar-enter-active,
.vellum-findbar-leave-active {
  transition: opacity 150ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
}

.vellum-findbar-enter-from,
.vellum-findbar-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.97);
}
</style>
