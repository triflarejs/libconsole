// Prompts: the keypress decoder, cancellation sentinel and the interactive API (spec §3.6).
import type { Cancel } from './cancel.ts';
import type { ConfirmPromptOptions } from './confirm.ts';
import { prompt as defaultPrompt } from './prompt.ts';
import type { MultiSelectPromptOptions, SelectPromptOptions } from './select.ts';
import type { TextPromptOptions } from './text.ts';

export { CANCEL, isCancel } from './cancel.ts';
export type { Cancel } from './cancel.ts';

export { isCancelKey, KeypressDecoder } from './keys.ts';
export type { KeyEvent, KeyName } from './keys.ts';

export { createPrompt, prompt } from './prompt.ts';
export type { PromptApi, PromptContext } from './prompt.ts';
export type { ConfirmPromptOptions } from './confirm.ts';
export type { MultiSelectPromptOptions, SelectOption, SelectPromptOptions } from './select.ts';
export type { TextPromptOptions } from './text.ts';

// Convenience functions bound to the default reporter.
export function text(options: TextPromptOptions | string): Promise<string | Cancel> {
  return defaultPrompt.text(options);
}

export function password(options: TextPromptOptions | string): Promise<string | Cancel> {
  return defaultPrompt.password(options);
}

export function confirm(options: ConfirmPromptOptions | string): Promise<boolean | Cancel> {
  return defaultPrompt.confirm(options);
}

export function select<T>(options: SelectPromptOptions<T>): Promise<T | Cancel> {
  return defaultPrompt.select(options);
}

export function multiselect<T>(options: MultiSelectPromptOptions<T>): Promise<T[] | Cancel> {
  return defaultPrompt.multiselect(options);
}
export type { ReadableLike, PromptStream } from './session.ts';
export type { Validate } from './types.ts';
