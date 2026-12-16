import { activeFill, focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { anchoredPreviewPanel } from '../../../internal/overlay-surface.styles.js';

export const styles = css`
  :host {
    display: inline-flex;
    vertical-align: baseline;
    line-height: var(--lr-line-height-none);
    /* Per-status private defaults -- the :host([status]) rules below change one pair instead of
       repeating background/color; a public hook, inherited or direct, stays authoritative per part
       per status. 'default' and any unrecognized status stay plain/neutral -- transparent
       background, quiet text -- not a seventh visual tone for "no signal at all". */
    --_lr-citation-badge-accent: var(--lr-color-text-quiet);
    --_lr-citation-badge-bg: transparent;
    --_lr-citation-badge-border: transparent;
  }

  :host([status="high"]),
  :host([status="verified"]) {
    --_lr-citation-badge-accent: var(--lr-color-success);
    --_lr-citation-badge-bg: var(--lr-color-success-quiet);
  }
  :host([status="medium"]),
  :host([status="low"]) {
    --_lr-citation-badge-accent: var(--lr-color-warning);
    --_lr-citation-badge-bg: var(--lr-color-warning-quiet);
  }
  /* Deliberately its own danger tone, not grouped with 'low' -- "hasn't been checked" reads as a
     distinct, riskier claim than "checked but uncertain" (see the component doc). */
  :host([status="unverified"]) {
    --_lr-citation-badge-accent: var(--lr-color-danger);
    --_lr-citation-badge-bg: var(--lr-color-danger-quiet);
  }

  /* Forced colors replace the status tones, so each tier gets its own border style. */
  @media (forced-colors: active) {
    :host([status="high"]) [part="base"],
    :host([status="verified"]) [part="base"] {
      border: var(--lr-border-width-medium) solid CanvasText;
    }
    :host([status="medium"]) [part="base"],
    :host([status="low"]) [part="base"] {
      border: var(--lr-border-width-medium) dashed CanvasText;
    }
    :host([status="unverified"]) [part="base"] {
      border: var(--lr-border-width-thick) double CanvasText;
    }
    /* Forced colours drop the hover border tint and the pressed fill, and the status border above
       outranks the hover border, so pointer feedback becomes a system outline the focus ring still
       outranks. */
    [part="base"]:is(:hover, :active):not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }

  .wrapper {
    display: inline-flex;
  }

  [part="base"] {
    display: inline-flex;
    /* The host's baseline is the number's, so centring it in the hit area keeps it on the prose
       baseline while the target extends evenly above and below. */
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    ${iconHitTarget}
    /* The target keeps its full size but contributes only one line to the surrounding prose. */
    margin-block: min(0px, calc((1lh - var(--lr-icon-button-size)) / 2));
    padding: 0 var(--lr-size-0-3em);
    border: var(--lr-border-width-thin) solid
      var(--lr-citation-badge-border, var(--_lr-citation-badge-border));
    border-radius: calc(var(--lr-radius) * 0.6);
    background: var(--lr-citation-badge-bg, var(--_lr-citation-badge-bg));
    color: var(--lr-citation-badge-accent, var(--_lr-citation-badge-accent));
    font: inherit;
    font-size: var(--lr-size-0-75em);
    font-weight: var(--lr-font-weight-semibold);
    font-variant-numeric: tabular-nums;
    line-height: var(--lr-line-height-normal);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    ${interactiveTransition}
  }
  [part="base"]:hover {
    border-color: var(
      --lr-citation-badge-accent,
      var(--_lr-citation-badge-accent)
    );
  }
  /* Pressed goes past the hover border alone: the badge's own per-status fill mixed toward
     --lr-color-mix-partner. Works for 'default' too, whose fill is transparent -- the mix resolves
     to the partner at --lr-color-mix-active alpha. */
  [part="base"]:active {
    border-color: var(
      --lr-citation-badge-accent,
      var(--_lr-citation-badge-accent)
    );
    background: ${activeFill('var(--lr-citation-badge-bg, var(--_lr-citation-badge-bg))')};
  }
  [part="base"]:focus-visible {
    ${focusRing}
  }

  [part="bracket"] {
    opacity: 0.7;
  }

  /* Positioned by internal/positioner.js's place() -- same fixed/z-index/max-size shape as
     lr-tool-call-chip's own [part='tooltip'], and no open/close transition for the same reason: a
     preview tracking the pointer/focus target should appear instantly, not chase a fade. */
  [part="popover"] {
    ${anchoredPreviewPanel}
  }
`;
