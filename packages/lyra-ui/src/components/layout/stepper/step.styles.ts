import { css } from 'lit';
import { visuallyHidden } from '../../../internal/a11y.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { activeFill, disabledControl, focusRing } from '../../../internal/interactive-control.styles.js';
import { wrapGuard } from '../../../internal/layout-fragments.styles.js';

export const stepStyles = css`
  :host {
    display: block;
    flex: 1 1 0;
    min-inline-size: 0;
    --_pad: var(--lr-space-2xs);
    --_size: var(--lr-stepper-marker-size, var(--marker-size, var(--lr-size-2rem)));
    --_cw: var(--lr-stepper-connector-width, var(--connector-width, var(--lr-border-width-medium)));
    --_gap: var(--lr-stepper-connector-gap, var(--connector-gap, var(--lr-size-0-35em)));
    --_fill: var(--lr-color-brand);
    --_on: var(--lr-color-on-brand);
    --_edge: var(--_fill);
    --_line: var(--lr-stepper-connector-color, var(--connector-color, var(--lr-color-neutral-fill-normal)));
    /* An upcoming marker (neither current nor completed). Brand, the fallback for an absent or
       unsupported variant, keeps a quiet neutral outline so a default stepper reads calmly. */
    --_upcoming-edge: var(--lr-color-neutral-fill-normal);
    --_upcoming-ink: var(--lr-color-text-quiet);
  }
  /* The neutral row's loud tier follows the brand in the default look, so a neutral step painted
     from it reads as brand. Neutral fills with the row's normal fill and draws its edges and the
     completed connector in the row's normal border, which stays distinct from the pending line. */
  :host([variant='neutral']) {
    --_fill: var(--lr-color-neutral-fill-normal);
    --_on: var(--lr-color-neutral-on-normal);
    --_edge: var(--lr-color-neutral-border-normal);
    --_upcoming-edge: var(--_edge);
    --_upcoming-ink: var(--lr-color-text);
  }
  :host([variant='success']) {
    --_fill: var(--lr-color-success);
    --_on: var(--lr-color-on-success);
  }
  :host([variant='warning']) {
    --_fill: var(--lr-color-warning);
    --_on: var(--lr-color-on-warning);
  }
  :host([variant='danger']) {
    --_fill: var(--lr-color-danger);
    --_on: var(--lr-color-on-danger);
  }
  :host([variant='success']),
  :host([variant='warning']),
  :host([variant='danger']) {
    --_upcoming-edge: var(--_edge);
    --_upcoming-ink: var(--_fill);
  }
  .visually-hidden {
    ${visuallyHidden}
  }
  [hidden] {
    display: none !important;
  }
  .step {
    position: relative;
  }
  .body {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--lr-space-xs);
    box-sizing: border-box;
    inline-size: 100%;
    margin: 0;
    padding: var(--_pad);
    border: none;
    border-radius: var(--lr-radius);
    background: transparent;
    color: var(--lr-color-text-quiet);
    font: inherit;
    text-align: center;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }
  button.body {
    cursor: pointer;
  }
  @media (hover: none), (pointer: coarse) {
    button.body {
      min-inline-size: var(--_lr-touch-target-min);
      min-block-size: var(--_lr-touch-target-min);
    }
  }
  button.body:focus-visible {
    ${focusRing}
  }
  /* :where() keeps the hover rule below the active/completed color rules, so those steps keep their
     own color under the pointer. */
  :where(button.body):hover:where(:not(:disabled)) {
    background: var(--lr-stepper-hover-bg, var(--lr-color-brand-quiet));
    color: var(--lr-stepper-hover-color, var(--lr-color-text));
  }
  :where(button.body):active:where(:not(:disabled)) {
    background: var(--lr-stepper-active-bg, ${activeFill('var(--lr-stepper-hover-bg, var(--lr-color-brand-quiet))')});
    color: var(--lr-stepper-active-color, var(--lr-color-text));
  }
  button.body:disabled {
    ${disabledControl}
  }
  .step[data-disabled] .body:not(button) {
    opacity: var(--lr-opacity-disabled);
  }
  .step[data-active] .body,
  .step[data-completed] .body {
    color: var(--lr-color-text);
  }
  .step[data-active] .label {
    font-weight: var(--lr-font-weight-semibold);
  }
  .marker {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    box-sizing: border-box;
    inline-size: var(--_size);
    block-size: var(--_size);
    border-radius: var(--lr-radius-pill);
    border: var(--lr-border-width-medium) solid var(--_upcoming-edge);
    background: transparent;
    color: var(--_upcoming-ink);
    font-size: var(--lr-font-size-sm);
    font-variant-numeric: tabular-nums;
    --_pulse: var(--lr-step-pulse-color, var(--pulse-color, var(--_fill)));
  }
  .step[data-active] .marker,
  .step[data-completed] .marker {
    background: var(--_fill);
    border-color: var(--_fill);
    color: var(--_on);
  }
  .check,
  .spinner {
    display: inline-flex;
  }
  .spinner {
    animation: var(--_lr-motion-animation, lr-step-spin var(--lr-duration-ambient) linear infinite);
  }
  .content {
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  /* Long unbroken label or description text wraps inside the step instead of running into its
     neighbours, which a row of child steps does not clip. */
  .content,
  .label,
  .description {
    ${wrapGuard}
  }
  .description {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  .connector {
    position: absolute;
    box-sizing: border-box;
    background: var(--_line);
    pointer-events: none;
  }
  .connector-end {
    background: var(--lr-stepper-connector-active-color, var(--connector-color-active, var(--_edge)));
  }
  .step:not([data-completed]) .connector-end {
    background: var(--_line);
  }
  .connector-start {
    background: var(--_line);
  }
  .connector-start[data-variant='neutral'] {
    background: var(--lr-stepper-connector-active-color, var(--connector-color-active, var(--lr-color-neutral-border-normal)));
  }
  .connector-start[data-variant='brand'] {
    background: var(--lr-stepper-connector-active-color, var(--connector-color-active, var(--lr-color-brand)));
  }
  .connector-start[data-variant='success'] {
    background: var(--lr-stepper-connector-active-color, var(--connector-color-active, var(--lr-color-success)));
  }
  .connector-start[data-variant='warning'] {
    background: var(--lr-stepper-connector-active-color, var(--connector-color-active, var(--lr-color-warning)));
  }
  .connector-start[data-variant='danger'] {
    background: var(--lr-stepper-connector-active-color, var(--connector-color-active, var(--lr-color-danger)));
  }
  .step[data-first] .connector-start,
  .step[data-last] .connector-end {
    display: none;
  }
  /* Horizontal: the lines run along the marker's centre line, clear of the marker by --_gap. */
  .connector {
    block-size: var(--_cw);
    inset-block-start: calc(var(--_pad) + var(--_size) / 2 - var(--_cw) / 2);
  }
  .connector-start {
    inset-inline-start: 0;
    inset-inline-end: calc(50% + var(--_size) / 2 + var(--_gap));
  }
  .connector-end {
    inset-inline-start: calc(50% + var(--_size) / 2 + var(--_gap));
    inset-inline-end: 0;
  }
  /* Vertical: the marker sits in a leading column with the lines above and below it. */
  .step[data-vertical] {
    padding-block: var(--lr-stepper-step-gap, var(--gap, var(--lr-space-m))) 0;
  }
  .step[data-vertical] .body {
    flex-direction: row;
    align-items: flex-start;
    text-align: start;
  }
  .step[data-vertical] .content {
    align-items: flex-start;
    padding-block-start: calc((var(--_size) - 1lh) / 2);
  }
  .step[data-vertical] .connector {
    block-size: auto;
    inline-size: var(--_cw);
    inset-inline-start: calc(var(--_pad) + var(--_size) / 2 - var(--_cw) / 2);
    inset-inline-end: auto;
  }
  .step[data-vertical] .connector-start {
    inset-block-start: 0;
    inset-block-end: auto;
    block-size: calc(var(--lr-stepper-step-gap, var(--gap, var(--lr-space-m))) + var(--_pad) - var(--_gap));
  }
  .step[data-vertical] .connector-end {
    inset-block-start: calc(var(--lr-stepper-step-gap, var(--gap, var(--lr-space-m))) + var(--_pad) + var(--_size) + var(--_gap));
    inset-block-end: 0;
  }
  .step[data-vertical][data-first] {
    padding-block-start: 0;
  }
  .step[data-vertical][data-first] .connector-end {
    inset-block-start: calc(var(--_pad) + var(--_size) + var(--_gap));
  }
  @keyframes lr-step-spin {
    to {
      transform: rotate(360deg);
    }
  }
  @keyframes lr-step-pulse {
    0% {
      box-shadow: 0 0 0 0 color-mix(in srgb, var(--_pulse) 55%, transparent);
    }
    100% {
      box-shadow: 0 0 0 var(--lr-size-6px) transparent;
    }
  }
  @keyframes lr-step-bounce {
    0%, 100% {
      transform: translateY(0);
    }
    50% {
      transform: translateY(var(--lr-size-neg-4px));
    }
  }
  .marker[data-attention='pulse'] {
    animation: var(--_lr-motion-animation, lr-step-pulse var(--lr-duration-ambient) ease-out infinite);
  }
  .marker[data-attention='bounce'] {
    animation: var(--_lr-motion-animation, lr-step-bounce var(--lr-duration-ambient) ease-in-out infinite);
  }
  :host([data-step-reduced-motion]) :is(.marker[data-attention], .spinner) {
    animation: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .marker[data-attention],
    .spinner {
      animation: none;
    }
  }
  ${forcedColorsInteractiveOutline('button.body:not(:disabled)')}
  @media (forced-colors: active) {
    .marker {
      border-color: CanvasText;
      forced-color-adjust: none;
      color: CanvasText;
      background: Canvas;
    }
    .step[data-active]:not([data-disabled]) .marker,
    .step[data-completed]:not([data-disabled]) .marker {
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
    }
    button.body:disabled,
    .step[data-disabled] .body:not(button) {
      color: GrayText;
      opacity: 1;
    }
    .step[data-disabled] .marker {
      background: Canvas;
      color: GrayText;
      border-color: GrayText;
    }
    /* As specific as the resting connector rules, which would otherwise keep a non-system color
       that forced colors repaint as Canvas, so the line disappears. */
    .step .connector:is(.connector-start, .connector-end) {
      background: CanvasText;
    }
  }
`;
