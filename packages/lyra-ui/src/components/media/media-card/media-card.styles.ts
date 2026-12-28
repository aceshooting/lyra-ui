import { plainFrameBase } from '../../../internal/layout-fragments.styles.js';
import { activeFill, disabledControl, focusRingShorthand, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: inline-block;
    max-inline-size: 100%;
    /* Consumer-tunable cap so one oversized image/video cannot blow out a chat bubble -- same naming
       and contract as lr-document-preview's --lr-document-preview-max-height. Width already caps at
       100% of whatever the host message body allows. */
    --_lr-media-card-max-height: var(--lr-size-20rem);
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~="base"] {
    --_lr-media-card-active-border: var(
      --lr-media-card-active-border-color,
      ${activeFill('var(--lr-color-brand)')}
    );
  }

  /* -- base: shared chrome for every kind's root element (button/div/a/span) */
  [part="base"] {
    display: block;
    max-inline-size: 100%;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-container);
    /* The RESTING frame's own hook, matching the pressed state's existing --lr-media-card-active-bg
       -- the default tier a card actually sits at all day was the only one with no lever, so
       retinting one attachment card meant a ::part(base) rule or an app-wide --lr-color-surface
       change. frame="plain" still wins below: it opts out of card chrome entirely. */
    background: var(--lr-media-card-bg, var(--lr-color-surface));
    overflow: hidden;
    font: inherit;
    color: var(--lr-color-text);
    text-decoration: none;
  }
  /* Resets native button/anchor chrome only where "base" is actually one of those (image and
     file-with-a-safe-link); a plain div/span never had any. These are whole-card actions (an <img>,
     or an icon+filename chip), not compact icon-sized controls, so they deliberately skip the
     --lr-icon-button-size 40px floor -- but a source image can render far smaller, and WCAG 2.5.8
     Target Size (Minimum) still applies at 24px. --lr-size-1-5rem (24px) matches the floor
     lr-breadcrumb-item/lr-segmented/lr-map use. */
  button[part="base"],
  a[part="base"] {
    min-inline-size: var(--lr-size-1-5rem);
    min-block-size: var(--lr-size-1-5rem);
    cursor: var(--lr-media-card-cursor, pointer);
    padding: 0;
    -webkit-tap-highlight-color: transparent;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }
  @media (hover: none), (pointer: coarse) {
    button[part="base"],
    a[part="base"] {
      min-inline-size: var(--_lr-touch-target-min);
      min-block-size: var(--_lr-touch-target-min);
    }
  }
  button[part="base"]:not(:disabled):hover,
  a[part="base"]:not([aria-disabled="true"]):hover {
    border-color: var(--lr-media-card-hover-border-color, var(--lr-color-brand));
  }
  /* Pressed deepens both the border the hover rule tints and the card's own fill; frame="plain"
     opts out of card chrome, pressed included. */
  :host(:not([frame="plain"])) button[part="base"]:not(:disabled):active,
  :host(:not([frame="plain"])) a[part="base"]:not([aria-disabled="true"]):active {
    border-color: var(--_lr-media-card-active-border);
    background: var(
      --lr-media-card-active-bg,
      ${activeFill('var(--lr-media-card-bg, var(--lr-color-surface))')}
    );
  }
  /* frame="plain" has no border to tint, so its hover and pressed cues are an outline in the same
     hooks. Both skip a keyboard-focused card: these rules outrank the :focus-visible rule below on
     specificity, so without the exclusion a hovered or pressed focused card would trade its focus
     ring for the thin hover outline. */
  :host([frame="plain"]) button[part="base"]:where(:not(:disabled):not(:focus-visible)):hover,
  :host([frame="plain"]) a[part="base"]:where(:not([aria-disabled="true"]):not(:focus-visible)):hover {
    outline: var(--lr-border-width-thin) solid var(--lr-media-card-hover-border-color, var(--lr-color-brand));
  }
  :host([frame="plain"]) button[part="base"]:where(:not(:disabled):not(:focus-visible)):active,
  :host([frame="plain"]) a[part="base"]:where(:not([aria-disabled="true"]):not(:focus-visible)):active {
    outline: var(--lr-border-width-medium, var(--lr-border-width-thin)) solid var(--_lr-media-card-active-border);
  }
  [part="base"]:focus-visible {
    ${focusRingShorthand}
  }
  /* Every branch here adds one qualifier over the resting rule it overrides, so the not-allowed
     cursor wins on specificity rather than on source order; the hover/pressed rules above and below
     instead carry their own negation, because a hover rule is already one step more specific than
     this block and could not be outranked from here.
     Each branch reads the state the element ALREADY exposes natively -- :disabled on the two
     rendered <button>s, [aria-disabled="true"] on the anchor (rendered both ways, never omitted) --
     rather than a second, invented [data-disabled] saying the same thing. The button branches are
     the shape lr-icon-button's [part~='button']:disabled group uses, and they are the ones a
     consumer can also reach as ::part(base):disabled / ::part(open-button):disabled, since only a
     pseudo-class may follow ::part(). The anchor has no such pseudo-class; it is styled from
     outside through the reflected host attribute instead (lr-media-card[disabled]::part(base)),
     which is valid for every kind.
     :host(:disabled), never :host([disabled]): only :disabled tracks a fieldset-cascaded
     disablement. This component is not form-associated (an attachment preview is not a form
     control), so that branch is inert today exactly as it is in lr-icon-button's identical
     group, and the native-state branches are what paint. */
  :host(:disabled) [part="base"],
  :host(:disabled) [part="open-button"],
  button[part="base"]:disabled,
  a[part="base"][aria-disabled="true"],
  [part="open-button"]:disabled {
    ${disabledControl}
  }
  /* Chrome escape hatch for a dense list/feed of cards -- the library-wide
     :host([frame='plain']) [part='base'] reset. Image/video kinds already render [part='base'] with
     zero padding, so only the file-chip fallback's span/a[part='base'] visibly changes. */
  :host([frame="plain"]) [part="base"] {
    ${plainFrameBase}
  }

  /* -- image / video media ------------------------------------------- */
  img[part="media"] {
    display: block;
    max-inline-size: 100%;
    max-block-size: var(--lr-media-card-max-height, var(--_lr-media-card-max-height));
    object-fit: contain;
  }
  [part="media-error"] {
    display: block;
    padding: var(--lr-space-m);
    color: var(--lr-color-text);
    overflow-wrap: anywhere;
  }
  /* A failed video keeps its floating open-button, so the message reserves the button's corner:
     the inline end clears the button and its inset, and the block size fits the button whole. */
  div[part="base"] [part="media-error"] {
    min-block-size: calc(var(--lr-icon-button-size) + 2 * var(--lr-space-s));
    padding-inline-end: calc(var(--lr-icon-button-size) + var(--lr-space-s) + var(--lr-space-m));
  }
  video[part="media"] {
    display: block;
    max-inline-size: 100%;
    max-block-size: var(--lr-media-card-max-height, var(--_lr-media-card-max-height));
  }

  /* -- video: base is a plain non-interactive wrapper around the video plus its own separate
     open-button -- see the class doc for why video does not reuse image/file's
     whole-card-button pattern. */
  div[part="base"] {
    position: relative;
    display: inline-block;
    /* The frame clips, so it stays large enough for the open button at its inset. */
    min-inline-size: calc(var(--lr-icon-button-size) + 2 * var(--lr-space-s));
    min-block-size: calc(var(--lr-icon-button-size) + 2 * var(--lr-space-s));
  }
  [part="open-button"] {
    position: absolute;
    inset-block-start: var(--lr-space-s);
    inset-inline-end: var(--lr-space-s);
    display: inline-flex;
    /* The shared minimum tappable size (--lr-icon-button-size), not the former 2rem/32px compact
       overlay cap: this button floats in a corner of the video's own canvas, which has ample room
       for the full floor. */
    ${iconHitTarget}
    padding: 0;
    border: none;
    border-radius: var(--lr-radius);
    background: color-mix(in srgb, var(--lr-color-surface) 78%, transparent);
    color: var(--lr-color-text);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
    ${iconCentring}
  }
  [part="open-button"]:not(:disabled):hover {
    background: var(--lr-color-surface);
  }
  /* Hover only finishes opacifying the translucent scrim, leaving it nowhere further to go; pressed
     mixes that now-solid surface toward --lr-color-mix-partner instead. */
  [part="open-button"]:not(:disabled):active {
    background: ${activeFill('var(--lr-color-surface)')};
  }
  [part="open-button"]:focus-visible {
    ${focusRingShorthand}
  }
  [part="open-button"] svg {
    display: block;
  }
  /* Forced colors drop the translucent scrim, which is the button's only edge and its only hover
     and pressed paint, so the system palette supplies both. */
  @media (forced-colors: active) {
    /* Hover keeps the brand edge, which forced colours map to a system colour, but the pressed edge
       is a colour mix that forced colours flatten to the resting edge, so press restates it. */
    :host(:not([frame="plain"])) button[part="base"]:not(:disabled):active,
    :host(:not([frame="plain"])) a[part="base"]:not([aria-disabled="true"]):active {
      border-color: Highlight;
    }
    :host([frame="plain"]) button[part="base"]:where(:not(:disabled):not(:focus-visible)):active,
    :host([frame="plain"]) a[part="base"]:where(:not([aria-disabled="true"]):not(:focus-visible)):active {
      outline-color: Highlight;
    }
    [part="open-button"] {
      border: var(--lr-border-width-thin) solid ButtonText;
    }
    [part="open-button"]:not(:disabled):hover,
    [part="open-button"]:not(:disabled):active {
      forced-color-adjust: none;
      border-color: Highlight;
      background: Highlight;
      color: HighlightText;
    }
    [part="open-button"]:disabled {
      opacity: 1;
      border-color: GrayText;
      color: GrayText;
    }
  }

  /* -- file-chip fallback (kind="file", or an image/video src that failed
     the safe-URL check) ------------------------------------------------ */
  span[part="base"],
  a[part="base"] {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-s);
    padding: var(--lr-space-xs) var(--lr-space-s);
  }
  [part="file-icon"] {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    font-size: var(--lr-font-size-xl);
    color: var(--lr-color-text-quiet);
  }
  [part="file-icon"] svg {
    display: block;
  }
  [part="filename"] {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: var(--lr-font-weight-semibold);
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text);
  }
`;
