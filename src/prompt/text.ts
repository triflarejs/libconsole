import { visibleWidth } from '../render/width.ts';

import { CANCEL, isCancel } from './cancel.ts';
import type { Cancel } from './cancel.ts';
import type { KeyEvent } from './keys.ts';
import { runValidation, startTick } from './session.ts';
import type { CursorPosition, PromptStream, SpinnerTick } from './session.ts';
import type { PromptRun, Validate } from './types.ts';
import { answerRow, displayValueAt, errorRows, hintRow, indentOf, questionRow } from './ui.ts';

export interface TextPromptOptions {
  readonly message: string;
  readonly hint?: string;
  readonly validate?: Validate<string>;
  readonly stream?: PromptStream;
  readonly placeholder?: string;
  readonly initial?: string;
  readonly default?: string;
  // `true` → the default message; a string → the custom one.
  readonly required?: boolean | string;
  // Echoed once per code point. Password prompts default to `•`.
  readonly mask?: string;
}

function requiredMessage(required: boolean | string): string {
  return typeof required === 'string' ? required : 'a value is required';
}

/**
 * A single-line editor (spec §3.6).
 *
 * `chars` is a code-point array, so Backspace never splits `👋`. The caret is an index
 * into it; the first character is inserted where the caret is, not appended.
 *
 * Rules: Enter submits, Backspace/Delete edit, arrows/Home/End/Ctrl+A/E move,
 * Ctrl+U clears, Tab is ignored, Ctrl+C/Esc cancel.
 */
export async function promptText(run: PromptRun, options: TextPromptOptions, masked = false): Promise<string | Cancel> {
  const { session, timers, interval } = run;
  const { ui } = session;
  const chars = [...(options.initial ?? '')];
  let caret = chars.length;
  let error: string | undefined;
  let busy = false;
  const tick: { current: SpinnerTick | null } = { current: null };

  const value = (): string => chars.join('');
  const mask = options.mask ?? '•';
  const shown = (text: string): string => (masked ? mask.repeat([...text].length) : text);

  const marker = (): string => {
    if (!busy) return ui.glyphs.glyphs.pointer;
    const frame = tick.current?.frame() ?? 0;
    return ui.glyphs.spinner[frame % ui.glyphs.spinner.length] ?? ui.glyphs.glyphs.pointer;
  };

  const frame = (): { rows: string[]; cursor: CursorPosition } => {
    const empty = chars.length === 0;
    const placeholder = options.placeholder !== undefined && empty;
    const body = placeholder ? (options.placeholder ?? '') : shown(value());
    const glyph = marker();
    const view = displayValueAt(ui, body, caret);
    const list = [questionRow(ui, options.message), answerRow(ui, glyph, view.text, placeholder ? 'muted' : 'text')];
    if (error !== undefined) list.push(...errorRows(ui, error));
    else if (options.hint !== undefined) list.push(hintRow(ui, options.hint));

    // The cursor column is absolute: rail prefix, indent, marker, the gap and the value prefix.
    const railPrefix = ui.rail ? visibleWidth(ui.glyphs.glyphs.rail) + 1 : 0;
    const column = railPrefix + visibleWidth(indentOf(ui)) + visibleWidth(glyph) + 1 + view.column;
    return { rows: list, cursor: { row: 1, column } };
  };

  const paint = (): void => {
    const rendered = frame();
    session.paint(rendered.rows, rendered.cursor);
  };

  function edit(key: KeyEvent): void {
    if (key.name === 'text') {
      if (key.text !== undefined) {
        chars.splice(caret, 0, key.text);
        caret += 1;
      }
      return;
    }
    switch (key.name) {
      case 'backspace':
        if (caret > 0) {
          chars.splice(caret - 1, 1);
          caret -= 1;
        }
        break;
      case 'delete':
        if (caret < chars.length) chars.splice(caret, 1);
        break;
      case 'left':
        caret = Math.max(0, caret - 1);
        break;
      case 'right':
        caret = Math.min(chars.length, caret + 1);
        break;
      case 'home':
      case 'ctrl-a':
        caret = 0;
        break;
      case 'end':
      case 'ctrl-e':
        caret = chars.length;
        break;
      case 'ctrl-u':
        chars.length = 0;
        caret = 0;
        break;
      default:
        // Tab and unknown keys are ignored.
        break;
    }
  }

  try {
    paint();
    for (;;) {
      const key = await Promise.race([session.keys.next(), session.cancelSignal]);
      if (isCancel(key)) {
        session.cancel();
        return CANCEL;
      }
      if (busy) continue;

      if (key.name === 'enter') {
        let candidate = value();
        if (candidate === '') {
          if (options.default !== undefined) candidate = options.default;
          else if (options.required !== undefined && options.required !== false) {
            error = requiredMessage(options.required);
            paint();
            continue;
          }
        }

        if (options.validate !== undefined) {
          const outcome = await runValidation(session, options.validate, candidate, {
            start: () => {
              busy = true;
              error = undefined;
              tick.current = startTick(timers, interval, paint);
              paint();
            },
            stop: () => {
              busy = false;
              tick.current?.stop();
              tick.current = null;
            },
          });
          if (isCancel(outcome)) {
            session.cancel();
            return CANCEL;
          }
          if (outcome !== true) {
            error = outcome;
            paint();
            continue;
          }
        }

        const shownCandidate = shown(candidate);
        const finalView = displayValueAt(ui, shownCandidate, [...shownCandidate].length);
        session.finish([questionRow(ui, options.message), answerRow(ui, ui.glyphs.glyphs.pointer, finalView.text)]);
        return candidate;
      }

      edit(key);
      // Editing is the user's answer to a validation message: do not keep showing stale text.
      error = undefined;
      paint();
    }
  } finally {
    tick.current?.stop();
    session.dispose();
  }
}
