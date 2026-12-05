import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
  }

  [part='base'] {
    display: grid;
    gap: var(--lr-style-panel-gap, var(--lr-space-m));
    min-inline-size: 0;
  }

  [part='base'].launchers {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    --lr-icon-button-size-scope: var(--_lr-touch-target-min);
    --lr-locale-picker-trigger-height: var(--lr-icon-button-size-scope);
  }

  /* The built-in glyphs are 1em SVGs; an inherited --lr-icon-size sizes them like the library's other icons. */
  [part='base'].launchers lr-icon-button > svg {
    inline-size: var(--lr-icon-size, var(--lr-size-1em));
    block-size: var(--lr-icon-size, var(--lr-size-1em));
  }

  /* The accent popover fits the gemstone row instead of the 20rem popover default, which wraps the
     nine built-in accents 6 + 3; the positioner's available space still caps it on narrow screens. */
  .accent-popover {
    --lr-overlay-max-inline-size: var(--lr-style-panel-accent-max-inline-size, 100vi);
  }

  .launcher-end {
    display: contents;
  }

  .controls {
    display: grid;
    gap: var(--lr-style-panel-gap, var(--lr-space-m));
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  [part='accent'] {
    display: grid;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }

  [part='accent-label'] {
    font-size: var(--lr-form-control-label-font-size, inherit);
    font-weight: var(--lr-form-control-label-font-weight, var(--lr-font-weight-semibold));
    color: var(--lr-form-control-label-color, var(--lr-color-text));
  }

  .palette-control {
    display: grid;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }

  [part='chart-palette-preview'] {
    display: flex;
    min-block-size: var(--lr-space-s);
    overflow: hidden;
    border-radius: var(--lr-radius-xs);
  }

  [part='chart-palette-preview'] span {
    flex: 1;
    background: var(--_lr-style-panel-series-color, var(--lr-color-border));
  }

  .custom-accent {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--lr-space-xs);
  }

  [part='reset'] {
    justify-self: start;
  }
`;
