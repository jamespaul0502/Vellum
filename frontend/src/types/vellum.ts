export interface FileDocument {
  path: string;
  name: string;
  content: string;
  mtimeMs: number;
  sizeBytes: number;
  encoding: string;
}

export interface DirEntryNode {
  name: string;
  path: string;
  isDir: boolean;
  children?: DirEntryNode[];
}

export interface StartupPayload {
  files: string[];
  directories: string[];
}

export interface ContextMenuStatus {
  fileMenuRegistered: boolean;
  dirMenuRegistered: boolean;
  progIdRegistered: boolean;
  registeredExePath: string | null;
  currentExePath: string;
}

export type ThemeMode = 'system' | 'light' | 'dark' | 'sepia';

export type FontFamilyMode = 'sans' | 'serif' | 'mono';

export interface ReaderSettings {
  theme: ThemeMode;
  fontSize: number;
  lineHeight: number;
  maxWidth: number;
  fontFamily: FontFamilyMode;
  focusMode: boolean;
}

export interface TocHeading {
  id: string;
  text: string;
  level: number;
}

export type TabMode = 'read' | 'edit';

export interface TabState {
  id: string;
  path: string;
  title: string;
  content: string;
  savedContent: string;
  mode: TabMode;
  isDirty: boolean;
  externalChanged: boolean;
  scrollTop: number;
  toc: TocHeading[];
  baseDir: string;
  mtimeMs?: number;
}

export type ContextMenuTarget =
  | {
      kind: 'selection';
      selectedText: string;
      markdownText?: string;
    }
  | {
      kind: 'code';
      code: string;
      language?: string;
    }
  | {
      kind: 'image';
      src: string;
      rawSrc?: string;
      absPath?: string;
      alt?: string;
    }
  | {
      kind: 'document';
      tabId?: string;
      filePath?: string;
      mode?: TabMode;
    }
  | {
      kind: 'tab';
      tabId: string;
      filePath: string;
      title: string;
      index: number;
    }
  | {
      kind: 'fileTree';
      node: DirEntryNode;
    };

export type ContextMenuItem =
  | {
      type: 'separator';
      id: string;
    }
  | {
      type?: 'action';
      id: string;
      label: string;
      shortcut?: string;
      icon?: string;
      disabled?: boolean;
      danger?: boolean;
      action: () => void | Promise<void>;
    };

export interface FileChangedEvent {
  path: string;
  mtimeMs?: number;
}

export type OpenPathsEvent = StartupPayload;
