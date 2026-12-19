---
title: Logging
description: Log lines, groups and summaries.
---

## Log lines

```ts
import { log } from '@triflarejs/libconsole';

log.info('Installing dependencies');
log.ok('Installed 214 packages');
log.warn('Peer dependency is optional');
log.error('Build failed');
log.step('Bundle', { index: 2, total: 3 });
log.debug('Cache hit for src/index.ts');
```

| Method      | Glyph role | Destination                        |
| ----------- | ---------- | ---------------------------------- |
| `log.info`  | `info`     | stdout                             |
| `log.ok`    | `ok`       | stdout                             |
| `log.warn`  | `warn`     | stderr                             |
| `log.error` | `error`    | stderr                             |
| `log.step`  | `step`     | stdout                             |
| `log.debug` | `debug`    | stdout, only when debug is enabled |

`log.debug` is hidden unless debug is enabled with `configure({ debug: true })`,
`createReporter({ debug: true })`, or the CLI global flag `--verbose`.

In `quiet` mode only `warn` and `error` are written. In `json` mode every call
emits an event and no line is rendered.

### Options

```ts
log.info('Build started', {
  details: ['Config: vite.config.ts', 'Target: node26'],
  indent: 1,
  role: 'accent',
});
```

| Option    | Type                          | Description                                          |
| --------- | ----------------------------- | ---------------------------------------------------- |
| `details` | `string \| readonly string[]` | Extra lines indented to the message text column      |
| `meta`    | `Record<string, unknown>`     | Structured fields, emitted only in `json` mode       |
| `indent`  | `number`                      | Extra indent levels added to the current group depth |
| `role`    | `SemanticRole`                | Overrides the theme role for the message             |

`log.step` also accepts `index` and `total` in its options. They render as
`[2/3]`, `[2]` or `[/3]`.

### Groups

`group(title, fn)` renders a `▾ title` header and passes a child logger one
indent level deeper. Sync and async callbacks are supported. The closing work
runs after the callback settles, including after a throw or a rejected promise.

```ts
log.group('Deploy', (scoped) => {
  scoped.info('Uploading assets');
  scoped.ok('Upload complete');
});
```

Nested groups add one indent level each. In `json` mode a group emits two
events: `{ type: 'group', title, phase: 'start' }` and
`{ type: 'group', title, phase: 'end' }`.

## Summaries

`summary(stats)` renders a closing line with an icon, a message, optional
duration, and optional counts.

```ts
import { summary } from '@triflarejs/libconsole';

summary({
  durationMs: 1420,
  files: 14,
  errors: 0,
  warnings: 2,
});
```

Output on a normal terminal:

```text
✓ Build complete · 1.42s
  14 files · 0 errors · 2 warnings
```

### Summary stats

| Field        | Type                      | Description                                                |
| ------------ | ------------------------- | ---------------------------------------------------------- |
| `durationMs` | `number`                  | Required. Formats as `ms`, `s` or `m ss`                   |
| `files`      | `number`                  | Rendered as a grouped count                                |
| `errors`     | `number`                  | Also decides success when `ok` is omitted                  |
| `warnings`   | `number`                  | Rendered as a grouped count                                |
| `message`    | `string`                  | Default: `Build failed` with errors, else `Build complete` |
| `details`    | `readonly string[]`       | Extra muted lines under the summary                        |
| `ok`         | `boolean`                 | Overrides the default success rule                         |
| `meta`       | `Record<string, unknown>` | Emitted only in `json` mode                                |

Behavior by mode:

- `quiet` prints only a failing summary.
- `server` prints one line with the level column, counters and duration.
- `json` emits a `summary` event.
- On a narrow terminal the duration moves to its own line instead of truncating
  the message.
