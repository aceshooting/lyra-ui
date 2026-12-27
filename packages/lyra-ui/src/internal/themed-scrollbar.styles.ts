import { css } from 'lit';

/** Theme the native scrollbar of a scrollport with automatic gutter allocation. */
export function themedScrollbar() {
  return css`
    scrollbar-width: var(--lr-theme-scrollbar-width, auto);
    scrollbar-gutter: var(--lr-theme-scrollbar-gutter, auto);
    scrollbar-color: var(--lr-theme-scrollbar-color, auto);
  `;
}
