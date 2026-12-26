declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>;
  export default component;
}

declare module 'markdown-it-footnote' {
  import type MarkdownIt from 'markdown-it';
  const markdownItFootnote: MarkdownIt.PluginSimple;
  export default markdownItFootnote;
}

declare module 'markdown-it-task-lists' {
  import type MarkdownIt from 'markdown-it';
  interface TaskListOptions {
    enabled?: boolean;
    label?: boolean;
    labelAfter?: boolean;
  }
  const markdownItTaskLists: MarkdownIt.PluginWithOptions<TaskListOptions>;
  export default markdownItTaskLists;
}

declare module 'tiptap-markdown' {
  import type { Extension } from '@tiptap/core';
  export interface MarkdownOptions {
    html?: boolean;
    tightLists?: boolean;
    tightListClass?: string;
    bulletListMarker?: string;
    linkify?: boolean;
    breaks?: boolean;
    transformPastedText?: boolean;
    transformCopiedText?: boolean;
  }
  export const Markdown: Extension<MarkdownOptions>;
}
