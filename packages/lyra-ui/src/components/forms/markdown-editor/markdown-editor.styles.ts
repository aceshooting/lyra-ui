import { css } from 'lit';
import {
  formControlFieldTransition,
  formControlFocusHalo,
  formControlInvalidBorder,
  formControlRequiredMarker,
  formControlTextDirection,
  formControlTextWrap,
  formControlTouchFontFloor,
} from '../../../internal/form-control.styles.js';
import { formControlChrome, formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import { formatToolbarButtonStyles } from '../../../internal/format-toolbar.styles.js';
import {
  activeFill,
  disabledControl,
  focusRing,
  focusRingInset,
  hoverFill,
  iconHitTarget,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';

export const styles = css`
  ${formControlTextDirection}
  :host {
    display: block;
    /* This host carries no size ladder, so each default falls back to the ladder's m value. */
    --_lr-markdown-editor-padding: var(--lr-form-control-padding-inline, var(--lr-space-m));
    --_lr-markdown-editor-font-size: var(--lr-form-control-font-size, var(--lr-theme-form-control-font-size, var(--lr-font-size-m)));
    --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, none);
    --_lr-form-control-transition: var(--lr-form-control-transition, border-color var(--lr-transition-fast));
    /* The resting mode-button fill; hover and press mix from it. */
    --_lr-markdown-editor-mode-fill: var(--lr-markdown-editor-mode-fill, transparent);
  }
  @media (prefers-reduced-motion: reduce) {
    :host {
      --_lr-form-control-transition: none;
    }
  }
  [hidden] {
    display: none !important;
  }
  [part='form-control'] {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
  }
  ${formControlChrome}
  ${formControlLabelPlacement}
  ${formControlRequiredMarker}
  /* The frame lives on an inner part, so a page-level reset of host box properties cannot strip it. */
  [part='base'] {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    container-type: inline-size;
    contain-intrinsic-inline-size: var(--lr-size-20rem);
    border: var(--lr-border-width-thin) solid var(--lr-markdown-editor-border-color, var(--lr-color-border));
    border-radius: var(--lr-markdown-editor-radius, var(--lr-form-control-radius, var(--lr-theme-form-control-radius, var(--lr-radius))));
    background: var(--lr-markdown-editor-fill, var(--lr-color-surface));
    color: var(--lr-color-text);
    overflow: hidden;
    ${formControlFieldTransition}
  }
  [part='base']:focus-within {
    border-color: var(--lr-markdown-editor-focus-border-color, var(--lr-color-brand));
    outline: var(--lr-border-width-medium) solid transparent;
    ${formControlFocusHalo}
  }
  /* no-pressed-state: pressing inside the text surface places a caret; focus is its acting state. */
  :host(:where(:not(:disabled))) [part='base']:hover:where(:not(:focus-within)) {
    border-color: var(--lr-markdown-editor-hover-border-color, var(--lr-color-brand));
  }
  [part='header'] {
    border-block-end: var(--lr-border-width-thin) solid var(--lr-markdown-editor-border-color, var(--lr-color-border));
    background: var(--lr-markdown-editor-toolbar-fill, transparent);
    padding: var(--lr-space-2xs);
  }
  [part='toolbar'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-markdown-editor-toolbar-gap, var(--lr-space-2xs));
    min-inline-size: 0;
  }
  [part='formatting'],
  [part='mode-switch'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-markdown-editor-toolbar-gap, var(--lr-space-2xs));
    min-inline-size: 0;
  }
  [part='mode-switch'] {
    margin-inline-start: auto;
  }
  ${formatToolbarButtonStyles}
  [part~='mode-button'] {
    ${iconHitTarget}
    padding: 0 var(--lr-space-s);
    border: 0;
    border-radius: var(--lr-radius);
    background: var(--_lr-markdown-editor-mode-fill);
    color: inherit;
    font: inherit;
    font-size: var(--lr-font-size-sm);
    cursor: pointer;
    ${interactiveTransition}
  }
  [part~='mode-button-current'] {
    --_lr-markdown-editor-mode-fill: var(--lr-markdown-editor-mode-current-bg, var(--lr-color-brand-quiet));
    color: var(--lr-markdown-editor-mode-current-color, var(--lr-color-brand));
  }
  [part~='mode-button']:where(:not(:disabled)):hover {
    background: ${hoverFill('var(--_lr-markdown-editor-mode-fill)')};
  }
  [part~='mode-button']:where(:not(:disabled)):active {
    background: ${activeFill('var(--_lr-markdown-editor-mode-fill)')};
  }
  [part~='mode-button']:focus-visible {
    ${focusRing}
  }
  [part~='mode-button']:disabled {
    ${disabledControl}
  }
  @media (forced-colors: active) {
    [part~='mode-button-current'] {
      outline: var(--lr-border-width-thin) solid CanvasText;
    }
  }
  [part='body'] {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-inline-size: 0;
  }
  [part='base'][data-mode='split'] [part='body'] {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--lr-markdown-editor-split-gap, var(--lr-border-width-thin));
    background: var(--lr-markdown-editor-border-color, var(--lr-color-border));
  }
  /* Container-query conditions cannot read custom properties, so the stacking width is literal. */
  @container (max-width: 36rem) {
    [part='base'][data-mode='split'] [part='body'] {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  [part='textarea'] {
    display: block;
    inline-size: 100%;
    min-inline-size: 0;
    box-sizing: border-box;
    margin: 0;
    padding: var(--lr-markdown-editor-padding, var(--_lr-markdown-editor-padding));
    border: 0;
    border-radius: 0;
    background: var(--lr-markdown-editor-fill, var(--lr-color-surface));
    color: inherit;
    font: inherit;
    font-family: var(--lr-markdown-editor-font-family, inherit);
    font-size: var(--lr-markdown-editor-font-size, var(--_lr-markdown-editor-font-size));
    line-height: var(--lr-line-height-normal);
    outline: none;
  }
  [part='textarea'][data-auto-resize],
  [part='preview'] {
    max-block-size: var(--lr-markdown-editor-max-block-size, none);
  }
  [part='textarea']::placeholder {
    color: var(--lr-markdown-editor-placeholder-color, var(--lr-color-text-quiet));
  }
  [part='textarea']:disabled {
    ${disabledControl}
  }
  [part='preview'] {
    min-inline-size: 0;
    overflow: auto;
    font-size: var(--_lr-markdown-editor-font-size);
    padding: var(--lr-markdown-editor-preview-padding, var(--lr-markdown-editor-padding, var(--_lr-markdown-editor-padding)));
    background: var(--lr-markdown-editor-fill, var(--lr-color-surface));
  }
  /* The preview scrolls, so it is a tab stop; the ring is drawn inside the frame's clipped edge. */
  [part='preview']:focus-visible {
    ${focusRingInset}
  }
  /* no-pressed-state: the preview is a reading surface that scrolls; pressing it actuates nothing. */
  [part='preview']:hover {
    background: var(--lr-markdown-editor-preview-hover-bg, var(--lr-markdown-editor-fill, var(--lr-color-surface)));
  }
  [part='preview-fallback'] {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  [part='preview-error'] {
    margin: 0 0 var(--lr-space-xs);
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
  }
  [part='form-control'],
  [part='form-control-label'],
  [part~='hint'],
  [part='error'] {
    ${formControlTextWrap}
  }
  ${formControlInvalidBorder(css`[part='base']`)}
  ${formControlTouchFontFloor(css`[part='textarea']`, css`var(--lr-markdown-editor-font-size, var(--_lr-markdown-editor-font-size))`)}
`;
