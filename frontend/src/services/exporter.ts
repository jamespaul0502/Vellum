import { exportHtmlFile, saveHtmlDialog } from '@/services/tauriApi';

export type ExportTheme = 'light' | 'dark' | 'sepia';

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sanitizeFilename(title: string): string {
  const base = title.replace(/\.(md|markdown|mdown|mkd)$/i, '').trim() || 'document';
  return base.replace(/[<>:"/\\|?*]+/g, '-');
}

function getThemeVariables(theme: ExportTheme): string {
  if (theme === 'dark') {
    return `
      --bg: #141416; --surface: #1d1d1f; --ink: #f5f5f7; --ink-secondary: #a1a1a6;
      --border: rgba(255,255,255,0.1); --accent: #2997ff;
      --code-bg: #1c1c1f; --code-header: #232327; --inline-code-bg: rgba(255,255,255,0.09); --inline-code-ink: #ff7ab2;
      --quote-bg: rgba(255,255,255,0.03); --quote-border: rgba(255,255,255,0.2);
      --hljs-comment: #86868b; --hljs-keyword: #fc5fa3; --hljs-string: #fc6a5d;
      --hljs-number: #d0bf69; --hljs-title: #5dd8ff; --hljs-attr: #a167e6; --hljs-built-in: #67b7a4;
    `;
  }
  if (theme === 'sepia') {
    return `
      --bg: #f7f2e7; --surface: #efe8d8; --ink: #2b2520; --ink-secondary: #685d52;
      --border: rgba(94,72,48,0.14); --accent: #8c5a2b;
      --code-bg: #efe8d8; --code-header: #e6ddc9; --inline-code-bg: rgba(94,72,48,0.09); --inline-code-ink: #8c3d2b;
      --quote-bg: rgba(140,90,43,0.05); --quote-border: #c5b398;
      --hljs-comment: #8a7e71; --hljs-keyword: #8b3a62; --hljs-string: #9b3d26;
      --hljs-number: #5b4b8a; --hljs-title: #2f5d8a; --hljs-attr: #7d4e24; --hljs-built-in: #2f6b5f;
    `;
  }
  return `
    --bg: #ffffff; --surface: #f5f5f7; --ink: #1d1d1f; --ink-secondary: #6e6e73;
    --border: rgba(29,29,31,0.1); --accent: #0066cc;
    --code-bg: #f5f5f7; --code-header: #ececef; --inline-code-bg: rgba(29,29,31,0.06); --inline-code-ink: #b8336a;
    --quote-bg: #f8f8fa; --quote-border: #d2d2d7;
    --hljs-comment: #6e6e73; --hljs-keyword: #9b2393; --hljs-string: #c41a16;
    --hljs-number: #1c00cf; --hljs-title: #0066cc; --hljs-attr: #643820; --hljs-built-in: #326d74;
  `;
}

function collectLoadedKatexCss(): string {
  if (typeof document === 'undefined') return '';
  const chunks: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const rules = Array.from(sheet.cssRules || []);
      const isKatex = rules.some((r) => r.cssText.includes('.katex'));
      if (isKatex) {
        chunks.push(rules.map((r) => r.cssText).join('\n'));
      }
    } catch {
      // Cross-origin stylesheet, skip safely
    }
  }
  return chunks.join('\n');
}

/**
 * Assembles a self-contained HTML5 document with embedded Apple typography,
 * theme variables, highlight.js token styles, callouts, and print rules.
 */
export function buildStandaloneHtml(
  title: string,
  renderedHtml: string,
  theme: ExportTheme = 'light',
): string {
  const safeTitle = escapeHtmlText(title || 'Vellum Document');
  const katexCss = renderedHtml.includes('katex') ? collectLoadedKatexCss() : '';

  return `<!doctype html>
<html lang="zh-CN" data-theme="${theme}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
    :root {
      ${getThemeVariables(theme)}
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Microsoft YaHei UI", system-ui, sans-serif;
      font-size: 16px;
      line-height: 1.7;
      -webkit-font-smoothing: antialiased;
    }
    main {
      max-width: 780px;
      margin: 0 auto;
      padding: 48px 28px 72px;
    }
    h1, h2, h3, h4, h5, h6 {
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", "Microsoft YaHei UI", system-ui, sans-serif;
      font-weight: 600;
      line-height: 1.25;
      color: var(--ink);
    }
    h1 { font-size: 2em; letter-spacing: -0.025em; padding-bottom: 0.35em; border-bottom: 1px solid var(--border); }
    h2 { font-size: 1.5em; letter-spacing: -0.02em; margin-top: 1.8em; padding-bottom: 0.25em; border-bottom: 1px solid var(--border); }
    h3 { font-size: 1.24em; margin-top: 1.5em; }
    p { margin: 0 0 1.05em; }
    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }
    hr { border: 0; height: 1px; background: var(--border); margin: 2em 0; }
    blockquote {
      margin: 1.2em 0;
      padding: 0.75em 1.15em;
      border-left: 3px solid var(--quote-border);
      background: var(--quote-bg);
      border-radius: 0 10px 10px 0;
      color: var(--ink-secondary);
    }
    :not(pre) > code {
      font-family: "SF Mono", "JetBrains Mono", "Cascadia Code", Consolas, monospace;
      font-size: 0.875em;
      padding: 0.15em 0.42em;
      border-radius: 6px;
      background: var(--inline-code-bg);
      color: var(--inline-code-ink);
    }
    .vellum-code-block {
      margin: 1.3em 0;
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid var(--border);
      background: var(--code-bg);
    }
    .vellum-code-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 6px 12px;
      background: var(--code-header);
      border-bottom: 1px solid var(--border);
      font-size: 11px;
      text-transform: uppercase;
      color: var(--ink-secondary);
    }
    .vellum-code-copy-btn { display: none; }
    .vellum-code-body {
      display: flex;
      overflow-x: auto;
      padding: 12px 0;
      font-family: "SF Mono", "JetBrains Mono", "Cascadia Code", Consolas, monospace;
      font-size: 0.875em;
      line-height: 1.62;
    }
    .vellum-code-gutter {
      padding: 0 12px 0 14px;
      text-align: right;
      user-select: none;
      color: var(--ink-secondary);
      opacity: 0.6;
      border-right: 1px solid var(--border);
    }
    .vellum-code-gutter span { display: block; }
    .vellum-code-pre { margin: 0; padding: 0 16px; flex: 1; }
    .vellum-code-pre code { white-space: pre; }
    .hljs-comment, .hljs-quote { color: var(--hljs-comment); font-style: italic; }
    .hljs-keyword, .hljs-selector-tag, .hljs-type { color: var(--hljs-keyword); }
    .hljs-string, .hljs-doctag, .hljs-regexp { color: var(--hljs-string); }
    .hljs-number, .hljs-literal, .hljs-variable { color: var(--hljs-number); }
    .hljs-title, .hljs-section { color: var(--hljs-title); }
    .hljs-attr, .hljs-attribute, .hljs-name, .hljs-tag { color: var(--hljs-attr); }
    .hljs-built_in, .hljs-params { color: var(--hljs-built-in); }
    .vellum-table-wrap { overflow-x: auto; margin: 1.3em 0; border-radius: 12px; border: 1px solid var(--border); }
    table { width: 100%; border-collapse: collapse; font-size: 0.94em; }
    thead { background: var(--surface); }
    th, td { padding: 9px 14px; text-align: left; border-bottom: 1px solid var(--border); }
    tbody tr:last-child td { border-bottom: 0; }
    img { max-width: 100%; height: auto; border-radius: 12px; }
    .vellum-callout {
      margin: 1.3em 0;
      padding: 14px 16px;
      border-radius: 12px;
      border: 1px solid var(--border);
      border-left: 3.5px solid var(--accent);
      background: var(--surface);
    }
    .vellum-callout--tip { border-left-color: #1f883d; }
    .vellum-callout--important { border-left-color: #7c3aed; }
    .vellum-callout--warning { border-left-color: #b45309; }
    .vellum-callout--caution { border-left-color: #d93025; }
    .vellum-callout-title { display: flex; align-items: center; gap: 7px; font-weight: 600; margin-bottom: 6px; }
    .vellum-callout-icon { width: 16px; height: 16px; }
    .vellum-math-block { text-align: center; margin: 1.25em 0; overflow-x: auto; }
    .vellum-mermaid-wrapper { margin: 1.4em 0; padding: 16px; border-radius: 12px; border: 1px solid var(--border); background: var(--surface); text-align: center; }
    .vellum-mermaid-wrapper[data-mermaid-rendered="true"] .vellum-mermaid-source { display: none; }
    .vellum-mermaid-rendered svg { max-width: 100%; height: auto; }
    @media print {
      body { background: #ffffff; color: #1d1d1f; }
      main { max-width: none; padding: 0; }
      .vellum-code-block, .vellum-callout, .vellum-table-wrap, img { break-inside: avoid; }
    }
    ${katexCss}
  </style>
</head>
<body>
  <main class="vellum-prose">${renderedHtml}</main>
</body>
</html>`;
}

/**
 * Exports rendered Markdown as a standalone self-contained HTML file via Tauri Save Dialog.
 */
export async function exportStandaloneHtml(
  title: string,
  renderedHtml: string,
  theme: ExportTheme = 'light',
): Promise<string | null> {
  const defaultFileName = `${sanitizeFilename(title)}.html`;
  const targetPath = await saveHtmlDialog(defaultFileName);
  if (!targetPath) return null;

  const htmlDocument = buildStandaloneHtml(title, renderedHtml, theme);
  await exportHtmlFile(targetPath, htmlDocument);
  return targetPath;
}

/**
 * Triggers native WebView2 print dialog (supports Save as PDF with @media print layout).
 */
export function printDocument(): void {
  if (typeof window !== 'undefined' && typeof window.print === 'function') {
    window.print();
  }
}
