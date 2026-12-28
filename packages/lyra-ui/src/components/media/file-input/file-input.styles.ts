import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { activeFill, disabledControl, focusRingShorthand, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import { dropzoneSizeLadder, dropzoneVerdictForcedColors } from '../../../internal/dropzone.styles.js';
import {
  formControlLabelDisplay,
  formControlLabelTypography,
  formControlFocusHalo,
  formControlInvalidBorder,
  formControlRequiredMarker,
  formControlSupportingColor,
} from '../../../internal/form-control.styles.js';

export const styles: CSSResultGroup = [
  dropzoneSizeLadder,
  css`  :host {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    max-inline-size: 100%;
    --_lr-file-input-font-size: var(--lr-form-control-font-size);
    --_lr-file-input-detail-font-size: var(--lr-font-size-sm);
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~="form-control-label"],
  [part~="file-input"],
  [part~="dropzone"],
  [part~="file-name"],
  [part~="file-size"],
  [part~="file-thumbnail"],
  [part~="file-more"],
  [part~="rejection"],
  [part~="hint"],
  [part~="error"] {
    --_lr-fi-font: var(--lr-file-input-font-size, var(--_lr-file-input-font-size));
    --_lr-fi-detail-font: var(--lr-file-input-detail-font-size, var(--_lr-file-input-detail-font-size));
    --_lr-fi-dz-font: var(--lr-file-input-dropzone-font-size, var(--_lr-dropzone-font-size));
    --_lr-fi-dz-pad: var(--lr-file-input-dropzone-padding, var(--_lr-dropzone-padding));
    --_lr-fi-thumb: var(--lr-file-input-thumbnail-size, var(--lr-icon-button-size));
    --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, none);
  }
  :host([size="2xs"]),
  :host([size="xs"]) {
    --_lr-file-input-detail-font-size: var(--lr-font-size-2xs);
  }
  :host([size="s"]),
  :host([size="small"]) {
    --_lr-file-input-detail-font-size: var(--lr-font-size-xs);
  }
  :host([size="l"]),
  :host([size="large"]) {
    --_lr-file-input-detail-font-size: var(--lr-font-size-md-sm);
  }
  :host([size="xl"]) {
    --_lr-file-input-detail-font-size: var(--lr-font-size-m);
  }
  [part="form-control"] {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-inline-size: 0;
    max-inline-size: 100%;
    /* Flex allocation preserves the intrinsic height in auto-sized grids and shares a definite
       host height with labels, selected files and feedback before growing the dropzone. */
  }
  [part~="form-control-label"] {
    ${formControlLabelTypography({ size: css`var(--_lr-fi-font)` })}
    display: block;
    min-inline-size: 0;
    margin-block-end: var(--lr-form-control-label-gap, var(--lr-space-xs));
    overflow-wrap: anywhere;
  }
`,
  formControlLabelDisplay,
  formControlRequiredMarker,
  css`  .dropzone {
    position: relative;
    display: grid;
    flex: 1;
    min-inline-size: 0;
  }
  [part~="file-input"] {
    grid-area: 1 / 1;
    inline-size: 100%;
    ${iconHitTarget}
    font: inherit;
    cursor: pointer;
    appearance: none;
    padding: var(--_lr-fi-dz-pad);
    border: var(--lr-border-width-medium) dashed
      var(--lr-file-input-dropzone-border-color, var(--lr-color-border));
    border-radius: var(--lr-file-input-radius, var(--lr-radius));
    background: var(--lr-file-input-dropzone-fill, var(--lr-color-surface));
    color: var(--lr-color-text-quiet);
    font-size: var(--_lr-fi-dz-font);
    ${interactiveTransition}
  }
  .dropzone-content {
    grid-area: 1 / 1;
    z-index: var(--lr-layer-content);
    min-inline-size: 0;
    max-inline-size: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--lr-file-input-gap, var(--lr-space-xs));
    padding: var(--_lr-fi-dz-pad);
    color: var(--lr-color-text-quiet);
    text-align: center;
    font-size: var(--_lr-fi-dz-font);
    overflow-wrap: anywhere;
    pointer-events: none;
  }
  [part="dropzone-icon"] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: var(
      --lr-file-input-dropzone-icon-size,
      var(--_lr-dropzone-icon-size)
    );
  }
  [part="dropzone-text"] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
  ::slotted(*) {
    max-inline-size: 100%;
    min-inline-size: 0;
    pointer-events: auto;
  }
  :host(:is([size='s'], [size='small'])) [part~='file-input'],
  :host(:is([size='s'], [size='small'])) .dropzone-content {
    padding: var(--lr-file-input-compact-padding,
      var(--lr-file-input-dropzone-padding, var(--_lr-dropzone-padding)));
    font-size: var(--lr-file-input-compact-font-size,
      var(--lr-file-input-dropzone-font-size, var(--_lr-dropzone-font-size)));
  }
  :host(:is([size='s'], [size='small'])) .dropzone-content {
    gap: var(--lr-file-input-compact-gap, var(--lr-file-input-gap, var(--lr-space-xs)));
  }
  [part~="file-input"][data-drag-state="accept"] {
    border-color: var(
      --lr-file-input-accept-border-color,
      var(--lr-color-success)
    );
    background: var(
      --lr-file-input-accept-bg,
      color-mix(in srgb, var(--lr-color-success) 8%, transparent)
    );
  }
  [part~="file-input"][data-drag-state="reject"] {
    border-color: var(
      --lr-file-input-reject-border-color,
      var(--lr-color-danger)
    );
    background: var(
      --lr-file-input-reject-bg,
      color-mix(in srgb, var(--lr-color-danger) 8%, transparent)
    );
  }
  [part~="file-input"]:where([data-drag-state="accept"], [data-drag-state="reject"]) + .dropzone-content {
    color: var(--lr-color-text);
  }
  ${dropzoneVerdictForcedColors('[part~="file-input"]')}
  ${formControlInvalidBorder(css`[part~="file-input"][data-drag-state="default"]`)}
  /* Resting hover and press only: an accept or reject verdict keeps its own border and fill while
     the pointer rests over the dropzone. */
  :host(:not(:disabled)) [part~="file-input"][data-drag-state="default"]:hover,
  :host(:not(:disabled)) .dropzone:hover [part~="file-input"][data-drag-state="default"] {
    border-color: var(--lr-file-input-dropzone-hover-border-color, var(--lr-color-brand));
  }
  :host(:not(:disabled)) [part~="file-input"][data-drag-state="default"]:active,
  :host(:not(:disabled)) .dropzone:active [part~="file-input"][data-drag-state="default"] {
    border-color: var(
      --lr-file-input-dropzone-active-border-color,
      var(--lr-file-input-dropzone-hover-border-color, var(--lr-color-brand))
    );
    background: var(
      --lr-file-input-dropzone-active-bg,
      ${activeFill('var(--lr-file-input-dropzone-fill, var(--lr-color-surface))')}
    );
  }
  [part~="file-input"]:focus-visible {
    ${focusRingShorthand}
  }
  /* The opt-in focus halo, on :focus rather than :focus-visible: the outline above is the
     accessibility answer to KEYBOARD focus and is untouched, while a halo a consumer deliberately
     configured should read on a pointer focus too. Unset it resolves to none. */
  [part~="file-input"]:focus {
    ${formControlFocusHalo}
  }
  :host(:disabled) [part~="file-input"] {
    ${disabledControl}
  }
  [part="rejection"] {
    min-inline-size: 0;
    max-inline-size: 100%;
    margin-block: var(--lr-space-2xs) 0;
    color: var(--lr-color-danger);
    font-size: var(--_lr-fi-detail-font);
    text-align: start;
    overflow-wrap: anywhere;
  }
  [part="rejection"] ul {
    margin: 0;
    padding-inline-start: var(--lr-space-m);
  }
  [part="file-list"] {
    display: grid;
    gap: var(--lr-space-xs);
    margin-block-start: var(--lr-space-xs);
  }
  [part="file-more"] {
    min-inline-size: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--_lr-fi-detail-font);
    overflow-wrap: anywhere;
  }
  [part="file"] {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--lr-space-s);
    min-inline-size: 0;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-file-input-file-border-color, var(--lr-color-border-subtle));
    border-radius: var(--lr-file-input-file-radius, var(--lr-radius));
    background: var(--lr-file-input-file-bg, var(--lr-color-surface-raised));
  }
  [part="file-thumbnail"] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: var(--_lr-fi-thumb);
    block-size: var(--_lr-fi-thumb);
    overflow: hidden;
    border-radius: var(--lr-file-input-thumbnail-radius, var(--lr-radius-xs));
    color: var(--lr-color-text-quiet);
  }
  [part="file-image"] {
    inline-size: 100%;
    block-size: 100%;
    object-fit: cover;
  }
  [part="file-icon"] {
    display: inline-flex;
    font-size: var(--lr-font-size-xl);
  }
  [part="file-details"] {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
  }
  [part="file-name"] {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--lr-color-text);
    font-size: var(--_lr-fi-font);
  }
  [part="file-size"] {
    color: var(--lr-color-text-quiet);
    font-size: var(--_lr-fi-detail-font);
  }
  [part~="remove-button"] {
    display: inline-flex;
    ${iconHitTarget}
    padding: 0;
    border: none;
    border-radius: var(--lr-radius);
    background: transparent;
    color: var(--lr-color-text-quiet);
    font: inherit;
    cursor: pointer;
    ${interactiveTransition}
    ${iconCentring}
  }
  [part~="remove-button"]:hover:where(:not(:disabled)) {
    background: var(--lr-file-input-remove-hover-bg, var(--lr-color-brand-quiet));
    color: var(--lr-color-text);
  }
  [part~="remove-button"]:active:where(:not(:disabled)) {
    background: var(--lr-file-input-remove-active-bg, ${activeFill('var(--lr-file-input-remove-hover-bg, var(--lr-color-brand-quiet))')});
  }
  [part~="remove-button"]:focus-visible {
    ${focusRingShorthand}
  }
  [part~="remove-button"]:disabled {
    ${disabledControl}
  }
`,
  formControlSupportingColor,
  css`  [part="hint"],
  [part="error"] {
    min-inline-size: 0;
    margin-block-start: var(--lr-space-xs);
    font-size: var(--_lr-fi-detail-font);
    overflow-wrap: anywhere;
  }
`,
  formControlLabelPlacement,
  css`  @media (forced-colors: active) {
    :host(:disabled) .dropzone-content {
      color: GrayText;
    }
    :host(:not(:disabled)) [part~='file-input'][data-drag-state='default']:where(:not(:focus-visible)):hover,
    :host(:not(:disabled)) .dropzone:hover [part~='file-input'][data-drag-state='default']:where(:not(:focus-visible)) {
      border-color: Highlight;
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    :host(:not(:disabled)) [part~='file-input'][data-drag-state='default']:where(:not(:focus-visible)):active,
    :host(:not(:disabled)) .dropzone:active [part~='file-input'][data-drag-state='default']:where(:not(:focus-visible)) {
      border-color: Highlight;
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }
  ${forcedColorsInteractiveOutline("[part~='remove-button']:not(:disabled)")}
`,
];
