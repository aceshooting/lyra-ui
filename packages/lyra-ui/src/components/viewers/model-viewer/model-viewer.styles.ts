import { css } from 'lit';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { viewerFillStyles } from '../../../internal/viewer-fill.styles.js';
import { mediumContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { activeFill, focusRingOffsetInward, focusRingShorthand, focusRingShorthandInset, focusRingShorthandOutline } from '../../../internal/interactive-control.styles.js';
import { inlineSizeContainer } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
  }
  [part='base'] {
    ${inlineSizeContainer}
    color: var(--lr-color-text);
    background: var(--lr-color-surface);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    overflow: hidden;
  }
  /* no-hover-state: a programmatic focus-repair target only (tabindex -1), not a pointer target;
     the ring sits inside the clipped frame. */
  [part='base']:focus-visible {
    ${focusRingShorthandInset}
  }
  [part='viewport'] {
    position: relative;
    block-size: var(--lr-model-viewer-height, var(--lr-size-20rem));
    ${focusRingOffsetInward}
  }
  [part='viewport']:where([data-ready]) {
    cursor: grab;
  }
  [part='viewport'] canvas {
    display: block;
    inline-size: 100%;
    block-size: 100%;
  }
  [part='viewport']:not([data-ready]) canvas {
    visibility: hidden;
  }
  [part='viewport']:where([data-ready]):hover {
    outline: var(--lr-border-width-thin) solid var(--lr-color-border);
  }
  [part='viewport']:where([data-ready]):active {
    cursor: grabbing;
  }
  [part='viewport']:focus-visible {
    ${focusRingShorthandOutline}
  }
  [part='toolbar'] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-xs);
    padding: var(--lr-space-s);
  }
  [part='control'],
  [part='download'] {
    /* Resolved on the action itself so a ::part(control) or ::part(download) token override
       reaches it; the press fill mixes from the hover fill it follows. */
    --_lr-model-viewer-control-fill: var(--lr-model-viewer-action-bg, var(--lr-color-surface));
    --_lr-model-viewer-control-hover-fill: var(--lr-model-viewer-action-hover-bg, var(--lr-color-surface-raised));
    --_lr-model-viewer-control-active-fill: var(--lr-model-viewer-action-active-bg, ${activeFill('var(--_lr-model-viewer-control-hover-fill)')});
    box-sizing: border-box;
    font: inherit;
    color: var(--lr-color-text);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: var(--lr-icon-button-size);
    padding: var(--lr-space-xs) var(--lr-space-s);
    background: var(--_lr-model-viewer-control-fill);
    cursor: pointer;
    text-decoration: none;
    transition: var(--lr-transition-interactive);
  }
  [part='download'] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  [part='control']:where(:not(:disabled)):hover,
  [part='download']:hover {
    background: var(--_lr-model-viewer-control-hover-fill);
  }
  [part='control']:where(:not(:disabled)):active,
  [part='download']:active {
    background: var(--_lr-model-viewer-control-active-fill);
  }
  [part='control']:focus-visible,
  [part='download']:focus-visible {
    ${focusRingShorthand}
  }
  [part='control']:disabled {
    cursor: default;
    opacity: var(--lr-opacity-disabled);
  }
  [part='alternative'],
  [part='instructions'],
  [part='status'],
  [part='error'] {
    margin: 0;
    padding: var(--lr-space-s);
    overflow-wrap: anywhere;
    font-size: var(--lr-font-size-sm);
  }
  [part='error'] {
    color: var(--lr-color-danger);
  }
  [part='footer'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-s);
    padding: var(--lr-space-s);
  }
  [hidden] {
    display: none !important;
  }
  @container ${mediumContainerQuery} {
    [part='toolbar'] > [part='control'] {
      flex: 1 1 auto;
    }
  }
  ${viewerFillStyles('[part="viewport"]')}
  ${forcedColorsInteractiveOutline("[part='control']:not(:disabled), [part='download'], [part='viewport'][data-ready]")}
  @media (forced-colors: active) {
    [part='control']:disabled {
      opacity: 1;
      color: GrayText;
      border-color: GrayText;
    }
  }
`;
