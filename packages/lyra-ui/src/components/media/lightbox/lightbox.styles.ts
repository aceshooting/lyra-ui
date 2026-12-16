import { dialogChrome, dialogOpenHost } from '../../../internal/modal-surface.styles.js';
import { activeFill, disabledControl, focusRingOffset, focusRingShorthand, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css } from 'lit';
import { modalHostStyles } from '../../../internal/native-modal-carrier.styles.js';
import { compactContainerQuery, wideContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { inlineSizeContainer } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    --_lr-lightbox-overlay-color: var(--backdrop-color, var(--lr-color-overlay-strong));
    --_lr-lightbox-control-bg: var(--controls-background, var(--lr-color-neutral));
    --_lr-lightbox-control-color: var(--controls-color, var(--lr-color-on-neutral));
    ${modalHostStyles}
    max-inline-size: none;
    max-block-size: none;
    ${inlineSizeContainer}
    ${dialogChrome}
  }
  ${dialogOpenHost}
  :host([data-closing]) {
    display: flex;
    pointer-events: none;
  }
  [part="surface"] {
    display: contents;
  }
  /* Only slotted items use the default slot; data-mode children stay unrendered as before. */
  :host(:not([data-items])) slot:not([name]) {
    display: none;
  }
  /* Slotted items keep the host inline on the page; only the viewer layer is a viewport overlay. */
  :host([data-items]),
  :host([data-items][open]),
  :host([data-items][data-closing]) {
    display: contents;
    position: static;
    padding: 0;
  }
  :host([data-items]) [part="surface"] {
    display: none;
  }
  :host([data-items][open]) [part="surface"],
  :host([data-items][data-closing]) [part="surface"] {
    display: flex;
    position: fixed;
    inset: 0;
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-modal));
    ${inlineSizeContainer}
    ${dialogChrome}
  }
  :host([data-items][data-closing]:not([open])) [part="surface"] {
    pointer-events: none;
  }
  [part="backdrop"] {
    position: absolute;
    inset: 0;
    background: var(
      --lr-lightbox-overlay-color,
      var(--_lr-lightbox-overlay-color)
    );
    backdrop-filter: var(--backdrop-filter, none);
  }
  [part~="panel"] {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--spacing, var(--lr-space-s));
    inline-size: 100%;
    block-size: 100%;
    min-inline-size: 0;
    min-block-size: 0;
    white-space: normal;
    text-transform: none;
    letter-spacing: normal;
    outline: none;
  }
  [part="toolbar"] {
    display: flex;
    align-items: center;
    flex: 0 0 auto;
    flex-wrap: wrap;
    gap: var(--lr-space-s);
  }
  [part="counter"] {
    display: inline-block;
    min-inline-size: 0;
    max-inline-size: 60%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-radius: var(--lr-radius);
    background: var(--lr-lightbox-control-bg, var(--_lr-lightbox-control-bg));
    color: var(--lr-lightbox-control-color, var(--_lr-lightbox-control-color));
    font-size: var(--lr-font-size-sm);
  }
  [part="actions"] {
    display: flex;
    align-items: center;
    flex: 1 1 0;
    flex-wrap: wrap;
    justify-content: flex-end;
    min-inline-size: 0;
    max-inline-size: 100%;
    gap: var(--lr-space-xs);
    margin-inline-start: auto;
  }
  slot[name="actions"]::slotted(*) {
    box-sizing: border-box;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
  [part="actions"][hidden] {
    display: none;
  }
  [part="source-retry"],
  [part="zoom-button"],
  [part="close-button"],
  [part~="previous-button"],
  [part~="next-button"] {
    font: inherit;
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    ${iconHitTarget}
    border: none;
    border-radius: var(--lr-radius-pill);
    --_lr-lightbox-control-hover-bg: var(--lr-lightbox-control-hover-bg, var(--lr-color-brand-quiet));
    --_lr-lightbox-control-hover-color: var(--lr-lightbox-control-hover-color, var(--lr-color-brand));
    background: var(--lr-lightbox-control-bg, var(--_lr-lightbox-control-bg));
    color: var(--lr-lightbox-control-color, var(--_lr-lightbox-control-color));
    cursor: pointer;
    transition: var(--lr-transition-interactive);
  }
  /* After the shared rule, whose font shorthand resets line-height. The icon-only controls take
     the shared centring rule, whose zero line-height keeps an inherited tall line box from growing
     past the hit-area square. The labelled retry action keeps its leading. */
  [part="zoom-button"],
  [part="close-button"],
  [part~="previous-button"],
  [part~="next-button"] {
    ${iconCentring}
  }
  [part="close-button"] {
    margin-inline-start: var(--lr-space-xs);
  }
  :where([part="source-retry"]):hover,
  :where([part="zoom-button"]):hover,
  :where([part="close-button"]):hover,
  :where([part~="previous-button"]):hover:where(:not(:disabled)),
  :where([part~="next-button"]):hover:where(:not(:disabled)) {
    background: var(--_lr-lightbox-control-hover-bg);
    color: var(--_lr-lightbox-control-hover-color);
  }
  :where([part="source-retry"]):active,
  :where([part="zoom-button"]):active,
  :where([part="close-button"]):active,
  :where([part~="previous-button"]):active:where(:not(:disabled)),
  :where([part~="next-button"]):active:where(:not(:disabled)) {
    background: var(
      --lr-lightbox-control-active-bg,
      ${activeFill('var(--_lr-lightbox-control-hover-bg)')}
    );
    color: var(--lr-lightbox-control-active-color, var(--_lr-lightbox-control-hover-color));
  }
  [part="source-retry"]:focus-visible,
  [part="zoom-button"]:focus-visible,
  [part="close-button"]:focus-visible,
  [part~="previous-button"]:focus-visible,
  [part~="next-button"]:focus-visible {
    ${focusRingShorthand}
  }
  [part~="previous-button"]:disabled,
  [part~="next-button"]:disabled {
    ${disabledControl}
  }
  [part="close-button"] svg,
  [part="zoom-button"] svg,
  [part="previous-glyph"],
  [part="next-glyph"] {
    display: block;
  }
  [part="close-button"] > span,
  [part="zoom-button"] > span {
    display: inline-flex;
  }
  [part="source-loading"], [part="source-error"] {
    position: absolute;
    inset: var(--lr-space-l);
    z-index: var(--lr-layer-content);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: var(--lr-space-s);
    color: var(--lr-lightbox-status-color, var(--lr-color-on-strong-overlay));
    overflow-wrap: anywhere;
  }
  [part="source-retry"] { padding-inline: var(--lr-space-s); }
  .media-layout {
    display: contents;
  }
  .media-layout[data-details-placement] {
    display: flex;
    flex: 1 1 0;
    min-block-size: 0;
    gap: var(--spacing, var(--lr-space-s));
  }
  [part="details"] {
    box-sizing: border-box;
    flex: 0 1 min(35%, var(--lr-size-20rem));
    min-inline-size: 0;
    min-block-size: 0;
    overflow: auto;
    overscroll-behavior: contain;
    overflow-wrap: anywhere;
    padding: var(--lr-space-s);
    border-radius: var(--lr-radius);
    background: var(--lr-lightbox-control-bg, var(--_lr-lightbox-control-bg));
    color: var(--lr-lightbox-control-color, var(--_lr-lightbox-control-color));
  }
  [part="details"][hidden] {
    display: none;
  }
  [part="details"]:focus-visible {
    ${focusRingShorthand}
  }
  .media-layout[data-details-placement="bottom"] {
    flex-direction: column;
  }
  .media-layout[data-details-placement="bottom"] [part="details"] {
    flex-basis: auto;
    max-block-size: 40%;
  }
  @container ${wideContainerQuery} {
    .media-layout[data-details-placement="end"] {
      flex-direction: column;
    }
    .media-layout[data-details-placement="end"] [part="details"] {
      flex-basis: auto;
      max-block-size: 40%;
    }
  }
  [part~="stage"] {
    position: relative;
    touch-action: pan-y pinch-zoom;
    flex: 1 1 auto;
    min-inline-size: 0;
    min-block-size: 0;
  }
  slot[name="stage-overlay"]:not([hidden]) {
    display: block;
    position: absolute;
    inset: 0;
    isolation: isolate;
    pointer-events: none;
  }
  [part="slide"] {
    display: block;
    inline-size: 100%;
    block-size: 100%;
    min-inline-size: 0;
    min-block-size: 0;
    border-radius: var(--media-border-radius, var(--lr-lightbox-media-radius, 0));
    overflow: hidden;
  }
  [part="slide"][data-dragging] {
    will-change: transform;
  }
  slot[name="slide-content"] {
    display: grid;
    place-items: center;
    container-type: size;
    inline-size: 100%;
    block-size: 100%;
  }
  slot[name="slide-content"]::slotted(*) {
    box-sizing: border-box;
    inline-size: 100%;
    block-size: 100%;
    overflow: auto;
  }
  /* An item with width and height keeps its proportions, as large as the slide allows. */
  slot[name="slide-content"]::slotted([data-ratio]) {
    inline-size: min(100cqi, 100cqb * var(--_lr-lightbox-slide-ratio));
    block-size: auto;
    aspect-ratio: var(--_lr-lightbox-slide-ratio);
  }
  lr-pan-zoom[part~="frame"] {
    display: block;
    inline-size: 100%;
    block-size: 100%;
  }
  lr-pan-zoom[part~="frame"][hidden] {
    display: none;
  }
  [part="video"] {
    display: block;
    inline-size: 100%;
    block-size: 100%;
    object-fit: contain;
    background: var(--lr-lightbox-overlay-color, var(--_lr-lightbox-overlay-color));
  }
  [part~="thumbnails"] {
    display: flex;
    flex: 0 0 auto;
    gap: var(--lr-space-xs);
    overflow-x: auto;
    overflow-y: hidden;
    padding-block: var(--lr-space-xs);
  }
  /* Auto margins centre a short strip but collapse to zero once it overflows, so the first
     thumbnail stays at the scroll origin instead of in unreachable negative overflow. */
  [part~="thumbnail"]:first-child {
    margin-inline-start: auto;
  }
  [part~="thumbnail"]:last-child {
    margin-inline-end: auto;
  }
  [part~="thumbnail"] {
    flex: 0 0 auto;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: var(--thumbnail-size, var(--lr-lightbox-thumbnail-size, var(--lr-size-3-5rem)));
    block-size: var(--thumbnail-size, var(--lr-lightbox-thumbnail-size, var(--lr-size-3-5rem)));
    min-inline-size: var(--thumbnail-size, var(--lr-lightbox-thumbnail-size, var(--lr-icon-button-size)));
    min-block-size: var(--thumbnail-size, var(--lr-lightbox-thumbnail-size, var(--lr-icon-button-size)));
    padding: 0;
    overflow: hidden;
    border: var(--lr-border-width-thin) solid transparent;
    border-radius: var(--lr-radius);
    background: var(--lr-lightbox-control-bg, var(--_lr-lightbox-control-bg));
    color: var(--lr-lightbox-control-color, var(--_lr-lightbox-control-color));
    cursor: pointer;
    opacity: 0.7;
    transition: var(--lr-transition-interactive);
  }
  [part~="thumbnail"] img {
    inline-size: 100%;
    block-size: 100%;
    object-fit: cover;
  }
  [part~="thumbnail"]:hover {
    opacity: 1;
  }
  [part~="thumbnail"]:active {
    opacity: 0.85;
  }
  [part~="thumbnail"]:focus-visible {
    ${focusRingShorthand}
  }
  [part~="thumbnail-active"] {
    opacity: 1;
    border-color: var(--lr-lightbox-control-color, var(--_lr-lightbox-control-color));
  }
  [part~="previous-button"],
  [part~="next-button"] {
    position: absolute;
    inset-block-start: 50%;
    transform: translateY(-50%);
    z-index: var(--lr-layer-content);
  }
  [part~="previous-button"] {
    inset-inline-start: var(--lr-space-s);
  }
  [part~="next-button"] {
    inset-inline-end: var(--lr-space-s);
  }
  /* Rotate the wrapping part element, not the icon -- rotate(180deg) matches
     pagination.styles.ts's previous-icon/next-icon recipe for a chevronIcon()-based prev/next
     pair; carousel's scaleX(-1) recipe is for its literal ‹/› glyphs, a different base case. */
  [part="previous-glyph"] {
    transform: rotate(180deg);
  }
  [part="next-glyph"] {
    transform: rotate(0deg);
  }
  :host(:dir(rtl)) [part="previous-glyph"] {
    transform: rotate(0deg);
  }
  :host(:dir(rtl)) [part="next-glyph"] {
    transform: rotate(180deg);
  }
  [part="caption"] {
    flex: 0 0 auto;
    margin: 0;
    max-inline-size: 100%;
    max-block-size: var(--lr-size-8rem);
    /* overflow-x paired with overflow-y so a caption that never actually overflows horizontally
       (max-inline-size + overflow-wrap already prevent that) cannot show a spurious empty
       horizontal scrollbar from sub-pixel rounding on a single-axis overflow: auto. */
    overflow-x: hidden;
    overflow-y: auto;
    align-self: center;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-radius: var(--lr-radius);
    background: var(--lr-lightbox-control-bg, var(--_lr-lightbox-control-bg));
    color: var(--lr-lightbox-control-color, var(--_lr-lightbox-control-color));
    text-align: center;
    overflow-wrap: anywhere;
  }
  [part="caption"]:focus-visible {
    ${focusRingShorthand}
  }
  @container ${compactContainerQuery} {
    [part="counter"] {
      max-inline-size: 45%;
    }
  }
  /* Forced colors replace the pill fills with the page colours, so each control gets a system
     edge and hover feedback, and the current thumbnail a Highlight ring instead of full opacity. */
  @media (forced-colors: active) {
    [part="source-retry"],
    [part="zoom-button"],
    [part="close-button"],
    [part~="previous-button"],
    [part~="next-button"] {
      border: var(--lr-border-width-thin) solid ButtonText;
    }
    :where([part="source-retry"], [part="zoom-button"], [part="close-button"], [part~="previous-button"], [part~="next-button"], [part~="thumbnail"]):hover:where(:not(:disabled)) {
      outline: var(--lr-border-width-thin) dashed Highlight;
      ${focusRingOffset}
    }
    [part~="thumbnail-active"] {
      border-color: Highlight;
      outline: var(--lr-border-width-medium) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }
`;
