import type { Attr, SemanticRole } from '../core/types.ts';

import type { ColorName } from './palette.ts';

export interface RoleStyle {
  readonly color: ColorName;
  readonly attrs?: readonly Attr[];
}

function role(color: ColorName, attrs?: readonly Attr[]): RoleStyle {
  return Object.freeze(attrs === undefined ? { color } : { color, attrs: Object.freeze([...attrs]) });
}

// Roles are the only sanctioned way to color text (spec §2.2): components name meaning, never a code.
export const ROLES: Readonly<Record<SemanticRole, RoleStyle>> = Object.freeze({
  text: role('ink'),
  muted: role('muted'),
  faint: role('faint'),
  rail: role('rail'),
  border: role('border'),
  accent: role('accent'),
  info: role('info'),
  ok: role('ok'),
  warn: role('warn'),
  error: role('error', ['bold']),
  step: role('step'),
  debug: role('debug', ['dim']),
  code: role('code'),
  prompt: role('prompt', ['bold']),
});
