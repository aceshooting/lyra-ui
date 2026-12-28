import { css } from 'lit';
import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { nativeSelectOption } from '../../../internal/native-control-surface.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { activeFill, disabledControl, focusRingInset, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';

export const mapPlaybackControlStyles = css`
  :host([playback-controls]) {
    display: flex;
    flex-direction: column;
  }
  :host([playback-controls]) [part='base'] {
    flex: 1 1 0%;
    min-block-size: 0;
  }
  [part='playback-controls'] {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    padding: var(--lr-space-xs) var(--lr-space-s);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
  }
  [part='playback-position'] {
    flex: 1 1 var(--lr-size-6rem);
    min-inline-size: var(--lr-size-6rem);
    max-inline-size: 100%;
    min-block-size: var(--lr-icon-button-size);
    margin: 0;
    accent-color: var(--lr-color-brand);
    cursor: pointer;
  }
  /* The UA draws the range from accent-color, so the pointer states move it. */
  [part='playback-position']:where(:not(:disabled)):hover {
    accent-color: ${hoverFill('var(--lr-color-brand)')};
  }
  [part='playback-position']:where(:not(:disabled)):active {
    accent-color: ${activeFill('var(--lr-color-brand)')};
  }
  [part='playback-time'] {
    font-size: var(--lr-font-size-xs);
    font-variant-numeric: tabular-nums;
    /* Clock digits read left to right in every direction, matching native media controls. */
    direction: ltr;
    unicode-bidi: isolate;
  }
  :is([part='playback-toggle'], [part='playback-follow-button'], [part='playback-rate']) {
    ${iconHitTarget}
    ${interactiveTransition}
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-button);
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    --_lr-map-playback-control-bg: var(--lr-color-surface);
    background: var(--_lr-map-playback-control-bg);
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  [part='playback-toggle'] {
    display: inline-flex;
    ${iconCentring}
  }
  :is([part='playback-toggle'], [part='playback-follow-button'], [part='playback-rate']):where(:not(:disabled):hover) {
    background: ${hoverFill('var(--_lr-map-playback-control-bg)')};
  }
  :is([part='playback-toggle'], [part='playback-follow-button'], [part='playback-rate']):where(:not(:disabled):active) {
    background: ${activeFill('var(--_lr-map-playback-control-bg)')};
  }
  [part='playback-follow-button']:where([aria-pressed='true']) {
    --_lr-map-playback-control-bg: var(--lr-color-brand-quiet);
    border-color: var(--lr-color-brand);
    color: var(--lr-color-brand);
  }
  :is([part='playback-toggle'], [part='playback-follow-button'], [part='playback-rate'], [part='playback-position']):focus-visible {
    ${focusRingInset}
  }
  :is([part='playback-toggle'], [part='playback-follow-button'], [part='playback-rate'], [part='playback-position']):where(:disabled) {
    ${disabledControl}
  }
  /* Forced colors replace the hover and press fills and the pressed follow tint with the system
     palette; an outline marks the pointer and Highlight marks the pressed follow state. */
  @media (forced-colors: active) {
    :is([part='playback-toggle'], [part='playback-follow-button'], [part='playback-rate']):where(:not(:disabled):not(:focus-visible)):is(:hover, :active) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
  ${forcedColorsPart("[part='playback-follow-button'][aria-pressed='true']:where(:not(:disabled))", { insetFocus: true })}
  @media (forced-colors: active) {
    [part='playback-follow-button'][aria-pressed='true']:disabled {
      background: Canvas;
      color: GrayText;
      border-color: GrayText;
      opacity: 1;
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
  ${nativeSelectOption("[part='playback-rate']")}
`;
