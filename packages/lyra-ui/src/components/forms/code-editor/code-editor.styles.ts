import { formControlAppearance } from '../../../internal/form-control/appearance.styles.js';
import { css } from 'lit';
import { formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import {
  formControlLabelTypography,
  formControlTextWrap,
  formControlFocusHalo,
  formControlRequiredMarker,
  formControlLabelDisplay,
  formControlSupportingTone,
} from '../../../internal/form-control.styles.js';
import { focusRingInwardOffset } from '../../../internal/interactive-control.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';
export const styles = css`
  ${formControlAppearance}
  :host {
    ${blockHost}
    --_lr-code-editor-min-block-size: var(--lr-size-8rem);
    --_lr-code-editor-line-height: 1.5;
    --_lr-code-editor-tab-size: 2;
    --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, none);
  }
  :host,
  :host([size='medium']) {
    --lr-form-control-padding-inline: var(--lr-space-s);
  }
  :host([size='2xs']) {
    --_lr-code-editor-min-block-size: var(--lr-size-4rem);
  }
  :host([size='xs']) {
    --_lr-code-editor-min-block-size: var(--lr-size-5rem);
  }
  :host([size='s']),
  :host([size='small']) {
    --_lr-code-editor-min-block-size: var(--lr-size-6rem);
    --lr-form-control-padding-inline: var(--lr-size-0-375rem);
  }
  :host([size='l']),
  :host([size='large']) {
    --_lr-code-editor-min-block-size: var(--lr-size-10rem);
    --lr-form-control-padding-inline: var(--lr-space-m);
  }
  :host([size='xl']) {
    --_lr-code-editor-min-block-size: var(--lr-size-12rem);
  }
  [part='form-control'] {
    display: flex;
    flex-direction: column;
    block-size: 100%;
    gap: var(--lr-space-xs);
  }
  [part~='label'] {
    ${formControlLabelTypography({ size: css`inherit`, color: css`var(--lr-color-text)` })}
    /* --lr-form-control-label-gap replaces the row gap under the label; unset, the margin is zero. */
    margin-block-end: calc(var(--lr-form-control-label-gap, var(--lr-space-xs)) - var(--lr-space-xs));
  }
  ${formControlRequiredMarker}
  /* The editor frame is the one scroll viewport. A private text measurement layer sizes the
     content track, then the real textarea fills that track instead of retaining its own native
     scroll range. That keeps caret, wheel, API scrolling, and the gutter on one coordinate system. */
  [part='editor'] {
    display: grid;
    flex: 1 1 auto;
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    block-size: 100%;
    max-block-size: var(--lr-code-editor-max-block-size, none);
    contain: size;
    /* Size containment ignores the text, so a shrink-to-fit allocation reads this width instead of
       collapsing the frame to its border; the host never grows past its container. */
    contain-intrinsic-inline-size: var(--lr-size-20rem);
    contain-intrinsic-block-size: var(
      --lr-code-editor-min-block-size,
      var(--_lr-code-editor-min-block-size)
    );
    overflow: auto;
    /* Opt-in theme-level scrollbar hooks -- each reads --lr-theme-scrollbar-* directly, with this
       scrollport's own previous literal ('auto') as the fallback, so a consumer who never sets the
       --lr-theme-* input on an ancestor sees no change. */
    scrollbar-width: var(--lr-theme-scrollbar-width, auto);
    scrollbar-gutter: var(--lr-theme-scrollbar-gutter, auto);
    scrollbar-color: var(--lr-theme-scrollbar-color, auto);
    min-block-size: var(
      --lr-code-editor-min-block-size,
      var(--_lr-code-editor-min-block-size)
    );
    border: var(--lr-border-width-thin) solid
      var(--lr-code-editor-border, var(--_lr-form-control-border-color));
    border-radius: var(--lr-code-editor-radius, var(--lr-form-control-radius));
    background: var(--lr-code-editor-fill, var(--_lr-form-control-fill));
    transition: border-color var(--lr-transition-fast);
  }
  [part='gutter'],
  .editor-measure,
  .editor-highlight,
  [part='textarea'] {
    --_lr-code-editor-padding: var(--lr-code-editor-padding, var(--lr-form-control-padding-inline));
    padding-block-start: var(--lr-code-editor-padding-block-start, var(--_lr-code-editor-padding));
    padding-block-end: var(--lr-code-editor-padding-block-end, var(--_lr-code-editor-padding));
  }
  .editor-measure,
  .editor-highlight,
  [part='textarea'] {
    padding-inline-start: var(--lr-code-editor-padding-inline-start, var(--_lr-code-editor-padding));
    padding-inline-end: var(--lr-code-editor-padding-inline-end, var(--_lr-code-editor-padding));
  }
  [part='gutter'] {
    box-sizing: border-box;
    grid-area: 1 / 1;
    min-block-size: 100%;
    align-self: start;
    position: relative;
    transform: translateX(
      var(--_lr-code-editor-gutter-scroll-translation, 0)
    );
    z-index: var(--lr-layer-content);
    padding-inline: var(--lr-space-xs);
    border-inline-end: var(--lr-border-width-thin) solid
      var(--lr-code-editor-gutter-border-color, var(--lr-color-border));
    background: var(--lr-code-editor-gutter-bg, var(--lr-code-editor-fill, var(--lr-color-surface)));
    color: var(--lr-code-editor-gutter-color, var(--lr-color-text-quiet));
    text-align: end;
    white-space: pre;
    user-select: none;
    font: inherit;
    font-family: var(--lr-code-editor-font-family, var(--lr-font-mono));
    font-size: var(
      --lr-code-editor-font-size,
      var(--lr-form-control-font-size)
    );
    line-height: var(
      --lr-code-editor-line-height,
      var(--_lr-code-editor-line-height)
    );
  }
  .editor-content {
    grid-area: 1 / 2;
    position: relative;
    align-self: start;
    box-sizing: border-box;
    inline-size: max-content;
    min-inline-size: 100%;
    block-size: 100%;
    min-block-size: 0;
  }
  :host(:not([resize='auto'])) .editor-content {
    block-size: max-content;
    min-block-size: 100%;
  }
  .editor-measure {
    direction: ltr;
    display: block;
    box-sizing: border-box;
    inline-size: max-content;
    block-size: max-content;
    min-inline-size: 100%;
    color: transparent;
    font: inherit;
    font-family: var(--lr-code-editor-font-family, var(--lr-font-mono));
    font-size: var(
      --lr-code-editor-font-size,
      var(--lr-form-control-font-size)
    );
    line-height: var(
      --lr-code-editor-line-height,
      var(--_lr-code-editor-line-height)
    );
    tab-size: var(--lr-code-editor-tab-size, var(--_lr-code-editor-tab-size));
    white-space: pre;
    pointer-events: none;
    user-select: none;
    opacity: 0;
  }
  .editor-content:where([data-wrap='soft'], [data-wrap='hard']) {
    inline-size: 100%;
    block-size: max-content;
    min-block-size: 100%;
  }
  .editor-measure:where([data-wrap='soft'], [data-wrap='hard']) {
    inline-size: 100%;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  /* Opt-in syntax highlighting: an aria-hidden copy of the source painted behind the transparent
     native textarea. The class writes its position, client size and scroll offset from the
     textarea itself, so both always lay out the same text in the same box. */
  .editor-highlight {
    position: absolute;
    direction: ltr;
    display: block;
    box-sizing: border-box;
    overflow: hidden;
    color: var(--lr-color-text);
    font: inherit;
    font-family: var(--lr-code-editor-font-family, var(--lr-font-mono));
    font-size: var(
      --lr-code-editor-font-size,
      var(--lr-form-control-font-size)
    );
    line-height: var(
      --lr-code-editor-line-height,
      var(--_lr-code-editor-line-height)
    );
    tab-size: var(--lr-code-editor-tab-size, var(--_lr-code-editor-tab-size));
    white-space: pre;
    pointer-events: none;
    user-select: none;
  }
  .editor-highlight:where([data-wrap='soft'], [data-wrap='hard']) {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  /* Token styles never change glyph metrics, or the colored text would drift from the caret.
     !important because the peer stamps these as inline style attributes. */
  .editor-highlight span {
    font-style: inherit !important;
    font-weight: inherit !important;
    text-decoration: inherit !important;
  }
  /* The peer's dual-theme markup keeps each dark token color in --shiki-dark; a dark resolved
     palette (not prefers-color-scheme) selects it. Theme data, not a library token. */
  .editor-highlight[data-dark-theme='true'] span {
    color: var(--shiki-dark, inherit) !important;
  }
  /* Token spans split text runs, and some engines neither kern nor ligate across an element
     boundary; disabling both on all three layers keeps every glyph advance identical. */
  .editor-content[data-highlighted] :is(.editor-measure, .editor-highlight, [part='textarea']) {
    font-kerning: none;
    font-variant-ligatures: none;
  }
  .editor-content[data-highlighted] [part='textarea'] {
    color: transparent;
    caret-color: var(--lr-color-text);
  }
  /* Selected text stays legible whatever the engine's selection fill opacity. */
  .editor-content[data-highlighted] [part='textarea']::selection {
    color: var(--lr-color-text);
  }
  @media (forced-colors: active) {
    .editor-highlight {
      display: none;
    }
    .editor-content[data-highlighted] [part='textarea'] {
      color: var(--lr-color-text);
    }
  }
  .editor-caret-measure {
    display: inline-block;
    inline-size: 0;
    block-size: var(--lr-size-1em);
  }
  .gutter-measure {
    visibility: hidden;
  }
  .gutter-window {
    position: absolute;
    inset-block-start: var(
      --lr-code-editor-padding-block-start,
      var(--_lr-code-editor-padding)
    );
    inset-inline: var(--lr-space-xs);
    display: block;
  }
  .gutter-line {
    position: absolute;
    inset-inline: 0;
  }
  [part='gutter'][data-has-diagnostics] {
    padding-inline-start: calc(var(--lr-space-xs) + var(--lr-size-0-75rem));
  }
  [part~='diagnostic-marker'] {
    position: absolute;
    inset-inline-start: calc(-1 * var(--lr-size-0-75rem));
    inset-block-start: 50%;
    inline-size: var(--lr-size-0-5rem);
    block-size: var(--lr-size-0-5rem);
    box-sizing: border-box;
    transform: translateY(-50%);
    pointer-events: auto;
  }
  [part~='diagnostic-marker-error'] {
    border-radius: 50%;
    background: var(--lr-color-danger);
  }
  [part~='diagnostic-marker-warning'] {
    border-radius: var(--lr-radius-xs);
    background: var(--lr-color-warning);
    transform: translateY(-50%) rotate(45deg) scale(0.85);
  }
  [part~='diagnostic-marker-info'] {
    border-radius: 50%;
    border: var(--lr-border-width-medium) solid var(--lr-color-brand);
    background: transparent;
  }
  [part='diagnostics'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-2xs);
    margin: 0;
    padding: 0;
    list-style: none;
    min-inline-size: 0;
    max-inline-size: 100%;
    font-size: var(--lr-font-size-sm);
  }
  [part~='diagnostic'] {
    display: flex;
    align-items: baseline;
    gap: var(--lr-space-xs);
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    border-radius: var(--lr-radius-xs);
    border-inline-start: var(--lr-border-width-medium) solid var(--lr-color-border);
    background: var(--lr-color-surface-raised);
    color: var(--lr-color-text);
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  [part~='diagnostic-error'] {
    border-inline-start-color: var(--lr-color-danger);
    color: var(--lr-color-danger);
  }
  [part~='diagnostic-warning'] {
    border-inline-start-color: var(--lr-color-warning);
  }
  [part~='diagnostic-info'] {
    border-inline-start-color: var(--lr-color-brand);
  }
  .diagnostic-icon {
    display: inline-flex;
    flex: 0 0 auto;
    align-self: center;
  }
  [part='diagnostic-line'] {
    flex: 0 0 auto;
    font-family: var(--lr-code-editor-font-family, var(--lr-font-mono));
    font-variant-numeric: tabular-nums;
    font-weight: var(--lr-font-weight-semibold);
  }
  [part='diagnostic-message'] {
    flex: 1 1 auto;
    min-inline-size: 0;
    color: var(--lr-color-text);
  }
  @media (forced-colors: active) {
    [part~='diagnostic-marker-error'] {
      forced-color-adjust: none;
      background: Highlight;
      border: var(--lr-border-width-thin) solid Highlight;
    }
    [part~='diagnostic-marker-warning'] {
      background: CanvasText;
      border: var(--lr-border-width-thin) solid CanvasText;
    }
    [part~='diagnostic-marker-info'] {
      border-color: CanvasText;
    }
    [part~='diagnostic'] {
      border: var(--lr-border-width-thin) solid CanvasText;
      border-inline-start-width: var(--lr-border-width-medium);
    }
    [part~='diagnostic-error'] {
      border-inline-start-color: Highlight;
    }
    [part~='diagnostic-warning'] {
      border-inline-start-style: dashed;
    }
    [part~='diagnostic-info'] {
      border-inline-start-style: dotted;
    }
  }
  /* --lr-code-editor-tab-size is the single channel for tab width: the class writes that token
     on the shared content wrapper only when tabSize was explicitly assigned, so both native text
     and measurement inherit the same width. An untouched tabSize leaves
     a host-level override in charge instead of losing to an inline tab-size declaration. */
  [part='textarea'] {
    direction: ltr;
    display: block;
    position: absolute;
    inset: 0;
    box-sizing: border-box;
    inline-size: 100%;
    min-inline-size: 0;
    block-size: 100%;
    min-block-size: 0;
    overflow: hidden;
    resize: both;
    border: 0;
    outline: 0;
    background: transparent;
    color: var(--lr-color-text);
    font: inherit;
    font-family: var(--lr-code-editor-font-family, var(--lr-font-mono));
    font-size: var(
      --lr-code-editor-font-size,
      var(--lr-form-control-font-size)
    );
    line-height: var(
      --lr-code-editor-line-height,
      var(--_lr-code-editor-line-height)
    );
    tab-size: var(--lr-code-editor-tab-size, var(--_lr-code-editor-tab-size));
  }
  [part='textarea']:focus-visible {
    ${focusRingInwardOffset}
  }
  /* The opt-in focus halo, on the frame that owns the border rather than the borderless absolute
     textarea inside it, and on :focus-within since the frame itself is never the focused element.
     The outline above is the accessibility answer to keyboard focus and stays unchanged; unset,
     this resolves to none, so the rule paints nothing by default. */
  [part='editor']:focus-within {
    ${formControlFocusHalo}
  }
  [part='textarea']::placeholder {
    color: var(--lr-color-text-quiet);
  }
  /* Mirrors lr-checkbox's [part='base']:hover [part='box'] -- the focus-visible outline above
     cues keyboard users that this is the interactive surface, and :hover cues mouse users through
     the editor frame's border, guarded off while disabled so it never implies the frame is still
     interactive. */
  /* no-pressed-state: the editor frame is a text surface, not a push target -- pointer-down
     places a caret, and the border cue belongs to hover and :focus-visible. */
  :host(:not(:disabled)) [part='editor']:hover {
    border-color: var(--lr-code-editor-hover-border-color, var(--lr-color-brand));
  }
  ${formControlSupportingTone}
  :host(:state(user-invalid)) [part='editor'],
  :host([data-invalid]) [part='editor'] {
    border-color: var(--lr-code-editor-invalid-border-color, var(--lr-form-control-invalid-border-color, var(--lr-color-danger)));
  }
  /* :host(:disabled), not :host([disabled]): as a form-associated custom element (FormAssociated
     mixin -> static formAssociated = true) the UA computes :disabled like a native control, from
     its own disabled content attribute or an ancestor <fieldset disabled>'s cascade. The
     attribute selector caught only the first, so a fieldset-disabled editor rendered at full
     opacity with a normal cursor even though effectiveDisabled gated the internal <textarea>.
     Same fix as lr-chat-composer. */
  :host(:disabled) {
    opacity: var(--lr-opacity-disabled);
    cursor: not-allowed;
  }
  [part='form-control'],
  [part~='form-control-label'],
  [part='hint'],
  [part='error'] {
    ${formControlTextWrap}
  }
  ${formControlLabelDisplay}
  ${formControlLabelPlacement}
`;
