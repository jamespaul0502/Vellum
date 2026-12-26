<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue';
import {
  CheckCircle2,
  Code2,
  ExternalLink,
  Laptop,
  Monitor,
  Palette,
  Pencil,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-vue-next';
import type {
  ContextMenuStatus,
  EditViewMode,
  FontFamilyMode,
  ReaderSettings,
  ThemeMode,
} from '@/types/vellum';
import {
  getWindowsIntegrationStatus,
  openDefaultAppsSettings,
  registerWindowsContextMenu,
  unregisterWindowsContextMenu,
} from '@/services/tauriApi';

const props = defineProps<{
  visible: boolean;
  settings: ReaderSettings;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'update:settings', patch: Partial<ReaderSettings>): void;
  (e: 'reset'): void;
}>();

type SettingsTab = 'appearance' | 'windows';

const activeTab = ref<SettingsTab>('appearance');
const winStatus = ref<ContextMenuStatus | null>(null);
const loadingStatus = ref(false);
const busyAction = ref<'register' | 'unregister' | 'defaultApps' | null>(null);
const toast = ref<{ kind: 'success' | 'error'; message: string } | null>(null);
let toastTimer: ReturnType<typeof setTimeout> | null = null;

const THEME_OPTIONS: Array<{
  value: ThemeMode;
  label: string;
  bg: string;
  fg: string;
  accent: string;
}> = [
  { value: 'system', label: '跟随系统', bg: 'linear-gradient(135deg, #ffffff 50%, #1d1d1f 50%)', fg: '#1d1d1f', accent: '#0066cc' },
  { value: 'light', label: '浅色', bg: '#ffffff', fg: '#1d1d1f', accent: '#0066cc' },
  { value: 'dark', label: '深色', bg: '#161618', fg: '#f5f5f7', accent: '#2997ff' },
  { value: 'sepia', label: '羊皮纸', bg: '#f7f2e7', fg: '#2b2520', accent: '#8c5a2b' },
];

const FONT_OPTIONS: Array<{ value: FontFamilyMode; label: string; sample: string }> = [
  { value: 'sans', label: '无衬线', sample: 'Aa' },
  { value: 'serif', label: '衬线体', sample: 'Aa' },
  { value: 'mono', label: '等宽', sample: 'Aa' },
];

const EDIT_VIEW_OPTIONS: Array<{ value: EditViewMode; label: string }> = [
  { value: 'source', label: '纯源码 (默认)' },
  { value: 'rich', label: '富文本' },
];

const SOURCE_TOGGLE_OPTIONS: Array<{
  key:
    | 'sourceLineNumbers'
    | 'sourceWordWrap'
    | 'sourceCentered'
    | 'sourceMinimap'
    | 'sourceToolbarOpen';
  label: string;
  hint: string;
}> = [
  { key: 'sourceLineNumbers', label: '显示行号', hint: '在源码左侧显示行号标尺' },
  { key: 'sourceWordWrap', label: '自动换行', hint: '长行自动折行，避免横向滚动' },
  { key: 'sourceCentered', label: '居中限宽画布', hint: '按正文最大宽度居中显示源码' },
  { key: 'sourceMinimap', label: '右侧代码缩略图', hint: '显示文档全局鸟瞰与视口滑块' },
  { key: 'sourceToolbarOpen', label: '进入编辑时展开浮动工具栏', hint: '在编辑画布顶部默认展开快捷工具栏' },
];

function showToast(kind: 'success' | 'error', message: string) {
  toast.value = { kind, message };
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.value = null;
  }, 4200);
}

async function refreshWindowsStatus() {
  loadingStatus.value = true;
  try {
    winStatus.value = await getWindowsIntegrationStatus();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showToast('error', `无法读取 Windows 集成状态：${msg}`);
  } finally {
    loadingStatus.value = false;
  }
}

async function handleRegisterContextMenu() {
  busyAction.value = 'register';
  try {
    winStatus.value = await registerWindowsContextMenu();
    showToast('success', '已成功注册 Windows 右键菜单与 .md 文件关联（当前用户 HKCU）。');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showToast('error', `注册失败：${msg}`);
  } finally {
    busyAction.value = null;
  }
}

async function handleUnregisterContextMenu() {
  busyAction.value = 'unregister';
  try {
    winStatus.value = await unregisterWindowsContextMenu();
    showToast('success', '已卸载 Vellum 的 Windows 右键菜单项。');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showToast('error', `卸载失败：${msg}`);
  } finally {
    busyAction.value = null;
  }
}

async function handleOpenDefaultApps() {
  busyAction.value = 'defaultApps';
  try {
    await openDefaultAppsSettings();
    showToast('success', '已打开 Windows 默认应用设置，请在其中搜索 .md 并选择 Vellum。');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showToast('error', `无法打开默认应用设置：${msg}`);
  } finally {
    busyAction.value = null;
  }
}

function updateSetting<K extends keyof ReaderSettings>(key: K, value: ReaderSettings[K]) {
  emit('update:settings', { [key]: value } as Partial<ReaderSettings>);
}

function onFontSizeInput(e: Event) {
  const val = Number((e.target as HTMLInputElement).value);
  updateSetting('fontSize', val);
}

function onLineHeightInput(e: Event) {
  const val = Number((e.target as HTMLInputElement).value);
  updateSetting('lineHeight', val);
}

function onMaxWidthInput(e: Event) {
  const val = Number((e.target as HTMLInputElement).value);
  updateSetting('maxWidth', val);
}

function onKeyDown(e: KeyboardEvent) {
  if (!props.visible) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    emit('close');
  }
}

watch(
  () => props.visible,
  (isVisible) => {
    if (isVisible) {
      window.addEventListener('keydown', onKeyDown);
      void refreshWindowsStatus();
    } else {
      window.removeEventListener('keydown', onKeyDown);
      toast.value = null;
    }
  },
  { immediate: true },
);

onUnmounted(() => {
  window.removeEventListener('keydown', onKeyDown);
  if (toastTimer) clearTimeout(toastTimer);
});
</script>

<template>
  <Teleport to="body">
    <Transition name="vellum-modal">
      <div
        v-if="visible"
        class="vellum-modal-scrim"
        data-vellum-chrome="true"
        role="dialog"
        aria-modal="true"
        aria-labelledby="vellum-settings-title"
        @click.self="emit('close')"
        @contextmenu.prevent.stop
      >
        <div class="vellum-settings-panel">
          <!-- Modal Header -->
          <header class="vellum-settings-header">
            <h2 id="vellum-settings-title" class="vellum-settings-title">设置</h2>
            <nav class="vellum-segmented-tabs" role="tablist" aria-label="设置分区">
              <button
                type="button"
                role="tab"
                :aria-selected="activeTab === 'appearance'"
                class="vellum-seg-tab"
                :class="{ 'is-active': activeTab === 'appearance' }"
                @click="activeTab = 'appearance'"
              >
                <Palette :size="14" :stroke-width="1.75" />
                <span>外观与排版</span>
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="activeTab === 'windows'"
                class="vellum-seg-tab"
                :class="{ 'is-active': activeTab === 'windows' }"
                @click="activeTab = 'windows'"
              >
                <Monitor :size="14" :stroke-width="1.75" />
                <span>Windows 系统集成</span>
              </button>
            </nav>
            <button
              type="button"
              class="vellum-icon-close"
              aria-label="关闭设置"
              @click="emit('close')"
            >
              <X :size="16" :stroke-width="1.75" />
            </button>
          </header>

          <!-- Body -->
          <div class="vellum-settings-body">
            <!-- Section 1: Appearance & Typography -->
            <section v-if="activeTab === 'appearance'" class="vellum-section-stack">
              <div class="vellum-setting-block">
                <div class="vellum-block-label">主题外观</div>
                <div class="vellum-theme-grid">
                  <button
                    v-for="theme in THEME_OPTIONS"
                    :key="theme.value"
                    type="button"
                    class="vellum-theme-card"
                    :class="{ 'is-selected': settings.theme === theme.value }"
                    @click="updateSetting('theme', theme.value)"
                  >
                    <span
                      class="vellum-theme-swatch"
                      :style="{ background: theme.bg }"
                    >
                      <span
                        class="vellum-swatch-dot"
                        :style="{ backgroundColor: theme.accent }"
                      />
                    </span>
                    <span class="vellum-theme-name">{{ theme.label }}</span>
                  </button>
                </div>
              </div>

              <div class="vellum-setting-block">
                <div class="vellum-block-label">正文字体</div>
                <div class="vellum-font-grid">
                  <button
                    v-for="font in FONT_OPTIONS"
                    :key="font.value"
                    type="button"
                    class="vellum-font-btn"
                    :class="[
                      `is-font-${font.value}`,
                      { 'is-selected': settings.fontFamily === font.value },
                    ]"
                    @click="updateSetting('fontFamily', font.value)"
                  >
                    <span class="vellum-font-sample">{{ font.sample }}</span>
                    <span class="vellum-font-label">{{ font.label }}</span>
                  </button>
                </div>
              </div>

              <div class="vellum-setting-block vellum-sliders-card">
                <label class="vellum-slider-row">
                  <span class="vellum-slider-meta">
                    <span>字号</span>
                    <span class="vellum-slider-value">{{ settings.fontSize }} px</span>
                  </span>
                  <input
                    type="range"
                    min="14"
                    max="24"
                    step="1"
                    :value="settings.fontSize"
                    class="vellum-range"
                    @input="onFontSizeInput"
                  />
                </label>

                <label class="vellum-slider-row">
                  <span class="vellum-slider-meta">
                    <span>行高</span>
                    <span class="vellum-slider-value">{{ settings.lineHeight.toFixed(2) }}</span>
                  </span>
                  <input
                    type="range"
                    min="1.4"
                    max="2.1"
                    step="0.05"
                    :value="settings.lineHeight"
                    class="vellum-range"
                    @input="onLineHeightInput"
                  />
                </label>

                <label class="vellum-slider-row">
                  <span class="vellum-slider-meta">
                    <span>正文最大宽度</span>
                    <span class="vellum-slider-value">{{ settings.maxWidth }} px</span>
                  </span>
                  <input
                    type="range"
                    min="640"
                    max="1100"
                    step="20"
                    :value="settings.maxWidth"
                    class="vellum-range"
                    @input="onMaxWidthInput"
                  />
                </label>
              </div>

              <!-- Source Editor Settings Section -->
              <div class="vellum-setting-block">
                <div class="vellum-block-label">源码编辑视图</div>
                <div class="vellum-sliders-card vellum-source-card">
                  <div class="vellum-switch-row vellum-default-view-row">
                    <div class="vellum-switch-copy">
                      <span class="vellum-switch-label">默认编辑视图</span>
                      <span class="vellum-switch-hint">按 Ctrl+E 进入编辑时优先打开的视图</span>
                    </div>
                    <div class="vellum-inline-segmented" role="radiogroup" aria-label="默认编辑视图">
                      <button
                        v-for="opt in EDIT_VIEW_OPTIONS"
                        :key="opt.value"
                        type="button"
                        role="radio"
                        :aria-checked="settings.defaultEditView === opt.value"
                        class="vellum-inline-seg-btn"
                        :class="{ 'is-active': settings.defaultEditView === opt.value }"
                        @click="updateSetting('defaultEditView', opt.value)"
                      >
                        <Code2 v-if="opt.value === 'source'" :size="12.5" :stroke-width="1.8" />
                        <Pencil v-else :size="12.5" :stroke-width="1.8" />
                        <span>{{ opt.label }}</span>
                      </button>
                    </div>
                  </div>

                  <div class="vellum-card-divider" />

                  <div
                    v-for="toggle in SOURCE_TOGGLE_OPTIONS"
                    :key="toggle.key"
                    class="vellum-switch-row"
                  >
                    <div class="vellum-switch-copy">
                      <span class="vellum-switch-label">{{ toggle.label }}</span>
                      <span class="vellum-switch-hint">{{ toggle.hint }}</span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      :aria-checked="settings[toggle.key]"
                      :aria-label="toggle.label"
                      class="vellum-switch"
                      :class="{ 'is-on': settings[toggle.key] }"
                      @click="updateSetting(toggle.key, !settings[toggle.key])"
                    >
                      <span class="vellum-switch-thumb" />
                    </button>
                  </div>
                </div>
              </div>

              <div class="vellum-footer-row">
                <span class="vellum-muted-note">所有排版变更实时同步至阅读与编辑视图。</span>
                <button
                  type="button"
                  class="vellum-btn-secondary"
                  @click="emit('reset')"
                >
                  <RotateCcw :size="14" :stroke-width="1.75" />
                  <span>恢复默认</span>
                </button>
              </div>
            </section>

            <!-- Section 2: Windows System Integration -->
            <section v-else class="vellum-section-stack">
              <div class="vellum-status-card">
                <div class="vellum-status-header">
                  <div class="vellum-status-title-group">
                    <ShieldCheck :size="16" :stroke-width="1.75" class="vellum-accent-icon" />
                    <span>当前用户（HKCU）集成状态</span>
                  </div>
                  <button
                    type="button"
                    class="vellum-refresh-btn"
                    :disabled="loadingStatus"
                    title="刷新状态"
                    @click="refreshWindowsStatus"
                  >
                    <RefreshCw
                      :size="14"
                      :stroke-width="1.75"
                      :class="{ 'is-spinning': loadingStatus }"
                    />
                    <span>刷新</span>
                  </button>
                </div>

                <div class="vellum-status-list">
                  <div class="vellum-status-row">
                    <span>.md / .markdown 右键菜单</span>
                    <span
                      class="vellum-badge"
                      :class="winStatus?.fileMenuRegistered ? 'is-ok' : 'is-off'"
                    >
                      <CheckCircle2 v-if="winStatus?.fileMenuRegistered" :size="13" :stroke-width="2" />
                      <XCircle v-else :size="13" :stroke-width="2" />
                      <span>{{ winStatus?.fileMenuRegistered ? '已注册' : '未注册' }}</span>
                    </span>
                  </div>

                  <div class="vellum-status-row">
                    <span>文件夹右键菜单</span>
                    <span
                      class="vellum-badge"
                      :class="winStatus?.dirMenuRegistered ? 'is-ok' : 'is-off'"
                    >
                      <CheckCircle2 v-if="winStatus?.dirMenuRegistered" :size="13" :stroke-width="2" />
                      <XCircle v-else :size="13" :stroke-width="2" />
                      <span>{{ winStatus?.dirMenuRegistered ? '已注册' : '未注册' }}</span>
                    </span>
                  </div>

                  <div class="vellum-status-row">
                    <span>.md ProgID 文件关联</span>
                    <span
                      class="vellum-badge"
                      :class="winStatus?.progIdRegistered ? 'is-ok' : 'is-off'"
                    >
                      <CheckCircle2 v-if="winStatus?.progIdRegistered" :size="13" :stroke-width="2" />
                      <XCircle v-else :size="13" :stroke-width="2" />
                      <span>{{ winStatus?.progIdRegistered ? '已注册' : '未注册' }}</span>
                    </span>
                  </div>
                </div>

                <div class="vellum-exe-info">
                  <div class="vellum-exe-row">
                    <Laptop :size="13" :stroke-width="1.75" />
                    <span class="vellum-exe-label">当前程序路径：</span>
                    <code class="vellum-exe-path">{{ winStatus?.currentExePath || '（非 Tauri 桌面环境）' }}</code>
                  </div>
                  <div v-if="winStatus?.registeredExePath" class="vellum-exe-row">
                    <span class="vellum-exe-spacer" />
                    <span class="vellum-exe-label">已注册路径：</span>
                    <code class="vellum-exe-path">{{ winStatus.registeredExePath }}</code>
                  </div>
                </div>
              </div>

              <div class="vellum-win-actions">
                <button
                  type="button"
                  class="vellum-btn-primary"
                  :disabled="busyAction !== null"
                  @click="handleRegisterContextMenu"
                >
                  <span>{{ busyAction === 'register' ? '正在注册…' : '一键注册 Windows 右键菜单' }}</span>
                </button>

                <div class="vellum-win-secondary-row">
                  <button
                    type="button"
                    class="vellum-btn-secondary"
                    :disabled="busyAction !== null"
                    @click="handleOpenDefaultApps"
                  >
                    <ExternalLink :size="14" :stroke-width="1.75" />
                    <span>打开 Windows 默认应用设置（关联双击 .md）</span>
                  </button>

                  <button
                    type="button"
                    class="vellum-btn-danger"
                    :disabled="busyAction !== null"
                    @click="handleUnregisterContextMenu"
                  >
                    <Trash2 :size="14" :stroke-width="1.75" />
                    <span>{{ busyAction === 'unregister' ? '正在卸载…' : '卸载右键菜单' }}</span>
                  </button>
                </div>
              </div>

              <Transition name="vellum-toast">
                <div
                  v-if="toast"
                  role="status"
                  class="vellum-inline-toast"
                  :class="toast.kind === 'success' ? 'is-success' : 'is-error'"
                >
                  <CheckCircle2 v-if="toast.kind === 'success'" :size="15" :stroke-width="1.8" />
                  <XCircle v-else :size="15" :stroke-width="1.8" />
                  <span>{{ toast.message }}</span>
                </div>
              </Transition>

              <p class="vellum-muted-note">
                右键菜单与 ProgID 均写入当前用户注册表（HKCU\Software\Classes），无需管理员权限，随时可一键完整清理。
              </p>
            </section>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.vellum-modal-scrim {
  position: fixed;
  inset: 0;
  z-index: 9500;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.34);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
}

.vellum-settings-panel {
  width: 100%;
  max-width: 560px;
  max-height: calc(100vh - 48px);
  display: flex;
  flex-direction: column;
  border-radius: 20px;
  background: var(--vellum-surface, #ffffff);
  color: var(--vellum-ink, #1d1d1f);
  border: 1px solid var(--vellum-border, rgba(0, 0, 0, 0.1));
  box-shadow:
    0 24px 64px rgba(0, 0, 0, 0.22),
    0 4px 12px rgba(0, 0, 0, 0.08);
  overflow: hidden;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
}

:global([data-resolved-theme="dark"]) .vellum-settings-panel {
  background: var(--vellum-surface, #1d1d1f);
  color: var(--vellum-ink, #f5f5f7);
  border-color: rgba(255, 255, 255, 0.12);
}

:global([data-resolved-theme="sepia"]) .vellum-settings-panel {
  background: var(--vellum-surface, #f7f2e7);
  color: var(--vellum-ink, #2b2520);
  border-color: rgba(90, 68, 42, 0.16);
}

.vellum-settings-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 20px;
  border-bottom: 1px solid var(--vellum-border, rgba(0, 0, 0, 0.08));
}

:global([data-resolved-theme="dark"]) .vellum-settings-header {
  border-bottom-color: rgba(255, 255, 255, 0.09);
}

.vellum-settings-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.vellum-segmented-tabs {
  display: inline-flex;
  padding: 3px;
  border-radius: 10px;
  background: var(--vellum-surface-soft, rgba(128, 128, 128, 0.1));
}

.vellum-seg-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--vellum-ink-secondary, #6e6e73);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, transform 90ms ease;
}

.vellum-seg-tab:active {
  transform: scale(0.97);
}

.vellum-seg-tab.is-active {
  background: var(--vellum-surface, #ffffff);
  color: var(--vellum-ink, #1d1d1f);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

:global([data-resolved-theme="dark"]) .vellum-seg-tab.is-active {
  background: rgba(255, 255, 255, 0.14);
  color: #ffffff;
}

.vellum-icon-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--vellum-ink-secondary, #6e6e73);
  cursor: pointer;
  transition: background-color 120ms ease, transform 90ms ease;
}

.vellum-icon-close:hover {
  background: rgba(128, 128, 128, 0.12);
}

.vellum-icon-close:active {
  transform: scale(0.94);
}

.vellum-settings-body {
  padding: 20px;
  overflow-y: auto;
}

.vellum-section-stack {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.vellum-setting-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.vellum-block-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--vellum-ink-secondary, #6e6e73);
  letter-spacing: 0.01em;
}

.vellum-theme-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
}

.vellum-theme-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 10px 8px;
  border-radius: 12px;
  border: 1.5px solid var(--vellum-border, rgba(0, 0, 0, 0.09));
  background: transparent;
  color: inherit;
  cursor: pointer;
  transition: border-color 140ms ease, transform 90ms ease, background-color 140ms ease;
}

.vellum-theme-card:active {
  transform: scale(0.97);
}

.vellum-theme-card.is-selected {
  border-color: var(--vellum-accent, #0066cc);
  background: rgba(0, 102, 204, 0.06);
}

:global([data-resolved-theme="dark"]) .vellum-theme-card.is-selected {
  border-color: var(--vellum-accent, #2997ff);
  background: rgba(41, 151, 255, 0.12);
}

.vellum-theme-swatch {
  position: relative;
  width: 100%;
  height: 36px;
  border-radius: 8px;
  border: 1px solid rgba(128, 128, 128, 0.2);
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
  padding: 5px;
  box-sizing: border-box;
}

.vellum-swatch-dot {
  width: 8px;
  height: 8px;
  border-radius: 9999px;
}

.vellum-theme-name {
  font-size: 12.5px;
  font-weight: 500;
}

.vellum-font-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

.vellum-font-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1.5px solid var(--vellum-border, rgba(0, 0, 0, 0.09));
  background: transparent;
  color: inherit;
  cursor: pointer;
  transition: border-color 140ms ease, transform 90ms ease, background-color 140ms ease;
}

.vellum-font-btn:active {
  transform: scale(0.97);
}

.vellum-font-btn.is-selected {
  border-color: var(--vellum-accent, #0066cc);
  background: rgba(0, 102, 204, 0.06);
}

:global([data-resolved-theme="dark"]) .vellum-font-btn.is-selected {
  border-color: var(--vellum-accent, #2997ff);
  background: rgba(41, 151, 255, 0.12);
}

.vellum-font-sample {
  font-size: 16px;
  font-weight: 600;
}

.vellum-font-btn.is-font-sans .vellum-font-sample {
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif;
}

.vellum-font-btn.is-font-serif .vellum-font-sample {
  font-family: Georgia, "Songti SC", "SimSun", serif;
}

.vellum-font-btn.is-font-mono .vellum-font-sample {
  font-family: ui-monospace, "Cascadia Code", Consolas, monospace;
}

.vellum-font-label {
  font-size: 13px;
}

.vellum-sliders-card,
.vellum-status-card {
  padding: 14px 16px;
  border-radius: 14px;
  border: 1px solid var(--vellum-border, rgba(0, 0, 0, 0.08));
  background: var(--vellum-surface-soft, rgba(128, 128, 128, 0.04));
}

:global([data-resolved-theme="dark"]) .vellum-sliders-card,
:global([data-resolved-theme="dark"]) .vellum-status-card {
  border-color: rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.04);
}

.vellum-slider-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.vellum-slider-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
}

.vellum-slider-value {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  color: var(--vellum-accent, #0066cc);
}

:global([data-resolved-theme="dark"]) .vellum-slider-value {
  color: var(--vellum-accent, #2997ff);
}

.vellum-range {
  width: 100%;
  accent-color: var(--vellum-accent, #0066cc);
  cursor: pointer;
}

.vellum-source-card {
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.vellum-default-view-row {
  flex-wrap: wrap;
}

.vellum-card-divider {
  height: 1px;
  background: var(--vellum-border-subtle, rgba(0, 0, 0, 0.06));
}

:global([data-resolved-theme="dark"]) .vellum-card-divider {
  background: rgba(255, 255, 255, 0.08);
}

.vellum-switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.vellum-switch-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.vellum-switch-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--vellum-ink, #1d1d1f);
}

.vellum-switch-hint {
  font-size: 11.5px;
  color: var(--vellum-ink-secondary, #6e6e73);
}

.vellum-inline-segmented {
  display: inline-flex;
  padding: 2px;
  border-radius: 9px;
  background: var(--vellum-surface-hover, rgba(128, 128, 128, 0.1));
}

.vellum-inline-seg-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--vellum-ink-secondary, #6e6e73);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, transform 90ms ease;
}

.vellum-inline-seg-btn:active {
  transform: scale(0.97);
}

.vellum-inline-seg-btn.is-active {
  background: var(--vellum-surface-elevated, #ffffff);
  color: var(--vellum-accent, #0066cc);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

:global([data-resolved-theme="dark"]) .vellum-inline-seg-btn.is-active {
  background: rgba(255, 255, 255, 0.14);
  color: var(--vellum-accent, #2997ff);
}

.vellum-switch {
  position: relative;
  flex-shrink: 0;
  width: 38px;
  height: 22px;
  padding: 2px;
  border: none;
  border-radius: 9999px;
  background: rgba(120, 120, 128, 0.28);
  cursor: pointer;
  transition: background-color 160ms cubic-bezier(0.22, 1, 0.36, 1);
}

.vellum-switch.is-on {
  background: var(--vellum-accent, #0066cc);
}

:global([data-resolved-theme="dark"]) .vellum-switch.is-on {
  background: var(--vellum-accent, #2997ff);
}

.vellum-switch-thumb {
  display: block;
  width: 18px;
  height: 18px;
  border-radius: 9999px;
  background: #ffffff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.22);
  transform: translateX(0);
  transition: transform 170ms cubic-bezier(0.22, 1, 0.36, 1);
}

.vellum-switch.is-on .vellum-switch-thumb {
  transform: translateX(16px);
}

.vellum-footer-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.vellum-muted-note {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--vellum-ink-secondary, #6e6e73);
}

/* Windows Integration Section */
.vellum-status-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.vellum-status-title-group {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  font-weight: 600;
}

.vellum-accent-icon {
  color: var(--vellum-accent, #0066cc);
}

.vellum-refresh-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border: 1px solid var(--vellum-border, rgba(0, 0, 0, 0.1));
  border-radius: 8px;
  background: transparent;
  color: var(--vellum-ink-secondary, #6e6e73);
  font-size: 12px;
  cursor: pointer;
}

.vellum-refresh-btn:hover {
  background: rgba(128, 128, 128, 0.08);
}

.is-spinning {
  animation: vellum-spin 900ms linear infinite;
}

@keyframes vellum-spin {
  to {
    transform: rotate(360deg);
  }
}

.vellum-status-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.vellum-status-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  padding: 4px 0;
}

.vellum-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 9px;
  border-radius: 9999px;
  font-size: 12px;
  font-weight: 500;
}

.vellum-badge.is-ok {
  background: rgba(24, 152, 68, 0.13);
  color: #167c39;
}

:global([data-resolved-theme="dark"]) .vellum-badge.is-ok {
  background: rgba(48, 209, 88, 0.16);
  color: #30d158;
}

.vellum-badge.is-off {
  background: rgba(128, 128, 128, 0.13);
  color: var(--vellum-ink-secondary, #6e6e73);
}

.vellum-exe-info {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--vellum-border, rgba(0, 0, 0, 0.08));
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 11.5px;
  color: var(--vellum-ink-secondary, #6e6e73);
}

.vellum-exe-row {
  display: flex;
  align-items: baseline;
  gap: 5px;
  min-width: 0;
}

.vellum-exe-spacer {
  width: 13px;
  flex-shrink: 0;
}

.vellum-exe-label {
  flex-shrink: 0;
}

.vellum-exe-path {
  font-family: ui-monospace, "Cascadia Code", Consolas, monospace;
  font-size: 11px;
  word-break: break-all;
  color: var(--vellum-ink, #1d1d1f);
}

:global([data-resolved-theme="dark"]) .vellum-exe-path {
  color: var(--vellum-ink, #f5f5f7);
}

.vellum-win-actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.vellum-win-secondary-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.vellum-btn-primary,
.vellum-btn-secondary,
.vellum-btn-danger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 9px 14px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: opacity 120ms ease, background-color 120ms ease, transform 90ms ease;
}

.vellum-btn-primary:active:not(:disabled),
.vellum-btn-secondary:active:not(:disabled),
.vellum-btn-danger:active:not(:disabled) {
  transform: scale(0.98);
}

.vellum-btn-primary:disabled,
.vellum-btn-secondary:disabled,
.vellum-btn-danger:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.vellum-btn-primary {
  border: none;
  background: var(--vellum-accent, #0066cc);
  color: #ffffff;
}

.vellum-btn-primary:hover:not(:disabled) {
  filter: brightness(1.06);
}

:global([data-resolved-theme="dark"]) .vellum-btn-primary {
  background: var(--vellum-accent, #2997ff);
}

.vellum-btn-secondary {
  flex: 1;
  border: 1px solid var(--vellum-border, rgba(0, 0, 0, 0.12));
  background: transparent;
  color: inherit;
}

.vellum-btn-secondary:hover:not(:disabled) {
  background: rgba(128, 128, 128, 0.08);
}

.vellum-btn-danger {
  border: 1px solid rgba(215, 0, 21, 0.28);
  background: rgba(215, 0, 21, 0.06);
  color: #c80014;
}

:global([data-resolved-theme="dark"]) .vellum-btn-danger {
  border-color: rgba(255, 69, 58, 0.34);
  background: rgba(255, 69, 58, 0.12);
  color: #ff453a;
}

.vellum-btn-danger:hover:not(:disabled) {
  background: rgba(215, 0, 21, 0.12);
}

.vellum-inline-toast {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  font-size: 12.5px;
  line-height: 1.45;
}

.vellum-inline-toast.is-success {
  background: rgba(24, 152, 68, 0.12);
  color: #167c39;
}

:global([data-resolved-theme="dark"]) .vellum-inline-toast.is-success {
  background: rgba(48, 209, 88, 0.16);
  color: #30d158;
}

.vellum-inline-toast.is-error {
  background: rgba(215, 0, 21, 0.1);
  color: #c80014;
}

:global([data-resolved-theme="dark"]) .vellum-inline-toast.is-error {
  background: rgba(255, 69, 58, 0.16);
  color: #ff453a;
}

/* Transitions */
.vellum-modal-enter-active,
.vellum-modal-leave-active {
  transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.vellum-modal-enter-active .vellum-settings-panel,
.vellum-modal-leave-active .vellum-settings-panel {
  transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease;
}

.vellum-modal-enter-from,
.vellum-modal-leave-to {
  opacity: 0;
}

.vellum-modal-enter-from .vellum-settings-panel,
.vellum-modal-leave-to .vellum-settings-panel {
  transform: scale(0.96) translateY(6px);
  opacity: 0;
}

.vellum-toast-enter-active,
.vellum-toast-leave-active {
  transition: opacity 160ms ease, transform 160ms ease;
}

.vellum-toast-enter-from,
.vellum-toast-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

@media (prefers-reduced-motion: reduce) {
  .vellum-modal-enter-active .vellum-settings-panel,
  .vellum-modal-leave-active .vellum-settings-panel {
    transform: none !important;
  }
}
</style>
