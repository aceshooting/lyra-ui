import { css } from 'lit';
import { iconHitTarget } from '../../internal/interactive-control.styles.js';

/** The box of a one-line disclosure row, the same for a tool call, a reasoning panel and an activity
 *  entry, so that a stream mixing them lines up. */
export const activityRow = css`
  flex-wrap: wrap;
  gap: var(--lr-space-xs);
  padding: var(--lr-space-s) var(--lr-space-m);
  ${iconHitTarget}
  font-size: var(--lr-font-size-md-sm);
  font-weight: var(--lr-font-weight-semibold);
`;
