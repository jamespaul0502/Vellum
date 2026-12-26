export interface FrontmatterEntry {
  key: string;
  value: string;
}

export interface FrontmatterSplit {
  rawBlock: string | null;
  entries: FrontmatterEntry[];
  body: string;
}

const FRONTMATTER_REGEX =
  /^(---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?---[ \t]*(?:(?:\r?\n){1,2}|$))/;

function stripWrappingQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function formatInlineList(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) return '';
    return inner
      .split(',')
      .map((item) => stripWrappingQuotes(item))
      .filter(Boolean)
      .join(', ');
  }
  return stripWrappingQuotes(trimmed);
}

/**
 * Extracts the inner YAML lines (excluding the opening and closing `---` lines)
 * from a raw frontmatter block.
 */
export function extractFrontmatterInner(rawBlock: string): string {
  const lines = rawBlock.replace(/(?:\r?\n)+$/, '').split(/\r?\n/);
  if (lines.length < 2) return '';
  return lines.slice(1, -1).join('\n');
}

/**
 * Replaces the inner YAML content of a raw frontmatter block while preserving
 * its original line endings (`\r\n` vs `\n`) and trailing separator newlines.
 */
export function replaceFrontmatterInner(rawBlock: string, innerYaml: string): string {
  const eol = rawBlock.includes('\r\n') ? '\r\n' : '\n';
  const trailingMatch = rawBlock.match(/((?:\r?\n)+)$/);
  const trailing = trailingMatch ? trailingMatch[1] : `${eol}${eol}`;
  const normalizedInner = innerYaml.replace(/\r?\n/g, eol).replace(/(?:\r?\n)+$/, '');

  if (!normalizedInner) {
    return `---${eol}---${trailing}`;
  }
  return `---${eol}${normalizedInner}${eol}---${trailing}`;
}

/**
 * Parses summary key/value pairs from YAML frontmatter inner lines.
 * Preserves simplicity without external YAML dependencies.
 */
export function parseFrontmatterEntries(innerYaml: string): FrontmatterEntry[] {
  if (!innerYaml.trim()) return [];

  const lines = innerYaml.split(/\r?\n/);
  const entries: FrontmatterEntry[] = [];
  let currentKey: string | null = null;
  let collectedValues: string[] = [];

  const flushCurrent = () => {
    if (currentKey !== null) {
      entries.push({
        key: currentKey,
        value: collectedValues.join(', ').trim(),
      });
      currentKey = null;
      collectedValues = [];
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    // Continuation list item or indented block value for the previous key
    if (/^[ \t]+/.test(line) && currentKey !== null) {
      const listMatch = trimmed.match(/^-\s+(.*)$/);
      if (listMatch) {
        collectedValues.push(stripWrappingQuotes(listMatch[1]));
      } else {
        collectedValues.push(stripWrappingQuotes(trimmed));
      }
      continue;
    }

    const kvMatch = line.match(/^([A-Za-z0-9_.-]+)[ \t]*:[ \t]*(.*)$/);
    if (kvMatch) {
      flushCurrent();
      const key = kvMatch[1].trim();
      const rawVal = kvMatch[2].trim();

      if (!rawVal || rawVal === '|' || rawVal === '>' || rawVal === '|-' || rawVal === '>-') {
        currentKey = key;
        collectedValues = [];
      } else {
        entries.push({
          key,
          value: formatInlineList(rawVal),
        });
      }
    }
  }

  flushCurrent();
  return entries;
}

/**
 * Cleanly detects leading YAML frontmatter (`---\r?\n...\r?\n---`),
 * preserves the exact `rawBlock` (including line endings and trailing separator),
 * parses summary key/value entries, and returns the remaining Markdown `body`.
 */
export function splitFrontmatter(markdown: string): FrontmatterSplit {
  if (!markdown || !markdown.startsWith('---')) {
    return {
      rawBlock: null,
      entries: [],
      body: markdown,
    };
  }

  const match = markdown.match(FRONTMATTER_REGEX);
  if (!match) {
    return {
      rawBlock: null,
      entries: [],
      body: markdown,
    };
  }

  const rawBlock = match[1];
  const body = markdown.slice(rawBlock.length);
  const innerYaml = extractFrontmatterInner(rawBlock);
  const entries = parseFrontmatterEntries(innerYaml);

  return {
    rawBlock,
    entries,
    body,
  };
}

/**
 * Losslessly re-attaches `rawBlock` + `body` when saving so YAML metadata
 * is never corrupted by WYSIWYG serialization.
 */
export function joinFrontmatter(rawBlock: string | null, body: string): string {
  if (!rawBlock) {
    return body;
  }

  if (!body) {
    return rawBlock;
  }

  if (/\r?\n$/.test(rawBlock)) {
    return `${rawBlock}${body}`;
  }

  const eol = rawBlock.includes('\r\n') ? '\r\n' : '\n';
  if (/^\r?\n/.test(body)) {
    return `${rawBlock}${eol}${body}`;
  }

  return `${rawBlock}${eol}${eol}${body}`;
}
