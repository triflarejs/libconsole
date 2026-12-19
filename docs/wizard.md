---
title: Wizard
description: Guided blocks with opening and closing bookends and an ambient rail.
---

A wizard renders a guided block. It writes an opening bookend, opens a rail, and
writes a closing bookend. The wizard does not render child content. The renderer
prefixes every line in between (prompts, logs, boxes, loaders) with the rail.

```ts
import { isCancel, log, prompt, wizard } from '@triflarejs/libconsole';

wizard.start({ title: 'Configure deployment', subtitle: 'Step 1 of 3' });

const target = await prompt.select({
  message: 'Deploy to',
  options: [
    { value: 'production', label: 'production' },
    { value: 'staging', label: 'staging' },
  ],
});

log.info(`Selected ${isCancel(target) ? 'nothing' : target}`);
wizard.end({ message: 'Ready to deploy', status: 'success' });
```

## API

| Member                    | Description                                            |
| ------------------------- | ------------------------------------------------------ |
| `state`                   | `idle`, `active`, `ended` or `cancelled`               |
| `title`                   | Current title, or `undefined` when idle                |
| `start(options \| title)` | Opens a block. Options: `title`, optional `subtitle`   |
| `end(options?)`           | Closes an active block. Options: `message?`, `status?` |
| `cancel(message?)`        | Cancels an active block                                |

`end` status is `success` (default), `failure` or `neutral`. Without a message,
`end` uses the title. Without a message, `cancel` uses `Cancelled`.

Calling `start` while a block is active ends the current block as `neutral`
first. Calls to `end` and `cancel` while no block is active do nothing.

## Bookends and rail

| Event         | Glyph          | Role     |
| ------------- | -------------- | -------- |
| `start`       | `◇` (inactive) | `accent` |
| `end` ok      | `◆` (active)   | `ok`     |
| `end` fail    | error glyph    | `error`  |
| `end` neutral | `◇` (inactive) | `muted`  |
| `cancel`      | error glyph    | `muted`  |

- The title is written before the rail opens, so the bookend is not prefixed.
- The rail is closed before the closing line, so the closing bookend is not
  prefixed.
- In `guided` mode a blank line separates wizard blocks.
- A `subtitle` prints on the next line at the bookend's text column. The active
  rail prefixes it.
- Each activity line between `start` and `end` is prefixed with the rail glyph.
  A blank line inside the block gets a bare rail glyph.

## Modes

- `json` and `server` forbid prompting. `start` throws `NonInteractiveError`
  with the title as the prompt name.
- `quiet` has no chrome, so no bookends or rail are written. State still
  changes.
- `compact` and `guided` render the full block.

The module export `wizard` is bound to the process-wide reporter. Use
`reporter.wizard` for an isolated reporter.
