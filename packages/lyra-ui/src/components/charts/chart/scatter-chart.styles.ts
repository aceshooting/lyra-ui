import { css } from 'lit';

export const styles = css`
  :host {
    --_lr-scatter-selected-ring-color: var(--lr-scatter-chart-selected-ring-color, var(--lr-color-text));
    --_lr-scatter-pinned-ring-color: var(--lr-scatter-chart-pinned-ring-color, var(--lr-color-brand));
  }
  @media (forced-colors: active) {
    :host {
      --_lr-scatter-selected-ring-color: var(--lr-scatter-chart-selected-ring-color, CanvasText);
      --_lr-scatter-pinned-ring-color: var(--lr-scatter-chart-pinned-ring-color, Highlight);
    }
  }
  [part='color-legend'] {
    display: grid;
    grid-template-columns: minmax(0, var(--lr-scatter-chart-color-legend-inline-size, var(--lr-size-12rem)));
    gap: var(--lr-space-2xs);
    justify-content: var(--lr-chart-legend-justify, start);
    padding-block: var(--lr-space-2xs);
    color: var(--lr-chart-legend-color, var(--_lr-chart-legend-color));
    font-size: var(--lr-chart-legend-font-size, var(--lr-font-size-xs));
    min-inline-size: 0;
  }
  [part='color-legend-label'] {
    overflow-wrap: anywhere;
  }
  [part='color-legend-bar'] {
    display: flex;
    block-size: var(--lr-scatter-chart-color-legend-block-size, var(--lr-size-0-5rem));
    border-radius: var(--lr-radius-xs);
    box-shadow: inset 0 0 0 var(--lr-border-width-thin) var(--lr-color-border);
    overflow: hidden;
  }
  [part='color-legend-step'] {
    flex: 1 1 0;
  }
  [part='color-legend-ticks'] {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--lr-space-2xs);
    font-variant-numeric: tabular-nums;
  }
  [part='color-legend-tick'] {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  @media (forced-colors: active) {
    [part='color-legend-bar'] {
      box-sizing: border-box;
      border: var(--lr-border-width-thin) solid CanvasText;
    }
  }
`;
