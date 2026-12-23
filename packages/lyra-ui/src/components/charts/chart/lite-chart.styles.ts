import { activeFill, focusRing, focusRingShorthand, hoverFill, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { css } from 'lit';
import { chartDataTableStyles, chartLegendButtonStyles, chartLegendPositionStyles, chartNoticeText } from './chart-surface.styles.js';
import { forcedColorLegendSwatchStyles } from './chart-forced-colors.js';
import { inlineSizeContainer } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    display: block;
    position: relative;
    inline-size: 100%;
    min-inline-size: 0;
    min-block-size: var(--lr-chart-height, var(--_lr-chart-height, var(--lr-size-280px)));
    block-size: var(--_lr-fill-block-size, auto);
    ${inlineSizeContainer}
    /* Same token names and fallback chain as chart.class.ts's --lr-chart-* set, so
       theming either component themes the other for free. Unlike chart.class.ts
       (canvas-rendered, cannot consume var() directly), this one is plain
       SVG/DOM, so the CSS below reads them natively -- no getComputedStyle()
       or JS-side resolution needed. */
    --_lr-chart-grid-color: var(--lr-color-border-subtle);
    --_lr-chart-tick-color: var(--lr-color-text-quiet);
    --_lr-chart-tick-font-size: var(--lr-font-size-2xs);
    --_lr-chart-legend-color: var(--lr-color-text);
    --_lr-chart-tooltip-bg: var(--lr-color-surface);
    --_lr-chart-tooltip-color: var(--lr-color-text);
  }
  [part='loading'] {
    inline-size: 100%;
    block-size: var(--lr-chart-height, var(--_lr-chart-height, var(--lr-size-280px)));
  }
  [part='base'] {
    position: relative;
    inline-size: 100%;
    /* :host's block-size stays auto (a chart shrink-wraps to its content by default), but a
       CSS-Grid/flex-stretched host (default align-items: stretch) grows taller than that content --
       without this, [part='base'] keeps shrink-wrapping instead of filling the stretched host,
       leaving dead space below the chart. Same fix as lr-card/lr-stat/lr-word-cloud/
       lr-context-meter's own [part='base']. */
    block-size: 100%;
    box-sizing: border-box;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: var(--_lr-fill-track, auto);
    grid-template-areas:
      'plot'
      'notice'
      'legend'
      'table';
  }
  /* layout="scroll": the svg below gets an explicit inline-size (its computed
     content width, set inline per-render since it depends on category
     count/barWidth) instead of the 100% below, and can end up wider than this
     container -- scroll to reveal the rest instead of squeezing. Scoped
     strictly to the reflected [layout='scroll'] attribute so layout="fit",
     the default, never triggers it. */
  :host([layout='scroll']) [part='base'] {
    overflow-x: auto;
    overflow-y: hidden;
  }
  svg {
    grid-area: plot;
    display: block;
    inline-size: 100%;
    block-size: var(--_lr-fill-stretch, var(--lr-chart-height, var(--_lr-chart-height, var(--lr-size-280px))));
    min-block-size: var(--lr-icon-button-size);
    overflow: hidden;
  }
  [part='plot-canvas'] {
    grid-area: plot;
    display: block;
    inline-size: 100%;
    block-size: var(--_lr-fill-stretch, var(--lr-chart-height, var(--_lr-chart-height, var(--lr-size-280px))));
    min-block-size: var(--lr-icon-button-size);
    pointer-events: none;
  }
  [part='canvas-crosshair'] {
    grid-area: plot;
    align-self: start;
    justify-self: left;
    inline-size: var(--lr-border-width-thin);
    margin-block-start: var(--_lr-lite-chart-reset-space);
    background: var(--lr-color-text);
    pointer-events: none;
    will-change: transform;
  }
  [part='canvas-crosshair'][hidden] {
    display: none;
  }
  /* Override LyraElement's universal box-sizing: inherit on SVG graphics and title nodes so
     presentation-attribute updates on bars/points do not trigger explicit-inheritance child
     style recalculations across every mark title. */
  svg g,
  svg rect,
  svg circle,
  svg path,
  svg line,
  svg text,
  svg title {
    box-sizing: content-box;
  }
  [part='category-band'] {
    pointer-events: none;
  }
  [part='category-band-fill'] {
    pointer-events: all;
  }
  [part='category-band-edge'] {
    fill: none;
    stroke: var(--lr-chart-category-band-edge-color, var(--lr-color-text-quiet));
    stroke-width: var(--lr-border-width-thin);
  }
  [part='category-band-label'] {
    font-size: var(--lr-chart-tick-font-size, var(--_lr-chart-tick-font-size));
    font-family: var(--lr-font);
  }
  [part='grid-line'] {
    stroke: var(--lr-chart-grid-color, var(--_lr-chart-grid-color));
    stroke-width: var(--lr-border-width-thin);
  }
  [part='annotation'] {
    pointer-events: none;
  }
  [part='annotation'] line {
    stroke: var(--_lr-lite-chart-annotation-ink);
    stroke-width: var(--lr-border-width-medium);
  }
  [part='annotation'] rect {
    fill: color-mix(in srgb, var(--_lr-lite-chart-annotation-ink) 18%, transparent);
  }
  [part='annotation'] text {
    font-size: var(--lr-font-size-xs);
  }
  [part='category-band-label'],
  [part='annotation'] text {
    fill: var(--lr-color-text);
    stroke: var(--lr-color-surface);
    stroke-width: var(--lr-border-width-medium);
    stroke-linejoin: round;
    paint-order: stroke fill;
    unicode-bidi: plaintext;
  }
  :where(svg[data-forced-colors]) [part='category-band-label'],
  :where(svg[data-forced-colors]) [part='annotation'] text {
    fill: CanvasText;
    stroke: Canvas;
    forced-color-adjust: none;
  }
  [part='axis-label'] {
    fill: var(--lr-chart-tick-color, var(--_lr-chart-tick-color));
    font-size: var(--lr-chart-tick-font-size, var(--_lr-chart-tick-font-size));
    font-family: var(--lr-font);
  }
  [part='axis-title'] {
    fill: var(--lr-chart-tick-color, var(--_lr-chart-tick-color));
    font-size: var(--lr-font-size-xs);
    font-weight: var(--lr-font-weight-semibold);
    font-family: var(--lr-font);
  }
  /* Every tick and axis title is its own bidi paragraph whose direction comes from its first
     strong character, like a first-strong isolate. Without it a number-first formatted label
     (2.4 MiB/s, 9:00 AM, -3) inherits the chart's RTL base direction and paints unit-first.
     A declaration rather than U+2068/U+2069 in the text: WebKit's SVG text ignores the isolate
     controls, and the text nodes stay free of characters a screen reader or braille display would
     meet. text-anchor keeps following the inherited direction, so axis placement is unchanged. */
  [part='axis-label'],
  [part='axis-title'] {
    unicode-bidi: plaintext;
  }
  [part='bar'],
  [part='slice'] {
    cursor: pointer;
  }
  :where([part='bar']) {
    stroke: var(--lr-lite-chart-bar-stroke, none);
    stroke-width: var(--lr-lite-chart-bar-stroke-width, 0);
  }
  [data-mark-hit-target] {
    cursor: pointer;
    /* Invisible but hit-testable enlarged target; a stylesheet rule rather than a template style
       attribute so the chart renders under a style-src CSP without 'unsafe-inline'. */
    fill: transparent;
    pointer-events: all;
  }
  /* A mark's resting colour is its series colour -- anything a consumer passes, including pure
     white or pure black. brightness() multiplies every channel, so it is a no-op on those two and
     elsewhere moves whichever way the colour sits, not the way the mark needs; mixing toward
     --lr-color-mix-partner (which follows the text colour) always moves, and always away from the
     plot background. The base is currentColor because each mark carries its series colour in an
     inline 'color' beside its fill attribute -- CSS cannot read a fill presentation attribute. */
  :where(svg:not([data-forced-colors])) :where([part='bar']):hover,
  :where(svg:not([data-forced-colors])) :where([part='point']):hover,
  :where(svg:not([data-forced-colors])) :where([part='slice']):hover,
  :where(svg:not([data-forced-colors])) :where(.mark-hit-group):hover [part='bar'],
  :where(svg:not([data-forced-colors])) :where(.mark-hit-group):hover [part='point'] {
    fill: ${hoverFill('currentColor')};
  }
  :where(svg:not([data-forced-colors])) :where([part='bar']):active,
  :where(svg:not([data-forced-colors])) :where([part='point']):active,
  :where(svg:not([data-forced-colors])) :where([part='slice']):active,
  :where(svg:not([data-forced-colors])) :where(.mark-hit-group):active [part='bar'],
  :where(svg:not([data-forced-colors])) :where(.mark-hit-group):active [part='point'] {
    fill: ${activeFill('currentColor')};
  }
  /* Forced colors keep the series texture as the fill (a flat hover fill would erase it), so hover
     and press are an edge in a system colour instead. */
  :where(svg[data-forced-colors]) :where([part='bar']):hover,
  :where(svg[data-forced-colors]) :where([part='point']):hover,
  :where(svg[data-forced-colors]) :where([part='slice']):hover,
  :where(svg[data-forced-colors]) :where(.mark-hit-group):hover [part='bar'],
  :where(svg[data-forced-colors]) :where(.mark-hit-group):hover [part='point'] {
    stroke: Highlight;
    stroke-width: var(--lr-border-width-medium);
  }
  :where(svg[data-forced-colors]) :where([part='bar']):active,
  :where(svg[data-forced-colors]) :where([part='point']):active,
  :where(svg[data-forced-colors]) :where([part='slice']):active,
  :where(svg[data-forced-colors]) :where(.mark-hit-group):active [part='bar'],
  :where(svg[data-forced-colors]) :where(.mark-hit-group):active [part='point'] {
    stroke: ButtonText;
    stroke-width: var(--lr-border-width-thick, var(--lr-border-width-medium));
  }
  [part='point'] {
    r: var(--_lr-lite-chart-point-r, var(--lr-lite-chart-point-radius, var(--lr-size-4px)));
  }
  :where(.mark-hit-group:hover) [part='point'],
  [part='point']:where(:focus, [data-selected]) {
    r: var(--lr-lite-chart-point-active-radius, var(--_lr-lite-chart-point-r, var(--lr-lite-chart-point-radius, var(--lr-size-4px))));
  }
  [part='slice'][data-selected],
  [part='bar'][data-selected],
  [part='point'][data-selected] {
    stroke: var(--lr-lite-chart-selected-outline-color, var(--lr-color-brand));
    stroke-width: var(--lr-lite-chart-selected-outline-width, var(--lr-border-width-medium));
  }
  [part='slice']:focus-visible,
  [part='bar']:focus-visible,
  [part='point']:focus-visible {
    ${focusRing}
  }
  :where([part='category-target']:focus-visible) [data-mark-hit-target],
  :where(.mark-hit-group[data-focus-visible]) [data-mark-hit-target] {
    stroke: var(--lr-focus-ring-color);
    stroke-width: var(--lr-focus-ring-width);
  }
  /* no-pressed-state: this marker describes a missing category and has no activation action. */
  [part='category-gap']:hover,
  [part='category-gap']:focus-visible {
    stroke: var(--lr-focus-ring-color);
    stroke-width: var(--lr-focus-ring-width);
  }
  [part='category-gap'],
  [part='gap-mark'] {
    fill: var(--lr-lite-chart-gap-color, var(--lr-color-neutral-fill-quiet));
  }
  :where(svg[data-forced-colors]) [part='category-gap'],
  :where(svg[data-forced-colors]) [part='gap-mark'] {
    fill: none;
    stroke: GrayText;
    stroke-dasharray: 2 2;
    pointer-events: all;
  }
  [part='line'] {
    fill: none;
    stroke-width: var(--lr-border-width-medium);
  }
  /* The marks are the data key, so their pixels survive forced colors: their colors already come
     from the forced-colors system-color remap of the --lr-color-chart-* ramp, and the per-series
     texture/dash over it keeps repeated system colors apart. Forcing fill/stroke again would
     collapse every series onto one color. Axes, gridlines, labels and legend text stay
     system-controlled. forced-color-adjust is inherited, so it sits on the marks and pattern tiles
     rather than the svg, which would opt the chrome out too -- same placement rationale as
     swatch-picker.styles.ts's swatch-fill. */
  [part='bar'],
  [part='line'],
  [part='slice'],
  [part='point'],
  pattern {
    forced-color-adjust: none;
  }
  foreignObject {
    pointer-events: none;
  }
  [part='center'] {
    display: grid;
    align-content: center;
    justify-items: center;
    block-size: 100%;
    text-align: center;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  [part='point'] {
    cursor: pointer;
  }
  [part='legend'] {
    grid-area: legend;
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-chart-legend-gap, var(--lr-space-s));
    justify-content: var(--lr-chart-legend-justify, center);
    flex: 0 0 auto;
    margin-block-start: var(--lr-chart-legend-margin-block-start, 0);
    padding-block: var(--lr-chart-legend-padding, var(--lr-space-xs));
  }
  ${chartLegendButtonStyles}
  [part~='legend-item'] {
    font-size: var(--lr-chart-legend-font-size, var(--lr-font-size-xs));
  }
  [part='legend-swatch'] {
    inline-size: var(--lr-chart-legend-swatch-size, var(--lr-size-0-7em));
    block-size: var(--lr-chart-legend-swatch-size, var(--lr-size-0-7em));
    border-radius: var(--lr-chart-legend-swatch-radius, var(--lr-radius-xs));
    flex: 0 0 auto;
  }
  [part='legend-swatch']:where([data-encoding='band']) {
    background-color: color-mix(
      in srgb,
      var(--_lr-chart-swatch-color) calc(var(--_lr-chart-swatch-opacity, var(--lr-chart-band-opacity, 0.2)) * 100%),
      transparent
    );
    box-shadow: inset 0 0 0 var(--lr-border-width-thin) var(--_lr-chart-swatch-color);
  }
  [part='legend-swatch']:where([data-dash]) {
    inline-size: var(--lr-chart-legend-swatch-dash-width, var(--lr-space-m));
    block-size: var(--lr-border-width-medium);
    border-radius: 0;
    background: repeating-linear-gradient(
      to right,
      var(--_lr-chart-swatch-color) 0 var(--lr-size-4px),
      transparent var(--lr-size-4px) var(--lr-size-0-375rem)
    );
  }
  span[part='legend-item'] {
    cursor: default;
    pointer-events: none;
  }
  @media (forced-colors: active) {
    [part='legend-swatch']:where([data-encoding='band']) {
      forced-color-adjust: none;
      box-shadow: inset 0 0 0 var(--lr-border-width-thin) CanvasText;
    }
    [part='legend-swatch']:where([data-dash]) {
      forced-color-adjust: none;
    }
  }
  ${forcedColorLegendSwatchStyles}
  [part='legend-text'] {
    margin-inline-start: var(--lr-space-2xs);
    color: var(--lr-chart-tick-color, var(--_lr-chart-tick-color));
  }
  ${chartDataTableStyles}
  .notices { grid-area: notice; }
  /* Empty grid tracks keep a row gap, so spacing lives on the parts that render instead. */
  .notices,
  [part='data-table-toggle'],
  [part='data-table']:not([data-visually-hidden]) {
    margin-block-start: var(--lr-space-xs);
  }
  [part='limit'],
  [part='data-truncation'] {
    ${chartNoticeText}
  }
  [part='time-readout'] {
    grid-column: 1 / -1;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
  }
  /* The zoom hint of a sampled resting window is guidance, not a warning. */
  [part='data-truncation']:where([data-hint]) {
    color: var(--lr-color-text-quiet);
  }
  [part='base']:where([data-table-toggle]) {
    grid-template-areas:
      'plot'
      'notice'
      'legend'
      'table-toggle'
      'table';
  }
  ${chartLegendPositionStyles('notice', false)}
  ${chartLegendPositionStyles('notice', true)}
  [part='data-table-toggle'] {
    --_lr-chart-toggle-border-color: var(--lr-lite-chart-data-table-toggle-border-color);
    --_lr-chart-toggle-bg: var(--lr-lite-chart-data-table-toggle-bg);
    --_lr-chart-toggle-color: var(--lr-lite-chart-data-table-toggle-color);
    --_lr-chart-toggle-inline-size: var(--lr-lite-chart-data-table-toggle-inline-size);
    --_lr-chart-toggle-justify: var(--lr-lite-chart-data-table-toggle-justify);
  }
  [part='data-table-toggle']:hover {
    background: var(
      --lr-lite-chart-data-table-toggle-hover-bg,
      var(--lr-chart-data-table-toggle-hover-bg, var(--lr-color-brand-quiet))
    );
  }
  [part='data-table-toggle']:active {
    background: var(
      --lr-lite-chart-data-table-toggle-active-bg,
      var(
        --lr-chart-data-table-toggle-active-bg,
        ${activeFill('var(--lr-lite-chart-data-table-toggle-hover-bg, var(--lr-chart-data-table-toggle-hover-bg, var(--lr-color-brand-quiet)))')}
      )
    );
  }
  [part='data-table-toggle']:focus-visible {
    ${focusRingShorthand}
  }
  /* Zoom: horizontal touch drags select a range while vertical drags keep scrolling the page. */
  svg[data-zoomable] {
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
  }
  /* The selection band follows the pointer or keys directly, so it never animates. */
  [part='zoom-selection'] {
    fill: var(--lr-lite-chart-zoom-selection-fill, color-mix(in srgb, var(--lr-color-brand) 18%, transparent));
    stroke: var(--lr-lite-chart-zoom-selection-border-color, var(--lr-color-brand));
    stroke-width: var(--lr-border-width-thin);
    pointer-events: none;
    transition: none;
  }
  :where(svg[data-forced-colors]) [part='zoom-selection'] {
    fill: Highlight;
    fill-opacity: 0.25;
    stroke: Highlight;
    stroke-width: var(--lr-border-width-medium);
    forced-color-adjust: none;
  }
  /* The reset control sits in a row the plot reserves above itself (see data-zoom-chrome below), at
     the plot's inline end, so it never covers a mark. One line; a long label ellipsizes. */
  [part='reset-zoom-button'] {
    grid-area: plot;
    align-self: start;
    justify-self: end;
    position: relative;
    box-sizing: border-box;
    block-size: var(--lr-icon-button-size);
    font: inherit;
    font-size: var(--lr-font-size-xs);
    padding: var(--lr-size-0-15rem) var(--lr-size-0-5rem);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    ${iconHitTarget}
    display: inline-flex;
    align-items: center;
    justify-content: center;
    max-inline-size: 100%;
    white-space: nowrap;
    cursor: pointer;
    transition: var(--lr-transition-interactive);
  }
  [part='reset-zoom-button'] > span {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  [part='reset-zoom-button']:hover {
    background: var(--lr-chart-reset-zoom-button-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='reset-zoom-button']:active {
    background: var(
      --lr-chart-reset-zoom-button-active-bg,
      ${activeFill('var(--lr-chart-reset-zoom-button-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  [part='reset-zoom-button']:focus-visible {
    ${focusRing}
  }
  ${forcedColorsInteractiveOutline("[part='reset-zoom-button']")}
  /* Overview strip: it shares the plot's grid area, bottom-aligned under a block-end margin the plot
     reserves for it, so it sits below the plot in every legend layout without a new grid row. It is
     sized and offset in plot pixels and painted left-to-right like the category plot, so it keeps
     the plot's order under RTL. Nothing in it animates. */
  [part='base'] {
    --_lr-lite-chart-overview-space: calc(0px);
    --_lr-lite-chart-reset-space: calc(0px);
  }
  [part='base'][data-overview] {
    --_lr-lite-chart-overview-space: calc(var(--lr-icon-button-size) + var(--lr-space-xs));
  }
  /* A chart that can zoom reserves the reset control's row above the plot whether or not it is
     zoomed, so showing the control never moves the plot. */
  [part='base'][data-zoom-chrome] {
    --_lr-lite-chart-reset-space: calc(var(--lr-icon-button-size) + var(--lr-space-xs));
  }
  [part='base']:is([data-overview], [data-zoom-chrome]) > svg,
  [part='base']:is([data-overview], [data-zoom-chrome]) > [part='plot-canvas'] {
    margin-block: var(--_lr-lite-chart-reset-space) var(--_lr-lite-chart-overview-space);
    /* A filled chart hands the strip and the row their room instead of overflowing; elsewhere this
       nets to zero. */
    block-size: calc(var(--_lr-fill-stretch, calc(var(--lr-chart-height, var(--_lr-chart-height, var(--lr-size-280px))) + var(--_lr-lite-chart-overview-space) + var(--_lr-lite-chart-reset-space))) - var(--_lr-lite-chart-overview-space) - var(--_lr-lite-chart-reset-space));
  }
  [part='overview'] {
    grid-area: plot;
    align-self: end;
    justify-self: left;
    position: relative;
    box-sizing: border-box;
    block-size: var(--lr-icon-button-size);
    max-inline-size: 100%;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    background: var(--lr-color-surface);
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
    cursor: pointer;
    transition: var(--lr-transition-interactive);
  }
  :where([part='overview']:not([data-forced-colors])):hover {
    border-color: var(--lr-color-border-strong);
  }
  :where([part='overview']:not([data-forced-colors])):active {
    border-color: var(--lr-color-text-quiet);
  }
  [part='overview-track'] {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    min-block-size: 0;
    pointer-events: none;
  }
  [part='overview-line'] {
    fill: none;
    stroke: var(--lr-lite-chart-overview-line-color, var(--lr-color-text-quiet));
    stroke-width: var(--lr-border-width-thin);
    vector-effect: non-scaling-stroke;
  }
  [part='overview-window'] {
    --_lr-lite-chart-overview-window-fill: var(
      --lr-lite-chart-overview-window-fill,
      color-mix(in srgb, var(--lr-color-brand) 18%, transparent)
    );
    position: absolute;
    inset-block: 0;
    box-sizing: border-box;
    border: var(--lr-border-width-medium) solid var(--lr-lite-chart-overview-window-border-color, var(--lr-color-brand));
    background: var(--_lr-lite-chart-overview-window-fill);
    cursor: grab;
    /* no-transition-needed: the press must land in the same frame as the drag it starts */
    transition: none;
  }
  :where([part='overview']:not([data-forced-colors])) [part='overview-window']:hover {
    background: ${hoverFill('var(--_lr-lite-chart-overview-window-fill)')};
  }
  :where([part='overview']:not([data-forced-colors])) [part='overview-window']:active {
    background: ${activeFill('var(--_lr-lite-chart-overview-window-fill)')};
    cursor: grabbing;
  }
  [part~='overview-handle'] {
    --_lr-lite-chart-overview-handle-bg: var(
      --lr-lite-chart-overview-window-border-color,
      var(--lr-color-brand)
    );
    position: absolute;
    inset-block-start: 50%;
    translate: -50% -50%;
    /* Above the window, which follows the start handle in tab order. */
    z-index: var(--lr-layer-content);
    ${iconHitTarget}
    display: flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    cursor: ew-resize;
    /* no-transition-needed: the press must land in the same frame as the drag it starts */
    transition: none;
  }
  /* The visible grip; the element around it is the full tappable target. */
  [part~='overview-handle']::before {
    content: '';
    inline-size: var(--lr-size-0-5rem);
    block-size: var(--lr-size-1-5rem);
    border: var(--lr-border-width-thin) solid var(--lr-color-surface);
    border-radius: var(--lr-radius-pill);
    background: var(--_lr-lite-chart-overview-handle-bg);
  }
  :where([part='overview']:not([data-forced-colors])) [part~='overview-handle']:hover::before {
    background: ${hoverFill('var(--_lr-lite-chart-overview-handle-bg)')};
  }
  :where([part='overview']:not([data-forced-colors])) [part~='overview-handle']:active::before {
    background: ${activeFill('var(--_lr-lite-chart-overview-handle-bg)')};
  }
  [part='overview-window']:focus-visible,
  [part~='overview-handle']:focus-visible {
    ${focusRing}
  }
  :where([part='overview'][data-forced-colors]) {
    border-color: CanvasText;
    background: Canvas;
    forced-color-adjust: none;
  }
  :where([part='overview'][data-forced-colors]):hover {
    border-color: Highlight;
  }
  :where([part='overview'][data-forced-colors]):active {
    border-color: ButtonText;
  }
  :where([part='overview'][data-forced-colors]) [part='overview-line'] {
    stroke: CanvasText;
  }
  :where([part='overview'][data-forced-colors]) [part='overview-window'] {
    border-color: Highlight;
    background: transparent;
  }
  :where([part='overview'][data-forced-colors]) [part='overview-window']:hover {
    border-color: ButtonText;
  }
  :where([part='overview'][data-forced-colors]) [part='overview-window']:active {
    border-color: CanvasText;
    cursor: grabbing;
  }
  :where([part='overview'][data-forced-colors]) [part~='overview-handle']::before {
    border-color: Canvas;
    background: Highlight;
  }
  :where([part='overview'][data-forced-colors]) [part~='overview-handle']:hover::before {
    background: ButtonText;
  }
  :where([part='overview'][data-forced-colors]) [part~='overview-handle']:active::before {
    background: CanvasText;
  }
  [part='zoom-range'] {
    margin: 0;
    padding-block: var(--lr-space-2xs);
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text-quiet);
  }
`;
