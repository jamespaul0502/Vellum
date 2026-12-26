<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch, type Component } from 'vue';
import {
  AlertTriangle,
  AlignJustify,
  Asterisk,
  Bold,
  BookOpen,
  CheckSquare,
  ChevronRight,
  Code,
  Code2,
  Copy,
  Edit3,
  ExternalLink,
  FileCode2,
  FileDown,
  FileEdit,
  FileText,
  FolderOpen,
  GitBranch,
  Heading1,
  Heading2,
  Heading3,
  Image,
  Info,
  Italic,
  Lightbulb,
  Link,
  List,
  ListOrdered,
  ListTree,
  Maximize2,
  Minus,
  PanelLeft,
  Pencil,
  Printer,
  Quote,
  RefreshCw,
  Save,
  Search,
  Sigma,
  Sparkles,
  SquareChevronRight,
  Strikethrough,
  Table,
  X,
  ZoomIn,
} from 'lucide-vue-next';
import type { ContextMenuItem } from '@/types/vellum';
import { computeMenuPosition, computeSubmenuPosition } from '@/composables/useContextMenu';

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
  AlertTriangle,
  AlignJustify,
  Asterisk,
  Bold,
  BookOpen,
  CheckSquare,
  ChevronRight,
  Code,
  Code2,
  Copy,
  Edit3,
  ExternalLink,
  FileCode2,
  FileDown,
  FileEdit,
  FileText,
  FolderOpen,
  GitBranch,
  Heading1,
  Heading2,
  Heading3,
  Image,
  Info,
  Italic,
  Lightbulb,
  Link,
  List,
  ListOrdered,
  ListTree,
  Maximize2,
  Minus,
  PanelLeft,
  Pencil,
  Printer,
  Quote,
  RefreshCw,
  Save,
  Search,
  Sigma,
  Sparkles,
  SquareChevronRight,
  Strikethrough,
  Table,
  X,
  ZoomIn,
};

type ActionMenuItem = Extract<ContextMenuItem, { action: () => void | Promise<void> }>;
type SubmenuItem = Extract<ContextMenuItem, { type: 'submenu' }>;

function isSubmenuItem(item: ContextMenuItem): item is SubmenuItem {
  return item.type === 'submenu';
}

function isActionItem(item: ContextMenuItem): item is ActionMenuItem {
  return item.type !== 'separator' && item.type !== 'submenu';
}

function isInteractiveItem(item: ContextMenuItem): item is ActionMenuItem | SubmenuItem {
  return item.type !== 'separator';
}

const menuRef = ref<HTMLElement | null>(null);
const submenuRef = ref<HTMLElement | null>(null);
const positioned = ref({ x: props.x, y: props.y });
const activeIndex = ref<number>(-1);

const openSubmenuId = ref<string | null>(null);
const submenuActiveIndex = ref<number>(-1);
const submenuPos = ref<{ x: number; y: number; placement: 'right' | 'left' }>({
  x: 0,
  y: 0,
  placement: 'right',
});

const itemElMap = new Map<string, HTMLElement>();
let hoverOpenTimer: ReturnType<typeof setTimeout> | null = null;
let hoverCloseTimer: ReturnType<typeof setTimeout> | null = null;

function setItemRef(id: string, el: unknown) {
  if (el instanceof HTMLElement) {
    itemElMap.set(id, el);
  } else {
    itemElMap.delete(id);
  }
}

function clearHoverTimers() {
  if (hoverOpenTimer) {
    clearTimeout(hoverOpenTimer);
    hoverOpenTimer = null;
  }
  if (hoverCloseTimer) {
    clearTimeout(hoverCloseTimer);
    hoverCloseTimer = null;
  }
}

const openSubmenuItem = computed<SubmenuItem | null>(() => {
  if (!openSubmenuId.value) return null;
  const found = props.items.find((item) => isSubmenuItem(item) && item.id === openSubmenuId.value);
  return found && isSubmenuItem(found) ? found : null;
});

const enabledIndices = computed<number[]>(() => {
  const result: number[] = [];
  props.items.forEach((item, idx) => {
    if (isInteractiveItem(item) && !item.disabled) {
      result.push(idx);
    }
  });
  return result;
});

const enabledSubmenuIndices = computed<number[]>(() => {
  const sub = openSubmenuItem.value;
  if (!sub) return [];
  const result: number[] = [];
  sub.children.forEach((child, idx) => {
    if (isActionItem(child) && !child.disabled) {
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

function updateSubmenuClampedPosition(submenuId: string, childCount: number) {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const triggerEl = itemElMap.get(submenuId);
  const menuRect = menuRef.value?.getBoundingClientRect();
  const anchorRect = triggerEl?.getBoundingClientRect() ?? {
    left: positioned.value.x,
    right: positioned.value.x + (menuRect?.width || 228),
    top: positioned.value.y,
    bottom: positioned.value.y + 32,
  };
  const subRect = submenuRef.value?.getBoundingClientRect();
  const subWidth = subRect?.width || 208;
  const subHeight = subRect?.height || Math.min(childCount * 32 + 12, 340);
  submenuPos.value = computeSubmenuPosition(anchorRect, subWidth, subHeight, vw, vh);
}

async function openSubmenu(item: SubmenuItem, focusFirstChild = false) {
  if (item.disabled) return;
  clearHoverTimers();
  openSubmenuId.value = item.id;
  await nextTick();
  updateSubmenuClampedPosition(item.id, item.children.length);
  if (focusFirstChild) {
    submenuActiveIndex.value = enabledSubmenuIndices.value[0] ?? -1;
  } else {
    submenuActiveIndex.value = -1;
  }
}

function closeSubmenu() {
  clearHoverTimers();
  openSubmenuId.value = null;
  submenuActiveIndex.value = -1;
}

function handleParentPointerEnter(item: ContextMenuItem, index: number) {
  if (!isInteractiveItem(item) || item.disabled) {
    activeIndex.value = -1;
    return;
  }

  activeIndex.value = index;

  if (isSubmenuItem(item)) {
    if (hoverCloseTimer) {
      clearTimeout(hoverCloseTimer);
      hoverCloseTimer = null;
    }
    if (openSubmenuId.value === item.id) return;
    if (hoverOpenTimer) clearTimeout(hoverOpenTimer);
    hoverOpenTimer = setTimeout(() => {
      hoverOpenTimer = null;
      void openSubmenu(item, false);
    }, 65);
  } else if (openSubmenuId.value !== null) {
    if (hoverOpenTimer) {
      clearTimeout(hoverOpenTimer);
      hoverOpenTimer = null;
    }
    if (!hoverCloseTimer) {
      // Safe pointer-intent grace window so diagonal motion into the flyout doesn't collapse it
      hoverCloseTimer = setTimeout(() => {
        hoverCloseTimer = null;
        openSubmenuId.value = null;
        submenuActiveIndex.value = -1;
      }, 145);
    }
  }
}

function handleParentPointerLeave(item: ContextMenuItem) {
  if (isSubmenuItem(item) && openSubmenuId.value === item.id) {
    return;
  }
  activeIndex.value = -1;
}

function handleSubmenuPanelPointerEnter() {
  if (hoverCloseTimer) {
    clearTimeout(hoverCloseTimer);
    hoverCloseTimer = null;
  }
  if (openSubmenuId.value) {
    const parentIdx = props.items.findIndex((item) => item.id === openSubmenuId.value);
    if (parentIdx !== -1) {
      activeIndex.value = parentIdx;
    }
  }
}

function handleSubmenuPanelPointerLeave() {
  submenuActiveIndex.value = -1;
}

async function triggerItem(item: ContextMenuItem) {
  if (isSubmenuItem(item)) {
    if (!item.disabled) {
      await openSubmenu(item, true);
    }
    return;
  }
  if (!isActionItem(item) || item.disabled) return;
  closeSubmenu();
  emit('close');
  try {
    await item.action();
  } catch (err) {
    console.error('[Vellum] Context menu action failed:', err);
  }
}

function moveFocus(step: 1 | -1) {
  if (openSubmenuItem.value) {
    const list = enabledSubmenuIndices.value;
    if (list.length === 0) return;
    const currentPos = list.indexOf(submenuActiveIndex.value);
    if (currentPos === -1) {
      submenuActiveIndex.value = step === 1 ? list[0] : list[list.length - 1];
    } else {
      const nextPos = (currentPos + step + list.length) % list.length;
      submenuActiveIndex.value = list[nextPos];
    }
    return;
  }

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
      if (openSubmenuId.value !== null) {
        closeSubmenu();
      } else {
        emit('close');
      }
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
    case 'ArrowRight': {
      if (openSubmenuId.value === null && activeIndex.value >= 0 && activeIndex.value < props.items.length) {
        const item = props.items[activeIndex.value];
        if (isSubmenuItem(item) && !item.disabled) {
          e.preventDefault();
          e.stopPropagation();
          void openSubmenu(item, true);
        }
      }
      break;
    }
    case 'ArrowLeft': {
      if (openSubmenuId.value !== null) {
        e.preventDefault();
        e.stopPropagation();
        closeSubmenu();
      }
      break;
    }
    case 'Home':
      e.preventDefault();
      if (openSubmenuItem.value) {
        if (enabledSubmenuIndices.value.length > 0) {
          submenuActiveIndex.value = enabledSubmenuIndices.value[0];
        }
      } else if (enabledIndices.value.length > 0) {
        activeIndex.value = enabledIndices.value[0];
      }
      break;
    case 'End':
      e.preventDefault();
      if (openSubmenuItem.value) {
        if (enabledSubmenuIndices.value.length > 0) {
          submenuActiveIndex.value =
            enabledSubmenuIndices.value[enabledSubmenuIndices.value.length - 1];
        }
      } else if (enabledIndices.value.length > 0) {
        activeIndex.value = enabledIndices.value[enabledIndices.value.length - 1];
      }
      break;
    case 'Enter':
    case ' ':
      if (openSubmenuItem.value) {
        const subChildren = openSubmenuItem.value.children;
        if (submenuActiveIndex.value >= 0 && submenuActiveIndex.value < subChildren.length) {
          e.preventDefault();
          e.stopPropagation();
          void triggerItem(subChildren[submenuActiveIndex.value]);
        }
      } else if (activeIndex.value >= 0 && activeIndex.value < props.items.length) {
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
  if (target && (menuRef.value?.contains(target) || submenuRef.value?.contains(target))) {
    return;
  }
  closeSubmenu();
  emit('close');
}

function onWindowDismiss() {
  if (props.visible) {
    closeSubmenu();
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
    closeSubmenu();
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
  clearHoverTimers();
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
            v-else-if="item.type === 'submenu'"
            :ref="(el) => setItemRef(item.id, el)"
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            :aria-expanded="openSubmenuId === item.id"
            :disabled="item.disabled"
            class="vellum-context-item vellum-context-submenu-trigger"
            :class="{
              'is-active': activeIndex === index && openSubmenuId !== item.id,
              'is-submenu-open': openSubmenuId === item.id,
              'is-disabled': item.disabled,
            }"
            @pointerenter="handleParentPointerEnter(item, index)"
            @pointerleave="handleParentPointerLeave(item)"
            @click.stop="triggerItem(item)"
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
            <ChevronRight class="vellum-context-chevron" :size="14" :stroke-width="1.9" />
          </button>
          <button
            v-else
            :ref="(el) => setItemRef(item.id, el)"
            type="button"
            role="menuitem"
            :disabled="item.disabled"
            class="vellum-context-item"
            :class="{
              'is-active': activeIndex === index,
              'is-disabled': item.disabled,
              'is-danger': item.danger,
            }"
            @pointerenter="handleParentPointerEnter(item, index)"
            @pointerleave="handleParentPointerLeave(item)"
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

    <!-- Nested Apple Liquid Glass Submenu Flyout -->
    <Transition name="vellum-ctx">
      <div
        v-if="visible && openSubmenuItem"
        ref="submenuRef"
        role="menu"
        :aria-label="openSubmenuItem.label"
        data-vellum-chrome="true"
        :data-placement="submenuPos.placement"
        class="vellum-context-menu vellum-submenu-panel"
        :style="{ left: `${submenuPos.x}px`, top: `${submenuPos.y}px` }"
        @pointerenter="handleSubmenuPanelPointerEnter"
        @pointerleave="handleSubmenuPanelPointerLeave"
        @contextmenu.prevent.stop
      >
        <template v-for="(child, childIdx) in openSubmenuItem.children" :key="child.id">
          <div
            v-if="child.type === 'separator'"
            role="separator"
            class="vellum-context-separator"
          />
          <button
            v-else-if="child.type !== 'submenu'"
            type="button"
            role="menuitem"
            :disabled="child.disabled"
            class="vellum-context-item"
            :class="{
              'is-active': submenuActiveIndex === childIdx,
              'is-disabled': child.disabled,
              'is-danger': child.danger,
            }"
            @pointerenter="submenuActiveIndex = child.disabled ? -1 : childIdx"
            @pointerleave="submenuActiveIndex = -1"
            @click="triggerItem(child)"
          >
            <span class="vellum-context-item-left">
              <component
                :is="child.icon ? ICON_MAP[child.icon] : undefined"
                v-if="child.icon && ICON_MAP[child.icon]"
                class="vellum-context-icon"
                :size="15"
                :stroke-width="1.75"
              />
              <span v-else class="vellum-context-icon-spacer" />
              <span class="vellum-context-label">{{ child.label }}</span>
            </span>
            <kbd v-if="child.shortcut" class="vellum-context-shortcut">{{ child.shortcut }}</kbd>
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
  background: var(--vellum-glass-elevated-bg, rgba(255, 255, 255, 0.84));
  backdrop-filter: blur(22px) saturate(185%);
  -webkit-backdrop-filter: blur(22px) saturate(185%);
  border: 1px solid var(--vellum-glass-border, rgba(0, 0, 0, 0.09));
  box-shadow:
    0 12px 36px rgba(0, 0, 0, 0.14),
    0 2px 8px rgba(0, 0, 0, 0.06),
    inset 0 1px 0 rgba(255, 255, 255, 0.58);
  color: var(--vellum-ink, #1d1d1f);
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
  font-size: 13px;
  line-height: 1.35;
  user-select: none;
  transform-origin: top left;
}

.vellum-submenu-panel {
  z-index: 10000;
  min-width: 204px;
  max-width: 276px;
}

.vellum-submenu-panel[data-placement="left"] {
  transform-origin: top right;
}

/* Invisible pointer bridge between parent menu and submenu so diagonal mouse travel stays safe */
.vellum-submenu-panel::before {
  content: "";
  position: absolute;
  top: -8px;
  bottom: -8px;
  width: 14px;
}

.vellum-submenu-panel[data-placement="right"]::before {
  left: -14px;
}

.vellum-submenu-panel[data-placement="left"]::before {
  right: -14px;
}

:global([data-resolved-theme="dark"]) .vellum-context-menu {
  background: var(--vellum-glass-elevated-bg, rgba(36, 36, 39, 0.86));
  border-color: var(--vellum-glass-border, rgba(255, 255, 255, 0.13));
  box-shadow:
    0 16px 40px rgba(0, 0, 0, 0.48),
    0 2px 8px rgba(0, 0, 0, 0.28),
    inset 0 1px 0 rgba(255, 255, 255, 0.12);
  color: var(--vellum-ink, #f5f5f7);
}

:global([data-resolved-theme="sepia"]) .vellum-context-menu {
  background: var(--vellum-glass-elevated-bg, rgba(250, 246, 237, 0.92));
  border-color: var(--vellum-glass-border, rgba(90, 68, 42, 0.16));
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

.vellum-context-item.is-submenu-open:not(.is-disabled) {
  background: var(--vellum-accent-soft, rgba(0, 102, 204, 0.12));
  color: var(--vellum-accent, #0066cc);
}

:global([data-resolved-theme="dark"]) .vellum-context-item.is-active:not(.is-disabled) {
  background: var(--vellum-accent, #2997ff);
  color: #ffffff;
}

:global([data-resolved-theme="dark"]) .vellum-context-item.is-submenu-open:not(.is-disabled) {
  background: var(--vellum-accent-soft, rgba(41, 151, 255, 0.18));
  color: var(--vellum-accent, #2997ff);
}

:global([data-resolved-theme="sepia"]) .vellum-context-item.is-active:not(.is-disabled) {
  background: var(--vellum-accent, #8c5a2b);
  color: #ffffff;
}

:global([data-resolved-theme="sepia"]) .vellum-context-item.is-submenu-open:not(.is-disabled) {
  background: var(--vellum-accent-soft, rgba(140, 90, 43, 0.14));
  color: var(--vellum-accent, #8c5a2b);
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

.vellum-context-chevron {
  flex-shrink: 0;
  opacity: 0.68;
}

.vellum-context-item.is-active:not(.is-disabled) .vellum-context-chevron {
  opacity: 0.95;
}

.vellum-context-item.is-submenu-open:not(.is-disabled) .vellum-context-chevron {
  opacity: 1;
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
