import { css } from 'lit';
import { compactContainerQuery, mediumContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import {
  iconAction,
  iconActionActive,
  iconActionHover,
  outlinedActionStyles,
  outlinedIconActionDefaults,
} from '../../../internal/icon-action.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import {
  activeFill,
  disabledControl,
  disclosureChevron,
  focusRing,
  focusRingInwardOffset,
  hoverFill,
  iconHitTarget,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';
import { containerHost, noticeText, plainFrameBase, wrapGuard } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${containerHost}
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~='toggle'] {
    --_lr-org-chart-btn-active: ${activeFill('var(--lr-org-chart-control-hover-bg, var(--lr-color-brand-quiet))')};
  }

  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    min-inline-size: 0;
    padding: var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-container);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
  }

  :host([frame='plain']) [part='base'] {
    ${plainFrameBase}
  }

  [part='toolbar'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-space-s);
    min-inline-size: 0;
  }

  .toolbar-start,
  .toolbar-end {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }

  [part='search'] {
    position: relative;
    display: inline-flex;
    align-items: center;
    flex: 1 1 var(--lr-size-12rem);
    min-inline-size: 0;
    max-inline-size: var(--lr-size-20rem);
  }

  .search-glyph {
    position: absolute;
    inset-inline-start: var(--lr-space-s);
    display: inline-flex;
    ${iconCentring}
    color: var(--lr-color-text-quiet);
    pointer-events: none;
  }

  [part='search-input'] {
    inline-size: 100%;
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: var(--lr-icon-button-size);
    padding-block: var(--lr-space-2xs);
    padding-inline-start: calc(var(--lr-space-s) + var(--lr-size-1-25rem) + var(--lr-space-xs));
    padding-inline-end: calc(var(--lr-icon-button-size) + var(--lr-space-2xs));
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    font-size: var(--lr-font-size-sm);
    appearance: none;
    ${interactiveTransition}
  }

  /* no-pressed-state: text-field presses position the caret. */
  [part='search-input']:hover:where(:not(:disabled)) {
    border-color: var(--lr-color-border-strong);
  }

  [part='search-input']:focus-visible {
    ${focusRing}
  }

  [part='search-input']::placeholder {
    color: var(--lr-color-text-quiet);
    opacity: 1;
  }

  [part='search-input']::-webkit-search-cancel-button,
  [part='search-input']::-webkit-search-decoration {
    appearance: none;
    display: none;
  }

  [part='search-clear'] {
    position: absolute;
    inset-inline-end: var(--lr-space-2xs);
    --_lr-icon-button-color-default: var(--lr-color-text-quiet);
    --_lr-icon-button-color-hover-default: var(--lr-color-text);
    ${iconHitTarget}
    ${iconAction}
    ${iconCentring}
  }

  [part='search-clear']:hover:where(:not(:disabled)) {
    ${iconActionHover}
  }

  [part='search-clear']:active:where(:not(:disabled)) {
    ${iconActionActive}
  }

  [part='search-clear']:focus-visible {
    ${focusRing}
  }

  [part='match-count'] {
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
    white-space: nowrap;
  }

  [part='controls'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
  }

  [part='zoom-out'],
  [part='zoom-in'],
  [part='fit-button'] {
    ${iconHitTarget}
    ${outlinedIconActionDefaults('var(--lr-org-chart-control-hover-bg, var(--lr-color-brand-quiet))')}
    ${iconAction}
    ${iconCentring}
  }

  :is([part='zoom-out'], [part='zoom-in'], [part='fit-button']):hover:where(:not(:disabled)) {
    ${iconActionHover}
  }

  :is([part='zoom-out'], [part='zoom-in'], [part='fit-button']):active:where(:not(:disabled)) {
    ${iconActionActive}
  }

  :is([part='zoom-out'], [part='zoom-in'], [part='fit-button']):focus-visible {
    ${focusRing}
  }

  :is([part='zoom-out'], [part='zoom-in'], [part='fit-button']):disabled {
    ${disabledControl}
  }

  ${outlinedActionStyles("[part='zoom-reset']", {
    hoverBackground: 'var(--lr-org-chart-control-hover-bg, var(--lr-color-brand-quiet))',
    activeBackground: activeFill('var(--lr-org-chart-control-hover-bg, var(--lr-color-brand-quiet))').cssText,
    extra: 'font-size: var(--lr-font-size-xs); font-variant-numeric: tabular-nums;',
  })}

  ${outlinedActionStyles("[part='expand-all']", {
    hoverBackground: 'var(--lr-org-chart-control-hover-bg, var(--lr-color-brand-quiet))',
    activeBackground: activeFill('var(--lr-org-chart-control-hover-bg, var(--lr-color-brand-quiet))').cssText,
    extra: 'font-size: var(--lr-font-size-xs);',
  })}

  ${outlinedActionStyles("[part='collapse-all']", {
    hoverBackground: 'var(--lr-org-chart-control-hover-bg, var(--lr-color-brand-quiet))',
    activeBackground: activeFill('var(--lr-org-chart-control-hover-bg, var(--lr-color-brand-quiet))').cssText,
    extra: 'font-size: var(--lr-font-size-xs);',
  })}

  [part='limit'] {
    ${noticeText}
    margin-block: 0;
  }

  [part='viewport'] {
    position: relative;
    overflow: hidden;
    min-inline-size: 0;
    min-block-size: var(--lr-org-chart-min-block-size, var(--lr-size-18rem));
    block-size: var(--lr-org-chart-block-size, var(--lr-size-30rem));
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    background: var(--lr-org-chart-bg, var(--lr-color-surface-container-low));
    touch-action: none;
    cursor: grab;
    user-select: none;
  }

  [part='viewport'][data-panning] {
    cursor: grabbing;
  }

  [part='canvas'] {
    position: absolute;
    inset-block-start: 0;
    inset-inline-start: 0;
    transform-origin: 0 0;
  }

  :host(:dir(rtl)) [part='canvas'] {
    transform-origin: 100% 0;
  }

  [part='tree'] {
    position: relative;
    inline-size: 100%;
    block-size: 100%;
  }

  [part='connectors'] {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    overflow: visible;
    pointer-events: none;
  }

  :host(:dir(rtl)) [part='connectors'] {
    transform: scaleX(-1);
  }

  [part~='connector'] {
    fill: none;
    stroke: var(--lr-org-chart-connector-color, var(--lr-color-border-strong));
    stroke-width: var(--lr-border-width-medium);
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  [part~='connector-dotted'] {
    stroke: var(--lr-org-chart-dotted-connector-color, var(--lr-color-brand));
    stroke-dasharray: 5 4;
  }

  [part='connector-label'] {
    position: absolute;
    max-inline-size: var(--lr-size-10rem);
    padding-inline: var(--lr-space-2xs);
    border-radius: var(--lr-radius);
    background: var(--lr-org-chart-bg, var(--lr-color-surface-container-low));
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-xs);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    pointer-events: none;
    transform: translate(-50%, -50%);
  }

  :host(:dir(rtl)) [part='connector-label'] {
    transform: translate(50%, -50%);
  }

  [part~='card'] {
    position: absolute;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: var(--lr-space-2xs);
    padding: var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-org-chart-card-border, var(--lr-color-border));
    border-radius: var(--lr-radius);
    background: var(--lr-org-chart-card-bg, var(--lr-color-surface));
    color: var(--lr-color-text);
    box-shadow: var(--lr-shadow-xs);
    cursor: pointer;
    user-select: text;
    ${interactiveTransition}
  }

  [part~='card']:where(:not([aria-disabled='true'])):hover {
    background: var(--lr-org-chart-card-hover-bg, ${hoverFill('var(--lr-org-chart-card-bg, var(--lr-color-surface))')});
    border-color: var(--lr-color-border-strong);
  }

  [part~='card']:where(:not([aria-disabled='true'])):active {
    background: ${activeFill('var(--lr-org-chart-card-hover-bg, var(--lr-org-chart-card-bg, var(--lr-color-surface)))')};
  }

  [part~='card']:focus-visible {
    ${focusRing}
    z-index: var(--lr-layer-content);
  }

  [part~='card-assistant'] {
    border-style: dashed;
    border-color: var(--lr-org-chart-card-assistant-border, var(--lr-color-border-strong));
  }

  [part~='card-match'] {
    --_lr-org-chart-match-bg: var(--lr-org-chart-match-bg, var(--lr-color-warning-quiet));
    background: var(--_lr-org-chart-match-bg);
    border-color: var(--lr-org-chart-match-border, var(--lr-color-warning));
    box-shadow: var(--lr-shadow-s);
  }

  [part~='card-match']:where(:not([aria-disabled='true'])):hover {
    background: ${hoverFill('var(--_lr-org-chart-match-bg)')};
  }

  [part~='card-match']:where(:not([aria-disabled='true'])):active {
    background: ${activeFill('var(--_lr-org-chart-match-bg)')};
  }

  [part~='card-selected'] {
    --_lr-org-chart-selected-bg: var(--lr-org-chart-card-selected-bg, var(--lr-color-brand-quiet));
    background: var(--_lr-org-chart-selected-bg);
    border-color: var(--lr-org-chart-card-selected-border, var(--lr-color-brand));
    border-width: var(--lr-border-width-medium);
  }

  [part~='card-selected']:where(:not([aria-disabled='true'])):hover {
    background: ${hoverFill('var(--_lr-org-chart-selected-bg)')};
  }

  [part~='card-selected']:where(:not([aria-disabled='true'])):active {
    background: ${activeFill('var(--_lr-org-chart-selected-bg)')};
  }

  [part~='card-dimmed'] {
    opacity: var(--lr-opacity-muted);
  }

  [part~='card-disabled'] {
    ${disabledControl}
  }

  [part='card-header'] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-s);
    min-inline-size: 0;
  }

  [part='avatar'] {
    flex: 0 0 auto;
    display: inline-grid;
    ${iconCentring}
    inline-size: var(--lr-size-2-25rem);
    block-size: var(--lr-size-2-25rem);
    border-radius: 50%;
    overflow: hidden;
    background: var(--lr-color-brand-quiet);
    color: var(--lr-color-text);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    font-size: var(--lr-font-size-xs);
    font-weight: var(--lr-font-weight-semibold);
  }

  [part='avatar'] img {
    inline-size: 100%;
    block-size: 100%;
    object-fit: cover;
  }

  .card-identity {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    flex: 1 1 auto;
  }

  [part='name'] {
    ${wrapGuard}
    font-size: var(--lr-font-size-sm);
    font-weight: var(--lr-font-weight-semibold);
    line-height: var(--lr-line-height-compact);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  [part='title'] {
    ${wrapGuard}
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text);
    line-height: var(--lr-line-height-compact);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }

  [part='department'] {
    ${wrapGuard}
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-inline-size: 100%;
  }

  [part='status'] {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-2xs);
    font-size: var(--lr-font-size-2xs);
    color: var(--lr-color-text);
    white-space: nowrap;
  }

  .status-dot {
    inline-size: var(--lr-size-0-4rem);
    block-size: var(--lr-size-0-4rem);
    border-radius: 50%;
    background: var(--lr-color-neutral);
    flex: 0 0 auto;
  }

  [part='status'][data-status='active'] .status-dot {
    background: var(--lr-color-success);
  }

  [part='status'][data-status='away'] .status-dot {
    background: var(--lr-color-warning);
  }

  [part='status'][data-status='busy'] .status-dot {
    background: var(--lr-color-danger);
  }

  [part='status'][data-status='open'] .status-dot {
    background: var(--lr-color-brand);
  }

  [part='badge'] {
    display: inline-flex;
    align-items: center;
    padding-block: 0;
    padding-inline: var(--lr-space-xs);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius-pill);
    background: var(--lr-color-surface-container);
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-2xs);
    line-height: var(--lr-line-height-normal);
    white-space: nowrap;
  }

  .card-footer {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    margin-block-start: auto;
  }

  [part='toggle'] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--lr-space-2xs);
    ${iconHitTarget}
    padding-block: 0;
    padding-inline: var(--lr-space-xs);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-pill);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    font-size: var(--lr-font-size-2xs);
    line-height: var(--lr-line-height-none);
    cursor: pointer;
    ${interactiveTransition}
  }

  [part='toggle']:hover:where(:not(:disabled)) {
    background: var(--lr-org-chart-control-hover-bg, var(--lr-color-brand-quiet));
  }

  [part='toggle']:active:where(:not(:disabled)) {
    background: var(--_lr-org-chart-btn-active);
  }

  [part='toggle']:focus-visible {
    ${focusRingInwardOffset}
  }

  /* Only a disabled card has a disabled toggle, and the card is dimmed already. */
  [part='toggle']:disabled {
    cursor: not-allowed;
  }

  ${disclosureChevron({
    glyph: "[part='toggle-icon']",
    expanded: "[part='toggle'][data-expanded='true'] [part='toggle-icon']",
    collapsedRtl: ":host(:dir(rtl)) [part='toggle'][data-expanded='false'] [part='toggle-icon']",
  })}

  [part='descendant-count'] {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  [part='minimap'] {
    position: absolute;
    inset-block-end: var(--lr-space-s);
    inset-inline-end: var(--lr-space-s);
    z-index: var(--lr-layer-content);
    inline-size: var(--lr-org-chart-minimap-inline-size, var(--lr-size-12rem));
    block-size: var(--lr-org-chart-minimap-block-size, var(--lr-size-8rem));
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-org-chart-minimap-bg, var(--lr-color-surface));
    box-shadow: var(--lr-shadow-s);
    overflow: hidden;
  }

  [part='minimap-svg'] {
    display: block;
    inline-size: 100%;
    block-size: 100%;
    background: var(--lr-org-chart-minimap-bg, var(--lr-color-surface));
    cursor: pointer;
    ${interactiveTransition}
  }

  [part='minimap-svg']:hover {
    background: var(--lr-org-chart-minimap-hover-bg, var(--lr-color-brand-quiet));
  }

  [part='minimap-svg']:active {
    background: ${activeFill('var(--lr-org-chart-minimap-hover-bg, var(--lr-color-brand-quiet))')};
  }

  :host(:dir(rtl)) [part='minimap-svg'] {
    transform: scaleX(-1);
  }

  [part='minimap-node'] {
    fill: var(--lr-color-border-strong);
  }

  [part='minimap-node'][data-selected] {
    fill: var(--lr-color-brand);
  }

  [part='minimap-viewport'] {
    fill: color-mix(in srgb, var(--lr-org-chart-minimap-viewport-color, var(--lr-color-brand)) 15%, transparent);
    stroke: var(--lr-org-chart-minimap-viewport-color, var(--lr-color-brand));
    stroke-width: var(--lr-border-width-medium);
    vector-effect: non-scaling-stroke;
    pointer-events: none;
  }

  [part='empty'] {
    padding: var(--lr-space-l);
    color: var(--lr-color-text-quiet);
    text-align: center;
    font-size: var(--lr-font-size-sm);
  }

  @container ${mediumContainerQuery} {
    [part='toolbar'] {
      gap: var(--lr-space-xs);
    }

    [part='search'] {
      max-inline-size: none;
      flex-basis: 100%;
    }

    [part='minimap'] {
      inline-size: var(--lr-size-8rem);
      block-size: var(--lr-size-5rem);
    }
  }

  @container ${compactContainerQuery} {
    [part='base'] {
      padding: var(--lr-space-xs);
    }

    [part='viewport'] {
      min-block-size: var(--lr-size-14rem);
      block-size: var(--lr-size-20rem);
    }

    [part='minimap'] {
      display: none;
    }
  }

  @media (forced-colors: active) {
    [part~='card'] {
      forced-color-adjust: none;
      background: Canvas;
      color: CanvasText;
      border: var(--lr-border-width-thin) solid CanvasText;
    }

    [part~='card']:where(:not([aria-disabled='true'])):hover,
    [part~='card']:where(:not([aria-disabled='true'])):active {
      background: Canvas;
      color: CanvasText;
      border-color: Highlight;
    }

    [part~='card-selected']:where(:not([aria-disabled='true'])),
    [part~='card-selected']:where(:not([aria-disabled='true'])):hover,
    [part~='card-selected']:where(:not([aria-disabled='true'])):active {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
    }

    [part~='card-selected']:where(:not([aria-disabled='true'])) :is([part='name'], [part='title'], [part='department'], [part='status'], [part='badge'], [part='avatar']) {
      color: inherit;
      border-color: HighlightText;
      background: transparent;
    }

    [part~='card-selected']:where(:not([aria-disabled='true'])):hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid HighlightText;
      outline-offset: calc(-2 * var(--lr-border-width-thin));
    }
    [part~='card-selected']:where(:not([aria-disabled='true'])):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double HighlightText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }

    [part~='card-match']:where(:not([aria-disabled='true'])) {
      outline: var(--lr-border-width-medium) solid Highlight;
      outline-offset: var(--lr-border-width-thin);
    }

    [part~='card-disabled'] {
      background: Canvas;
      color: GrayText;
      border-color: GrayText;
      opacity: 1;
    }
    [part~='card-disabled'] :is([part='avatar'], [part='title'], [part='department'], [part='status'], [part='badge']) {
      color: inherit;
    }

    [part='toggle'] {
      forced-color-adjust: none;
      background: ButtonFace;
      color: ButtonText;
      border-color: ButtonText;
    }

    [part='toggle']:hover:where(:not(:disabled)),
    [part='toggle']:active:where(:not(:disabled)) {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
    }

    [part='toggle']:disabled {
      background: Canvas;
      color: GrayText;
      border-color: GrayText;
      opacity: 1;
    }

    [part~='connector'] {
      stroke: CanvasText;
    }

    [part~='connector-dotted'] {
      stroke: Highlight;
    }

    .status-dot {
      forced-color-adjust: none;
      background: CanvasText;
      border: var(--lr-border-width-thin) solid CanvasText;
    }

    [part='minimap-svg'],
    [part='minimap-svg']:hover,
    [part='minimap-svg']:active {
      background: Canvas;
    }

    [part='minimap-node'] {
      fill: CanvasText;
    }

    [part='minimap-node'][data-selected] {
      fill: Highlight;
    }

    [part='minimap-viewport'] {
      fill: transparent;
      stroke: Highlight;
    }
  }

  ${forcedColorsInteractiveOutline(
    "[part='zoom-out']:not(:disabled), [part='zoom-in']:not(:disabled), [part='fit-button']:not(:disabled), [part='zoom-reset']:not(:disabled), [part='expand-all']:not(:disabled), [part='collapse-all']:not(:disabled), [part='search-clear']:not(:disabled), [part~='card']:not([part~='card-selected'], [aria-disabled='true']), [part='toggle']:not(:disabled), [part='minimap-svg']",
  )}
  @media (forced-colors: active) {
    [part='controls'] button:not(:disabled):is(:hover, :active):not(:focus-visible),
    :is([part='search-clear'], [part='toggle']):not(:disabled):is(:hover, :active):not(:focus-visible) {
      outline-color: HighlightText;
    }
  }
`;
