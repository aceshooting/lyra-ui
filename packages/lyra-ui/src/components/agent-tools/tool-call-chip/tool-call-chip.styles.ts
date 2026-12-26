import { toolStatusKeyframes } from '../tool-status.styles.js';
import { activeFill, focusRing, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { overlaySurface } from '../../../internal/overlay-surface.styles.js';

export const styles = css`
  :host {
    display: inline-flex;
    max-inline-size: 100%;
    /* Per-status accent: one custom property swapped by the :host([status]) rules below, rather
       than repeating background/color per part per status. Defaults to the 'pending' tone so an
       unset or unknown status still reads as neutral, not unstyled. */
    --_lr-tool-call-chip-accent: var(--lr-color-text-quiet);
    --_lr-tool-call-chip-bg: var(--lr-color-surface);
    --_lr-tool-call-chip-border: var(--lr-color-border);
    --_lr-tool-call-chip-spin: var(--lr-duration-ambient) var(--lr-easing-linear);
  }

  :host(:where([status="running"])) {
    --_lr-tool-call-chip-accent: var(--lr-color-brand);
    --_lr-tool-call-chip-bg: var(--lr-color-brand-quiet);
    --_lr-tool-call-chip-border: transparent;
  }
  :host(:where([status="success"])) {
    --_lr-tool-call-chip-accent: var(--lr-color-success);
    --_lr-tool-call-chip-bg: var(--lr-color-success-quiet);
    --_lr-tool-call-chip-border: transparent;
  }
  :host(:where([status="error"])) {
    --_lr-tool-call-chip-accent: var(--lr-color-danger);
    --_lr-tool-call-chip-bg: var(--lr-color-danger-quiet);
    --_lr-tool-call-chip-border: transparent;
  }
  /* 'denied' is a policy rejection, not a runtime failure -- the warning tint, not danger, keeps
     it distinct from 'error' and matches lr-tool-result-dialog's identical status tones. */
  :host(:where([status="denied"])) {
    --_lr-tool-call-chip-accent: var(--lr-color-warning);
    --_lr-tool-call-chip-bg: var(--lr-color-warning-quiet);
    --_lr-tool-call-chip-border: transparent;
  }
  /* 'incomplete' (a call that ended without a result) has no rule on purpose: it keeps the neutral
     resting tone and visible border, and only its static glyph and status text set it apart. */

  [part="base"] {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    max-inline-size: 100%;
    box-sizing: border-box;
    padding: var(--lr-size-0-25rem) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid
      var(--lr-tool-call-chip-border, var(--_lr-tool-call-chip-border));
    border-radius: var(--lr-radius-pill);
    background: var(--lr-tool-call-chip-bg, var(--_lr-tool-call-chip-bg));
    color: var(--lr-color-text);
    font: inherit;
    font-size: var(--lr-font-size-sm);
    line-height: var(--lr-line-height-snug);
    text-align: start;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    ${interactiveTransition}
  }
  @media (hover: none), (pointer: coarse) {
    [part="base"] {
      min-inline-size: var(--_lr-touch-target-min);
      min-block-size: var(--_lr-touch-target-min);
    }
  }
  [part="base"]:hover {
    border-color: var(--lr-tool-call-chip-hover-border-color, var(--lr-color-brand));
  }
  /* Hover moves the border only, leaving the pressed step nothing to deepen, so pressed tints the
     chip's own fill toward --lr-color-mix-partner, which follows the text colour. The fill is
     already a custom property, so one declaration covers all five status tints, darkening in a
     light theme and lightening in a dark one. */
  [part="base"]:active {
    background: ${activeFill('var(--lr-tool-call-chip-bg, var(--_lr-tool-call-chip-bg))')};
  }
  [part="base"]:focus-visible {
    ${focusRing}
  }

  [part="icon"] {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    color: var(--lr-tool-call-chip-accent, var(--_lr-tool-call-chip-accent));
  }
  [part="icon"] svg {
    display: block;
  }
  /* A three-quarter arc, not a full ring: a full circle looks identical at every rotation
     frame. */
  :host(:where([status="running"])) [part="icon"] svg {
    animation: var(--_lr-motion-animation, lr-tool-status-spin
      var(--lr-tool-call-chip-spin, var(--_lr-tool-call-chip-spin)) infinite);
  }
  /* Subtler than the spin: a slow opacity breathe, so several still-queued chips do not compete
     visually with any 'running' ones next to them. */
  :host(:where([status="pending"])) [part="icon"] svg {
    animation: var(--_lr-motion-animation, lr-tool-status-pulse var(--lr-transition-ambient) infinite);
  }

  [part="label"] {
    display: inline-flex;
    align-items: baseline;
    gap: var(--lr-size-0-3em);
    flex: 1 1 auto;
    min-inline-size: var(--lr-size-6ch);
    overflow: hidden;
  }
  [part="category"] {
    flex: 0 1 auto;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    /* Full-strength text, not --lr-color-text-quiet: this sits on the per-status *-quiet tint
       backgrounds above (e.g. success-quiet), and text-quiet's gray fails WCAG AA contrast against
       several of them even though it passes against the plain surface of the resting/denied
       states. */
    color: var(--lr-color-text);
    font-size: var(--lr-size-0-6875rem);
    font-weight: var(--lr-font-weight-semibold);
    text-transform: uppercase;
    letter-spacing: var(--lr-size-0-04em);
  }
  [part="name"] {
    flex: 0 1 auto;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: var(--lr-font-weight-semibold);
  }
  [part="summary"] {
    flex: 1 1 auto;
    min-inline-size: var(--lr-size-3ch);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    /* See [part='category']'s comment above -- same contrast rationale. */
    color: var(--lr-color-text);
  }

  [part="meta"] {
    display: inline-flex;
    flex: 0 1 auto;
    flex-wrap: wrap;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow: hidden;
    align-items: baseline;
    gap: var(--lr-size-0-4em);
    margin-inline-start: auto;
    font-size: var(--lr-size-0-6875rem);
  }
  [part="status-text"] {
    color: var(--lr-tool-call-chip-accent, var(--_lr-tool-call-chip-accent));
    font-weight: var(--lr-font-weight-semibold);
    text-transform: uppercase;
    letter-spacing: var(--lr-size-0-03em);
    min-inline-size: 0;
    max-inline-size: 100%;
    white-space: normal;
    overflow-wrap: anywhere;
    text-align: end;
  }
  [part="duration"] {
    /* See [part='category']'s comment above -- same contrast rationale. */
    color: var(--lr-color-text);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  [part="tooltip"][hidden] {
    display: none !important;
  }
  /* Positioned by internal/positioner.js's place() -- the same fixed/z-index/max-size shape as
     combobox's [part='listbox'], but with no open/close transition: a tooltip tracking the
     pointer/focus target should appear instantly, not chase a fade. */
  [part="tooltip"] {
    position: fixed;
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-dropdown));
    box-sizing: border-box;
    min-inline-size: 0;
    max-inline-size: min(
      var(--lr-popover-viewport-clamp),
      var(--lr-size-24rem),
      var(
        --lr-positioner-available-inline-size,
        var(--lr-popover-viewport-clamp)
      )
    );
    max-block-size: min(
      var(--lr-size-20rem),
      var(--lr-positioner-available-block-size, var(--lr-size-20rem))
    );
    overflow: auto;
    overflow-wrap: anywhere;
    word-break: break-word;
    white-space: normal;
    padding: var(--lr-space-s) var(--lr-space-m);
    /* Anchored overlay: a positioner-placed panel floating over page content, on the shared
       overlay-surface family (internal/overlay-surface.styles.ts) so it retints with every other
       popup rather than with the page behind it. */
    ${overlaySurface}
    box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m));
    font-size: var(--lr-font-size-sm);
    line-height: var(--lr-line-height-1-4);
    color: var(--lr-color-text);
  }

  @media (prefers-reduced-motion: reduce) {
    [part="base"] {
      transition: none !important;
    }
    :host(:where([status="running"])) [part="icon"] svg,
    :host(:where([status="pending"])) [part="icon"] svg {
      animation: none !important;
    }
  }

  @media (forced-colors: active) {
    :host {
      --_lr-tool-call-chip-border: ButtonText;
    }
    [part='base']:hover {
      border-color: Highlight;
    }
    [part='base']:active {
      forced-color-adjust: none;
      background: Highlight;
      border-color: Highlight;
      color: HighlightText;
    }
    [part='base']:active :is([part='icon'], [part='category'], [part='summary'], [part='status-text'], [part='duration']) {
      color: inherit;
    }
  }
  ${toolStatusKeyframes}
`;
