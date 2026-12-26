<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-vue-next';

const props = defineProps<{
  visible: boolean;
  src: string;
  alt?: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const MIN_SCALE = 0.25;
const MAX_SCALE = 5;

const scale = ref(1);
const translateX = ref(0);
const translateY = ref(0);
const isDragging = ref(false);

let dragStartX = 0;
let dragStartY = 0;
let originX = 0;
let originY = 0;

const zoomPercent = computed(() => `${Math.round(scale.value * 100)}%`);

const imageTransform = computed(
  () => `translate3d(${translateX.value}px, ${translateY.value}px, 0) scale(${scale.value})`,
);

function resetView() {
  scale.value = 1;
  translateX.value = 0;
  translateY.value = 0;
}

function zoomBy(factor: number) {
  const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale.value * factor));
  scale.value = Math.round(next * 100) / 100;
  if (scale.value <= 1) {
    translateX.value = 0;
    translateY.value = 0;
  }
}

function handleWheel(event: WheelEvent) {
  const factor = event.deltaY < 0 ? 1.16 : 1 / 1.16;
  zoomBy(factor);
}

function handleDoubleClick() {
  if (scale.value > 1.05) {
    resetView();
  } else {
    scale.value = 2;
  }
}

function onPointerDown(event: PointerEvent) {
  if (event.button !== 0) return;
  const target = event.currentTarget as HTMLElement | null;
  target?.setPointerCapture(event.pointerId);
  isDragging.value = true;
  dragStartX = event.clientX;
  dragStartY = event.clientY;
  originX = translateX.value;
  originY = translateY.value;
}

function onPointerMove(event: PointerEvent) {
  if (!isDragging.value) return;
  translateX.value = originX + (event.clientX - dragStartX);
  translateY.value = originY + (event.clientY - dragStartY);
}

function onPointerUp(event: PointerEvent) {
  if (!isDragging.value) return;
  isDragging.value = false;
  const target = event.currentTarget as HTMLElement | null;
  if (target?.hasPointerCapture(event.pointerId)) {
    target.releasePointerCapture(event.pointerId);
  }
}

function handleKeydown(event: KeyboardEvent) {
  if (!props.visible) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    emit('close');
  } else if (event.key === '+' || event.key === '=') {
    event.preventDefault();
    zoomBy(1.2);
  } else if (event.key === '-') {
    event.preventDefault();
    zoomBy(1 / 1.2);
  } else if (event.key === '0') {
    event.preventDefault();
    resetView();
  }
}

watch(
  () => [props.visible, props.src] as const,
  ([visible]) => {
    if (visible) {
      resetView();
    }
  },
);

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <Teleport to="body">
    <Transition name="vellum-lightbox">
      <div
        v-if="visible"
        data-vellum-chrome="true"
        class="vellum-modal fixed inset-0 z-50 flex select-none items-center justify-center bg-black/78 backdrop-blur-md"
        role="dialog"
        aria-modal="true"
        :aria-label="alt || '图片预览'"
        @click.self="emit('close')"
        @wheel.prevent="handleWheel"
      >
        <!-- Top-right Close Button -->
        <button
          type="button"
          class="absolute top-5 right-5 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition-all hover:bg-white/22 active:scale-[0.95]"
          title="关闭预览 (Esc)"
          aria-label="关闭图片预览"
          @click="emit('close')"
        >
          <X :size="18" :stroke-width="1.75" />
        </button>

        <!-- Zoomable & Pannable Image -->
        <div
          class="flex max-h-[86vh] max-w-[90vw] items-center justify-center touch-none"
          :class="isDragging ? 'cursor-grabbing' : 'cursor-grab'"
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
          @pointerup="onPointerUp"
          @pointercancel="onPointerUp"
          @dblclick="handleDoubleClick"
        >
          <img
            :src="src"
            :alt="alt || ''"
            draggable="false"
            class="max-h-[84vh] max-w-[88vw] rounded-[10px] object-contain shadow-2xl will-change-transform"
            :class="{ 'transition-transform duration-150 ease-out': !isDragging }"
            :style="{ transform: imageTransform }"
          />
        </div>

        <!-- Alt Caption -->
        <div
          v-if="alt"
          class="pointer-events-none absolute bottom-[72px] max-w-[70vw] truncate rounded-full bg-black/55 px-3.5 py-1 text-[12px] text-white/90 backdrop-blur-md"
        >
          {{ alt }}
        </div>

        <!-- Floating Bottom Controls Pill -->
        <div
          class="absolute bottom-5 z-20 flex items-center gap-1 rounded-full border border-white/15 bg-[#1d1d1f]/80 px-2.5 py-1.5 text-white shadow-xl backdrop-blur-xl"
        >
          <button
            type="button"
            class="flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-white/15 active:scale-[0.94]"
            title="缩小 (-)"
            aria-label="缩小"
            @click="zoomBy(1 / 1.25)"
          >
            <ZoomOut :size="15" :stroke-width="1.75" />
          </button>

          <span class="w-12 text-center text-[12px] font-medium tabular-nums text-white/90">
            {{ zoomPercent }}
          </span>

          <button
            type="button"
            class="flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-white/15 active:scale-[0.94]"
            title="放大 (+)"
            aria-label="放大"
            @click="zoomBy(1.25)"
          >
            <ZoomIn :size="15" :stroke-width="1.75" />
          </button>

          <div class="mx-1 h-4 w-[1px] bg-white/15" />

          <button
            type="button"
            class="flex h-7 items-center gap-1 rounded-full px-2.5 text-[12px] text-white/85 transition-colors hover:bg-white/15 hover:text-white active:scale-[0.95]"
            title="重置视图 (0)"
            @click="resetView"
          >
            <RotateCcw :size="13.5" :stroke-width="1.75" />
            <span>重置</span>
          </button>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.vellum-lightbox-enter-active,
.vellum-lightbox-leave-active {
  transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.vellum-lightbox-enter-from,
.vellum-lightbox-leave-to {
  opacity: 0;
}
</style>
