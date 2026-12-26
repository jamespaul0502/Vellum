<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import {
  BookOpen,
  CaseSensitive,
  Code2,
  Copy,
  Eye,
  EyeOff,
  FilePlus2,
  FolderOpen,
  Minus,
  PanelLeft,
  Pencil,
  Save,
  Settings,
  Square,
  X,
} from 'lucide-vue-next';
import type { FontFamilyMode, ReaderSettings, TabMode, TabState, ThemeMode } from '@/types/vellum';

const props = defineProps<{
  tabs: TabState[];
  activeTabId: string | null;
  activeTab: TabState | null;
  sidebarOpen: boolean;
  settings: ReaderSettings;
  isMaximized?: boolean;
}>();

const emit = defineEmits<{
  (e: 'toggle-sidebar'): void;
  (e: 'open-file'): void;
  (e: 'open-folder'): void;
  (e: 'select-tab', id: string): void;
  (e: 'close-tab', id: string): void;
  (e: 'tab-contextmenu', payload: { event: MouseEvent; tab: TabState; index: number }): void;
  (e: 'set-mode', mode: TabMode): void;
  (e: 'toggle-mode'): void;
  (e: 'toggle-focus'): void;
  (e: 'update-settings', patch: Partial<ReaderSettings>): void;
  (e: 'open-settings'): void;
  (e: 'open-find'): void;
  (e: 'save'): void;
  (e: 'minimize'): void;
  (e: 'toggle-maximize'): void;
  (e: 'close-window'): void;
}>();

const tabStripRef = ref<HTMLElement | null>(null);
const popoverRef = ref<HTMLElement | null>(null);
const popoverTriggerRef = ref<HTMLElement | null>(null);
const appearanceOpen = ref(false);

const themeOptions: Array<{ value: ThemeMode; label: string; swatch: string }> = [
  { value: 'system', label: '系统', swatch: 'linear-gradient(135deg, #ffffff 50%, #1d1d1f 50%)' },
  { value: 'light', label: '浅色', swatch: '#ffffff' },
  { value: 'dark', label: '深色', swatch: '#141416' },
  { value: 'sepia', label: '羊皮纸', swatch: '#f7f2e7' },
];

const fontOptions: Array<{ value: FontFamilyMode; label: string }> = [
  { value: 'sans', label: '无衬线' },
  { value: 'serif', label: '衬线' },
  { value: 'mono', label: '等宽' },
];

const widthPresets = [
  { label: '窄', value: 680 },
  { label: '适中', value: 780 },
  { label: '宽', value: 940 },
];

function onTabWheel(event: WheelEvent) {
  if (!tabStripRef.value) return;
  if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
    tabStripRef.value.scrollLeft += event.deltaY;
  }
}

function onTabAuxClick(event: MouseEvent, tabId: string) {
  if (event.button === 1) {
    event.preventDefault();
    emit('close-tab', tabId);
  }
}

function onTabContextMenu(event: MouseEvent, tab: TabState, index: number) {
  event.preventDefault();
  event.stopPropagation();
  emit('tab-contextmenu', { event, tab, index });
}

function handleSelectMode(mode: TabMode) {
  if (!props.activeTab || props.activeTab.mode === mode) return;
  emit('set-mode', mode);
}

function stepFontSize(delta: number) {
  const next = Math.min(24, Math.max(14, props.settings.fontSize + delta));
  emit('update-settings', { fontSize: next });
}

function handleDocumentPointerDown(event: MouseEvent) {
  if (!appearanceOpen.value) return;
  const target = event.target as Node | null;
  if (
    target &&
    !popoverRef.value?.contains(target) &&
    !popoverTriggerRef.value?.contains(target)
  ) {
    appearanceOpen.value = false;
  }
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && appearanceOpen.value) {
    appearanceOpen.value = false;
  }
}

onMounted(() => {
  window.addEventListener('pointerdown', handleDocumentPointerDown);
  window.addEventListener('keydown', handleKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', handleDocumentPointerDown);
  window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <header
    data-vellum-chrome="true"
    class="vellum-titlebar liquid-glass relative z-30 flex h-[40px] w-full shrink-0 select-none items-center border-b px-2"
    @dblclick.self="emit('toggle-maximize')"
  >
    <!-- Left Navigation & File Actions -->
    <div class="flex shrink-0 items-center gap-0.5 pr-1.5">
      <button
        type="button"
        class="titlebar-icon-btn"
        :class="{ 'is-active': sidebarOpen }"
        title="切换侧边栏 (Ctrl+B)"
        aria-label="切换侧边栏"
        @click="emit('toggle-sidebar')"
      >
        <PanelLeft :size="16" :stroke-width="1.75" />
      </button>

      <button
        type="button"
        class="titlebar-icon-btn"
        title="打开 Markdown 文件 (Ctrl+O)"
        aria-label="打开 Markdown 文件"
        @click="emit('open-file')"
      >
        <FilePlus2 :size="16" :stroke-width="1.75" />
      </button>

      <button
        type="button"
        class="titlebar-icon-btn"
        title="打开文件夹"
        aria-label="打开文件夹"
        @click="emit('open-folder')"
      >
        <FolderOpen :size="16" :stroke-width="1.75" />
      </button>
    </div>

    <!-- Center Scrollable Tab Strip + Drag Region -->
    <div
      ref="tabStripRef"
      data-tauri-drag-region
      class="no-scrollbar flex h-full min-w-0 flex-1 items-center gap-1 overflow-x-auto px-1"
      @wheel.prevent="onTabWheel"
      @dblclick.self="emit('toggle-maximize')"
    >
      <template v-if="tabs.length > 0">
        <div
          v-for="(tab, index) in tabs"
          :key="tab.id"
          role="tab"
          :aria-selected="tab.id === activeTabId"
          :title="tab.path"
          class="group relative flex h-[28px] max-w-[196px] min-w-[96px] shrink-0 cursor-pointer items-center gap-1.5 rounded-[8px] px-2.5 text-[12.5px] transition-colors active:scale-[0.98]"
          :class="
            tab.id === activeTabId
              ? 'bg-[var(--vellum-surface-elevated)] text-[var(--vellum-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.06)] ring-1 ring-[var(--vellum-border)]'
              : 'text-[var(--vellum-ink-secondary)] hover:bg-[var(--vellum-surface-hover)] hover:text-[var(--vellum-ink)]'
          "
          @click="emit('select-tab', tab.id)"
          @auxclick="onTabAuxClick($event, tab.id)"
          @contextmenu="onTabContextMenu($event, tab, index)"
        >
          <span
            v-if="tab.isDirty"
            class="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--vellum-accent)]"
            title="未保存更改"
          />
          <span
            v-else-if="tab.externalChanged"
            class="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500"
            title="磁盘文件已更新"
          />
          <span class="truncate font-medium">{{ tab.title }}</span>
          <button
            type="button"
            class="ml-auto flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] text-[var(--vellum-ink-muted)] opacity-0 transition-opacity hover:bg-[var(--vellum-surface-active)] hover:text-[var(--vellum-ink)] group-hover:opacity-100"
            :class="{ 'opacity-70': tab.id === activeTabId }"
            title="关闭标签页 (Ctrl+W)"
            aria-label="关闭标签页"
            @click.stop="emit('close-tab', tab.id)"
          >
            <X :size="12" :stroke-width="2" />
          </button>
        </div>
      </template>

      <div
        data-tauri-drag-region
        class="flex h-full min-w-[36px] flex-1 items-center"
        @dblclick="emit('toggle-maximize')"
      >
        <span
          v-if="tabs.length === 0"
          data-tauri-drag-region
          class="pl-1 text-[12.5px] font-medium tracking-tight text-[var(--vellum-ink-secondary)]"
        >
          Vellum
        </span>
      </div>
    </div>

    <!-- Right Controls: Mode Toggle, Focus, Quick Typography, Settings, Window Controls -->
    <div class="flex shrink-0 items-center gap-1 pl-1.5">
      <!-- Save button when dirty -->
      <button
        v-if="activeTab && activeTab.isDirty"
        type="button"
        class="flex h-[26px] items-center gap-1 rounded-[8px] bg-[var(--vellum-accent-soft)] px-2 text-[12px] font-medium text-[var(--vellum-accent)] transition-all hover:opacity-90 active:scale-[0.97]"
        title="保存文档 (Ctrl+S)"
        @click="emit('save')"
      >
        <Save :size="13" :stroke-width="1.75" />
        <span>保存</span>
      </button>

      <!-- 3-Way Mode Segmented Control: Read / Source / Rich -->
      <div
        v-if="activeTab"
        class="flex h-[26px] items-center rounded-[8px] bg-[var(--vellum-surface-hover)] p-[2px]"
        role="group"
        aria-label="阅读、源码与富文本视图切换"
      >
        <button
          type="button"
          class="flex h-[22px] items-center gap-1 rounded-[6px] px-1.5 text-[11.5px] font-medium transition-all active:scale-[0.97]"
          :class="
            activeTab.mode === 'read'
              ? 'bg-[var(--vellum-surface-elevated)] text-[var(--vellum-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
              : 'text-[var(--vellum-ink-secondary)] hover:text-[var(--vellum-ink)]'
          "
          :aria-pressed="activeTab.mode === 'read'"
          title="锁定阅读模式 (Ctrl+E)"
          @click="handleSelectMode('read')"
        >
          <BookOpen :size="12" :stroke-width="1.8" />
          <span>阅读</span>
        </button>
        <button
          type="button"
          class="flex h-[22px] items-center gap-1 rounded-[6px] px-1.5 text-[11.5px] font-medium transition-all active:scale-[0.97]"
          :class="
            activeTab.mode === 'source'
              ? 'bg-[var(--vellum-surface-elevated)] text-[var(--vellum-accent)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
              : 'text-[var(--vellum-ink-secondary)] hover:text-[var(--vellum-ink)]'
          "
          :aria-pressed="activeTab.mode === 'source'"
          title="纯源码编辑视图 (Ctrl+E / Ctrl+Shift+E)"
          @click="handleSelectMode('source')"
        >
          <Code2 :size="12" :stroke-width="1.8" />
          <span>源码</span>
        </button>
        <button
          type="button"
          class="flex h-[22px] items-center gap-1 rounded-[6px] px-1.5 text-[11.5px] font-medium transition-all active:scale-[0.97]"
          :class="
            activeTab.mode === 'rich'
              ? 'bg-[var(--vellum-surface-elevated)] text-[var(--vellum-accent)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
              : 'text-[var(--vellum-ink-secondary)] hover:text-[var(--vellum-ink)]'
          "
          :aria-pressed="activeTab.mode === 'rich'"
          title="富文本编辑视图 (Ctrl+Shift+E)"
          @click="handleSelectMode('rich')"
        >
          <Pencil :size="12" :stroke-width="1.8" />
          <span>富文本</span>
        </button>
      </div>

      <!-- Focus Mode -->
      <button
        type="button"
        class="titlebar-icon-btn"
        :class="{ 'is-active': settings.focusMode }"
        :title="settings.focusMode ? '退出专注阅读' : '专注阅读模式'"
        aria-label="专注阅读模式"
        @click="emit('toggle-focus')"
      >
        <EyeOff v-if="settings.focusMode" :size="15" :stroke-width="1.75" />
        <Eye v-else :size="15" :stroke-width="1.75" />
      </button>

      <!-- Quick Typography & Theme Popover Trigger -->
      <div class="relative">
        <button
          ref="popoverTriggerRef"
          type="button"
          class="titlebar-icon-btn"
          :class="{ 'is-active': appearanceOpen }"
          title="外观与排版"
          aria-label="外观与排版"
          :aria-expanded="appearanceOpen"
          @click="appearanceOpen = !appearanceOpen"
        >
          <CaseSensitive :size="16" :stroke-width="1.75" />
        </button>

        <Transition name="vellum-popover">
          <div
            v-if="appearanceOpen"
            ref="popoverRef"
            class="liquid-glass-elevated absolute right-0 top-[34px] z-50 w-[264px] origin-top-right rounded-[14px] p-3.5 text-[12.5px] text-[var(--vellum-ink)]"
          >
            <!-- Theme Swatches -->
            <div class="mb-3">
              <div class="mb-1.5 text-[11px] font-medium text-[var(--vellum-ink-secondary)]">
                主题外观
              </div>
              <div class="grid grid-cols-4 gap-1.5">
                <button
                  v-for="item in themeOptions"
                  :key="item.value"
                  type="button"
                  class="flex flex-col items-center gap-1 rounded-[9px] py-1.5 transition-all active:scale-[0.96]"
                  :class="
                    settings.theme === item.value
                      ? 'bg-[var(--vellum-accent-soft)] text-[var(--vellum-accent)] ring-1 ring-[var(--vellum-accent)]'
                      : 'hover:bg-[var(--vellum-surface-hover)] text-[var(--vellum-ink-secondary)]'
                  "
                  @click="emit('update-settings', { theme: item.value })"
                >
                  <span
                    class="h-4 w-4 rounded-full border border-black/15"
                    :style="{ background: item.swatch }"
                  />
                  <span class="text-[11px] font-medium">{{ item.label }}</span>
                </button>
              </div>
            </div>

            <!-- Font Family -->
            <div class="mb-3">
              <div class="mb-1.5 text-[11px] font-medium text-[var(--vellum-ink-secondary)]">
                正文字体
              </div>
              <div class="grid grid-cols-3 gap-1 rounded-[9px] bg-[var(--vellum-surface-hover)] p-0.5">
                <button
                  v-for="font in fontOptions"
                  :key="font.value"
                  type="button"
                  class="rounded-[7px] py-1 text-[11.5px] font-medium transition-all active:scale-[0.97]"
                  :class="
                    settings.fontFamily === font.value
                      ? 'bg-[var(--vellum-surface-elevated)] text-[var(--vellum-ink)] shadow-xs'
                      : 'text-[var(--vellum-ink-secondary)] hover:text-[var(--vellum-ink)]'
                  "
                  @click="emit('update-settings', { fontFamily: font.value })"
                >
                  {{ font.label }}
                </button>
              </div>
            </div>

            <!-- Font Size Stepper -->
            <div class="mb-3 flex items-center justify-between">
              <span class="text-[11.5px] font-medium text-[var(--vellum-ink-secondary)]">字号</span>
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  class="flex h-6 w-7 items-center justify-center rounded-[7px] border border-[var(--vellum-border)] text-[13px] hover:bg-[var(--vellum-surface-hover)] active:scale-[0.96]"
                  aria-label="减小字号"
                  @click="stepFontSize(-1)"
                >
                  A-
                </button>
                <span class="w-10 text-center text-[12px] font-medium tabular-nums">
                  {{ settings.fontSize }}px
                </span>
                <button
                  type="button"
                  class="flex h-6 w-7 items-center justify-center rounded-[7px] border border-[var(--vellum-border)] text-[13px] hover:bg-[var(--vellum-surface-hover)] active:scale-[0.96]"
                  aria-label="增大字号"
                  @click="stepFontSize(1)"
                >
                  A+
                </button>
              </div>
            </div>

            <!-- Reading Width Presets -->
            <div class="flex items-center justify-between">
              <span class="text-[11.5px] font-medium text-[var(--vellum-ink-secondary)]">
                版心宽度
              </span>
              <div class="flex items-center gap-1 rounded-[8px] bg-[var(--vellum-surface-hover)] p-0.5">
                <button
                  v-for="preset in widthPresets"
                  :key="preset.value"
                  type="button"
                  class="rounded-[6px] px-2 py-0.5 text-[11px] font-medium transition-all active:scale-[0.97]"
                  :class="
                    Math.abs(settings.maxWidth - preset.value) <= 40
                      ? 'bg-[var(--vellum-surface-elevated)] text-[var(--vellum-ink)] shadow-xs'
                      : 'text-[var(--vellum-ink-secondary)] hover:text-[var(--vellum-ink)]'
                  "
                  @click="emit('update-settings', { maxWidth: preset.value })"
                >
                  {{ preset.label }}
                </button>
              </div>
            </div>
          </div>
        </Transition>
      </div>

      <!-- Settings -->
      <button
        type="button"
        class="titlebar-icon-btn"
        title="偏好设置与 Windows 集成"
        aria-label="偏好设置"
        @click="emit('open-settings')"
      >
        <Settings :size="15.5" :stroke-width="1.75" />
      </button>

      <!-- Subtle Divider -->
      <div class="mx-1 h-3.5 w-[1px] bg-[var(--vellum-border)]" />

      <!-- Windows Native-Style Window Controls -->
      <div class="flex items-center">
        <button
          type="button"
          class="win-ctrl-btn"
          title="最小化"
          aria-label="最小化窗口"
          @click="emit('minimize')"
        >
          <Minus :size="14" :stroke-width="1.75" />
        </button>
        <button
          type="button"
          class="win-ctrl-btn"
          :title="isMaximized ? '还原' : '最大化'"
          :aria-label="isMaximized ? '还原窗口' : '最大化窗口'"
          @click="emit('toggle-maximize')"
        >
          <Copy v-if="isMaximized" :size="12" :stroke-width="1.75" />
          <Square v-else :size="12" :stroke-width="1.75" />
        </button>
        <button
          type="button"
          class="win-ctrl-btn win-ctrl-close"
          title="关闭"
          aria-label="关闭窗口"
          @click="emit('close-window')"
        >
          <X :size="14.5" :stroke-width="1.75" />
        </button>
      </div>
    </div>
  </header>
</template>

<style scoped>
.titlebar-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  color: var(--vellum-ink-secondary);
  transition: background-color 140ms ease, color 140ms ease, transform 100ms ease;
}

.titlebar-icon-btn:hover {
  background-color: var(--vellum-surface-hover);
  color: var(--vellum-ink);
}

.titlebar-icon-btn:active {
  transform: scale(0.95);
}

.titlebar-icon-btn.is-active {
  background-color: var(--vellum-accent-soft);
  color: var(--vellum-accent);
}

.win-ctrl-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 28px;
  border-radius: 7px;
  color: var(--vellum-ink-secondary);
  transition: background-color 120ms ease, color 120ms ease;
}

.win-ctrl-btn:hover {
  background-color: var(--vellum-surface-hover);
  color: var(--vellum-ink);
}

.win-ctrl-close:hover {
  background-color: #e81123;
  color: #ffffff;
}

.vellum-popover-enter-active,
.vellum-popover-leave-active {
  transition: opacity 150ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
}

.vellum-popover-enter-from,
.vellum-popover-leave-to {
  opacity: 0;
  transform: scale(0.95) translateY(-4px);
}
</style>
