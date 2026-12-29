import { css } from 'lit';
import { visuallyHidden } from '../../../internal/a11y.styles.js';
import { compactContainerQuery, mediumContainerQuery, wideContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { forcedColorsDivider, forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { activeFill, focusRingInwardOffset, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { inlineSizeContainer, noticeText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
    ${inlineSizeContainer}
    --_lr-gantt-unit-default: var(--lr-size-2-5rem);
    --_lr-gantt-hit: var(--lr-size-24px);
    --_row: var(--lr-gantt-row-block-size, var(--lr-icon-button-size));
    --_unit: var(--lr-gantt-unit-inline-size, var(--_lr-gantt-unit-default));
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~="lane"],
  [part~="row"],
  [part~="row-selected"],
  [part~="table"],
  [part~="tick"],
  [part~="timescale-major"],
  [part~="toggle"],
  [part~="toolbar"] {
    --_lr-gantt-gridline: var(--lr-gantt-gridline-color, var(--lr-color-border-subtle));
    --_lr-gantt-row-selected: var(--lr-gantt-row-selected-bg, var(--lr-color-brand-quiet));
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part='toolbar'] button,
  [part='toggle'] {
    --_lr-gantt-btn-active: ${activeFill('var(--lr-gantt-button-hover-bg, var(--lr-color-brand-quiet))')};
  }
  :host([scale='hour']) { --_lr-gantt-unit-default: var(--lr-size-3rem); }
  :host([scale='week']) { --_lr-gantt-unit-default: var(--lr-size-5rem); }
  :host([scale='month']) { --_lr-gantt-unit-default: var(--lr-size-6rem); }
  :host([scale='quarter']) { --_lr-gantt-unit-default: var(--lr-size-8rem); }
  :host([scale='year']) { --_lr-gantt-unit-default: var(--lr-size-10rem); }
  [part='base'] { display: flex; flex-direction: column; min-inline-size: 0; }
  [part='limit'] { ${noticeText} }
  [part='header'] { display: flex; flex-wrap: wrap; align-items: center; gap: var(--lr-space-s); margin-block-end: var(--lr-space-s); }
  [part='toolbar'] { display: flex; flex-wrap: wrap; gap: var(--lr-space-xs); }
  [part='toolbar'] button {
    display: inline-flex; align-items: center; gap: var(--lr-space-2xs);
    ${iconHitTarget}
    padding-inline: var(--lr-space-xs); border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius); background: var(--lr-color-surface); color: var(--lr-color-text);
    font: inherit; cursor: pointer; ${interactiveTransition}
  }
  :is([part='zoom-in-button'], [part='zoom-out-button']) { justify-content: center; ${iconCentring} }
  [part='toolbar'] button:hover:not(:disabled) { background: var(--lr-gantt-button-hover-bg, var(--lr-color-brand-quiet)); }
  [part='toolbar'] button:active:not(:disabled) { background: var(--_lr-gantt-btn-active); }
  [part='toolbar'] button:focus-visible { ${focusRingInwardOffset} }
  [part='toolbar'] button:disabled { cursor: not-allowed; opacity: var(--lr-opacity-disabled); }
  [part='button-glyph'] { display: inline-grid; ${iconCentring} font-size: var(--lr-size-1-25rem); }
  [part='empty'] { padding: var(--lr-space-l); color: var(--lr-color-text-quiet); text-align: center; }

  .frame {
    position: relative;
    min-inline-size: 0;
    --_table: var(--_lr-gantt-table, var(--lr-gantt-table-inline-size, var(--lr-size-20rem)));
    --_chart: calc(var(--_lr-gantt-units) * var(--_unit));
  }
  .frame[data-without-table='true'] { --_table: calc(0px); }
  .probe { position: absolute; visibility: hidden; block-size: 0; pointer-events: none; }
  [data-probe='unit'] { inline-size: var(--_unit); }
  [data-probe='row'] { inline-size: var(--_row); }
  [data-probe='rem'] { inline-size: var(--lr-size-1rem); }
  [part='body'] {
    position: relative;
    overflow: auto;
    /* Resolve a percentage table width against the scrollport once. The sticky
       splitter and every row share this track, even when it overflows. */
    display: grid;
    grid-template-columns: calc(var(--_table) + var(--_chart));
    --_table-track: calc(100% - var(--_chart));
    max-block-size: var(--lr-gantt-body-max-block-size, var(--lr-size-36rem));
    overscroll-behavior: contain;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
  }
  [data-grid] { grid-area: 1 / 1; position: relative; min-inline-size: 0; }
  /* Room for the last row's progress handle, whose target ends below its row in a compact chart. */
  :host([editable]) [data-grid] {
    padding-block-end: max(var(--_row) * 0.2, var(--_lr-gantt-hit) + var(--lr-size-2px) - var(--_row) * 0.5);
  }
  .head {
    position: sticky; inset-block-start: 0; z-index: var(--lr-layer-sticky);
    display: flex; background: var(--lr-color-surface);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border);
  }
  :is([part='table-header'], [part='table']) {
    position: sticky; inset-inline-start: 0; z-index: var(--lr-layer-content);
    flex: none; display: grid;
    inline-size: var(--_table-track);
    grid-template-columns: var(--_lr-gantt-columns);
    background: var(--lr-color-surface);
    border-inline-end: var(--lr-border-width-thin) solid var(--lr-color-border);
  }
  [part='column-header'] {
    display: flex; align-items: end; min-inline-size: 0; padding: var(--lr-space-2xs) var(--lr-space-xs);
    font-size: var(--lr-font-size-sm); font-weight: var(--lr-font-weight-semibold);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  [part='timescale'] { position: relative; flex: none; overflow: hidden; inline-size: var(--_chart); block-size: calc(var(--_row) * 1.6); }
  :is([part='timescale-major'], [part='timescale-minor']) { position: relative; block-size: 50%; }
  [part='timescale-major'] { border-block-end: var(--lr-border-width-thin) solid var(--_lr-gantt-gridline); }
  [part='tick'] {
    position: absolute; inset-block: 0;
    inset-inline-start: calc(var(--_lr-gantt-at) * var(--_unit));
    inline-size: calc(var(--_lr-gantt-length) * var(--_unit));
    padding-inline: var(--lr-space-2xs); overflow: hidden; white-space: nowrap; text-overflow: clip;
    border-inline-start: var(--lr-border-width-thin) solid var(--_lr-gantt-gridline);
    color: var(--lr-color-text-quiet); font-size: var(--lr-font-size-xs); line-height: calc(var(--_row) * 0.8);
  }
  [part='timescale-major'] [part='tick'] { color: var(--lr-color-text); font-weight: var(--lr-font-weight-semibold); }

  [part='rows'] {
    position: relative;
    isolation: isolate;
    z-index: var(--lr-layer-base);
    block-size: calc(var(--_lr-gantt-count) * var(--_row));
  }
  [part~='row'] {
    position: absolute; inset-inline-start: 0; display: flex; inline-size: 100%;
    inset-block-start: calc(var(--_lr-gantt-top, var(--_lr-gantt-row)) * var(--_row));
    block-size: calc(var(--_lr-gantt-lanes, 1) * var(--_row));
    border-block-end: var(--lr-border-width-thin) solid var(--_lr-gantt-gridline);
    ${interactiveTransition}
  }
  /* no-pressed-state: a row is a passive container; its cells and bars carry press feedback. */
  [part~='row']:hover { background: var(--lr-gantt-row-hover-bg, var(--lr-color-surface-container-low)); }
  [part~='row-selected'] { background: var(--_lr-gantt-row-selected); }
  /* no-pressed-state: a row is a passive container; its cells and bars carry press feedback. */
  [part~='row-selected']:hover { background: ${hoverFill('var(--_lr-gantt-row-selected)')}; }
  [part='table'] {
    z-index: var(--lr-layer-sticky);
    background: var(--lr-color-surface);
  }
  /* no-pressed-state: the sticky table mirrors its passive row tint; its cells carry press feedback. */
  [part~='row']:hover [part='table'] {
    background: linear-gradient(var(--lr-gantt-row-hover-bg, var(--lr-color-surface-container-low)), var(--lr-gantt-row-hover-bg, var(--lr-color-surface-container-low))), var(--lr-color-surface);
  }
  [part~='row-selected'] [part='table'] {
    background: linear-gradient(var(--_lr-gantt-row-selected), var(--_lr-gantt-row-selected)), var(--lr-color-surface);
  }
  /* no-pressed-state: the sticky table mirrors its passive row tint; its cells carry press feedback. */
  [part~='row-selected']:hover [part='table'] {
    --_lr-gantt-table-selected-hover: ${hoverFill('var(--_lr-gantt-row-selected)')};
    background: linear-gradient(var(--_lr-gantt-table-selected-hover), var(--_lr-gantt-table-selected-hover)), var(--lr-color-surface);
  }
  :is([part='row-header'], [part='cell']) {
    display: flex; align-items: center; gap: var(--lr-space-2xs); min-inline-size: 0;
    min-block-size: min(var(--lr-icon-button-size), var(--_row)); 
    padding-inline: var(--lr-space-xs); font-size: var(--lr-font-size-sm);
    overflow: hidden; white-space: nowrap; cursor: default; ${interactiveTransition}
  }
  [part='row-header'] { padding-inline-start: calc(var(--lr-space-xs) + var(--_lr-gantt-depth, 0) * var(--lr-space-m)); }
  :is([part='row-header'], [part='cell']):hover { background: ${hoverFill('transparent')}; }
  :is([part='row-header'], [part='cell']):active { background: ${activeFill('transparent')}; }
  :is([part='row-header'], [part='cell'], [part='chart']):focus-visible { ${focusRingInwardOffset} }
  .title { overflow: hidden; text-overflow: ellipsis; }
  [part='toggle'] {
    position: relative;
    display: inline-grid; flex: none; ${iconCentring} inline-size: var(--lr-size-1-25rem); block-size: var(--lr-size-1-25rem);
    border-radius: var(--lr-radius); cursor: pointer; ${interactiveTransition}
  }
  [part='toggle']::before {
    content: ''; position: absolute;
    inset: min(0px, calc((100% - var(--_lr-gantt-hit)) / 2));
  }
  [part='toggle']:hover { background: var(--lr-gantt-button-hover-bg, var(--lr-color-brand-quiet)); }
  [part='toggle']:active { background: var(--_lr-gantt-btn-active); }
  [part='toggle'][data-expanded='true'] { transform: rotate(90deg); }
  :host(:dir(rtl)) [part='toggle'][data-expanded='false'] { transform: scaleX(-1); }
  /* The progress target extends below its row. Clip only along the time axis. */
  [part='chart'] { position: relative; flex: none; inline-size: var(--_chart); overflow-x: clip; }
  /* no-pressed-state: the timeline cell is a passive track; a press lands on a bar, which has its own pressed state. */
  [part='chart']:hover { background: ${hoverFill('transparent')}; }
  [part='lane'] {
    position: absolute; inset-inline: 0; block-size: var(--_row);
    inset-block-start: calc(var(--_lr-gantt-lane) * var(--_row));
    border-block-start: var(--lr-border-width-thin) dashed var(--_lr-gantt-gridline);
  }
  [part='lane']:first-child { border-block-start: 0; }
  :is([part='non-working'], [part='today-marker']) {
    position: absolute; inset-block: 0; pointer-events: none;
    inset-inline-start: calc(var(--_table-track) + var(--_lr-gantt-at) * var(--_unit));
  }
  [part='non-working'] { inline-size: calc(var(--_lr-gantt-length) * var(--_unit)); background: var(--lr-gantt-non-working-bg, var(--lr-color-surface-container-low)); }
  [part='today-marker'] { z-index: var(--lr-layer-content); border-inline-start: var(--lr-border-width-medium) solid var(--lr-gantt-today-color, var(--lr-color-danger)); }

  :is([part~='bar'], [part~='milestone']) {
    position: absolute; z-index: calc(var(--lr-layer-content) + 1); 
    inset-inline-start: calc(var(--_lr-gantt-at) * var(--_unit));
    inset-block-start: calc(var(--_lr-gantt-lane) * var(--_row) + var(--_row) * 0.2);
    block-size: calc(var(--_row) * 0.6);
    color: var(--_lr-gantt-ink, var(--lr-gantt-bar-color, var(--lr-color-on-brand)));
    cursor: pointer; ${interactiveTransition}
  }
  [part~='bar'] {
    display: flex; align-items: center; overflow: visible;
    inline-size: max(calc(var(--_lr-gantt-length) * var(--_unit)), var(--lr-size-2px));
    border-radius: var(--lr-gantt-bar-radius, var(--lr-radius));
    background-color: var(--_lr-gantt-fill, var(--lr-gantt-bar-bg, var(--lr-color-brand)));
  }
  [part~='bar-summary'] {
    --_lr-gantt-summary: var(--_lr-gantt-fill, var(--lr-gantt-summary-bg, var(--lr-color-text)));
    background-color: var(--_lr-gantt-summary);
    color: var(--_lr-gantt-ink, var(--lr-color-surface));
    block-size: calc(var(--_row) * 0.4); inset-block-start: calc(var(--_lr-gantt-lane) * var(--_row) + var(--_row) * 0.3);
  }
  [part~='bar-critical'] {
    --_lr-gantt-critical: var(--_lr-gantt-fill, var(--lr-gantt-critical-bg, var(--lr-color-danger)));
    background-color: var(--_lr-gantt-critical);
  }
  [part~='milestone'] {
    inline-size: calc(var(--_row) * 0.5); block-size: calc(var(--_row) * 0.5);
    inset-block-start: calc(var(--_lr-gantt-lane) * var(--_row) + var(--_row) * 0.25);
    margin-inline-start: calc(var(--_row) * -0.25);
    transform: rotate(45deg);
    background-color: var(--_lr-gantt-fill, var(--lr-gantt-milestone-bg, var(--lr-color-warning)));
  }
  :is([part~='bar'], [part~='milestone']):hover {
    --_lr-gantt-tint: var(--lr-gantt-bar-hover-tint, ${hoverFill('transparent')});
    background-image: linear-gradient(var(--_lr-gantt-tint), var(--_lr-gantt-tint));
  }
  :is([part~='bar'], [part~='milestone']):active { background-image: linear-gradient(${activeFill('transparent')}, ${activeFill('transparent')}); }
  :is([part~='bar'], [part~='milestone']):focus-visible { ${focusRingInwardOffset} z-index: calc(var(--lr-layer-content) + 2); }
  [data-bar][data-outside] { ${visuallyHidden} pointer-events: none; }
  [part='chart']:has([data-outside]:focus-visible) { ${focusRingInwardOffset} }
  [part~='bar-selected'] { outline: var(--lr-border-width-medium) solid var(--lr-color-text); outline-offset: var(--lr-border-width-thin); }
  [part~='bar-pending'] { opacity: var(--lr-opacity-muted); outline: var(--lr-border-width-medium) dashed currentColor; outline-offset: calc(var(--lr-border-width-medium) * -1); }
  [part='progress'] {
    position: absolute; inset-block: 0; inset-inline-start: 0; pointer-events: none;
    inline-size: calc(var(--_lr-gantt-progress) * 100%);
    border-radius: inherit;
    background: var(--lr-gantt-progress-bg, var(--lr-color-text)); opacity: var(--lr-opacity-muted);
  }
  [part='bar-label'] {
    position: relative; min-inline-size: 0; padding-inline: var(--lr-space-2xs);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    font-size: var(--lr-font-size-xs); pointer-events: none;
  }
  [part~='bar-summary'] [part='bar-label'], [part~='milestone'] [part='bar-label'] {
    position: absolute; inset-inline-start: 100%; color: var(--lr-color-text); overflow: visible;
  }
  /* At the last date there is no space for an external label. */
  [part~='bar'][data-at-end] [part='bar-label'] {
    position: relative; inset-inline-start: auto; color: inherit; overflow: hidden;
  }
  [part~='milestone'] [part='bar-label'] { transform: rotate(-45deg); transform-origin: 0 50%; }
  :host(:dir(rtl)) [part~='milestone'] [part='bar-label'] { transform-origin: 100% 50%; }
  :is([part='resize-handle-start'], [part='resize-handle-end'], [part='progress-handle']) {
    position: absolute; inset-block: 0; inline-size: var(--lr-space-xs); ${interactiveTransition}
  }
  /* The handle targets never cover each other on a bar at least 40px long: the resize targets end
     with the bar, and the progress target sits between them, from just below the bar's center (which
     stays free for moving) to the next row's bar. */
  :is([part='resize-handle-start'], [part='resize-handle-end'])::before {
    content: ''; position: absolute; inset-block-start: 0; block-size: max(100%, var(--_lr-gantt-hit));
  }
  [part='resize-handle-start'] { inset-inline-start: 0; z-index: var(--lr-layer-content); cursor: ew-resize; }
  [part='resize-handle-start']::before {
    inset-inline-start: calc((var(--_lr-gantt-hit) - var(--lr-space-s)) * -1);
    inset-inline-end: calc(var(--lr-space-xs) * -1);
  }
  [part='resize-handle-end'] { inset-inline-end: 0; z-index: var(--lr-layer-content); cursor: ew-resize; }
  [part='resize-handle-end']::before {
    inset-inline-start: calc(var(--lr-space-xs) * -1);
    inset-inline-end: calc((var(--_lr-gantt-hit) - var(--lr-space-s)) * -1);
  }
  [part='progress-handle'] {
    --_lr-gantt-handle-inset: min(50%, var(--_lr-gantt-hit) / 2 + var(--lr-space-xs) * 2);
    inset-block-start: max(var(--_row) * 0.3 + var(--lr-size-2px), var(--_row) - var(--_lr-gantt-hit));
    inset-block-end: calc(var(--lr-space-2xs) * -1);
    inset-inline-start: calc(clamp(var(--_lr-gantt-handle-inset), var(--_lr-gantt-progress) * 100%, 100% - var(--_lr-gantt-handle-inset)) - var(--lr-space-2xs));
    z-index: var(--lr-layer-base);
    cursor: col-resize; border-radius: var(--lr-radius);
  }
  [part='progress-handle']::before {
    content: ''; position: absolute;
    inset-block-start: 0; block-size: var(--_lr-gantt-hit);
    inset-inline: calc((100% - var(--_lr-gantt-hit)) / 2);
  }
  :is([part='resize-handle-start'], [part='resize-handle-end'], [part='progress-handle']):hover { background: ${hoverFill('transparent')}; }
  :is([part='resize-handle-start'], [part='resize-handle-end'], [part='progress-handle']):active { background: ${activeFill('transparent')}; }

  :host(:dir(rtl)) [part='dependencies'] { transform: scaleX(-1); }
  [part='dependencies'] {
    position: absolute; overflow: hidden; pointer-events: none; z-index: var(--lr-layer-content);
    inset-inline-start: var(--_table-track);
    inset-block-start: calc(var(--_lr-gantt-row) * var(--_row));
    inline-size: var(--_chart);
    block-size: calc(var(--_lr-gantt-span) * var(--_row));
    color: var(--lr-gantt-dependency-color, var(--lr-color-text-quiet));
  }
  [part~='dependency'] line { stroke: currentColor; stroke-width: var(--lr-border-width-medium); fill: none; }
  [part~='dependency-conflict'] { color: var(--lr-gantt-dependency-conflict-color, var(--lr-color-danger)); }
  [part~='dependency-conflict'] line { stroke-dasharray: 4 3; }
  .arrow path { fill: var(--lr-gantt-dependency-color, var(--lr-color-text-quiet)); }
  .arrow.conflict path { fill: var(--lr-gantt-dependency-conflict-color, var(--lr-color-danger)); }

  .splitter-track {
    grid-area: 1 / 1; display: flex; min-inline-size: 0; pointer-events: none; z-index: var(--lr-layer-sticky);
  }
  /* Match the sticky table's containing block in either scroll direction. */
  .splitter-anchor {
    position: sticky; inset-inline-start: 0; flex: none; inline-size: var(--_table-track);
  }
  [part='splitter'] {
    position: absolute; inset-block: 0; pointer-events: auto;
    inset-inline-end: calc(var(--lr-space-s) / -2);
    inline-size: var(--lr-space-s); min-block-size: var(--lr-icon-button-size);
    cursor: col-resize; touch-action: none; ${interactiveTransition}
  }
  [part='splitter']::before {
    content: ''; position: absolute; inset-block: 0;
    inset-inline-end: 0; inline-size: var(--lr-icon-button-size);
  }
  [part='splitter']:hover { background: var(--lr-gantt-splitter-hover-bg, var(--lr-color-brand-quiet)); }
  [part='splitter']:active { background: ${activeFill('var(--lr-gantt-splitter-hover-bg, var(--lr-color-brand-quiet))')}; }
  [part='splitter']:focus-visible { ${focusRingInwardOffset} }
  .frame[data-without-table='true'] :is([part='table'], [part='table-header']) { ${visuallyHidden} }

  @container ${wideContainerQuery} {
    :is([part='table'], [part='table-header']) { grid-template-columns: minmax(0, 1fr); }
    :is([part='table'], [part='table-header']) > :not(:first-child) { display: none; }
  }
  @container ${mediumContainerQuery} {
    .frame { --_table: min(40%, var(--lr-size-8rem)); }
    [part='splitter'] { display: none; }
    [part='bar-label'] { position: absolute; inset-inline-start: 100%; color: var(--lr-color-text); overflow: visible; }
  }
  @container ${compactContainerQuery} {
    .frame { --_table: calc(0px); }
    :is([part='table'], [part='table-header']) { ${visuallyHidden} }
    [part='today-button'] .label { display: none; }
    [part='today-button'] { justify-content: center; ${iconCentring} }
  }

  @media (hover: none), (pointer: coarse) {
    :host {
      --_lr-gantt-hit: var(--_lr-touch-target-min);
    }
    :is([part~='bar'], [part~='milestone'])::before {
      content: '';
      position: absolute;
      inset-block-start: min(0px, calc((100% - var(--_lr-touch-target-min)) / 2));
      inset-inline-start: min(0px, calc((100% - var(--_lr-touch-target-min)) / 2));
      inline-size: max(100%, var(--_lr-touch-target-min));
      block-size: max(100%, var(--_lr-touch-target-min));
    }
  }

  @media (forced-colors: active) {
    :is([part~='bar'], [part~='milestone']) { forced-color-adjust: none; background: Canvas; color: CanvasText; border: var(--lr-border-width-thin) solid CanvasText; }
    :is([part~='bar'], [part~='milestone']):hover { background-image: none; background-color: Canvas; color: CanvasText; border-color: Highlight; }
    :is([part~='bar'], [part~='milestone']):active { background-image: none; background-color: Canvas; color: CanvasText; border-color: CanvasText; }
    [part='progress'] { forced-color-adjust: none; inset-block-start: auto; block-size: var(--lr-border-width-thick); background: Highlight; opacity: 1; }
    [part='bar-label'] { background: Canvas; color: CanvasText; }
    [part~='bar-selected'] { outline-color: Highlight; }
    [part~='bar-critical'] { border: var(--lr-border-width-thick) double CanvasText; }
    [part~='dependency'] { color: CanvasText; }
    .arrow path, .arrow.conflict path { fill: CanvasText; }
    [part='today-marker'] { border-inline-start-color: Highlight; }
    [part~='row-selected'] { outline: var(--lr-border-width-thin) solid Highlight; outline-offset: calc(var(--lr-border-width-thin) * -1); }
    [part='splitter']:is(:hover, :active, :focus-visible) { forced-color-adjust: none; background-color: Highlight; }
  }
  ${forcedColorsInteractiveOutline('[part="toolbar"] button:not(:disabled), [part="toggle"], [part~="bar"], [part~="milestone"]')}
  ${forcedColorsDivider('', '[part="splitter"]:is(:hover, :active, :focus-visible)')}
`;
