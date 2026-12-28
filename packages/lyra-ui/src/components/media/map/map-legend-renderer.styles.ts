import { css } from 'lit';
import { activeFill, disabledControl, focusRing, hoverFill, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { glassScrollLayerStyles } from '../../../internal/glass-scroll-layer.styles.js';

export const mapLegendRendererStyles = css`
  /* Declared again on the panels, so a token set through their own part changes them. */
  :host, [part='legend'], [part='legend-stack'], [part='legend-swatch'],
  [part='legend-group'], [part='legend-derived'] {
    --_lr-map-legend-gap: var(--lr-map-legend-gap, var(--lr-space-xs));
    --_lr-map-legend-row-gap: var(--lr-map-legend-row-gap, var(--_lr-map-legend-gap));
    --_lr-map-legend-inset-i: var(--lr-map-legend-inset-inline, var(--lr-space-s));
    --_lr-map-legend-inset-b: var(--lr-map-legend-inset-block, var(--lr-space-s));
    --_lr-map-legend-swatch: var(--lr-map-legend-swatch-size, var(--lr-size-0-75rem));
  }
  [part='legend'],
  [part='legend-stack'] {
    /* Each edge offset folds the panel inset, the measured native control rows, the authored
       control insets, and any observed legend obstacles together, so the panel clears them in every
       placement. */
    --_lr-map-legend-block-start: calc(var(--_lr-map-legend-inset-b) + var(--_lr-map-legend-controls-top, var(--_lr-map-controls-top, 0px)) + var(--_lr-map-controls-inset-block-start, var(--lr-map-controls-inset-block-start, 0px)) + var(--_lr-map-legend-avoid-block-start, 0px));
    --_lr-map-legend-block-end: calc(var(--_lr-map-legend-inset-b) + var(--_lr-map-legend-controls-bottom, var(--_lr-map-controls-bottom, 0px)) + var(--_lr-map-controls-inset-block-end, var(--lr-map-controls-inset-block-end, 0px)) + var(--_lr-map-legend-avoid-block-end, 0px));
    --_lr-map-legend-inline-start: calc(var(--_lr-map-legend-inset-i) + var(--_lr-map-controls-inset-inline-start, var(--lr-map-controls-inset-inline-start, 0px)) + var(--_lr-map-legend-avoid-inline-start, 0px));
    --_lr-map-legend-inline-end: calc(var(--_lr-map-legend-inset-i) + var(--_lr-map-controls-inset-inline-end, var(--lr-map-controls-inset-inline-end, 0px)) + var(--_lr-map-legend-avoid-inline-end, 0px));
    position: absolute;
    grid-row: 1;
    justify-self: start;
    inset-block-end: var(--_lr-map-legend-block-end);
    inset-inline-start: var(--_lr-map-legend-inline-start);
    z-index: var(--lr-layer-content);
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    inline-size: var(--lr-map-legend-inline-size, auto);
    max-inline-size: var(--lr-map-legend-max-inline-size, calc(100% - var(--_lr-map-legend-inline-start) - var(--_lr-map-legend-inline-end)));
    max-block-size: var(--lr-map-legend-max-block-size, calc(100% - var(--_lr-map-legend-block-start) - var(--_lr-map-legend-block-end)));
  }
  [part='legend'] {
    overflow: auto;
    /* Reserve the scrollbar gutter so this scrolling overlay does not punch a transparent
       rectangle into the composited WebGL canvas in Chromium. */
    scrollbar-gutter: var(--lr-theme-scrollbar-gutter, stable);
    scrollbar-width: var(--lr-theme-scrollbar-width, auto);
    scrollbar-color: var(--lr-theme-scrollbar-color, auto);
    gap: var(--_lr-map-legend-gap);
    padding: var(--lr-map-legend-padding, var(--lr-space-xs) var(--lr-space-s));
    --_lr-glass-surface-fill: var(--lr-map-legend-bg, var(--lr-color-surface));
    color: var(--lr-map-legend-color, var(--lr-color-text));
    border: var(--lr-map-legend-border, var(--lr-border-width-thin) solid var(--lr-color-border-subtle));
    border-radius: var(--lr-map-legend-radius, var(--lr-radius));
    /* The legend is pinned over the tiles, so it reads as a layer above the map, not a panel
       beside it. */
    box-shadow: var(--lr-map-legend-shadow, var(--lr-shadow-m));
    backdrop-filter: var(--lr-map-legend-backdrop-filter, none);
    font-family: var(--lr-map-legend-font-family, inherit);
    font-size: var(--lr-map-legend-font-size, var(--lr-font-size-xs));
  }
  /* legendClearance='corner': a corner or side placement clears only the control corners in its
     own logical column (the left corners are the start corners, mirrored under RTL); the centred
     top and bottom placements keep clearing the whole row. */
  :is([part='legend'], [part='legend-stack']):where([data-clearance='corner']):where([data-placement$='start']) {
    --_lr-map-legend-controls-top: calc(var(--_lr-map-controls-top-left, 0px) + var(--lr-map-controls-top-left-inset-block, 0px));
    --_lr-map-legend-controls-bottom: calc(var(--_lr-map-controls-bottom-left, 0px) + var(--lr-map-controls-bottom-left-inset-block, 0px));
  }
  :is([part='legend'], [part='legend-stack']):where([data-clearance='corner']):where([data-placement$='end']) {
    --_lr-map-legend-controls-top: calc(var(--_lr-map-controls-top-right, 0px) + var(--lr-map-controls-top-right-inset-block, 0px));
    --_lr-map-legend-controls-bottom: calc(var(--_lr-map-controls-bottom-right, 0px) + var(--lr-map-controls-bottom-right-inset-block, 0px));
  }
  /* legendClearance='none': the legend insets and explicit legendAvoidElements place the panel
     from the map edge, with no measured control rows and no authored control insets folded in. */
  :is([part='legend'], [part='legend-stack']):where([data-clearance='none']) {
    --_lr-map-legend-block-start: calc(var(--_lr-map-legend-inset-b) + var(--_lr-map-legend-avoid-block-start, 0px));
    --_lr-map-legend-block-end: calc(var(--_lr-map-legend-inset-b) + var(--_lr-map-legend-avoid-block-end, 0px));
    --_lr-map-legend-inline-start: calc(var(--_lr-map-legend-inset-i) + var(--_lr-map-legend-avoid-inline-start, 0px));
    --_lr-map-legend-inline-end: calc(var(--_lr-map-legend-inset-i) + var(--_lr-map-legend-avoid-inline-end, 0px));
  }
  :is([part='legend'], [part='legend-stack']):where([data-placement^='top']) { inset-block-start: var(--_lr-map-legend-block-start); inset-block-end: auto; }
  :is([part='legend'], [part='legend-stack']):where([data-placement$='-end'], [data-placement='end']) { inset-inline-start: auto; inset-inline-end: var(--_lr-map-legend-inline-end); }
  :is([part='legend'], [part='legend-stack']):where([data-placement='top'], [data-placement='bottom']) {
    inset-inline: var(--_lr-map-legend-inline-start) var(--_lr-map-legend-inline-end); margin-inline: auto; inline-size: var(--lr-map-legend-inline-size, fit-content);
  }
  :is([part='legend'], [part='legend-stack']):where([data-placement='start'], [data-placement='end']) {
    inset-block: var(--_lr-map-legend-block-start) var(--_lr-map-legend-block-end); margin-block: auto; block-size: fit-content;
  }
  /* Multi-card legend column: sibling cards slotted in legend-before/legend-after share the same
     corner clearance and obstacle avoidance as the legend card without intercepting map pointers
     between cards. */
  [part='legend-stack'] {
    gap: var(--lr-map-legend-stack-gap, var(--lr-space-xs));
    align-items: flex-start;
    pointer-events: none;
  }
  [part='legend-stack']:where([data-placement$='-end'], [data-placement='end']) {
    align-items: flex-end;
  }
  [part='legend-stack']:where([data-placement='top'], [data-placement='bottom']) {
    align-items: center;
  }
  [part='legend-stack'] > [part='legend'],
  [part='legend-stack'] > slot::slotted(*) {
    pointer-events: auto;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part='legend-stack'] > [part='legend'] {
    position: relative;
    inset: auto;
    margin-inline: 0;
    margin-block: 0;
    flex: 0 1 auto;
    min-block-size: 0;
    max-block-size: 100%;
  }
  /* Further cards slotted into legend-start or legend stack in the panel's own column. */
  [part='legend'] ::slotted(*) { min-inline-size: 0; max-inline-size: 100%; }
  [part='legend-limit'] {
    min-inline-size: 0;
    padding-block-start: var(--lr-space-xs);
    border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    color: var(--lr-color-text-quiet);
    overflow-wrap: anywhere;
  }
  .legend-list {
    display: grid;
    grid-template-columns: repeat(var(--lr-map-legend-columns, 1), minmax(0, 1fr));
    gap: var(--_lr-map-legend-row-gap) var(--_lr-map-legend-gap);
    min-inline-size: 0;
  }
  button[part='legend-disclosure'] {
    display: flex;
    align-items: center;
    align-self: flex-start;
    gap: var(--lr-space-xs);
    ${iconHitTarget}
    min-block-size: max(var(--lr-size-24px), var(--lr-map-legend-disclosure-min-height, var(--lr-icon-button-size)));
    max-inline-size: 100%;
    border: none;
    border-radius: var(--lr-radius-xs);
    padding: var(--lr-map-legend-disclosure-padding, var(--lr-size-2px) var(--lr-space-xs));
    background: transparent;
    color: inherit;
    font: inherit;
    font-weight: var(--lr-map-legend-disclosure-font-weight, var(--lr-font-weight-semibold));
    text-align: start;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: var(--lr-transition-interactive);
  }
  button[part='legend-disclosure'] > span:last-child {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  button[part='legend-disclosure']:where(:not(:disabled):hover) {
    background: ${hoverFill('transparent')};
  }
  button[part='legend-disclosure']:where(:not(:disabled):active) {
    background: ${activeFill('transparent')};
  }
  button[part='legend-disclosure']:where(:focus-visible) {
    ${focusRing}
  }
  button[part='legend-disclosure']:where(:disabled) {
    ${disabledControl}
  }
  [part='legend-disclosure-icon'] {
    display: inline-flex;
    flex: 0 0 auto;
    transition: transform var(--lr-transition-fast);
  }
  :host(:dir(rtl)) [part='legend-disclosure-icon'] {
    transform: rotate(180deg);
  }
  button[part='legend-disclosure'][aria-expanded='true'] [part='legend-disclosure-icon'],
  :host(:dir(rtl)) button[part='legend-disclosure'][aria-expanded='true'] [part='legend-disclosure-icon'] {
    transform: rotate(90deg);
  }
  .legend-gradient {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }
  .legend-gradient .gradient-bar {
    flex: 1 1 var(--lr-size-6rem);
    inline-size: var(--lr-size-6rem);
    min-inline-size: 0;
    block-size: var(--lr-size-0-5rem);
    border-radius: var(--lr-size-2px);
  }
  [part='legend-lo'],
  [part='legend-hi'] {
    flex: 0 1 auto;
    min-inline-size: 0;
    max-inline-size: 35%;
    font-variant-numeric: var(--lr-map-tabular-nums, tabular-nums);
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .legend-gradient .gradient-track {
    display: flex;
    flex: 1 1 var(--lr-size-6rem);
    inline-size: var(--lr-size-6rem);
    flex-direction: column;
    gap: var(--lr-size-2px);
    min-inline-size: 0;
  }
  .gradient-track .gradient-bar {
    flex: none;
    inline-size: 100%;
  }
  .gradient-ticks {
    position: relative;
    block-size: calc(var(--lr-space-m) + var(--lr-space-xs));
    min-inline-size: 0;
  }
  [part='legend-tick'] {
    position: absolute;
    inset-block-start: 0;
    inset-inline-start: var(--_lr-map-tick-position, 0%);
    display: flex;
    flex-direction: column;
    align-items: center;
    translate: -50% 0;
    color: var(--lr-color-text-quiet);
    font-variant-numeric: var(--lr-map-tabular-nums, tabular-nums);
    white-space: nowrap;
  }
  :host(:dir(rtl)) [part='legend-tick'] {
    translate: 50% 0;
  }
  [part='legend-tick']::before {
    content: '';
    inline-size: var(--lr-size-1px);
    block-size: calc(var(--lr-size-2px) * 2);
    background: currentColor;
  }
  :host(:dir(rtl)) .legend-gradient .gradient-bar {
    transform: scaleX(-1);
  }
  .legend-group,
  .legend-section-list {
    display: flex;
    flex-direction: column;
    gap: var(--_lr-map-legend-gap);
    min-inline-size: 0;
  }
  .legend-section-list {
    display: grid;
    grid-template-columns: repeat(var(--lr-map-legend-group-columns, 1), minmax(0, 1fr));
    gap: var(--_lr-map-legend-row-gap) var(--_lr-map-legend-gap);
  }
  [part='legend-group-heading'] {
    min-inline-size: 0;
    padding: var(--lr-map-legend-group-heading-padding, 0);
    color: var(--lr-map-legend-group-heading-color, var(--lr-color-text-quiet));
    font-weight: var(--lr-font-weight-semibold);
    overflow-wrap: anywhere;
  }
  .legend-row {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    font-variant-numeric: var(--lr-map-tabular-nums, tabular-nums);
  }
  .legend-row > span:last-child {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  :host([legend-flow='column']) .legend-list:not([role='list']) {
    grid-template-columns: minmax(0, 1fr);
    row-gap: var(--_lr-map-legend-gap);
  }
  :host([legend-flow='column']) :is(.legend-list[role='list']:not([hidden]), .legend-section-list) {
    display: block;
    columns: var(--lr-map-legend-columns, 1);
    column-gap: var(--_lr-map-legend-gap);
  }
  :host([legend-flow='column']) .legend-row {
    break-inside: avoid;
    margin-block-end: var(--_lr-map-legend-row-gap);
  }
  button[part~='legend-toggle'] {
    display: flex;
    align-items: center;
    gap: var(--lr-map-legend-toggle-gap, var(--lr-space-xs));
    ${iconHitTarget}
    min-block-size: max(var(--lr-size-24px), var(--lr-map-legend-toggle-min-height, var(--lr-icon-button-size)));
    inline-size: var(--lr-map-legend-toggle-inline-size, auto);
    max-inline-size: 100%;
    border: none;
    border-radius: var(--lr-map-legend-toggle-radius, var(--lr-radius-xs));
    padding: var(--lr-map-legend-toggle-padding, var(--lr-size-2px) var(--lr-space-xs));
    background: transparent;
    color: var(--lr-map-legend-toggle-color, inherit);
    font: inherit;
    font-weight: var(--lr-map-legend-toggle-font-weight, inherit);
    font-variant-numeric: var(--lr-map-tabular-nums, tabular-nums);
    text-align: start;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: var(--lr-transition-interactive);
  }
  button[part~='legend-toggle'] > span:last-child {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  button[part~='legend-toggle']:where(:not(:disabled):hover) {
    background: var(--lr-map-legend-toggle-hover-bg, ${hoverFill('transparent')});
  }
  button[part~='legend-toggle']:where(:not(:disabled):active) {
    background: var(--lr-map-legend-toggle-active-bg, ${activeFill('var(--lr-map-legend-toggle-hover-bg, transparent)')});
  }
  button[part~='legend-toggle']:where(:focus-visible) {
    ${focusRing}
  }
  button[part~='legend-toggle']:where(:disabled) {
    ${disabledControl}
  }
  button[part~='legend-toggle-hidden'] [part='legend-swatch'] {
    opacity: var(--lr-map-legend-hidden-swatch-opacity, 0.5);
  }
  button[part~='legend-toggle-hidden'] > span:last-child {
    color: var(--lr-color-text-quiet);
  }
  button[part~='legend-toggle-hidden']:where(:not(:disabled)):is(:hover, :active) > span:last-child {
    color: var(--lr-color-text);
  }
  [part='legend-swatch'] {
    position: relative;
    overflow: hidden;
    inline-size: var(--_lr-map-legend-swatch);
    block-size: var(--_lr-map-legend-swatch);
    border: var(--lr-border-width-thin) solid currentColor;
    border-radius: var(--lr-size-2px);
    flex: 0 0 auto;
  }
  [part='legend-swatch'][data-pattern='diagonal'] {
    border-style: dashed;
  }
  [part='legend-swatch'][data-pattern='dots'] {
    border-style: dotted;
    border-radius: 50%;
  }
  [part='legend-swatch'][data-pattern='crosshatch'] {
    border-style: double;
    border-radius: 0;
  }
  [part='legend-swatch'][data-pattern='diagonal']::before,
  [part='legend-swatch'][data-pattern='crosshatch']::before,
  [part='legend-swatch'][data-pattern='crosshatch']::after,
  [part='legend-swatch'][data-pattern='dots']::before {
    content: '';
    position: absolute;
    inset-block-start: 50%;
    /* Centred without a horizontal shift, which would point the other way under RTL. */
    inset-inline-start: -25%;
    inline-size: 150%;
    block-size: var(--lr-border-width-thin);
    background: currentColor;
    transform: translateY(-50%) rotate(-45deg);
  }
  [part='legend-swatch'][data-pattern='crosshatch']::after {
    transform: translateY(-50%) rotate(45deg);
  }
  [part='legend-swatch'][data-pattern='dots']::before {
    inset-inline-start: calc(50% - var(--lr-size-2px) / 2);
    inline-size: var(--lr-size-2px);
    block-size: var(--lr-size-2px);
    border-radius: 50%;
    transform: translateY(-50%);
  }
  [part='legend-swatch'][data-pattern][data-icon='true'] {
    inline-size: var(--lr-size-1rem);
    block-size: var(--lr-size-1rem);
    border: none;
    border-radius: 0;
    background: none;
  }
  [part='legend-swatch'][data-icon='true']::before,
  [part='legend-swatch'][data-icon='true']::after {
    content: none;
  }
  .legend-icon {
    display: block;
    inline-size: 100%;
    block-size: 100%;
  }
  ${glassScrollLayerStyles}
  [part='legend'] > .glass-scroll-layer {
    margin-block-end: calc(-1 * var(--_lr-map-legend-gap));
  }
  @media (forced-colors: active) {
    button[part~='legend-toggle-hidden']:where(:disabled) > span:last-child {
      color: inherit;
    }
    [part='legend-swatch'] {
      background: Canvas !important;
      border-color: CanvasText;
      color: CanvasText;
    }
    [part='legend-swatch'][data-pattern='solid'] {
      background: CanvasText !important;
    }
    [part='legend-tick']::before,
    [part='legend-swatch'][data-pattern]::before,
    [part='legend-swatch'][data-pattern]::after {
      background: CanvasText;
    }
    [part='legend-swatch'][data-pattern][data-icon='true'] {
      background: Canvas !important;
    }
    button[part~='legend-toggle-hidden'] {
      text-decoration-line: line-through;
      text-decoration-thickness: var(--lr-border-width-medium);
    }
    :is(button[part='legend-disclosure'], button[part~='legend-toggle']):where(:not(:disabled):not(:focus-visible)):is(:hover, :active) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`;
