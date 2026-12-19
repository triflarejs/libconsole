---
title: Modes
description: Output modes, mode resolution, environment variables and JSON events.
---

A mode is a filter over the same semantic output. Components ask the mode
policy instead of branching on separate code paths.

## Built-in modes

| Mode      | Output                                                     | Prompts  | Levels kept | Animation |
| --------- | ---------------------------------------------------------- | -------- | ----------- | --------- |
| `compact` | Glyphs, rails, live blocks (default)                       | TTY only | All         | TTY only  |
| `guided`  | Same as `compact`, plus a blank line between wizard blocks | TTY only | All         | TTY only  |
| `json`    | One NDJSON event per line                                  | Throw    | All         | None      |
| `quiet`   | Warnings, errors and failing summaries                     | TTY only | warn, error | None      |
| `server`  | One line per event with ISO timestamp and level column     | Throw    | All         | None      |

Notes:

- `compact` is the floor of the resolution ladder. Piped stdout and a TTY both
  start in `compact`.
- CI (`CI` set to a value other than `""` or `"false"`) turns off animation and
  forces prompts to throw `NonInteractiveError`.
- `quiet` has no wizard chrome, no rails and no live blocks. A prompt on a TTY
  still asks, but a cancelled prompt prints nothing.
- `server` writes timestamped lines. Code frames for diagnostics are opt-in with
  `LIBCONSOLE_FRAMES=1`.

## Mode resolution

For a reporter or the singleton API, highest precedence first:

1. An explicit `mode` option: `createReporter({ mode })` or `setMode(mode)`.
2. `LIBCONSOLE_MODE`: `compact`, `guided`, `json`, `quiet` or `server`. Invalid
   values are ignored.
3. `LIBCONSOLE_SERVER=1` selects `server`.
4. `compact`.

In `createCli`, the `mode` option or the global `--json` and `--quiet` flags are
applied as the explicit mode for that run, so they override `LIBCONSOLE_MODE`.

## Environment variables

| Variable            | Effect                                                                        |
| ------------------- | ----------------------------------------------------------------------------- |
| `LIBCONSOLE_MODE`   | Selects the output mode                                                       |
| `LIBCONSOLE_SERVER` | `1` selects server mode                                                       |
| `LIBCONSOLE_COLOR`  | `0` or `false` = none, `1` or `true` = ansi16, `2` = ansi256, `3` = truecolor |
| `FORCE_COLOR`       | Numeric form follows the same mapping as `LIBCONSOLE_COLOR`                   |
| `NO_COLOR`          | Any value, including empty, disables color                                    |
| `LIBCONSOLE_GLYPHS` | `unicode` or `ascii` forces the glyph set                                     |
| `LIBCONSOLE_FRAMES` | `1` enables diagnostic code frames in server mode                             |
| `CI`                | Truthy value disables animation and makes prompts non-interactive             |
| `COLUMNS`           | Fallback terminal width when no column count is available                     |
| `TERM`              | `dumb` disables color and selects ASCII glyphs                                |

## Color depth

Color is resolved in this order:

1. The explicit `color` option: `false` = none, `true` = probe the stream, or one
   of `none`, `ansi16`, `ansi256`, `truecolor`.
2. A numeric `FORCE_COLOR` or `LIBCONSOLE_COLOR` value.
3. `NO_COLOR` set to any value = none.
4. `TERM=dumb` = none.
5. A stream that is not a TTY = none.
6. `stream.hasColors(count)` probing: truecolor, ansi256, ansi16, then none.

## Glyphs

`resolveGlyphs(mode, context)` selects the glyph set. The mode can be `auto`,
`unicode` or `ascii`. In `auto` mode:

- `LIBCONSOLE_GLYPHS=unicode` or `ascii` forces the set.
- `TERM=dumb`, a non-TTY stream, or a locale that is not UTF-8 selects ASCII.
- On Windows, a console without `WT_SESSION` selects ASCII unless
  `TERM_PROGRAM` is `vscode`, `iTerm`, `WezTerm` or `ghostty`.

The two sets are complete replacements. Glyphs are never mixed.

## JSON events

In `json` mode every event is one JSON object per line. Every event has `type`,
`ts` (ISO 8601 with milliseconds) and `mode: "json"`. ANSI sequences are removed
from string fields.

| Type         | Fields                                                                                          |
| ------------ | ----------------------------------------------------------------------------------------------- |
| `log`        | `level`, `message`, optional `details`, `meta`                                                  |
| `step`       | `message`, optional `index`, `total`                                                            |
| `diagnostic` | `severity`, `message`, optional `code`, `location`, `hint`, `notes`, `related`, `frame`, `meta` |
| `summary`    | `ok`, `durationMs`, optional `files`, `errors`, `warnings`, `message`, `details`, `meta`        |
| `progress`   | `title`, `message`, `level`, `elapsedMs`                                                        |
| `group`      | `title`, `phase` (`start` or `end`)                                                             |
| `spinner`    | `message`, `state` (`start`, `update`, `stop`, `success`, `failure`, `warning`)                 |

Error-level log events, error diagnostics and spinner failures are written to
stderr. All other events go to stdout.
