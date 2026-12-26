import { computed, onScopeDispose, reactive, ref, watch } from 'vue';
import type { EditViewMode, FontFamilyMode, ReaderSettings, ThemeMode } from '@/types/vellum';

const STORAGE_KEY = 'vellum:reader-settings:v1';

export const DEFAULT_READER_SETTINGS: Readonly<ReaderSettings> = {
  theme: 'system',
  fontSize: 16,
  lineHeight: 1.7,
  maxWidth: 780,
  fontFamily: 'sans',
  focusMode: false,
  defaultEditView: 'source',
  sourceLineNumbers: false,
  sourceWordWrap: true,
  sourceCentered: false,
  sourceMinimap: true,
  sourceToolbarOpen: true,
};

const FONT_STACK_MAP: Record<FontFamilyMode, string> = {
  sans: 'var(--font-text)',
  serif: 'var(--font-serif-reader)',
  mono: 'var(--font-mono-reader)',
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isValidTheme(val: unknown): val is ThemeMode {
  return val === 'system' || val === 'light' || val === 'dark' || val === 'sepia';
}

function isValidFontFamily(val: unknown): val is FontFamilyMode {
  return val === 'sans' || val === 'serif' || val === 'mono';
}

function isValidEditViewMode(val: unknown): val is EditViewMode {
  return val === 'source' || val === 'rich';
}

function loadPersistedSettings(): ReaderSettings {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_READER_SETTINGS };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_READER_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<ReaderSettings>;
    return {
      theme: isValidTheme(parsed.theme) ? parsed.theme : DEFAULT_READER_SETTINGS.theme,
      fontSize:
        typeof parsed.fontSize === 'number'
          ? clamp(parsed.fontSize, 13, 26)
          : DEFAULT_READER_SETTINGS.fontSize,
      lineHeight:
        typeof parsed.lineHeight === 'number'
          ? clamp(Math.round(parsed.lineHeight * 100) / 100, 1.3, 2.2)
          : DEFAULT_READER_SETTINGS.lineHeight,
      maxWidth:
        typeof parsed.maxWidth === 'number'
          ? clamp(parsed.maxWidth, 560, 1200)
          : DEFAULT_READER_SETTINGS.maxWidth,
      fontFamily: isValidFontFamily(parsed.fontFamily)
        ? parsed.fontFamily
        : DEFAULT_READER_SETTINGS.fontFamily,
      focusMode:
        typeof parsed.focusMode === 'boolean'
          ? parsed.focusMode
          : DEFAULT_READER_SETTINGS.focusMode,
      defaultEditView: isValidEditViewMode(parsed.defaultEditView)
        ? parsed.defaultEditView
        : DEFAULT_READER_SETTINGS.defaultEditView,
      sourceLineNumbers:
        typeof parsed.sourceLineNumbers === 'boolean'
          ? parsed.sourceLineNumbers
          : DEFAULT_READER_SETTINGS.sourceLineNumbers,
      sourceWordWrap:
        typeof parsed.sourceWordWrap === 'boolean'
          ? parsed.sourceWordWrap
          : DEFAULT_READER_SETTINGS.sourceWordWrap,
      sourceCentered:
        typeof parsed.sourceCentered === 'boolean'
          ? parsed.sourceCentered
          : DEFAULT_READER_SETTINGS.sourceCentered,
      sourceMinimap:
        typeof parsed.sourceMinimap === 'boolean'
          ? parsed.sourceMinimap
          : DEFAULT_READER_SETTINGS.sourceMinimap,
      sourceToolbarOpen:
        typeof parsed.sourceToolbarOpen === 'boolean'
          ? parsed.sourceToolbarOpen
          : DEFAULT_READER_SETTINGS.sourceToolbarOpen,
    };
  } catch {
    return { ...DEFAULT_READER_SETTINGS };
  }
}

export function useSettings() {
  const settings = reactive<ReaderSettings>(loadPersistedSettings());

  const mediaQuery =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

  const systemPrefersDark = ref<boolean>(mediaQuery ? mediaQuery.matches : false);

  const handleMediaChange = (event: MediaQueryListEvent) => {
    systemPrefersDark.value = event.matches;
  };

  if (mediaQuery) {
    mediaQuery.addEventListener('change', handleMediaChange);
    onScopeDispose(() => {
      mediaQuery.removeEventListener('change', handleMediaChange);
    });
  }

  const resolvedTheme = computed<'light' | 'dark' | 'sepia'>(() => {
    if (settings.theme === 'system') {
      return systemPrefersDark.value ? 'dark' : 'light';
    }
    return settings.theme;
  });

  const isDark = computed<boolean>(() => resolvedTheme.value === 'dark');

  function applyDomTokens(): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.setAttribute('data-theme', settings.theme);
    root.setAttribute('data-resolved-theme', resolvedTheme.value);
    root.classList.toggle('dark', resolvedTheme.value === 'dark');

    root.style.setProperty('--vellum-font-size', `${settings.fontSize}px`);
    root.style.setProperty('--vellum-line-height', String(settings.lineHeight));
    root.style.setProperty('--vellum-max-width', `${settings.maxWidth}px`);
    root.style.setProperty('--vellum-font-family', FONT_STACK_MAP[settings.fontFamily]);
  }

  function persist(): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...settings }));
    } catch {
      // Ignore storage quota errors
    }
  }

  watch(
    () => [
      settings.theme,
      settings.fontSize,
      settings.lineHeight,
      settings.maxWidth,
      settings.fontFamily,
      settings.focusMode,
      settings.defaultEditView,
      settings.sourceLineNumbers,
      settings.sourceWordWrap,
      settings.sourceCentered,
      settings.sourceMinimap,
      settings.sourceToolbarOpen,
      resolvedTheme.value,
    ],
    () => {
      applyDomTokens();
      persist();
    },
    { immediate: true },
  );

  function updateSettings(patch: Partial<ReaderSettings>): void {
    if (patch.theme !== undefined && isValidTheme(patch.theme)) {
      settings.theme = patch.theme;
    }
    if (typeof patch.fontSize === 'number') {
      settings.fontSize = clamp(patch.fontSize, 13, 26);
    }
    if (typeof patch.lineHeight === 'number') {
      settings.lineHeight = clamp(Math.round(patch.lineHeight * 100) / 100, 1.3, 2.2);
    }
    if (typeof patch.maxWidth === 'number') {
      settings.maxWidth = clamp(patch.maxWidth, 560, 1200);
    }
    if (patch.fontFamily !== undefined && isValidFontFamily(patch.fontFamily)) {
      settings.fontFamily = patch.fontFamily;
    }
    if (typeof patch.focusMode === 'boolean') {
      settings.focusMode = patch.focusMode;
    }
    if (patch.defaultEditView !== undefined && isValidEditViewMode(patch.defaultEditView)) {
      settings.defaultEditView = patch.defaultEditView;
    }
    if (typeof patch.sourceLineNumbers === 'boolean') {
      settings.sourceLineNumbers = patch.sourceLineNumbers;
    }
    if (typeof patch.sourceWordWrap === 'boolean') {
      settings.sourceWordWrap = patch.sourceWordWrap;
    }
    if (typeof patch.sourceCentered === 'boolean') {
      settings.sourceCentered = patch.sourceCentered;
    }
    if (typeof patch.sourceMinimap === 'boolean') {
      settings.sourceMinimap = patch.sourceMinimap;
    }
    if (typeof patch.sourceToolbarOpen === 'boolean') {
      settings.sourceToolbarOpen = patch.sourceToolbarOpen;
    }
  }

  function resetSettings(): void {
    Object.assign(settings, DEFAULT_READER_SETTINGS);
  }

  function toggleFocusMode(): void {
    settings.focusMode = !settings.focusMode;
  }

  return {
    settings,
    resolvedTheme,
    isDark,
    updateSettings,
    resetSettings,
    toggleFocusMode,
  };
}
