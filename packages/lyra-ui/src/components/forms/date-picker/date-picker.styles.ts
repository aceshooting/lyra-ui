import { nativeSelectOption } from '../../../internal/native-control-surface.styles.js';
import { activeFill, focusRing, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { formControlPresetButton } from '../../../internal/form-control/preset-button.styles.js';

export const styles: CSSResultGroup = [
  css`
  :host {
    display: inline-block;
    --_lr-cell-size: var(--lr-size-2-25rem);
    --_lr-date-picker-title-size: var(--lr-size-0-9375rem);
    --_lr-date-picker-month-gap: var(--lr-space-l);
    --_lr-date-picker-header-gap: var(--lr-space-s);
    --_lr-date-picker-radius: var(--lr-radius);
  }
  [part~="preset-button"] {
    --_lr-preset-hover-bg: var(--lr-date-picker-preset-hover-bg);
    --_lr-preset-hover-border-color: var(--lr-date-picker-preset-hover-border-color);
    --_lr-preset-pressed-bg: var(--lr-date-picker-preset-pressed-bg);
    --_lr-preset-pressed-border-color: var(--lr-date-picker-preset-pressed-border-color);
    --_lr-preset-selected-bg: var(--lr-date-picker-preset-selected-bg);
    --_lr-preset-selected-border-color: var(--lr-date-picker-preset-selected-border-color);
    --_lr-preset-selected-color: var(--lr-date-picker-preset-selected-color);
    --_lr-preset-selected-pressed-bg: var(
      --lr-date-picker-preset-pressed-bg,
      var(--lr-date-picker-preset-hover-bg, var(--lr-date-picker-preset-selected-bg, var(--lr-color-brand)))
    );
    --_lr-preset-selected-pressed-image: linear-gradient(
      ${activeFill('transparent')},
      ${activeFill('transparent')}
    );
    --_lr-preset-selected-pressed-border-color: var(
      --lr-date-picker-preset-selected-border-color,
      var(--lr-color-brand)
    );
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~="base"],
  [part~="day"],
  [part~="day-placeholder"],
  [part~="grid"],
  [part~="month-select"],
  [part~="next"],
  [part~="preset-button"],
  [part~="previous"],
  [part~="title"],
  [part~="view-item"],
  [part~="weekdays"],
  [part~="weeknumber"],
  [part~="weeknumbers"],
  [part~="year-select"] {
    --_lr-date-picker-cell-size: var(--lr-date-picker-cell-size, var(--_lr-cell-size));
    --_lr-date-picker-resolved-radius: var(--lr-date-picker-radius, var(--_lr-date-picker-radius));
  }
  /* Day cells are grid squares, not form-control rows: the shared --lr-form-control-height's
     2xs/xs steps would drop a tappable cell under 24px. Both tier spellings match, as in
     internal/sizes.styles.ts. */
  :host([size="2xs"]) {
    --_lr-cell-size: var(--lr-size-1-5rem);
    --_lr-date-picker-title-size: var(--lr-size-0-75rem);
  }
  :host([size="xs"]) {
    --_lr-cell-size: var(--lr-size-1-75rem);
    --_lr-date-picker-title-size: var(--lr-size-0-8rem);
  }
  :host([size="s"]),
  :host([size="small"]) {
    --_lr-cell-size: var(--lr-size-2rem);
  }
  :host([size="l"]),
  :host([size="large"]) {
    --_lr-cell-size: var(--lr-size-2-5rem);
    --_lr-date-picker-title-size: var(--lr-size-1-0625rem);
  }
  :host([size="xl"]) {
    --_lr-cell-size: var(--lr-size-3rem);
    --_lr-date-picker-title-size: var(--lr-size-1-25rem);
  }
  :host([disabled]) {
    opacity: var(--lr-opacity-disabled);
    pointer-events: none;
  }
  [part~="base"] {
    display: flex;
    /* months="2" renders two fixed-width month grids side by side (~520px total); in anything
       narrower, wrapping the second month onto its own line beats overflowing the allocation. */
    flex-wrap: wrap;
    gap: var(--lr-date-picker-month-gap, var(--_lr-date-picker-month-gap));
    padding: var(--lr-date-picker-padding, var(--lr-space-s));
    background: var(--lr-date-picker-bg, var(--lr-color-surface));
    border: var(--lr-border-width-thin) solid var(--lr-date-picker-border-color, var(--lr-color-border));
    border-radius: var(--_lr-date-picker-resolved-radius);
  }
  /* frame='plain' dissolves the container into whatever frames it (a popover, a card, a drawer),
     so only one frame is drawn. It still reads --lr-date-picker-padding, with its own 0 fallback;
     the background and border tokens are card chrome and stay unpainted. */
  :host([frame='plain']) [part~="base"] {
    padding: var(--lr-date-picker-padding, 0);
    background: transparent;
    border: none;
    border-radius: inherit;
  }
  [part~="date-picker"] {
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  /* Every link of the nested flex chain needs min-inline-size: 0, down to [part="month"] and
     mirroring [part~="date-picker"] above: a flex item's automatic minimum only zeroes once every
     ancestor has a definite width. One link on auto puts the overflow back instead of letting
     .calendar-scroll absorb it. */
  .content {
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part="months"] {
    display: flex;
    flex-wrap: wrap;
    min-inline-size: 0;
    max-inline-size: 100%;
    gap: var(--lr-date-picker-month-gap, var(--_lr-date-picker-month-gap));
  }
  [part="month"] {
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part="header"] {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-date-picker-header-gap, var(--_lr-date-picker-header-gap));
    margin-block-end: var(--lr-space-xs);
  }
  [part="nav"] {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-date-picker-header-gap, var(--_lr-date-picker-header-gap));
    inline-size: 100%;
  }
  [part="title"] {
    appearance: none;
    border: none;
    background: none;
    color: inherit;
    cursor: pointer;
    font: inherit;
    font-weight: var(--lr-font-weight-semibold);
    font-size: var(--_lr-date-picker-title-size);
    /* Hover below repaints color, and active also fills a background, so both channels need to
       ease; without this this control's paint snaps while lr-button/lr-icon-button ease. */
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
  }
  :where([part="title"]):hover:not(:disabled) {
    color: var(--lr-date-picker-title-hover-color, var(--lr-color-brand));
  }
  :where([part="title"]):active:not(:disabled) {
    color: var(--lr-date-picker-title-active-color, var(--lr-color-brand));
    background: var(
      --lr-date-picker-title-active-bg,
      var(--lr-color-brand-quiet)
    );
    border-radius: var(
      --lr-date-picker-title-active-radius,
      var(--_lr-date-picker-resolved-radius)
    );
  }
  :where([part="title"]):focus-visible {
    ${focusRing}
  }
  /* The zoom-out affordance: a decorative down caret after the title. */
  [part="title"] .caret {
    display: inline-block;
    inline-size: var(--lr-size-0-375rem);
    block-size: var(--lr-size-0-375rem);
    margin-inline-start: var(--lr-space-xs);
    margin-block-end: var(--lr-size-0-1875rem);
    vertical-align: middle;
    border-inline-end: var(--lr-border-width-medium) solid currentColor;
    border-block-end: var(--lr-border-width-medium) solid currentColor;
    transform: rotate(45deg);
  }
  /* The inline-end border sits on the left under RTL, so the turn reverses to keep the caret down. */
  :host(:dir(rtl)) [part="title"] .caret {
    transform: rotate(-45deg);
  }
  .caption {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }
  [part="month-select"],
  [part="year-select"] {
    min-block-size: var(--lr-icon-button-size);
    max-inline-size: 100%;
    padding-inline: var(--lr-space-xs);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--_lr-date-picker-resolved-radius);
    background: var(--lr-date-picker-bg, var(--lr-color-surface));
    color: inherit;
    cursor: pointer;
    font: inherit;
    font-weight: var(--lr-font-weight-semibold);
    ${interactiveTransition}
  }
  ${nativeSelectOption('[part="month-select"], [part="year-select"]')}
  :where([part="month-select"], [part="year-select"]):hover:not(:disabled) {
    background: var(--lr-date-picker-nav-hover-bg, var(--lr-color-brand-quiet));
  }
  :where([part="month-select"], [part="year-select"]):active:not(:disabled) {
    background: var(
      --lr-date-picker-nav-active-bg,
      ${activeFill('var(--lr-date-picker-nav-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  :where([part="month-select"], [part="year-select"]):disabled {
    cursor: not-allowed;
    opacity: var(--lr-date-picker-disabled-opacity, var(--lr-opacity-disabled));
  }
  :where([part="month-select"], [part="year-select"]):focus-visible {
    ${focusRing}
  }
  [part="previous"],
  [part="next"] {
    display: inline-flex;
    ${iconHitTarget}
    border: none;
    background: none;
    cursor: pointer;
    color: var(--lr-color-text);
    font-size: var(--lr-size-1-1rem);
    padding: var(--lr-space-xs);
    border-radius: var(--_lr-date-picker-resolved-radius);
    /* Hover/active below only repaint background, so that is all this needs; without it these
       buttons' fill snaps while lr-button/lr-icon-button ease. */
    ${interactiveTransition}
    ${iconCentring}
  }
  /* :where() ties this with the pressed rule at (0,1,0), so source order hands that one the press
     while the arrow is held. The scoped cssprop retints this hover alone, not the shared
     --lr-color-brand-quiet. */
  :where([part="previous"]):hover:not(:disabled),
  :where([part="next"]):hover:not(:disabled) {
    background: var(--lr-date-picker-nav-hover-bg, var(--lr-color-brand-quiet));
  }
  /* Pressed mixes the hover tint one shared step toward the text colour -- month paging repeats, so
     the click has to read as landed before the grid redraws. :where() for the specificity reason
     above. */
  :where([part="previous"]):active:not(:disabled),
  :where([part="next"]):active:not(:disabled) {
    background: var(
      --lr-date-picker-nav-active-bg,
      ${activeFill('var(--lr-date-picker-nav-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  [part="previous"]:focus-visible,
  [part="next"]:focus-visible {
    ${focusRing}
  }
  /* Rotate the wrapping part element, not the inner <svg> -- internal/icons.ts's documented
     contract; this once rotated the svg directly. */
  [part="previous"] {
    transform: rotate(180deg);
  }
  /* RTL auto-mirrors the header flexbox (see date-picker.class.ts's ArrowLeft/ArrowRight comment),
     putting 'previous' physically right and 'next' left, so the chevrons swap rotation in lockstep
     to keep pointing outward from the month title. */
  :host(:dir(rtl)) [part="previous"] {
    transform: rotate(0deg);
  }
  :host(:dir(rtl)) [part="next"] {
    transform: rotate(180deg);
  }
  /* One scroll region for both rows, so they scroll in lockstep with the labels over their day
     column. The fixed 7- (8 with with-week-numbers) column x --lr-date-picker-cell-size grid can exceed a
     narrow 320px allocation at size="xl" (48px cells). A @container shrink was rejected: the sizing
     ladder's floor is exactly the 24px WCAG 2.5.8 tap target, so size="2xs" could go under it.
     Scrolling keeps every cell at its token size -- the fixed-track choice
     lr-widget/lr-stepper/lr-tab-group share through ScrollOverflowController (see
     date-picker.class.ts's constructor). */
  .calendar-scroll {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-x: auto;
    /* Explicit: pinning one axis to a non-'visible' value forces the other's used value to
       'auto', painting a phantom vertical scrollbar on classic (non-overlay) scrollbar platforms
       -- fixed once already on lr-tab-group and lr-stepper. */
    overflow-y: hidden;
  }
  [part="weekdays"] {
    display: grid;
    grid-template-columns: repeat(7, var(--_lr-date-picker-cell-size));
  }
  :host([with-week-numbers]) [part="weekdays"] {
    margin-inline-start: calc(
      var(--_lr-date-picker-cell-size) + var(--lr-border-width-thin)
    );
  }
  [part="weekday"] {
    text-align: center;
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
    padding-block: var(--lr-space-xs);
  }
  [part="grid"] {
    display: grid;
    grid-template-columns: repeat(7, var(--_lr-date-picker-cell-size));
  }
  .calendar-body {
    display: flex;
    align-items: stretch;
  }
  [part="weeknumbers"] {
    display: grid;
    grid-template-rows: repeat(6, var(--_lr-date-picker-cell-size));
    border-inline-end: var(--lr-border-width-thin) solid var(--lr-color-border);
  }
  [part="weeknumber"] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-inline-size: var(--_lr-date-picker-cell-size);
    block-size: var(--_lr-date-picker-cell-size);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
  }
  /* Week granularity: a week number picks its row (pointer shortcut; keyboard picks any day). */
  [part="weeknumber"][data-selectable] {
    cursor: pointer;
    border-radius: var(--_lr-date-picker-resolved-radius);
    ${interactiveTransition}
  }
  /* no-pressed-state: a pointer-only shortcut outside the accessibility tree; the press commits
     the row, whose day cells then paint the selected state. */
  [part="weeknumber"][data-selectable]:hover {
    background: var(--lr-date-picker-day-hover-bg, var(--lr-color-brand-quiet));
    color: var(--lr-color-text);
  }
  [part="week"] {
    display: contents;
  }
  [part~="day"] {
    inline-size: var(--_lr-date-picker-cell-size);
    block-size: var(--_lr-date-picker-cell-size);
    border: none;
    background: none;
    cursor: pointer;
    color: var(--lr-color-text);
    font: inherit;
    border-radius: var(--_lr-date-picker-resolved-radius);
    /* Hover/active below only repaint background, so that is all this needs; without it this
       cell's fill snaps while lr-button/lr-icon-button ease. */
    ${interactiveTransition}
  }
  /* Built-in numbers use the full square. Custom day content keeps its own wrapping behavior. */
  :where([part~="day"])[aria-label] {
    padding: 0;
    white-space: nowrap;
  }
  :where([part~="day"]):hover:not(:disabled) {
    background: var(--lr-date-picker-day-hover-bg, var(--lr-color-brand-quiet));
  }
  :where([part~="day"]):active:not(:disabled) {
    background: var(
      --lr-date-picker-day-active-bg,
      ${activeFill('var(--lr-date-picker-day-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  [part~="day-outside"] {
    color: var(--lr-date-picker-day-outside-color, var(--lr-color-text-quiet));
  }
  /* no-pressed-state: not a hover treatment -- the :hover half restates the resting text colour so
     a selected range's adjacent-month day keeps contrast under [part~='day']:hover; pressed
     feedback comes from [part~='day']:active. */
  [part~="day-outside"][part~="day-range-inner"],
  [part~="day-outside"][part~="day-range-inner"]:hover:not(:disabled) {
    color: var(--lr-date-picker-range-color, var(--lr-color-text));
  }
  [part="day-placeholder"] {
    inline-size: var(--_lr-date-picker-cell-size);
    block-size: var(--_lr-date-picker-cell-size);
  }
  [part~="day-today"] {
    outline: var(--lr-border-width-thin) solid
      var(--lr-date-picker-today-outline, var(--lr-color-brand));
    outline-offset: var(--lr-size-neg-1px);
  }
  [part~="day-range-inner"] {
    --_lr-date-picker-range-fill: var(--lr-date-picker-range-bg, var(--lr-color-brand-quiet));
    background: var(--_lr-date-picker-range-fill);
    border-radius: 0;
  }
  [part~="day-range-preview"] {
    --_lr-date-picker-range-fill: var(
      --lr-date-picker-range-preview-bg,
      var(--lr-date-picker-range-bg, var(--lr-color-brand-quiet))
    );
    background: var(--_lr-date-picker-range-fill);
  }
  /* A range day mixes hover and press over its own range fill. */
  :where([part~="day-range-inner"], [part~="day-range-preview"]):hover:not(:disabled) {
    background-color: var(--lr-date-picker-day-hover-bg, var(--_lr-date-picker-range-fill));
    background-image: linear-gradient(
      ${hoverFill('transparent')},
      ${hoverFill('transparent')}
    );
  }
  :where([part~="day-range-inner"], [part~="day-range-preview"]):active:not(:disabled) {
    background-color: var(--lr-date-picker-day-active-bg, var(--lr-date-picker-day-hover-bg, var(--_lr-date-picker-range-fill)));
    background-image: linear-gradient(
      ${activeFill('transparent')},
      ${activeFill('transparent')}
    );
  }
  [part~="day-selected"],
  [part~="day-range-start"],
  [part~="day-range-end"] {
    background: var(--lr-date-picker-selected-bg, var(--lr-color-brand));
    color: var(--lr-date-picker-selected-color, var(--lr-color-on-brand));
    /* Hover/active below only repaint background-color (the re-asserted color value below is
       unchanged), so that is all this needs; without it this cell's fill snaps while
       lr-button/lr-icon-button ease. */
    ${interactiveTransition}
  }
  :where([part~="day-selected"], [part~="day-range-start"], [part~="day-range-end"]):hover:not(:disabled),
  :where([part~="day-selected"], [part~="day-range-start"], [part~="day-range-end"]):active:not(:disabled) {
    color: var(--lr-date-picker-selected-color, var(--lr-color-on-brand));
  }
  :where([part~="day-selected"], [part~="day-range-start"], [part~="day-range-end"]):hover:not(:disabled) {
    background-color: var(--lr-date-picker-day-hover-bg, var(--lr-date-picker-selected-bg, var(--lr-color-brand)));
    background-image: linear-gradient(
      ${hoverFill('transparent')},
      ${hoverFill('transparent')}
    );
  }
  :where([part~="day-selected"], [part~="day-range-start"], [part~="day-range-end"]):active:not(:disabled) {
    background-color: var(--lr-date-picker-day-active-bg, var(--lr-date-picker-day-hover-bg, var(--lr-date-picker-selected-bg, var(--lr-color-brand))));
    background-image: linear-gradient(
      ${activeFill('transparent')},
      ${activeFill('transparent')}
    );
  }
  :host([readonly]) [part~="day"] {
    cursor: default;
  }
  [part~="day"]:disabled {
    color: var(--lr-date-picker-disabled-color, var(--lr-color-text-quiet));
    opacity: var(--lr-date-picker-disabled-opacity, var(--lr-opacity-disabled));
    cursor: not-allowed;
  }
  [part~="day"]:focus-visible {
    ${focusRing}
  }
  [part="view-grid"] {
    display: grid;
    gap: var(--lr-space-xs);
  }
  [part="view-row"] {
    display: grid;
    grid-template-columns: repeat(4, minmax(var(--lr-size-3rem), 1fr));
    gap: var(--lr-space-xs);
  }
  [part~="view-item"] {
    inline-size: 100%;
    min-block-size: var(--lr-icon-button-size);
    border: none;
    border-radius: var(--_lr-date-picker-resolved-radius);
    background: none;
    color: var(--lr-color-text);
    cursor: pointer;
    font: inherit;
    padding: var(--lr-space-s);
    /* Hover/active below only repaint background, so that is all this needs; without it this
       item's fill snaps while lr-button/lr-icon-button ease. */
    ${interactiveTransition}
  }
  :where([part~="view-item"]):hover:not(:disabled) {
    background: var(
      --lr-date-picker-view-hover-bg,
      var(--lr-color-brand-quiet)
    );
  }
  :where([part~="view-item"]):active:not(:disabled) {
    background: var(
      --lr-date-picker-view-active-bg,
      ${activeFill('var(--lr-date-picker-view-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  /* Not wrapped in :where() like the hover above: the today outline below shares this property and
     must not replace the focus ring. */
  [part~="view-item"]:focus-visible {
    ${focusRing}
  }
  [part~="view-item-selected"] {
    background: var(--lr-date-picker-view-selected-bg, var(--lr-color-brand));
    color: var(--lr-date-picker-view-selected-color, var(--lr-color-on-brand));
  }
  /* Selected hover/press start from the selected fill under the mix tint, like the selected day. */
  :where([part~="view-item-selected"]):hover:not(:disabled) {
    background-color: var(--lr-date-picker-view-hover-bg, var(--lr-date-picker-view-selected-bg, var(--lr-color-brand)));
    background-image: linear-gradient(
      ${hoverFill('transparent')},
      ${hoverFill('transparent')}
    );
  }
  :where([part~="view-item-selected"]):active:not(:disabled) {
    background-color: var(--lr-date-picker-view-active-bg, var(--lr-date-picker-view-hover-bg, var(--lr-date-picker-view-selected-bg, var(--lr-color-brand))));
    background-image: linear-gradient(
      ${activeFill('transparent')},
      ${activeFill('transparent')}
    );
  }
  [part~="view-item-today"] {
    outline: var(--lr-border-width-thin) solid
      var(--lr-date-picker-view-today-outline, var(--lr-color-brand));
    outline-offset: var(--lr-size-neg-1px);
  }
  [part~="view-item-disabled"] {
    cursor: not-allowed;
    opacity: var(
      --lr-date-picker-view-disabled-opacity,
      var(--lr-opacity-disabled)
    );
  }
  [part~="presets"] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-2xs);
    margin-block-end: var(--lr-space-xs);
  }
  [part~="base"]:where([data-side-presets]) {
    column-gap: var(--lr-space-s);
    row-gap: var(--lr-space-xs);
    align-items: flex-start;
  }
  [part~="presets"]:where([data-side]) {
    flex-direction: column;
    flex-wrap: nowrap;
    align-items: stretch;
    flex: 0 1 max-content;
    max-inline-size: min(100%, var(--lr-size-12rem));
    max-block-size: var(--lr-size-20rem);
    overflow: auto;
    margin-block-end: 0;
  }
  [part~="presets"]:where([data-side]) [part~="preset-button"] {
    flex: none;
    text-align: start;
  }
  [part~="times"] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-xs);
    margin-block-start: var(--lr-space-s);
  }
  [part~="start-time"], [part~="end-time"] {
    flex: 1 1 var(--lr-size-8rem);
    min-inline-size: 0;
  }
`,
  formControlPresetButton,
  css`  [part~="preset-button"] {
    font-size: var(--lr-font-size-xs);
    min-block-size: var(--lr-icon-button-size);
    padding: var(--lr-size-0-15rem) var(--lr-size-0-5rem);
    border-radius: var(--_lr-date-picker-resolved-radius);
    white-space: normal;
    overflow-wrap: anywhere;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part~="preset-button"]:disabled {
    opacity: var(--lr-opacity-disabled);
  }
  /* Dimmed once, by the host, unless the opacity of these parts is set on its own. */
  :host([disabled]) :is([part~="day"], select):disabled {
    opacity: var(--lr-date-picker-disabled-opacity, 1);
  }
  :host([disabled]) [part~="view-item-disabled"]:disabled {
    opacity: var(--lr-date-picker-view-disabled-opacity, 1);
  }
  :host([disabled]) [part~="preset-button"]:disabled,
  :host([disabled]) [part="times"] > ::part(base) {
    opacity: 1;
  }
  @media (forced-colors: active) {
    /* State outlines below stand aside for the keyboard focus ring, which shares the outline. */
    :where(
        [part="previous"],
        [part="next"],
        [part="title"],
        [part="month-select"],
        [part="year-select"],
        [part~="day"],
        [part~="view-item"],
        [part~="preset-button"]:not([data-active])
      ):hover:not(:disabled):not(:focus-visible) {
      outline: var(--lr-border-width-thin) dashed Highlight;
      outline-offset: var(--lr-size-neg-1px);
    }
    :where(
        [part="previous"],
        [part="next"],
        [part="title"],
        [part="month-select"],
        [part="year-select"],
        [part~="day"]:not([part~="day-selected"]):not([part~="day-range-start"]):not([part~="day-range-end"]),
        [part~="view-item"]:not([part~="view-item-selected"]),
        [part~="preset-button"]:not([data-active])
      ):active:not(:disabled):not(:focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
    }
    /* Forced colors drop the range fills, so a frame marks the interior and a dashed one the preview. */
    :where([part~="day-range-inner"], [part~="day-range-preview"]):not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: var(--lr-size-neg-1px);
    }
    :where([part~="day-range-preview"]):not(:focus-visible) {
      outline-style: dashed;
    }
    [part~="day-selected"]:not(:disabled),
    [part~="day-range-start"]:not(:disabled),
    [part~="day-range-end"]:not(:disabled),
    [part~="view-item-selected"]:not(:disabled):not([part~="view-item-disabled"]),
    [part~="day-selected"]:hover:not(:disabled),
    [part~="day-selected"]:active:not(:disabled),
    [part~="day-range-start"]:hover:not(:disabled),
    [part~="day-range-start"]:active:not(:disabled),
    [part~="day-range-end"]:hover:not(:disabled),
    [part~="day-range-end"]:active:not(:disabled),
    [part~="view-item-selected"]:hover:not(:disabled):not([part~="view-item-disabled"]),
    [part~="view-item-selected"]:active:not(:disabled):not([part~="view-item-disabled"]) {
      forced-color-adjust: none;
      background-color: Highlight;
      background-image: none;
      color: HighlightText;
    }
    :where([part~="day-selected"], [part~="day-range-start"], [part~="day-range-end"], [part~="view-item-selected"]):not(:disabled):not([part~="view-item-disabled"]):hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) dashed HighlightText;
      outline-offset: calc(-2 * var(--lr-border-width-thin));
    }
    :where([part~="day-selected"], [part~="day-range-start"], [part~="day-range-end"], [part~="view-item-selected"]):not(:disabled):not([part~="view-item-disabled"]):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double CanvasText;
      outline-offset: var(--lr-border-width-thin);
    }
    :where([part~="day-selected"], [part~="view-item-selected"]):not(:disabled):not([part~="view-item-disabled"]):not(:focus-visible) {
      outline: var(--lr-border-width-medium) solid Highlight;
    }
    :where([part~="day-today"], [part~="view-item-today"]):not(:focus-visible) {
      outline-style: dotted;
    }
    :host([disabled]),
    :host([disabled]) :is([part~="day"], [part~="view-item-disabled"], select):disabled {
      opacity: 1;
    }
    [part="month-select"]:disabled,
    [part="year-select"]:disabled,
    [part~="preset-button"]:disabled {
      forced-color-adjust: auto;
      opacity: 1;
      border-color: GrayText;
      background-color: Canvas;
      color: GrayText;
    }
    [part~="day"]:disabled,
    [part~="view-item-disabled"] {
      forced-color-adjust: auto;
      opacity: 1;
      background-color: Canvas;
      color: GrayText;
    }
    [part~="day-selected"]:disabled:not(:focus-visible),
    [part~="day-range-start"]:disabled:not(:focus-visible),
    [part~="day-range-end"]:disabled:not(:focus-visible),
    [part~="view-item-selected"][part~="view-item-disabled"]:not(:focus-visible),
    [part~="preset-button"][data-active]:disabled:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part~="preset-button"][data-active]:not(:disabled),
    [part~="preset-button"][data-active]:hover:not(:disabled),
    [part~="preset-button"][data-active]:active:not(:disabled) {
      forced-color-adjust: none;
      background-color: Highlight;
      background-image: none;
      color: HighlightText;
    }
    [part~="preset-button"][data-active]:not(:disabled):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double CanvasText;
      outline-offset: var(--lr-border-width-thin);
    }
  }
`,
];
