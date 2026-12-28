import { outlinedActionStyles } from '../../../internal/icon-action.styles.js';
import { activeFill, focusRing, focusRingInset, hoverFill, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { nativeSelectOption } from '../../../internal/native-control-surface.styles.js';
import { css } from 'lit';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';

export const styles = css`
  :host {
    display: block;
    position: relative;
    inline-size: 100%;
    block-size: var(--lr-canvas-reserved-height, var(--lr-size-24rem));
    min-inline-size: 0;
    min-block-size: 0;
    overflow: hidden;
  }
  [part='base'] {
    position: relative;
    inline-size: 100%;
    block-size: 100%;
  }
  [part='base'].source-mode {
    display: grid;
    grid-template-rows: minmax(0, 1fr) minmax(0, 40%);
  }
  /* An absolutely positioned grid child uses its grid lines as its containing block (an auto line
     is the padding edge), so the corner rails and scene status stay over the viewport row, clear
     of the navigator, at the full canvas width. */
  [part='base'].source-mode > :is([part='overlay-rail'], .source-scene-status) {
    grid-row: 1 / 2;
  }
  [part='source-navigator'] {
    overflow: auto;
    min-block-size: 0;
    min-inline-size: 0;
    padding: var(--lr-space-xs);
    border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border);
  }
  [part='source-controls'], [part='source-record'] { display: flex; flex-wrap: wrap; gap: var(--lr-space-xs); align-items: center; }
  [part='source-records'] { display: flex; flex-direction: column; gap: var(--lr-space-xs); }
  [part='source-navigator'] :where(input, select) {
    font: inherit; color: inherit; background: var(--lr-color-surface);
    ${iconHitTarget}
    border: var(--lr-border-width-thin) solid var(--lr-color-border); border-radius: var(--lr-radius);
    max-inline-size: 100%;
  }
  [part='source-navigator'] :where(select) { cursor: pointer; }
  [part='source-navigator'] :where(input, select):where(:hover:not(:disabled)) {
    background: ${hoverFill('var(--lr-color-surface)')};
  }
  [part='source-navigator'] :where(input, select):where(:active:not(:disabled)) {
    background: ${activeFill('var(--lr-color-surface)')};
  }
  ${forcedColorsInteractiveOutline("[part='source-navigator'] :is(input, select):not(:disabled)")}
  ${nativeSelectOption("[part='source-navigator'] select")}
  [part='source-navigator'] :where(input, select):where(:focus-visible) {
    ${focusRing}
  }
  ${outlinedActionStyles("[part='source-navigator'] button", { padding: false, hoverBackground: 'var(--lr-color-neutral-fill-quiet)', activeBackground: activeFill('var(--lr-color-neutral-fill-quiet)').cssText })}
  ${outlinedActionStyles("[part='source-status'] button", { padding: false, hoverBackground: 'var(--lr-color-neutral-fill-quiet)', activeBackground: activeFill('var(--lr-color-neutral-fill-quiet)').cssText })}
  [part='source-navigator'] button, [part='source-status'] button { max-inline-size: 100%; overflow-wrap: anywhere; }
  .source-scene-status { position: absolute; inset-block-start: 0; inset-inline-start: 0; background: var(--lr-color-surface); }
  [part='source-status'] { padding: var(--lr-space-xs); overflow-wrap: anywhere; }
  [part='viewport'] {
    position: relative;
    inline-size: 100%;
    block-size: 100%;
    overflow: hidden;
    outline: none;
    touch-action: none;
    cursor: grab;
  }
  /* A locked canvas takes no gesture, so a finger on it scrolls the page. */
  :host([readonly]) [part='viewport'] {
    touch-action: auto;
  }
  :host([readonly][pan-while-readonly]) [part='viewport'] {
    touch-action: none;
  }
  :host([cooperative-gestures]:is(:not([readonly]), [pan-while-readonly])) [part='viewport'] {
    touch-action: pan-y pinch-zoom;
  }
  :host([cooperative-gestures]) [part='viewport'][data-editing] [part='node'] {
    touch-action: none;
  }
  [part='viewport']:focus-visible {
    ${focusRingInset}
  }
  [part='background'],
  [part='edges'] {
    position: absolute;
    inset: 0;
  }
  [part='edges'] {
    inline-size: 100%;
    block-size: 100%;
    overflow: visible;
    pointer-events: none;
  }
  [part='empty'] {
    inline-size: 100%;
    block-size: 100%;
    pointer-events: none;
  }
  [part='overlay-rail'] {
    position: absolute;
    inset-inline: var(--lr-space-s);
    z-index: var(--lr-layer-content);
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--lr-space-s);
    pointer-events: none;
  }
  [part='overlay-rail'][data-edge='top'] {
    inset-block-start: var(--lr-space-s);
  }
  [part='overlay-rail'][data-edge='bottom'] {
    inset-block-end: var(--lr-space-s);
  }
  .overlay-group {
    display: flex;
    flex-wrap: wrap;
    max-inline-size: 100%;
    gap: var(--lr-space-s);
    pointer-events: auto;
  }
  .overlay-group[data-align='end'] {
    margin-inline-start: auto;
  }
  [part='node'] {
    content-visibility: auto;
    contain-intrinsic-size: auto var(--lr-flow-canvas-node-fallback-inline-size, calc(var(--lr-size-10rem) + var(--lr-size-1rem))) auto var(--lr-flow-canvas-node-fallback-block-size, var(--lr-size-4rem));
    position: absolute;
    pointer-events: auto;
    inset-block-start: 0;
    /* policy-allow(physical-css): node positions are physical world coordinates shared with the
       SVG edges, fit() and drop points; direction mirroring is the viewport's scaleX(-1), never a
       right-anchored node. */
    left: 0;
    will-change: transform;
    /* A node is translated inside a scaled, clipped world, so an absolute overlay in its slotted
       content is always clipped: fixed (which escapes into the top layer) is the default. A private
       default tier behind --lr-positioning-strategy, so every authored value still wins. */
    --_lr-positioning-strategy-default: fixed;
    /* The wrapper ring below is the one selection ring for every card in the canvas. */
    --lr-flow-node-selected-outline-color: transparent;
    /* WCAG 2.5.8 floor: this element carries the pointer handlers, but its size comes from the
       consumer-authored slotted card, which the component cannot constrain. node-control, the one
       part that already had a floor, is sr-only -- a keyboard proxy no pointer can reach. 24px
       rather than the 40px --lr-icon-button-size: a node is an ordinary composite card, not a
       compact icon control, same as lr-media-card. */
    min-inline-size: var(--lr-size-1-5rem);
    min-block-size: var(--lr-size-1-5rem);
  }
  [part='node-control'] {
    ${iconHitTarget}
  }
  .portable-node-card {
    display: flex;
    align-items: stretch;
    gap: var(--lr-space-xs);
    min-inline-size: calc(var(--lr-size-10rem) + var(--lr-size-1rem));
    padding: var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    box-shadow: var(--lr-shadow-s);
  }
  .portable-node-content {
    display: flex;
    flex: 1 1 auto;
    min-inline-size: 0;
    flex-direction: column;
    overflow-wrap: anywhere;
  }
  .portable-handles {
    display: flex;
    flex-direction: column;
    justify-content: space-around;
  }
  .portable-handles > span {
    inline-size: var(--lr-size-0-5rem);
    block-size: var(--lr-size-0-5rem);
    border-radius: var(--lr-radius-pill);
    background: var(--lr-color-border-strong);
  }
  [part='node']:focus-within {
    z-index: var(--lr-layer-content);
  }
  [part='edge'] {
    fill: none;
    stroke: var(--_lr-flow-edge-color, var(--lr-flow-canvas-edge-neutral-color, var(--lr-color-border)));
    stroke-width: calc(var(--lr-size-1px) * 1.5 / var(--_lr-flow-zoom, 1));
    pointer-events: stroke;
    cursor: pointer;
  }
  [part='edge-hit-area'] {
    fill: none;
    stroke: transparent;
    stroke-width: calc(var(--lr-icon-button-size) / var(--_lr-flow-zoom, 1));
    pointer-events: stroke;
    cursor: pointer;
  }
  [data-tone='brand'] {
    --_lr-flow-edge-color: var(--lr-flow-canvas-edge-brand-color, var(--lr-color-brand));
  }
  [data-tone='success'] {
    --_lr-flow-edge-color: var(--lr-flow-canvas-edge-success-color, var(--lr-color-success));
  }
  [data-tone='warning'] {
    --_lr-flow-edge-color: var(--lr-flow-canvas-edge-warning-color, var(--lr-color-warning));
  }
  [data-tone='danger'] {
    --_lr-flow-edge-color: var(--lr-flow-canvas-edge-danger-color, var(--lr-color-danger));
  }
  [part='arrowhead'] {
    fill: var(--_lr-flow-edge-color, var(--lr-flow-canvas-edge-neutral-color, var(--lr-color-border)));
  }
  [part='stub'] {
    stroke: var(--lr-color-border);
    stroke-width: 1.5;
    stroke-dasharray: 3 3;
    opacity: 0.6;
  }
  [part='edge-label'] {
    color: var(--lr-color-text);
    font: var(--lr-font-size-xs) / 1.25 var(--lr-font);
    overflow: visible;
    pointer-events: none;
  }
  .edge-caption {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    text-align: center;
    text-shadow: 0 0 var(--lr-size-3px) var(--lr-color-surface);
  }
  .limits {
    display: grid;
    gap: var(--lr-space-2xs);
    position: absolute;
    inset-inline: var(--lr-space-s);
    inset-block-end: var(--lr-space-s);
    z-index: var(--lr-layer-content);
    max-inline-size: calc(100% - 2 * var(--lr-space-s));
  }
  .limits > [part='load-error'] {
    padding: var(--lr-space-2xs) var(--lr-space-s);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
  }
  [part='input-limit'],
  [part='layout-limit'] {
    padding: var(--lr-space-2xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-warning);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-xs);
    overflow-wrap: anywhere;
  }
  .world {
    position: absolute;
    inset-block-start: 0;
    /* policy-allow(physical-css): the world's transform origin and its translate() pan are
       physical; anchoring it inline-start would shift it under RTL. */
    left: 0;
    inline-size: 100%;
    block-size: 100%;
    transform-origin: 0 0;
    will-change: transform;
    /* The world only transforms its content; the viewport-sized background behind it receives
       empty-space presses, while nodes and edge strokes re-enable their own hit testing. */
    pointer-events: none;
  }
  [part='background'] {
    --_lr-flow-grid-cell: calc(var(--lr-flow-canvas-grid-size, var(--_lr-flow-canvas-grid-size, var(--lr-size-0-5rem))) * var(--_lr-flow-background-zoom, 1));
    background-image: radial-gradient(circle, var(--lr-color-border-subtle) var(--lr-size-1px), transparent var(--lr-size-1px));
    background-size: var(--_lr-flow-grid-cell) var(--_lr-flow-grid-cell);
    /* policy-allow(physical-css): the pan offset is a physical translate of the world plane. */
    background-position: var(--_lr-flow-pan-x, 0) var(--_lr-flow-pan-y, 0);
    cursor: grab;
  }
  [part='viewport'][data-empty] [part='background'] {
    pointer-events: none;
  }
  [part='viewport'][data-panning] [part='background'] {
    cursor: grabbing;
  }
  [part='viewport'][data-empty] .world {
    pointer-events: none;
  }
  :host([readonly]:not([pan-while-readonly])) [part='background'] {
    cursor: default;
  }
  :host([orientation='horizontal']:dir(rtl)) [part='viewport'] {
    transform: scaleX(-1);
  }
  :host([orientation='horizontal']:dir(rtl)) :where([part='viewport']) [part='node'] ::slotted(*),
  :host([orientation='horizontal']:dir(rtl)) :where([part='viewport']) [part='node'] [data-flow-canvas-default-card],
  :host([orientation='horizontal']:dir(rtl)) [part='empty'] {
    transform: scaleX(-1);
  }
  /* The list presentation: plain page flow at its content height, in place of the clipped surface. */
  :host([data-list-presentation]) {
    block-size: auto;
    overflow: auto;
  }
  [part='base'].list-mode {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    block-size: auto;
    padding: var(--lr-space-xs);
  }
  .list-mode > :is([part='overlay-rail'], .limits, .source-scene-status) {
    position: static;
    max-inline-size: 100%;
  }
  .list-mode > [part='overlay-rail'][data-edge='top'] {
    order: -1;
  }
  /* Zoom controls and the overview act on the surface that is not shown. */
  .list-mode ::slotted(:is(lr-flow-controls, lr-flow-minimap)) {
    display: none;
  }
  [part='list'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
  }
  [part='list-layer'] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-xs);
    position: relative;
  }
  [part='list-item'] {
    flex: 1 1 var(--lr-flow-canvas-list-item-size, var(--lr-size-20rem));
    min-inline-size: 0;
    max-inline-size: 100%;
    align-content: end;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--lr-space-2xs);
  }
  /* A short connector separates layers; nodes of one layer stay close together. */
  [part='list-layer']:not(:first-child) {
    padding-block-start: var(--lr-space-l);
  }
  [part='list-layer']:not(:first-child)::before {
    content: '';
    position: absolute;
    inset-block-start: 0;
    inset-inline-start: var(--lr-space-m);
    block-size: var(--lr-space-m);
    border-inline-start: var(--lr-border-width-medium) solid var(--lr-color-border-strong);
  }
  [part='list-relation'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    overflow-wrap: anywhere;
  }
  [part='list'] [part='node'] {
    position: relative;
    will-change: auto;
    cursor: pointer;
  }
  [part='list'] [part='node'][aria-disabled='true'] {
    cursor: default;
  }
  [part='list'] [data-flow-canvas-default-card] {
    display: block;
  }
  [part='list'] .portable-node-card {
    display: flex;
  }
  /* MUST stay before the :hover/:active rules below: all three are (0,2,0), so whichever is
     declared last wins regardless of the states actually active. The static selected ring first
     lets the pointer-feedback rules read on top of it when a selected node is hovered or
     press-dragged. */
  [part='node'][data-selected] {
    outline: var(--lr-size-2px) solid
      var(--lr-flow-canvas-node-selected-outline-color, var(--lr-color-brand));
    outline-offset: var(--lr-size-2px);
    border-radius: var(--lr-radius);
  }
  [part='node']:where(:not([aria-disabled='true'])):hover {
    outline: var(--lr-size-1px) solid
      var(--lr-flow-canvas-node-hover-outline-color, var(--lr-color-border-strong));
    outline-offset: var(--lr-size-2px);
  }
  /* A node is pressed for two gestures -- a click that selects it and a pointerdown that starts a
     drag -- and both must read immediately. The colour is shared with the hover rule above (one
     knob for the pointer being on this node); only the weight steps up, so the press reads heavier
     without a second colour to keep in sync. */
  [part='node']:where(:not([aria-disabled='true'])):active {
    outline: var(--lr-size-2px) solid
      var(--lr-flow-canvas-node-hover-outline-color, var(--lr-color-border-strong));
    outline-offset: var(--lr-size-2px);
  }
  /* A disabled node is non-actionable: it keeps its own card content and position (still the
     datum it always was) but loses every affordance that promises activation or dragging -- the
     hover/active rules above are gated on :not([aria-disabled='true']) rather than overridden
     here, matching the :not(:disabled) gate a native disabled button needs. */
  [part='node'][aria-disabled='true'] {
    cursor: default;
    opacity: var(--lr-flow-canvas-node-disabled-opacity, var(--lr-opacity-disabled));
  }
  /* The selected edge's static weight. MUST stay above the :hover/:active rules below, the same
     ordering discipline as [part='node'][data-selected] above: this and [part='edge']:active are
     both (0,2,0) and both declare stroke-width, so source order alone settles them -- placed last
     it clamped the press's 3.5 back to 2.5. Only the bare :active arm was affected; the
     [part='edge-hit-area']:active + [part='edge'] arm is (0,3,0), three compound selectors, and
     out-ranked it either way, so the press still worked through the fat hit target. */
  [part='edge'][data-selected] {
    stroke-width: calc(var(--lr-size-1px) * 2.5 / var(--_lr-flow-zoom, 1));
  }
  /* The hit area is the wide transparent twin painted immediately before its edge, so it wins the
     hit test everywhere outside the drawn 1.5px stroke; without the sibling selector the edge lit
     only on the pixels it did not cover. Matching the selected rule's 2.5 is deliberate: hovering
     an already-selected edge is a no-op because there is nothing further to say, not masking. */
  /* An edge that cannot be selected takes no pointer. */
  [part='edge'][role='img'] {
    pointer-events: none;
  }
  [part='edge']:hover,
  [part='edge-hit-area']:hover + [part='edge'] {
    stroke-width: calc(var(--lr-size-1px) * 2.5 / var(--_lr-flow-zoom, 1));
  }
  /* Stroke weight is the only channel an edge has: the stroke colour is the consumer's assigned
     tone (the [data-tone] rules above), so tinting on press would read as a tone change, not
     feedback. 3.5 also clears the 2.5 an already-selected edge carries, which it can only do from
     below that rule -- hence the ordering above. */
  [part='edge']:active,
  [part='edge-hit-area']:active + [part='edge'] {
    stroke-width: calc(var(--lr-size-1px) * 3.5 / var(--_lr-flow-zoom, 1));
  }
  [part='node']:has([part='node-control']:focus-visible),
  [part='edge']:focus-visible {
    ${focusRing}
  }
  [part='connection-line'] {
    fill: none;
    stroke: var(--lr-flow-canvas-connection-line-color, var(--lr-color-brand));
    stroke-width: 1.5;
    stroke-dasharray: 4 4;
    pointer-events: none;
  }
  [part='node'][data-connect-invalid] {
    outline: var(--lr-size-2px) solid var(--lr-flow-canvas-node-connect-invalid-outline-color, var(--lr-color-danger));
    outline-offset: var(--lr-size-2px);
  }
  [part='node'][data-connect-target] {
    outline: var(--lr-size-2px) dashed var(--lr-flow-canvas-node-connect-target-outline-color, var(--lr-color-brand));
    outline-offset: var(--lr-size-2px);
  }
  /* Declared after [part='viewport']:focus-visible at the same (0,2,0), so it takes the outline
     channel from the focus ring while an external drag is over the canvas. The drop target has no
     other channel, but that must not leave a keyboard user with no focus indicator, so the rule
     below re-draws the ring on a second channel -- same shape as lr-dashboard-grid's
     [part="cell"][data-collision] pair. */
  [part='viewport'][data-drop-active] {
    outline: var(--lr-size-2px) dashed var(--lr-flow-canvas-drop-active-outline-color, var(--lr-color-brand));
    outline-offset: calc(-1 * var(--lr-size-2px));
  }
  /* Inset like the viewport's own focus ring (negative outline-offset): the viewport fills the
     host, so a ring drawn outside its border box would be clipped by the host's overflow:
     hidden. */
  [part='viewport'][data-drop-active]:focus-visible {
    box-shadow: inset 0 0 0 var(--lr-focus-ring-width) var(--lr-focus-ring-color);
  }
  /* Forced colors drop box-shadow, which would leave the focused drop target with no focus
     indicator; an inset border on an overlay keeps a second, system-colored channel. */
  @media (forced-colors: active) {
    [part='viewport'][data-drop-active]:focus-visible::after {
      content: '';
      position: absolute;
      inset: var(--lr-size-2px);
      border: var(--lr-focus-ring-width) solid Highlight;
      pointer-events: none;
      z-index: var(--lr-layer-content);
    }
  }
  [part='edge'][data-running] {
    stroke-dasharray: 6 4;
    animation: var(--_lr-motion-animation, lr-flow-canvas-march var(--lr-flow-canvas-march-duration, var(--lr-duration-ambient)) linear infinite);
  }
  [part='edge'][data-running-static] {
    stroke-dasharray: 6 4;
  }
  /* The JS gate evaluates the preference only at render time; this branch also covers a change
     while an already-rendered edge is still marching. */
  @media (prefers-reduced-motion: reduce) {
    [part='edge'][data-running] {
      animation: none;
    }
  }
  /* Forced colours collapse the brand, success and danger tones onto one system colour, so each
     status tone also gets its own dash pattern (the dashed running edge keeps its march). */
  @media (forced-colors: active) {
    [part='edge'][data-tone='success']:not([data-running], [data-running-static]) {
      stroke-dasharray: 10 2 2 2;
    }
    [part='edge'][data-tone='warning']:not([data-running], [data-running-static]) {
      stroke-dasharray: 2 2;
    }
    [part='edge'][data-tone='danger']:not([data-running], [data-running-static]) {
      stroke-dasharray: 8 2 2 2 2 2;
    }
  }
  @keyframes lr-flow-canvas-march {
    to {
      stroke-dashoffset: -20;
    }
  }
`;
