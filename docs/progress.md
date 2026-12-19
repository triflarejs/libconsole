---
title: Progress
description: Loaders with a rolling window and single-line spinners.
---

## Loaders

A loader shows a title and a rolling window of recent lines. Evicted lines are
finalized above the live area, so nothing is lost in a captured log.

```ts
import { loader } from '@triflarejs/libconsole';

const work = loader({ title: 'Bundling' });
work.info('Resolved 214 packages');
work.ok('Bundled 318 modules');
work.finish('Compile complete');
```

### Options

| Option       | Type           | Description                                             |
| ------------ | -------------- | ------------------------------------------------------- |
| `title`      | `string`       | Window title                                            |
| `windowSize` | `number`       | Visible lines, default `5`, clamped to `1` to `50`      |
| `spinner`    | `boolean`      | Default `true`; ignored when the stream is not animated |
| `interval`   | `number`       | Spinner interval in ms; default from the glyph set      |
| `stream`     | `WritableLike` | Alternate stream. An external stream is never animated  |
| `mode`       | `OutputMode`   | Defaults to the renderer mode                           |

### Methods and properties

| Member                                | Description                                            |
| ------------------------------------- | ------------------------------------------------------ |
| `state`                               | `idle`, `running` or `finished`                        |
| `lines`                               | Current window lines, oldest first                     |
| `title(text)`                         | Changes the title                                      |
| `log(text)`                           | Pushes a line with no glyph                            |
| `info`, `ok`, `warn`, `error`, `step` | Push a line with that level glyph                      |
| `clearLines(count?)`                  | Drops the last `count` window lines; default drops all |
| `finish(options?)`                    | Finalizes the loader                                   |
| `succeed(message?)`                   | `finish` with status `success`                         |
| `fail(message?)`                      | `finish` with status `failure`                         |

`finish` accepts a string message or `{ message?, status? }`, where status is
`success`, `failure` or `neutral` (default). Without a message, the final line
uses the title and total elapsed time. A finished loader ignores later calls.
Timers stop on `finish()`.

Behavior by mode:

- Animated TTY: live rolling window with a `◇ title` row, a spinner frame on the
  last line, and elapsed time aligned at the right edge.
- Non-TTY and `server`: title is announced once, each pushed line prints once
  with elapsed time in parentheses, and the final line prints on `finish`.
- `json`: one `progress` event per push, and a `log` event on `finish`.
- `quiet`: only error lines and a failing `finish` print.

## Spinners

A spinner is a single line that shows a spinning frame while work runs.

```ts
import { spinner } from '@triflarejs/libconsole';

const ticker = spinner({ text: 'Linking' });
ticker.start();
ticker.succeed('Linked in 412ms');
```

### Options

| Option     | Type           | Description                                            |
| ---------- | -------------- | ------------------------------------------------------ |
| `text`     | `string`       | Initial or current text                                |
| `interval` | `number`       | Spinner interval in ms; default from the glyph set     |
| `stream`   | `WritableLike` | Alternate stream. An external stream is never animated |

### Methods and properties

| Member              | Description                                  |
| ------------------- | -------------------------------------------- |
| `isSpinning`        | True between `start()` and a settle call     |
| `start(text?)`      | Starts the spinner, optionally changing text |
| `text(next)`        | Changes the text                             |
| `stop(final?)`      | Stops with the neutral glyph                 |
| `succeed(message?)` | Stops with a success line                    |
| `fail(message?)`    | Stops with a failure line                    |
| `warn(message?)`    | Stops with a warning line                    |

A settle call is terminal. Another settle call is a no-op until `start()` is
called again. Timers stop on every settle call.

Behavior by mode:

- Animated TTY: one live row with the spinner frame.
- Non-TTY and `server`: prints the starting text once, then one final line.
- `json`: emits `spinner` events with states `start`, `update`, `stop`,
  `success`, `failure` and `warning`.
- `quiet`: only a failure line prints.
