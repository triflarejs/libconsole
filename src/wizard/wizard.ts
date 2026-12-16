import { getReporter } from '../configure.ts';
import { NonInteractiveError } from '../core/errors.ts';
import { getModePolicy } from '../core/mode.ts';
import { noteCancellationRendered } from '../prompt/cancel.ts';
import { clearRail, setRail } from '../render/rail.ts';
import { visibleWidth } from '../render/width.ts';
import type { Renderer } from '../render/renderer.ts';
import type { GlyphSet } from '../theme/glyphs.ts';
import type { StyleApi } from '../theme/style.ts';
import type { Theme } from '../theme/theme.ts';

export type WizardState = 'idle' | 'active' | 'ended' | 'cancelled';

export interface WizardStartOptions {
  readonly title: string;
  readonly subtitle?: string;
}

export interface WizardEndOptions {
  readonly message?: string;
  // Default 'success'.
  readonly status?: 'success' | 'failure' | 'neutral';
}

export interface Wizard {
  readonly state: WizardState;
  readonly title: string | undefined;

  start(options: WizardStartOptions | string): void;
  end(options?: WizardEndOptions | string): void;
  cancel(message?: string): void;
}

export interface WizardContext {
  readonly renderer: Renderer;
  readonly style: StyleApi;
  readonly glyphs: GlyphSet;
  readonly theme: Theme;
}

/**
 * A guided block: an opening bookend, an open rail, and a closing bookend (spec §3.6).
 *
 * The wizard never renders child content. It writes its bookends, opens/closes the rail
 * and lets the renderer prefix every line in between — prompts, logs, boxes, loaders.
 *
 * Bookends use the same one-space glyph gap as log lines. The rail is closed before the
 * closing line, so a bookend is never prefixed itself.
 */
/** The module-level wizard, bound to the default reporter. */
export const wizard: Wizard = {
  get state(): WizardState {
    return getReporter().wizard.state;
  },
  get title(): string | undefined {
    return getReporter().wizard.title;
  },
  start: (options) => getReporter().wizard.start(options),
  end: (options) => getReporter().wizard.end(options),
  cancel: (message) => getReporter().wizard.cancel(message),
};

export function createWizard(context: WizardContext): Wizard {
  const { renderer, style, glyphs, theme } = context;
  const gap = ' '.repeat(Math.max(1, theme.spacing.glyphGap));
  const guided = renderer.mode === 'guided';

  let state: WizardState = 'idle';
  let title: string | undefined;

  function bookend(glyph: string, role: 'accent' | 'ok' | 'error' | 'muted', message: string): void {
    renderer.commit('plain', `${style(glyph, role)}${gap}${style(message, role)}`, {
      stream: 'err',
      continuation: ' '.repeat(visibleWidth(glyph) + visibleWidth(gap)),
    });
  }

  // One blank rail line; the renderer turns the empty string into a bare `│`.
  function blankRailLine(): void {
    renderer.block([''], { stream: 'err' });
  }

  function blockGap(): void {
    if (!guided) return;
    for (let index = 0; index < Math.max(0, theme.spacing.blockGap); index += 1) {
      renderer.commit('plain', '', { stream: 'err' });
    }
  }

  function start(options: WizardStartOptions | string): void {
    const resolved = typeof options === 'string' ? { title: options } : options;

    if (getModePolicy(renderer.mode).prompts === 'throw') throw new NonInteractiveError(resolved.title);
    if (state === 'active') end({ status: 'neutral' });

    state = 'active';
    title = resolved.title;
    if (!renderer.policy.chrome) return;

    blockGap();
    // The title is written before the rail opens, so it is not prefixed itself.
    bookend(glyphs.glyphs.inactive, 'accent', resolved.title);
    setRail({ label: resolved.title, status: 'running' });

    if (resolved.subtitle !== undefined && resolved.subtitle !== '') {
      // No extra leading space: the subtitle starts on the bookend's text column.
      renderer.block([style.muted(resolved.subtitle)], { stream: 'err' });
    }
    blankRailLine();
  }

  function end(options: WizardEndOptions | string = {}): void {
    if (state !== 'active') return;

    const resolved = typeof options === 'string' ? { message: options } : options;
    const status = resolved.status ?? 'success';
    const message = resolved.message ?? title ?? '';

    state = 'ended';
    if (renderer.policy.chrome) blankRailLine();
    clearRail();
    if (!renderer.policy.chrome) return;

    if (status === 'failure') bookend(glyphs.glyphs.error, 'error', message);
    else if (status === 'neutral') bookend(glyphs.glyphs.inactive, 'muted', message);
    else bookend(glyphs.glyphs.active, 'ok', message);
    blockGap();
  }

  function cancel(message?: string): void {
    if (state !== 'active') return;

    state = 'cancelled';
    clearRail();
    // Quiet keeps warnings and errors only; the exit code carries the cancellation.
    if (!renderer.policy.chrome) return;
    // One space: `✕ Cancelled` is the CLI's cancellation line (spec §5.7), not a bookend.
    const text = message ?? 'Cancelled';
    noteCancellationRendered();
    renderer.commit('plain', `${style(glyphs.glyphs.error, 'muted')} ${style(text, 'muted')}`, { stream: 'err' });
  }

  return {
    get state(): WizardState {
      return state;
    },
    get title(): string | undefined {
      return title;
    },
    start,
    end,
    cancel,
  };
}
