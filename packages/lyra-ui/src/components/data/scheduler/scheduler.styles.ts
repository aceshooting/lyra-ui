import { css } from 'lit';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { activeFill, focusRingInwardOffset, focusRingOffsetInset, hoverFill, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { inlineSizeContainer, noticeText } from '../../../internal/layout-fragments.styles.js';
import { mediumContainerQuery } from '../../../internal/container-breakpoints.styles.js';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
    ${inlineSizeContainer}
    --_lr-scheduler-slot: var(--lr-scheduler-slot-block-size, var(--lr-size-1-5rem));
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~='all-day-limit'],
  [part~='nav'] {
    --_lr-sched-nav-active: ${activeFill('var(--lr-scheduler-nav-hover-bg, var(--lr-color-brand-quiet))')};
  }
  [part='base'] { display: flex; flex-direction: column; min-inline-size: 0; }
  /* Observed, never painted: one root em wide (see the allocation observer). */
  .rem-probe { position: absolute; inline-size: var(--lr-size-1rem); block-size: 0; visibility: hidden; pointer-events: none; }
  [part='limit'] { ${noticeText} }
  [part='header'] { display: flex; flex-wrap: wrap; align-items: center; gap: var(--lr-space-s); margin-block-end: var(--lr-space-s); }
  [part='navigation'] { display: flex; gap: var(--lr-space-xs); }
  [part='title'] { min-inline-size: 0; font-weight: var(--lr-font-weight-semibold); overflow-wrap: anywhere; }
  button[part~='nav'] {
    display: flex; justify-content: center; align-items: center;
    min-inline-size: var(--lr-icon-button-size); min-block-size: var(--lr-icon-button-size);
    padding-inline: var(--lr-space-s); border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius); background: var(--lr-color-surface); color: var(--lr-color-text);
    font: inherit; cursor: pointer; ${interactiveTransition}
  }
  button[part~='nav']:hover { background: var(--lr-scheduler-nav-hover-bg, var(--lr-color-brand-quiet)); }
  button[part~='nav']:active { background: var(--_lr-sched-nav-active); }
  button[part~='nav']:focus-visible { ${focusRingInwardOffset} }
  [part~='previous-button'], [part~='next-button'] { ${iconCentring} }
  [part='nav-glyph'] { display: inline-flex; font-size: var(--lr-size-1em); }
  [part~='previous-button'] [part='nav-glyph'] { transform: scaleX(-1); }
  :host(:dir(rtl)) [part~='next-button'] [part='nav-glyph'] { transform: scaleX(-1); }
  :host(:dir(rtl)) [part~='previous-button'] [part='nav-glyph'] { transform: none; }

  [part='day-headers'], [part='all-day-row'], [part='body'] {
    display: grid;
    grid-template-columns: var(--lr-scheduler-time-gutter-inline-size, var(--lr-size-4rem)) repeat(var(--_lr-scheduler-days), minmax(0, 1fr));
    min-inline-size: 0;
    /* One reserved scrollbar gutter on every row keeps the header columns over the body columns. */
    overflow-x: hidden;
    scrollbar-gutter: stable;
    /* On every row, so a themed scrollbar width reserves the same gutter in each. */
    scrollbar-width: var(--lr-theme-scrollbar-width, auto);
    scrollbar-color: var(--lr-theme-scrollbar-color, auto);
  }
  [part='day-headers'] { border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border); }
  [part~='day-header'] {
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--lr-space-2xs);
    min-inline-size: var(--lr-icon-button-size); min-block-size: var(--lr-icon-button-size); padding: var(--lr-space-2xs);
    border: 0; border-radius: var(--lr-radius); background: transparent; color: var(--lr-color-text);
    font: inherit; cursor: pointer; ${interactiveTransition}
  }
  [part~='day-header']:hover { background: var(--lr-scheduler-day-header-hover-bg, var(--lr-color-brand-quiet)); }
  [part~='day-header']:active { background: ${activeFill('var(--lr-scheduler-day-header-hover-bg, var(--lr-color-brand-quiet))')}; }
  [part~='day-header']:focus-visible { ${focusRingInwardOffset} }
  [part~='day-header-today'] { color: var(--lr-scheduler-today-color, var(--lr-color-brand)); }
  [part~='day-header-today'] [part='day-header-date'] { font-weight: var(--lr-font-weight-semibold); }
  [part='day-header-weekday'], [part='day-header-date'] { max-inline-size: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  [part='day-header-weekday'] { font-size: var(--lr-font-size-xs); color: inherit; }
  [part='day-header-date'] { font-size: var(--lr-font-size-lg); }

  [part='all-day-row'] { border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border); }
  [part='all-day-label'] { align-self: center; padding-inline: var(--lr-space-2xs); color: var(--lr-color-text-quiet); font-size: var(--lr-font-size-xs); overflow-wrap: anywhere; }
  [part='all-day'] {
    grid-column: 2 / -1;
    display: grid;
    grid-template-columns: repeat(var(--_lr-scheduler-days), minmax(0, 1fr));
    grid-auto-rows: min-content;
    gap: var(--lr-space-2xs);
    min-block-size: var(--lr-icon-button-size);
    padding-block: var(--lr-space-2xs);
  }
  [part~='all-day-event'], [part~='event'] {
    min-inline-size: 0; overflow: hidden;
    border: 0; border-radius: var(--lr-scheduler-event-radius, var(--lr-radius));
    background-color: var(--_lr-scheduler-event-fill, var(--lr-scheduler-event-bg, var(--lr-color-brand)));
    color: var(--_lr-scheduler-event-ink, var(--lr-scheduler-event-color, var(--lr-color-on-brand)));
    font: inherit; font-size: var(--lr-font-size-sm); text-align: start; cursor: pointer;
    ${interactiveTransition}
  }
  [part~='all-day-event'] {
    grid-column: var(--_lr-scheduler-first) / span var(--_lr-scheduler-span);
    grid-row: var(--_lr-scheduler-lane);
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    white-space: nowrap; text-overflow: ellipsis;
  }
  [part~='all-day-limit'] {
    grid-column: var(--_lr-scheduler-first); grid-row: var(--_lr-scheduler-lane);
    justify-self: start; min-inline-size: var(--lr-icon-button-size); min-block-size: var(--lr-icon-button-size);
    padding-inline: var(--lr-space-xs); border: 0; border-radius: var(--lr-radius); background: transparent;
    color: var(--lr-color-text-quiet); font: inherit; font-size: var(--lr-font-size-xs); cursor: pointer;
    ${interactiveTransition}
  }
  [part~='all-day-limit']:hover { background: var(--lr-scheduler-nav-hover-bg, var(--lr-color-brand-quiet)); color: var(--lr-color-text); }
  [part~='all-day-limit']:active { background: var(--_lr-sched-nav-active); }
  [part~='all-day-limit']:focus-visible { ${focusRingInwardOffset} }
  :is([part~='all-day-event'], [part~='event']):hover {
    --_lr-scheduler-tint: var(--lr-scheduler-event-hover-tint, ${hoverFill('transparent')});
    background-image: linear-gradient(var(--_lr-scheduler-tint), var(--_lr-scheduler-tint));
  }
  :is([part~='all-day-event'], [part~='event']):active { background-image: linear-gradient(${activeFill('transparent')}, ${activeFill('transparent')}); }
  :is([part~='all-day-event'], [part~='event']):focus-visible { ${focusRingInwardOffset} z-index: var(--lr-layer-sticky); }
  :is([part~='event-preview'], [part~='event-pending']) { opacity: var(--lr-opacity-muted); outline: var(--lr-border-width-medium) dashed currentColor; outline-offset: calc(var(--lr-border-width-medium) * -1); }
  [part~='event-preview'] { z-index: var(--lr-layer-sticky); }

  [part='body'] {
    position: relative;
    overflow-y: auto;
    max-block-size: var(--lr-scheduler-body-max-block-size, var(--lr-size-36rem));
    overscroll-behavior: contain;
  }
  [part='time-gutter'] { position: relative; grid-column: 1; grid-row: 1; }
  [part='time-label'] {
    position: absolute; inset-inline-end: var(--lr-space-xs);
    inset-block-start: calc(var(--_lr-scheduler-at) * var(--_lr-scheduler-slot));
    transform: translateY(-50%);
    color: var(--lr-color-text-quiet); font-size: var(--lr-font-size-xs); white-space: nowrap;
  }
  [part='time-label']:first-child { transform: none; }
  [part='slots'], [part='columns'] {
    grid-column: 2 / -1; grid-row: 1;
    display: grid;
    grid-template-columns: repeat(var(--_lr-scheduler-days), minmax(0, 1fr));
    min-inline-size: 0;
  }
  [part='slots'] { position: relative; grid-auto-rows: calc(var(--_lr-scheduler-slot) * var(--_lr-scheduler-grid-rows-per-slot)); }
  [part='slots'] > [role='row']:not(.sr-only) { display: contents; }
  [part~='slot'] { min-inline-size: 0; cursor: cell; ${interactiveTransition} }
  [part~='slot']:where(:not([aria-disabled='true'])):hover { background: var(--lr-scheduler-slot-hover-bg, var(--lr-color-brand-quiet)); }
  [part~='slot']:where(:not([aria-disabled='true'])):active { background: ${activeFill('var(--lr-scheduler-slot-hover-bg, var(--lr-color-brand-quiet))')}; }
  /* A wall time skipped by a daylight-saving change cannot be requested. */
  [part~='slot'][aria-disabled='true'] { cursor: default; }
  [part~='slot-selected'] { background: var(--lr-scheduler-selection-bg, var(--lr-color-brand-quiet)); }
  [part~='slot-selected']:hover { background: ${hoverFill('var(--lr-scheduler-selection-bg, var(--lr-color-brand-quiet))')}; }
  [part~='slot-selected']:active { background: ${activeFill('var(--lr-scheduler-selection-bg, var(--lr-color-brand-quiet))')}; }
  [part~='slot']:focus-visible { ${focusRingInwardOffset} }
  [part='columns'] {
    position: relative;
    block-size: calc(var(--_lr-scheduler-slots) * var(--_lr-scheduler-slot));
    pointer-events: none;
  }
  /* An explicit block size, not grid stretch: a column holds only positioned events, and an engine
     that relays out one column after its events change can otherwise drop it to zero height. */
  [part='day-column'] {
    position: relative; min-inline-size: 0;
    block-size: calc(var(--_lr-scheduler-slots) * var(--_lr-scheduler-slot));
    border-inline-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    background-image:
      repeating-linear-gradient(to bottom,
        transparent 0 calc(var(--_lr-scheduler-slot) * var(--_lr-scheduler-slots-per-hour) - var(--lr-border-width-thin)),
        var(--lr-scheduler-hour-line-color, var(--lr-color-border)) 0 calc(var(--_lr-scheduler-slot) * var(--_lr-scheduler-slots-per-hour))),
      repeating-linear-gradient(to bottom,
        transparent 0 calc(var(--_lr-scheduler-slot) - var(--lr-border-width-thin)),
        var(--lr-scheduler-gridline-color, var(--lr-color-border-subtle)) 0 var(--_lr-scheduler-slot));
  }
  [part='off-hours'] {
    position: absolute; inset-inline: 0;
    inset-block-start: calc(var(--_lr-scheduler-at) * var(--_lr-scheduler-slot));
    block-size: calc(var(--_lr-scheduler-length) * var(--_lr-scheduler-slot));
    background: var(--lr-scheduler-off-hours-bg, var(--lr-color-surface-container-low));
    opacity: var(--lr-opacity-muted);
  }
  [part~='event'] {
    position: absolute;
    z-index: var(--lr-layer-content);
    display: flex; flex-direction: column; align-items: stretch;
    inset-block-start: calc(var(--_lr-scheduler-at) * var(--_lr-scheduler-slot));
    block-size: max(calc(var(--_lr-scheduler-length) * var(--_lr-scheduler-slot) - var(--lr-border-width-thin)), var(--lr-size-1rem));
    inset-inline-start: calc(var(--_lr-scheduler-column, 0) / var(--_lr-scheduler-columns, 1) * 100%);
    inline-size: calc(var(--_lr-scheduler-span, 1) / var(--_lr-scheduler-columns, 1) * 100% - var(--lr-space-2xs));
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    pointer-events: auto;
    line-height: var(--lr-line-height-compact);
  }
  /* Mouse and pen drags capture the pointer; touch keeps panning so dense days stay scrollable. */
  [part~='event'][data-continues-before='true'] { border-start-start-radius: 0; border-start-end-radius: 0; }
  [part~='event'][data-continues-after='true'] { border-end-start-radius: 0; border-end-end-radius: 0; }
  /* In a short event the title stays whole and the time gives way. */
  [part='event-title'] { flex: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: var(--lr-font-weight-semibold); }
  [part='event-time'] { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--lr-font-size-xs); }
  [part='event-resize-handle'] {
    position: absolute; inset-inline: 0; inset-block-end: 0;
    block-size: var(--lr-space-xs);
    cursor: ns-resize;
    ${interactiveTransition}
  }
  [part='event-resize-handle']:hover { background: ${hoverFill('transparent')}; }
  [part='event-resize-handle']:active { background: ${activeFill('transparent')}; }
  [part='now-indicator'] {
    position: absolute; inset-inline: 0; z-index: var(--lr-layer-content);
    inset-block-start: calc(var(--_lr-scheduler-at) * var(--_lr-scheduler-slot));
    border-block-start: var(--lr-border-width-medium) solid var(--lr-scheduler-now-color, var(--lr-color-danger));
    pointer-events: none;
  }

  /* A narrow allocation shows one day: the headers stay as a compact strip of day toggles. */
  @container ${mediumContainerQuery} {
    /* Above one column there is nothing to align with, and every day has to fit. */
    [data-collapsible='true'] [part='day-headers'] { grid-template-columns: repeat(var(--_lr-scheduler-days), minmax(0, 1fr)); scrollbar-gutter: auto; }
    [data-collapsible='true'] [part~='day-header'] { min-inline-size: 0; }
    [data-collapsible='true'] [part='corner'] { display: none; }
    [data-collapsible='true'] [part='day-header-date'] { font-size: var(--lr-font-size-m); }
    [data-collapsible='true'] [part~='day-header-active'] { background: var(--lr-scheduler-day-header-active-bg, var(--lr-color-brand-quiet)); }
    [data-collapsible='true'] [part~='day-header-active']:hover { background: ${hoverFill('var(--lr-scheduler-day-header-active-bg, var(--lr-color-brand-quiet))')}; }
    [data-collapsible='true'] [part~='day-header-active']:active { background: ${activeFill('var(--lr-scheduler-day-header-active-bg, var(--lr-color-brand-quiet))')}; }
    [data-collapsible='true'] :is([part='all-day-row'], [part='body']) { grid-template-columns: var(--lr-scheduler-time-gutter-inline-size, var(--lr-size-4rem)) minmax(0, 1fr); }
    [data-collapsible='true'] :is([part='all-day'], [part='slots'], [part='columns']) { grid-template-columns: minmax(0, 1fr); }
    [data-collapsible='true'] :is([part~='slot'], [part='day-column'], [part~='all-day-limit'])[data-active='false'],
    [data-collapsible='true'] [part~='all-day-event'][data-covers-active='false'] { display: none; }
    [data-collapsible='true'] [part~='all-day-event'] { grid-column: 1 / -1; }
    [data-collapsible='true'] [part~='all-day-limit'] { grid-column: 1; }
  }

  /* Forced colors drop fills: events keep an outline, the selection and the current time use system
     highlight colors, and off-hours keep a visible edge instead of a tint. */
  @media (forced-colors: active) {
    :is([part~='all-day-event'], [part~='event']) { border: var(--lr-border-width-thin) solid ButtonText; }
    :is([part~='all-day-event'], [part~='event']):hover { border-color: Highlight; }
    :is([part~='all-day-event'], [part~='event']):active { border-color: CanvasText; }
    [part~='slot-selected']:where(:not([aria-disabled='true'])),
    [part~='slot-selected']:where(:not([aria-disabled='true'])):hover,
    [part~='slot-selected']:where(:not([aria-disabled='true'])):active { forced-color-adjust: none; background: Highlight; color: HighlightText; }
    [part~='slot'][aria-disabled='true'] { background: Canvas; color: GrayText; opacity: 1; }
    [part~='slot-selected'][aria-disabled='true']:where(:not(:focus-visible)) { outline: var(--lr-border-width-thin) solid GrayText; outline-offset: calc(var(--lr-border-width-thin) * -1); }
    [part~='slot']:where(:not([aria-disabled='true'], :focus-visible)):hover { outline: var(--lr-border-width-thin) solid Highlight; outline-offset: calc(var(--lr-border-width-thin) * -1); }
    [part~='slot']:where(:not([aria-disabled='true'], :focus-visible)):active { outline-color: CanvasText; }
    /* On the Highlight fill of a selected slot, outlines use the text color of the fill and stay inside it. */
    [part~='slot-selected']:where(:not([aria-disabled='true'])):is(:hover, :active, :focus-visible) { outline-color: HighlightText; }
    [part~='slot-selected']:where(:not([aria-disabled='true'])):focus-visible { ${focusRingOffsetInset} }
    [part='event-resize-handle']:hover:not(:focus-visible) { outline: var(--lr-border-width-thin) solid Highlight; outline-offset: calc(var(--lr-border-width-thin) * -1); }
    [part='event-resize-handle']:active:not(:focus-visible) { outline-color: CanvasText; }
    /* Fills are dropped, so the header buttons show hover and press as an outline too. */
    :is(button[part~='nav'], [part~='day-header'], [part~='all-day-limit']):hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) dashed Highlight; outline-offset: calc(var(--lr-border-width-thin) * -1);
    }
    :is(button[part~='nav'], [part~='day-header'], [part~='all-day-limit']):active:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid CanvasText; outline-offset: calc(var(--lr-border-width-thin) * -1);
    }
    [part='off-hours'] { border-block: var(--lr-border-width-thin) dashed GrayText; }
    [part='now-indicator'] { border-block-start-color: Highlight; }
  }
  /* Only the collapsed layout's day strip is a set of toggles; the wide layout's shown day is not
     marked. Hover, press and keyboard focus keep their own outline. */
  @container ${mediumContainerQuery} {
    @media (forced-colors: active) {
      [data-collapsible='true'] [part~='day-header-active']:not(:hover, :active, :focus-visible) {
        outline: var(--lr-border-width-thin) solid Highlight;
      }
    }
  }
`;
