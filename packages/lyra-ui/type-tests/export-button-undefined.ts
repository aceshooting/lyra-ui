import type { LyraExportButton } from '../src/components/lr-export-button.js';

/** Under `exactOptionalPropertyTypes` only a required property with `undefined` in its type can be cleared by a write. */
type Clearable<Key extends keyof LyraExportButton> =
  object extends Pick<LyraExportButton, Key> ? false : undefined extends LyraExportButton[Key] ? true : false;

const clearable: { size: Clearable<'size'>; appearance: Clearable<'appearance'> } = { size: true, appearance: true };
void clearable;
