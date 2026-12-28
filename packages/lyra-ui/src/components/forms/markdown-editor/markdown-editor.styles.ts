import { forcedColorsInteractiveOutline, forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { css, type CSSResultGroup } from 'lit';
import {
  formControlInvalidBorder,
  formControlRequiredMarker,
  formControlTextDirection,
  formControlTouchFontFloor,
} from '../../../internal/form-control.styles.js';
import { formControlChrome, formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import {
  formattedEditorChromeStyles,
  formatToolbarButtonStyles,
} from '../../../internal/format-toolbar.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import {
  activeFill,
  disabledControl,
  focusRing,
  focusRingInset,
  hoverFill,
  iconHitTarget,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';

export const styles: CSSResultGroup = [
  formControlTextDirection,
  formControlChrome,
  formControlLabelPlacement,
  formControlRequiredMarker,
  formatToolbarButtonStyles,
  formattedEditorChromeStyles,
  css`
    :host {
      /* This host carries no size ladder, so each default falls back to the ladder's m value. */
      --_lr-markdown-editor-padding: var(--lr-form-control-padding-inline, var(--lr-space-m));
      --_lr-markdown-editor-font-size: var(--lr-form-control-font-size, var(--lr-theme-form-control-font-size, var(--lr-font-size-m)));
      /* The resting mode-button fill; hover and press mix from it. */
    }
    /* On the parts too, so a token set through ::part() counts there. */
    :host,
    [part~="mode-button"] {
      --_lr-markdown-editor-mode-fill: var(--lr-markdown-editor-mode-fill, transparent);
    }
    /* On the parts too, so a token set through ::part() counts there. */
    :host,
    [part~="base"],
    [part~="header"],
    [part~="body"],
    [part~="textarea"],
    [part~="preview"],
    [part~="mode-switch"],
    [part~="toolbar"],
    [part~="formatting"] {
      --_lr-editor-border-color: var(--lr-markdown-editor-border-color);
      --_lr-editor-radius: var(--lr-markdown-editor-radius, var(--lr-form-control-radius, var(--lr-theme-form-control-radius, var(--lr-radius))));
      --_lr-editor-fill: var(--lr-markdown-editor-fill);
      --_lr-editor-focus-border-color: var(--lr-markdown-editor-focus-border-color);
      --_lr-editor-hover-border-color: var(--lr-markdown-editor-hover-border-color);
      --_lr-editor-toolbar-fill: var(--lr-markdown-editor-toolbar-fill);
      --_lr-editor-toolbar-gap: var(--lr-markdown-editor-toolbar-gap);
    }
    [part='toolbar'] {
      justify-content: space-between;
    }
    [part='mode-switch'] {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--_lr-editor-toolbar-gap, var(--lr-space-2xs));
      min-inline-size: 0;
      margin-inline-start: auto;
    }
    [part~='toolbar-button'] {
      ${iconHitTarget}
      ${iconCentring}
    }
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
      [part~='mode-button']:disabled {
        color: GrayText;
        opacity: 1;
      }
      [part~='mode-button-current']:disabled {
        outline: var(--lr-border-width-thin) solid GrayText;
      }
    }
    ${forcedColorsInteractiveOutline("[part~='mode-button']:not(:disabled, [part~='mode-button-current'])")}
    ${forcedColorsPart("[part~='mode-button-current']:not(:disabled), [part~='mode-button-current']:not(:disabled):is(:hover, :active)")}
    @media (forced-colors: active) {
      [part~='mode-button-current']:not(:disabled):hover:not(:focus-visible) {
        outline: var(--lr-border-width-thin) solid HighlightText;
        outline-offset: calc(-1 * var(--lr-border-width-medium));
      }
      [part~='mode-button-current']:not(:disabled):active:not(:focus-visible) {
        outline: var(--lr-border-width-medium) double HighlightText;
        outline-offset: calc(-1 * var(--lr-border-width-medium));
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
      background: var(--_lr-editor-border-color, var(--lr-color-border));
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
      margin: 0;
      padding: var(--lr-markdown-editor-padding, var(--_lr-markdown-editor-padding));
      border: 0;
      border-radius: 0;
      background: var(--_lr-editor-fill, var(--lr-color-surface));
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
      background: var(--_lr-editor-fill, var(--lr-color-surface));
    }
    /* The preview scrolls, so it is a tab stop; the ring is drawn inside the frame's clipped edge. */
    [part='preview']:focus-visible {
      ${focusRingInset}
    }
    /* no-pressed-state: the preview is a reading surface that scrolls; pressing it actuates nothing. */
    [part='preview']:hover {
      background: var(--lr-markdown-editor-preview-hover-bg, var(--_lr-editor-fill, var(--lr-color-surface)));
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
  `,
  formControlInvalidBorder(css`[part='base']`),
  formControlTouchFontFloor(
    css`[part='textarea']`,
    css`var(--lr-markdown-editor-font-size, var(--_lr-markdown-editor-font-size))`
  ),
];
