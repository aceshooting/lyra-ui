import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~="base"] {
    --_lr-style-panel-gap: var(--lr-style-panel-gap, var(--lr-space-m));
    --_lr-style-panel-col-min: var(--lr-style-panel-column-min-inline-size, var(--lr-size-12rem));
  }

  /* The launcher's design dialog lays its controls out on the same column grid as the panel, so
     the column tokens mean the same in both layouts. */
  [part='base'],
  .design-popover > .controls {
    display: grid;
    gap: var(--_lr-style-panel-gap);
    min-inline-size: 0;
    /* The column count has no fallback on purpose: unset, the declaration is invalid at computed
       time and the grid keeps its single implicit column. Set, each track is at least the column
       minimum and at most one share of the requested count, so auto-fit drops columns as the
       allocation narrows, down to one; min() keeps a lone track inside a very narrow host. */
    grid-template-columns: repeat(auto-fit, minmax(min(100%, max(
      var(--_lr-style-panel-col-min),
      (100% - (var(--lr-style-panel-columns) - 1) * var(--_lr-style-panel-gap)) / var(--lr-style-panel-columns)
    )), 1fr));
  }

  /* The accent row, the reset button, per-axis actions and the dialog's application actions span
     every column, so the swatches and the actions keep one row. */
  [part='base'] > [part='accent'],
  [part='base'] > [part='reset'],
  [part='base'] > .axis-actions,
  .design-popover > .controls > [part='accent'],
  .design-popover > .controls > [part='reset'],
  .design-popover > .controls > .axis-actions,
  .design-popover > .controls > .design-actions {
    grid-column: 1 / -1;
  }

  [part='base'].launchers {
    --_lr-style-panel-launcher-size: var(
      --lr-style-panel-launcher-size,
      var(--lr-icon-button-size-scope, var(--_lr-touch-target-min))
    );
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: var(--lr-style-panel-launcher-justify, flex-start);
    gap: var(--lr-space-xs);
    --lr-locale-picker-trigger-height: var(--_lr-style-panel-launcher-size);
  }

  [part='base'].launchers > lr-icon-button,
  [part='base'].launchers > lr-popover > lr-icon-button[slot='trigger'] {
    --lr-icon-button-size: var(--_lr-style-panel-launcher-size);
  }

  @media (hover: none), (pointer: coarse) {
    [part='base'].launchers > lr-icon-button,
    [part='base'].launchers > lr-popover > lr-icon-button[slot='trigger'] {
      --lr-icon-button-size: max(
        var(--_lr-style-panel-launcher-size),
        var(--_lr-touch-target-min)
      );
    }
  }

  /* The built-in glyphs are 1em SVGs; an inherited --lr-icon-size sizes them like the library's other icons. */
  [part='base'].launchers lr-icon-button svg,
  [part='base'].launchers .trigger-icon > svg {
    inline-size: var(--lr-icon-size, var(--lr-size-1em));
    block-size: var(--lr-icon-size, var(--lr-size-1em));
  }

  [part='base'].launchers [slot='trigger'][data-loading] {
    cursor: progress;
  }

  [part='base'].launchers [slot='trigger'][data-loading] svg {
    animation: var(--_lr-motion-animation, lr-style-panel-loading var(--lr-duration-ambient) var(--lr-easing-emphasized) infinite);
  }

  @keyframes lr-style-panel-loading {
    0%, 100% { opacity: 1; }
    50% { opacity: var(--lr-opacity-muted); }
  }

  @media (prefers-reduced-motion: reduce) {
    [part='base'].launchers [slot='trigger'][data-loading] svg {
      animation: none;
      opacity: var(--lr-opacity-muted);
    }
  }

  .accent-glyph,
  .trigger-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  /* A hidden panel whose accent popover is open at an outside element shows that popover alone. An
     undisplayed panel gets a box outside the flow, so its neighbours keep their place; an invisible
     one keeps the room it takes. */
  :host([data-accent-only='undisplayed']) {
    display: block !important;
    visibility: visible !important;
    position: fixed !important;
    inline-size: 0 !important;
    block-size: 0 !important;
    margin: 0 !important;
    padding: 0 !important;
    border: 0 !important;
  }
  :host([data-accent-only='undisplayed']) [part='base'] > :not([data-anchored]),
  :host([data-accent-only='undisplayed']) [data-anchored] > [slot='trigger'] {
    display: none;
  }
  :host([data-accent-only='invisible']) [data-anchored] {
    visibility: visible;
  }
  :host([data-accent-only='invisible']) [data-anchored] > [slot='trigger'] {
    visibility: hidden;
  }

  .launcher-tooltip {
    display: contents;
  }

  /* The accent popover fits the gemstone row instead of the 20rem popover default, which wraps the
     nine built-in accents 6 + 3; the positioner's available space still caps it on narrow screens. */
  .accent-popover {
    --lr-overlay-max-inline-size: var(--lr-style-panel-accent-max-inline-size, 100vi);
  }

  /* The dialog width token feeds the popover's private default tier, behind its public caps: an
     explicit --lr-overlay-max-inline-size or --max-width still wins, and with none set the popover
     keeps its own default cap. */
  .design-popover {
    --_lr-overlay-max-inline-size-default: var(--lr-style-panel-dialog-max-inline-size);
  }

  /* A shrink-to-fit popup only grows to its content, so with a column count requested the controls
     ask for room for every column at its minimum; the popup's cap and the available space still
     bound them and auto-fit drops the columns that no longer fit. Unset, the declaration is invalid
     at computed time and the controls keep their content width. */
  .design-popover > .controls {
    /* Keep the dialog cap from affecting popovers inside its controls or slotted actions. */
    --_lr-overlay-max-inline-size-default: initial;
    inline-size: calc(
      var(--lr-style-panel-columns) * var(--_lr-style-panel-col-min)
      + (var(--lr-style-panel-columns) - 1) * var(--_lr-style-panel-gap)
    );
  }

  .launcher-end {
    display: contents;
    /* A size set around the panel comes through as inherited. With none set, the touch-target
       minimum takes the place of the theme size, as for the built-in launchers. */
    --lr-icon-button-size-scope: var(--lr-style-panel-launcher-size, inherit);
    --lr-theme-icon-button-size: var(--_lr-touch-target-min);
  }

  .controls {
    display: grid;
    gap: var(--_lr-style-panel-gap);
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  .design-actions,
  .axis-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }


  [part='accent'] {
    display: grid;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    container-name: lr-style-panel-accent;
    container-type: inline-size;
    /* Reserves the full 9-swatch row plus halo padding so a shrink-to-fit popover stays single-row
       on wide viewports while compacting smoothly below 25rem. */
    contain-intrinsic-inline-size: calc(9 * var(--lr-size-2-5rem) + 8 * var(--lr-space-xs) + 2 * var(--lr-space-xs));
  }

  .accent-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }

  [part='accent-picker'] {
    padding: var(--lr-space-xs);
    max-inline-size: 100%;
  }

  /* Compact the 9-gemstone row inside narrow panels and 320px popovers while staying above the
     WCAG 2.5.8 24px minimum target floor and keeping halo clearance intact. */
  @container lr-style-panel-accent (inline-size < 25rem) {
    [part='accent-picker'] {
      --lr-swatch-picker-hit-size: var(--lr-size-1-75rem);
      --lr-swatch-picker-fill-size: var(--lr-size-1-1rem);
      --lr-swatch-picker-gap: var(--lr-space-2xs);
    }
  }

  @container lr-style-panel-accent (inline-size < 18rem) {
    [part='accent-picker'] {
      --lr-swatch-picker-hit-size: var(--lr-size-1-5rem);
      --lr-swatch-picker-fill-size: var(--lr-size-1rem);
      --lr-swatch-picker-gap: var(--lr-space-2xs);
    }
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

  @media (forced-colors: active) {
    [part='chart-palette-preview'] {
      forced-color-adjust: none;
      border: var(--lr-border-width-thin) solid CanvasText;
    }
  }
`;
