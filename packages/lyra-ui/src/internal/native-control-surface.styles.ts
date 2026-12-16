import { css, unsafeCSS, type CSSResult } from 'lit';

/** Shared native field surface. */
export const nativeControlSurface = css`
  border: var(--lr-border-width-thin) solid var(--lr-color-border);
  background: var(--lr-color-surface);
  color: var(--lr-color-text);
  font: inherit;
`;

/**
 * Surface and text colours for the option list of a native `<select>`. The popup paints outside the
 * control, and engines do not pass it the control's themed colours, so a dark scope would otherwise
 * show the platform's light list. `select` is an author-controlled selector; interpolate the result
 * at the top level of a stylesheet.
 */
export function nativeSelectOption(select: string): CSSResult {
  return unsafeCSS(`:is(${select}) :is(option, optgroup) { background: var(--lr-color-surface); color: var(--lr-color-text); }`);
}
