// Raw-mode bytes → KeyEvent. A small state machine: escape sequences may be split across
// chunks, so an incomplete prefix stays buffered until the next chunk or `flush()`.

export type KeyName =
  | 'text'
  | 'enter'
  | 'backspace'
  | 'delete'
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'home'
  | 'end'
  | 'tab'
  | 'escape'
  | 'ctrl-a'
  | 'ctrl-c'
  | 'ctrl-e'
  | 'ctrl-u'
  | 'eof';

export interface KeyEvent {
  readonly name: KeyName;
  // Present only for `text`: one code point of input (`é`, `日`, `👋`).
  readonly text?: string;
}

const SINGLE: Readonly<Record<string, KeyName>> = Object.freeze({
  '\r': 'enter',
  '\n': 'enter',
  '\x7f': 'backspace',
  '\x08': 'backspace',
  '\t': 'tab',
  '\x01': 'ctrl-a',
  '\x03': 'ctrl-c',
  '\x05': 'ctrl-e',
  '\x15': 'ctrl-u',
});

const CSI_FINAL: Readonly<Record<string, KeyName>> = Object.freeze({
  A: 'up',
  B: 'down',
  C: 'right',
  D: 'left',
  H: 'home',
  F: 'end',
});

// `ESC [ 3 ~`, `ESC [ 1 ~`, `ESC [ 4 ~` — the rxvt/xterm function keys.
function csiTilde(params: string): KeyName | undefined {
  if (params === '3') return 'delete';
  if (params === '1' || params === '7') return 'home';
  if (params === '4' || params === '8') return 'end';
  return undefined;
}

function isCancelKey(name: KeyName): boolean {
  return name === 'ctrl-c' || name === 'escape' || name === 'eof';
}

export { isCancelKey };

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

export class KeypressDecoder {
  private buffer = '';

  // Bytes waiting for the rest of an escape sequence or a surrogate pair.
  get pending(): string {
    return this.buffer;
  }

  push(chunk: string): KeyEvent[] {
    this.buffer += chunk;
    return this.drain(false);
  }

  // Resolves a trailing lone `ESC` as the escape key; call when input pauses or ends.
  flush(): KeyEvent[] {
    return this.drain(true);
  }

  private drain(final: boolean): KeyEvent[] {
    const events: KeyEvent[] = [];

    while (this.buffer !== '') {
      if (this.buffer.startsWith('\x1b')) {
        const consumed = this.escape(events, final);
        if (consumed === 0) break;
        this.buffer = this.buffer.slice(consumed);
        continue;
      }

      const code = this.buffer.codePointAt(0) ?? 0;
      // A lone high surrogate may be the first half of an emoji split across chunks.
      if (isHighSurrogate(code) && this.buffer.length === 1 && !final) break;

      const symbol = String.fromCodePoint(code);
      const named = SINGLE[symbol];
      if (named === undefined) events.push({ name: 'text', text: symbol });
      else events.push({ name: named });
      this.buffer = this.buffer.slice(symbol.length);
    }

    return events;
  }

  // Consumes one escape event; returns 0 when more input is needed.
  private escape(events: KeyEvent[], final: boolean): number {
    const buffer = this.buffer;

    if (buffer.length === 1) {
      if (!final) return 0;
      events.push({ name: 'escape' });
      return 1;
    }

    const introducer = buffer[1];

    if (introducer === '[') {
      const match = /^\x1b\[([0-9;]*)([@-~])/u.exec(buffer);
      if (match === null) {
        if (!final) return 0;
        events.push({ name: 'escape' });
        return 1;
      }
      const params = match[1] ?? '';
      const finalByte = match[2] ?? '';
      const name = finalByte === '~' ? csiTilde(params) : CSI_FINAL[finalByte];
      if (name !== undefined) events.push({ name });
      return match[0].length;
    }

    // SS3: application cursor mode, `ESC O A` … `ESC O D`.
    if (introducer === 'O') {
      if (buffer.length < 3) {
        if (!final) return 0;
        events.push({ name: 'escape' });
        return 1;
      }
      const name = CSI_FINAL[buffer[2] ?? ''];
      if (name !== undefined) events.push({ name });
      return 3;
    }

    // `ESC` followed by a character (Alt+key): the escape stands alone, the rest is text.
    events.push({ name: 'escape' });
    return 1;
  }
}
