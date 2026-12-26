<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    content: string;
    resolvedTheme: 'light' | 'dark' | 'sepia';
    scrollTop: number;
    scrollHeight: number;
    clientHeight: number;
    activeLine?: number;
  }>(),
  {
    activeLine: 1,
  },
);

const emit = defineEmits<{
  (e: 'scroll-to', scrollTop: number): void;
}>();

const containerRef = ref<HTMLElement | null>(null);
const canvasRef = ref<HTMLCanvasElement | null>(null);
const containerHeight = ref(400);
const isDragging = ref(false);

let resizeObserver: ResizeObserver | null = null;
let rafId: number | null = null;

const RAIL_WIDTH = 64;
const PADDING_TOP = 10;
const PADDING_BOTTOM = 10;
const PADDING_X = 7;

interface ThemePalette {
  heading: string;
  subheading: string;
  code: string;
  codeBg: string;
  quote: string;
  list: string;
  hr: string;
  text: string;
  activeLine: string;
}

const palette = computed<ThemePalette>(() => {
  if (props.resolvedTheme === 'dark') {
    return {
      heading: 'rgba(229, 160, 123, 0.92)',
      subheading: 'rgba(232, 184, 130, 0.80)',
      code: 'rgba(138, 173, 244, 0.65)',
      codeBg: 'rgba(255, 255, 255, 0.04)',
      quote: 'rgba(157, 165, 180, 0.50)',
      list: 'rgba(220, 224, 232, 0.44)',
      hr: 'rgba(255, 255, 255, 0.16)',
      text: 'rgba(220, 224, 232, 0.30)',
      activeLine: 'rgba(41, 151, 255, 0.28)',
    };
  }
  if (props.resolvedTheme === 'sepia') {
    return {
      heading: 'rgba(140, 74, 28, 0.88)',
      subheading: 'rgba(163, 93, 40, 0.74)',
      code: 'rgba(125, 78, 36, 0.56)',
      codeBg: 'rgba(94, 72, 48, 0.06)',
      quote: 'rgba(138, 126, 113, 0.50)',
      list: 'rgba(43, 37, 32, 0.36)',
      hr: 'rgba(94, 72, 48, 0.18)',
      text: 'rgba(43, 37, 32, 0.24)',
      activeLine: 'rgba(140, 90, 43, 0.22)',
    };
  }
  return {
    heading: 'rgba(0, 85, 179, 0.84)',
    subheading: 'rgba(180, 83, 9, 0.72)',
    code: 'rgba(184, 51, 106, 0.56)',
    codeBg: 'rgba(29, 29, 31, 0.045)',
    quote: 'rgba(110, 110, 115, 0.48)',
    list: 'rgba(29, 29, 31, 0.34)',
    hr: 'rgba(29, 29, 31, 0.14)',
    text: 'rgba(29, 29, 31, 0.22)',
    activeLine: 'rgba(0, 102, 204, 0.22)',
  };
});

const lines = computed(() => props.content.split('\n'));

const usableHeight = computed(() => Math.max(40, containerHeight.value - PADDING_TOP - PADDING_BOTTOM));

const renderedDocHeight = computed(() => {
  const natural = Math.max(1, lines.value.length) * 3;
  return Math.min(usableHeight.value, natural);
});

const viewportMetrics = computed(() => {
  const docH = renderedDocHeight.value;
  const maxScroll = Math.max(0, props.scrollHeight - props.clientHeight);
  const ratio = props.scrollHeight > 0 ? Math.min(1, props.clientHeight / props.scrollHeight) : 1;
  const height = Math.max(24, Math.min(docH, docH * ratio));
  const progress = maxScroll > 0 ? Math.min(1, Math.max(0, props.scrollTop / maxScroll)) : 0;
  const top = PADDING_TOP + progress * Math.max(0, docH - height);
  return { top, height, maxScroll, docH };
});

function estimateDisplayLength(text: string): number {
  let len = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    len += code > 0x2e80 ? 1.7 : 1;
  }
  return len;
}

function drawMinimap() {
  const canvas = canvasRef.value;
  if (!canvas) return;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    return;
  }
  if (!ctx) return;

  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  const width = RAIL_WIDTH;
  const height = Math.max(1, containerHeight.value);

  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const docLines = lines.value;
  const totalLines = docLines.length;
  if (totalLines === 0) return;

  const colors = palette.value;
  const docHeight = renderedDocHeight.value;
  const step = docHeight / totalLines;
  const maxContentW = width - PADDING_X * 2;

  let inFence = false;
  let fenceChar = '';
  let lastDrawnY = -10;

  for (let i = 0; i < totalLines; i++) {
    const raw = docLines[i] ?? '';
    const trimmed = raw.trim();
    const y = PADDING_TOP + i * step;

    const fenceMatch = /^(`{3,}|~{3,})/.exec(trimmed);
    if (fenceMatch) {
      if (!inFence) {
        inFence = true;
        fenceChar = fenceMatch[1][0];
      } else if (fenceMatch[1][0] === fenceChar) {
        inFence = false;
      }
    }

    // Highlight active cursor line subtly
    if (i + 1 === props.activeLine) {
      ctx.fillStyle = colors.activeLine;
      ctx.fillRect(2, Math.floor(y), width - 4, Math.max(2, Math.ceil(step)));
    }

    // Skip ultra-dense subpixel overdraw when document has thousands of lines
    if (step < 1 && y - lastDrawnY < 1.1 && !/^#{1,3}\s/.test(trimmed)) {
      continue;
    }

    if (inFence) {
      ctx.fillStyle = colors.codeBg;
      ctx.fillRect(PADDING_X - 2, y, maxContentW + 4, Math.max(1.5, step));
    }

    if (!trimmed) continue;
    lastDrawnY = y;

    const leadingSpaces = raw.length - raw.trimStart().length;
    const indentPx = Math.min(maxContentW * 0.45, leadingSpaces * 1.1);
    const charWidth = estimateDisplayLength(trimmed);
    const barW = Math.max(4, Math.min(maxContentW - indentPx, charWidth * 0.72));
    const x = PADDING_X + indentPx;

    if (!inFence && /^#{1,2}\s+/.test(trimmed)) {
      ctx.fillStyle = colors.heading;
      ctx.fillRect(x, y, Math.min(maxContentW, barW * 1.15), Math.max(2, Math.min(2.6, step)));
    } else if (!inFence && /^#{3,6}\s+/.test(trimmed)) {
      ctx.fillStyle = colors.subheading;
      ctx.fillRect(x, y, barW, Math.max(1.6, Math.min(2.2, step)));
    } else if (inFence || fenceMatch) {
      ctx.fillStyle = colors.code;
      ctx.fillRect(x, y, barW, Math.max(1.2, Math.min(1.8, step)));
    } else if (/^([-*_])\1{2,}$/.test(trimmed)) {
      ctx.fillStyle = colors.hr;
      ctx.fillRect(PADDING_X, y + 0.5, maxContentW, 1);
    } else if (/^>/.test(trimmed)) {
      ctx.fillStyle = colors.quote;
      ctx.fillRect(PADDING_X, y, 1.5, Math.max(1.8, step));
      ctx.fillRect(x + 2.5, y, Math.max(3, barW - 2.5), Math.max(1.2, Math.min(1.6, step)));
    } else if (/^([-*+]|\d+[.)])\s+/.test(trimmed)) {
      ctx.fillStyle = colors.list;
      ctx.fillRect(x, y, barW, Math.max(1.2, Math.min(1.7, step)));
    } else {
      ctx.fillStyle = colors.text;
      ctx.fillRect(x, y, barW, Math.max(1.1, Math.min(1.6, step)));
    }
  }
}

function scheduleDraw() {
  if (typeof window === 'undefined') return;
  if (rafId !== null) cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(() => {
    rafId = null;
    drawMinimap();
  });
}

function scrollToClientY(clientY: number) {
  const el = containerRef.value;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const y = clientY - rect.top;
  const { height, maxScroll, docH } = viewportMetrics.value;
  if (maxScroll <= 0) return;

  const track = Math.max(1, docH - height);
  const progress = Math.min(1, Math.max(0, (y - PADDING_TOP - height / 2) / track));
  emit('scroll-to', progress * maxScroll);
}

function handlePointerDown(event: PointerEvent) {
  if (event.button !== 0) return;
  event.preventDefault();
  isDragging.value = true;
  scrollToClientY(event.clientY);

  const onMove = (moveEvent: PointerEvent) => {
    if (!isDragging.value) return;
    scrollToClientY(moveEvent.clientY);
  };
  const onUp = () => {
    isDragging.value = false;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
}

watch(
  () => [props.content, props.resolvedTheme, props.activeLine, containerHeight.value] as const,
  () => scheduleDraw(),
);

onMounted(() => {
  const el = containerRef.value;
  if (el) {
    containerHeight.value = el.clientHeight || 400;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (entry) {
          containerHeight.value = Math.max(80, Math.round(entry.contentRect.height));
        }
      });
      resizeObserver.observe(el);
    }
  }
  drawMinimap();
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
});
</script>

<template>
  <aside
    ref="containerRef"
    data-vellum-chrome="true"
    class="vellum-source-minimap relative hidden w-[64px] shrink-0 cursor-pointer border-l border-[var(--vellum-border-subtle)] bg-[var(--vellum-bg)]/50 select-none sm:block"
    aria-label="代码缩略图"
    @pointerdown="handlePointerDown"
  >
    <canvas
      ref="canvasRef"
      class="pointer-events-none block h-full w-full"
    />

    <!-- Translucent Viewport Indicator -->
    <div
      class="pointer-events-none absolute right-[2px] left-[2px] rounded-[5px] border transition-[background-color,border-color] duration-150"
      :class="
        isDragging
          ? 'border-[var(--vellum-accent)]/45 bg-[var(--vellum-accent)]/16'
          : 'border-[var(--vellum-border)] bg-[var(--vellum-ink)]/[0.06] hover:bg-[var(--vellum-ink)]/[0.09]'
      "
      :style="{
        top: `${viewportMetrics.top}px`,
        height: `${viewportMetrics.height}px`,
      }"
    />
  </aside>
</template>
