import { css } from 'lit';
import { blockHost } from '../../../internal/layout-fragments.styles.js';
import { forcedColorsDivider } from '../../../internal/forced-colors.styles.js';

export const styles = css`
  :host {
    display: inline-block;
    max-inline-size: 100%;
    /* The 'm' defaults reproduce the original fixed badge treatment, and mirror <lr-chip>'s
       --lr-chip-font-size/-padding-inline/-min-height trio so both siblings share one size
       vocabulary. */
    --_lr-badge-font-size: var(--lr-font-size-sm);
    --_lr-badge-padding-inline: var(--lr-space-s);
    --_lr-badge-min-height: var(--lr-size-1-25rem);
    /* Gap between the start slot, the label and the end slot; collapses on its own because an empty
       wrapper is display:none rather than zero-width. */
    --_lr-badge-gap: var(--lr-space-2xs);
    /* Rounded rectangle by default; the 'pill' attribute below opts into the pill treatment,
       matching the badge/tag shape vocabulary. Size-invariant, so declared once here rather than
       per effective-size block -- mirrors lr-button's --lr-button-radius. */
    --_lr-badge-radius: var(--lr-radius);

    /* --- Palette: what the 'variant' axis chooses. -------------------------------------------
       Five slots per variant let the 'appearance' axis below route them onto the surface without a
       rule per (variant, appearance) pair. Neutral, the default declared here, is the only variant
       whose border and text colors differ (a bordered "no signal" surface) -- hence -edge and -ink
       as separate slots, not one loud color. -solid and -on-solid read the shared variants sheet's
       generic slots unconditionally, since neutral's values there already ARE the grid's neutral
       row; only -tint, -edge and -ink need the non-neutral rule below. */
    --_lr-badge-tint: var(--lr-color-surface);
    --_lr-badge-solid: var(--lr-color-fill-loud);
    --_lr-badge-edge: var(--lr-color-border-subtle);
    --_lr-badge-ink: var(--lr-color-text);
    --_lr-badge-on-solid: var(--lr-color-on-loud);

    /* --- Surface: what the 'appearance' axis chooses from that palette. ----------------------
       Kept separate from the public --lr-badge-background/-border/-color trio so those three stay
       *undeclared* and still inherit from a consumer's ancestor rule; [part~='base'] below consumes
       them as the first var() arm. These are the 'filled-outlined' default, restated per appearance
       further down. */
    --_lr-badge-fill: var(--lr-badge-tint, var(--_lr-badge-tint));
    --_lr-badge-stroke: var(--lr-badge-edge, var(--_lr-badge-edge));
    --_lr-badge-text: var(--lr-badge-ink, var(--_lr-badge-ink));

    /* --- Attention: the opt-in attention-seeking animation. ----------------------------------
       Duration and easing are separate custom properties, not one compound transition token, so the
       'animation' shorthand below expands to exactly one timing function. */
    --_lr-badge-attention-duration: var(--lr-duration-ambient, 1.8s);
    --_lr-badge-attention-easing: var(--lr-easing-emphasized, ease-in-out);
    --_lr-badge-pulse-spread: var(--lr-size-0-25rem);
    --_lr-badge-bounce-distance: var(--lr-size-0-1875rem);
    /* The status dot uses quiet text for neutral so a passive status indicator reads softly rather
       than as full-contrast body ink; non-neutral variants re-point --_lr-badge-dot-ink to their
       loud fill below, and appearance="accent" re-points --_lr-badge-dot-color to on-solid. */
    --_lr-badge-dot-ink: var(--lr-color-text-quiet);
    --_lr-badge-dot-color: var(--lr-badge-ink, var(--_lr-badge-dot-ink));
  }

  :host([pill]) {
    --_lr-badge-radius: var(--lr-radius-pill);
  }

  [part~='base'] {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-badge-gap, var(--_lr-badge-gap));
    max-inline-size: 100%;
    min-block-size: var(--lr-badge-min-height, var(--_lr-badge-min-height));
    box-sizing: border-box;
    padding-block: var(--lr-badge-padding-block, 0);
    padding-inline: var(--lr-badge-padding-inline, var(--_lr-badge-padding-inline));
    border: var(--lr-badge-border-width, var(--lr-border-width-thin)) solid var(--lr-badge-border, var(--lr-badge-stroke, var(--_lr-badge-stroke)));
    border-radius: var(--lr-badge-radius, var(--_lr-badge-radius));
    background: var(--lr-badge-background, var(--lr-badge-fill, var(--_lr-badge-fill)));
    color: var(--lr-badge-color, var(--lr-badge-text, var(--_lr-badge-text)));
    font-size: var(--lr-badge-font-size, var(--_lr-badge-font-size));
    font-family: var(--lr-badge-font-family, inherit);
    font-weight: var(--lr-badge-font-weight, var(--lr-font-weight-medium));
    line-height: var(--lr-badge-line-height, var(--lr-line-height-compact));
    text-transform: var(--lr-badge-text-transform, none);
  }
  /* A dot-only plain badge has no label or visible chrome, so omit border, padding and min-height
     unless the consumer explicitly sets them. */
  :host([appearance='plain']) [part~='base'][data-dot-only] {
    min-block-size: var(--lr-badge-min-height, auto);
    padding-block: var(--lr-badge-padding-block, 0);
    padding-inline: var(--lr-badge-padding-inline, 0);
    border-width: var(--lr-badge-border-width, 0);
  }

  [part='start'],
  [part='end'] {
    display: inline-flex;
    /* Shrinkable, not redundant: max-inline-size caps each adornment at 100% alone, so two
       oversized adornments only fit the allocation when they can shrink. The label's zero flex
       basis keeps them at their natural size until the label itself has no room left. */
    flex: 0 1 auto;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow: hidden;
    align-items: center;
  }
  /* Defeats the display:inline-flex above -- the UA [hidden] rule alone loses to it at equal
     specificity. Same fix as <lr-chip>'s [part='icon'][hidden] override. */
  [part='start'][hidden],
  [part='end'][hidden] {
    display: none;
  }
  [part='start'] ::slotted(*),
  [part='end'] ::slotted(*) {
    ${blockHost}
  }
  /* The author-origin display above outranks the UA stylesheet's '[hidden] { display: none }', so a
     consumer's hidden slotted child would still paint and hit-test. Restated here with the UA
     rule's find-in-page carve-out so 'hidden' keeps meaning hidden. */
  [part='start'] ::slotted([hidden]:not([hidden='until-found' i])),
  [part='end'] ::slotted([hidden]:not([hidden='until-found' i])) {
    display: none;
  }

  /* The label truncates, not the whole surface: keeping overflow off [part~='base'] lets the
     removable tag's oversized hit target overhang the compact pill without being clipped. */
  [part='content'] {
    flex: 1 1 0;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* Opt-in multi-line label, the same four declarations as lr-button's and lr-chip's wrap. */
  :host([wrap]) [part='content'] {
    overflow: visible;
    text-overflow: clip;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  [part='content'][hidden] {
    display: none;
  }

  [part='dot'] {
    flex: none;
    inline-size: var(--lr-badge-dot-size, var(--lr-size-0-5rem));
    block-size: var(--lr-badge-dot-size, var(--lr-size-0-5rem));
    border-radius: var(--lr-radius-pill);
    /* currentColor is the dot colour, so the shared pulse ring below takes the dot's colour. */
    color: var(--lr-badge-dot-color, var(--_lr-badge-dot-color));
    background: currentColor;
  }

  /* --- variant: the palette ----------------------------------------------------------------
     One rule for all four non-neutral variants: the shared variants sheet already re-points
     --lr-color-fill-* at the active variant's row of the semantic grid, so the badge reads generic
     slots and never names a variant. Neutral is excluded, not mapped, keeping the ambient
     "no signal" surface/border/text on :host above instead of the grid's grey neutral row. Matching
     [variant] as well as :not([variant='neutral']) keeps a host that has not reflected its default
     attribute yet on those same neutral values. */
  :host([data-effective-variant]:not([data-effective-variant='neutral'])) {
    --_lr-badge-tint: var(--lr-color-fill-quiet);
    --_lr-badge-edge: var(--lr-color-fill-loud);
    --_lr-badge-ink: var(--lr-color-fill-loud);
    --_lr-badge-dot-ink: var(--lr-color-fill-loud);
  }

  /* --- appearance: palette to surface ------------------------------------------------------
     'transparent' rather than 'none' for the border-less appearances, so switching appearance
     never changes the badge's own layout box. */
  :host([appearance='filled-outlined']) {
    --_lr-badge-fill: var(--lr-badge-tint, var(--_lr-badge-tint));
    --_lr-badge-stroke: var(--lr-badge-edge, var(--_lr-badge-edge));
    --_lr-badge-text: var(--lr-badge-ink, var(--_lr-badge-ink));
  }
  :host([appearance='filled']) {
    --_lr-badge-fill: var(--lr-badge-tint, var(--_lr-badge-tint));
    --_lr-badge-stroke: transparent;
    --_lr-badge-text: var(--lr-badge-ink, var(--_lr-badge-ink));
  }
  :host([appearance='outlined']) {
    --_lr-badge-fill: transparent;
    --_lr-badge-stroke: var(--lr-badge-edge, var(--_lr-badge-edge));
    --_lr-badge-text: var(--lr-badge-ink, var(--_lr-badge-ink));
  }
  :host([appearance='accent']) {
    --_lr-badge-dot-color: var(--lr-badge-on-solid, var(--_lr-badge-on-solid));
    --_lr-badge-fill: var(--lr-badge-solid, var(--_lr-badge-solid));
    --_lr-badge-stroke: var(--lr-badge-solid, var(--_lr-badge-solid));
    --_lr-badge-text: var(--lr-badge-on-solid, var(--_lr-badge-on-solid));
  }
  :host([appearance='plain']) {
    --_lr-badge-fill: transparent;
    --_lr-badge-stroke: transparent;
    --_lr-badge-text: var(--lr-badge-ink, var(--_lr-badge-ink));
  }

  /* --- size --------------------------------------------------------------------------------- */
  :host([data-effective-size='2xs']) {
    --_lr-badge-font-size: var(--lr-font-size-2xs);
    --_lr-badge-padding-inline: var(--lr-space-2xs);
    --_lr-badge-min-height: var(--lr-size-0-9375rem);
  }
  :host([data-effective-size='xs']) {
    --_lr-badge-font-size: var(--lr-font-size-xs);
    --_lr-badge-padding-inline: var(--lr-space-xs);
    --_lr-badge-min-height: var(--lr-size-1rem);
  }
  :host([data-effective-size='s']) {
    --_lr-badge-font-size: var(--lr-font-size-xs);
    --_lr-badge-padding-inline: var(--lr-size-0-375rem);
    --_lr-badge-min-height: var(--lr-size-1-1rem);
  }
  :host([data-effective-size='l']) {
    --_lr-badge-font-size: var(--lr-font-size-m);
    --_lr-badge-padding-inline: var(--lr-space-m);
    --_lr-badge-min-height: var(--lr-size-1-5rem);
  }
  :host([data-effective-size='xl']) {
    --_lr-badge-font-size: var(--lr-font-size-lg);
    --_lr-badge-padding-inline: var(--lr-space-l);
    --_lr-badge-min-height: var(--lr-size-1-75rem);
  }

  /* --- attention ---------------------------------------------------------------------------- */
  :host([pulse]:not([attention])),
  :host([attention='pulse']) {
    --_lr-badge-pulse-color: var(
      --pulse-color,
      color-mix(in srgb, currentColor 40%, transparent)
    );
  }
  :host([pulse]:not([attention])) [part~='base'],
  :host([attention='pulse']) [part~='base'] {
    animation: var(--_lr-motion-animation, lr-badge-pulse var(--lr-badge-attention-duration, var(--_lr-badge-attention-duration)) var(--lr-badge-attention-easing, var(--_lr-badge-attention-easing))
      infinite);
  }
  /* A dot badge pulses the dot itself rather than the whole surface. */
  :host([dot][pulse]:not([attention])) [part~='base'],
  :host([dot][attention='pulse']) [part~='base'] {
    animation: none;
  }
  :host([dot][pulse]:not([attention])) [part='dot'],
  :host([dot][attention='pulse']) [part='dot'] {
    animation: var(--_lr-motion-animation, lr-badge-pulse var(--lr-badge-attention-duration, var(--_lr-badge-attention-duration)) var(--lr-badge-attention-easing, var(--_lr-badge-attention-easing))
      infinite);
  }
  :host([attention='bounce']) [part~='base'] {
    animation: var(--_lr-motion-animation, lr-badge-bounce var(--lr-badge-attention-duration, var(--_lr-badge-attention-duration)) var(--lr-badge-attention-easing, var(--_lr-badge-attention-easing))
      infinite);
  }

  @keyframes lr-badge-pulse {
    0% {
      box-shadow: 0 0 0 0 var(--lr-badge-pulse-color, var(--_lr-badge-pulse-color));
    }
    70% {
      box-shadow: 0 0 0 var(--lr-badge-pulse-spread, var(--_lr-badge-pulse-spread)) transparent;
    }
    100% {
      box-shadow: 0 0 0 0 transparent;
    }
  }

  /* Vertical, so it needs no logical-property mirroring: block-direction motion means the same
     thing under dir="rtl". */
  @keyframes lr-badge-bounce {
    0%,
    25%,
    55%,
    100% {
      transform: translateY(0);
    }
    40% {
      transform: translateY(calc(-1 * var(--lr-badge-bounce-distance, var(--_lr-badge-bounce-distance))));
    }
  }

  /* The attention animations are decorative and infinite, so they stop outright rather than merely
     shortening. The shared token layer already clamps every animation's duration and iteration
     count under this query; naming animation itself keeps the badge provably still. */
  @media (prefers-reduced-motion: reduce) {
    [part~='base'],
    [part='dot'] {
      animation: none !important;
    }
  }

  /* Forced colors replace the background the dot is painted with; a system colour keeps it, and a
     filled badge retains a visible pill boundary when its fill flattens to Canvas. */
  ${forcedColorsDivider("[part='dot']")}
  @media (forced-colors: active) {
    :host([appearance='filled']) [part~='base'] {
      border-color: CanvasText;
    }
  }
`;
