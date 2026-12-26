import { css } from 'lit';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { nativeSelectChevron, nativeSelectReset } from '../../../internal/data-search-chrome.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { formControlTouchFontFloor } from '../../../internal/form-control/touch-font-floor.styles.js';
import { activeTint, focusRingOffset } from '../../../internal/interactive-control.styles.js';

/**
 * Pager and page-size selector styles for `<lr-data-grid>`, adopted on demand only when
 * `paginate` is enabled.
 */
export const dataGridPagerStyles = css`
  :where([part="page-size"]) {
    transition: var(--lr-transition-interactive);
  }
  [part="pager"] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--lr-space-xs);
    padding: var(--lr-space-s);
    border-block-start: var(--_lr-dg-border);
  }
  .page-size-wrapper {
    position: relative;
    display: inline-flex;
    align-items: center;
  }
  [part="page-size"] {
    min-block-size: var(--lr-icon-button-size);
    padding-inline: var(--lr-space-s) var(--lr-space-l);
    border: var(--_lr-dg-border-w) solid var(--_lr-dg-border-color);
    border-radius: var(--_lr-dg-radius);
    background: var(--_lr-dg-bg);
    color: var(--_lr-dg-text);
    font: inherit;
    ${nativeSelectReset}
  }
  [part="page-size"] option {
    background: var(--_lr-dg-bg);
    color: var(--_lr-dg-text);
  }
  [part="page-size"]:hover {
    border-color: var(--_lr-dg-accent);
    background: var(--_lr-data-grid-control-hover-fill);
  }
  [part="page-size"]:active {
    border-color: var(--_lr-dg-accent);
    background: var(
      --lr-data-grid-page-size-active-bg,
      ${activeTint('var(--_lr-dg-accent)')}
    );
  }
  [part="page-size"]:focus-visible {
    outline: var(--_lr-dg-focus);
    ${focusRingOffset}
  }
  .page-size-chevron {
    ${nativeSelectChevron}
  }
  .page-size-chevron svg {
    transform: rotate(90deg);
  }
  @container ${compactContainerQuery} {
    [part="pager"] {
      justify-content: center;
    }
  }
  ${forcedColorsInteractiveOutline('[part="page-size"]')}
  ${formControlTouchFontFloor(css`[part="page-size"]`)}
`;
