<div align="center">

<p><img src="https://github.com/triflarejs/libconsole/raw/refs/heads/alpha/assets/icon.svg" alt="Triflare LibConsole" width="96" height="96"></p>

# Triflare LibConsole

![](https://img.shields.io/github/v/release/triflarejs/libconsole)
![](https://img.shields.io/github/issues/triflarejs/libconsole)
![](https://img.shields.io/github/issues-pr/triflarejs/libconsole)
![](https://github.com/triflarejs/libconsole/actions/workflows/ci.yml/badge.svg)

_Your library for logs, prompts, diagnostics, and loaders._

</div>

## Why

Terminal output in Node is fragmented: one package for logs, another for prompts, another for spinners, and a different set of conventions in every project. Triflare LibConsole is one dependency that covers all of it, with one styling layer and one behavior model across interactive terminals, CI logs, JSON streams, and server output.

## Features

- **One surface:** logs, prompts, loaders, spinners, wizards, diagnostics, summaries, layout, and a typed CLI framework, no plugins required!
- **Mode-aware:** the same call renders as an animated terminal block, an append-only CI log, an NDJSON event, a one-line server record, or nothing at all.
- **Brandable:** one `Branding` object drives the display name, binary, help header, and palette.
- **Correct by default:** ANSI-aware width math, Unicode and ASCII glyph sets, `NO_COLOR` support, and no animation when stdout is not a TTY.

## Install

The package is published to GitHub Packages. Point your `.npmrc` at the GitHub registry and authenticate with a token that has `read:packages`:

```ini
@triflarejs:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

Then install it:

```sh
npm install @triflarejs/libconsole
```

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

On a TTY this renders a live loader window and a styled prompt. Piped to a file, the loader becomes one append-only line per event and the output stays readable.

## Modes

A mode is a filter over the same semantic output, never a separate code path.

| Mode      | Best for       | Behavior                                                 |
| --------- | -------------- | -------------------------------------------------------- |
| `compact` | default CLI    | dense glyphs, rails, live loaders and spinners           |
| `guided`  | wizards        | the same chrome, with a blank line between wizard blocks |
| `json`    | machines       | one NDJSON event per line; prompts throw                 |
| `quiet`   | CI and scripts | only warnings, errors and failing summaries              |
| `server`  | service logs   | ISO timestamps, one line per event, no animation         |

Mode resolution, highest precedence first: an explicit `mode` option, `LIBCONSOLE_MODE`, `--json` / `--quiet`, `LIBCONSOLE_SERVER=1`, then `compact`.

## What's included

- **Logs:** `log.info/ok/warn/error/step/debug` and `log.group`.
- **Progress:** a rolling `loader` window and a single-line `spinner`.
- **Prompts:** `text`, `password`, `confirm`, `select`, `multiselect`, cancellation via `CANCEL`/`isCancel`.
- **Diagnostics:** severity, stable codes, locations, source frames with carets, hints, notes.
- **Summaries:** duration, file counts, errors and warnings in one closing line.
- **Layout:** `box`, `table`, and `divider`, width-aware and ANSI-correct.
- **Wizards:** `start`/`end`/`cancel`, with a rail owned by the renderer for every child line.
- **CLI:** `defineCommand` and `createCli`: typed flags and args, help, version, suggestions, exit codes.

Defaults come from `configure({ ... })` for the module singletons, or from `createReporter(options)` for an isolated instance. Color honors `NO_COLOR`, `FORCE_COLOR`, and `LIBCONSOLE_COLOR`; the glyph set can be forced with `LIBCONSOLE_GLYPHS=ascii`.

## Compatibility

| Runtime  | Supported     |
| -------- | ------------- |
| Node.js  | v26.13+       |
| Deno     | Not supported |
| Bun      | Not supported |
| CommonJS | Not supported |

## Part of Triflare

Triflare LibConsole is part of [Triflare](https://github.com/triflarejs), building TypeScript tools for developers. See the [other products](https://github.com/triflarejs).

## Contributing

1. Fork and clone the repo
2. Install dependencies and run the checks:

   ```sh
   npm install
   npm run check   # lint, format and types
   npm test        # unit and golden tests
   ```

3. Open a pull request against `alpha`
