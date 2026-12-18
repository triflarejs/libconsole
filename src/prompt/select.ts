import { truncate } from '../render/truncate.ts';
import { visibleWidth } from '../render/width.ts';

import { CANCEL, isCancel } from './cancel.ts';
import type { Cancel } from './cancel.ts';
import { runValidation, startTick } from './session.ts';
import type { PromptStream, SpinnerTick } from './session.ts';
import type { PromptRun, Validate } from './types.ts';
import { errorRows, hintRow, indentOf, noteRow, questionRow, type Ui } from './ui.ts';

export interface SelectOption<T> {
  readonly value: T;
  readonly label: string;
  readonly hint?: string;
  // `true` grays it out; a string also explains why.
  readonly disabled?: boolean | string;
}

export interface SelectPromptOptions<T> {
  readonly message: string;
  readonly options: readonly SelectOption<T>[];
  // Default: the first enabled option.
  readonly initial?: T;
  // Visible rows. Default 7.
  readonly maxItems?: number;
  readonly hint?: string;
  readonly validate?: Validate<T>;
  readonly stream?: PromptStream;
}

export interface MultiSelectPromptOptions<T> extends Omit<SelectPromptOptions<T>, 'initial' | 'validate'> {
  readonly initial?: readonly T[];
  readonly required?: boolean;
  readonly min?: number;
  readonly max?: number;
  readonly validate?: Validate<readonly T[]>;
}

const MULTI_LEGEND = 'space to toggle · a to toggle all · enter to confirm';

function disabledReason(option: SelectOption<unknown>): string | undefined {
  if (option.disabled === true) return '';
  return typeof option.disabled === 'string' ? option.disabled : undefined;
}

function isDisabled(option: SelectOption<unknown>): boolean {
  return option.disabled === true || typeof option.disabled === 'string';
}

function arrows(ui: Ui): { up: string; down: string } {
  return ui.glyphs.name === 'ascii' ? { up: '^', down: 'v' } : { up: '↑', down: '↓' };
}

// The slice of the list to show, keeping the cursor inside the window.
function windowAround(index: number, count: number, maxItems: number): { from: number; to: number } {
  const size = Math.min(count, maxItems);
  const half = Math.floor(size / 2);
  const from = Math.max(0, Math.min(index - half, count - size));
  return { from, to: from + size };
}

function labelWidthOf(ui: Ui, options: readonly SelectOption<unknown>[]): number {
  const available = Math.max(1, ui.width - visibleWidth(indentOf(ui)) - 4);
  const widest = options.reduce((max, option) => Math.max(max, visibleWidth(option.label)), 0);
  return Math.max(1, Math.min(widest, available));
}

function optionRow(ui: Ui, option: SelectOption<unknown>, marker: string, labelWidth: number): string {
  const reason = disabledReason(option);
  const role = isDisabled(option) ? 'muted' : 'text';
  const label = truncate(option.label, labelWidth, ui.glyphs.glyphs.ellipsis);
  const padding = ' '.repeat(Math.max(0, labelWidth - visibleWidth(label)));
  const hint = option.hint === undefined ? '' : `    ${ui.style(option.hint, 'muted')}`;
  const why = reason === undefined || reason === '' ? '' : `    ${ui.style(`(${reason})`, 'muted')}`;
  return `${indentOf(ui)}${ui.style(marker, 'prompt')} ${ui.style(label, role)}${padding}${hint}${why}`.trimEnd();
}

function checkRow(ui: Ui, option: SelectOption<unknown>, marker: string, checked: boolean, labelWidth: number): string {
  const check = ui.style(checked ? ui.glyphs.glyphs.checkOn : ui.glyphs.glyphs.checkOff, checked ? 'ok' : 'muted');
  const role = isDisabled(option) ? 'muted' : 'text';
  const reason = disabledReason(option);
  const label = truncate(option.label, labelWidth, ui.glyphs.glyphs.ellipsis);
  const padding = ' '.repeat(Math.max(0, labelWidth - visibleWidth(label)));
  const hint = option.hint === undefined ? '' : `    ${ui.style(option.hint, 'muted')}`;
  const why = reason === undefined || reason === '' ? '' : `    ${ui.style(`(${reason})`, 'muted')}`;
  const head = `${indentOf(ui)}${ui.style(marker, 'prompt')} ${check}`;
  return `${head} ${ui.style(label, role)}${padding}${hint}${why}`.trimEnd();
}

function indicatorRows(ui: Ui, from: number, to: number, count: number): { top?: string; bottom?: string } {
  const { up, down } = arrows(ui);
  return {
    ...(from > 0 ? { top: noteRow(ui, `${up} ${from} more`) } : {}),
    ...(to < count ? { bottom: noteRow(ui, `${down} ${count - to} more`) } : {}),
  };
}

/**
 * A single-choice list.
 *
 * Up/Down (and j/k) wrap at both ends and skip disabled options, which render muted with
 * their reason. Enter resolves the option's **value**, never its index.
 */
export async function promptSelect<T>(run: PromptRun, options: SelectPromptOptions<T>): Promise<T | Cancel> {
  const { session, timers, interval } = run;
  const { ui } = session;
  const total = options.options.length;
  if (total === 0) throw new Error('select needs at least one option');

  const enabled = options.options
    .map((option, index) => (isDisabled(option) ? -1 : index))
    .filter((index) => index >= 0);
  if (enabled.length === 0) throw new Error('select needs at least one enabled option');

  const initial =
    options.initial === undefined ? -1 : options.options.findIndex((option) => option.value === options.initial);
  let index = initial >= 0 ? initial : (enabled[0] ?? 0);
  let error: string | undefined;
  let busy = false;
  const tick: { current: SpinnerTick | null } = { current: null };
  const maxItems = Math.max(3, Math.trunc(options.maxItems ?? 7));
  const labelWidth = labelWidthOf(ui, options.options);

  const markerFor = (cursor: number): string => {
    if (cursor !== index) return ' ';
    if (!busy) return ui.glyphs.glyphs.pointer;
    const frame = tick.current?.frame() ?? 0;
    return ui.glyphs.spinner[frame % ui.glyphs.spinner.length] ?? ui.glyphs.glyphs.pointer;
  };

  const rows = (): string[] => {
    const list = [questionRow(ui, options.message)];
    const { from, to } = windowAround(index, total, maxItems);
    const { top, bottom } = indicatorRows(ui, from, to, total);
    if (top !== undefined) list.push(top);
    for (let cursor = from; cursor < to; cursor += 1) {
      const option = options.options[cursor];
      if (option === undefined) continue;
      list.push(optionRow(ui, option, markerFor(cursor), labelWidth));
    }
    if (bottom !== undefined) list.push(bottom);
    if (error !== undefined) list.push(...errorRows(ui, error));
    else if (options.hint !== undefined) list.push(hintRow(ui, options.hint));
    return list;
  };

  const paint = (): void => session.paint(rows());

  function move(delta: number): void {
    let cursor = index;
    for (let hops = 0; hops < total; hops += 1) {
      cursor = (cursor + delta + total) % total;
      const option = options.options[cursor];
      if (option !== undefined && !isDisabled(option)) {
        index = cursor;
        return;
      }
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

      if (key.name === 'up' || (key.name === 'text' && key.text === 'k')) {
        move(-1);
        error = undefined;
        paint();
        continue;
      }
      if (key.name === 'down' || (key.name === 'text' && key.text === 'j')) {
        move(1);
        error = undefined;
        paint();
        continue;
      }
      if (key.name !== 'enter') continue;

      const option = options.options[index];
      if (option === undefined || isDisabled(option)) {
        error = 'this option is not available';
        paint();
        continue;
      }

      if (options.validate !== undefined) {
        const outcome = await runValidation(session, options.validate, option.value, {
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

      session.finish([questionRow(ui, options.message), optionRow(ui, option, ui.glyphs.glyphs.pointer, labelWidth)]);
      return option.value;
    }
  } finally {
    tick.current?.stop();
    session.dispose();
  }
}

/**
 * A multi-choice list: Space toggles, `a` toggles every enabled option, Enter submits.
 *
 * `min`/`max`/`required` are enforced on submit (and `max` on toggle) with the prompt
 * staying open, and `validate` receives the values in option order.
 */
export async function promptMultiselect<T>(
  run: PromptRun,
  options: MultiSelectPromptOptions<T>,
): Promise<T[] | Cancel> {
  const { session, timers, interval } = run;
  const { ui } = session;
  const total = options.options.length;
  if (total === 0) throw new Error('multiselect needs at least one option');

  const enabled = options.options
    .map((option, index) => (isDisabled(option) ? -1 : index))
    .filter((index) => index >= 0);
  if (enabled.length === 0) throw new Error('multiselect needs at least one enabled option');

  const selected = new Set<number>();
  for (const value of options.initial ?? []) {
    const found = options.options.findIndex((option) => option.value === value);
    const option = found >= 0 ? options.options[found] : undefined;
    if (option !== undefined && !isDisabled(option)) selected.add(found);
  }

  let index = enabled[0] ?? 0;
  let error: string | undefined;
  let busy = false;
  const tick: { current: SpinnerTick | null } = { current: null };
  const maxItems = Math.max(3, Math.trunc(options.maxItems ?? 7));
  const labelWidth = labelWidthOf(ui, options.options);
  const values = (): T[] =>
    options.options.filter((_option, cursor) => selected.has(cursor)).map((option) => option.value);

  const markerFor = (cursor: number): string => {
    if (cursor !== index) return ' ';
    if (!busy) return ui.glyphs.glyphs.pointer;
    const frame = tick.current?.frame() ?? 0;
    return ui.glyphs.spinner[frame % ui.glyphs.spinner.length] ?? ui.glyphs.glyphs.pointer;
  };

  const rows = (): string[] => {
    const list = [questionRow(ui, options.message)];
    const { from, to } = windowAround(index, total, maxItems);
    const { top, bottom } = indicatorRows(ui, from, to, total);
    if (top !== undefined) list.push(top);
    for (let cursor = from; cursor < to; cursor += 1) {
      const option = options.options[cursor];
      if (option === undefined) continue;
      list.push(checkRow(ui, option, markerFor(cursor), selected.has(cursor), labelWidth));
    }
    if (bottom !== undefined) list.push(bottom);
    if (error !== undefined) list.push(...errorRows(ui, error));
    else list.push(hintRow(ui, options.hint === undefined ? MULTI_LEGEND : `${options.hint} · ${MULTI_LEGEND}`));
    return list;
  };

  const paint = (): void => session.paint(rows());

  function move(delta: number): void {
    let cursor = index;
    for (let hops = 0; hops < total; hops += 1) {
      cursor = (cursor + delta + total) % total;
      const option = options.options[cursor];
      if (option !== undefined && !isDisabled(option)) {
        index = cursor;
        return;
      }
    }
  }

  function toggle(): void {
    if (selected.has(index)) {
      selected.delete(index);
      error = undefined;
      return;
    }
    if (options.max !== undefined && selected.size >= options.max) {
      error = `select at most ${options.max} options`;
      return;
    }
    selected.add(index);
    error = undefined;
  }

  function toggleAll(): void {
    const all = enabled.every((cursor) => selected.has(cursor));
    if (all) {
      for (const cursor of enabled) selected.delete(cursor);
      error = undefined;
      return;
    }
    if (options.max !== undefined && enabled.length > options.max) {
      error = `select at most ${options.max} options`;
      return;
    }
    for (const cursor of enabled) selected.add(cursor);
    error = undefined;
  }

  function constraintError(): string | undefined {
    if (options.required === true && selected.size === 0) return 'select at least one option';
    if (options.min !== undefined && selected.size < options.min) return `select at least ${options.min} options`;
    if (options.max !== undefined && selected.size > options.max) return `select at most ${options.max} options`;
    return undefined;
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

      if (key.name === 'up' || (key.name === 'text' && key.text === 'k')) {
        move(-1);
        error = undefined;
        paint();
        continue;
      }
      if (key.name === 'down' || (key.name === 'text' && key.text === 'j')) {
        move(1);
        error = undefined;
        paint();
        continue;
      }
      if (key.name === 'text' && key.text === ' ') {
        toggle();
        paint();
        continue;
      }
      if (key.name === 'text' && key.text === 'a') {
        toggleAll();
        paint();
        continue;
      }
      if (key.name !== 'enter') continue;

      const violated = constraintError();
      if (violated !== undefined) {
        error = violated;
        paint();
        continue;
      }

      if (options.validate !== undefined) {
        const outcome = await runValidation(session, options.validate, values(), {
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

      const chosen = options.options.filter((_option, cursor) => selected.has(cursor));
      session.finish([
        questionRow(ui, options.message),
        ...(chosen.length === 0
          ? [noteRow(ui, 'no options selected')]
          : chosen.map((option) => checkRow(ui, option, ' ', true, labelWidth))),
      ]);
      return chosen.map((option) => option.value);
    }
  } finally {
    tick.current?.stop();
    session.dispose();
  }
}
