---
title: Prompts
description: Interactive text, password, confirm, select and multiselect prompts.
---

Prompts read keys in raw mode from a TTY. They restore raw mode and release
stdin when they finish.

```ts
import { prompt } from '@triflarejs/libconsole';

const name = await prompt.text('Project name', { required: true });
const secret = await prompt.password('API token');
const deploy = await prompt.confirm('Deploy now?', { initial: false });
```

## Non-interactive behavior

Prompts throw `NonInteractiveError` when any of these is true:

- The mode is `json` or `server`.
- `CI` is set to a value other than `""` or `"false"`.
- The input stream is not a TTY.

`NonInteractiveError` has `code: 'ERR_NON_INTERACTIVE'` and a `prompt` field
with the prompt message. `quiet` mode still prompts on a TTY, but a cancelled
prompt prints nothing.

## Cancellation

Ctrl+C, Escape and end-of-input cancel a prompt. A cancelled prompt returns the
`CANCEL` symbol instead of a value. Use `isCancel` to check it.

```ts
import { isCancel, prompt } from '@triflarejs/libconsole';

const answer = await prompt.text('Project name');
if (isCancel(answer)) {
  // The prompt already rendered its cancellation line on a terminal.
  return;
}
```

The prompt renders `✕ Cancelled` on a terminal. In quiet mode it renders
nothing. A cancelled `select`, `multiselect`, `text` or `password` prompt exits
raw mode and cleans up input listeners.

## Text and password

```ts
const value = await prompt.text({
  message: 'Output directory',
  initial: 'dist',
  placeholder: 'dist',
  hint: 'Relative to the project root',
  default: 'dist',
  required: 'An output directory is required',
  validate: (input) => (input.includes(' ') ? 'No spaces allowed' : true),
});
```

`prompt.text(options | message)` and `prompt.password(options | message)`
accept these options:

| Option        | Type                | Description                                                 |
| ------------- | ------------------- | ----------------------------------------------------------- |
| `message`     | `string`            | Prompt question                                             |
| `hint`        | `string`            | Muted hint under the answer                                 |
| `validate`    | `Validate<string>`  | Returns `true` or an error string, sync or async            |
| `stream`      | `{ input, output }` | Custom input and output streams                             |
| `placeholder` | `string`            | Muted text shown while the value is empty                   |
| `initial`     | `string`            | Starting value                                              |
| `default`     | `string`            | Used when the user submits an empty value                   |
| `required`    | `boolean \| string` | `true` uses the default message; a string is the error text |
| `mask`        | `string`            | Character repeated per code point. Password defaults to `•` |

Keys: Enter submits, Backspace and Delete edit, Left and Right move, Home and
End jump, Ctrl+A and Ctrl+E jump, Ctrl+U clears. Ctrl+C and Escape cancel. Tab
and unknown keys are ignored. While async validation runs, edit keys are
ignored and a spinner frame shows on the marker.

## Confirm

```ts
const proceed = await prompt.confirm({
  message: 'Deploy to production?',
  initial: false,
  active: 'yes',
  inactive: 'no',
});
```

`prompt.confirm(options | message)` accepts `message`, `initial` (default
`false`), `hint`, `active` (default `yes`), `inactive` (default `no`) and
`stream`. Press `y` or `n` to answer immediately. Enter returns `initial`. The
question shows `(Y/n)` or `(y/N)` based on the initial value.

## Select

```ts
const target = await prompt.select({
  message: 'Deploy to',
  options: [
    { value: 'production', label: 'production', hint: 'live cluster' },
    { value: 'staging', label: 'staging', hint: 'preview cluster' },
    { value: 'legacy', label: 'legacy', disabled: 'decommissioned' },
  ],
  maxItems: 5,
  hint: 'Choose one target',
});

if (!isCancel(target)) {
  console.log(target);
}
```

`prompt.select(options)` returns the selected option's `value`, never its
index. Options:

| Option     | Type                | Description                                         |
| ---------- | ------------------- | --------------------------------------------------- |
| `message`  | `string`            | Prompt question                                     |
| `options`  | `SelectOption<T>[]` | Non-empty list; at least one option must be enabled |
| `initial`  | `T`                 | Defaults to the first enabled option                |
| `maxItems` | `number`            | Visible rows, default `7`, minimum `3`              |
| `hint`     | `string`            | Legend under the list                               |
| `validate` | `Validate<T>`       | Runs on Enter; an error keeps the prompt open       |
| `stream`   | `{ input, output }` | Custom input and output streams                     |

Each option has `value`, `label`, optional `hint` and optional `disabled`
(`true` or a reason string). Up and Down (also `j` and `k`) wrap and skip
disabled options. Disabled options render muted and show their reason. Enter
resolves the value. A disabled selection shows an error instead of closing.

## Multiselect

```ts
const features = await prompt.multiselect({
  message: 'Enable features',
  options: [
    { value: 'lint', label: 'Lint' },
    { value: 'test', label: 'Test' },
    { value: 'docs', label: 'Docs' },
  ],
  initial: ['lint'],
  required: true,
  max: 2,
});
```

`prompt.multiselect(options)` returns values in option order. It uses the same
option fields as `select`, with these differences:

| Option     | Type                     | Description                                           |
| ---------- | ------------------------ | ----------------------------------------------------- |
| `initial`  | `readonly T[]`           | Initially selected values                             |
| `required` | `boolean`                | Requires at least one selected option on submit       |
| `min`      | `number`                 | Minimum selected count on submit                      |
| `max`      | `number`                 | Maximum selected count, enforced on toggle and submit |
| `validate` | `Validate<readonly T[]>` | Receives values in option order                       |

Space toggles the highlighted option. `a` toggles every enabled option. Enter
submits. If validation fails, the error shows and the prompt stays open.

## Validation

`validate` receives the candidate value and returns `true` or an error string.
It can be async:

```ts
const name = await prompt.text({
  message: 'Package name',
  validate: async (value) => {
    return value.length >= 3 ? true : 'Use at least 3 characters';
  },
});
```

A cancellation wins the race against a pending validator. A late result writes
nothing.

## Custom streams

Every prompt accepts `stream: { input, output }`. This is useful for tests and
embedded terminals. The input needs `isTTY`, `on`, `removeListener` and
optionally `setRawMode`, `pause`, `resume` and `listenerCount`.
