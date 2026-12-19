---
title: API reference
description: Public exports of the package root, theme entry point and CLI entry point.
---

## Root entry point

`@triflarejs/libconsole`

### Values

| Export                | Description                                                         |
| --------------------- | ------------------------------------------------------------------- |
| `configure`           | Merge options into the singleton reporter, or reset with no options |
| `getMode`             | Current singleton mode                                              |
| `isInteractive`       | Whether the singleton reporter is interactive                       |
| `setMode`             | Set the singleton mode                                              |
| `NonInteractiveError` | Error thrown when a prompt or wizard needs a TTY                    |
| `theme`               | Default theme                                                       |
| `createTheme`         | Build a theme from overrides                                        |
| `createBrandTheme`    | Compile branding into a theme                                       |
| `resolveBranding`     | Fill branding defaults                                              |
| `style`               | Default style painter                                               |
| `sgr`                 | Build an SGR escape sequence                                        |
| `log`                 | Singleton logger                                                    |
| `createLogger`        | Build a logger for a context                                        |
| `diagnostic`          | Emit a diagnostic                                                   |
| `summary`             | Emit a summary                                                      |
| `loader`              | Create a loader on the singleton reporter                           |
| `spinner`             | Create a spinner on the singleton reporter                          |
| `box`                 | Build a box with default layout context                             |
| `table`               | Build a table with default layout context                           |
| `divider`             | Build a divider with default layout context                         |
| `prompt`              | Prompt API on the singleton reporter                                |
| `text`                | Text prompt on the singleton reporter                               |
| `password`            | Password prompt on the singleton reporter                           |
| `confirm`             | Confirm prompt on the singleton reporter                            |
| `select`              | Select prompt on the singleton reporter                             |
| `multiselect`         | Multiselect prompt on the singleton reporter                        |
| `CANCEL`              | Cancellation symbol                                                 |
| `isCancel`            | Check for the cancellation symbol                                   |
| `wizard`              | Wizard on the singleton reporter                                    |
| `createCli`           | Build a CLI                                                         |
| `defineCommand`       | Define a command                                                    |
| `CliError`            | CLI error with kind, code and exit code                             |
| `createReporter`      | Build an isolated reporter                                          |

### Types

`Attr`, `ColorDepth`, `LogLevel`, `OutputMode`, `SemanticRole`, `ColorToken`,
`GlyphSet`, `RoleStyle`, `SpacingScale`, `Theme`, `ThemeOverrides`,
`BrandColor`, `BrandColors`, `Branding`, `ResolvedBranding`, `Logger`,
`LogOptions`, `StepOptions`, `DiagnosticInput`, `DiagnosticLocation`,
`Severity`, `SummaryStats`, `Loader`, `LoaderLine`, `LoaderOptions`, `Spinner`,
`SpinnerOptions`, `PromptApi`, `SelectOption`, `TextPromptOptions`, `Wizard`,
`WizardEndOptions`, `WizardStartOptions`, `Cli`, `CliOptions`, `Command`,
`CommandContext`, `FlagSpec`, `Reporter`, `ReporterOptions`.

## Theme entry point

`@triflarejs/libconsole/theme`

### Values

| Export                             | Description                                      |
| ---------------------------------- | ------------------------------------------------ |
| `PALETTE`                          | Default color tokens                             |
| `ANSI16_CODES`                     | ANSI-16 foreground SGR codes                     |
| `hexToRgb`                         | Parse a `#RRGGBB` string                         |
| `createColorToken`                 | Build a token with all depth renderings          |
| `ROLES`                            | Default semantic role table                      |
| `UNICODE_GLYPHS`, `ASCII_GLYPHS`   | Complete glyph sets                              |
| `UNICODE_SPINNER`, `ASCII_SPINNER` | Spinner frame lists                              |
| `GLYPH_NAMES`                      | Glyph name list                                  |
| `resolveGlyphs`                    | Resolve a glyph set from options and environment |
| `BORDERS`                          | Border sets                                      |
| `resolveColorDepth`                | Resolve color depth                              |
| `SPACING`                          | Default spacing scale                            |
| `theme`                            | Default theme                                    |
| `createTheme`                      | Build a theme from overrides                     |
| `style`                            | Default style painter                            |
| `createStyle`                      | Build a style painter                            |
| `sgr`                              | Build an SGR escape sequence                     |

### Types

`Ansi16Name`, `ColorName`, `ColorToken`, `RoleStyle`, `BorderSet`,
`BorderStyleName`, `GlyphContext`, `GlyphMode`, `GlyphName`, `GlyphSet`,
`ColorDepthOptions`, `ColorStream`, `SpacingScale`, `Theme`, `ThemeOverrides`,
`StyleApi`, `StyleInput`, `StyleOptions`.

## CLI entry point

`@triflarejs/libconsole/cli`

### Values

| Export          | Description                                |
| --------------- | ------------------------------------------ |
| `defineCommand` | Define a command                           |
| `createCli`     | Build a CLI                                |
| `scanGlobals`   | Split global flags from argv               |
| `parseCommand`  | Parse tokens for a command                 |
| `CliError`      | CLI error type                             |
| `commandHelp`   | Help lines for a command                   |
| `formatHelp`    | Join help lines and add a trailing newline |
| `rootHelp`      | Help lines for the root command list       |
| `nearest`       | Find a close match for a misspelled name   |

### Types

`Cli`, `CliOptions`, `Command`, `CommandContext`, `CommandDefinition`,
`FlagSpec`, `FlagSpecMap`, `ArgSpecMap`, `ArgsOf`, `FlagsOf`, `FlagType`,
`BaseFlagSpec`, `BooleanFlagSpec`, `StringFlagSpec`, `NumberFlagSpec`,
`PositionalSpec`, `CliErrorKind`, `CliErrorOptions`, `ParseResult`,
`HelpContext`, `HelpRender`, `BrandColor`, `BrandColors`, `Branding`,
`ResolvedBranding`.

## Package metadata

`@triflarejs/libconsole/package.json` exports the package manifest.
