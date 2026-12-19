---
title: Reporter
description: Create isolated reporters, configure the process-wide singletons, and pass custom streams.
---

A reporter is one object with every output surface wired to the same theme,
renderer, mode and streams. Use `createReporter` when a library or a tool needs
its own output configuration. Use `configure` for the module-level singletons.

## `createReporter(options?)`

```ts
import { createReporter } from '@triflarejs/libconsole';

const reporter = createReporter({
  mode: 'compact',
  branding: { name: 'Orbit', version: '1.0.0' },
  color: 'truecolor',
  glyphs: 'unicode',
  columns: 100,
});

reporter.log.info('Ready');
reporter.loader({ title: 'Bundling' }).succeed('318 modules');
```

### Options

| Option       | Type                             | Default                                    |
| ------------ | -------------------------------- | ------------------------------------------ |
| `mode`       | `OutputMode`                     | Resolved by the mode ladder                |
| `branding`   | `Branding`                       | None                                       |
| `theme`      | `Theme`                          | Default theme, or compiled from `branding` |
| `color`      | `boolean \| ColorDepth`          | Probed from stdout                         |
| `glyphs`     | `'auto' \| 'unicode' \| 'ascii'` | `auto`                                     |
| `stdout`     | `WritableLike`                   | `process.stdout`                           |
| `stderr`     | `WritableLike`                   | `process.stderr`                           |
| `timestamps` | `boolean`                        | `true` only in `server` mode               |
| `debug`      | `boolean`                        | `false`                                    |
| `windowSize` | `number`                         | `5`                                        |
| `columns`    | `number`                         | stdout columns, `COLUMNS`, then `80`       |

An explicit `theme` wins over `branding`, and its glyph set wins unless `glyphs`
is also set.

### Reporter surface

| Member        | Description                                                            |
| ------------- | ---------------------------------------------------------------------- |
| `mode`        | Resolved output mode                                                   |
| `theme`       | Active theme                                                           |
| `glyphs`      | Active glyph set                                                       |
| `colorDepth`  | Resolved color depth                                                   |
| `style`       | Depth-aware style painter                                              |
| `layout`      | Theme, style, columns and glyphs for layout builders                   |
| `interactive` | True when stdout is a TTY, the mode is not `json` or `server`          |
| `columns`     | Resolved terminal width                                                |
| `log`         | Logger with `info`, `ok`, `warn`, `error`, `step`, `debug`, `group`    |
| `diagnostic`  | Emits a diagnostic                                                     |
| `summary`     | Emits a summary                                                        |
| `loader`      | Creates a loader                                                       |
| `spinner`     | Creates a spinner                                                      |
| `wizard`      | Creates a wizard                                                       |
| `prompt`      | Prompt API with `text`, `password`, `confirm`, `select`, `multiselect` |
| `box`         | Builds and emits a box through the reporter's layout context           |
| `table`       | Builds and emits a table through the reporter's layout context         |
| `divider`     | Builds and emits a divider through the reporter's layout context       |
| `renderer`    | Low-level line renderer                                                |
| `flush()`     | Flushes pending live output and resolves when done                     |

`flush()` is safe to call more than once. Call `await reporter.flush()` before
the process exits if a live block may still be open.

## Process-wide singletons

The root exports `log`, `diagnostic`, `summary`, `loader`, `spinner`, `prompt`,
`text`, `password`, `confirm`, `select`, `multiselect` and `wizard` are bound to
one process-wide reporter.

```ts
import { configure, getMode, isInteractive, setMode } from '@triflarejs/libconsole';

configure({ color: false, glyphs: 'unicode' });
setMode('quiet');

console.log(getMode()); // 'quiet'
console.log(isInteractive()); // false when stdout is not a TTY
```

- `configure(options)` merges options into the singleton reporter. Calling
  `configure()` with no options resets the defaults.
- `setMode(mode)` calls `configure({ mode })`.
- `getMode()` returns the current resolved mode.
- `isInteractive()` returns whether the singleton reporter is interactive.

`configure` is process-global. Libraries should create a reporter with
`createReporter` instead.

The standalone layout exports `box`, `table` and `divider` use the default theme,
the current terminal width and the active rail. They do not read `configure`
options. Use `reporter.box`, `reporter.table` and `reporter.divider` to apply the
reporter's theme, glyph set and width.

## Custom streams

Both streams only need to be `WritableLike`:

```ts
interface WritableLike {
  write(chunk: string, callback?: (error?: Error | null) => void): unknown;
  readonly isTTY?: boolean;
  readonly columns?: number;
  on?(event: 'error', listener: (err: StreamError) => void): unknown;
}
```

A broken pipe (`EPIPE`) stops further writes to that stream. It does not throw.
