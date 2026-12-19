---
title: Diagnostics
description: Errors, warnings, locations and source code frames.
---

`diagnostic(input)` renders a diagnostic with a severity, message, optional
stable code, location, source frame, hint, notes and related entries.

```ts
import { diagnostic } from '@triflarejs/libconsole';

diagnostic({
  severity: 'error',
  code: 'TS2307',
  message: "Cannot find module './config'",
  location: { file: 'src/index.ts', line: 3, column: 18, length: 10 },
  source: "import { config } from './config';\nexport const api = config;\n",
  hint: 'Add the missing file or fix the import path.',
  notes: ['The module was removed in commit 4f2a1c'],
});
```

## Input

| Field          | Type                             | Description                                             |
| -------------- | -------------------------------- | ------------------------------------------------------- |
| `severity`     | `'error' \| 'warning' \| 'info'` | Required                                                |
| `message`      | `string`                         | Required. Newlines are wrapped under the prefix         |
| `code`         | `string`                         | Stable code such as `TS2307` or `E_USAGE`               |
| `location`     | `DiagnosticLocation`             | File, 1-based line and 1-based code-point column        |
| `source`       | `string`                         | Source text for the frame. Without it, no frame renders |
| `contextLines` | `number`                         | Lines before and after the span, default `2`            |
| `hint`         | `string`                         | Muted hint line prefixed with `hint:`                   |
| `notes`        | `readonly string[]`              | Muted lines prefixed with `note:`                       |
| `related`      | `DiagnosticRelated[]`            | Entries with `message` and optional `location`          |
| `meta`         | `Record<string, unknown>`        | Emitted only in `json` mode                             |

`DiagnosticLocation` fields: `file`, `line`, `column`, optional `endLine`,
`endColumn` and `length`. `endColumn` is exclusive. When omitted it defaults to
`column + (length ?? 1)`. A multi-line span renders one caret row per line.

## Output by mode

- `compact` and `guided`: a block on stderr. It shows the severity glyph and
  label, optional code, message, location line, code frame and trailers.
- `server`: one line on stderr with the timestamp and level column. The location
  and code lead the message. Code frames appear only when `LIBCONSOLE_FRAMES=1`.
- `json`: a `diagnostic` event. The `frame` field contains plain frame lines
  when both `source` and `location` are supplied.
- Diagnostics do not use the debug flag. `warning` uses the `warn` glyph and
  level; `info` uses the `info` glyph and level.

## Code frames

The frame is pure layout:

- It reads only the supplied `source` string. It does not read the filesystem.
- Line numbers are right-aligned in a gutter, followed by the separator (`│`, or
  `|` with ASCII glyphs).
- Carets align with the token's display width, so CJK and wide characters stay
  correct.
- A column past the end of a line clamps to the line length.
- A trailing newline is not a line. CRLF is normalized.
- On a terminal the gutter is faint and the carets use the severity role. In
  server mode the frame is plain.

The public exports for diagnostics from the package root are `diagnostic` and
the types `DiagnosticInput`, `DiagnosticLocation` and `Severity`.
