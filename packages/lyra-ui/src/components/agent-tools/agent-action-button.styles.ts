import { forcedColorsInteractiveOutline, forcedColorsPart } from '../../internal/forced-colors.styles.js';
import { activeFill, disabledControl, focusRing, hoverFill } from '../../internal/interactive-control.styles.js';
import { css } from 'lit';

/** Shared chrome for native actions whose existing parts and event targets remain public. */
export const agentActionButtonStyles = css`
  button[data-agent-action] {
    --_lr-agent-action-state-fill: var(--lr-button-fill, var(--_lr-agent-action-fill, var(--lr-color-surface)));
    --_lr-aa-accent: var(--lr-button-accent-fill, var(--lr-color-brand));
    --_lr-aa-hover-base: var(--lr-button-hover-base, var(--_lr-agent-action-hover-base, var(--_lr-agent-action-state-fill)));
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: var(--lr-button-size-m, var(--lr-icon-button-size));
    max-inline-size: 100%;
    padding-block: var(--lr-button-padding-block, var(--lr-space-xs));
    padding-inline: var(--lr-button-padding-inline, var(--_lr-agent-action-padding-inline, var(--lr-space-s)));
    border: var(--lr-border-width-thin) solid var(--lr-button-border, var(--lr-color-border));
    border-radius: var(--lr-button-radius, var(--_lr-agent-action-radius, var(--lr-radius-button)));
    background: var(--_lr-agent-action-state-fill);
    color: var(--lr-button-on-fill, var(--lr-color-text));
    font: inherit;
    overflow-wrap: anywhere;
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }
  button[data-agent-action='brand'] {
    --_lr-agent-action-state-fill: var(--_lr-aa-accent);
    border-color: var(--_lr-aa-accent);
    color: var(--lr-button-accent-on-fill, var(--lr-color-on-brand));
  }
  button[data-agent-action='inline'] {
    border: 0;
    border-inline-start: var(--lr-border-width-thin) solid var(--_lr-agent-action-separator-color, var(--lr-color-border));
    border-radius: 0;
  }
  button[data-agent-action='filter'] {
    border-radius: var(--lr-button-radius, var(--lr-radius-pill));
  }
  button[data-agent-action='detail'] {
    --_lr-agent-action-state-fill: var(--lr-button-fill, transparent);
    border-radius: var(--lr-button-radius, var(--lr-radius-xs));
    color: var(--lr-button-on-fill, var(--lr-color-text-quiet));
  }
  button[data-agent-action]:where([aria-pressed='true']) {
    --_lr-agent-action-state-fill: var(--_lr-agent-action-selected-fill, var(--lr-color-brand-quiet));
    border-color: var(--_lr-agent-action-selected-border, var(--_lr-aa-accent));
    color: var(--_lr-agent-action-selected-color, var(--lr-button-on-fill, var(--lr-color-text)));
  }
  button[data-agent-action]:where(:not(:disabled)):hover {
    background: var(--lr-button-hover-bg, ${hoverFill('var(--_lr-aa-hover-base)')});
  }
  button[data-agent-action]:where(:not(:disabled)):active {
    background: var(--lr-button-active-bg, ${activeFill('var(--lr-button-hover-bg, var(--_lr-aa-hover-base))')});
  }
  button[data-agent-action]:focus-visible {
    ${focusRing}
  }
  button[data-agent-action]:disabled {
    ${disabledControl}
  }
  ${forcedColorsInteractiveOutline("button[data-agent-action]:not([data-agent-action='brand'], [aria-pressed='true'], :disabled, [aria-disabled='true'])")}
  ${forcedColorsPart("button[data-agent-action][aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true']))")}
  @media (forced-colors: active) {
    button[data-agent-action='brand']:where(:not(:disabled):not([aria-disabled='true'])),
    button[data-agent-action='brand']:where(:not(:disabled):not([aria-disabled='true'])):hover,
    button[data-agent-action='brand']:where(:not(:disabled):not([aria-disabled='true'])):active {
      forced-color-adjust: none;
      background-color: Highlight;
      border-color: Highlight;
      color: HighlightText;
    }
    button[data-agent-action='brand']:where(:not(:disabled):not([aria-disabled='true'])):hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    button[data-agent-action='brand']:where(:not(:disabled):not([aria-disabled='true'])):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    button[data-agent-action]:disabled,
    button[data-agent-action][aria-disabled='true'] {
      background-color: ButtonFace;
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
    button[data-agent-action][aria-pressed='true']:disabled,
    button[data-agent-action][aria-pressed='true'][aria-disabled='true'] {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`;
