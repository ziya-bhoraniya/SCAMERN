/**
 * Pure TypeScript RTF-to-plain-text extractor usable in both browser and Node.
 * Skips binary/metadata destination groups (fonttbl, colortbl, stylesheet, pict, etc.)
 * and decodes hex escapes (\'hh), unicode escapes (\uN?), and common line/tab tokens.
 */
const SKIP_GROUPS = new Set([
  'fonttbl',
  'colortbl',
  'stylesheet',
  'info',
  'pict',
  'object',
  'datastore',
  'themedata',
  'colorschememapping',
  'latentstyles',
  'listtable',
  'listoverridetable',
  'revtbl',
  'rsidtbl',
  'xmlnstbl',
  'generator',
  'header',
  'footer',
  'fldinst',
]);

export function extractTextFromRtf(rtf: string): string {
  const out: string[] = [];
  const skipStack: boolean[] = [];
  let skipDepth = 0;
  let i = 0;
  const len = rtf.length;

  while (i < len) {
    const ch = rtf[i];

    if (ch === '{') {
      const lookahead = rtf.slice(i + 1, i + 28);
      const starSkip = lookahead.startsWith('\\*\\');
      const groupMatch = lookahead.match(/^\\\*?\\?([a-zA-Z]+)/);
      const groupName = groupMatch ? groupMatch[1].toLowerCase() : '';
      const shouldSkip =
        skipDepth > 0 || starSkip || SKIP_GROUPS.has(groupName);
      skipStack.push(shouldSkip);
      if (shouldSkip) skipDepth++;
      i++;
      continue;
    }

    if (ch === '}') {
      const wasSkipping = skipStack.pop();
      if (wasSkipping && skipDepth > 0) skipDepth--;
      i++;
      continue;
    }

    if (skipDepth > 0) {
      i++;
      continue;
    }

    if (ch === '\\') {
      i++;
      if (i >= len) break;
      const next = rtf[i];

      if (next === '\\' || next === '{' || next === '}') {
        out.push(next);
        i++;
        continue;
      }

      if (next === "'") {
        const hex = rtf.slice(i + 1, i + 3);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          const code = parseInt(hex, 16);
          if (code === 0x91 || code === 0x92) out.push("'");
          else if (code === 0x93 || code === 0x94) out.push('"');
          else if (code === 0x96 || code === 0x97) out.push('-');
          else if (code === 0xa0) out.push(' ');
          else if (code >= 0x20 && code <= 0x7e) out.push(String.fromCharCode(code));
          else if (code >= 0xc0) out.push(String.fromCharCode(code));
        }
        i += 3;
        continue;
      }

      if (next === '\n' || next === '\r') {
        out.push('\n');
        i++;
        continue;
      }

      if (next === '~') {
        out.push(' ');
        i++;
        continue;
      }

      if (next === '-' || next === '_') {
        out.push('-');
        i++;
        continue;
      }

      let word = '';
      while (i < len && /[a-zA-Z]/.test(rtf[i])) {
        word += rtf[i];
        i++;
      }

      let param = '';
      if (i < len && (rtf[i] === '-' || /\d/.test(rtf[i]))) {
        param += rtf[i];
        i++;
        while (i < len && /\d/.test(rtf[i])) {
          param += rtf[i];
          i++;
        }
      }

      if (i < len && rtf[i] === ' ') {
        i++;
      }

      const lowerWord = word.toLowerCase();
      if (lowerWord === 'par' || lowerWord === 'line' || lowerWord === 'row') {
        out.push('\n');
      } else if (lowerWord === 'tab' || lowerWord === 'cell') {
        out.push(' ');
      } else if (lowerWord === 'emdash' || lowerWord === 'endash') {
        out.push('-');
      } else if (lowerWord === 'lquote' || lowerWord === 'rquote') {
        out.push("'");
      } else if (lowerWord === 'ldblquote' || lowerWord === 'rdblquote') {
        out.push('"');
      } else if (lowerWord === 'u' && param) {
        const num = parseInt(param, 10);
        if (!Number.isNaN(num)) {
          const cp = num < 0 ? 65536 + num : num;
          if (cp >= 32 && cp <= 0x10ffff) {
            out.push(String.fromCodePoint(cp));
          }
        }
        // Skip the standard RTF fallback character right after \uN
        if (i < len && rtf[i] === '?') i++;
      }
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      i++;
      continue;
    }

    out.push(ch);
    i++;
  }

  return out
    .join('')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
