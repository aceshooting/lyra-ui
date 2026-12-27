import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { activeFill, disabledControl, focusRingShorthand, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { wideContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { containerHost, tintedQuietText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${containerHost}
    color: var(--lr-color-text);
  }

  [part~='video-playlist'] {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(var(--lr-size-15rem), 1fr);
    gap: var(--lr-space-m);
    align-items: start;
  }

  [data-video-stage] {
    min-inline-size: 0;
  }

  [part='playlist'] {
    max-block-size: var(--lr-size-30rem);
    display: grid;
    gap: var(--lr-space-xs);
    margin: 0;
    padding: var(--lr-space-xs);
    overflow: auto;
    list-style: none;
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
  }

  [part='playlist-item'] {
    inline-size: 100%;
    ${iconHitTarget}
    display: grid;
    grid-template-columns: var(--lr-size-7rem) minmax(0, 1fr);
    gap: var(--lr-space-s);
    align-items: center;
    padding: var(--lr-space-xs);
    border: var(--lr-border-width-thin) solid transparent;
    border-radius: var(--lr-radius-xs);
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
    ${interactiveTransition}
  }

  /* A disabled row (an inert child, or a server-seeded row before hydration) takes no pointer
     feedback, so a seeded current row keeps its current paint under the pointer. */
  [part='playlist-item']:where(:not(:disabled)):hover {
    border-color: var(--lr-video-playlist-item-hover-border-color, var(--lr-color-border-strong));
    background: var(
      --lr-video-playlist-item-hover-bg,
      ${hoverFill('var(--lr-color-surface)')}
    );
  }

  [part='playlist-item']:where(:not(:disabled)):active {
    background: var(
      --lr-video-playlist-item-active-bg,
      ${activeFill('var(--lr-video-playlist-item-hover-bg, var(--lr-color-surface))')}
    );
  }

  [part='playlist-item']:where(:not([aria-current='true']):not(:disabled)):is(:hover, :active) [part='playlist-duration'] {
    color: var(--lr-color-text);
  }

  [part='playlist-item']:focus-visible {
    ${focusRingShorthand}
  }

  [part='playlist-item']:where([aria-current='true']) {
    border-color: var(
      --lr-video-playlist-item-current-border-color,
      var(--lr-color-brand)
    );
    background: var(
      --lr-video-playlist-item-current-bg,
      var(--lr-color-brand-fill-quiet)
    );
    ${tintedQuietText}
  }
  [part='playlist-item']:where([aria-current='true']:not(:disabled)):hover {
    border-color: var(--lr-video-playlist-item-current-border-color, var(--lr-color-brand));
    background: ${hoverFill('var(--lr-video-playlist-item-current-bg, var(--lr-color-brand-fill-quiet))')};
  }
  [part='playlist-item']:where([aria-current='true']:not(:disabled)):active {
    border-color: var(--lr-video-playlist-item-current-border-color, var(--lr-color-brand));
    background: ${activeFill('var(--lr-video-playlist-item-current-bg, var(--lr-color-brand-fill-quiet))')};
  }

  [part='playlist-item']:where(:disabled) {
    color: var(--lr-color-text-quiet);
    ${disabledControl}
  }

  [part='playlist-thumbnail'] {
    overflow: hidden;
    display: block;
    inline-size: 100%;
    aspect-ratio: 16 / 9;
    border-radius: var(--lr-radius-xs);
    background: var(--lr-color-surface-raised);
  }

  [part='playlist-thumbnail'] img {
    display: block;
    inline-size: 100%;
    block-size: 100%;
    object-fit: cover;
  }

  [part='playlist-thumbnail'] lr-icon {
    inline-size: 100%;
    block-size: 100%;
    display: grid;
    place-items: center;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-lg);
  }

  [data-item-copy] {
    min-inline-size: 0;
    display: grid;
    gap: var(--lr-space-2xs);
  }

  [part='playlist-title'] {
    min-inline-size: 0;
    overflow: hidden;
    color: inherit;
    font-size: var(--lr-font-size-sm);
    font-weight: var(--lr-font-weight-semibold);
    line-height: var(--lr-line-height-snug);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Keep dir='auto' titles aligned with the row's inline-start edge beside the thumbnail in RTL. */
  :host(:dir(ltr)) [part='playlist-title'] {
    text-align: left;
  }

  :host(:dir(rtl)) [part='playlist-title'] {
    text-align: right;
  }

  [part='playlist-duration'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    line-height: var(--lr-line-height-normal);
  }

  @container ${wideContainerQuery} {
    [part~='video-playlist'] {
      grid-template-columns: minmax(0, 1fr);
    }

    [part='playlist'] {
      max-block-size: var(--lr-size-18rem);
    }
  }

  ${forcedColorsPart("[part='playlist-item'][aria-current='true']:where(:not(:disabled):not([aria-disabled='true']))")}

  @media (forced-colors: active) {
    [part='playlist-item']:where(:not([aria-current='true']):not(:disabled):not([aria-disabled='true']):not(:focus-visible)):hover {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part='playlist-item']:where(:not([aria-current='true']):not(:disabled):not([aria-disabled='true']):not(:focus-visible)):active {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    [part='playlist-item'][aria-current='true']:where(:not(:disabled):not([aria-disabled='true'])) [part='playlist-duration'] {
      color: HighlightText;
    }
    [part='playlist-item']:is(:disabled, [aria-disabled='true']) {
      background: Canvas;
      color: GrayText;
      opacity: 1;
    }
    [part='playlist-item'][aria-current='true']:is(:disabled, [aria-disabled='true']) {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part='playlist-item']:is(:disabled, [aria-disabled='true']) [part='playlist-duration'] {
      color: inherit;
    }
  }
`;
