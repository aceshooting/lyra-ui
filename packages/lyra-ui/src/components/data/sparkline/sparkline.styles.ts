import { css } from 'lit';

export const styles = css`
  :host {
    display: inline-block;
    inline-size: auto;
    max-inline-size: 100%;
    min-inline-size: 0;
    block-size: var(--lr-size-1em);
    aspect-ratio: 4 / 1;
    vertical-align: middle;
    --_lr-sparkline-line-color: var(--lr-color-brand);
    --_lr-sparkline-fill-color: var(--lr-color-brand-quiet);
  }
  :host([trend="positive"]) {
    --_lr-sparkline-line-color: var(--lr-color-success);
    --_lr-sparkline-fill-color: var(--lr-color-success-quiet);
  }
  :host([trend="negative"]) {
    --_lr-sparkline-line-color: var(--lr-color-danger);
    --_lr-sparkline-fill-color: var(--lr-color-danger-quiet);
  }
  :host([trend="neutral"]) {
    --_lr-sparkline-line-color: var(--lr-color-text-quiet);
    --_lr-sparkline-fill-color: var(--lr-color-surface-raised);
  }
  /* The localized message replaces the inline chart box, so the host sizes to the text instead. */
  :host(:state(unavailable)) {
    block-size: auto;
    aspect-ratio: auto;
  }
  [part="status"] {
    display: block;
    color: var(--lr-color-text);
    font: inherit;
    overflow-wrap: anywhere;
  }
  svg {
    display: block;
    inline-size: 100%;
    block-size: 100%;
    overflow: visible;
  }
  [part~="line"] {
    fill: none;
    stroke: var(--lr-sparkline-line-color, var(--line-color, var(--_lr-sparkline-line-color)));
    stroke-width: var(--lr-sparkline-line-width, var(--line-width, var(--lr-border-width-medium)));
    stroke-linejoin: round;
    stroke-linecap: round;
    vector-effect: non-scaling-stroke;
  }
  [part~="fill"] {
    fill: var(--lr-sparkline-fill-color, var(--fill-color, var(--_lr-sparkline-fill-color)));
    stroke: none;
  }
  /* Both ends share the color: SVG would fade toward the black of a transparent end. */
  .gradient-start,
  .gradient-end {
    stop-color: var(--lr-sparkline-fill-color, var(--fill-color, var(--_lr-sparkline-fill-color)));
    stop-opacity: var(--lr-opacity-muted);
  }
  .gradient-end {
    stop-opacity: 0;
  }
  [part="bar"] {
    fill: var(--lr-sparkline-fill-color, var(--fill-color, var(--_lr-sparkline-fill-color)));
  }
  @media (forced-colors: active) {
    [part~="line"] {
      forced-color-adjust: none;
      stroke: Highlight;
    }
    [part~="fill"],
    [part="bar"] {
      forced-color-adjust: none;
      fill: Highlight;
      fill-opacity: 0.35;
    }
    [part="bar"],
    g[part~="fill"] {
      fill-opacity: 1;
    }
    /* A gradient does not follow the fill above, so its stops take the same system color. */
    .gradient-start,
    .gradient-end {
      forced-color-adjust: none;
      stop-color: Highlight;
    }
  }
`;
