import { activeFill, focusRing, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { blockHost, wrapGuard } from '../../../internal/layout-fragments.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    ${blockHost}
    max-inline-size: var(--_lr-timeline-item-max-inline-size, 100%);
    content-visibility: var(--_lr-timeline-item-cv, visible);
    contain-intrinsic-block-size: auto var(--lr-size-4rem);
  }

  [part~='base'] {
    /* Isolate shadow descendants from per-item time-axis placement custom properties so Blink's
       matched-properties cache stays shared across thousands of items. */
    --_lr-timeline-item-offset: initial;
    --_lr-timeline-item-lane: initial;
    --_lr-timeline-lane-indent: initial;
    /* flex normally; an alternating parent timeline switches it to three grid columns with the
       rail in the middle one. */
    display: var(--_lr-timeline-item-base-display, flex);
    grid-template-columns: 1fr auto 1fr;
    min-inline-size: 0;
    flex-direction: var(--_lr-timeline-item-direction, row);
    gap: var(--lr-space-s);
  }

  [part='track'] {
    position: relative;
    display: flex;
    flex-direction: var(--_lr-timeline-item-track-direction, column);
    justify-content: var(--_lr-timeline-item-track-justify, flex-start);
    align-items: center;
    flex: 0 0 auto;
    grid-column: var(--_lr-timeline-item-track-col, auto);
    grid-row: 1;
    /* The marker's resting size, which the rail halves of a centered marker measure around. */
    --_lr-timeline-marker-extent: var(--lr-timeline-marker-size, var(--lr-size-1em));
    padding-block-end: calc(var(--_lr-timeline-item-track-pad, 0) * var(--lr-timeline-gap, var(--lr-space-l)));
  }
  [part='track'][data-has-icon] {
    --_lr-timeline-marker-extent: var(--lr-timeline-icon-marker-size, calc(2 * var(--lr-size-1em)));
  }
  [part='track'][data-ordered] {
    --_lr-timeline-marker-extent: var(--lr-timeline-ordered-marker-size, var(--lr-timeline-marker-size, var(--lr-size-1-5rem)));
  }

  [part='marker'] {
    --_lr-ti-marker-size: var(--lr-timeline-marker-size, var(--lr-size-1em));
    --_lr-ti-marker-color: var(--lr-timeline-marker-color, var(--lr-timeline-marker-neutral-color, var(--lr-color-text-quiet)));
    inline-size: var(--_lr-ti-marker-size);
    block-size: var(--_lr-ti-marker-size);
    border-radius: 50%;
    flex: 0 0 auto;
    background: var(--_lr-ti-marker-color);
    color: var(--_lr-ti-marker-color);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }
  :host([variant='brand']) [part='marker'] {
    --_lr-ti-marker-color: var(--lr-timeline-marker-color, var(--lr-timeline-marker-brand-color, var(--lr-color-brand)));
  }
  :host([variant='success']) [part='marker'] {
    --_lr-ti-marker-color: var(--lr-timeline-marker-color, var(--lr-timeline-marker-success-color, var(--lr-color-success)));
  }
  :host([variant='warning']) [part='marker'] {
    --_lr-ti-marker-color: var(--lr-timeline-marker-color, var(--lr-timeline-marker-warning-color, var(--lr-color-warning)));
  }
  :host([variant='danger']) [part='marker'] {
    --_lr-ti-marker-color: var(--lr-timeline-marker-color, var(--lr-timeline-marker-danger-color, var(--lr-color-danger)));
  }
  [part='marker'][data-has-icon] {
    --_lr-ti-marker-size: var(--lr-timeline-icon-marker-size, calc(2 * var(--lr-size-1em)));
    background: transparent;
  }

  /* Ordered timeline: the step number is the marker's content, so the marker becomes a ring around
     real text -- the variant tint moves to the border and the number keeps body-text contrast on
     whatever surface the timeline sits on. It is at least the marker size and grows for a long
     number instead of clipping it. */
  [part='marker'][data-ordered] {
    --_lr-timeline-ordered-marker-size: var(--lr-timeline-ordered-marker-size, var(--lr-timeline-marker-size, var(--lr-size-1-5rem)));
    inline-size: auto;
    min-inline-size: var(--_lr-timeline-ordered-marker-size);
    block-size: var(--_lr-timeline-ordered-marker-size);
    padding-inline: var(--lr-space-2xs);
    border: var(--lr-border-width-medium) solid var(--_lr-ti-marker-color);
    border-radius: var(--lr-radius-pill);
    background: transparent;
    color: var(--lr-timeline-marker-number-color, var(--lr-color-text));
    font-size: var(--lr-font-size-xs);
    font-weight: var(--lr-font-weight-semibold);
    font-variant-numeric: tabular-nums;
    line-height: var(--lr-line-height-none);
  }

  :host([active]) [part='marker'] {
    outline: var(--lr-border-width-medium) solid
      var(--lr-timeline-active-ring-color, var(--_lr-ti-marker-color));
    outline-offset: var(--lr-space-2xs);
    animation: var(--_lr-motion-animation, lr-timeline-item-pulse var(--lr-transition-ambient) infinite);
  }
  @keyframes lr-timeline-item-pulse {
    0%,
    100% {
      transform: scale(0.85);
      opacity: 0.6;
    }
    50% {
      transform: scale(1);
      opacity: 1;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    [part='marker'] {
      animation: none !important;
    }
  }

  [part~='rail'] {
    --_lr-ti-connector-gap: var(--lr-timeline-connector-gap, var(--lr-size-0-35em));
    --_lr-ti-gap: calc(var(--_lr-timeline-item-gap-block-end, 0) * var(--lr-timeline-gap, var(--lr-space-l)));
    flex: 1 1 auto;
    position: var(--_lr-timeline-item-rail-position, static);
    inset: 0;
    inline-size: var(--_lr-timeline-item-rail-inline, var(--lr-timeline-connector-width, var(--lr-timeline-rail-width, var(--lr-border-width-medium))));
    block-size: var(--_lr-timeline-item-rail-block, var(--lr-timeline-connector-width, var(--lr-timeline-rail-width, var(--lr-border-width-medium))));
    margin-block: var(--_lr-timeline-item-rail-gap-block, var(--_lr-ti-connector-gap));
    margin-inline: calc(var(--_lr-timeline-item-rail-gap-inline, 0) * var(--_lr-ti-connector-gap));
    background: var(--_lr-timeline-item-rail-bg, var(--lr-timeline-connector-color, var(--lr-timeline-rail-color, var(--lr-color-border-subtle))));
    /* Suppressed for the last item by <lr-timeline>'s own ::slotted(:last-child) rule; visibility,
       not display, keeps the layout box every other item's track has, so marker alignment stays
       consistent down the list. */
    visibility: var(--_lr-timeline-item-rail-visibility-center, var(--_lr-timeline-item-rail-visibility, visible));
  }

  /* A centered marker splits its rail into the half above and the half below, each stopping one
     connector gap short of the marker. The first item has nothing above it and the last nothing
     below; the empty content value keeps both halves out of every other layout. */
  [part~='rail']::before,
  [part~='rail']::after {
    content: var(--_lr-timeline-item-rail-halves, none);
    position: absolute;
    inset-inline: 0;
    margin-inline: auto;
    inline-size: var(--lr-timeline-connector-width, var(--lr-timeline-rail-width, var(--lr-border-width-medium)));
    background: var(--lr-timeline-connector-color, var(--lr-timeline-rail-color, var(--lr-color-border-subtle)));
  }
  [part~='rail']::before {
    inset-block-start: 0;
    block-size: calc(
      (100% - var(--_lr-ti-gap)) / 2 - var(--_lr-timeline-marker-extent) / 2 -
        var(--_lr-ti-connector-gap)
    );
  }
  [part~='rail']::after {
    inset-block-end: 0;
    block-size: calc(
      (100% + var(--_lr-ti-gap)) / 2 - var(--_lr-timeline-marker-extent) / 2 -
        var(--_lr-ti-connector-gap)
    );
  }
  :host(:first-child) [part~='rail']::before,
  :host(:last-child) [part~='rail']::after {
    display: none;
  }

  [part='content'] {
    grid-column: var(--_lr-timeline-alt-content-col, auto);
    grid-row: 1;
    text-align: var(--_lr-timeline-item-content-align, start);
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-inline-size: 0;
    gap: var(--lr-space-2xs);
    /* Reaches into the gap before the next item so the rail, which stretches to match this
       element's own size (see [part='track']), meets the next item's marker with no seam. Exactly
       one of the two is non-zero at a time, set together by <lr-timeline>'s
       :host / :host([orientation='horizontal']) rules; both default to 0 standalone. */
    padding-block-end: calc(var(--_lr-timeline-item-gap-block-end, 0) * var(--lr-timeline-gap, var(--lr-space-l)));
    padding-inline-end: calc(var(--_lr-timeline-item-gap-inline-end, 0) * var(--lr-timeline-gap, var(--lr-space-l)));
  }

  /* The opposite column: a fixed share beside the rail so every item's rail lines up, or the other
     grid column of an alternating timeline. */
  [part='opposite'] {
    grid-column: var(--_lr-timeline-alt-opposite-col, auto);
    grid-row: 1;
    flex: 0 0 var(--_lr-timeline-item-opposite-basis, var(--lr-timeline-opposite-size, 30%));
    min-inline-size: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    line-height: var(--lr-line-height-snug);
    overflow-wrap: anywhere;
    text-align: var(--_lr-timeline-item-opposite-align, end);
  }

  /* Every other item of an alternating timeline switches sides. */
  :host(:nth-of-type(even)) [part='content'] {
    grid-column: var(--_lr-timeline-alt-flip-content-col, var(--_lr-timeline-alt-content-col, auto));
    text-align: var(--_lr-timeline-alt-flip-content-align, var(--_lr-timeline-item-content-align, start));
  }
  :host(:nth-of-type(even)) [part='opposite'] {
    grid-column: var(--_lr-timeline-alt-flip-opposite-col, var(--_lr-timeline-alt-opposite-col, auto));
    text-align: var(--_lr-timeline-alt-flip-opposite-align, var(--_lr-timeline-item-opposite-align, end));
  }

  [part='header'] {
    display: flex;
    min-inline-size: 0;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--lr-space-xs);
  }

  [part='title'] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    color: var(--lr-color-text);
    font-weight: var(--lr-timeline-title-font-weight, var(--lr-font-weight-semibold));
    line-height: var(--lr-line-height-snug);
  }

  [part='timestamp'] {
    flex: 0 1 auto;
    ${wrapGuard}
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
  }

  [part='description'] {
    min-inline-size: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-md-sm);
    line-height: var(--lr-line-height-1-4);
    overflow-wrap: anywhere;
  }

  [part='cluster'] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    ${iconHitTarget}
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  [part='cluster-count'] {
    --_lr-ti-cluster-size: var(--lr-timeline-cluster-size, var(--lr-size-2rem));
    --_lr-ti-cluster-bg: var(--lr-timeline-cluster-bg, var(--lr-color-brand));
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-inline-size: var(--_lr-ti-cluster-size);
    min-block-size: var(--_lr-ti-cluster-size);
    padding-inline: var(--lr-space-xs);
    border-radius: var(--lr-radius-pill);
    background: var(--_lr-ti-cluster-bg);
    color: var(--lr-timeline-cluster-color, var(--lr-color-on-brand));
    font-size: var(--lr-font-size-sm);
    font-weight: var(--lr-font-weight-semibold);
    line-height: var(--lr-line-height-snug);
    ${interactiveTransition}
  }
  [part='cluster']:hover [part='cluster-count'] {
    background: ${hoverFill('var(--_lr-ti-cluster-bg)')};
  }
  [part='cluster']:active [part='cluster-count'] {
    background: ${activeFill('var(--_lr-ti-cluster-bg)')};
  }
  [part='cluster']:focus-visible {
    ${focusRing}
  }

  @media (forced-colors: active) {
    [part='marker']:not([data-has-icon]):not([data-ordered]) {
      background: CanvasText;
    }
    [part='marker'][data-ordered] {
      border-color: CanvasText;
    }
    :host([active]) [part='marker'] {
      outline-color: Highlight;
    }
    /* The rail of a centered marker lies over the marker, so only its halves are painted. */
    [part~='rail'] {
      background: var(--_lr-timeline-item-rail-bg, CanvasText);
    }
    [part~='rail']::before,
    [part~='rail']::after {
      background: CanvasText;
    }
    [part='cluster-count'] {
      border: var(--lr-border-width-medium) solid ButtonText;
      background: ButtonFace;
      color: ButtonText;
      forced-color-adjust: auto;
    }
    [part='cluster']:hover [part='cluster-count'] {
      border-color: Highlight;
    }
    [part='cluster']:active [part='cluster-count'] {
      forced-color-adjust: none;
      border-color: Highlight;
      background: Highlight;
      color: HighlightText;
    }
    [part='cluster']:focus-visible {
      outline-color: Highlight;
    }
  }
`;
