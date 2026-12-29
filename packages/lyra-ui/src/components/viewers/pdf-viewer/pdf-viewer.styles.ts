import { activeFill, disabledControl, focusRingShorthand, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { forcedColorsInteractiveOutline, forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { nativeControlSurface } from '../../../internal/native-control-surface.styles.js';
import { viewerFillStyles } from '../../../internal/viewer-fill.styles.js';
import { viewerErrorStyles } from '../viewer-frame.js';
import { noticeText } from '../../../internal/layout-fragments.styles.js';

export const styles: CSSResultGroup = [
  viewerErrorStyles,
  css`
  :host {
    display: block;
    min-inline-size: 0;
    --_lr-pdf-viewer-height: var(--lr-size-24rem);
    --_lr-pdf-viewer-highlight-shift: -50%;
  }
  :host(:dir(rtl)) {
    --_lr-pdf-viewer-highlight-shift: 50%;
  }
  [part="toolbar"] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-s);
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    background: var(--lr-pdf-viewer-toolbar-bg, var(--lr-color-brand-quiet));
    font-size: var(--lr-font-size-sm);
    flex-wrap: wrap;
  }
  :host([toolbar='compact']) [part="toolbar"] {
    flex-wrap: nowrap;
    overflow-x: auto;
    gap: var(--lr-space-xs);
  }
  :host([toolbar='compact']) button {
    flex: none;
  }
  :host([toolbar='compact']) [part="previous-button"],
  :host([toolbar='compact']) [part="next-button"],
  :host([toolbar='compact']) [part="zoom-out-button"],
  :host([toolbar='compact']) [part="zoom-in-button"] {
    ${iconCentring}
    padding: 0;
  }
  .toolbar-icon {
    display: inline-flex;
  }
  .previous-icon {
    transform: rotate(180deg);
  }
  :host(:dir(rtl)) .previous-icon {
    transform: rotate(0deg);
  }
  :host(:dir(rtl)) .next-icon {
    transform: rotate(180deg);
  }
  [part="toolbar"] button {
    --_lr-pdf-viewer-button-hover-bg: var(--lr-pdf-viewer-toolbar-button-hover-bg, var(--lr-color-surface));
    display: inline-flex;
    align-items: center;
    justify-content: center;
    ${iconHitTarget}
    border: none;
    border-radius: var(--lr-radius);
    background: transparent;
    color: var(--lr-color-text);
    font: inherit;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part="toolbar"] button:where([part="previous-button"], [part="next-button"]) {
    --_lr-pdf-viewer-button-hover-bg: var(
      --lr-viewer-pager-button-hover-bg,
      var(--lr-pdf-viewer-toolbar-button-hover-bg, var(--lr-color-surface))
    );
  }
  [part="toolbar"] button:hover:not(:disabled) {
    background: var(--_lr-pdf-viewer-button-hover-bg);
  }
  [part="toolbar"] button:active:not(:disabled) {
    background: ${activeFill('var(--_lr-pdf-viewer-button-hover-bg)')};
  }
  [part="toolbar"] button:disabled {
    ${disabledControl}
  }
  [part="toolbar"] button:focus-visible {
    ${focusRingShorthand}
  }
  [part="page-indicator"],
  [part="zoom-indicator"] {
    color: var(--lr-color-text);
    white-space: nowrap;
  }
  [part="pages"] {
    --lr-virtual-list-height: var(
      --lr-pdf-viewer-height,
      var(--_lr-pdf-viewer-height)
    );
    /* Page rows sit over the shared canvas backdrop below rather than painting an active-row band
       across only the current page's height. */
    --lr-virtual-list-active-row-bg: transparent;
  }
  lr-virtual-list::part(base) {
    overflow-x: auto;
    background: var(--lr-color-neutral-fill-quiet);
  }
  /* fill: the host and base take a definite parent's block size; the toolbar keeps its own row and
     the page list flexes into the rest. A flexed item's size is definite, so the list's own 100%
     viewport resolves against it and the list -- not an outer container -- scrolls. */
  ${viewerFillStyles('[part="pages"]')}
  :host([fill]) [part="pages"] {
    --lr-virtual-list-height: 100%;
  }
  /* Everything below renders through <lr-virtual-list>'s renderItem, into that element's own
     shadow root, so a bare [part='x'] can never reach across the boundary and every page-level
     rule goes through ::part(). ::part() also takes no descendant combinator, hence the canvas and
     the generated text runs carrying their own part names instead of page/text-layer
     descendants. */
  lr-virtual-list::part(page) {
    position: relative;
    display: flex;
    /* Centers a fitting page but falls back to the logical start when it overflows, so neither
       edge becomes unreachable through the scroll container. */
    justify-content: safe center;
    inline-size: max-content;
    min-inline-size: 100%;
    padding-block: var(--lr-space-m);
  }
  /* direction:ltr so the canvas 2D context (ctx.direction defaults to 'inherit', the element's
     computed direction) lays PDF.js's explicitly-positioned glyphs out LTR. Under an ancestor
     dir="rtl" the inherited RTL reorders and overlaps the painted text ("Hello, world!" ->
     "H e lb world!"); a PDF's text position is absolute and encoded in the file, never a function
     of the surrounding UI direction. Scoped to the canvas alone, leaving the text-layer's own RTL
     centering (below) untouched. */
  lr-virtual-list::part(page-canvas) {
    box-shadow: 0 0 0 var(--lr-border-width-thin) var(--lr-color-border-subtle);
    direction: ltr;
  }
  lr-virtual-list::part(page-error) {
    position: absolute;
    inset-block-start: var(--lr-space-m);
    inset-inline-start: 50%;
    translate: -50% 0;
    align-items: center;
    justify-content: center;
    min-inline-size: var(--lr-size-12rem);
    min-block-size: var(--lr-size-12rem);
    padding: var(--lr-space-l);
    border: var(--lr-border-width-thin) solid var(--lr-color-danger);
    background: var(--lr-color-surface);
    color: var(--lr-color-danger);
    text-align: center;
  }
  :host(:dir(rtl)) lr-virtual-list::part(page-error) {
    translate: 50% 0;
  }
  lr-virtual-list::part(page-error-visible) {
    display: flex;
  }
  lr-virtual-list::part(text-layer) {
    position: absolute;
    inset-block-start: var(--lr-space-m);
    inset-inline-start: 50%;
    /* Not transform: the renderer turns the layer of a rotated page with that. */
    translate: -50% 0;
    overflow: hidden;
    /* Must resolve to 1: PDF.js positions each text run assuming the line box
       exactly equals the glyph height, so selection aligns with the canvas. */
    line-height: var(--lr-line-height-none);
    opacity: 1;
    /* Nothing in this layer ever paints: it is an invisible, selectable overlay over glyphs the
       canvas already painted. The per-run rule below cannot carry that alone -- part='text-span'
       is stamped onto PDF.js's generated runs only after render() resolves, so runs are
       unreachable while the layer builds, and permanently for any left by a render that aborted
       partway. Transparency on the container becomes the inherited default for whatever PDF.js
       creates here, parted or not; the runs and search marks re-declare it and are unaffected. */
    color: transparent;
  }
  :host(:dir(rtl)) lr-virtual-list::part(text-layer) {
    translate: 50% 0;
  }
  /* PDF.js's TextLayer sets only inline left/top percentages and CSS custom properties on each
     generated span; the rest -- invisible-but-selectable over the already-painted canvas glyphs,
     and sizing/rotating/skewing each run to match the page -- is expected from the surrounding
     stylesheet, normally web/pdf_viewer.css's .textLayer rules. Ported here since that stylesheet
     isn't shipped with the pdfjs-dist peer. */
  lr-virtual-list::part(text-span) {
    position: absolute;
    color: transparent;
    white-space: pre;
    cursor: text;
    user-select: text;
    transform-origin: 0 0;
    /* PDF.js puts the browser's minimum font size in --min-font-size: runs are set that much larger
       and scaled back down, so small text keeps its place too. */
    font-size: calc(var(--total-scale-factor, 1) * var(--min-font-size, 1) * var(--font-height));
    transform: rotate(var(--rotate, 0deg)) scaleX(var(--scale-x, 1)) scale(calc(1 / var(--min-font-size, 1)));
  }
  /* On the text run itself, not its text-layer container: a highlight pseudo matches against the
     element the selected text originates in, so targeting the run relies on no highlight
     inheritance from an ancestor. */
  lr-virtual-list::part(text-span)::selection {
    background: var(--lr-pdf-viewer-text-selection-bg, var(--lr-color-brand-quiet));
  }
  /* Text-transparent like every other text-layer run above, so only the highlighted background
     shows and the canvas's own painted glyphs stay the visible text. ::part() matches with part~=
     semantics, so the active match's two-name part list is reached by naming each part
     separately. The layer lies over the canvas, so an opaque fill would hide the found word: the
     default fills are translucent and an outline marks the active match. */
  lr-virtual-list::part(search-match) {
    background: var(
      --lr-pdf-viewer-search-match-bg,
      color-mix(in srgb, var(--lr-color-warning) 30%, transparent)
    );
    color: transparent;
    border-radius: var(--lr-radius-xs);
  }
  lr-virtual-list::part(search-match-active) {
    background: var(
      --lr-pdf-viewer-search-match-active-bg,
      color-mix(in srgb, var(--lr-color-warning) 45%, transparent)
    );
    outline: var(--lr-border-width-medium) solid var(--lr-color-warning);
  }
  /* Annotation tools: a second toolbar row with the same button treatment as the pager row. */
  [part="annotation-toolbar"] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    background: var(--lr-pdf-viewer-toolbar-bg, var(--lr-color-brand-quiet));
    font-size: var(--lr-font-size-sm);
  }
  [part~="annotation-tool"],
  [part="comment-editor"] button,
  .signature-actions button {
    --_lr-pdf-viewer-button-hover-bg: var(--lr-pdf-viewer-toolbar-button-hover-bg, var(--lr-color-surface));
    display: inline-flex;
    align-items: center;
    justify-content: center;
    ${iconHitTarget}
    padding-inline: var(--lr-space-s);
    border: var(--lr-border-width-thin) solid transparent;
    border-radius: var(--lr-radius);
    background: transparent;
    color: var(--lr-color-text);
    font: inherit;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part~="annotation-tool-pressed"] {
    --_lr-pdf-viewer-button-hover-bg: var(--lr-pdf-viewer-toolbar-button-hover-bg, ${hoverFill('var(--lr-color-surface)')});
    border-color: var(--lr-color-brand);
    background: var(--lr-color-surface);
  }
  [part~="annotation-tool"]:hover:not([aria-disabled='true']),
  [part="comment-editor"] button:hover:not([aria-disabled='true']),
  .signature-actions button:hover:not([aria-disabled='true']) {
    background: var(--_lr-pdf-viewer-button-hover-bg);
  }
  [part~="annotation-tool"]:active:not([aria-disabled='true']),
  [part="comment-editor"] button:active:not([aria-disabled='true']),
  .signature-actions button:active:not([aria-disabled='true']) {
    background: ${activeFill('var(--_lr-pdf-viewer-button-hover-bg)')};
  }
  [part~="annotation-tool"][aria-disabled='true'],
  [part="comment-editor"] button[aria-disabled='true'],
  .signature-actions button[aria-disabled='true'] {
    ${disabledControl}
  }
  [part~="annotation-tool"]:focus-visible,
  [part="comment-editor"] button:focus-visible,
  [part="comment-editor"] textarea:focus-visible,
  .signature-actions button:focus-visible {
    ${focusRingShorthand}
  }
  [part="comment-editor"] {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--lr-space-s);
    padding: var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }
  [part="comment-editor"] label {
    display: flex;
    flex: 1 1 var(--lr-size-12rem);
    flex-direction: column;
    gap: var(--lr-space-2xs);
    min-inline-size: 0;
  }
  [part="comment-editor"] textarea {
    ${nativeControlSurface}
    min-block-size: var(--lr-size-4rem);
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-radius: var(--lr-radius-xs);
    resize: vertical;
  }
  [part="comment-editor"] textarea:hover {
    border-color: var(--lr-color-text-quiet);
  }
  [part="annotation-error"] {
    margin: 0;
    padding: var(--lr-space-xs) var(--lr-space-s);
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
  }
  .signature-actions {
    display: flex;
    justify-content: end;
    gap: var(--lr-space-s);
  }
  /* Page overlays share the text layer's box: centred over the canvas and sized to the viewport
     inline. Inside a layer, page geometry is physical because a PDF page never mirrors; pin
     physical left: 50% alongside direction: ltr so centering agrees across engines under RTL. */
  lr-virtual-list::part(annotation-layer),
  lr-virtual-list::part(annotation-targets),
  lr-virtual-list::part(annotation-surface),
  lr-virtual-list::part(form-layer),
  lr-virtual-list::part(link-layer) {
    position: absolute;
    inset-block-start: var(--lr-space-m);
    left: 50%;
    transform: translateX(-50%);
    direction: ltr;
  }
  lr-virtual-list::part(annotation-layer),
  lr-virtual-list::part(annotation-targets) {
    overflow: visible;
    pointer-events: none;
  }
  lr-virtual-list::part(form-layer),
  lr-virtual-list::part(link-layer) {
    pointer-events: none;
  }
  lr-virtual-list::part(pdf-link) {
    position: absolute;
    margin: 0;
    padding: 0;
    border: none;
    border-radius: var(--lr-radius-xs);
    background: transparent;
    cursor: pointer;
    pointer-events: auto;
    ${interactiveTransition}
  }
  lr-virtual-list::part(pdf-link):hover {
    background: color-mix(in oklab, var(--lr-color-brand), transparent 88%);
  }
  lr-virtual-list::part(pdf-link):active {
    background: color-mix(in oklab, var(--lr-color-brand), transparent 76%);
  }
  lr-virtual-list::part(pdf-link):focus-visible {
    ${focusRingShorthand}
  }
  lr-virtual-list::part(annotation-highlight) {
    fill: var(--lr-pdf-viewer-annotation-highlight-color, var(--lr-color-warning));
    fill-opacity: 0.4;
    forced-color-adjust: none;
  }
  lr-virtual-list::part(annotation-ink),
  lr-virtual-list::part(annotation-rect),
  lr-virtual-list::part(annotation-draft) {
    fill: none;
    stroke: var(--lr-pdf-viewer-annotation-ink-color, var(--lr-color-danger));
    stroke-width: var(--lr-border-width-medium);
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  lr-virtual-list::part(annotation-signature) {
    fill: none;
    stroke: var(--lr-pdf-viewer-annotation-signature-color, var(--lr-color-text));
    stroke-width: var(--lr-border-width-medium);
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  lr-virtual-list::part(annotation-note) {
    fill: var(--lr-pdf-viewer-annotation-note-color, var(--lr-color-brand));
    stroke: var(--lr-color-surface);
    stroke-width: var(--lr-border-width-thin);
  }
  lr-virtual-list::part(annotation-active) {
    stroke: var(--lr-pdf-viewer-annotation-active-color, var(--lr-focus-ring-color));
    stroke-width: var(--lr-border-width-thick);
  }
  lr-virtual-list::part(annotation) {
    position: absolute;
    margin: 0;
    padding: 0;
    border: none;
    border-radius: var(--lr-radius-xs);
    background: transparent;
    pointer-events: none;
  }
  /* no-pressed-state: annotation targets ignore the pointer; the annotation surface hit-tests
     pointer selection, so a press never lands on a target. */
  lr-virtual-list::part(annotation):hover {
    background: transparent;
  }
  lr-virtual-list::part(annotation):focus-visible {
    ${focusRingShorthand}
  }
  lr-virtual-list::part(annotation-surface) {
    cursor: crosshair;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
  }
  /* no-pressed-state: a press on the surface starts a drawing or selects the annotation under the
     pointer, and the live draft or the active outline is the press feedback. */
  lr-virtual-list::part(annotation-surface):hover {
    cursor: crosshair;
  }
  lr-virtual-list::part(annotation-surface):focus-visible {
    ${focusRingShorthand}
  }
  lr-virtual-list::part(annotation-draft-layer) {
    display: block;
    inline-size: 100%;
    block-size: 100%;
  }
  lr-virtual-list::part(annotation-marker) {
    stroke: var(--lr-pdf-viewer-annotation-active-color, var(--lr-focus-ring-color));
    stroke-width: var(--lr-border-width-medium);
  }
  lr-virtual-list::part(form-field) {
    position: absolute;
    margin: 0;
    padding: 0 var(--lr-space-2xs);
    /* A fillable field must be identifiable against the page (3:1 non-text contrast). */
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    background: var(--lr-pdf-viewer-form-field-bg, var(--lr-color-brand-quiet));
    color: var(--lr-color-text);
    font-family: inherit;
    line-height: var(--lr-line-height-none);
    unicode-bidi: plaintext;
    pointer-events: auto;
  }
  /* no-pressed-state: text, choice, checkbox and radio fields answer a press natively with the
     caret, menu or mark; the signature button below has its own pressed fill. */
  lr-virtual-list::part(form-field):hover:not(:disabled) {
    border-color: var(--lr-color-text-quiet);
  }
  /* A read-only text field takes no input; checkboxes, radios and lists always match :read-only,
     so the restore is scoped to the text part. */
  lr-virtual-list::part(form-field-text):read-only:hover,
  lr-virtual-list::part(form-field-text):read-only:active {
    border-color: var(--lr-color-border);
  }
  /* Read-only PDF fields render disabled but still carry document content: they stay legible
     and only lose their interactive affordances. */
  lr-virtual-list::part(form-field):disabled {
    cursor: default;
  }
  lr-virtual-list::part(form-field):focus-visible {
    ${focusRingShorthand}
  }
  lr-virtual-list::part(form-field-checkbox),
  lr-virtual-list::part(form-field-radio) {
    accent-color: var(--lr-color-brand);
  }
  lr-virtual-list::part(form-field-signature) {
    --_lr-pdf-viewer-signature-bg: var(--lr-pdf-viewer-form-field-bg, var(--lr-color-brand-quiet));
    overflow: hidden;
    background: var(--_lr-pdf-viewer-signature-bg);
    cursor: pointer;
    font-size: var(--lr-font-size-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
    ${interactiveTransition}
  }
  lr-virtual-list::part(form-field-signature):hover:not(:disabled) {
    background: ${hoverFill('var(--_lr-pdf-viewer-signature-bg)')};
  }
  lr-virtual-list::part(form-field-signature):active:not(:disabled) {
    background: ${activeFill('var(--_lr-pdf-viewer-signature-bg)')};
  }
  lr-virtual-list::part(form-field-signature):disabled {
    background: var(--_lr-pdf-viewer-signature-bg);
    cursor: default;
  }
  lr-virtual-list::part(form-limit) {
    position: absolute;
    inset-block-start: 0;
    inset-inline: 0;
    margin: 0;
    padding: var(--lr-space-2xs) var(--lr-space-s);
    background: var(--lr-color-surface);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  .empty-note {
    margin: 0;
    padding: var(--lr-space-l);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-md-sm);
    text-align: center;
  }
  @media (forced-colors: active) {
    lr-virtual-list::part(search-match) {
      forced-color-adjust: none;
      background: transparent;
      outline: var(--lr-border-width-thin) solid Mark;
    }
    lr-virtual-list::part(search-match-active) {
      outline: var(--lr-border-width-thick) solid Highlight;
    }
    [part="toolbar"] button:disabled,
    [part~="annotation-tool"][aria-disabled='true'],
    [part="comment-editor"] button[aria-disabled='true'],
    .signature-actions button[aria-disabled='true'] {
      opacity: 1;
      color: GrayText;
    }
  }
  ${forcedColorsInteractiveOutline(`lr-virtual-list::part(pdf-link), lr-virtual-list::part(form-field-signature):not(:disabled),
    [part="toolbar"] button:not(:disabled), [part="comment-editor"] button:not([aria-disabled='true']), .signature-actions button:not([aria-disabled='true']),
    [part~="annotation-tool"]:not([part~="annotation-tool-pressed"], [aria-disabled='true'])`)}
  ${forcedColorsPart('[part~="annotation-tool-pressed"]:not([aria-disabled="true"]), [part~="annotation-tool-pressed"]:hover:not([aria-disabled="true"]), [part~="annotation-tool-pressed"]:active:not([aria-disabled="true"])')}
  [part='limit'] {
    ${noticeText}
  }
`,
];
