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

export type EditViewMode = 'source' | 'rich';

export interface ReaderSettings {
  theme: ThemeMode;
  fontSize: number;
  lineHeight: number;
  maxWidth: number;
  fontFamily: FontFamilyMode;
  focusMode: boolean;
  defaultEditView: EditViewMode;
  sourceLineNumbers: boolean;
  sourceWordWrap: boolean;
  sourceCentered: boolean;
  sourceMinimap: boolean;
  sourceToolbarOpen: boolean;
}

export interface TocHeading {
  id: string;
  text: string;
  level: number;
  line?: number;
}

export type TabMode = 'read' | EditViewMode;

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
      mode?: TabMode;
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
    }
  | {
      type: 'submenu';
      id: string;
      label: string;
      icon?: string;
      disabled?: boolean;
      children: ContextMenuItem[];
    };

export type EditorFormatCommand =
  | 'heading-1'
  | 'heading-2'
  | 'heading-3'
  | 'bold'
  | 'italic'
  | 'strikethrough'
  | 'inline-code'
  | 'blockquote'
  | 'bullet-list'
  | 'ordered-list'
  | 'task-list'
  | 'link'
  | 'image'
  | 'align-table';

export type MarkdownTemplateId =
  | 'table'
  | 'code-block'
  | 'blockquote'
  | 'task-list'
  | 'hr'
  | 'link'
  | 'image'
  | 'details'
  | 'mermaid'
  | 'math'
  | 'callout-note'
  | 'callout-tip'
  | 'callout-warning'
  | 'frontmatter'
  | 'footnote'
  | 'toc';

export interface InsertTemplateOptions {
  rows?: number;
  cols?: number;
  language?: string;
}

export interface EditorTemplatePayload {
  id: MarkdownTemplateId;
  options?: InsertTemplateOptions;
}

export interface FileChangedEvent {
  path: string;
  mtimeMs?: number;
}

export type OpenPathsEvent = StartupPayload;
