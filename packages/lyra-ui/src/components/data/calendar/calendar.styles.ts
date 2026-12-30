import { css } from 'lit';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { activeFill, focusRingInwardOffset, hoverFill, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { mediumContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { inlineSizeContainer, limitNote, noticeText, tintedQuietText } from '../../../internal/layout-fragments.styles.js';
export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
    /* Establishes the containment context the narrow-panel @container query below depends on --
       without it, that query fires only if a consumer's page happens to declare container-type on
       some ancestor crossing the same threshold, leaving it dead code. */
    ${inlineSizeContainer}
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~='month-select'],
  [part~='nav'] {
    --_lr-cal-nav-active: var(--lr-calendar-nav-active-bg, ${activeFill('var(--lr-calendar-nav-hover-bg, var(--lr-color-brand-quiet))')});
  }
  [part~='header'] { display: flex; align-items: center; justify-content: space-between; gap: var(--lr-space-s); margin-block-end: var(--lr-space-s); }
  [part='title']:only-child { margin-inline: auto; text-align: center; overflow-wrap: anywhere; }
  [part='title'] { font-weight: var(--lr-font-weight-semibold); }
  /* The title takes focus when the navigation buttons are removed while one of them is focused. */
  [part='title']:focus-visible { ${focusRingInwardOffset} }
  [part='limit'] { ${noticeText} }
  [part='empty'] { margin: 0; color: var(--lr-color-text-quiet); }
  /* justify-content on both axes: the nav buttons carry one icon-only glyph (nav-glyph), far
     narrower than the min-inline-size hit-area floor below, and the default (normal =>
     flex-start) dumped that slack on the trailing side, leaving the chevron off-centre. Only
     bites when there IS slack. */
  [part~='nav'] { display: flex; justify-content: center; align-items: center; gap: var(--lr-space-xs); min-inline-size: var(--lr-icon-button-size); min-block-size: var(--lr-icon-button-size); }
  /* Both navigation buttons expose the shared nav part plus a purpose-specific part. */
  /* Hover/active below (on both this compound selector's parts) only ever repaint background, so
     background-color is all this needs; without it the nav button's and day cell's fill snaps
     while lr-button/lr-icon-button ease. */
  button[part~='nav'], [part~='day'] { min-inline-size: var(--lr-icon-button-size); min-block-size: var(--lr-icon-button-size); border: var(--lr-border-width-thin) solid var(--lr-color-border); background: var(--lr-color-surface); color: var(--lr-color-text); cursor: pointer; font: inherit; ${interactiveTransition} }
  button[part~='nav'] { padding-inline: var(--lr-space-s); border-radius: var(--lr-radius); }
  button[part~='nav']:disabled, [part='month-select']:disabled, [part~='day'][aria-disabled='true'] {
    cursor: default;
    pointer-events: none;
    opacity: var(--lr-opacity-disabled);
  }
  [part~='previous-button'], [part~='next-button'] { ${iconCentring} }
  [part='nav-glyph'] { display: inline-flex; font-size: var(--lr-size-1em); }
  [part~='previous-button'] [part='nav-glyph'] { transform: scaleX(-1); }
  button[part~='nav']:hover { background: var(--lr-calendar-nav-hover-bg, var(--lr-color-brand-quiet)); }
  /* Pressed: the hovered fill carried further toward --lr-color-mix-partner, which follows the
     text colour, so the step shows in either theme instead of relying on a fixed lighten. */
  button[part~='nav']:active { background: var(--_lr-cal-nav-active); }
  button[part~='nav']:focus-visible, [part='agenda-event']:focus-visible {
    ${focusRingInwardOffset}
  }
  /* Paint priority runs from month context through selection, pointer feedback and focus. */
  [part~='day'][data-outside='true'] { color: var(--lr-calendar-day-outside-color, var(--lr-color-text-quiet)); background: var(--lr-calendar-day-outside-bg, var(--lr-color-surface)); }
  [part~='day'][data-today='true'] { outline: var(--lr-border-width-medium) solid var(--lr-calendar-day-today-outline-color, var(--lr-color-brand)); outline-offset: calc(var(--lr-border-width-medium) * -1); }
  [part~='day'][data-selected='true'] {
    background: var(--lr-calendar-day-selected-bg, var(--lr-color-brand-quiet));
    ${tintedQuietText}
  }
  /* An unselected day hovers with a neutral step off the surface, never the selected fill, so the
     day under the pointer cannot pass for the selection. */
  [part~='day']:hover {
    background: var(--lr-calendar-day-hover-bg, ${hoverFill('var(--lr-color-surface)')});
  }
  [part~='day']:active {
    background: var(--lr-calendar-day-active-bg, ${activeFill(`var(--lr-calendar-day-hover-bg, ${hoverFill('var(--lr-color-surface)').cssText})`)});
  }
  [part~='day'][data-outside='true']:where(:not([aria-disabled='true']):not([data-selected='true'])):is(:hover, :active) {
    color: var(--lr-calendar-day-outside-color, var(--lr-color-text));
  }
  [part~='day']:where(:not([aria-disabled='true']):not([data-selected='true'])):is(:hover, :active) :is([part='event-limit'], [part='year-event-count']) {
    color: var(--lr-color-text);
  }
  [part~='day'][data-selected='true']:hover {
    background: var(--lr-calendar-day-hover-bg, ${hoverFill('var(--lr-calendar-day-selected-bg, var(--lr-color-brand-quiet))')});
  }
  [part~='day'][data-selected='true']:active {
    background: var(--lr-calendar-day-active-bg, ${activeFill('var(--lr-calendar-day-selected-bg, var(--lr-color-brand-quiet))')});
  }
  [part~='day']:focus-visible {
    ${focusRingInwardOffset}
  }
  /* The days keep their minimum target width; a narrower calendar scrolls its weekday names and
     days together instead of laying the days over each other. Only there: a scroll container also
     clips its block axis, which cuts off day content positioned below the last week. Eight columns
     fit above this width up to an --lr-icon-button-size of 3.6rem; larger ones run past the edge. */
  @container ${mediumContainerQuery} { .month-scroll { overflow-x: auto; } }
  [part='weekdays'] { display: grid; grid-template-columns: repeat(7, minmax(var(--lr-icon-button-size), 1fr)); }
  [part='weekday'] { padding: var(--lr-calendar-weekday-padding, var(--lr-space-xs)); color: var(--lr-color-text-quiet); font-size: var(--lr-font-size-sm); text-align: center; }
  [part='grid'] { display: grid; grid-template-columns: repeat(7, minmax(var(--lr-icon-button-size), 1fr)); border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border); border-inline-start: var(--lr-border-width-thin) solid var(--lr-color-border); }
  :host([with-week-numbers]) :is([part='weekdays'], [part='grid']) {
    grid-template-columns: var(--lr-icon-button-size) repeat(7, minmax(var(--lr-icon-button-size), 1fr));
  }
  [part='week-number'] {
    min-inline-size: var(--lr-icon-button-size); min-block-size: var(--lr-icon-button-size);
    padding: 0; border: 0; border-radius: var(--lr-radius); font: inherit;
    color: var(--lr-color-text); background: var(--lr-color-surface); cursor: pointer;
    ${interactiveTransition}
  }
  [part='week-number']:hover { background: var(--lr-color-brand-quiet); }
  [part='week-number']:active { background: ${activeFill('var(--lr-color-brand-quiet)')}; }
  [part='week-number']:focus-visible { ${focusRingInwardOffset} }
  [part='week'] { display: contents; }
  /* border-box keeps the hit-area floor, padding and border inside the grid column, so a narrow
     grid (320px with week numbers, or the coarse-pointer floor) never overlaps neighbouring days. */
  [part~='day'] { display: flex; flex-direction: column; align-items: stretch; min-block-size: var(--lr-calendar-day-min-block-size, var(--lr-size-6rem)); padding: var(--lr-calendar-day-padding, var(--lr-space-xs)); border-block-start: 0; border-inline-start: 0; text-align: start; }
  [part='date'] { font-weight: var(--lr-font-weight-semibold); }
  [part='event'] { overflow: hidden; inline-size: 100%; min-inline-size: var(--lr-size-1-5rem); min-block-size: var(--lr-size-1-5rem); margin-block-start: var(--lr-space-2xs); padding: var(--lr-space-2xs); border: 0; border-radius: var(--lr-radius); background: var(--lr-calendar-event-bg, var(--lr-color-brand)); color: var(--lr-calendar-event-color, var(--lr-color-on-brand)); font: inherit; font-size: var(--lr-font-size-sm); text-align: start; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; ${interactiveTransition} }
  [part='day-content'] { min-inline-size: 0; margin-block-start: var(--lr-space-2xs); font-size: var(--lr-font-size-xs); overflow-wrap: anywhere; }
  [part='event-limit'] { display: block; margin-block-start: var(--lr-space-2xs); color: var(--lr-color-text-quiet); font-size: var(--lr-font-size-xs); }
  [part='agenda-event']:hover { background: var(--lr-calendar-agenda-event-hover-bg, var(--_lr-calendar-agenda-event-background, var(--lr-color-brand-quiet))); }
  [part='agenda-event']:active { background: var(--lr-calendar-agenda-event-active-bg, var(--_lr-calendar-agenda-event-background, ${activeFill('var(--lr-calendar-agenda-event-hover-bg, var(--lr-color-brand-quiet))')})); }
  /* Tint the event color underneath the label, including when the color is inline. */
  [part='event']:hover {
    --_lr-calendar-hover-tint: var(--lr-calendar-event-hover-tint, ${hoverFill('transparent')});
    background-image: linear-gradient(var(--_lr-calendar-hover-tint), var(--_lr-calendar-hover-tint));
  }
  [part='agenda-event']:hover {
    --_lr-calendar-hover-tint: ${hoverFill('transparent')};
    background-image: linear-gradient(var(--_lr-calendar-hover-tint), var(--_lr-calendar-hover-tint));
  }
  [part='event']:active,
  [part='agenda-event']:active {
    background-image: linear-gradient(
      ${activeFill('transparent')},
      ${activeFill('transparent')}
    );
  }
  [part='event']:focus-visible {
    ${focusRingInwardOffset}
  }
  [part='agenda'] { display: grid; gap: var(--lr-space-s); }
  /* Hover/active below only repaint background, so that is all this needs; without it this
     event's fill snaps while lr-button/lr-icon-button ease. */
  [part='agenda-event'] { padding: var(--lr-space-s); border: 0; border-inline-start: var(--lr-border-width-medium) solid var(--lr-color-brand); background: var(--_lr-calendar-agenda-event-background, var(--lr-color-surface)); color: var(--_lr-calendar-agenda-event-foreground, var(--lr-color-text)); font: inherit; text-align: start; cursor: pointer; ${interactiveTransition} }
  @container (max-inline-size: 28rem) { [part~='day'] { min-block-size: var(--lr-calendar-day-min-block-size-narrow, var(--lr-size-4rem)); } [part='event'] { font-size: var(--lr-font-size-xs); } }
  @media (hover: none), (pointer: coarse) {
    [part='event'] {
      min-inline-size: min(100%, var(--_lr-touch-target-min));
      min-block-size: var(--_lr-touch-target-min);
    }
    [part='agenda-event'] {
      min-inline-size: var(--_lr-touch-target-min);
      min-block-size: var(--_lr-touch-target-min);
    }
  }
  [part='year'] {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, calc(7 * var(--lr-icon-button-size))), 1fr));
    gap: var(--lr-space-m);
    align-items: start;
  }
  [part='year-month'] {
    min-inline-size: 0;
    padding: var(--lr-calendar-year-month-padding, 0);
    overflow: auto;
  }
  [part='year-month'] [part='grid'], :host([with-week-numbers]) [part='year-month'] [part='grid'] {
    grid-template-columns: repeat(7, minmax(var(--lr-icon-button-size), 1fr));
  }
  [part='month-select'] {
    display: block;
    inline-size: 100%;
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: var(--lr-icon-button-size);
    border: 0;
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    cursor: pointer;
    font: inherit;
    font-weight: var(--lr-font-weight-semibold);
    overflow-wrap: anywhere;
    ${interactiveTransition}
  }
  [part='month-select']:hover:not(:disabled) {
    background: var(--lr-calendar-nav-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='month-select']:active:not(:disabled) {
    background: var(--_lr-cal-nav-active);
  }
  [part='month-select']:disabled {
    opacity: var(--lr-opacity-disabled);
    cursor: not-allowed;
  }
  [part='month-select']:focus-visible { ${focusRingInwardOffset} }
  [part='month-content'] {
    min-inline-size: 0;
    margin-block-end: var(--lr-space-2xs);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    text-align: center;
    overflow-wrap: anywhere;
  }
  [part='year-month'] [part~='day'], [part='year-blank'] {
    min-block-size: var(--lr-icon-button-size);
    padding: var(--lr-calendar-year-day-padding, var(--lr-space-2xs));
    text-align: center;
    font-size: var(--lr-font-size-xs);
  }
  [part='year-month'] [part~='day'][data-year-day-custom] {
    padding: var(--lr-calendar-year-day-padding, 0);
  }
  [part='year-month'] [part~='day'][data-year-day-custom] [part='day-content'] {
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    flex: 1 1 auto;
    inline-size: 100%;
    margin-block-start: 0;
  }
  [part='year-blank'] {
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-inline-end: var(--lr-border-width-thin) solid var(--lr-color-border);
    background: var(--lr-calendar-day-outside-bg, var(--lr-color-surface));
  }
  [part='year-month'] [part='weekday'] {
    padding: var(--lr-calendar-year-weekday-padding, var(--lr-space-2xs));
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border);
    font-size: var(--lr-font-size-xs);
  }
  [part='year-event-count'] {
    pointer-events: none;
    overflow-wrap: anywhere;
    color: var(--lr-color-text-quiet);
    font-variant-numeric: tabular-nums;
  }
  [part='legend']::slotted(*) { margin-block-start: var(--lr-space-m); }

  :host(:dir(rtl)) [part~='next-button'] [part='nav-glyph'] { transform: scaleX(-1); }
  :host(:dir(rtl)) [part~='previous-button'] [part='nav-glyph'] { transform: none; }

  @media (forced-colors: active) {
    [part~='day'][aria-disabled='true'],
    [part='month-select']:disabled,
    button[part~='nav']:disabled {
      opacity: 1;
      color: GrayText;
      border-color: GrayText;
    }
    [part~='day'][data-selected='true']:not([aria-disabled='true']):not(:focus-visible) {
      outline: var(--lr-border-width-medium) solid Highlight;
      outline-offset: calc(var(--lr-border-width-medium) * -1);
    }
    [part~='day'][data-selected='true'][aria-disabled='true']:not(:focus-visible) {
      outline: var(--lr-border-width-medium) solid GrayText;
      outline-offset: calc(var(--lr-border-width-medium) * -1);
    }
    [part~='day'][data-today='true'] {
      border-style: double;
    }
    [part~='day']:not([aria-disabled='true']):hover:not(:focus-visible),
    button[part~='nav']:not(:disabled):hover:not(:focus-visible),
    [part='month-select']:not(:disabled):hover:not(:focus-visible),
    [part='week-number']:hover:not(:focus-visible),
    [part='event']:hover:not(:focus-visible),
    [part='agenda-event']:hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) dashed Highlight;
      outline-offset: calc(var(--lr-border-width-thin) * -1);
    }
    [part~='day']:not([aria-disabled='true']):active:not(:focus-visible),
    button[part~='nav']:not(:disabled):active:not(:focus-visible),
    [part='month-select']:not(:disabled):active:not(:focus-visible),
    [part='week-number']:active:not(:focus-visible),
    [part='event']:active:not(:focus-visible),
    [part='agenda-event']:active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(var(--lr-border-width-medium) * -1);
    }
    [part='event'] {
      forced-color-adjust: none;
      border: var(--lr-border-width-thin) solid ButtonText;
      background: ButtonFace !important;
      /* !important: a per-event textColor or derived foreground is an inline declaration. */
      color: ButtonText !important;
    }
  }

  [part='agenda-limit'] { ${limitNote} }
`;
