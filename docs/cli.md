---
title: CLI
description: Define commands, parse flags and arguments, render help, and map errors to exit codes.
---

The CLI layer builds on the same mode, diagnostics, prompts and layout surfaces.

```ts
import { createCli, defineCommand } from '@triflarejs/libconsole';

const build = defineCommand({
  name: 'build',
  aliases: ['b'],
  description: 'Build the project',
  args: {
    entry: { description: 'Entry file', default: 'src/index.ts' },
  },
  flags: {
    out: { type: 'string', alias: 'o', description: 'Output directory', default: 'dist' },
    target: {
      type: 'string',
      description: 'Build target',
      choices: ['es2020', 'es2022'],
      default: 'es2022',
    },
    minify: { type: 'boolean', alias: 'm', description: 'Minify output', default: false },
    jobs: { type: 'number', alias: 'j', description: 'Parallel workers', default: 4 },
    define: { type: 'string', multiple: true, description: 'Define a compile-time constant' },
  },
  examples: ['libconsole build src/main.ts --out lib'],
  run({ flags, args, log }) {
    log.info(`Building ${String(args.entry)} with ${String(flags.jobs)} jobs`);
    return 0;
  },
});

const cli = createCli({
  name: 'libconsole',
  version: '1.0.0',
  description: 'Build tools for Triflare projects',
  commands: [build],
});

process.exitCode = await cli.run();
```

## `defineCommand(definition)`

| Field         | Type                                                 | Description                        |
| ------------- | ---------------------------------------------------- | ---------------------------------- |
| `name`        | `string`                                             | Required. Non-empty command name   |
| `aliases`     | `readonly string[]`                                  | Alternate names                    |
| `description` | `string`                                             | Shown in help                      |
| `usage`       | `string`                                             | Overrides the generated usage line |
| `examples`    | `readonly string[]`                                  | Shown in command help              |
| `flags`       | `FlagSpecMap`                                        | Named options                      |
| `args`        | `ArgSpecMap`                                         | Positional arguments               |
| `hidden`      | `boolean`                                            | Hides the command from root help   |
| `run`         | `(ctx) => void \| number \| Promise<void \| number>` | Command handler                    |

The returned command is frozen. Flag and argument types are inferred from the
definition:

- A flag with `required: true` or a `default` is a required property on
  `ctx.flags`. Other flags are optional.
- `multiple: true` makes the flag value an array.
- A string flag with `choices` narrows to the union of the choices.
- An argument with `required: true` or a `default` is a required property on
  `ctx.args`. A variadic argument is an array.
- A number flag or argument is typed as `number` and parsed at runtime.

### Flag specs

All flags accept `type`, optional `alias`, `description`, `required`,
`multiple` and `hidden`. `alias` is one character and must not be `h` or `v`,
which are reserved for `--help` and `--version`.

| Type      | Extra fields                                       | Runtime validation                    |
| --------- | -------------------------------------------------- | ------------------------------------- |
| `string`  | `default?: string`, `choices?: readonly string[]`  | Choices checked on assignment         |
| `boolean` | `default?: boolean`, `negatable?: boolean`         | `--no-name` accepted when `negatable` |
| `number`  | `default?: number`, `min?: number`, `max?: number` | Must be a finite number inside range  |

### Argument specs

Each key in `args` accepts optional `type` (`string`, default, or `number`),
`description`, `required`, `variadic` and `default`.

- An argument is required unless it has a `default` or sets `required: false`.
- A `variadic` argument must be declared last and collects all remaining
  positional tokens.
- A numeric argument that is not a finite number throws `E_INVALID_NUMBER`.

### Command context

| Field         | Description                                                   |
| ------------- | ------------------------------------------------------------- |
| `name`        | Command name                                                  |
| `argv`        | The argument list passed to `run`                             |
| `flags`       | Typed parsed flags                                            |
| `args`        | Typed parsed arguments                                        |
| `raw`         | Merged raw flags and arguments                                |
| `mode`        | Resolved output mode                                          |
| `interactive` | Whether the reporter is interactive                           |
| `cwd`         | Working directory from `createCli` options or `process.cwd()` |
| `signal`      | `AbortSignal` for the command                                 |
| `log`         | Logger                                                        |
| `diagnostic`  | Diagnostic function                                           |
| `summary`     | Summary function                                              |
| `prompt`      | Prompt API                                                    |
| `wizard`      | Wizard                                                        |
| `loader`      | Loader factory                                                |
| `spinner`     | Spinner factory                                               |
| `box`         | Box builder using the reporter context                        |
| `table`       | Table builder using the reporter context                      |
| `divider`     | Divider builder using the reporter context                    |

## `createCli(options)`

| Option           | Type                    | Description                                                                      |
| ---------------- | ----------------------- | -------------------------------------------------------------------------------- |
| `commands`       | `readonly Command[]`    | Required                                                                         |
| `name`           | `string`                | Default: `branding.binary`                                                       |
| `version`        | `string`                | Default: `branding.version`. One of the two is required                          |
| `description`    | `string`                | Default: `branding.tagline`                                                      |
| `branding`       | `Branding`              | Identity defaults                                                                |
| `defaultCommand` | `string`                | Command used when argv has no command name                                       |
| `footer`         | `string`                | Text after the global options in root help                                       |
| `packageName`    | `string`                | Root help header. Default: `branding.packageName`, then `@triflarejs/libconsole` |
| `mode`           | `OutputMode`            | Explicit output mode                                                             |
| `color`          | `boolean \| ColorDepth` | Explicit color behavior                                                          |
| `stdout`         | `WritableLike`          | Default `process.stdout`                                                         |
| `stderr`         | `WritableLike`          | Default `process.stderr`                                                         |
| `cwd`            | `string`                | Default `process.cwd()`                                                          |

`createCli` validates command names, aliases, flag aliases and variadic
position. Duplicate names, aliases and arguments throw `TypeError`. A name or
version that cannot be resolved throws `TypeError`.

The returned `Cli` has `name`, `version`, `commands`, `run(argv?)` and
`parse(argv)`.

- `run(argv?)` executes the selected command and returns an exit code. It
  writes help or version output as needed, catches command errors, cancels an
  active wizard, flushes output and sets `process.exitCode`.
- `parse(argv)` resolves `--help`, `--version` and the command without running
  it. It returns one of:
  - `{ kind: 'command', command, flags, args, rest, raw }`
  - `{ kind: 'help', command? }`
  - `{ kind: 'version' }`
  - `{ kind: 'error', error: CliError }`

### Global flags

| Flag              | Effect                                   |
| ----------------- | ---------------------------------------- |
| `-h`, `--help`    | Root help, or help for the named command |
| `-v`, `--version` | Prints the version                       |
| `--json`          | Runs in `json` mode                      |
| `--quiet`         | Runs in `quiet` mode                     |
| `--no-color`      | Disables color for this run              |
| `--verbose`       | Enables debug output and stack traces    |

A bare `--` ends global flag scanning. Everything after it is positional.
Global flags are not recognized after `--`.

### Flag syntax

- Long flags: `--name value`, `--name=value`, `--flag` for booleans.
- Boolean negation: `--no-name` when `negatable: true`.
- Short flags: `-o value`, `-o=value` is rejected, attached values such as
  `-oout` are accepted, and boolean short flags can be grouped as `-abc`.
- A lone `-` and tokens such as `-5` are positionals or values, not flags.
- A token after a flag is its value unless it looks like another flag. Negative
  numbers are accepted as values.

## Exit codes

| Code  | Meaning                                                      |
| ----- | ------------------------------------------------------------ |
| `0`   | Success, or a handler that returns nothing or `0`            |
| `1`   | Runtime error, internal error, or a handler that returns `1` |
| `2`   | Usage error, or a handler that returns `2`                   |
| `130` | Cancellation or interrupt                                    |

A handler that returns any other number produces an `E_EXIT_CODE` warning and
uses exit code `1`. A `NonInteractiveError` produces a warning diagnostic and
exit code `2`. A `CliError` with kind `cancelled` or exit code `130` prints the
cancellation line and exits `130`. Unhandled command errors produce an `E_INTERNAL`
diagnostic and exit code `1`. With `--verbose`, the stack is added as a note.

## `CliError`

`CliError` extends `Error` with `kind`, `code`, `exitCode`, `hint` and
`details`.

| Kind        | Exit code | Default code  |
| ----------- | --------- | ------------- |
| `usage`     | `2`       | `E_USAGE`     |
| `runtime`   | `1`       | `E_RUNTIME`   |
| `cancelled` | `130`     | `E_CANCELLED` |
| `internal`  | `1`       | `E_INTERNAL`  |

Constructors:

```ts
import { CliError } from '@triflarejs/libconsole';

throw CliError.usage('Missing value for "--out"', {
  code: 'E_MISSING_VALUE',
  hint: 'Pass a path after --out.',
});
```

Static helpers are `CliError.usage`, `CliError.runtime`,
`CliError.cancelled` and `CliError.internal`. The constructor also accepts
`details`, `cause`, `code` and `hint`.

### Parse error codes

| Code                 | Cause                                           |
| -------------------- | ----------------------------------------------- |
| `E_UNKNOWN_COMMAND`  | First positional is not a known command         |
| `E_UNKNOWN_FLAG`     | Unknown long or short flag                      |
| `E_INVALID_NUMBER`   | Number flag or argument is not finite           |
| `E_INVALID_CHOICE`   | String flag value is not in `choices`           |
| `E_OUT_OF_RANGE`     | Number flag value is below `min` or above `max` |
| `E_MISSING_VALUE`    | A value-taking flag has no value                |
| `E_UNEXPECTED_VALUE` | A boolean flag received an inline value         |
| `E_BAD_SHORT_VALUE`  | A short flag used `=` for its value             |
| `E_MISSING_REQUIRED` | A required flag or argument is absent           |
| `E_UNEXPECTED_ARG`   | Extra positional argument remains               |
| `E_EXIT_CODE`        | Handler returned a number other than 0/1/2/130  |
| `E_INTERNAL`         | Unhandled error inside a command                |

Unknown commands and flags include a `Did you mean ...?` hint when the nearest
candidate is close enough. The suggestion helper is exported as `nearest`.

## Help and parser exports

The `@triflarejs/libconsole/cli` subpath exports:

- `defineCommand`, `createCli`, `scanGlobals`
- `parseCommand(argv, command)`: pure parse of the tokens after a command
- `CliError`
- `rootHelp(context, commands)`, `commandHelp(context, command)`,
  `formatHelp(lines)`
- `nearest(input, candidates)`
- Types: `Cli`, `CliOptions`, `Command`, `CommandContext`, `FlagSpec`,
  `FlagSpecMap`, `ArgSpecMap`, `ArgsOf`, `FlagsOf`, `CliErrorKind`,
  `CliErrorOptions`, `ParseResult`, `HelpContext`, `HelpRender` and the flag and
  argument spec types.

`rootHelp` and `commandHelp` return an array of lines. `formatHelp` joins lines
with a trailing newline. When `HelpContext.render` is omitted, help is plain
text with default spacing, so the functions work without a terminal or theme.
