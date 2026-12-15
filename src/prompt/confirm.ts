import { CANCEL, isCancel } from './cancel.ts';
import type { Cancel } from './cancel.ts';
import type { PromptStream } from './session.ts';
import type { PromptRun } from './types.ts';
import { answerRow, hintRow, questionRow } from './ui.ts';

export interface ConfirmPromptOptions {
  readonly message: string;
  // Default false: Enter yields this.
  readonly initial?: boolean;
  readonly hint?: string;
  // Labels for the settled answer line. Default `yes` and `no`.
  readonly active?: string;
  readonly inactive?: string;
  readonly stream?: PromptStream;
}

/**
 * `y` and `n` answer immediately; Enter takes `initial`; anything else is ignored.
 *
 * The `(y/N)` suffix reflects the initial value, so the default answer is visible. Confirm has
 * no cursor to move, so it never draws the select pointer: the legend names the keys instead.
 */
export async function promptConfirm(run: PromptRun, options: ConfirmPromptOptions): Promise<boolean | Cancel> {
  const { session } = run;
  const { ui } = session;
  const initial = options.initial ?? false;
  const yes = options.active ?? 'yes';
  const no = options.inactive ?? 'no';
  const question = `${options.message} (${initial ? 'Y/n' : 'y/N'})`;
  const legend = options.hint === undefined ? 'press y or n' : `${options.hint} · press y or n`;

  function commit(value: boolean): boolean {
    session.finish([questionRow(ui, options.message), answerRow(ui, ui.glyphs.glyphs.pointer, value ? yes : no)]);
    return value;
  }

  try {
    session.paint([questionRow(ui, question), hintRow(ui, legend)]);
    for (;;) {
      const key = await Promise.race([session.keys.next(), session.cancelSignal]);
      if (isCancel(key)) {
        session.cancel();
        return CANCEL;
      }

      if (key.name === 'enter') return commit(initial);

      const typed = key.name === 'text' ? key.text?.toLowerCase() : undefined;
      if (typed === 'y') return commit(true);
      if (typed === 'n') return commit(false);

      // Unrecognized input leaves the question untouched; Enter still works.
    }
  } finally {
    session.dispose();
  }
}
