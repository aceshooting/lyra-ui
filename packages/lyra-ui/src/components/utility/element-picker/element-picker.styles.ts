import { css } from 'lit';

export const styles = css`
  :host {
    display: contents;
  }

  .layer {
    position: fixed;
    inset: 0;
    z-index: var(--lr-layer-toast);
    pointer-events: none;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    overflow: visible;
    inline-size: auto;
    block-size: auto;
  }

  .layer[hidden] {
    display: none;
  }

  [part='outline'] {
    position: fixed;
    box-sizing: border-box;
    pointer-events: none;
    border: var(--lr-border-width-medium) solid var(--lr-element-picker-outline-color, var(--lr-color-brand));
    border-radius: var(--lr-radius-xs);
    background: var(--lr-element-picker-fill, color-mix(in srgb, var(--lr-color-brand) 12%, transparent));
    transition:
      inset-block-start var(--lr-transition-fast),
      inset-inline-start var(--lr-transition-fast),
      inline-size var(--lr-transition-fast),
      block-size var(--lr-transition-fast);
  }

  [part='tooltip'] {
    position: fixed;
    box-sizing: border-box;
    pointer-events: none;
    margin-block-start: var(--lr-space-2xs);
    max-inline-size: min(var(--lr-size-20rem), calc(100vw - 2 * var(--lr-space-s)));
    padding-block: var(--lr-space-2xs);
    padding-inline: var(--lr-space-xs);
    border-radius: var(--lr-radius-xs);
    background: var(--lr-color-surface-overlay);
    color: var(--lr-color-text);
    box-shadow: var(--lr-shadow-m);
    font-family: var(--lr-font-mono);
    font-size: var(--lr-font-size-xs);
    line-height: var(--lr-line-height-compact);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  [part='tooltip'][data-placement='above'] {
    margin-block-start: 0;
    translate: 0 calc(-100% - var(--lr-space-2xs));
  }

  @media (prefers-reduced-motion: reduce) {
    [part='outline'] {
      transition: none;
    }
  }

  @media (forced-colors: active) {
    [part='outline'] {
      border-color: Highlight;
      outline: var(--lr-border-width-thin) solid CanvasText;
      background: transparent;
    }

    [part='tooltip'] {
      border: var(--lr-border-width-thin) solid CanvasText;
      background: Canvas;
      color: CanvasText;
    }
  }
`;
