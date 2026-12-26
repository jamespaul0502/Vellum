import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open, save } from '@tauri-apps/plugin-dialog';
import { openUrl } from '@tauri-apps/plugin-opener';
import type {
  ContextMenuStatus,
  DirEntryNode,
  FileChangedEvent,
  FileDocument,
  OpenPathsEvent,
  StartupPayload,
} from '@/types/vellum';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function noopUnlisten(): void {
  // No-op in non-Tauri browser/test runtimes
}

function resolveRelativePathFallback(baseFile: string, href: string): string {
  const normalizedBase = baseFile.replace(/\\/g, '/');
  const lastSlash = normalizedBase.lastIndexOf('/');
  const baseDir = lastSlash >= 0 ? normalizedBase.slice(0, lastSlash) : '';
  const combined = baseDir ? `${baseDir}/${href.replace(/\\/g, '/')}` : href.replace(/\\/g, '/');
  const parts = combined.split('/');
  const stack: string[] = [];

  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (stack.length > 0 && stack[stack.length - 1] !== '..') {
        stack.pop();
      }
    } else {
      stack.push(part);
    }
  }

  const prefix = normalizedBase.startsWith('/') ? '/' : '';
  return `${prefix}${stack.join('/')}`;
}

export async function getStartupArgs(): Promise<StartupPayload> {
  if (!isTauriRuntime()) {
    return { files: [], directories: [] };
  }
  return invoke<StartupPayload>('get_startup_args');
}

export async function readMarkdownFile(path: string): Promise<FileDocument> {
  if (!isTauriRuntime()) {
    throw new Error(`Tauri runtime is not available to read file: ${path}`);
  }
  return invoke<FileDocument>('read_markdown_file', { path });
}

export async function saveMarkdownFile(path: string, content: string): Promise<FileDocument> {
  if (!isTauriRuntime()) {
    throw new Error(`Tauri runtime is not available to save file: ${path}`);
  }
  return invoke<FileDocument>('save_markdown_file', { path, content });
}

export async function listMarkdownDirectory(dirPath: string): Promise<DirEntryNode[]> {
  if (!isTauriRuntime()) {
    return [];
  }
  return invoke<DirEntryNode[]>('list_markdown_directory', { dirPath });
}

export async function resolveRelativePath(baseFile: string, href: string): Promise<string> {
  if (!isTauriRuntime()) {
    return resolveRelativePathFallback(baseFile, href);
  }
  return invoke<string>('resolve_relative_path', { baseFile, href });
}

export async function revealInExplorer(path: string): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  await invoke<void>('reveal_in_explorer', { path });
}

export async function exportHtmlFile(targetPath: string, htmlContent: string): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  await invoke<void>('export_html_file', { targetPath, htmlContent });
}

export async function watchFile(path: string): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  await invoke<void>('watch_file', { path });
}

export async function unwatchFile(path: string): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  await invoke<void>('unwatch_file', { path });
}

export async function getWindowsIntegrationStatus(): Promise<ContextMenuStatus> {
  if (!isTauriRuntime()) {
    return {
      fileMenuRegistered: false,
      dirMenuRegistered: false,
      progIdRegistered: false,
      registeredExePath: null,
      currentExePath: '',
    };
  }
  return invoke<ContextMenuStatus>('get_windows_integration_status');
}

export async function registerWindowsContextMenu(): Promise<ContextMenuStatus> {
  if (!isTauriRuntime()) {
    return getWindowsIntegrationStatus();
  }
  return invoke<ContextMenuStatus>('register_windows_context_menu');
}

export async function unregisterWindowsContextMenu(): Promise<ContextMenuStatus> {
  if (!isTauriRuntime()) {
    return getWindowsIntegrationStatus();
  }
  return invoke<ContextMenuStatus>('unregister_windows_context_menu');
}

export async function openDefaultAppsSettings(): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  await invoke<void>('open_default_apps_settings');
}

export async function openFileDialog(): Promise<string[]> {
  if (!isTauriRuntime()) {
    return [];
  }
  const selected = await open({
    multiple: true,
    directory: false,
    filters: [
      {
        name: 'Markdown',
        extensions: ['md', 'markdown', 'mdown', 'mkd'],
      },
    ],
  });
  if (!selected) return [];
  return Array.isArray(selected) ? selected : [selected];
}

export async function openFolderDialog(): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  const selected = await open({
    multiple: false,
    directory: true,
  });
  if (!selected || Array.isArray(selected)) {
    return null;
  }
  return selected;
}

export async function saveHtmlDialog(defaultName = 'document.html'): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  const target = await save({
    defaultPath: defaultName,
    filters: [
      {
        name: 'HTML Document',
        extensions: ['html', 'htm'],
      },
    ],
  });
  return target ?? null;
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!isTauriRuntime()) {
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    return;
  }
  await openUrl(url);
}

export function toAssetUrl(filePath: string): string {
  if (!filePath) return '';
  if (!isTauriRuntime()) {
    return filePath;
  }
  return convertFileSrc(filePath);
}

export async function minimizeWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().minimize();
}

export async function toggleMaximizeWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().toggleMaximize();
}

export async function closeWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  await getCurrentWindow().close();
}

export async function isWindowMaximized(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return getCurrentWindow().isMaximized();
}

export async function onOpenPaths(handler: (payload: OpenPathsEvent) => void): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return noopUnlisten;
  return listen<OpenPathsEvent>('vellum://open-paths', (event) => {
    handler(event.payload);
  });
}

export async function onFileChanged(
  handler: (payload: FileChangedEvent) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return noopUnlisten;
  return listen<FileChangedEvent>('vellum://file-changed', (event) => {
    handler(event.payload);
  });
}

export async function onDragDropFiles(handler: (paths: string[]) => void): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return noopUnlisten;
  return getCurrentWindow().onDragDropEvent((event) => {
    if (event.payload.type === 'drop' && event.payload.paths.length > 0) {
      handler(event.payload.paths);
    }
  });
}

export async function onWindowResized(handler: () => void): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return noopUnlisten;
  return getCurrentWindow().onResized(() => {
    handler();
  });
}
