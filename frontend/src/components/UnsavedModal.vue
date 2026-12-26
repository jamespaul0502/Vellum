<script setup lang="ts">
import { onUnmounted, watch } from 'vue';
import { FileWarning } from 'lucide-vue-next';

const props = defineProps<{
  visible: boolean;
  fileName: string;
}>();

const emit = defineEmits<{
  (e: 'save'): void;
  (e: 'discard'): void;
  (e: 'cancel'): void;
}>();

function onKeyDown(e: KeyboardEvent) {
  if (!props.visible) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    emit('cancel');
  }
}

watch(
  () => props.visible,
  (isVisible) => {
    if (isVisible) {
      window.addEventListener('keydown', onKeyDown, true);
    } else {
      window.removeEventListener('keydown', onKeyDown, true);
    }
  },
  { immediate: true },
);

onUnmounted(() => {
  window.removeEventListener('keydown', onKeyDown, true);
});
</script>

<template>
  <Teleport to="body">
    <Transition name="vellum-dialog">
      <div
        v-if="visible"
        class="vellum-dialog-scrim"
        data-vellum-chrome="true"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="vellum-unsaved-title"
        aria-describedby="vellum-unsaved-desc"
        @click.self="emit('cancel')"
        @contextmenu.prevent.stop
      >
        <div class="vellum-dialog-card">
          <div class="vellum-dialog-icon-wrap">
            <FileWarning :size="22" :stroke-width="1.75" />
          </div>

          <h3 id="vellum-unsaved-title" class="vellum-dialog-title">
            是否保存对 “{{ fileName }}” 的更改？
          </h3>
          <p id="vellum-unsaved-desc" class="vellum-dialog-desc">
            如果不保存，当前未写入磁盘的编辑内容将会丢失。
          </p>

          <div class="vellum-dialog-actions">
            <button
              type="button"
              class="vellum-dialog-btn is-discard"
              @click="emit('discard')"
            >
              放弃更改
            </button>
            <div class="vellum-dialog-actions-right">
              <button
                type="button"
                class="vellum-dialog-btn is-cancel"
                @click="emit('cancel')"
              >
                取消
              </button>
              <button
                type="button"
                class="vellum-dialog-btn is-save"
                @click="emit('save')"
              >
                保存
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.vellum-dialog-scrim {
  position: fixed;
  inset: 0;
  z-index: 9600;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.36);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
}

.vellum-dialog-card {
  width: 100%;
  max-width: 408px;
  padding: 24px;
  border-radius: 20px;
  background: var(--vellum-surface, #ffffff);
  color: var(--vellum-ink, #1d1d1f);
  border: 1px solid var(--vellum-border, rgba(0, 0, 0, 0.1));
  box-shadow:
    0 24px 60px rgba(0, 0, 0, 0.22),
    0 4px 12px rgba(0, 0, 0, 0.08);
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
}

:global([data-resolved-theme="dark"]) .vellum-dialog-card {
  background: var(--vellum-surface, #1d1d1f);
  color: var(--vellum-ink, #f5f5f7);
  border-color: rgba(255, 255, 255, 0.12);
}

:global([data-resolved-theme="sepia"]) .vellum-dialog-card {
  background: var(--vellum-surface, #f7f2e7);
  color: var(--vellum-ink, #2b2520);
  border-color: rgba(90, 68, 42, 0.16);
}

.vellum-dialog-icon-wrap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin-bottom: 14px;
  border-radius: 12px;
  background: rgba(235, 145, 0, 0.14);
  color: #c27800;
}

:global([data-resolved-theme="dark"]) .vellum-dialog-icon-wrap {
  background: rgba(255, 159, 10, 0.18);
  color: #ff9f0a;
}

.vellum-dialog-title {
  margin: 0 0 8px;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: -0.01em;
}

.vellum-dialog-desc {
  margin: 0 0 22px;
  font-size: 13.5px;
  line-height: 1.5;
  color: var(--vellum-ink-secondary, #6e6e73);
}

.vellum-dialog-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.vellum-dialog-actions-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.vellum-dialog-btn {
  padding: 8px 14px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 120ms ease, transform 90ms ease, filter 120ms ease;
}

.vellum-dialog-btn:active {
  transform: scale(0.97);
}

.vellum-dialog-btn.is-discard {
  border: 1px solid rgba(215, 0, 21, 0.24);
  background: rgba(215, 0, 21, 0.06);
  color: #c80014;
}

:global([data-resolved-theme="dark"]) .vellum-dialog-btn.is-discard {
  border-color: rgba(255, 69, 58, 0.3);
  background: rgba(255, 69, 58, 0.12);
  color: #ff453a;
}

.vellum-dialog-btn.is-discard:hover {
  background: rgba(215, 0, 21, 0.12);
}

.vellum-dialog-btn.is-cancel {
  border: 1px solid var(--vellum-border, rgba(0, 0, 0, 0.12));
  background: transparent;
  color: inherit;
}

.vellum-dialog-btn.is-cancel:hover {
  background: rgba(128, 128, 128, 0.08);
}

.vellum-dialog-btn.is-save {
  border: none;
  background: var(--vellum-accent, #0066cc);
  color: #ffffff;
  min-width: 72px;
}

:global([data-resolved-theme="dark"]) .vellum-dialog-btn.is-save {
  background: var(--vellum-accent, #2997ff);
}

.vellum-dialog-btn.is-save:hover {
  filter: brightness(1.06);
}

.vellum-dialog-enter-active,
.vellum-dialog-leave-active {
  transition: opacity 160ms ease;
}

.vellum-dialog-enter-active .vellum-dialog-card,
.vellum-dialog-leave-active .vellum-dialog-card {
  transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease;
}

.vellum-dialog-enter-from,
.vellum-dialog-leave-to {
  opacity: 0;
}

.vellum-dialog-enter-from .vellum-dialog-card,
.vellum-dialog-leave-to .vellum-dialog-card {
  opacity: 0;
  transform: scale(0.95);
}

@media (prefers-reduced-motion: reduce) {
  .vellum-dialog-enter-from .vellum-dialog-card,
  .vellum-dialog-leave-to .vellum-dialog-card {
    transform: none;
  }
}
</style>
