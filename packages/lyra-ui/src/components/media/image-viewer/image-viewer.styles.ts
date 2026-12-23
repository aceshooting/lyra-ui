import { iconAction, iconActionActive, iconActionHover, outlinedIconActionDefaults } from '../../../internal/icon-action.styles.js';
import { activeFill, disabledControl, focusRingOffsetFrom, focusRingOutline, focusRingShorthand, focusRingShorthandInsetPastFrame, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { blockHost, inlineSizeContainer } from '../../../internal/layout-fragments.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';

export const styles = css`
  [part='panorama-engine'] { inline-size: 100%; block-size: 100%; }
  .panorama-stack { display: contents; }
  .panorama-stack:where([data-panorama]) { display: grid; flex: 1 1 auto; min-block-size: var(--lr-size-20rem); min-inline-size: 0; }
  .panorama-stack:where([data-panorama]) > * { grid-area: 1 / 1; }
  [part='frame'][hidden], [part='toolbar'][hidden] { display: none; }

  :host {
    ${blockHost}
  }
  [part="base"] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    min-inline-size: 0;
    max-inline-size: 100%;
    block-size: 100%;
  }
  /* A host given a block size passes it down to the viewport. */
  [part="frame"] {
    flex: 1 1 auto;
    min-block-size: 0;
  }
  /* 'contain' and 'width' size the image against the viewport, which must not grow with it. */
  :host(:is([fit="contain"], :not([fit]))) [part="frame"]::part(viewport) {
    container-type: size;
  }
  :host([fit="width"]) [part="frame"]::part(viewport) {
    ${inlineSizeContainer}
  }
  [part="toolbar"] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
  }
  .fit-control-wrapper {
    position: relative;
    display: inline-flex;
    align-items: center;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part="fit-control"],
  [part="rotate-button"],
  [part="annotate-toggle"],
  [part="previous-page"],
  [part="next-page"] {
    ${iconHitTarget}
    ${outlinedIconActionDefaults('var(--lr-image-viewer-control-hover-bg, var(--lr-color-brand-quiet))')}
    ${iconAction}
    ${interactiveTransition}
    padding: revert;
  }
  /* Rotate, annotate, and page buttons are glyph-only, so they drop the line box and centre the
     glyph; the fit select keeps its text line box. */
  [part="rotate-button"],
  [part="annotate-toggle"],
  [part="previous-page"],
  [part="next-page"] {
    padding: 0;
    ${iconCentring}
  }
  [part="fit-control"]:disabled,
  [part="rotate-button"]:disabled,
  [part="annotate-toggle"]:disabled,
  [part="previous-page"]:disabled,
  [part="next-page"]:disabled {
    ${disabledControl}
  }
  [part="page-count"] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .page-chevron {
    display: inline-flex;
    line-height: var(--lr-line-height-none);
  }
  .page-chevron-previous {
    transform: rotate(180deg);
  }
  :host(:dir(rtl)) .page-chevron-previous {
    transform: none;
  }
  :host(:dir(rtl)) .page-chevron-next {
    transform: rotate(180deg);
  }
  [part="fit-control"] {
    appearance: none;
    max-inline-size: 100%;
    padding-inline: var(--lr-space-s) var(--lr-space-l);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part="fit-control"] option {
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
  }
  [part="fit-control"]:where(:not(:disabled)):hover,
  [part="rotate-button"]:where(:not(:disabled)):hover,
  [part="annotate-toggle"]:where(:not(:disabled)):hover,
  [part="previous-page"]:where(:not(:disabled)):hover,
  [part="next-page"]:where(:not(:disabled)):hover {
    ${iconActionHover}
  }
  /* Declared before the [aria-pressed='true'] rule below so the toggle's own 'on' fill wins the
     source-order tie, as it already does against :hover. Covers UNPRESSED toggles only -- an 'on'
     annotate-toggle takes the dedicated (0,3,0) press rule beside that pressed rule, since losing
     hover on an already-on toggle is deliberate but losing the press is not. */
  [part="fit-control"]:where(:not(:disabled)):active,
  [part="rotate-button"]:where(:not(:disabled)):active,
  [part="annotate-toggle"]:where(:not(:disabled)):active,
  [part="previous-page"]:where(:not(:disabled)):active,
  [part="next-page"]:where(:not(:disabled)):active {
    ${iconActionActive}
  }
  [part="fit-control"]:focus-visible,
  [part="rotate-button"]:focus-visible,
  [part="annotate-toggle"]:focus-visible,
  [part="previous-page"]:focus-visible,
  [part="next-page"]:focus-visible {
    ${focusRingShorthand}
  }
  .fit-control-chevron {
    position: absolute;
    inset-inline-end: var(--lr-space-xs);
    display: inline-flex;
    color: var(--lr-color-text-quiet);
    line-height: var(--lr-line-height-none);
    pointer-events: none;
  }
  .fit-control-chevron svg {
    transform: rotate(90deg);
  }
  [part="annotate-toggle"][aria-pressed="true"] {
    background: var(
      --lr-image-viewer-annotate-active-bg,
      var(--lr-color-brand-quiet)
    );
    border-color: var(
      --lr-image-viewer-annotate-active-border-color,
      var(--lr-color-brand)
    );
  }
  /* Its own (0,3,0) rule: the (0,2,0) rule above declares the same background as the generic
     :active rule and comes after it, so without this an 'on' toggle acknowledges no press. Losing
     hover is deliberate -- a lone mode indicator whose 'on' fill is the whole signal, unlike the
     filter chips of lr-test-results, lr-agent-eval-dashboard, lr-env-list and lr-trace-tree, which
     keep hover on the selected member. Mixing from --lr-image-viewer-annotate-active-bg keeps a
     retinted fill's press a deeper tier of itself. */
  [part="annotate-toggle"][aria-pressed="true"]:where(:not(:disabled)):active {
    background: ${activeFill('var(--lr-image-viewer-annotate-active-bg, var(--lr-color-brand-quiet))')};
  }
  [part="rotation-frame"] {
    position: relative;
    display: inline-block;
    max-inline-size: 100%;
  }
  :host([fit="actual"]) [part="rotation-frame"] {
    max-inline-size: none;
  }
  [part="rotation-frame"][data-measured] [part="image-wrapper"] {
    position: absolute;
    /* policy-allow(physical-css): rotation geometry is a physical raster coordinate system. */
    left: 50%;
    top: 50%;
    /* Sized by the image alone, so the frame measured from it cannot shrink it. */
    inline-size: max-content;
    max-inline-size: none;
  }
  [part="image-wrapper"] {
    position: relative;
    display: inline-block;
    max-inline-size: 100%;
    transition: transform var(--lr-transition-base);
    outline: none;
  }
  [part="image-wrapper"]:focus-visible {
    /* Keep the ring inside an image that fills the clipping pan/zoom viewport. */
    ${focusRingShorthandInsetPastFrame}
  }
  /* 'actual' keeps the image at its natural pixel dimensions -- undo the 100% cap above and the
     'width'/'contain' image constraints below for that mode. */
  :host([fit="actual"]) [part="image-wrapper"] {
    max-inline-size: none;
  }
  /* 'contain' and 'width' center the image in a viewport-wide box; 'actual' keeps max-content. */
  :host(:is([fit="contain"], :not([fit]))) [part="frame"]::part(content),
  :host([fit="width"]) [part="frame"]::part(content) {
    inline-size: 100%;
  }
  [part="image"] {
    display: block;
  }
  :host([fit="width"]) [part="image"] {
    inline-size: 100cqi;
    block-size: auto;
  }
  :host([fit="width"]) :is([data-rotation="90"], [data-rotation="270"]) [part="image"] {
    inline-size: auto;
    block-size: 100cqi;
  }
  :host(:is([fit="contain"], :not([fit]))) [part="image"] {
    max-inline-size: 100cqi;
    max-block-size: 100cqb;
    block-size: auto;
    object-fit: contain;
  }
  :host(:is([fit="contain"], :not([fit]))) :is([data-rotation="90"], [data-rotation="270"]) [part="image"] {
    max-inline-size: 100cqb;
    max-block-size: 100cqi;
  }
  [part="highlight-layer"] {
    position: absolute;
    inset: 0;
    /* A stacking context, so each highlight's hit-area pseudo-element (z-index: -1) paints beneath
       every highlight's own box instead of escaping behind the image. */
    isolation: isolate;
    /* Container units provide the border limits until the image's unzoomed size is measured. */
    container-type: size;
    --_lr-image-viewer-hit-layer: -1;
  }
  /* Each tone sets --lr-image-viewer-highlight-fill instead of background, and the single
     background declaration reads it, so hover/active mix from whichever fill a highlight has.
     Mixing against the untoned default would flatten every toned box to brand on hover, and
     per-tone pairs would be ten near-identical rules. The public
     --lr-image-viewer-highlight-*-bg knobs still back each fill. */
  /* The box is exactly the percentage rectangle the data names; it never takes a minimum size.
     The accessible target floor lives on the transparent ::after below, centred on the box. */
  [part="highlight"] {
    position: absolute;
    box-sizing: border-box;
    /* The border can never exceed half the box on its axis (--_lr-image-viewer-highlight-w/-h are the
       region's own percentages, set inline), so the border box stays exactly the region even when
       the region is thinner than two border widths. */
    --_lr-image-viewer-highlight-bw: var(--lr-border-width-medium);
    border: solid var(--lr-image-viewer-highlight-border-color, var(--lr-color-brand));
    border-width:
      min(
        var(--_lr-image-viewer-highlight-bw),
        var(--_lr-image-viewer-highlight-max-bh, calc(var(--_lr-image-viewer-highlight-h) * 0.5cqh))
      )
      min(
        var(--_lr-image-viewer-highlight-bw),
        var(--_lr-image-viewer-highlight-max-bw, calc(var(--_lr-image-viewer-highlight-w) * 0.5cqw))
      );
    --_lr-image-viewer-highlight-fill: var(
      --lr-image-viewer-highlight-bg,
      color-mix(in srgb, var(--lr-color-brand) 20%, transparent)
    );
    background: var(
      --lr-image-viewer-highlight-fill,
      var(--_lr-image-viewer-highlight-fill)
    );
    cursor: pointer;
    padding: 0;
    transition: var(--lr-transition-interactive);
  }
  /* Hit-area overlay: grows the pointer target to --lr-icon-button-size on either axis where the
     painted box is smaller, centred on the box (a negative inset of half the shortfall; percentage
     insets resolve against the box itself). It paints nothing and sits behind every highlight, so a
     region's own painted box always wins over a neighbour's enlarged area; where only enlarged
     areas overlap, the later region in document order wins. */
  [part="highlight"]::after {
    content: "";
    position: absolute;
    z-index: var(--_lr-image-viewer-hit-layer);
    inset-inline: min(0px, calc((100% - var(--lr-icon-button-size)) / 2));
    inset-block: min(0px, calc((100% - var(--lr-icon-button-size)) / 2));
  }
  [part="highlight"]:where([data-tone="success"]) {
    border-style: double;
    border-color: var(
      --lr-image-viewer-highlight-success-border-color,
      var(--lr-color-success)
    );
    --_lr-image-viewer-highlight-fill: var(
      --lr-image-viewer-highlight-success-bg,
      color-mix(in srgb, var(--lr-color-success) 20%, transparent)
    );
  }
  [part="highlight"]:where([data-tone="warning"]) {
    border-style: dashed;
    border-color: var(
      --lr-image-viewer-highlight-warning-border-color,
      var(--lr-color-warning)
    );
    --_lr-image-viewer-highlight-fill: var(
      --lr-image-viewer-highlight-warning-bg,
      color-mix(in srgb, var(--lr-color-warning) 20%, transparent)
    );
  }
  [part="highlight"]:where([data-tone="danger"]) {
    border-style: dotted;
    border-color: var(
      --lr-image-viewer-highlight-danger-border-color,
      var(--lr-color-danger)
    );
    --_lr-image-viewer-highlight-fill: var(
      --lr-image-viewer-highlight-danger-bg,
      color-mix(in srgb, var(--lr-color-danger) 20%, transparent)
    );
  }
  [part="highlight"]:where([data-tone="neutral"]) {
    border-style: groove;
    border-color: var(
      --lr-image-viewer-highlight-neutral-border-color,
      var(--lr-color-border)
    );
    --_lr-image-viewer-highlight-fill: var(
      --lr-image-viewer-highlight-neutral-bg,
      color-mix(in srgb, var(--lr-color-text) 12%, transparent)
    );
  }
  [part="highlight"]:where([data-active]) {
    --_lr-image-viewer-highlight-bw: var(
      --lr-image-viewer-highlight-active-border-width,
      var(--lr-border-width-thick)
    );
    ${focusRingOutline('var(--lr-image-viewer-highlight-active-color, var(--lr-color-brand))', '--lr-image-viewer-highlight-active-outline-width')}
    ${focusRingOffsetFrom('--lr-image-viewer-highlight-active-outline-offset')}
  }
  /* filter: brightness() multiplies every channel: it lightened a dark highlight, did nothing to a
     white one, and, applying to the whole subtree, dragged [part='highlight-label']'s text with
     the box. Mixing the fill toward --lr-color-mix-partner always moves, and moves only that. */
  /* forced-colors-contrast-ok: forced-colors rules below keep background transparent over the image and paint Highlight edges */
  [part="highlight"]:hover {
    background: ${hoverFill('var( --lr-image-viewer-highlight-fill, var(--_lr-image-viewer-highlight-fill) )')};
  }
  /* forced-colors-contrast-ok: forced-colors rules below keep background transparent over the image and paint Highlight edges */
  [part="highlight"]:active {
    background: ${activeFill('var( --lr-image-viewer-highlight-fill, var(--_lr-image-viewer-highlight-fill) )')};
  }
  [part="highlight"]:focus-visible {
    ${focusRingShorthand}
  }
  [part="highlight-label"] {
    position: absolute;
    inset-block-start: max(calc(var(--lr-size-1-5em) * -1), var(--_lr-image-viewer-label-min-inset, 0px));
    /* policy-allow(physical-css): the parent [part='highlight'] is positioned with physical
       left/top -- region rects are physical percent-of-image coordinates over a raster that never
       mirrors (see renderHighlights()). The parent never moves under RTL, so a logical inset would
       flip this label to the opposite corner while the box stayed put. */
    left: 0;
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text);
    background: var(--lr-color-surface);
    padding-inline: var(--lr-space-2xs);
    max-inline-size: min(var(--lr-size-16rem), 100%);
    white-space: normal;
    overflow-wrap: anywhere;
  }
  [part="annotation-box"] {
    position: absolute;
    border: var(--lr-border-width-medium) dashed
      var(--lr-image-viewer-annotation-box-border, var(--lr-color-brand));
    background: var(
      --lr-image-viewer-annotation-box-bg,
      color-mix(in srgb, var(--lr-color-brand) 15%, transparent)
    );
    pointer-events: none;
  }
  .reveal-target {
    position: absolute;
    pointer-events: none;
  }
  @media (forced-colors: active) {
    [part="fit-control"]:hover:not(:disabled, :focus-visible),
    [part="rotate-button"]:hover:not(:disabled, :focus-visible),
    [part="annotate-toggle"]:hover:not(:disabled, :focus-visible),
    [part="previous-page"]:hover:not(:disabled, :focus-visible),
    [part="next-page"]:hover:not(:disabled, :focus-visible) {
      outline: var(--lr-border-width-thin) dashed Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part="fit-control"]:active:not(:disabled, :focus-visible),
    [part="rotate-button"]:active:not(:disabled, :focus-visible),
    [part="annotate-toggle"]:active:not(:disabled, :focus-visible),
    [part="previous-page"]:active:not(:disabled, :focus-visible),
    [part="next-page"]:active:not(:disabled, :focus-visible) {
      outline-style: double;
      outline-width: var(--lr-border-width-medium);
    }
    [part="annotate-toggle"][aria-pressed="true"] {
      border-color: Highlight;
      border-style: double;
    }
    [part="annotate-toggle"][aria-pressed="true"]:where(:not(:disabled)):active {
      background: Highlight;
      color: HighlightText;
    }
    [part="highlight"] {
      background: transparent;
      border-color: CanvasText;
      forced-color-adjust: none;
    }
    [part="highlight"]:hover,
    [part="highlight"]:active {
      background: transparent;
      border-color: Highlight;
    }
    [part="highlight"]:active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
    }
    [part="highlight"]:where([data-active]) {
      outline-color: Highlight;
    }
  }
  .empty-note,
  [part="error"] {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-md-sm);
    text-align: center;
    padding: var(--lr-space-l);
  }
  [part="error"] {
    color: var(--lr-color-danger);
  }
`;
