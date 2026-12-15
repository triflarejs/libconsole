// Escape sequence constants and scanning. No SGR is ever built outside `theme/style`.

export const ESC = '\x1b';
export const CSI = '\x1b[';
export const CR = '\r';
export const SGR_RESET = '\x1b[0m';
export const HIDE_CURSOR = '\x1b[?25l';
export const SHOW_CURSOR = '\x1b[?25h';
export const ERASE_DOWN = '\x1b[0J';
export const ERASE_LINE = '\x1b[2K';

const ESC_CODE = 0x1b;

// `ESC [ n A` — moves the cursor up `rows` (minimum 1, which is what terminals accept).
export function cursorUp(rows: number): string {
  return `${CSI}${Math.max(1, Math.trunc(rows))}A`;
}

export function cursorDown(rows: number): string {
  return `${CSI}${Math.max(1, Math.trunc(rows))}B`;
}

export function cursorForward(columns: number): string {
  return `${CSI}${Math.max(1, Math.trunc(columns))}C`;
}

// Low-level escape hatch for the theme layer: `sgr(1, 38, 5, 203)` → `ESC[1;38;5;203m`.
// Array form is accepted too, so both the internal composer and direct callers work.
export function sgr(...codes: readonly (number | readonly number[])[]): string {
  const flat: number[] = [];
  for (const code of codes) {
    if (typeof code === 'number') flat.push(code);
    else flat.push(...code);
  }
  for (const code of flat) {
    if (!Number.isInteger(code) || code < 0) {
      throw new RangeError(`sgr codes must be non-negative integers: ${String(code)}`);
    }
  }
  return flat.length === 0 ? '' : `${CSI}${flat.join(';')}m`;
}

/**
 * Length in code units of the escape sequence starting at `index`, or `0` if there is none.
 *
 * Handles CSI (`ESC [ … final`), OSC (`ESC ] … BEL | ST`) and two-byte escapes (`ESC 7`).
 * Never returns a partial length: a malformed sequence is treated as plain text.
 */
export function escapeLengthAt(text: string, index: number): number {
  if (text.charCodeAt(index) !== ESC_CODE) return 0;
  const introducer = text[index + 1];
  if (introducer === '[') {
    let i = index + 2;
    while (i < text.length) {
      const code = text.charCodeAt(i);
      if (code >= 0x30 && code <= 0x3f) {
        i += 1;
        continue;
      }
      if (code >= 0x20 && code <= 0x2f) {
        i += 1;
        continue;
      }
      if (code >= 0x40 && code <= 0x7e) return i - index + 1;
      return 0;
    }
    return 0;
  }
  if (introducer === ']') {
    let i = index + 2;
    while (i < text.length) {
      if (text.charCodeAt(i) === 0x07) return i - index + 1;
      if (text.charCodeAt(i) === ESC_CODE && text[i + 1] === '\\') return i - index + 2;
      i += 1;
    }
    return 0;
  }
  if (introducer === undefined) return 0;
  return 2;
}

// Removes every escape sequence, leaving only visible text.
export function stripAnsi(text: string): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const length = escapeLengthAt(text, i);
    if (length > 0) {
      i += length;
      continue;
    }
    out += text[i];
    i += 1;
  }
  return out;
}

// True for `ESC [ … m`.
export function isSgrSequence(sequence: string): boolean {
  return /^\x1b\[[0-9;]*m$/.test(sequence);
}

// True for any SGR that clears all attributes: `ESC[0m`, `ESC[m`, `ESC[0;0m`.
export function isSgrReset(sequence: string): boolean {
  if (!isSgrSequence(sequence)) return false;
  const params = sequence.slice(2, -1);
  if (params === '') return true;
  return params.split(';').every((param) => param === '' || param === '0');
}

/**
 * Net number of unclosed SGR sequences in `text`.
 *
 * Approximate by design: any non-reset SGR counts as one open attribute group, which is
 * enough to decide whether a truncated or wrapped line needs a closing `ESC[0m`.
 */
export function sgrBalance(text: string): number {
  let balance = 0;
  let i = 0;
  while (i < text.length) {
    const length = escapeLengthAt(text, i);
    if (length === 0) {
      i += 1;
      continue;
    }
    const sequence = text.slice(i, i + length);
    if (isSgrReset(sequence)) balance = 0;
    else if (isSgrSequence(sequence)) balance += 1;
    i += length;
  }
  return balance;
}

// Appends a reset only when the line would otherwise leak attributes into the next one.
export function closeSgr(text: string): string {
  return sgrBalance(text) > 0 ? `${text}${SGR_RESET}` : text;
}
