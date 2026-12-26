import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { plainFrameBase } from '../../../internal/layout-fragments.styles.js';
import { css } from 'lit';
import { activeFill, focusRing } from '../../../internal/interactive-control.styles.js';

export const styles = css`
  :host {
    display: block;
    --_lr-agent-run-spin: var(--lr-duration-ambient) var(--lr-easing-linear);
  }
  [part="base"] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-m);
    box-sizing: border-box;
    inline-size: 100%;
    padding: var(--lr-space-m);
    /* Card chrome behind inline var() fallbacks, same convention as the dense size tier below:
       each fallback is the pre-existing token, so an unset run paints exactly as before while a
       transcript can retune the nested card without a ::part(base) override. */
    border: var(--lr-border-width-thin) solid
      var(--lr-agent-run-border-color, var(--lr-color-border-subtle));
    border-radius: var(--lr-agent-run-radius, var(--lr-radius));
    background: var(--lr-agent-run-bg, var(--lr-color-surface));
    color: var(--lr-color-text);
  }
  /* Density escape for the dense size tier. Inline var() fallbacks rather than a
     :host declaration (which every instance re-declares, shadowing any ancestor value), so a
     consumer can retune from outside without restating the whole rule; the fallbacks are the
     pre-existing values, leaving an unset run unchanged. */
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part="base"] {
    padding: var(--lr-agent-run-compact-padding, var(--lr-space-s));
    gap: var(--lr-agent-run-compact-gap, var(--lr-space-s));
  }
  /* MUST stay after the dense size rule -- both are :host(x) [part='base'], equal specificity, so
     source order alone decides the padding/gap when a run is both dense and frame="plain", and
     plain is the stronger no-chrome statement. The built-in Cancel/Retry buttons keep their own
     border/background -- that chrome is theirs, not the card's -- so a chrome-less run still has a
     visible interactive affordance. */
  :host([frame="plain"]) [part="base"] {
    ${plainFrameBase}
  }
  [part="header"] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    min-inline-size: 0;
    max-inline-size: 100%;
    column-gap: var(--lr-space-m);
    row-gap: var(--lr-space-s);
  }
  [part="status"] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part="status-message"] {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-inline-size: var(--lr-size-16rem);
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text-quiet);
  }
  [part="elapsed"],
  [part="elapsed-static"] {
    flex: 0 0 auto;
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text-quiet);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  [part="current-step"] {
    display: flex;
    align-items: center;
    gap: var(--lr-size-0-4em);
    min-inline-size: 0;
    flex: 1 1 var(--lr-size-4rem);
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text-quiet);
  }
  [part="current-step-icon"] {
    display: inline-flex;
    flex: 0 0 auto;
    color: var(--lr-color-brand);
  }
  [part="current-step-icon"] svg {
    display: block;
    animation: var(--_lr-motion-animation, lr-agent-run-spin
      var(--lr-agent-run-spin, var(--_lr-agent-run-spin)) infinite);
  }
  [part="current-step-label"] {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-inline-size: 0;
  }
  [part="summary"] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-s);
    flex: 0 1 auto;
    min-inline-size: 0;
    max-inline-size: 100%;
    font-size: var(--lr-font-size-sm);
  }
  [part="summary"][hidden] {
    display: none;
  }
  [part="metric"] {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
  [part="metric-label"],
  [part="metric-value"] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
  [part="metric-label"] {
    color: var(--lr-color-text-quiet);
  }
  [part="metric-value"] {
    font-variant-numeric: tabular-nums;
    font-weight: var(--lr-font-weight-semibold);
  }
  [part="metric-value"]:is([data-variant="brand"], [data-variant="primary"]) {
    color: var(--lr-agent-run-metric-brand-color, var(--lr-color-brand));
  }
  [part="metric-value"][data-variant="danger"] {
    color: var(--lr-agent-run-metric-danger-color, var(--lr-color-danger));
  }
  [part="metric-value"][data-variant="success"] {
    color: var(--lr-agent-run-metric-success-color, var(--lr-color-success));
  }
  [part="metric-value"][data-variant="warning"] {
    color: var(--lr-agent-run-metric-warning-color, var(--lr-color-warning));
  }
  [part="model"] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    color: var(--lr-color-text-quiet);
  }
  [part="actions"] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    flex: 0 0 auto;
    min-inline-size: 0;
    max-inline-size: 100%;
    margin-inline-start: auto;
  }
  [part="actions"][hidden] {
    display: none;
  }
  button[part="cancel-button"],
  button[part="retry-button"] {
    font-size: var(--lr-font-size-sm);
    -webkit-tap-highlight-color: transparent;
  }
  [part="cancel-button"]:hover {
    border-color: var(--lr-color-danger);
    color: var(--lr-color-danger);
  }
  [part="cancel-button"]:active {
    border-color: ${activeFill('var(--lr-color-danger)')};
  }
  [part="retry-button"]:hover {
    border-color: var(--lr-color-brand);
    color: var(--lr-color-brand);
  }
  [part="retry-button"]:active {
    border-color: ${activeFill('var(--lr-color-brand)')};
  }
  [part="body"] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-m);
    min-inline-size: 0;
  }
  [part="body"][hidden] {
    display: none;
  }
  @keyframes lr-agent-run-spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    [part="cancel-button"],
    [part="retry-button"] {
      transition: none !important;
    }
    [part="current-step-icon"] svg {
      animation: none !important;
    }
  }

  /* no-hover-state: the read-only status readout and the empty state take focus only by script
     (focus repair when the run's controls unmount), never from the pointer. */
  [part='status']:focus-visible,
  [part='empty']:focus-visible {
    ${focusRing}
  }
  ${forcedColorsInteractiveOutline('[part="cancel-button"]:not(:disabled), [part="retry-button"]:not(:disabled)')}
  @media (forced-colors: active) {
    [part="cancel-button"]:disabled,
    [part="retry-button"]:disabled {
      opacity: 1;
      color: GrayText;
      border-color: GrayText;
    }
  }
`;
