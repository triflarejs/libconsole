// One ref-counted registry for the process signals a live region needs (spec §4.6).

export type InterruptSignal = 'SIGINT' | 'SIGTERM';

export interface SignalHooks {
  // Runs before the exit: stop timers, clear the live block, restore the cursor.
  // Returning a promise delays the exit until cleanup output has been flushed.
  readonly onInterrupt: (signal: InterruptSignal) => void | Promise<void>;
  // Synchronous best-effort cleanup on `exit`.
  readonly onExit?: () => void;
}

export interface SignalTarget {
  on(event: string, listener: (...args: never[]) => void): unknown;
  removeListener?(event: string, listener: (...args: never[]) => void): unknown;
}

export interface SignalRegistryOptions {
  readonly hooks: SignalHooks;
  readonly process?: SignalTarget;
  readonly exit?: (code: number) => void;
}

export interface SignalHandle {
  release(): void;
}

const EXIT_CODES: Readonly<Record<InterruptSignal, number>> = { SIGINT: 130, SIGTERM: 143 };

let installed = 0;
let release: (() => void) | null = null;

// The first installer owns the handlers; later calls only bump the refcount.
export function installSignals(options: SignalRegistryOptions): SignalHandle {
  const target = options.process ?? process;
  const exit = options.exit ?? ((code: number) => process.exit(code));
  const { hooks } = options;

  if (installed === 0) {
    const onInterrupt = (signal: InterruptSignal): void => {
      const finish = (): void => exit(EXIT_CODES[signal]);
      try {
        const cleanup = hooks.onInterrupt(signal);
        // A pipe buffers stdout writes, so exiting now would truncate the cleanup output.
        if (cleanup instanceof Promise) void cleanup.finally(finish);
        else finish();
      } catch {
        finish();
      }
    };
    const onSigint = (): void => onInterrupt('SIGINT');
    const onSigterm = (): void => onInterrupt('SIGTERM');
    const onExit = (): void => {
      hooks.onExit?.();
    };

    target.on('SIGINT', onSigint);
    target.on('SIGTERM', onSigterm);
    target.on('exit', onExit);

    release = () => {
      target.removeListener?.('SIGINT', onSigint);
      target.removeListener?.('SIGTERM', onSigterm);
      target.removeListener?.('exit', onExit);
    };
  }

  installed += 1;

  return {
    release(): void {
      installed = Math.max(0, installed - 1);
      if (installed === 0 && release !== null) {
        release();
        release = null;
      }
    },
  };
}
