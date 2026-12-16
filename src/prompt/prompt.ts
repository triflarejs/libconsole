import { getReporter } from '../configure.ts';
import { NonInteractiveError } from '../core/errors.ts';
import { getModePolicy } from '../core/mode.ts';
import type { WritableLike } from '../core/types.ts';
import { SYSTEM_TIMERS } from '../progress/timers.ts';
import type { ProgressTimers } from '../progress/timers.ts';
import { getRail } from '../render/rail.ts';
import { visibleWidth } from '../render/width.ts';
import type { Renderer } from '../render/renderer.ts';
import type { GlyphSet } from '../theme/glyphs.ts';
import type { StyleApi } from '../theme/style.ts';
import type { Theme } from '../theme/theme.ts';

import type { Cancel } from './cancel.ts';
import { promptConfirm } from './confirm.ts';
import type { ConfirmPromptOptions } from './confirm.ts';
import { promptMultiselect, promptSelect } from './select.ts';
import type { MultiSelectPromptOptions, SelectPromptOptions } from './select.ts';
import { createSession } from './session.ts';
import type { PromptStream, ReadableLike, Session } from './session.ts';
import { promptText } from './text.ts';
import { createPromptView, QUIET_VIEW } from './ui.ts';
import type { PromptView } from './ui.ts';
import type { TextPromptOptions } from './text.ts';

export interface PromptApi {
  text(options: TextPromptOptions | string): Promise<string | Cancel>;
  password(options: TextPromptOptions | string): Promise<string | Cancel>;
  confirm(options: ConfirmPromptOptions | string): Promise<boolean | Cancel>;
  select<T>(options: SelectPromptOptions<T>): Promise<T | Cancel>;
  multiselect<T>(options: MultiSelectPromptOptions<T>): Promise<T[] | Cancel>;
}

export interface PromptContext {
  readonly renderer: Renderer;
  readonly style: StyleApi;
  readonly glyphs: GlyphSet;
  readonly theme: Theme;
  // Default: process.stdin.
  readonly input?: ReadableLike;
  // Source of the CI flag; defaults to process.env.
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly timers?: ProgressTimers;
}

interface StreamedOptions {
  readonly message: string;
  readonly stream?: PromptStream;
}

function isCi(env: Readonly<Record<string, string | undefined>>): boolean {
  const value = env['CI'];
  return value !== undefined && value !== '' && value !== 'false';
}

/**
 * The non-interactive matrix (spec §3.6): `json` and `server` always throw, and every other
 * mode needs a TTY — even quiet. CI counts as non-interactive even behind a pseudo-TTY.
 */
/** The module-level prompt API, bound to the default reporter. */
export const prompt: PromptApi = {
  text: (options) => getReporter().prompt.text(options),
  password: (options) => getReporter().prompt.password(options),
  confirm: (options) => getReporter().prompt.confirm(options),
  select: (options) => getReporter().prompt.select(options),
  multiselect: (options) => getReporter().prompt.multiselect(options),
};

export function assertInteractive(context: PromptContext, input: ReadableLike, message: string): void {
  const env = context.env ?? process.env;
  if (getModePolicy(context.renderer.mode).prompts === 'throw' || isCi(env) || input.isTTY !== true) {
    throw new NonInteractiveError(message);
  }
}

export function createPrompt(context: PromptContext): PromptApi {
  const timers = context.timers ?? SYSTEM_TIMERS;
  const interval = context.glyphs.spinnerInterval;

  // The renderer owns the rail, so prompt rows go through it whenever it owns the stream.
  function surfaceFor(output: WritableLike): {
    readonly view: PromptView;
    readonly print: (rows: readonly string[]) => void;
  } {
    const owned = output === context.renderer.stderr;

    if (output.isTTY !== true) {
      return {
        view: QUIET_VIEW,
        print: owned
          ? (rows) => {
              context.renderer.block([...rows], { stream: 'err' });
            }
          : (rows) => {
              output.write(`${rows.join('\n')}\n`);
            },
      };
    }

    if (owned) {
      const live = context.renderer.live({ stream: 'err', animate: true });
      return {
        view: {
          paint: (rows) => {
            live.setRows(rows);
            live.paint();
          },
          placeCursor: (row, column) => live.placeCursor(row, column),
          close: () => live.dispose(),
        },
        print: (rows) => {
          context.renderer.block([...rows], { stream: 'err' });
        },
      };
    }

    return {
      view: createPromptView(output, context.renderer.columns),
      print: (rows) => {
        output.write(`${rows.join('\n')}\n`);
      },
    };
  }

  function openSession(options: StreamedOptions): Session {
    const input = options.stream?.input ?? context.input ?? (process.stdin as unknown as ReadableLike);
    const output = options.stream?.output ?? context.renderer.stderr;
    assertInteractive(context, input, options.message);

    const rail = context.renderer.policy.chrome && getRail() !== null;
    const railWidth = rail ? visibleWidth(context.glyphs.glyphs.rail) + 1 : 0;
    const surface = surfaceFor(output);

    return createSession({
      input,
      view: surface.view,
      print: surface.print,
      width: Math.max(1, context.renderer.columns - context.theme.spacing.rightMargin - railWidth),
      style: context.style,
      glyphs: context.glyphs,
      rail,
      quiet: context.renderer.mode === 'quiet',
    });
  }

  return {
    async text(options: TextPromptOptions | string): Promise<string | Cancel> {
      const resolved = typeof options === 'string' ? { message: options } : options;
      const session = openSession(resolved);
      return promptText({ session, timers, interval }, resolved);
    },

    async password(options: TextPromptOptions | string): Promise<string | Cancel> {
      const resolved = typeof options === 'string' ? { message: options } : options;
      const session = openSession(resolved);
      return promptText({ session, timers, interval }, resolved, true);
    },

    async confirm(options: ConfirmPromptOptions | string): Promise<boolean | Cancel> {
      const resolved = typeof options === 'string' ? { message: options } : options;
      const session = openSession(resolved);
      return promptConfirm({ session, timers, interval }, resolved);
    },

    async select<T>(options: SelectPromptOptions<T>): Promise<T | Cancel> {
      const session = openSession(options);
      return promptSelect({ session, timers, interval }, options);
    },

    async multiselect<T>(options: MultiSelectPromptOptions<T>): Promise<T[] | Cancel> {
      const session = openSession(options);
      return promptMultiselect({ session, timers, interval }, options);
    },
  };
}
