import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { plainFrameBase } from '../../../internal/layout-fragments.styles.js';
import { activeFill, focusRingInset, focusRingInsetOffset } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
    font-size: var(--lr-font-size-sm);
    /* Consumer-tunable scroll cap; 'none' grows with content until a caller opts into an internal
       scrollbar via the max-height attribute. */
    --_lr-stack-trace-max-height: none;
    --_lr-stack-trace-font: var(--lr-font-mono);
  }
  [part="base"] {
    display: block;
    max-block-size: var(
      --lr-stack-trace-max-height,
      var(--_lr-stack-trace-max-height)
    );
    overflow: auto;
    /* Card chrome behind inline var() fallbacks, same convention as the dense size tier below:
       each fallback is the pre-existing token, so an unset trace paints exactly as before while a
       transcript can retune the nested card without a ::part(base) override. */
    border: var(--lr-border-width-thin) solid
      var(--lr-stack-trace-border-color, var(--lr-color-border-subtle));
    border-radius: var(--lr-stack-trace-radius, var(--lr-radius));
    background: var(--lr-stack-trace-bg, var(--lr-color-surface));
    padding: var(--lr-space-s);
  }
  [part="base"]:focus-visible {
    ${focusRingInset}
  }

  /* Density escape, same convention as lr-agent-run's and lr-thinking-panel's dense size tier. Inline
     var() fallbacks, not a :host declaration, which every instance would re-declare and so shadow
     an ancestor value. Purely density: border, radius and background stay; frame="plain" below
     drops them. */
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part="base"] {
    padding: var(--lr-stack-trace-compact-padding, var(--lr-space-2xs));
  }
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part="message"],
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part="group"] {
    margin-block-end: var(--lr-stack-trace-compact-gap, var(--lr-space-2xs));
  }
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part="group"]:last-child {
    margin-block-end: 0;
  }
  /* MUST stay after the dense size rule's [part='base']: equal specificity, so source order decides
     the padding when a trace is both dense and frame="plain", and plain (no chrome at all) is
     the stronger statement. The shared frame="plain" treatment, like lr-callout's [inline]: a
     trace nested in an already-bordered lr-result-card or lr-agent-run would double the box. Only
     box decoration goes -- the max-block-size cap, overflow, and the copy button's and frames'
     hover/focus affordances never depended on this border. */
  :host([frame="plain"]) [part="base"] {
    ${plainFrameBase}
  }
  [part="message"] {
    font-weight: var(--lr-font-weight-bold);
    margin-block-end: var(--lr-space-s);
    overflow-wrap: anywhere;
  }
  [part="group"] {
    margin-block-end: var(--lr-space-s);
    font-family: var(--lr-stack-trace-font, var(--_lr-stack-trace-font));
  }
  [part="group"]:last-child {
    margin-block-end: 0;
  }
  [part="frame"] {
    display: block;
    inline-size: 100%;
    text-align: start;
    font: inherit;
    color: inherit;
    background: none;
    border: none;
    padding: var(--lr-space-2xs) 0;
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
  }
  button[part="frame"] {
    cursor: pointer;
    min-block-size: var(--lr-size-24px);
  }
  [part="frame"][data-internal] {
    color: var(
      --lr-stack-trace-internal-frame-color,
      var(--lr-color-text-quiet)
    );
  }
  button[part="frame"]:hover,
  button[part="frame"]:focus-visible {
    color: var(--lr-stack-trace-interactive-color, var(--lr-color-brand));
  }
  button[part='frame']:hover [part='frame-location'],
  button[part='frame']:focus-visible [part='frame-location'] {
    color: inherit;
  }
  /* Hover recolours the label only, leaving pressed nothing to deepen, so pressed tints the
     frame's transparent surface toward --lr-color-mix-partner, which follows the text colour:
     darker in a light theme, lighter in a dark one. */
  button[part="frame"]:active {
    background: ${activeFill('transparent')};
  }
  button[part="frame"]:focus-visible {
    ${focusRingInsetOffset}
  }
  [part="frame-function"] {
    font-weight: var(--lr-font-weight-semibold);
    overflow-wrap: anywhere;
  }
  [part="frame-location"] {
    color: var(--lr-color-text-quiet);
    overflow-wrap: anywhere;
  }
  [part='frame-function'] + [part='frame-location'] {
    margin-inline-start: var(--lr-space-xs);
  }
  [part="frame"][data-raw] {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  [part="internal-toggle"] {
    display: block;
    text-align: start;
    min-block-size: var(--lr-size-24px);
    font: inherit;
    font-size: var(--lr-font-size-xs);
    color: var(--lr-stack-trace-interactive-color, var(--lr-color-brand));
    background: none;
    border: none;
    cursor: pointer;
    padding: var(--lr-space-2xs) 0;
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
  }
  [part="internal-toggle"]:hover {
    background: var(--lr-stack-trace-internal-toggle-hover-bg, var(--lr-color-brand-quiet));
  }
  [part="internal-toggle"]:active {
    background: var(--lr-stack-trace-internal-toggle-active-bg, ${activeFill('var(--lr-stack-trace-internal-toggle-hover-bg, var(--lr-color-brand-quiet))')});
  }
  [part="internal-toggle"]:focus-visible {
    ${focusRingInsetOffset}
  }
  [part="raw"] {
    margin: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-family: var(--lr-stack-trace-font, var(--_lr-stack-trace-font));
  }

  [part="limit"] {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
  }
  button[part="copy-button"] {
    font-size: var(--lr-font-size-xs);
    --_lr-agent-action-radius: var(--lr-radius);
    margin-block-end: var(--lr-space-s);
  }
  button[part="copy-button"]:hover {
    border-color: var(
      --lr-stack-trace-interactive-color,
      var(--lr-color-brand)
    );
  }
  button[part="copy-button"]:active {
    border-color: ${activeFill('var(--lr-stack-trace-interactive-color, var(--lr-color-brand))')};
  }
  @media (hover: none), (pointer: coarse) {
    button[part="frame"],
    [part="internal-toggle"] {
      box-sizing: border-box;
      min-inline-size: var(--_lr-touch-target-min);
      min-block-size: var(--_lr-touch-target-min);
    }
  }
  ${forcedColorsInteractiveOutline(
    'button[part="frame"]:not(:disabled), [part="internal-toggle"]:not(:disabled), button[part="copy-button"]:not(:disabled)',
  )}
`;
