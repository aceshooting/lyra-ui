import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { activeFill, focusRing, focusRingOffsetFrom, focusRingRoom, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
    /* --lr-scroller-shadow-color and -size are the Lyra-prefixed aliases of the upstream
       --shadow-color and --shadow-size cssprops (see the class JSDoc), resolved once here so each
       edge-shadow rule below reads one value instead of repeating the three-level fallback chain
       -- the same indirection lr-split-panel and lr-dock-panel use. */
    --_lr-scroller-effective-shadow-color: var(
      --lr-scroller-shadow-color,
      var(--shadow-color, var(--lr-color-surface))
    );
    --_lr-scroller-ring-room: ${focusRingRoom};
    --_lr-scroller-effective-shadow-size: var(
      --lr-scroller-shadow-size,
      var(--shadow-size, var(--lr-size-2rem))
    );
  }

  /* One track for the viewport alone; the control tracks and their gutters exist only while the
     controls render, so an absent control reserves no space. */
  [part="base"] {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: center;
    min-inline-size: 0;
  }

  :host([controls]) [part="base"] {
    gap: var(--lr-scroller-controls-gap, var(--lr-space-xs));
  }

  :host([controls]:not([orientation="vertical"])) [part="base"] {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  [part="viewport"] {
    min-inline-size: 0;
    overflow: auto;
    overscroll-behavior-inline: contain;
    scroll-behavior: var(--_lr-motion-scroll, smooth);
    /* Opt-in theme-level scrollbar hooks (see internal/tokens.styles.ts) -- each reads
       --lr-theme-scrollbar-* directly, with this viewport's own previous literal as the fallback,
       so nothing changes for a consumer who never sets the theme input. */
    scrollbar-width: var(--lr-theme-scrollbar-width, auto);
    scrollbar-gutter: var(--lr-theme-scrollbar-gutter, auto);
    scrollbar-color: var(--lr-theme-scrollbar-color, auto);
  }

  /* Leaves room around slotted items for their focus rings on the cross axis without moving them. */
  :host(:not([orientation="vertical"])) [part="viewport"] {
    padding-block: var(--_lr-scroller-ring-room);
    margin-block: calc(-1 * var(--_lr-scroller-ring-room));
  }

  :host([without-scrollbar]) [part="viewport"] {
    scrollbar-width: none;
  }

  :host([without-scrollbar]) [part="viewport"]::-webkit-scrollbar {
    display: none;
  }

  /* A horizontal strip with its own previous/next controls would otherwise show two scroll
     affordances; touch, trackpad, wheel and keyboard scrolling remain. A vertical scroller keeps
     its native scrollbar. */
  :host([controls]:not([orientation="vertical"])) [part="viewport"] {
    scrollbar-width: none;
  }

  :host([controls]:not([orientation="vertical"])) [part="viewport"]::-webkit-scrollbar {
    display: none;
  }

  .viewport-wrap {
    position: relative;
    min-inline-size: 0;
    min-block-size: 0;
  }

  [part="start-shadow"],
  [part="end-shadow"] {
    position: absolute;
    z-index: var(--lr-layer-content);
    inset-block: 0;
    inline-size: var(--_lr-scroller-effective-shadow-size);
    pointer-events: none;
  }
  [part="start-shadow"][hidden],
  [part="end-shadow"][hidden] { display: none; }
  [part="start-shadow"] {
    inset-inline-start: 0;
    background: linear-gradient(to right, var(--_lr-scroller-effective-shadow-color), transparent);
  }
  [part="end-shadow"] {
    inset-inline-end: 0;
    background: linear-gradient(to left, var(--_lr-scroller-effective-shadow-color), transparent);
  }
  :host(:dir(rtl)) [part="start-shadow"] {
    background: linear-gradient(to left, var(--_lr-scroller-effective-shadow-color), transparent);
  }
  :host(:dir(rtl)) [part="end-shadow"] {
    background: linear-gradient(to right, var(--_lr-scroller-effective-shadow-color), transparent);
  }

  /* The viewport clips the scroll axis too: room at the content's ends keeps the first and last
     items' focus rings whole when scrolled to either edge. */
  [part="content"] {
    display: flex;
    gap: var(--lr-scroller-gap, var(--lr-space-s));
    min-inline-size: max-content;
    padding-inline: var(--_lr-scroller-ring-room);
  }

  :host([orientation="vertical"]) {
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    block-size: 100%;
    min-block-size: 0;
  }

  :host([orientation="vertical"]) [part="base"] {
    grid-template-rows: minmax(0, 1fr);
    block-size: 100%;
    min-block-size: min(
      var(--lr-scroller-min-block-size, var(--lr-size-10rem)),
      100%
    );
    max-block-size: 100%;
  }

  :host([controls][orientation="vertical"]) [part="base"] {
    grid-template-rows: auto minmax(0, 1fr) auto;
  }

  :host([orientation="vertical"]) [part="viewport"],
  :host([orientation="vertical"]) .viewport-wrap {
    block-size: 100%;
  }

  :host([orientation="vertical"]) [part="viewport"] {
    overscroll-behavior-block: contain;
  }

  :host([orientation="vertical"]) [part="content"] {
    /* Keep the flex column intrinsic so tall slotted items create overflow instead of shrinking
       into the viewport's allocated block size. */
    flex-direction: column;
    min-block-size: max-content;
    min-inline-size: 100%;
    box-sizing: border-box;
    padding: var(--_lr-scroller-ring-room);
  }

  :host([orientation="vertical"]) [part="start-shadow"],
  :host([orientation="vertical"]) [part="end-shadow"] {
    inset-inline: 0;
    inline-size: auto;
    block-size: var(--_lr-scroller-effective-shadow-size);
  }
  :host([orientation="vertical"]) [part="start-shadow"] {
    inset-block: 0 auto;
    background: linear-gradient(to bottom, var(--_lr-scroller-effective-shadow-color), transparent);
  }
  :host([orientation="vertical"]) [part="end-shadow"] {
    inset-block: auto 0;
    background: linear-gradient(to top, var(--_lr-scroller-effective-shadow-color), transparent);
  }

  [part~="control"] {
    /* A compact glyph-sized control (tuned by --lr-scroller-control-size, not this floor) whose
       interactive box still meets the shared minimum target -- the small-glyph, padded-hit-box
       pattern of lr-code-block's and lr-json-viewer's [part='toggle']. Covers previous and next,
       which share this part. */
    font: inherit;
    display: inline-grid;
    inline-size: var(--lr-scroller-control-size, var(--lr-size-2rem));
    block-size: var(--lr-scroller-control-size, var(--lr-size-2rem));
    ${iconHitTarget}
    padding: 0;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    cursor: pointer;
    ${interactiveTransition}
    ${iconCentring}
  }

  [part~="control"]:hover:not(:disabled) {
    background: var(--lr-scroller-control-hover-bg, var(--lr-color-brand-quiet));
  }

  /* Held down, the control scrolls repeatedly, so the press is the long-lived state here rather
     than an instant -- the deeper mix of the same brand-quiet fill marks it for its duration. */
  [part~="control"]:active:not(:disabled) {
    background: var(
      --lr-scroller-control-active-bg,
      ${activeFill('var(--lr-scroller-control-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }

  /* no-pressed-state: the viewport is a scroll port, not a target -- pressing it activates
     nothing, and :active matches the ancestors of whatever was pressed, so clicking any slotted
     item would flash this outline around the whole strip. */
  [part="viewport"]:hover:not(:focus-visible) {
    outline-width: var(
      --lr-scroller-hover-outline-width,
      var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))
    );
    outline-style: var(--lr-scroller-hover-outline-style, solid);
    outline-color: var(
      --lr-scroller-hover-outline-color,
      var(--lr-theme-scroll-region-hover-outline-color, var(--lr-color-border))
    );
    ${focusRingOffsetFrom('--lr-scroller-hover-outline-offset')}
  }

  /* previous and next are the same rendered button as [part='control'] above -- each carries both
     tokens (part='control previous'), so this needs the token-matching ~= form, not =. The floor
     is restated per part name because a shadow-part guard lookup is per-name, not
     per-rendered-element. */
  [part~="previous"],
  [part~="next"] {
    ${iconHitTarget}
  }

  [part~="control"]:disabled {
    cursor: default;
    opacity: var(--lr-opacity-disabled);
  }

  [part~="control"]:focus-visible,
  [part="viewport"]:focus-visible {
    ${focusRing}
  }

  /* One right-pointing chevron; the wrapping part points it. Vertical rules come last so they
     win over the equally specific direction rules. */
  [part="previous-glyph"],
  [part="next-glyph"] {
    display: inline-flex;
  }

  [part="previous-glyph"],
  :host(:dir(rtl)) [part="next-glyph"] {
    transform: scaleX(-1);
  }

  :host(:dir(rtl)) [part="previous-glyph"] {
    transform: none;
  }

  :host([orientation="vertical"]) [part="previous-glyph"] {
    transform: rotate(-90deg);
  }

  :host([orientation="vertical"]) [part="next-glyph"] {
    transform: rotate(90deg);
  }

  :host([orientation="vertical"]) [part~="previous"] {
    grid-row: 1;
  }

  :host([orientation="vertical"]) [part~="next"] {
    grid-row: 3;
  }

  @media (prefers-reduced-motion: reduce) {
    [part="viewport"] {
      scroll-behavior: var(--_lr-motion-scroll, auto);
    }
  }

  /* Forced colors replace the hover and pressed fills with the page background, and the faded
     opacity alone would leave a disabled control looking enabled: hover and press take the system
     highlight pair, and a disabled control reads GrayText at full opacity. The focus ring is an
     outline, which forced colors keep. */
  @media (forced-colors: active) {
    [part~="control"]:hover:not(:disabled),
    [part~="control"]:active:not(:disabled) {
      forced-color-adjust: none;
      background-color: Highlight;
      border-color: Highlight;
      color: HighlightText;
    }

    [part~="control"]:disabled {
      background-color: ButtonFace;
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
  }
`;
