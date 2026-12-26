import { css, unsafeCSS, type CSSResult } from 'lit';

/**
 * Unconditionally suppresses native WebKit search input chrome (`::-webkit-search-cancel-button`
 * and `::-webkit-search-decoration`) across one or more comma-separated selectors so themed clear
 * buttons own the control surface consistently across engines.
 */
export function webkitSearchInputReset(selectorList: string): CSSResult {
  const expanded = selectorList
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .flatMap((selector) => [
      `${selector}::-webkit-search-cancel-button`,
      `${selector}::-webkit-search-decoration`,
    ])
    .join(',\n');
  return css`
    ${unsafeCSS(expanded)} {
      appearance: none;
      -webkit-appearance: none;
      display: none;
    }
  `;
}

/** Shared structural declarations for themed search/filter clear icon buttons. */
export const searchClearChrome = css`
  flex: 0 0 auto;
  display: inline-flex;
  border: 0;
  background: transparent;
  cursor: pointer;
  padding: var(--lr-space-xs);
  transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
`;

/** Resets native `<select>` appearance so a themed chevron overlay owns the disclosure glyph. */
export const nativeSelectReset = css`
  appearance: none;
  -webkit-appearance: none;
  cursor: pointer;
`;

/** Positioned SVG chevron wrapper aligned to the inline-end edge of a reset native `<select>`. */
export const nativeSelectChevron = css`
  position: absolute;
  inset-inline-end: var(--lr-space-xs);
  display: inline-flex;
  color: var(--lr-color-text-quiet);
  line-height: var(--lr-line-height-none);
  pointer-events: none;
`;
