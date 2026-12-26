<script setup lang="ts">
import { AlertCircle, RefreshCw } from 'lucide-vue-next';

defineProps<{
  visible: boolean;
  fileName: string;
}>();

const emit = defineEmits<{
  (e: 'reload'): void;
  (e: 'keep'): void;
}>();
</script>

<template>
  <Transition name="vellum-banner">
    <div
      v-if="visible"
      role="status"
      aria-live="polite"
      data-vellum-chrome="true"
      class="vellum-ext-banner"
    >
      <div class="vellum-ext-banner-left">
        <AlertCircle :size="16" :stroke-width="1.85" class="vellum-ext-icon" />
        <span class="vellum-ext-text">
          <strong>{{ fileName }}</strong> 已在外部被修改，当前存在未保存的编辑内容。
        </span>
      </div>
      <div class="vellum-ext-actions">
        <button
          type="button"
          class="vellum-ext-btn is-reload"
          @click="emit('reload')"
        >
          <RefreshCw :size="13" :stroke-width="1.85" />
          <span>重新加载</span>
        </button>
        <button
          type="button"
          class="vellum-ext-btn is-keep"
          @click="emit('keep')"
        >
          保留当前编辑
        </button>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.vellum-ext-banner {
  position: sticky;
  top: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 10px 18px;
  background: rgba(255, 248, 232, 0.84);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  border-bottom: 1px solid rgba(212, 138, 0, 0.24);
  color: #4d3300;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
  font-size: 13px;
}

:global([data-resolved-theme="dark"]) .vellum-ext-banner {
  background: rgba(56, 42, 18, 0.82);
  border-bottom-color: rgba(255, 159, 10, 0.28);
  color: #ffd699;
}

:global([data-resolved-theme="sepia"]) .vellum-ext-banner {
  background: rgba(245, 233, 206, 0.9);
  border-bottom-color: rgba(164, 108, 32, 0.26);
  color: #4a3110;
}

.vellum-ext-banner-left {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.vellum-ext-icon {
  flex-shrink: 0;
  color: #d48800;
}

:global([data-resolved-theme="dark"]) .vellum-ext-icon {
  color: #ff9f0a;
}

.vellum-ext-text {
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
}

.vellum-ext-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.vellum-ext-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 11px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 120ms ease, transform 90ms ease;
}

.vellum-ext-btn:active {
  transform: scale(0.97);
}

.vellum-ext-btn.is-reload {
  border: none;
  background: #d48800;
  color: #ffffff;
}

.vellum-ext-btn.is-reload:hover {
  background: #bd7900;
}

.vellum-ext-btn.is-keep {
  border: 1px solid currentColor;
  border-color: rgba(128, 92, 24, 0.3);
  background: transparent;
  color: inherit;
}

.vellum-ext-btn.is-keep:hover {
  background: rgba(128, 92, 24, 0.1);
}

.vellum-banner-enter-active,
.vellum-banner-leave-active {
  transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.vellum-banner-enter-from,
.vellum-banner-leave-to {
  opacity: 0;
  transform: translateY(-100%);
}

@media (prefers-reduced-motion: reduce) {
  .vellum-banner-enter-from,
  .vellum-banner-leave-to {
    transform: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .vellum-ext-banner {
    background: #fff6e0;
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }

  :global([data-resolved-theme="dark"]) .vellum-ext-banner {
    background: #362912;
  }
}

@media print {
  .vellum-ext-banner {
    display: none !important;
  }
}
</style>
