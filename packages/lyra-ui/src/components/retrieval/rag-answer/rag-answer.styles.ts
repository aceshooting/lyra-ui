import { css } from 'lit';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { containerHost, limitNote, wrapGuard } from '../../../internal/layout-fragments.styles.js';
export const styles = css`
  :host { ${containerHost} }
  [part='base'] { display: flex; flex-direction: column; gap: var(--lr-space-m); min-inline-size: 0; }
  [part='answer'] { min-inline-size: 0; }
  [part='citations'], [part='sources'] { display: flex; flex-direction: column; gap: var(--lr-space-xs); min-inline-size: 0; }
  [part='section-heading'] { ${wrapGuard} margin: 0; color: var(--lr-color-text-quiet); font-size: var(--lr-font-size-sm); font-weight: var(--lr-font-weight-semibold); }
  [part='citation-list'] { display: flex; flex-wrap: wrap; gap: var(--lr-space-2xs); align-items: center; }
  [part='limit'] { ${limitNote} }
  [part='error'] { ${wrapGuard} color: var(--lr-color-danger); }
  [part='retry'] { align-self: flex-start; }
  @container ${compactContainerQuery} { [part='base'] { gap: var(--lr-space-s); } }
`;
