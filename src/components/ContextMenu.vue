<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch, type Component } from 'vue';
import {
  Code2,
  Copy,
  Edit3,
  ExternalLink,
  FileCode2,
  FileDown,
  FileText,
  FolderOpen,
  Maximize2,
  PanelLeft,
  Printer,
  RefreshCw,
  Save,
  Search,
  X,
  ZoomIn,
} from 'lucide-vue-next';
import type { ContextMenuItem } from '@/types/vellum';
import { computeMenuPosition } from '@/composables/useContextMenu';

const props = defineProps<{
  visible: boolean;
  x: number;
  y: number;
  items: ContextMenuItem[];
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const ICON_MAP: Record<string, Component> = {
  Code2,
  Copy,
  Edit3,
  ExternalLink,
  FileCode2,
  FileDown,
  FileText,
  FolderOpen,
  Maximize2,
  PanelLeft,
  Printer,
  RefreshCw,
  Save,
  Search,
  X,
  ZoomIn,
};

const menuRef = ref<HTMLElement | null>(null);
const positioned = ref({ x: props.x, y: props.y });
const activeIndex = ref<number>(-1);

type ActionMenuItem = Extract<ContextMenuItem, { action: () => void | Promise<void> }>;

function isActionItem(item: ContextMenuItem): item is ActionMenuItem {
  return item.type !== 'separator';
}

const enabledIndices = computed<number[]>(() => {
  const result: number[] = [];
  props.items.forEach((item, idx) => {
    if (isActionItem(item) && !item.disabled) {
      result.push(idx);
    }
  });
  return result;
});

function updateClampedPosition() {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const rect = menuRef.value?.getBoundingClientRect();
  const width = rect?.width || 228;
  const height = rect?.height || Math.min(props.items.length * 32 + 12, 360);
  positioned.value = computeMenuPosition(props.x, props.y, width, height, vw, vh);
}

async function triggerItem(item: ContextMenuItem) {
  if (!isActionItem(item) || item.disabled) return;
  emit('close');
  try {
    await item.action();
  } catch (err) {
    console.error('[Vellum] Context menu action failed:', err);
  }
}

function moveFocus(step: 1 | -1) {
  const list = enabledIndices.value;
  if (list.length === 0) return;
  const currentPos = list.indexOf(activeIndex.value);
  if (currentPos === -1) {
    activeIndex.value = step === 1 ? list[0] : list[list.length - 1];
  } else {
    const nextPos = (currentPos + step + list.length) % list.length;
    activeIndex.value = list[nextPos];
  }
}

function onKeyDown(e: KeyboardEvent) {
  if (!props.visible) return;

  switch (e.key) {
    case 'Escape':
      e.preventDefault();
      e.stopPropagation();
      emit('close');
      break;
    case 'ArrowDown':
      e.preventDefault();
      e.stopPropagation();
      moveFocus(1);
      break;
    case 'ArrowUp':
      e.preventDefault();
      e.stopPropagation();
      moveFocus(-1);
      break;
    case 'Home':
      e.preventDefault();
      if (enabledIndices.value.length > 0) {
        activeIndex.value = enabledIndices.value[0];
      }
      break;
    case 'End':
      e.preventDefault();
      if (enabledIndices.value.length > 0) {
        activeIndex.value = enabledIndices.value[enabledIndices.value.length - 1];
      }
      break;
    case 'Enter':
    case ' ':
      if (activeIndex.value >= 0 && activeIndex.value < props.items.length) {
        e.preventDefault();
        e.stopPropagation();
        void triggerItem(props.items[activeIndex.value]);
      }
      break;
  }
}

function onOutsidePointerDown(e: PointerEvent) {
  if (!props.visible) return;
  const target = e.target as Node | null;
  if (menuRef.value && target && menuRef.value.contains(target)) {
    return;
  }
  emit('close');
}

function onWindowDismiss() {
  if (props.visible) {
    emit('close');
  }
}

function bindGlobalListeners() {
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('pointerdown', onOutsidePointerDown, true);
  window.addEventListener('blur', onWindowDismiss);
  window.addEventListener('resize', onWindowDismiss);
}

function unbindGlobalListeners() {
  window.removeEventListener('keydown', onKeyDown, true);
  window.removeEventListener('pointerdown', onOutsidePointerDown, true);
  window.removeEventListener('blur', onWindowDismiss);
  window.removeEventListener('resize', onWindowDismiss);
}

watch(
  () => [props.visible, props.x, props.y, props.items] as const,
  async ([isVisible]) => {
    if (isVisible) {
      activeIndex.value = -1;
      positioned.value = { x: props.x, y: props.y };
      bindGlobalListeners();
      await nextTick();
      updateClampedPosition();
    } else {
      unbindGlobalListeners();
    }
  },
  { immediate: true },
);

onUnmounted(() => {
  unbindGlobalListeners();
});
</script>

<template>
  <Teleport to="body">
    <Transition name="vellum-ctx">
      <div
        v-if="visible"
        ref="menuRef"
        role="menu"
        aria-label="上下文菜单"
        data-vellum-chrome="true"
        class="vellum-context-menu"
        :style="{ left: `${positioned.x}px`, top: `${positioned.y}px` }"
        @contextmenu.prevent.stop
      >
        <template v-for="(item, index) in items" :key="item.id">
          <div
            v-if="item.type === 'separator'"
            role="separator"
            class="vellum-context-separator"
          />
          <button
            v-else
            type="button"
            role="menuitem"
            :disabled="item.disabled"
            class="vellum-context-item"
            :class="{
              'is-active': activeIndex === index,
              'is-disabled': item.disabled,
              'is-danger': item.danger,
            }"
            @pointerenter="activeIndex = item.disabled ? -1 : index"
            @pointerleave="activeIndex = -1"
            @click="triggerItem(item)"
          >
            <span class="vellum-context-item-left">
              <component
                :is="item.icon ? ICON_MAP[item.icon] : undefined"
                v-if="item.icon && ICON_MAP[item.icon]"
                class="vellum-context-icon"
                :size="15"
                :stroke-width="1.75"
              />
              <span v-else class="vellum-context-icon-spacer" />
              <span class="vellum-context-label">{{ item.label }}</span>
            </span>
            <kbd v-if="item.shortcut" class="vellum-context-shortcut">{{ item.shortcut }}</kbd>
          </button>
        </template>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.vellum-context-menu {
  position: fixed;
  z-index: 9999;
  min-width: 224px;
  max-width: 300px;
  padding: 5px;
  border-radius: 14px;
  background: var(--vellum-glass-bg, rgba(255, 255, 255, 0.78));
  backdrop-filter: blur(22px) saturate(180%);
  -webkit-backdrop-filter: blur(22px) saturate(180%);
  border: 1px solid var(--vellum-border, rgba(0, 0, 0, 0.09));
  box-shadow:
    0 12px 36px rgba(0, 0, 0, 0.14),
    0 2px 8px rgba(0, 0, 0, 0.06),
    inset 0 1px 0 rgba(255, 255, 255, 0.55);
  color: var(--vellum-ink, #1d1d1f);
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
  font-size: 13px;
  line-height: 1.35;
  user-select: none;
  transform-origin: top left;
}

:global([data-resolved-theme="dark"]) .vellum-context-menu {
  background: var(--vellum-glass-bg, rgba(36, 36, 39, 0.82));
  border-color: var(--vellum-border, rgba(255, 255, 255, 0.13));
  box-shadow:
    0 16px 40px rgba(0, 0, 0, 0.45),
    0 2px 8px rgba(0, 0, 0, 0.25),
    inset 0 1px 0 rgba(255, 255, 255, 0.12);
  color: var(--vellum-ink, #f5f5f7);
}

:global([data-resolved-theme="sepia"]) .vellum-context-menu {
  background: var(--vellum-glass-bg, rgba(247, 242, 231, 0.88));
  border-color: var(--vellum-border, rgba(90, 68, 42, 0.16));
  color: var(--vellum-ink, #2b2520);
}

.vellum-context-separator {
  height: 1px;
  margin: 4px 8px;
  background: var(--vellum-border, rgba(0, 0, 0, 0.08));
}

:global([data-resolved-theme="dark"]) .vellum-context-separator {
  background: var(--vellum-border, rgba(255, 255, 255, 0.1));
}

.vellum-context-item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 6px 10px;
  border: none;
  border-radius: 9px;
  background: transparent;
  color: inherit;
  font-size: inherit;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 110ms ease, color 110ms ease, transform 90ms ease;
}

.vellum-context-item:active:not(.is-disabled) {
  transform: scale(0.985);
}

.vellum-context-item.is-active:not(.is-disabled) {
  background: var(--vellum-accent, #0066cc);
  color: #ffffff;
}

:global([data-resolved-theme="dark"]) .vellum-context-item.is-active:not(.is-disabled) {
  background: var(--vellum-accent, #2997ff);
  color: #ffffff;
}

:global([data-resolved-theme="sepia"]) .vellum-context-item.is-active:not(.is-disabled) {
  background: var(--vellum-accent, #8c5a2b);
  color: #ffffff;
}

.vellum-context-item.is-danger {
  color: #d70015;
}

:global([data-resolved-theme="dark"]) .vellum-context-item.is-danger {
  color: #ff453a;
}

.vellum-context-item.is-danger.is-active:not(.is-disabled) {
  background: #d70015;
  color: #ffffff;
}

.vellum-context-item.is-disabled {
  opacity: 0.38;
  cursor: default;
  pointer-events: none;
}

.vellum-context-item-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.vellum-context-icon {
  flex-shrink: 0;
  opacity: 0.85;
}

.vellum-context-icon-spacer {
  width: 15px;
  height: 15px;
  flex-shrink: 0;
}

.vellum-context-label {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.vellum-context-shortcut {
  flex-shrink: 0;
  font-family: inherit;
  font-size: 11px;
  letter-spacing: 0.02em;
  color: var(--vellum-ink-secondary, #6e6e73);
}

.vellum-context-item.is-active:not(.is-disabled) .vellum-context-shortcut {
  color: rgba(255, 255, 255, 0.82);
}

.vellum-ctx-enter-active,
.vellum-ctx-leave-active {
  transition: opacity 140ms cubic-bezier(0.22, 1, 0.36, 1), transform 140ms cubic-bezier(0.22, 1, 0.36, 1);
}

.vellum-ctx-enter-from,
.vellum-ctx-leave-to {
  opacity: 0;
  transform: scale(0.96);
}

@media (prefers-reduced-motion: reduce) {
  .vellum-ctx-enter-active,
  .vellum-ctx-leave-active {
    transition: opacity 120ms ease;
  }

  .vellum-ctx-enter-from,
  .vellum-ctx-leave-to {
    transform: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .vellum-context-menu {
    background: var(--vellum-surface, #ffffff);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }

  :global([data-resolved-theme="dark"]) .vellum-context-menu {
    background: var(--vellum-surface, #1d1d1f);
  }
}

@media print {
  .vellum-context-menu {
    display: none !important;
  }
}
</style>
