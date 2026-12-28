import { css } from 'lit';

export const styles = css`
  :host {
    display: inline-block;
    /* Containing block for the still-loading image below, so it overlays this box instead of the
       viewport. */
    position: relative;
    aspect-ratio: var(--lr-flag-aspect-ratio, 4 / 3);
    block-size: var(--lr-flag-size, var(--lr-size-1em));
    line-height: 0;
    max-inline-size: 100%;
    vertical-align: middle;
  }
  [part='image'],
  [part='fallback-image'] {
    display: block;
    block-size: 100%;
    inline-size: 100%;
    border-radius: var(--lr-flag-radius, calc(var(--lr-radius) * 0.33));
    object-fit: var(--lr-flag-object-fit, cover);
  }
  /* The img carries hidden for the whole loading phase, so the skeleton stands alone.
     display: block above is author origin and beats the UA "[hidden] { display: none }" whatever
     the specificities, so the undecoded img laid out as a second full-size block BELOW the
     skeleton -- broken-image glyph or alt text, spilling past the host. display: none is NOT the
     fix, uniquely here: the img is loading="lazy", and a lazy image with no box is never near the
     viewport, so the fetch never starts, load never fires and the flag stays a skeleton forever.
     Out of flow plus visibility instead: nothing painted, nothing exposed to assistive technology,
     no scrollable overflow added to an ancestor, and the box the lazy-load check still occupies
     keeps a below-the-fold flag deferring. No "until-found" carve-out (unlike lr-random-content's
     slotted candidates): the element is the component's own, the attribute never author-set, and
     half-fetched image bytes are not for find-in-page to reveal. */
  /* An inset box-shadow on a replaced <img> paints beneath the image content, so the ring is its
     own overlay above it. */
  .ring {
    position: absolute;
    inset: 0;
    border-radius: var(--lr-flag-radius, calc(var(--lr-radius) * 0.33));
    box-shadow: 0 0 0 var(--lr-border-width-thin) var(--lr-color-border-subtle) inset;
    pointer-events: none;
  }
  .skeleton {
    --lr-skeleton-border-radius: var(--lr-flag-radius, calc(var(--lr-radius) * 0.33));
  }
  :host([shape='circle']) .ring {
    border-radius: 50%;
  }
  [part='image'][hidden] {
    display: block !important;
    position: absolute;
    inset: 0;
    visibility: hidden;
  }
  [part='error'] {
    display: inline-block;
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
    line-height: var(--lr-line-height-normal);
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
  :host([data-error]) {
    aspect-ratio: auto;
    block-size: auto;
    inline-size: auto;
    line-height: var(--lr-line-height-normal);
    vertical-align: baseline;
  }
  /* A flag beside a name shows nothing in its place; one missing flag in a list keeps its box. */
  :host([data-decorative][data-error]),
  :host([data-decorative='']:where([data-unresolved])) {
    display: none;
  }
  /* :not([data-error]) keeps the error-state auto sizing above from being clipped back down to a
     fixed circle box -- the two rules are otherwise equal specificity, so this later one would win
     and clip the error text. */
  :host([shape='circle']:not([data-error])) {
    block-size: var(--lr-flag-size, var(--lr-size-1em));
    /* The width follows the height, also one set as a plain height. fit-content keeps a stretching
       flex column from widening the circle. */
    aspect-ratio: 1;
    inline-size: fit-content;
  }
  :host([shape='circle']) :is([part='image'], [part='fallback-image']) {
    inline-size: 100%;
    block-size: 100%;
    border-radius: 50%;
  }

  /* Forced colors drop every box-shadow, so the ring draws a real border there instead. */
  @media (forced-colors: active) {
    .ring {
      border: var(--lr-border-width-thin) solid CanvasText;
      box-shadow: none;
    }
    [part='error'] {
      color: CanvasText;
      text-decoration: underline;
      text-decoration-style: wavy;
    }
  }
`;
