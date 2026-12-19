---
title: Introduction
description: Terminal logs, prompts, progress, diagnostics, layout and CLI helpers for Node.js.
---

Triflare LibConsole is a Node.js library for terminal output. It renders the same
semantic output as a live terminal display, an append-only CI log, an NDJSON
event stream, a one-line server record, or nothing at all. It has no runtime
dependencies and ships as an ESM package.

## Install

```sh
npm install @triflarejs/libconsole
```

Requirements: Node.js v26.13 or newer, ESM only, no CommonJS.

## Quick start

```ts
import { loader, log, prompt, summary } from '@triflarejs/libconsole';

log.step('Build', { index: 1, total: 2 });

const work = loader({ title: 'Bundling' });
work.info('Resolved 214 packages');
work.succeed('318 modules');

const target = await prompt.select({
  message: 'Deploy to',
  options: [
    { value: 'production', label: 'production', hint: 'live cluster' },
    { value: 'staging', label: 'staging', hint: 'preview cluster' },
  ],
});

summary({ durationMs: 1420, files: 14, errors: 0, warnings: 2 });
```

On a TTY the loader paints a rolling live window. When stdout is piped, the
loader prints one line per event so the log stays readable. See
[Modes](./modes.md) for the full behavior of each mode.

## Entry points

| Import path                           | Contents                                             |
| ------------------------------------- | ---------------------------------------------------- |
| `@triflarejs/libconsole`              | Main API: log, prompt, loader, layout, CLI, reporter |
| `@triflarejs/libconsole/theme`        | Color tokens, roles, glyphs, theme, style            |
| `@triflarejs/libconsole/cli`          | Command definitions, parser, help, CLI errors        |
| `@triflarejs/libconsole/package.json` | Package metadata                                     |

## Documentation

- [Modes](./modes.md): output modes, environment variables, JSON events
- [Reporter](./reporter.md): isolated reporters and the process-wide singletons
- [Logging](./logging.md): log lines, groups and summaries
- [Progress](./progress.md): loaders and spinners
- [Prompts](./prompts.md): interactive input and cancellation
- [Wizard](./wizard.md): guided blocks and the ambient rail
- [Diagnostics](./diagnostics.md): errors, warnings, locations and code frames
- [Layout](./layout.md): boxes, tables and dividers
- [Theme and branding](./theme.md): tokens, roles, glyphs, styles and brand themes
- [CLI](./cli.md): commands, flags, arguments, help and exit codes
- [API reference](./reference.md): all public exports
