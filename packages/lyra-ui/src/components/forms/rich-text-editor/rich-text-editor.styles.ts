import { css } from 'lit';
import {
  formControlFieldTransition,
  formControlFocusHalo,
  formControlInvalidBorder,
  formControlRequiredMarker,
  formControlTextWrap,
  formControlTouchFontFloor,
} from '../../../internal/form-control.styles.js';
import { formControlChrome, formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import { formatToolbarButtonStyles } from '../../../internal/format-toolbar.styles.js';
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

export const styles = css`
  :host {
    display: block;
    --_lr-rich-text-editor-padding: var(--lr-rich-text-editor-padding, var(--lr-form-control-padding-inline, var(--lr-space-m)));
    --_lr-rich-text-editor-font-size: var(--lr-rich-text-editor-font-size, var(--lr-form-control-font-size, var(--lr-font-size-m)));
    --_lr-rich-text-editor-line-height: var(--lr-rich-text-editor-line-height, var(--lr-line-height-normal));
    --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, none);
    --_lr-form-control-transition: var(--lr-form-control-transition, border-color var(--lr-transition-fast));
    /* The pressed toggle paints from its own private fill and colour; hover and press preserve them. */
    --_lr-rich-text-editor-pressed-bg: var(--lr-rich-text-editor-button-pressed-bg, var(--lr-color-brand-quiet));
    --_lr-rich-text-editor-pressed-color: var(--lr-rich-text-editor-button-pressed-color, var(--lr-color-brand));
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
  [part='base'] {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    container-type: inline-size;
    contain-intrinsic-inline-size: var(--lr-size-20rem);
    border: var(--lr-border-width-thin) solid var(--lr-rich-text-editor-border-color, var(--lr-color-border));
    border-radius: var(--lr-rich-text-editor-radius, var(--lr-form-control-radius, var(--lr-radius)));
    background: var(--lr-rich-text-editor-fill, var(--lr-color-surface));
    color: var(--lr-color-text);
    overflow: hidden;
    ${formControlFieldTransition}
  }
  [part='base'][data-resize='vertical'] {
    resize: vertical;
  }
  [part='base']:focus-within {
    border-color: var(--lr-rich-text-editor-focus-border-color, var(--lr-color-brand));
    outline: var(--lr-border-width-medium) solid transparent;
    ${formControlFocusHalo}
  }
  /* no-pressed-state: pressing inside the text surface places a caret; focus is its acting state. */
  :host(:where(:not(:disabled))) [part='base']:hover:where(:not(:focus-within)) {
    border-color: var(--lr-rich-text-editor-hover-border-color, var(--lr-color-brand));
  }
  [part='header'] {
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    gap: var(--lr-space-2xs);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-rich-text-editor-border-color, var(--lr-color-border));
    background: var(--lr-rich-text-editor-toolbar-fill, transparent);
    padding: var(--lr-space-2xs);
  }
  [part='toolbar'],
  [part='formatting'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-rich-text-editor-toolbar-gap, var(--lr-space-2xs));
    min-inline-size: 0;
  }
  ${formatToolbarButtonStyles}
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
    [part~='toolbar-button-pressed']:where(:not(:disabled):not([aria-disabled='true'])):hover {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
    }
    [part~='toolbar-button-pressed']:where(:not(:disabled):not([aria-disabled='true'])):active {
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
    box-sizing: border-box;
    padding-inline: var(--lr-space-xs);
    border: var(--lr-border-width-thin) solid var(--lr-rich-text-editor-border-color, var(--lr-color-border));
    border-radius: var(--lr-radius);
    background: var(--lr-rich-text-editor-fill, var(--lr-color-surface));
    color: inherit;
    font: inherit;
    ${formControlFieldTransition}
  }
  /* no-pressed-state: pressing a text field places a caret; focus is its acting state. */
  [part='link-input']:where(:not(:disabled)):hover {
    border-color: var(--lr-rich-text-editor-hover-border-color, var(--lr-color-brand));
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
    [part='link-apply']:where(:not(:disabled)):hover,
    [part='link-remove']:where(:not(:disabled)):hover {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
    }
    [part='link-apply']:where(:not(:disabled)):active,
    [part='link-remove']:where(:not(:disabled)):active {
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
    box-sizing: border-box;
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
  ${proseContentStyles("[part='content']", {
    linkColor: 'var(--lr-rich-text-editor-link-color, var(--lr-color-brand))',
    codeFill: 'var(--lr-rich-text-editor-code-fill, var(--lr-color-surface-raised))',
    quoteBorderColor: 'var(--lr-rich-text-editor-quote-border-color, var(--lr-color-border))',
  })}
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
    box-sizing: border-box;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    background: var(--lr-rich-text-editor-fill, var(--lr-color-surface));
    user-select: none;
    ${interactiveTransition}
  }
  :host(:where(:not(:disabled):not([readonly]))) [part='content'] .lr-task-checkbox {
    cursor: pointer;
  }
  :host(:where(:not(:disabled):not([readonly]))) [part='content'] .lr-task-checkbox:hover {
    border-color: var(--lr-color-brand);
    background: ${hoverFill('var(--lr-rich-text-editor-fill, var(--lr-color-surface))')};
  }
  :host(:where(:not(:disabled):not([readonly]))) [part='content'] .lr-task-checkbox:active {
    border-color: var(--lr-color-brand);
    background: ${activeFill('var(--lr-rich-text-editor-fill, var(--lr-color-surface))')};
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
    :host(:where(:not(:disabled):not([readonly]))) [part='content'] .lr-task-checkbox:hover,
    :host(:where(:not(:disabled):not([readonly]))) [part='content'] .lr-task-checkbox:active {
      forced-color-adjust: none;
      border-color: ButtonText;
      background: Canvas;
      color: CanvasText;
    }
    :host(:where(:not(:disabled))) [part='content'] li[data-checked='true'] > .lr-task-checkbox,
    :host(:where(:not(:disabled):not([readonly]))) [part='content'] li[data-checked='true'] > .lr-task-checkbox:hover,
    :host(:where(:not(:disabled):not([readonly]))) [part='content'] li[data-checked='true'] > .lr-task-checkbox:active {
      forced-color-adjust: none;
      border-color: Highlight;
      background: Highlight;
      color: HighlightText;
    }
    :host(:where(:not(:disabled))) [part='content'] li[data-checked='true'] > .lr-task-checkbox::after {
      border-inline-end-color: HighlightText;
      border-block-end-color: HighlightText;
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
    background: var(--lr-rich-text-editor-fill, var(--lr-color-surface));
  }
  [part='form-control'],
  [part='form-control-label'],
  [part~='hint'],
  [part='error'] {
    ${formControlTextWrap}
  }
  ${formControlInvalidBorder(css`[part='base']`)}
  ${formControlTouchFontFloor(css`[part='content']`, css`var(--_lr-rich-text-editor-font-size)`)}
`;
