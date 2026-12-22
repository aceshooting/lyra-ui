import { activeFill, disabledControl, focusRingInset, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { mediumContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { opaqueContentBorders } from '../../../internal/opaque-content-border.styles.js';
import { inlineSizeContainer } from '../../../internal/layout-fragments.styles.js';

// Only the horizontal card queries its own inline size, so only it takes inline-size containment
// (which removes content-based intrinsic sizing; the fallback keeps a standalone horizontal card
// visible). A vertical card sizes by its content in shrink-to-fit contexts.
// The visible linked content is a sibling of the stretched native link. Built-in, non-interactive
// regions pass pointer input through to that link; public slots opt back into hit testing so their
// controls stay independently operable. Plain slotted content delegates its click in the class.
export const styles = css`
  ${opaqueContentBorders(':host(:not([appearance="plain"]):not([appearance="filled"]):not([appearance="filled-outlined"])) :is([part="body"], [part="header"], [part="footer"], .linked-content)')}
  :host {
    display: block;
    min-inline-size: 0;
    /* Single source for the Shoelace-compatible radius hook -- every rule below reads THIS
       instead of repeating var(--border-radius, var(--lr-radius-container)) inline, so there is exactly one
       fallback chain to change instead of several textually-identical copies that can drift. */
    --_lr-card-radius: var(--border-radius, var(--lr-radius-container));
    --_lr-card-spacing: var(--spacing, var(--padding, var(--lr-space-m)));
  }
  :host([orientation="horizontal"]) {
    ${inlineSizeContainer}
  }
  [part="base"] {
    position: relative;
    display: flex;
    flex-direction: column;
    border: var(--border-width, var(--lr-border-width-thin)) solid
      var(--lr-card-border-color, var(--border-color, var(--lr-color-border-subtle)));
    border-radius: var(--_lr-card-radius);
    /* The DEFAULT (outlined) tier's own hook, alongside the filled tiers' existing ones -- the
       tier most cards render was the only one with no card-specific lever, so retinting one
       themed card meant a ::part(base) rule or an app-wide --lr-color-surface change. Declared
       here rather than under :host([appearance="outlined"]) because the default value is never
       reflected as an attribute, so that selector would miss exactly the cards this hook is for;
       accent, which adds a stripe without restating a surface, inherits it for the same reason.
       Mirrors lr-details's --lr-details-outlined-bg. */
    background: var(--lr-card-outlined-bg, var(--lr-color-surface-container-low));
    /* Fills the host's allocated block-size (a stretch-aligned grid row) so a short card's border
       and background reach the row's full height instead of shrink-wrapping. Matches lyra-stat,
       word-cloud and context-meter; card.class.ts advertises clickable grid tiles. box-sizing
       keeps the border inside that height. */
    block-size: 100%;
    min-block-size: var(--lr-card-min-block-size, auto);
    box-sizing: border-box;
    color: inherit;
    text-decoration: none;
    /* Load-bearing: it clips a full-bleed media child to the rounded border, so removing it
       squares off every slotted image. With the stretched block-size above, a card in a DEFINITE
       allocation clips body content taller than it rather than growing or scrolling. No upstream
       card exposes an overflow, block-size or scroll hook, so the scroll owner is a consumer
       decision via the public body part -- see card.class.ts's class doc. */
    overflow: hidden;
    /* Undeclared by default (byte-identical to today's absent box-shadow); set it for a raised card
       without a ::part(base) rule -- mirrors --lr-button-shadow's default-none pattern. */
    box-shadow: var(--lr-card-shadow, none);
  }
  .linked-shell {
    position: relative;
    min-inline-size: 0;
    max-inline-size: 100%;
    block-size: 100%;
  }
  /* [part="base"] here is the empty, absolutely-positioned stretched link -- .linked-content
     below is its visible twin, holding the actual header/media/body/footer content on top of it
     (z-index: layer-content > layer-base), so this element's own background/border/box-shadow are
     what a consumer actually SEES; .linked-content's independent border-radius, right below, has
     to render pixel-identical to this one, or the content clip and the visible chrome disagree at
     the corner. An outer ::part(base) style rule normally wins over a shadow-tree declaration
     regardless of specificity or origin (this class deliberately leans on that for the ::part(body)
     overflow hook, see the class doc) -- but a ::part() selector can only ever match THIS element;
     .linked-content is a plain sibling, not a part, and nothing in CSS lets one element's
     border-radius track another, unrelated element's per-instance override. So instead of letting
     that gap reopen a mismatch, this declaration is pinned to the shared --_lr-card-radius token
     with !important: a shadow-tree !important declaration is the one case that still outranks an
     outer ::part() rule of normal importance, which keeps this element and .linked-content
     permanently in lock-step (neither can drift from the token, so they can never disagree) rather
     than leaving only this one independently reshapable. The supported way to resize a linked
     card's corners stays the --border-radius hook documented on the class, which both elements
     read identically either way. */
  .linked-shell > [part="base"] {
    position: absolute;
    inset: 0;
    z-index: var(--lr-layer-base);
    border-radius: var(--_lr-card-radius) !important;
  }
  .linked-content {
    position: relative;
    z-index: var(--lr-layer-content);
    display: flex;
    min-inline-size: 0;
    max-inline-size: 100%;
    flex-direction: column;
    block-size: 100%;
    min-block-size: var(--lr-card-min-block-size, auto);
    box-sizing: border-box;
    color: inherit;
    text-decoration: none;
    /* Same corner clip and consequence as the base rule above -- the href variant's visible twin,
       so overflow must stay identical. Reads the identical --_lr-card-radius token that the
       !important-pinned rule above uses, so the two can never disagree. */
    overflow: hidden;
    border-radius: var(--_lr-card-radius);
    pointer-events: none;
  }
  .linked-content slot,
  .linked-content [title] {
    pointer-events: auto;
  }
  /* A tinted ground is darker (light) or lighter (dark) than the surface the quiet text token was
     tuned against, so its descendants fell below AA. The filled appearances re-scope the token for
     their own ground by mixing its source (glass-qualified when glass is active) toward the body
     text colour; reading the source rather than the token itself keeps the declaration acyclic.
     The rule sits on the base so slotted and composed descendants inherit it through the flat tree. */
  :host(:is([appearance="filled"], [appearance="filled-outlined"])) :is([part="base"], .linked-content) {
    --lr-color-text-quiet: color-mix(in srgb, var(--_lr-glass-qualified-text-quiet, var(--_lr-glass-original-text-quiet)), var(--lr-color-text) var(--lr-card-filled-quiet-text-mix, 40%));
  }
  :host([appearance="filled"]) [part="base"] {
    border-color: transparent;
    background: var(--lr-card-filled-bg, var(--lr-color-brand-quiet));
  }
  :host([appearance="filled-outlined"]) [part="base"] {
    background: var(--lr-card-filled-outlined-bg, var(--lr-color-brand-quiet));
  }
  :host([appearance="accent"]) [part="base"] {
    border-color: transparent;
    border-inline-start: var(--lr-border-width-thick) solid var(--lr-card-accent-border-color, var(--lr-color-brand));
  }
  :host([appearance="plain"]) [part="base"] {
    border-color: transparent;
    background: transparent;
  }
  /* An actionable or linked card is one whole-card control, and at rest this edge is its only
     visible boundary (WCAG 2.2 SC 1.4.11) -- so it stays on the control-grade token, not the
     decorative subtle tier a passive card uses. --border-color still wins; the (0,3,0) filled,
     accent and plain rules above still clear it. */
  /* --_lr-motion-transition (set by data-lr-motion="reduce") outranks an author transition, and the
     reduced-motion block below stops one the shared duration tokens cannot reach. */
  [part="base"][data-actionable="true"],
  .linked-content {
    transition: var(
      --_lr-motion-transition,
      var(
        --lr-card-transition,
        border-color var(--lr-transition-fast),
        box-shadow var(--lr-transition-fast),
        transform var(--lr-transition-fast)
      )
    );
  }
  [part="base"][data-actionable="true"] {
    border-color: var(--lr-card-border-color, var(--border-color, var(--lr-color-border)));
    cursor: pointer;
  }
  [part="base"][data-actionable="true"]:not([data-disabled]):hover,
  .linked-shell:hover > [part="base"][data-actionable="true"]:not([data-disabled]) {
    border-color: var(--lr-card-interactive-hover-border-color, var(--lr-color-brand));
    /* Unset, this falls back to the SAME --lr-card-shadow the base rule above already paints, so
       hovering an actionable card with no shadow theming stays byte-identical; set it to lift an
       actionable/linked card a step further on hover without a ::part(base) rule. */
    box-shadow: var(--lr-card-interactive-hover-shadow, var(--lr-card-shadow, none));
    transform: var(--_lr-motion-transform, var(--lr-card-interactive-hover-transform, none));
  }
  /* A linked card's visible content is the stretched anchor's sibling, so it moves with it. */
  .linked-shell:hover > .linked-content:not([data-disabled]) {
    transform: var(--_lr-motion-transform, var(--lr-card-interactive-hover-transform, none));
  }
  @media (prefers-reduced-motion: reduce) {
    [part="base"][data-actionable="true"]:not([data-disabled]):hover,
    .linked-shell:hover > [part="base"][data-actionable="true"]:not([data-disabled]),
    .linked-shell:hover > .linked-content:not([data-disabled]) {
      transform: none;
    }
    [part="base"][data-actionable="true"],
    .linked-content {
      transition: none;
    }
  }
  /* Pressed keeps the hover border and tints the whole tile, a step past hover rather than
     another colour of the same step. A background-IMAGE layer, not a background colour: the
     appearance variants own background-color (filled and filled-outlined set brand-quiet), so a
     colour here would replace theirs and flash a filled card back to plain surface. */
  [part="base"][data-actionable="true"]:not([data-disabled]):active,
  .linked-shell:active > [part="base"][data-actionable="true"]:not([data-disabled]) {
    border-color: var(--lr-card-interactive-active-border-color, var(--lr-color-brand));
    background-image: linear-gradient(
      var(
        --lr-card-interactive-active-overlay,
        ${activeFill('transparent')}
      ),
      var(
        --lr-card-interactive-active-overlay,
        ${activeFill('transparent')}
      )
    );
  }
  :host([appearance="accent"]) [part="base"][data-actionable="true"]:not([data-disabled]),
  :host([appearance="accent"]) .linked-shell:hover > [part="base"][data-actionable="true"]:not([data-disabled]) {
    border-inline-start-color: var(--lr-card-accent-border-color, var(--lr-color-brand));
  }
  /* MUST stay after the pointer/hover/pressed rules above: [part="base"][data-disabled] and
     [part="base"][data-actionable="true"] are both (0,2,0), so source order alone decides whose
     cursor a disabled actionable card shows.
     :host(:disabled), never :host([disabled]) -- only :disabled tracks a fieldset-cascaded
     disablement, and the attribute spelling is the one that would silently stop tracking. Like
     lr-icon-button's identical selector group, this branch is inert while the component is not
     form-associated (see the disabled property's doc for why a layout container stays out of
     form.elements); the data-disabled branches are what actually paint today. The linked variant
     needs its own selector because .linked-content is a SIBLING of the stretched anchor, not a
     descendant, so dimming [part="base"] alone would leave every visible pixel at full opacity. */
  :host(:disabled) [part="base"],
  [part="base"][data-disabled],
  .linked-content[data-disabled] {
    ${disabledControl}
  }
  [part="activation-button"] {
    position: absolute;
    inset: 0;
    z-index: var(--lr-layer-content);
    ${iconHitTarget}
    padding: 0;
    border: 0;
    border-radius: inherit;
    background: transparent;
    pointer-events: none;
  }
  [part="activation-button"]:focus-visible,
  [part="base"][href]:focus-visible {
    ${focusRingInset}
  }
  [part~="media"][hidden],
  [part="header"][hidden],
  [part="footer"][hidden] {
    display: none;
  }
  [part~="media"] ::slotted(*) {
    display: block;
    inline-size: 100%;
    /* box-sizing does not inherit across the slot boundary, so a slotted node keeps the outer
       tree's value -- the UA's content-box unless the author set otherwise. The definite
       inline-size: 100% above would then allocate 100% to the child's CONTENT box and let its
       own padding/border escape the media wrapper. */
    box-sizing: border-box;
  }
  /* The display above is author-origin, outranking the UA '[hidden] { display: none }', so a
     hidden slotted media child would still paint -- the wrapper guard above only fires when the
     media part itself is empty. Media is exactly the collapsed markup find-in-page should reveal,
     so keep the 'until-found' carve-out. */
  [part~="media"] ::slotted([hidden]:not([hidden="until-found" i])) {
    display: none;
  }
  [part="header"] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    min-inline-size: 0;
    gap: var(--_lr-card-spacing);
    padding: var(--_lr-card-spacing);
    border-block-end: var(--border-width, var(--lr-border-width-thin)) solid
      var(--border-color, var(--lr-color-border-subtle));
  }
  /* The header content and label-end share their own wrapping row, so the label-end gap applies
     only between the two and a label-end that opens the header, or wraps onto its own line, starts
     at the header's padding edge like the content above and below it. */
  .heading {
    display: flex;
    flex: 1 1 auto;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-card-label-end-gap, var(--lr-space-xs));
    min-inline-size: 0;
  }
  .heading[hidden] {
    display: none;
  }
  ::slotted([slot="header"]) {
    flex: 1 1 auto;
    min-inline-size: 0;
    overflow-wrap: break-word;
  }
  [part="label-end"] {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
  }
  [part="label-end"][hidden] {
    display: none;
  }
  [part="header"][data-label-end] ::slotted([slot="header"]) {
    flex: 0 1 auto;
  }
  [part="actions"] {
    display: flex;
    align-items: center;
    gap: var(--_lr-card-spacing);
    flex: 0 0 auto;
    margin-inline-start: auto;
  }
  [part="actions"][hidden] {
    display: none;
  }
  [part="body"] {
    display: var(--lr-card-body-display, block);
    flex-direction: var(--lr-card-body-direction, column);
    grid-template-columns: var(--lr-card-body-grid-template-columns, none);
    gap: var(--lr-card-body-gap, 0);
    justify-content: var(--lr-card-body-justify, normal);
    align-items: var(--lr-card-body-align, normal);
    padding: var(--lr-card-body-padding, var(--_lr-card-spacing));
    flex: 1 1 auto;
    min-inline-size: 0;
    overflow-wrap: break-word;
  }
  /* The body already takes the card's spare height; fill-body makes it a column so slotted
     children can pin themselves to its end (margin-block-start: auto) in an equal-height grid. */
  :host([fill-body]) [part="body"] {
    display: var(--lr-card-body-display, flex);
    min-block-size: 0;
  }
  [part="footer"] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--_lr-card-spacing);
    padding: var(--_lr-card-spacing);
    border-block-start: var(--border-width, var(--lr-border-width-thin)) solid
      var(--border-color, var(--lr-color-border-subtle));
  }
  .footer-actions {
    display: inline-flex;
    align-items: center;
    gap: var(--_lr-card-spacing);
    margin-inline-start: auto;
  }
  .footer-actions[hidden] { display: none; }

  :host([orientation="horizontal"]) [part="base"],
  :host([orientation="horizontal"]) .linked-content {
    flex-direction: row;
    align-items: stretch;
  }
  :host([orientation="horizontal"]) [part~="media"] {
    flex: 0 1 auto;
    min-inline-size: 0;
  }
  :host([orientation="horizontal"]) [part="header"]:not([hidden]) {
    display: contents;
  }
  :host([orientation="horizontal"]) .heading,
  :host([orientation="horizontal"]) [part="header"] > [part="actions"] > slot[name="header-actions"],
  :host([orientation="horizontal"]) [part="footer"] {
    display: none;
  }
  :host([orientation="horizontal"]) [part="body"] { order: 2; }
  :host([orientation="horizontal"]) [part="actions"] {
    order: 3;
    margin-inline-start: 0;
    padding: var(--_lr-card-spacing);
  }

  @container ${mediumContainerQuery} {
    :host([orientation="horizontal"]) [part="base"],
    :host([orientation="horizontal"]) .linked-content {
      flex-direction: column;
    }
    :host([orientation="horizontal"]) [part~="media"] {
      inline-size: 100%;
    }
  }

  @media (forced-colors: active) {
    [part="base"][data-actionable="true"]:not([data-disabled]):not(:focus-visible):hover,
    .linked-shell:hover > [part="base"][data-actionable="true"]:not([data-disabled]):not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part="base"][data-actionable="true"]:not([data-disabled]):not(:focus-visible):active,
    .linked-shell:active > [part="base"][data-actionable="true"]:not([data-disabled]):not(:focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }
`;
