---
title: Layout
description: Boxes, tables and dividers that return plain strings.
---

The layout builders are pure string builders. They do not write to a stream and
they do not add a trailing newline. Widths count display columns, with ANSI
escapes and wide characters handled.

```ts
import { box, divider, table } from '@triflarejs/libconsole';

console.log(box({ title: 'Build report', content: ['Files      14', 'Errors      0'], width: 30 }));

console.log(
  table({
    columns: [
      { key: 'name', header: 'Package' },
      { key: 'size', header: 'Size' },
    ],
    rows: [{ name: '@triflare/core', size: '187 kB' }],
  }),
);

console.log(divider({ label: 'Done', width: 40 }));
```

The standalone builders use the default theme, the default style, the current
terminal width and the active rail. For a reporter's theme, glyph set and width,
use `reporter.box`, `reporter.table` and `reporter.divider`.

## Box

```ts
box({
  content: ['Line one', 'Line two'],
  title: 'Summary',
  border: 'round',
  padding: { x: 2, y: 1 },
  align: 'left',
  width: 40,
});
```

| Option      | Type                            | Default                                        |
| ----------- | ------------------------------- | ---------------------------------------------- |
| `content`   | `string \| readonly string[]`   | Required                                       |
| `title`     | `string`                        | None                                           |
| `width`     | `number`                        | Solved from content, title and padding         |
| `maxWidth`  | `number`                        | Usable width, less the rail prefix when active |
| `padding`   | `number \| { x?, y? }`          | `{ x: 2, y: 0 }`                               |
| `align`     | `'left' \| 'center' \| 'right'` | `left`                                         |
| `border`    | Border style name               | `round`, or `ascii` with ASCII glyphs          |
| `role`      | `SemanticRole`                  | `border`                                       |
| `titleRole` | `SemanticRole`                  | `muted`                                        |
| `rail`      | `boolean`                       | Reserves rail room; `true` prefixes the rail   |

Rules:

- The natural width is the widest line plus horizontal padding plus borders.
- A titled box is at least `title + 8` columns wide unless `maxWidth` is
  smaller. A title that does not fit is truncated.
- Content wider than the box is wrapped. A single token that still overflows is
  truncated with the theme ellipsis.
- A line that already fits is copied verbatim, so runs of spaces are preserved.
- `border: 'none'` sets alignment and padding only, with no trailing spaces.

Border styles: `round`, `single`, `double`, `ascii`, `none`.

## Table

```ts
table({
  columns: [
    { key: 'package', header: 'Package' },
    { key: 'size', header: 'Size', align: 'right', width: 10 },
    { key: 'status', header: 'Status', wrap: true },
  ],
  rows: [{ package: '@triflare/core', size: 187, status: 'Published 2 hours ago' }],
  gap: 2,
  empty: 'No packages',
});
```

`TableColumn<Row>` fields:

| Field      | Type                            | Description                                       |
| ---------- | ------------------------------- | ------------------------------------------------- |
| `key`      | `keyof Row & string`            | Required. Property read from each row             |
| `header`   | `string`                        | Column header                                     |
| `align`    | `'left' \| 'center' \| 'right'` | Default right for numeric columns, left otherwise |
| `width`    | `number`                        | Fixed width. Disables shrinking for this column   |
| `minWidth` | `number`                        | Minimum width, default `3`                        |
| `maxWidth` | `number`                        | Maximum width                                     |
| `wrap`     | `boolean`                       | Wrap overflowing cells instead of truncating      |
| `format`   | `(value, row) => string`        | Custom cell text                                  |

`TableOptions<Row>` fields: `columns`, `rows`, `gap` (default `2`), `header`
(default `true`), `rule` (default `true`), `empty` (default `—`), `width`, `role`
(default `text`), `headerRole` (default `muted`), `ruleRole` (default `border`)
and `rail`.

Rules:

- Natural widths fit headers, cell content and `minWidth`, capped by `maxWidth`.
- When the table is too wide, the widest deficit column shrinks first, leftmost
  on ties. Fixed columns never shrink.
- Numeric columns group numbers with commas, such as `1,204`.
- Cells that do not fit truncate with the theme ellipsis unless `wrap` is true.
  Wrap only reflows lines that overflow, so spacing in fitting cells is kept.
- An empty table sizes itself to fit the `empty` message.
- No rendered line exceeds the available width. A line made wider by fixed
  columns is truncated.

## Divider

```ts
divider({ width: 40, label: 'Next', role: 'border', labelRole: 'muted' });
```

| Option      | Type           | Description                                            |
| ----------- | -------------- | ------------------------------------------------------ |
| `width`     | `number`       | Default usable width, less the rail prefix when active |
| `char`      | `string`       | Rule character, must be one column wide                |
| `label`     | `string`       | Label centered between two spaces on each side         |
| `role`      | `SemanticRole` | Default `border`                                       |
| `labelRole` | `SemanticRole` | Default `muted`                                        |
| `rail`      | `boolean`      | Reserves rail room; `true` prefixes the rail           |

The result is exactly `width` columns wide. An odd remainder gives the extra
column to the left side. A label that does not fit is truncated.

## Rail behavior

When a rail is active, a builder reserves two columns for the renderer's rail
prefix by default. The builder does not add the prefix itself.

- `rail: true` prefixes every line with the active rail. This is for direct
  output such as `console.log(box(...))`.
- `rail: false` ignores the rail and uses the full width.
