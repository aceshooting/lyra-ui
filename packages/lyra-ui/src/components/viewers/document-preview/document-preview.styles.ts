import { activeFill, focusRingShorthand, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { nativeControlSurface } from '../../../internal/native-control-surface.styles.js';

export const styles = css`
  :host {
    display: block;
    --_lr-document-preview-font: var(--lr-font-mono);
    --_lr-document-preview-spin-duration: var(--lr-duration-ambient) var(--lr-easing-linear);
    --_lr-document-preview-download-link-hover-bg: ${hoverFill('var(--lr-color-brand)')};
    --_lr-document-preview-download-link-active-bg: ${activeFill('var(--lr-color-brand)')};
  }

  [part="header"] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-s);
    padding: var(--lr-space-s) var(--lr-space-m);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    background: var(--lr-color-surface);
  }
  [part="header"][hidden] {
    display: none;
  }
  [part="filename"] {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: var(--lr-font-weight-semibold);
    font-size: var(--lr-font-size-md-sm);
    color: var(--lr-color-text);
  }

  [part="body"] {
    display: flex;
    flex-direction: column;
    align-items: safe center;
    justify-content: safe center;
    min-block-size: var(--lr-size-10rem);
    /* Consumer-tunable scroll cap -- 'none' grows with the content until a caller opts into an
       internal scrollbar, the same contract as lr-json-viewer's --lr-json-viewer-max-height. */
    max-block-size: var(--lr-document-preview-max-height, none);
    box-sizing: border-box;
    overflow: auto;
    flex: 1 1 auto;
  }

  /* -- text/*, application/json: plain, scrollable <pre> -----------------
     No syntax highlighting -- the class doc says why it is out of scope. */
  pre.text {
    align-self: stretch;
    box-sizing: border-box;
    margin: 0;
    padding: var(--lr-space-m);
    font-family: var(
      --lr-document-preview-font,
      var(--_lr-document-preview-font)
    );
    font-size: var(--lr-font-size-sm);
    line-height: var(--lr-line-height-loose);
    white-space: pre;
    overflow: auto;
    color: var(--lr-color-text);
  }

  /* -- image/* -------------------------------------------------------- */
  [part="body"] img {
    display: block;
    max-inline-size: 100%;
    max-block-size: 100%;
    object-fit: contain;
  }
  .zoom-content {
    position: relative;
  }
  [part="highlight-layer"] {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  [part="region-highlight"] {
    --_lr-document-preview-highlight-color: var(
      --lr-document-preview-highlight-accent-color,
      var(--lr-color-brand)
    );
    position: absolute;
    pointer-events: none;
    border: var(--lr-border-width-thick) solid
      var(--_lr-document-preview-highlight-color);
    border-radius: var(--lr-radius-xs);
  }
  [part="region-highlight-target"] {
    position: absolute;
    z-index: var(--lr-layer-content);
    box-sizing: border-box;
    pointer-events: auto;
    cursor: pointer;
    transform: translate(-50%, -50%);
    ${iconHitTarget}
    border: 0;
    background: transparent;
  }
  [part="region-highlight"]:where([data-tone="success"]) {
    --_lr-document-preview-highlight-color: var(
      --lr-document-preview-highlight-success-color,
      var(--lr-color-success)
    );
  }
  [part="region-highlight"]:where([data-tone="warning"]) {
    --_lr-document-preview-highlight-color: var(
      --lr-document-preview-highlight-warning-color,
      var(--lr-color-warning)
    );
  }
  [part="region-highlight"]:where([data-tone="danger"]) {
    --_lr-document-preview-highlight-color: var(
      --lr-document-preview-highlight-danger-color,
      var(--lr-color-danger)
    );
  }
  [part="region-highlight"]:where([data-tone="neutral"]) {
    --_lr-document-preview-highlight-color: var(
      --lr-document-preview-highlight-neutral-color,
      var(--lr-color-neutral)
    );
  }
  /* A border colour alone matched a warning-toned region and collapsed under forced colours, so
     the active region also gets a thick offset outline, as in lr-svg-viewer. */
  [part="region-highlight"]:where([data-active]) {
    border-color: var(
      --lr-document-preview-active-border-color,
      var(--lr-color-warning, var(--lr-color-brand))
    );
    outline: var(--lr-border-width-thick) solid var(
      --lr-document-preview-active-border-color,
      var(--lr-color-warning, var(--lr-color-brand))
    );
    outline-offset: var(--lr-border-width-thick);
  }
  [part="region-highlight-target"]:hover + [part="region-highlight"] {
    background: color-mix(
      in srgb,
      var(--_lr-document-preview-highlight-color) 20%,
      transparent
    );
  }
  [part="region-highlight-target"]:active + [part="region-highlight"] {
    background: ${activeFill('color-mix( in srgb, var(--_lr-document-preview-highlight-color) 20%, transparent )')};
  }
  [part="region-highlight-target"]:focus-visible {
    ${focusRingShorthand}
  }
  [part="highlight-actions"] {
    display: grid;
    gap: var(--lr-space-xs);
    inline-size: 100%;
    box-sizing: border-box;
    padding: var(--lr-space-xs);
  }
  [part="region-highlight-action"] {
    ${iconHitTarget}
    ${nativeControlSurface}
    background: var(--lr-document-preview-action-bg, var(--lr-color-surface));
    ${interactiveTransition}
    border-radius: var(--lr-radius-xs);
    cursor: pointer;
  }
  [part="region-highlight-action"]:hover {
    background: var(--lr-document-preview-action-hover-bg, var(--lr-color-surface-raised));
  }
  [part="region-highlight-action"]:active {
    background: var(--lr-document-preview-action-active-bg, ${activeFill('var(--lr-document-preview-action-hover-bg, var(--lr-color-surface-raised))')});
  }
  [part="region-highlight-action"]:focus-visible {
    ${focusRingShorthand}
  }
  /* The action matching activeHighlightId carries aria-current; an outline (unlike a fill) also
     survives forced colors, matching the active region's own outline. */
  [part="region-highlight-action"]:where([aria-current="true"]) {
    outline: var(--lr-border-width-thick) solid var(
      --lr-document-preview-active-border-color,
      var(--lr-color-warning, var(--lr-color-brand))
    );
    outline-offset: calc(-1 * var(--lr-border-width-thick));
  }

  .empty-note {
    margin: 0;
    padding: var(--lr-space-m);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-md-sm);
  }

  /* -- generic download fallback ------------------------------------- */
  .fallback {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--lr-space-s);
    padding: var(--lr-space-l);
    text-align: center;
  }
  .fallback-icon {
    display: inline-flex;
    font-size: var(--lr-font-size-3xl);
    color: var(--lr-color-text-quiet);
  }
  .fallback-icon svg {
    display: block;
  }
  .fallback-text {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-md-sm);
  }
  [part="download-link"] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--lr-space-xs);
    min-block-size: var(--lr-size-2rem);
    padding: var(--lr-space-xs) var(--lr-space-m);
    box-sizing: border-box;
    border: var(--lr-border-width-thin) solid var(--lr-color-brand);
    border-radius: var(--lr-radius);
    background: var(--lr-color-brand);
    color: var(--lr-color-on-brand);
    font: inherit;
    font-weight: var(--lr-font-weight-semibold);
    font-size: var(--lr-font-size-sm);
    text-decoration: none;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part="download-link"]:hover {
    background: var(
      --lr-document-preview-download-link-hover-bg,
      var(--_lr-document-preview-download-link-hover-bg)
    );
  }
  [part="download-link"]:active {
    background: var(
      --lr-document-preview-download-link-active-bg,
      var(--_lr-document-preview-download-link-active-bg)
    );
  }
  [part="download-link"]:focus-visible {
    ${focusRingShorthand}
  }
  [part="download-link"] svg {
    display: block;
  }

  /* -- spinner (converting / loading text) ----------------------------- */
  [part="spinner"] {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--lr-space-s);
    padding: var(--lr-space-l);
  }
  .ring {
    display: inline-block;
    inline-size: var(--lr-size-2rem);
    block-size: var(--lr-size-2rem);
    border-radius: 50%;
    border: var(--lr-border-width-thick) solid var(--lr-color-border);
    border-block-start-color: var(--lr-color-brand);
    animation: var(--_lr-motion-animation, lr-document-preview-spin
      var(
        --lr-document-preview-spin-duration,
        var(--_lr-document-preview-spin-duration)
      )
      infinite);
  }
  /* Determinate progress reuses the ring shape but holds a fixed rotation
     instead of spinning; conic-gradient renders the actual fill, so the ring
     shows a real fraction rather than motion. */
  .ring.determinate {
    animation: none;
    border-color: transparent;
    background: conic-gradient(
      var(--lr-color-brand) calc(var(--lr-document-preview-progress, 0) * 1%),
      var(--lr-color-border) 0
    );
    -webkit-mask: radial-gradient(
      farthest-side,
      transparent calc(100% - var(--lr-border-width-thick)),
      var(--lr-mask-opaque) calc(100% - var(--lr-border-width-thick))
    );
    mask: radial-gradient(
      farthest-side,
      transparent calc(100% - var(--lr-border-width-thick)),
      var(--lr-mask-opaque) calc(100% - var(--lr-border-width-thick))
    );
  }
  .spinner-text {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    font-variant-numeric: tabular-nums;
  }
  @keyframes lr-document-preview-spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .ring {
      animation: none !important;
    }
  }
`;
