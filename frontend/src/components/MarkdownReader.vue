<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { ChevronDown, ChevronRight, FileCode2 } from 'lucide-vue-next';
import { hydrateLazyMedia, renderMarkdown } from '@/services/markdownRenderer';
import { openExternalUrl } from '@/services/tauriApi';
import type { ContextMenuTarget, TabState, TocHeading } from '@/types/vellum';

const props = defineProps<{
  tab: TabState;
  resolvedTheme: 'light' | 'dark' | 'sepia';
  focusMode?: boolean;
}>();

const emit = defineEmits<{
  (e: 'toc-change', toc: TocHeading[]): void;
  (e: 'active-heading-change', id: string | null): void;
  (e: 'scroll-change', scrollTop: number): void;
  (e: 'open-relative-link', href: string): void;
  (
    e: 'open-lightbox',
    payload: { src: string; alt?: string; absPath?: string; rawSrc?: string },
  ): void;
  (e: 'contextmenu', payload: { event: MouseEvent; target: ContextMenuTarget }): void;
}>();

const scrollContainerRef = ref<HTMLElement | null>(null);
const proseRef = ref<HTMLElement | null>(null);
const scrollProgress = ref<number>(0);
const frontmatterExpanded = ref<boolean>(false);

const renderResult = computed(() =>
  renderMarkdown(props.tab.content, {
    baseDir: props.tab.baseDir,
    showLineNumbers: true,
  }),
);

let rafScrollId = 0;
let lastEmittedHeadingId: string | null = null;
const copyTimers = new WeakMap<HTMLElement, number>();

function updateScrollMetrics() {
  const container = scrollContainerRef.value;
  if (!container) return;

  const { scrollTop, scrollHeight, clientHeight } = container;
  const maxScroll = Math.max(0, scrollHeight - clientHeight);
  scrollProgress.value = maxScroll > 0 ? Math.min(100, (scrollTop / maxScroll) * 100) : 0;
  emit('scroll-change', scrollTop);

  // ScrollSpy active heading detection
  const headings = renderResult.value.toc;
  if (!proseRef.value || headings.length === 0) {
    if (lastEmittedHeadingId !== null) {
      lastEmittedHeadingId = null;
      emit('active-heading-change', null);
    }
    return;
  }

  const containerTop = container.getBoundingClientRect().top;
  let activeId: string | null = headings[0]?.id ?? null;

  for (const h of headings) {
    const el = proseRef.value.querySelector<HTMLElement>(`[id="${CSS.escape(h.id)}"]`);
    if (!el) continue;
    const relativeTop = el.getBoundingClientRect().top - containerTop;
    if (relativeTop <= 72) {
      activeId = h.id;
    } else {
      break;
    }
  }

  if (activeId !== lastEmittedHeadingId) {
    lastEmittedHeadingId = activeId;
    emit('active-heading-change', activeId);
  }
}

function handleScroll() {
  if (rafScrollId) return;
  rafScrollId = requestAnimationFrame(() => {
    rafScrollId = 0;
    updateScrollMetrics();
  });
}

async function runLazyHydration() {
  await nextTick();
  if (!proseRef.value) return;
  const mediaTheme = props.resolvedTheme === 'dark' ? 'dark' : 'light';
  await hydrateLazyMedia(proseRef.value, mediaTheme);
}

watch(
  () => renderResult.value.toc,
  (toc) => {
    emit('toc-change', toc);
  },
  { immediate: true },
);

watch(
  () => [renderResult.value.html, props.resolvedTheme] as const,
  async () => {
    const preservedTop = scrollContainerRef.value?.scrollTop ?? props.tab.scrollTop;
    await runLazyHydration();
    // Preserve scroll position on silent external hot-reload
    if (scrollContainerRef.value && preservedTop > 0) {
      scrollContainerRef.value.scrollTop = preservedTop;
    }
    updateScrollMetrics();
  },
  { immediate: true },
);

watch(
  () => props.tab.id,
  async () => {
    frontmatterExpanded.value = false;
    lastEmittedHeadingId = null;
    await nextTick();
    if (scrollContainerRef.value) {
      scrollContainerRef.value.scrollTop = props.tab.scrollTop || 0;
    }
    updateScrollMetrics();
  },
);

async function copyCodeFromButton(btn: HTMLElement) {
  const code = btn.dataset.rawCode ?? '';
  try {
    await navigator.clipboard.writeText(code);
    btn.classList.add('is-copied');
    const labelSpan = btn.querySelector('span');
    if (labelSpan) labelSpan.textContent = '已复制';

    const prevTimer = copyTimers.get(btn);
    if (prevTimer) window.clearTimeout(prevTimer);

    const timer = window.setTimeout(() => {
      btn.classList.remove('is-copied');
      if (labelSpan) labelSpan.textContent = '复制';
    }, 1600);
    copyTimers.set(btn, timer);
  } catch {
    // Ignore clipboard rejection in restricted contexts
  }
}

function scrollToHeading(id: string) {
  if (!proseRef.value || !scrollContainerRef.value) return;
  let el = proseRef.value.querySelector<HTMLElement>(`[id="${CSS.escape(id)}"]`);

  if (!el) {
    const normalizedSlug = id
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    if (normalizedSlug) {
      el = proseRef.value.querySelector<HTMLElement>(`[id="${CSS.escape(normalizedSlug)}"]`);
    }
  }

  if (!el) {
    const targetLower = id.trim().toLowerCase();
    const headings = Array.from(
      proseRef.value.querySelectorAll<HTMLElement>('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]'),
    );
    el =
      headings.find(
        (h) =>
          h.id.toLowerCase() === targetLower ||
          (h.textContent ?? '').trim().toLowerCase() === targetLower,
      ) ?? null;
  }

  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const resolvedId = el.id || id;
  lastEmittedHeadingId = resolvedId;
  emit('active-heading-change', resolvedId);
}

function handleProseClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null;
  if (!target) return;

  // 1. Code Copy Button
  const copyBtn = target.closest<HTMLElement>('[data-code-copy="true"]');
  if (copyBtn) {
    event.preventDefault();
    event.stopPropagation();
    void copyCodeFromButton(copyBtn);
    return;
  }

  // 2. Image -> Lightbox
  const img = target.closest<HTMLImageElement>('img');
  if (img && !target.closest('a')) {
    event.preventDefault();
    emit('open-lightbox', {
      src: img.currentSrc || img.src,
      alt: img.alt || undefined,
      absPath: img.dataset.absPath || undefined,
      rawSrc: img.dataset.rawSrc || undefined,
    });
    return;
  }

  // 3. Links
  const anchor = target.closest<HTMLAnchorElement>('a');
  if (!anchor) return;

  const href = anchor.getAttribute('href')?.trim() || '';
  if (!href) return;

  event.preventDefault();

  if (href.startsWith('#')) {
    if (/^#L\d+(?:-L?\d+)?$/i.test(href)) {
      emit('open-relative-link', href);
      return;
    }
    let decodedId = href.slice(1);
    try {
      decodedId = decodeURIComponent(decodedId);
    } catch {
      // Keep raw fragment if malformed percent-encoding
    }
    scrollToHeading(decodedId);
    return;
  }

  if (/^(?:https?:|mailto:)/i.test(href)) {
    void openExternalUrl(href);
    return;
  }

  emit('open-relative-link', href);
}

function handleContextMenu(event: MouseEvent) {
  event.preventDefault();
  event.stopPropagation();

  const selectionText = window.getSelection()?.toString().trim() ?? '';
  if (selectionText.length > 0) {
    emit('contextmenu', {
      event,
      target: {
        kind: 'selection',
        selectedText: selectionText,
        markdownText: selectionText,
      },
    });
    return;
  }

  const targetEl = event.target as HTMLElement | null;

  const img = targetEl?.closest<HTMLImageElement>('img');
  if (img) {
    emit('contextmenu', {
      event,
      target: {
        kind: 'image',
        src: img.currentSrc || img.src,
        rawSrc: img.dataset.rawSrc || undefined,
        absPath: img.dataset.absPath || undefined,
        alt: img.alt || undefined,
      },
    });
    return;
  }

  const codeBlock = targetEl?.closest<HTMLElement>(
    '.vellum-code-block, .vellum-mermaid-wrapper, pre',
  );
  if (codeBlock) {
    const code = codeBlock.dataset.rawCode ?? codeBlock.querySelector('code')?.textContent ?? '';
    const language = codeBlock.dataset.codeLang || undefined;
    emit('contextmenu', {
      event,
      target: {
        kind: 'code',
        code,
        language,
      },
    });
    return;
  }

  emit('contextmenu', {
    event,
    target: {
      kind: 'document',
      tabId: props.tab.id,
      filePath: props.tab.path,
      mode: props.tab.mode,
    },
  });
}

function getContentElement(): HTMLElement | null {
  return proseRef.value;
}

function getRenderedHtml(): string {
  return proseRef.value?.innerHTML ?? renderResult.value.html;
}

defineExpose({
  scrollToHeading,
  getContentElement,
  getRenderedHtml,
});

onMounted(() => {
  if (scrollContainerRef.value && props.tab.scrollTop > 0) {
    scrollContainerRef.value.scrollTop = props.tab.scrollTop;
  }
  updateScrollMetrics();
});

onBeforeUnmount(() => {
  if (rafScrollId) {
    cancelAnimationFrame(rafScrollId);
  }
});
</script>

<template>
  <div class="relative flex h-full w-full flex-col overflow-hidden bg-[var(--vellum-bg)]">
    <!-- Top Reading Progress Hairline -->
    <div
      data-vellum-chrome="true"
      class="vellum-progress-bar pointer-events-none absolute top-0 right-0 left-0 z-10 h-[2px] bg-transparent"
    >
      <div
        class="h-full bg-[var(--vellum-accent)] transition-[width] duration-100 ease-out"
        :style="{ width: `${scrollProgress}%`, opacity: scrollProgress > 1 ? 0.85 : 0 }"
      />
    </div>

    <!-- Main Scrollable Reading Canvas -->
    <div
      ref="scrollContainerRef"
      class="vellum-reader-scroll flex-1 overflow-y-auto px-6 py-9 sm:px-10"
      :class="focusMode ? 'pt-12 pb-20' : 'pt-9 pb-16'"
      @scroll.passive="handleScroll"
      @contextmenu="handleContextMenu"
    >
      <div
        class="mx-auto w-full"
        :style="{ maxWidth: 'var(--vellum-max-width, 780px)' }"
      >
        <!-- Collapsible YAML Frontmatter Card -->
        <section
          v-if="renderResult.frontmatter.entries.length > 0"
          class="mb-7 overflow-hidden rounded-[14px] border border-[var(--vellum-border)] bg-[var(--vellum-surface)]"
        >
          <button
            type="button"
            class="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-[12px] font-medium text-[var(--vellum-ink-secondary)] transition-colors hover:bg-[var(--vellum-surface-hover)]"
            @click="frontmatterExpanded = !frontmatterExpanded"
          >
            <span class="flex items-center gap-1.5">
              <FileCode2 :size="13.5" :stroke-width="1.75" class="text-[var(--vellum-accent)]" />
              <span>文档元数据</span>
              <span
                class="rounded-full bg-[var(--vellum-surface-hover)] px-1.5 py-0.5 text-[10.5px] text-[var(--vellum-ink-muted)]"
              >
                {{ renderResult.frontmatter.entries.length }}
              </span>
            </span>
            <ChevronDown v-if="frontmatterExpanded" :size="14" :stroke-width="1.75" />
            <ChevronRight v-else :size="14" :stroke-width="1.75" />
          </button>

          <!-- Compact Pill Preview when Collapsed -->
          <div
            v-if="!frontmatterExpanded"
            class="flex flex-wrap gap-1.5 border-t border-[var(--vellum-border-subtle)] px-3.5 py-2"
          >
            <span
              v-for="entry in renderResult.frontmatter.entries.slice(0, 4)"
              :key="entry.key"
              class="inline-flex max-w-full items-center gap-1 rounded-full bg-[var(--vellum-bg)] px-2.5 py-0.5 text-[11.5px] ring-1 ring-[var(--vellum-border-subtle)]"
            >
              <span class="font-medium text-[var(--vellum-ink-secondary)]">{{ entry.key }}</span>
              <span class="truncate text-[var(--vellum-ink)]">{{ entry.value }}</span>
            </span>
          </div>

          <!-- Expanded Table -->
          <dl
            v-else
            class="grid grid-cols-[minmax(90px,auto)_1fr] gap-x-4 gap-y-2 border-t border-[var(--vellum-border-subtle)] px-4 py-3 text-[12.5px]"
          >
            <template v-for="entry in renderResult.frontmatter.entries" :key="entry.key">
              <dt class="font-medium text-[var(--vellum-ink-secondary)]">{{ entry.key }}</dt>
              <dd class="m-0 break-words text-[var(--vellum-ink)]">{{ entry.value || '—' }}</dd>
            </template>
          </dl>
        </section>

        <!-- Rendered Markdown Prose -->
        <article
          ref="proseRef"
          class="vellum-prose"
          @click="handleProseClick"
          v-html="renderResult.html"
        />
      </div>
    </div>

    <!-- Subtle Bottom Reading Stats Bar -->
    <footer
      v-if="!focusMode"
      data-vellum-chrome="true"
      class="vellum-statusbar flex h-[28px] shrink-0 select-none items-center justify-between border-t border-[var(--vellum-border-subtle)] bg-[var(--vellum-surface)]/70 px-4 text-[11.5px] text-[var(--vellum-ink-muted)]"
    >
      <span class="truncate pr-4" :title="tab.path">{{ tab.path }}</span>
      <div class="flex shrink-0 items-center gap-3 tabular-nums">
        <span>{{ renderResult.wordCount.toLocaleString() }} 字</span>
        <span>约 {{ renderResult.readingTimeMinutes }} 分钟阅读</span>
        <span>{{ Math.round(scrollProgress) }}%</span>
      </div>
    </footer>
  </div>
</template>
