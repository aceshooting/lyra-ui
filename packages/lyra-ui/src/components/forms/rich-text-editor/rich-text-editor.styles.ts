import { css, type CSSResultGroup } from 'lit';
import {
  formControlFieldTransition,
  formControlInvalidBorder,
  formControlRequiredMarker,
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
import { proseContentStyles } from '../../../internal/prose-content.styles.js';

export const styles: CSSResultGroup = [
  formControlChrome,
  formControlLabelPlacement,
  formControlRequiredMarker,
  formatToolbarButtonStyles,
  formattedEditorChromeStyles,
  proseContentStyles("[part='content']", {
    linkColor: 'var(--lr-rich-text-editor-link-color, var(--lr-color-brand))',
    codeFill: 'var(--lr-rich-text-editor-code-fill, var(--lr-color-surface-raised))',
    quoteBorderColor: 'var(--lr-rich-text-editor-quote-border-color, var(--lr-color-border))',
  }),
  css`
    :host {
      /* The pressed toggle paints from its own private fill and colour; hover and press preserve them. */
    }
    /* On the parts too, so a token set through ::part() counts there. */
    :host,
    [part~="toolbar-button"] {
      --_lr-rich-text-editor-pressed-bg: var(--lr-rich-text-editor-button-pressed-bg, var(--lr-color-brand-quiet));
      --_lr-rich-text-editor-pressed-color: var(--lr-rich-text-editor-button-pressed-color, var(--lr-color-brand));
    }
    /* On the parts too, so a token set through ::part() counts there. */
    :host,
    [part~="content"],
    [part~="fallback"] {
      --_lr-rich-text-editor-padding: var(--lr-rich-text-editor-padding, var(--lr-form-control-padding-inline, var(--lr-space-m)));
      --_lr-rich-text-editor-font-size: var(--lr-rich-text-editor-font-size, var(--lr-form-control-font-size, var(--lr-font-size-m)));
      --_lr-rich-text-editor-line-height: var(--lr-rich-text-editor-line-height, var(--lr-line-height-normal));
    }
    /* On the parts too, so a token set through ::part() counts there. */
    :host,
    [part~="base"],
    [part~="header"],
    [part~="content"],
    [part~="fallback"],
    [part~="link-input"],
    [part~="toolbar"],
    [part~="formatting"] {
      --_lr-editor-border-color: var(--lr-rich-text-editor-border-color);
      --_lr-editor-radius: var(--lr-rich-text-editor-radius);
      --_lr-editor-fill: var(--lr-rich-text-editor-fill);
      --_lr-editor-focus-border-color: var(--lr-rich-text-editor-focus-border-color);
      --_lr-editor-hover-border-color: var(--lr-rich-text-editor-hover-border-color);
      --_lr-editor-toolbar-fill: var(--lr-rich-text-editor-toolbar-fill);
      --_lr-editor-toolbar-gap: var(--lr-rich-text-editor-toolbar-gap);
    }
    [part='base'][data-resize='vertical'] {
      resize: vertical;
    }
    [part='header'] {
      display: flex;
      flex-direction: column;
      flex-shrink: 0;
      gap: var(--lr-space-2xs);
    }
    [part~='toolbar-button'] {
      ${iconHitTarget}
      ${iconCentring}
    }
    [part~='toolbar-button-pressed'] {
      background: var(--_lr-rich-text-editor-pressed-bg);
      color: var(--_lr-rich-text-editor-pressed-color);
    }
    [part~='toolbar-button-pressed']:where(:not(:disabled):not([aria-disabled='true'])):hover {
      background: ${hoverFill('var(--_lr-rich-text-editor-pressed-bg)')};
      color: var(--_lr-rich-text-editor-pressed-color);
    }
    [part~='toolbar-button-pressed']:where(:not(:disabled):not([aria-disabled='true'])):active {
      background: ${activeFill('var(--_lr-rich-text-editor-pressed-bg)')};
      color: var(--_lr-rich-text-editor-pressed-color);
    }
    @media (forced-colors: active) {
      [part~='toolbar-button-pressed']:where(:not(:disabled):not([aria-disabled='true'])) {
        forced-color-adjust: none;
        background: Highlight;
        color: HighlightText;
        outline: var(--lr-border-width-thin) solid CanvasText;
        outline-offset: calc(-1 * var(--lr-border-width-thin));
      }
      [part~='toolbar-button-pressed']:where(:not(:disabled):not([aria-disabled='true'])):is(:hover, :active) {
        forced-color-adjust: none;
        background: Highlight;
        color: HighlightText;
      }
      [part~='toolbar-button-pressed']:is(:disabled, [aria-disabled='true']) {
        background: ButtonFace;
        color: GrayText;
        outline: var(--lr-border-width-thin) solid GrayText;
        outline-offset: calc(-1 * var(--lr-border-width-thin));
        opacity: 1;
      }
    }
    [part='link-editor'] {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--lr-space-2xs);
      min-inline-size: 0;
    }
    .link-label {
      font-size: var(--lr-font-size-sm);
    }
    [part='link-input'] {
      flex: 1 1 var(--lr-size-12rem);
      min-inline-size: 0;
      min-block-size: var(--lr-icon-button-size);
      padding-inline: var(--lr-space-xs);
      border: var(--lr-border-width-thin) solid var(--_lr-editor-border-color, var(--lr-color-border));
      border-radius: var(--lr-radius);
      background: var(--_lr-editor-fill, var(--lr-color-surface));
      color: inherit;
      font: inherit;
      ${formControlFieldTransition}
    }
    /* no-pressed-state: pressing a text field places a caret; focus is its acting state. */
    [part='link-input']:where(:not(:disabled)):hover {
      border-color: var(--_lr-editor-hover-border-color, var(--lr-color-brand));
    }
    [part='link-input']:focus-visible {
      ${focusRing}
    }
    [part='link-input'][aria-invalid='true'] {
      border-color: var(--lr-color-danger);
    }
    [part='link-apply'],
    [part='link-remove'] {
      ${iconHitTarget}
      padding: 0 var(--lr-space-s);
      border: 0;
      border-radius: var(--lr-radius);
      background: var(--lr-icon-button-bg, transparent);
      color: inherit;
      font: inherit;
      font-size: var(--lr-font-size-sm);
      cursor: pointer;
      ${interactiveTransition}
    }
    [part='link-apply']:where(:not(:disabled)):hover,
    [part='link-remove']:where(:not(:disabled)):hover {
      background: ${hoverFill('var(--lr-icon-button-bg, transparent)')};
    }
    [part='link-apply']:where(:not(:disabled)):active,
    [part='link-remove']:where(:not(:disabled)):active {
      background: ${activeFill('var(--lr-icon-button-bg, transparent)')};
    }
    [part='link-apply']:focus-visible,
    [part='link-remove']:focus-visible {
      ${focusRing}
    }
    [part='link-apply']:disabled,
    [part='link-remove']:disabled,
    [part='link-input']:disabled {
      ${disabledControl}
    }
    @media (forced-colors: active) {
      [part='link-apply'],
      [part='link-remove'] {
        border: var(--lr-border-width-thin) solid ButtonText;
      }
      :is([part='link-apply'], [part='link-remove']):where(:not(:disabled)):is(:hover, :active) {
        forced-color-adjust: none;
        background: Highlight;
        color: HighlightText;
        border-color: Highlight;
      }
      [part='link-apply']:disabled,
      [part='link-remove']:disabled {
        background: ButtonFace;
        border-color: GrayText;
        color: GrayText;
        opacity: 1;
      }
    }
    .link-error {
      flex-basis: 100%;
      margin: 0;
      color: var(--lr-color-danger);
      font-size: var(--lr-font-size-sm);
    }
    /* Container-query conditions cannot read custom properties, so the stacking width is literal. */
    @container (max-width: 20rem) {
      [part='link-input'] {
        flex-basis: 100%;
      }
    }
    [part='body'] {
      position: relative;
      display: flex;
      flex-direction: column;
      flex: 1 1 auto;
      min-inline-size: 0;
      min-block-size: 0;
    }
    [part='content'],
    [part='fallback'] {
      position: relative;
      min-block-size: calc(var(--_lr-rich-text-editor-rows, 6) * 1lh + 2 * var(--_lr-rich-text-editor-padding));
      padding: var(--_lr-rich-text-editor-padding);
      font-family: var(--lr-rich-text-editor-font-family, inherit);
      font-size: var(--_lr-rich-text-editor-font-size);
      line-height: var(--_lr-rich-text-editor-line-height);
      overflow-wrap: anywhere;
      word-wrap: break-word;
      white-space: pre-wrap;
      white-space: break-spaces;
      font-variant-ligatures: none;
      font-feature-settings: 'liga' 0;
      outline: none;
    }
    [part='base']:where([data-resize='auto']) :is([part='content'], [part='fallback']) {
      max-block-size: var(--lr-rich-text-editor-max-block-size, none);
      overflow-block: auto;
    }
    [part='base']:where([data-resize='none'], [data-resize='vertical']) :is([part='content'], [part='fallback']) {
      flex: 1 1 auto;
      block-size: calc(var(--_lr-rich-text-editor-rows, 6) * 1lh + 2 * var(--_lr-rich-text-editor-padding));
      min-block-size: 0;
      overflow-block: auto;
    }
    [part='content'][data-empty]::before {
      content: attr(data-placeholder);
      position: absolute;
      inset-inline: var(--_lr-rich-text-editor-padding);
      inset-block-start: var(--_lr-rich-text-editor-padding);
      pointer-events: none;
      color: var(--lr-rich-text-editor-placeholder-color, var(--lr-color-text-quiet));
    }
    [part='content'] :where(pre) {
      white-space: pre-wrap;
    }
    [part='content'] :where(img.ProseMirror-separator) {
      display: inline !important;
      border: none !important;
      margin: 0 !important;
    }
    [part='content'] :where(.ProseMirror-selectednode) {
      outline: var(--lr-border-width-medium) solid var(--lr-color-brand);
    }
    :host(:disabled) [part='content'],
    :host(:disabled) [part='fallback'] {
      ${disabledControl}
    }
    [part='content'] :where(ul[data-type='task-list']) {
      list-style: none;
      padding-inline-start: 0;
    }
    [part='content'] :where(ul[data-type='task-list'] ul[data-type='task-list']) {
      padding-inline-start: var(--lr-space-l);
    }
    [part='content'] :where(ul[data-type='task-list'] > li) {
      display: flex;
      align-items: flex-start;
      gap: var(--lr-space-xs);
    }
    [part='content'] :where(.lr-task-checkbox) {
      position: relative;
      flex: 0 0 auto;
      inline-size: var(--lr-size-1rem);
      block-size: var(--lr-size-1rem);
      margin-block-start: calc((1lh - var(--lr-size-1rem)) / 2);
      border: var(--lr-border-width-thin) solid var(--lr-color-border);
      border-radius: var(--lr-radius-xs);
      background: var(--_lr-editor-fill, var(--lr-color-surface));
      user-select: none;
      ${interactiveTransition}
    }
    :host(:where(:not(:disabled):not([readonly]))) [part='content'] .lr-task-checkbox {
      cursor: pointer;
    }
    :host(:where(:not(:disabled):not([readonly]))) [part='content'] .lr-task-checkbox:hover {
      border-color: var(--lr-color-brand);
      background: ${hoverFill('var(--_lr-editor-fill, var(--lr-color-surface))')};
    }
    :host(:where(:not(:disabled):not([readonly]))) [part='content'] .lr-task-checkbox:active {
      border-color: var(--lr-color-brand);
      background: ${activeFill('var(--_lr-editor-fill, var(--lr-color-surface))')};
    }
    [part='content'] :where(li[data-checked='true'] > .lr-task-checkbox) {
      border-color: var(--lr-color-brand);
      background: var(--lr-color-brand);
    }
    :host(:where(:not(:disabled):not([readonly]))) [part='content'] li[data-checked='true'] > .lr-task-checkbox:hover {
      border-color: var(--lr-color-brand);
      background: ${hoverFill('var(--lr-color-brand)')};
    }
    :host(:where(:not(:disabled):not([readonly]))) [part='content'] li[data-checked='true'] > .lr-task-checkbox:active {
      border-color: var(--lr-color-brand);
      background: ${activeFill('var(--lr-color-brand)')};
    }
    [part='content'] :where(li[data-checked='true'] > .lr-task-checkbox)::after {
      content: '';
      position: absolute;
      /* The tick has the same shape in a right-to-left item. */
      direction: ltr;
      inset-inline-start: 30%;
      inset-block-start: 14%;
      inline-size: 28%;
      block-size: 54%;
      border-inline-end: var(--lr-border-width-medium) solid var(--lr-color-on-brand);
      border-block-end: var(--lr-border-width-medium) solid var(--lr-color-on-brand);
      transform: rotate(45deg);
    }
    [part='content'] :where(.lr-task-content) {
      flex: 1 1 auto;
      min-inline-size: 0;
    }
    [part='content'] :where(li[data-checked='true'] > .lr-task-content > p:first-child) {
      text-decoration: line-through;
      color: var(--lr-color-text-quiet);
    }
    [part='content'] :where(table) {
      inline-size: 100%;
      border-collapse: collapse;
      margin-block: var(--lr-space-s);
      table-layout: fixed;
    }
    [part='content'] :where(th, td) {
      border: var(--lr-border-width-thin) solid var(--lr-color-border);
      padding: var(--lr-space-xs) var(--lr-space-s);
      vertical-align: top;
      min-inline-size: var(--lr-size-2rem);
    }
    [part='content'] :where(th) {
      font-weight: var(--lr-font-weight-semibold);
      background: var(--lr-rich-text-editor-code-fill, var(--lr-color-surface-raised));
      text-align: start;
    }
    @media (forced-colors: active) {
      [part='content'] .lr-task-checkbox,
      :host(:where(:not(:disabled):not([readonly]))) [part='content'] .lr-task-checkbox:is(:hover, :active) {
        forced-color-adjust: none;
        border-color: ButtonText;
        background: Canvas;
        color: CanvasText;
      }
      :host(:where(:not(:disabled))) [part='content'] li[data-checked='true'] > .lr-task-checkbox,
      :host(:where(:not(:disabled):not([readonly]))) [part='content'] li[data-checked='true'] > .lr-task-checkbox:is(:hover, :active) {
        forced-color-adjust: none;
        border-color: Highlight;
        background: Highlight;
        color: HighlightText;
      }
      :host(:where(:not(:disabled))) [part='content'] li[data-checked='true'] > .lr-task-checkbox::after {
        border-inline-end-color: HighlightText;
        border-block-end-color: HighlightText;
      }
      :host(:where(:not(:disabled):not([readonly]))) [part='content'] .lr-task-checkbox:hover:not(:focus-visible) {
        outline: var(--lr-border-width-thin) solid Highlight;
        outline-offset: var(--lr-border-width-thin);
      }
      :host(:where(:not(:disabled):not([readonly]))) [part='content'] .lr-task-checkbox:active:not(:focus-visible) {
        outline: var(--lr-border-width-medium) double Highlight;
        outline-offset: var(--lr-border-width-thin);
      }
      :host(:disabled) :is([part='content'], [part='fallback']) {
        color: GrayText;
        opacity: 1;
      }
      :host(:disabled) [part='content'] .lr-task-checkbox {
        border-color: GrayText;
      }
      :host(:disabled) [part='content'] li[data-checked='true'] > .lr-task-checkbox {
        forced-color-adjust: none;
        border-color: GrayText;
        background: Canvas;
        color: GrayText;
      }
      :host(:disabled) [part='content'] li[data-checked='true'] > .lr-task-checkbox::after {
        border-inline-end-color: GrayText;
        border-block-end-color: GrayText;
      }
      [part='content'] :where(th, td) {
        border-color: CanvasText;
      }
    }
    [part='fallback-notice'] {
      flex-shrink: 0;
      margin: 0;
      padding: var(--lr-space-xs) var(--_lr-rich-text-editor-padding) 0;
      color: var(--lr-color-danger);
      font-size: var(--lr-font-size-sm);
    }
    /* The fallback scrolls, so it is a tab stop; the ring is drawn inside the frame's clipped edge. */
    [part='fallback']:focus-visible {
      ${focusRingInset}
    }
    /* no-pressed-state: the fallback is a reading surface that scrolls; pressing it actuates nothing. */
    [part='fallback']:hover {
      background: var(--_lr-editor-fill, var(--lr-color-surface));
    }
  `,
  formControlInvalidBorder(css`[part='base']`),
  formControlTouchFontFloor(css`[part='content']`, css`var(--_lr-rich-text-editor-font-size)`),
];
