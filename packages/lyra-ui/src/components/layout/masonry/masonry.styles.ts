import { css } from 'lit';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
    /* A masonry inside another one does not take over its layout values. */
    --_lr-masonry-gap: initial;
    --_lr-masonry-columns: initial;
    --_lr-masonry-height: initial;
    --_lr-masonry-intrinsic-inline-size: initial;
  }

  /* Before client measurement (including SSR Declarative Shadow DOM), fall back to a responsive
     CSS Grid so slotted items render in natural flow with zero overlap. Once measured, [data-ready]
     switches to positioned masonry placement with explicit container block size. */
  [part='base'] {
    position: relative;
    display: grid;
    grid-template-columns: repeat(
      auto-fill,
      minmax(
        min(
          100%,
          var(
            --lr-masonry-min-column-width,
            var(--_lr-masonry-min-column-width, var(--lr-size-15rem))
          )
        ),
        1fr
      )
    );
    column-gap: var(
      --lr-masonry-column-gap,
      var(--lr-masonry-gap, var(--_lr-masonry-gap, var(--lr-space-m)))
    );
    row-gap: var(
      --lr-masonry-row-gap,
      var(--lr-masonry-gap, var(--_lr-masonry-gap, var(--lr-space-m)))
    );
    align-items: start;
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  [part='base'][data-fixed-columns] {
    grid-template-columns: repeat(var(--_lr-masonry-columns, 1), minmax(0, 1fr));
  }

  /* Placed items are position: absolute, so one empty track stands in for their width. Its zero
     minimum lets every parent shrink the masonry; its maximum, the width at first measurement,
     keeps a shrink-to-fit parent from collapsing. */
  [part='base'][data-ready] {
    grid-template-columns: minmax(
      0,
      var(
        --_lr-masonry-intrinsic-inline-size,
        var(
          --lr-masonry-min-column-width,
          var(--_lr-masonry-min-column-width, var(--lr-size-15rem))
        )
      )
    );
    block-size: var(--_lr-masonry-height, auto);
  }

  [part='base'] ::slotted(*) {
    box-sizing: border-box;
    min-inline-size: 0;
    max-inline-size: 100%;
    margin: 0;
    overflow-wrap: break-word;
  }

  @media (prefers-reduced-motion: no-preference) {
    [part='base'][data-ready][data-animated] ::slotted(:not([hidden])) {
      transition: var(
        --_lr-motion-animation,
        transform
          var(
            --_lr-motion-duration,
            var(--lr-masonry-transition-duration, var(--lr-duration-base))
          )
          var(--lr-easing-standard)
      );
    }
  }
`;
