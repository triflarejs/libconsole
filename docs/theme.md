---
title: Theme and branding
description: Color tokens, roles, glyphs, styles, custom themes and brand themes.
---

The default theme is named `triflare`. It contains color tokens, semantic role
styles, glyph sets, spacing and borders. Themes are frozen and validated when
they are built.

```ts
import { createTheme, style, theme } from '@triflarejs/libconsole';

style('Ready', 'ok');
style.error('Failed');

const custom = createTheme({
  name: 'midnight',
  colors: { accent: { hex: '#3FC7B0', rgb: [63, 199, 176], ansi256: 79, ansi16: 'brightCyan' } },
  spacing: { unit: 4 },
});
```

## Color tokens

The palette has 14 named tokens. Names describe meaning, not hue.

| Token    | Default hex | Role use                   |
| -------- | ----------- | -------------------------- |
| `ink`    | `#E7EAF0`   | Default text               |
| `muted`  | `#8B94A6`   | Secondary text             |
| `faint`  | `#5A6373`   | Gutter and fine marks      |
| `rail`   | `#3F4756`   | Wizard rail                |
| `border` | `#333B48`   | Box borders and rules      |
| `accent` | `#3FC7B0`   | Prompt accent and headings |
| `info`   | `#4FB3E8`   | Informational output       |
| `ok`     | `#46C487`   | Success output             |
| `warn`   | `#E3B341`   | Warnings                   |
| `error`  | `#E56B6B`   | Errors                     |
| `step`   | `#78B4E0`   | Step markers               |
| `debug`  | `#727C8C`   | Debug output               |
| `code`   | `#E4E8EF`   | Inline code and commands   |
| `prompt` | `#7ADFD0`   | Active prompt marker       |

Each token carries all three depth renderings: `hex`, `rgb`, `ansi256` and
`ansi16`.

`createColorToken(hex)` builds a complete token from a `#RRGGBB` string and
computes its ANSI-256 and ANSI-16 fallbacks. It throws `TypeError` for any other
format. `hexToRgb(hex)` parses a `#RRGGBB` string. `ANSI16_CODES` maps ANSI-16
color names to foreground SGR codes. `PALETTE` is the default token table.

## Semantic roles

Components use roles, not raw colors. A role maps to one color token and
optional text attributes.

| Role     | Color    | Attributes |
| -------- | -------- | ---------- |
| `text`   | `ink`    | None       |
| `muted`  | `muted`  | None       |
| `faint`  | `faint`  | None       |
| `rail`   | `rail`   | None       |
| `border` | `border` | None       |
| `accent` | `accent` | None       |
| `info`   | `info`   | None       |
| `ok`     | `ok`     | None       |
| `warn`   | `warn`   | None       |
| `error`  | `error`  | `bold`     |
| `step`   | `step`   | None       |
| `debug`  | `debug`  | `dim`      |
| `code`   | `code`   | None       |
| `prompt` | `prompt` | `bold`     |

The default role table is `ROLES`. Text attributes are `bold`, `dim`, `italic`,
`underline`, `inverse` and `strikethrough`. Attributes always precede the color
code in emitted SGR sequences.

## Styles

`style(text, ...styles)` applies roles and attributes left to right. Later roles
replace the color. Attributes accumulate and duplicates are removed. The order
of tokens in the call does not change the emitted codes.

```ts
import { style } from '@triflarejs/libconsole';

style('Important', 'error'); // bold red
style('Note', 'bold', 'info'); // bold blue
style('Both', ['muted', 'italic']); // muted italic
```

`StyleApi` also has one method per role (`text`, `muted`, `faint`, `rail`,
`border`, `accent`, `info`, `ok`, `warn`, `error`, `step`, `debug`, `code`,
`prompt`) and one per attribute (`bold`, `dim`, `italic`, `underline`,
`inverse`, `strikethrough`).

At depth `none`, styles return the input unchanged. Empty strings are never
wrapped. Each styled value is one open sequence, the text, then a reset.

`createStyle({ theme?, depth? })` builds a painter with an explicit theme and
depth. The default `depth` is resolved from stdout. The module-level `style`
uses the default theme and resolves its depth when the module loads.

`style` can also be built from the reporter: `reporter.style` uses the reporter's
theme and color depth.

### Raw SGR

`sgr(...codes)` builds an SGR escape sequence from non-negative integers or
arrays of integers. Empty input returns an empty string. Invalid codes throw
`RangeError`. This is the low-level escape hatch; prefer roles and styles.

## Creating themes

`createTheme(overrides)` merges token-level overrides into the default theme.

`ThemeOverrides` fields:

| Field     | Type                                             |
| --------- | ------------------------------------------------ |
| `name`    | `string`                                         |
| `colors`  | `Partial<Record<ColorName, ColorToken>>`         |
| `roles`   | `Partial<Record<SemanticRole, RoleStyle>>`       |
| `glyphs`  | `{ name?, glyphs?, spinner?, spinnerInterval? }` |
| `spacing` | `Partial<SpacingScale>`                          |
| `borders` | `Partial<Record<BorderStyleName, BorderSet>>`    |

Spacing has five fields:

| Field          | Default  | Rule                   |
| -------------- | -------- | ---------------------- |
| `unit`         | `2`      | Must be greater than 0 |
| `glyphGap`     | `1`      | At least 1             |
| `blockGap`     | `1`      | Not negative           |
| `maxLineWidth` | Infinity | At least 1             |
| `rightMargin`  | `1`      | Not negative           |

Theme validation throws `TypeError` or `RangeError` when a glyph is empty, a
fixed one-column glyph or border piece is not exactly one column wide, a
spinner has no frames or a frame is not one column wide, or a spacing value
breaks its rule.

## Glyphs and borders

Two complete glyph sets exist: `UNICODE_GLYPHS` and `ASCII_GLYPHS`. Each has a
name (`unicode` or `ascii`), a `glyphs` record, a `spinner` frame list and a
`spinnerInterval`. Glyph names are `info`, `ok`, `warn`, `error`, `step`,
`debug`, `rail`, `active`, `inactive`, `pointer`, `checkOn`, `checkOff`,
`ellipsis`, `group` and `hint`.

`resolveGlyphs(mode, context)` resolves a set from `auto`, `unicode` or `ascii`.
See [Modes](./modes.md#glyphs) for the automatic rules.

Border styles are `round`, `single`, `double`, `ascii` and `none`. Each border
set has nine one-column pieces: `tl`, `tr`, `bl`, `br`, `h`, `v`, `teeL`,
`teeR` and `cross`.

`glyphs` overrides accept a full or partial glyph record, a spinner frame list
and a spinner interval. The default of `createTheme` is the Unicode glyph set.
A reporter resolves its glyph set from its options and environment instead.

## Branding

`Branding` sets the product identity in one place.

```ts
import { createBrandTheme, resolveBranding } from '@triflarejs/libconsole';

const resolved = resolveBranding({ name: 'Orbit' });
// resolved.binary === 'orbit', resolved.packageName === 'Orbit'

const brandTheme = createBrandTheme({
  name: 'Orbit',
  packageName: '@example/orbit',
  version: '0.1.0',
  tagline: 'Ship the right build.',
  colors: {
    primary: '#3FC7B0',
    secondary: '#4FB3E8',
    success: '#46C487',
    warning: '#E3B341',
    danger: '#E56B6B',
  },
});
```

`Branding` fields: `name` (required), optional `binary`, `packageName`,
`version`, `tagline` and `colors`.

- `binary` defaults to the lowercased name with spaces replaced by dashes.
- `packageName` defaults to the name.
- Names and binary must not be empty.
- Brand colors accept a `#RRGGBB` string or a ready `ColorToken`.

Color mapping:

| Brand color | Theme tokens       |
| ----------- | ------------------ |
| `primary`   | `accent`, `prompt` |
| `secondary` | `info`, `step`     |
| `success`   | `ok`               |
| `warning`   | `warn`             |
| `danger`    | `error`            |

`createBrandTheme(branding, overrides?)` starts from the default theme, applies
the brand colors, then applies explicit `overrides`. Neutrals stay from the
base theme.

`resolveBranding(branding)` fills the defaults without building a theme.
`createCli` and `createReporter` accept `branding` and use this resolution.

## Color depth helpers

`resolveColorDepth(stream, options?)` resolves `none`, `ansi16`, `ansi256` or
`truecolor` from an explicit color choice, environment variables, TTY state and
`stream.hasColors`. See [Modes](./modes.md#color-depth).
