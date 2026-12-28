import { forcedColorsInteractiveOutline, forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { activeFill, focusRing, focusRingInset, hoverFill, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { noticeText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    display: block;
    /* --_lr-graph-requested-height is written from the normalized height property (see
       willUpdate()) -- a private fallback so an author-set --lr-canvas-reserved-height still wins,
       exactly like --_lr-chart-height beneath --lr-chart-height in chart.styles.ts. */
    block-size: var(
      --lr-canvas-reserved-height,
      var(--_lr-graph-requested-height, var(--lr-size-24rem))
    );
  }
  .source-layout {
    display: flex;
    flex-direction: column;
    block-size: 100%;
    min-inline-size: 0;
    min-block-size: 0;
  }
  .source-diagram { flex: 1 1 50%; min-block-size: 0; }
  [part="source-navigator"] {
    flex: 0 1 50%;
    min-block-size: 0;
    min-inline-size: 0;
    overflow: auto;
    padding: var(--lr-space-s);
    border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border);
  }
  .source-list [part="source-navigator"] { flex: 1 1 auto; }
  .source-toolbar { display: flex; flex-wrap: wrap; gap: var(--lr-space-s); }
  /* The shared native search field sizes itself from these private variables. */
  .source-search {
    --_search-height: max(var(--lr-icon-button-size), var(--lr-input-control-height, var(--lr-input-control-min-height, var(--lr-form-control-height, var(--lr-icon-button-size)))));
    --_search-padding-block: var(--lr-input-padding-block, var(--lr-form-control-padding-block, var(--lr-space-xs)));
    --_search-padding-inline: var(--lr-input-padding-inline, var(--lr-form-control-padding-inline, var(--lr-space-s)));
    --_search-radius: var(--lr-input-radius, var(--lr-form-control-radius, var(--lr-radius)));
    --_search-font-size: var(--lr-input-font-size, var(--lr-form-control-font-size, inherit));
    --_search-end-padding: calc(var(--lr-icon-button-size) + var(--lr-space-2xs));
    position: relative;
    flex: 1 1 auto;
    min-inline-size: var(--lr-icon-button-size);
  }
  .source-toolbar option { color: var(--lr-color-text); background: var(--lr-color-surface); }
  .source-rows { list-style: none; padding: 0; margin-block: var(--lr-space-s); }
  .source-rows li { display: flex; flex-wrap: wrap; gap: var(--lr-space-xs); margin-block: var(--lr-space-xs); }
  /* The shared native search field and its clear button keep their own chrome. */
  [part="source-navigator"] :where(button:not([part="search-clear"]), input:not(.native-search-input), select), [part="source-status"] button {
    --_lr-source-fill: var(--lr-color-neutral-fill-quiet);
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: var(--lr-icon-button-size);
    max-inline-size: 100%;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    font: inherit;
    color: var(--lr-color-text);
    background: var(--_lr-source-fill);
    ${interactiveTransition}
    overflow-wrap: anywhere;
  }
  [part~="source-row"] { flex: 1 1 auto; text-align: start; }
  [part~="source-row"]:where([aria-pressed="true"]) { --_lr-source-fill: var(--lr-color-brand-fill-quiet); }
  [part="source-navigator"] button, [part="source-status"] button { cursor: pointer; }
  [part="source-navigator"] :where(button:not([part="search-clear"]), select):hover:where(:not(:disabled)),
  [part="source-status"] button:hover:where(:not(:disabled)) {
    background: ${hoverFill('var(--_lr-source-fill)')};
  }
  [part="source-navigator"] button:where(:not([part="search-clear"])):active:where(:not(:disabled)),
  [part="source-status"] button:active:where(:not(:disabled)) {
    background: ${activeFill('var(--_lr-source-fill)')};
  }
  [part="source-navigator"] :where(button:not([part="search-clear"]), input:not(.native-search-input), select):focus-visible,
  [part="source-status"] button:focus-visible { ${focusRing} }
  [part="source-status"], [part="source-coverage"] { overflow-wrap: anywhere; margin-block: var(--lr-space-s); }
  [part="base"] {
    position: relative;
    inline-size: 100%;
    block-size: 100%;
  }
  /* A column, so a notice after the drawing takes layout space inside the fixed-height host
     instead of landing below it; the drawing yields the room. */
  [part="base"]:not(.spatial-base) {
    display: flex;
    flex-direction: column;
    min-block-size: 0;
  }
  [part="base"] > svg,
  [part="base"] > [part="canvas"] {
    flex: 1 1 auto;
    min-block-size: 0;
  }
  [part="limit"],
  [part="custom-node-notice"],
  [part="glow-notice"],
  [part="engine-notice"],
  [part="loading"] {
    flex: none;
    ${noticeText}
  }
  .spatial-base {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    overflow: hidden;
  }
  [part="spatial-toolbar"],
  [part="spatial-pagination"] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-s);
    padding: var(--lr-space-s);
  }
  .spatial-notes {
    display: flex;
    flex-direction: column;
    flex: none;
  }
  .spatial-notes > * { flex: none; }
  /* In 3D the drawing keeps at least half the block size, whatever the length of the labels and
     notices: the toolbar has a ceiling and the text groups give up the rest, and both scroll. The
     intrinsic size stands in for the content of a host without a set size. */
  .spatial-scene {
    container-type: size;
    contain-intrinsic-inline-size: var(--lr-size-20rem);
    contain-intrinsic-block-size: var(--lr-size-24rem);
  }
  .spatial-scene > [part="spatial-toolbar"] {
    flex: none;
    /* Never less than one row of controls with its padding and scrollbar, unless that alone would
       reach into the drawing's half. */
    max-block-size: min(50cqb, max(calc(var(--lr-icon-button-size) + var(--lr-space-s) * 2 + var(--lr-space-m)), 35cqb));
    overflow: auto;
    scroll-padding: var(--lr-space-s);
  }
  .spatial-scene > .spatial-notes {
    flex: 0 1 auto;
    min-block-size: 0;
    overflow: auto;
  }
  .spatial-scene > .spatial-notes:focus-visible {
    ${focusRingInset}
  }
  .spatial-scene > [part="spatial-canvas"] { min-block-size: 50cqb; }
  /* A short host: one scrolling row of controls instead of several wrapped ones. */
  @container (block-size < 20rem) {
    .spatial-scene > [part="spatial-toolbar"] { flex-wrap: nowrap; }
    .spatial-scene > [part="spatial-toolbar"] > [part="spatial-control"] {
      flex: none;
      max-inline-size: 100%;
    }
  }
  [part="spatial-control"],
  [part="spatial-list-item"] {
    --_lr-spatial-fill: var(--lr-color-neutral-fill-quiet);
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: var(--lr-icon-button-size);
    padding: var(--lr-space-s) var(--lr-space-m);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    background: var(--_lr-spatial-fill);
    color: var(--lr-color-text);
    font: inherit;
    cursor: pointer;
    ${interactiveTransition}
    overflow-wrap: anywhere;
  }
  [part="spatial-control"]:where([aria-pressed="true"]),
  [part="spatial-list-item"]:where([aria-pressed="true"], [aria-current="true"]) {
    --_lr-spatial-fill: var(--lr-color-brand-fill-quiet);
  }
  [part="spatial-control"]:hover:where(:not(:disabled)),
  [part="spatial-list-item"]:hover {
    background: var(--lr-graph-spatial-control-hover-bg, ${hoverFill('var(--_lr-spatial-fill)')});
  }
  [part="spatial-control"]:active:where(:not(:disabled)),
  [part="spatial-list-item"]:active {
    background: ${activeFill('var(--lr-graph-spatial-control-hover-bg, var(--_lr-spatial-fill))')};
  }
  [part="spatial-control"]:focus-visible,
  [part="spatial-list-item"]:focus-visible {
    ${focusRing}
  }
  /* The canvas fills the clipping spatial frame, so an outer ring would be cut off. */
  [part="spatial-canvas"]:focus-visible {
    ${focusRingInset}
  }
  [part="spatial-control"]:disabled {
    cursor: default;
    opacity: var(--lr-opacity-disabled);
  }
  [part="spatial-instructions"],
  [part="spatial-page-count"] {
    margin: 0;
    padding: var(--lr-space-s);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
  [part="spatial-canvas"] {
    min-inline-size: var(--lr-icon-button-size);
    display: block;
    flex: 1 1 auto;
    inline-size: 100%;
    block-size: 0;
    min-block-size: var(--lr-icon-button-size);
    touch-action: none;
    ${interactiveTransition}
  }
  .webgl-surface { position: relative; }
  [data-graph-labels] { position: absolute; inset: 0; inline-size: 100%; block-size: 100%; pointer-events: none; }
  [part="spatial-list"] {
    min-block-size: 0;
    overflow: auto;
    padding: var(--lr-space-s);
  }
  [part="spatial-list"] ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  [part="spatial-list-item"] {
    inline-size: 100%;
    text-align: start;
    margin-block-end: var(--lr-space-xs);
  }
  svg {
    display: block;
    inline-size: 100%;
    block-size: 100%;
  }
  [part="canvas"] {
    display: block;
    inline-size: 100%;
    block-size: 100%;
    touch-action: none;
    ${interactiveTransition}
  }
  [part="canvas"]:focus-visible {
    ${focusRing}
  }
  /* A background wash on the canvas box, not filter: brightness(). A filter applies to the element's
     own painted output, so it re-tinted every drawn node, link and label, and multiplied nothing on
     a pure-white or pure-black one. The canvas is transparent wherever nothing is drawn, so a
     background tints only the empty plot area.

     no-pressed-state: both d3-zoom and the spatial camera bind pan/drag to their canvas, so a
     pressed wash would sit under the whole graph for the entire gesture and dim the data being
     moved into view; a press also lands on a painted node, which cannot carry DOM :active. */
  [part="canvas"]:hover,
  [part="spatial-canvas"]:hover {
    background: ${hoverFill('transparent')};
  }
  [part="tooltip"] {
    position: absolute;
    /* Physical left/top on purpose: the inline position written on hover is a physical offset from
       getBoundingClientRect() targeting these same properties. A logical inset-inline-start would
       compute to right under RTL, pinning both edges and stretching the box. */
    /* policy-allow(physical-css): must match the physical style.left the hover positioner writes. */
    left: 0;
    top: 0;
    pointer-events: none;
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-2xs);
    font-family: var(--lr-font);
    padding-block: var(--lr-size-2px);
    padding-inline: var(--lr-size-6px);
    border-radius: var(--lr-radius-xs);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    z-index: var(--lr-layer-content);
    transform: translate(var(--lr-size-6px), calc(-100% - var(--lr-size-6px)));
    max-inline-size: min(
      calc(100% - var(--lr-size-0-75rem)),
      calc(100vw - var(--lr-size-0-75rem))
    );
    overflow-wrap: anywhere;
    white-space: normal;
  }
  [part="link"] {
    stroke: var(--lr-graph-edge-color, var(--lr-color-border));
    fill: none;
    cursor: pointer;
  }
  [data-hit-area] {
    fill: none;
    /* WebKit excludes a fully transparent SVG stroke from native pointer targeting. */
    stroke: var(--lr-color-text);
    stroke-opacity: 0.001;
    stroke-width: calc(
      var(--lr-size-24px) * var(--_lr-graph-hit-area-scale, 1)
    );
    cursor: pointer;
  }
  [data-hit-area="node"],
  [data-hit-area="link"] {
    stroke-linecap: round;
    pointer-events: stroke;
  }
  [data-hit-area="hull"] {
    fill: transparent;
    stroke-linecap: round;
    stroke-linejoin: round;
    pointer-events: all;
  }
  /* This part's color is per-instance and data-driven (--lr-graph-edge-color,
     --lr-graph-node-fill, --lr-graph-hull-fill), so no single hardcoded hover color works -- and
     neither did filter: brightness(), which multiplies every channel: it lightened a dark stroke,
     did nothing on a pure-white or pure-black one, and, being a filter, re-tinted the arrowhead
     marker painted from the same stroke. Mixing that same custom property toward
     --lr-color-mix-partner keeps the per-instance color and always moves in the direction
     needed. */
  [part="link"]:hover {
    stroke: ${hoverFill('var(--lr-graph-edge-color, var(--lr-color-border))')};
  }
  [data-hit-area="link"]:hover + [part="link"] {
    stroke: ${hoverFill('var(--lr-graph-edge-color, var(--lr-color-border))')};
  }
  [part="link"]:active {
    stroke: ${activeFill('var(--lr-graph-edge-color, var(--lr-color-border))')};
  }
  [data-hit-area="link"]:active + [part="link"] {
    stroke: ${activeFill('var(--lr-graph-edge-color, var(--lr-color-border))')};
  }
  [part="arrowhead"] {
    fill: context-stroke;
  }
  [part="link"]:focus-visible {
    ${focusRing}
  }
  [part="link"][data-dangling] {
    stroke-dasharray: var(--lr-size-2px) var(--lr-size-2px);
    opacity: var(--lr-opacity-disabled);
  }
  [part="node"] {
    /* --lr-graph-node-fill is set inline per node (see graph.class.ts) from LyraGraphNode.color, falling
       back to the brand token. An inline style declaration
       always wins the cascade over this selector, so fill has to be set here, not via the
       presentation attribute, for a per-node color to apply. */
    fill: var(--lr-graph-node-fill, var(--lr-color-brand));
    cursor: pointer;
  }
  [part="node"]:hover {
    fill: ${hoverFill('var(--lr-graph-node-fill, var(--lr-color-brand))')};
  }
  [data-hit-area="node"]:hover + [part="node"] {
    fill: ${hoverFill('var(--lr-graph-node-fill, var(--lr-color-brand))')};
  }
  [part="node"]:active {
    fill: ${activeFill('var(--lr-graph-node-fill, var(--lr-color-brand))')};
  }
  [data-hit-area="node"]:active + [part="node"] {
    fill: ${activeFill('var(--lr-graph-node-fill, var(--lr-color-brand))')};
  }
  [part="node"]:focus-visible {
    ${focusRing}
  }
  [part="label"] {
    paint-order: stroke;
    stroke: var(--lr-color-surface);
    stroke-width: var(--lr-border-width-thick);
    font-size: var(--lr-font-size-2xs);
    fill: var(--lr-color-text);
    font-family: var(--lr-font);
    pointer-events: none;
  }
  /* The SVG anchor is just beyond the node's right edge in graph coordinates. */
  :host(:dir(rtl)) [part="label"] {
    text-anchor: end;
  }
  [part="link-label"] {
    font-size: var(--lr-font-size-2xs);
    fill: var(--lr-color-text);
    font-family: var(--lr-font);
    pointer-events: none;
    paint-order: stroke;
    stroke: var(--lr-graph-edge-label-halo, var(--lr-color-surface));
    stroke-width: var(--lr-border-width-thick);
  }
  g[data-edge-labels-hidden] [part="link-label"],
  g[data-edge-labels-hidden] [part="community-label"] {
    display: none;
  }
  g[data-node-labels-hidden] [part="label"] {
    display: none;
  }
  [part="empty"] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-md-sm);
  }
  /* Mirrors map.styles.ts's identical [part='error'] treatment for the same
     missing-optional-peer-dependency failure shape. */
  [part="error"] {
    margin: 0;
    padding: var(--lr-space-l);
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-md-sm);
    text-align: center;
  }
  /* Decoration over the node: the node and its hit area below take the pointer. */
  [part="expand-indicator"] {
    pointer-events: none;
  }
  [part="expand-indicator"] circle {
    fill: var(--lr-color-surface);
    stroke: var(--lr-color-border-strong);
    stroke-width: var(--lr-border-width-thin);
  }
  [part="expand-indicator"] path {
    stroke: var(--lr-color-text);
    stroke-width: var(--lr-border-width-thin);
    fill: none;
  }
  [part="focus-halo"] {
    fill: none;
    stroke: var(--lr-graph-focus-halo-color, var(--lr-color-brand));
    stroke-width: var(--lr-border-width-medium);
    pointer-events: none;
  }
  [part="node"][data-selected] {
    stroke: var(--lr-graph-selected-color, var(--lr-color-success));
    stroke-width: var(--lr-border-width-medium);
  }
  [part="link"][data-selected] {
    stroke: var(--lr-graph-selected-color, var(--lr-color-success)) !important;
    stroke-width: var(--lr-border-width-thick);
  }
  [part="link"][data-selected]:hover {
    stroke: ${hoverFill('var(--lr-graph-selected-color, var(--lr-color-success))')} !important;
  }
  [data-hit-area="link"]:hover + [part="link"][data-selected] {
    stroke: ${hoverFill('var(--lr-graph-selected-color, var(--lr-color-success))')} !important;
  }
  [part="link"][data-selected]:active {
    stroke: ${activeFill('var(--lr-graph-selected-color, var(--lr-color-success))')} !important;
  }
  [data-hit-area="link"]:active + [part="link"][data-selected] {
    stroke: ${activeFill('var(--lr-graph-selected-color, var(--lr-color-success))')} !important;
  }
  [part="node"][data-dimmed] {
    opacity: var(--lr-graph-dimmed-opacity, 0.35);
  }
  [part="link"][data-dimmed] {
    opacity: var(--lr-graph-dimmed-opacity, 0.35);
  }
  [data-hit-area="link"][data-inert] {
    pointer-events: none;
  }
  [part="hull"] {
    fill: var(--lr-graph-hull-fill, var(--lr-color-brand));
    stroke: var(--lr-graph-hull-fill, var(--lr-color-brand));
    stroke-width: calc(var(--lr-size-24px) * 2);
    stroke-linejoin: round;
    stroke-linecap: round;
    opacity: var(--lr-graph-hull-opacity, 0.12);
    cursor: pointer;
  }
  [part="hull"]:hover {
    fill: ${hoverFill('var(--lr-graph-hull-fill, var(--lr-color-brand))')};
    stroke: ${hoverFill('var(--lr-graph-hull-fill, var(--lr-color-brand))')};
  }
  [part="hull"]:active {
    fill: ${activeFill('var(--lr-graph-hull-fill, var(--lr-color-brand))')};
    stroke: ${activeFill('var(--lr-graph-hull-fill, var(--lr-color-brand))')};
  }
  [part="hull"]:focus-visible {
    ${focusRing}
  }
  [part="community-label"] {
    font-size: var(--lr-font-size-2xs);
    fill: var(--lr-color-text);
    font-family: var(--lr-font);
    text-anchor: middle;
    pointer-events: none;
    paint-order: stroke;
    stroke: var(--lr-graph-edge-label-halo, var(--lr-color-surface));
    stroke-width: var(--lr-border-width-thick);
  }
  /* Nodes and community hulls carry data in their authored colours (the hull tint matches the
     community legend), so they keep them; selected rows and spatial controls get the shared
     system-colour state paint instead of a fill the palette would erase. */
  @media (forced-colors: active) {
    [part='node'],
    [part='hull'] {
      forced-color-adjust: none;
    }
    [part='spatial-control']:disabled,
    [part~='source-row'][aria-disabled='true'],
    [part='spatial-list-item'][aria-disabled='true'] {
      background: Canvas;
      color: GrayText;
      border-color: GrayText;
      opacity: 1;
    }
    [part='spatial-control'][aria-pressed='true']:disabled,
    [part~='source-row'][aria-pressed='true'][aria-disabled='true'],
    [part='spatial-list-item']:is([aria-pressed='true'], [aria-current='true'])[aria-disabled='true'] {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
  ${forcedColorsInteractiveOutline('[part="source-navigator"] button:not([part="search-clear"]):not(:disabled):not([aria-pressed="true"]), [part="source-status"] button:not(:disabled), [part="spatial-control"]:not(:disabled):not([aria-pressed="true"]), [part="spatial-list-item"]:not([aria-pressed="true"]):not([aria-current="true"])')}
  ${forcedColorsPart("[part~='source-row'][aria-pressed='true']:where(:not([aria-disabled='true'])), [part='spatial-control'][aria-pressed='true']:not(:disabled), [part='spatial-list-item']:is([aria-pressed='true'], [aria-current='true']):where(:not([aria-disabled='true']))")}
`;
