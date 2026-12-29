import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { activeFill, focusRing, focusRingInset, focusRingRoom, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { forcedColorsInteractiveOutline, forcedColorsPart, forcedColorsSelectedOutline } from '../../../internal/forced-colors.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
    /* Fullscreen scrim color -- component-scoped: no shared --lr-*-overlay token exists to resolve
       through, and a host still needs a retheme hook rather than a raw literal. */
    --_lr-widget-overlay-color: var(--lr-color-overlay);
    --_lr-widget-backdrop-inset: 0;
    /* Not inherited from a maximized widget around this one. */
    --_lr-fill-block-size: initial;
    --_lr-fill-stretch: initial;
    --_lr-fill-track: initial;
  }
  [part="base"] {
    display: flex;
    flex-direction: column;
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    overflow: hidden;
  }
  :host(:not([fullscreen])) [part="base"] {
    border-color: var(--lr-widget-border-color, var(--lr-color-border-subtle));
    border-radius: var(--lr-widget-radius, var(--lr-radius));
    background: var(--lr-widget-bg, var(--lr-color-surface));
    block-size: 100%;
    min-block-size: 0;
  }
  [part="header"] {
    display: flex;
    flex: 0 0 auto;
    align-items: var(--lr-widget-header-align-items, center);
    flex-wrap: nowrap;
    min-inline-size: 0;
    gap: var(--lr-widget-gap, var(--lr-space-s));
    padding: var(--lr-widget-header-padding, var(--lr-space-s) var(--lr-space-m));
    border-block-end: var(--lr-widget-header-divider, var(--lr-border-width-thin) solid var(--lr-color-border-subtle));
  }
  /* A title-only header is one non-wrapping row: the title takes whatever the controls leave and
     truncates; the built-in controls never shrink or move to a row of their own. Inline-size
     containment keeps the nowrap label out of the card's min-content, so a long title truncates
     instead of widening a grid track past its container. */
  [part="title"] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    flex: 1 1 auto;
    min-inline-size: var(--lr-widget-title-min-inline-size, min(50%, var(--lr-size-8rem)));
    contain: inline-size;
  }
  /* Slotted actions or view toggles may need more room than one row leaves beside the title, so
     that header wraps them onto a row of their own instead of squeezing them. */
  [part="header"]:where([data-wraps]) {
    flex-wrap: wrap;
  }
  [part="header"]:where([data-wraps]) [part="title"] {
    min-inline-size: var(--lr-widget-title-min-inline-size, 0);
    contain: none;
  }
  /* Keeps caller actions, view toggles, and built-in collapse/fullscreen controls together on one
     wrapping unit so narrow headers wrap the whole group rather than splitting controls apart. */
  .header-controls {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    gap: var(--lr-widget-gap, var(--lr-space-s));
    min-inline-size: 0;
    max-inline-size: 100%;
    margin-inline-start: auto;
  }
  [part="header"]:where([data-wraps]) .header-controls {
    flex: 0 1 auto;
  }
  [part="icon"] {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
  }
  [part="label-group"] {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
  }
  [part="label-row"] {
    display: flex;
    align-items: center;
    gap: var(--lr-widget-label-end-gap, var(--lr-space-xs));
    min-inline-size: 0;
  }
  [part="label-row"] > [part="label"] {
    flex: 0 1 auto;
    min-inline-size: 0;
  }
  [part="label-end"] {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
  }
  [part="label"],
  [part="sublabel"] {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part="label"] {
    white-space: var(--lr-widget-label-white-space, nowrap);
    overflow-wrap: anywhere;
    font-size: var(--lr-widget-label-font-size, inherit);
    font-weight: var(--lr-widget-label-font-weight, var(--lr-font-weight-semibold));
    line-height: var(--lr-widget-label-line-height, inherit);
  }
  [part="sublabel"] {
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text-quiet);
  }
  [part="actions"] {
    /* The row scrolls inline, which clips both axes: room on every side keeps the slotted actions'
       focus rings whole, and the equal negative margin keeps them where they were. */
    --_lr-widget-ring-room: ${focusRingRoom};
    padding: var(--_lr-widget-ring-room);
    margin: calc(-1 * var(--_lr-widget-ring-room));
    display: flex;
    flex: 0 1 auto;
    align-items: center;
    min-inline-size: 0;
    max-inline-size: calc(100% + 2 * var(--_lr-widget-ring-room));
    gap: var(--lr-space-xs);
    overflow-x: auto;
    overflow-y: hidden;
  }
  [part="actions"] ::slotted(*) {
    flex-shrink: 0;
    max-inline-size: none;
  }
  [part="view-toggles"] {
    display: flex;
    flex: 0 1 auto;
    min-inline-size: 0;
    max-inline-size: 100%;
    gap: var(--lr-space-2xs);
    overflow-x: auto;
    overflow-y: hidden;
  }
  [part="view-toggle"] {
    display: inline-flex;
    flex: 0 1 auto;
    align-items: center;
    /* Both axes, matching collapse-button/fullscreen-button: min-inline-size floors the pill at the
       square icon-button size, so a 13px glyph in that pill has slack that the default
       justify-content (normal => flex-start) dumped on the trailing side -- off true center
       once the asymmetric inline padding counts. A labeled toggle fills its fit-sized pill. */
    justify-content: center;
    ${iconHitTarget}
    max-inline-size: 100%;
    gap: var(--lr-space-2xs);
    padding: var(--lr-size-0-125rem) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-pill);
    background: transparent;
    color: var(--lr-color-text-quiet);
    font: inherit;
    font-size: var(--lr-font-size-sm);
    cursor: pointer;
    ${interactiveTransition}
  }
  [part="view-icon"] {
    display: inline-flex;
    flex: 0 0 auto;
  }
  [part="view-label"] {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* :where() zeroes the wrapped selector to (0,1,0), below the
     [part='view-toggle'][aria-pressed='true'] rule at (0,2,0), so the pressed toggle keeps its own
     fill under the pointer. Scoped --lr-widget-view-toggle-hover-* colors, mirroring that rule,
     retint hover alone without hijacking the shared brand-quiet/text tokens. */
  :where([part="view-toggle"]):hover {
    background: var(
      --lr-widget-view-toggle-hover-bg,
      var(--lr-color-brand-quiet)
    );
    color: var(--lr-widget-view-toggle-hover-color, var(--lr-color-text));
  }
  /* Mixes whatever hover resolved to, including a consumer's --lr-widget-view-toggle-hover-bg,
     toward --lr-color-mix-partner, so a retinted hover keeps a deeper pressed step. Zeroed
     specificity like the hover rule, so the two tie and source order gives this one the press.
     Unpressed toggles only: the pressed one is out-ranked by the [aria-pressed='true'] rule below
     and has its own press rule after it. */
  :where([part="view-toggle"]):active {
    background: ${activeFill('var(--lr-widget-view-toggle-hover-bg, var(--lr-color-brand-quiet))')};
    color: var(--lr-widget-view-toggle-hover-color, var(--lr-color-text));
  }
  /* Inline var() fallbacks, not :host declarations, which would shadow an ancestor's value.
     ::part(view-toggle)[aria-pressed='true'] is invalid CSS (an attribute selector cannot follow
     ::part), so recoloring the pressed toggle otherwise means hijacking the shared
     --lr-color-brand-quiet/--lr-color-brand tokens. Unset, each falls back to the prior token. */
  [part="view-toggle"][aria-pressed="true"] {
    background: var(
      --lr-widget-view-toggle-active-bg,
      var(--lr-color-brand-quiet)
    );
    color: var(--lr-widget-view-toggle-active-color, var(--lr-color-brand));
    border-color: var(--lr-widget-view-toggle-active-border-color, transparent);
  }
  /* The pressed toggle's own held state at (0,3,0): the [aria-pressed='true'] rule above ((0,2,0))
     declares the same background and color as the generic :active rule and out-ranks it, so without
     this the selected view acknowledges nothing when clicked. Losing the hover tint there is
     deliberate; losing the press is not. Mixes from --lr-widget-view-toggle-active-bg, not the
     hover prop. lr-tab-group and lr-stepper need no equivalent -- their selected-state rules
     declare no background, so the generic :active fill still reaches a selected tab or step. */
  [part="view-toggle"][aria-pressed="true"]:active {
    background: ${activeFill('var(--lr-widget-view-toggle-active-bg, var(--lr-color-brand-quiet))')};
    color: var(--lr-widget-view-toggle-active-color, var(--lr-color-brand));
  }
  [part="view-toggle"]:focus-visible {
    ${focusRingInset}
  }
  [part="collapse-button"],
  [part="fullscreen-button"] {
    display: inline-flex;
    flex: none;
    ${iconHitTarget}
    border: none;
    padding: 0;
    background: transparent;
    color: var(--lr-color-text-quiet);
    border-radius: var(--lr-radius);
    font: inherit;
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive), transform var(--lr-transition-fast));
    ${iconCentring}
  }
  /* The glyph is the flex item itself: its inert wrapper is display: contents. */
  [part="collapse-button"] > span,
  [part="fullscreen-button"] > span {
    display: contents;
  }
  [part="collapse-button"] svg,
  [part="fullscreen-button"] svg {
    display: block;
  }
  /* Each button's hover/active fill is scoped to its OWN --lr-widget-<part>-hover-* pair, mirroring
     the --lr-widget-view-toggle-hover-* pair above: a consumer retinting the shared
     --lr-color-brand-quiet/--lr-color-brand tokens upstream (e.g. to retint the view-toggle hover
     alone, which is the whole point of that pair existing) no longer silently repaints these two
     buttons as a side effect -- each one now has its own escape hatch, defaulting to the same
     shared tokens so an unset control renders byte-identically. */
  [part="collapse-button"]:hover {
    background: var(--lr-widget-collapse-button-hover-bg, var(--lr-color-brand-quiet));
    color: var(--lr-widget-collapse-button-hover-color, var(--lr-color-brand));
  }
  [part="fullscreen-button"]:hover {
    background: var(--lr-widget-fullscreen-button-hover-bg, var(--lr-color-brand-quiet));
    color: var(--lr-widget-fullscreen-button-hover-color, var(--lr-color-brand));
  }
  [part="collapse-button"]:active {
    background: ${activeFill('var(--lr-widget-collapse-button-hover-bg, var(--lr-color-brand-quiet))')};
    color: var(--lr-widget-collapse-button-hover-color, var(--lr-color-brand));
  }
  [part="fullscreen-button"]:active {
    background: ${activeFill('var(--lr-widget-fullscreen-button-hover-bg, var(--lr-color-brand-quiet))')};
    color: var(--lr-widget-fullscreen-button-hover-color, var(--lr-color-brand));
  }
  [part="collapse-button"]:focus-visible,
  [part="fullscreen-button"]:focus-visible {
    ${focusRing}
  }
  /* Chevron points at the content: rotated down while expanded, resting right while collapsed --
     same convention as lr-code-block's/lr-json-viewer's own toggles. */
  :host(:not([collapsed])) [part="collapse-button"] {
    transform: rotate(90deg);
  }
  /* RTL: the collapsed chevron mirrors to point left, the conventional disclosure direction. Scoped
     to [collapsed] so it never competes with the rule above for the expanded state, which needs no
     mirroring -- rotating this left-right-asymmetric glyph 90deg yields a symmetric chevron. */
  :host([collapsed]:dir(rtl)) [part="collapse-button"] {
    transform: scaleX(-1);
  }
  [part="body"] {
    padding: var(--lr-widget-body-padding, var(--lr-space-m));
    flex: 1 1 auto;
    min-block-size: 0;
    overflow: auto;
  }
  :host([fill-body]) [part="body"]:not([hidden]) {
    display: flex;
    flex-direction: column;
    gap: var(--lr-widget-body-gap, normal);
    min-block-size: 0;
  }
  :host([fill-body]) [part="body"] > [data-view-id]:not([hidden]) {
    display: flex;
    flex-direction: column;
    gap: var(--lr-widget-body-gap, normal);
    flex: 1 1 auto;
    min-block-size: 0;
  }
  [part="body"]:focus-visible {
    ${focusRingInset}
  }
  [part="backdrop"] {
    position: fixed;
    inset: var(--lr-widget-backdrop-inset, var(--_lr-widget-backdrop-inset, 0));
    background: var(--lr-widget-overlay-color, var(--_lr-widget-overlay-color));
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-modal));
  }
  /* Layered logical defaults let the legacy physical shorthand replace all four sides. */
  @layer widget-inset-axes {
    :host([fullscreen]) [part="base"] {
      inset-block: var(--lr-widget-fullscreen-inset-block,
        max(var(--lr-space-l), var(--lr-safe-area-top)) max(var(--lr-space-l), var(--lr-safe-area-bottom)));
      inset-inline: var(--lr-widget-fullscreen-inset-inline,
        max(var(--lr-space-l), var(--lr-safe-area-inline-start)) max(var(--lr-space-l), var(--lr-safe-area-inline-end)));
    }
  }
  @layer widget-inset-edges {
    :host([fullscreen]) [part="base"] {
      inset-block-start: var(--lr-widget-fullscreen-inset-block-start, revert-layer);
      inset-block-end: var(--lr-widget-fullscreen-inset-block-end, revert-layer);
      inset-inline-start: var(--lr-widget-fullscreen-inset-inline-start, revert-layer);
      inset-inline-end: var(--lr-widget-fullscreen-inset-inline-end, revert-layer);
    }
  }
  :host([fullscreen]) [part="base"] {
    position: fixed;
    inset: var(--lr-widget-fullscreen-inset, revert-layer);
    z-index: calc(var(--lr-overlay-stack-index, var(--lr-layer-modal)) + 1);
    /* Top of the scale: fullscreen is a modal layer above [part="backdrop"] and the only state in
       which this widget stops being resting chrome, so it takes lr-dialog's modal surface family. */
    background: var(--lr-widget-bg, var(--lr-overlay-surface, var(--lr-color-surface-container-highest)));
    box-shadow: var(--lr-overlay-shadow-modal, var(--lr-shadow-xl));
  }
  /* Maximized, the body hands its whole block size to the visuals it holds: each fill-aware
     visual (charts, tables, diagrams, gauges) sizes to the height as well as the width.
     The body is a size container publishing three inherited private values that every consumer
     reads with its resting size as the fallback (--_lr-fill-block-size, --_lr-fill-stretch,
     --_lr-fill-track). */
  :host([fullscreen]) [part="body"] {
    block-size: 100%;
    container-type: size;
    --_lr-fill-block-size: 100cqb;
    --_lr-fill-stretch: 100%;
    --_lr-fill-track: minmax(0, 1fr);
  }
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part="header"] {
    padding: var(--lr-widget-header-padding, var(--lr-space-xs) var(--lr-space-s));
    gap: var(--lr-widget-gap, var(--lr-space-xs));
  }
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) .header-controls {
    gap: var(--lr-widget-gap, var(--lr-space-xs));
  }
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part="body"] {
    padding: var(--lr-widget-body-padding, var(--lr-space-s));
  }

  /* The pressed toggle's own rules above out-rank the generic selected-state selectors, so the
     system Highlight pair is declared at the same specificity, resting and held. */
  ${forcedColorsPart('[part="view-toggle"][aria-pressed="true"], [part="view-toggle"][aria-pressed="true"]:active', { insetFocus: true })}
  ${forcedColorsInteractiveOutline('[part="view-toggle"]:not([aria-pressed="true"]), [part="collapse-button"], [part="fullscreen-button"]')}
  ${forcedColorsSelectedOutline('[part="view-toggle"][aria-pressed="true"]')}
`;
