import { css } from 'lit';
import { forcedColorsInteractiveOutline } from './forced-colors.styles.js';
import { activeFillTowardText, disabledControl, focusRing, hoverFillTowardText, iconHitTarget } from './interactive-control.styles.js';

/** Styles of `renderLoadNotice()`: the message beside a quiet bordered action. */
export const loadNoticeStyles = css`
  .load-notice {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--lr-space-s);
    min-inline-size: 0;
    margin-block-start: var(--lr-space-s);
  }
  [part='load-error'] {
    margin: 0;
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
  [part='load-retry'] {
    ${iconHitTarget}
    max-inline-size: 100%;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-button);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    overflow-wrap: anywhere;
    cursor: pointer;
    transition: var(--lr-transition-interactive);
  }
  [part='load-retry']:where(:hover:not(:disabled)) {
    background: ${hoverFillTowardText('var(--lr-color-surface)')};
  }
  [part='load-retry']:where(:active:not(:disabled)) {
    background: ${activeFillTowardText('var(--lr-color-surface)')};
  }
  [part='load-retry']:focus-visible {
    ${focusRing}
  }
  [part='load-retry']:where(:disabled) {
    ${disabledControl}
  }
  ${forcedColorsInteractiveOutline("[part='load-retry']")}
`;
