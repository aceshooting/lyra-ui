import { css } from 'lit';
import {
  activeFill,
  disabledControl,
  focusRing,
  iconHitTarget,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';

export const timeZonePickerStyles = css`
  :host([trigger-display='compact']) {
    display: inline-block;
    inline-size: auto;
  }

  .compact-expanded {
    display: block;
    inline-size: min(100%, var(--lr-time-zone-picker-expanded-inline-size, var(--lr-size-16rem)));
    max-inline-size: 100%;
    min-inline-size: 0;
  }

  [part='compact-trigger'] {
    display: inline-flex;
    ${iconHitTarget}
    ${iconCentring}
    padding: var(--lr-space-2xs);
    border: var(--lr-border-width-thin) solid
      var(--lr-time-zone-picker-compact-border-color, var(--lr-color-border));
    border-radius: var(--lr-time-zone-picker-compact-radius, var(--lr-form-control-radius, var(--lr-theme-form-control-radius, var(--lr-radius))));
    background: var(--lr-time-zone-picker-compact-bg, var(--lr-color-surface));
    color: var(--lr-time-zone-picker-compact-color, var(--lr-color-text));
    font: inherit;
    cursor: pointer;
    ${interactiveTransition}
  }

  [part='compact-icon'] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: var(--lr-font-size-m);
  }

  [part='compact-trigger']:where(:not(:disabled)):hover {
    background: var(--lr-time-zone-picker-compact-hover-bg, var(--lr-color-brand-quiet));
    border-color: var(
      --lr-time-zone-picker-compact-hover-border-color,
      var(--lr-time-zone-picker-compact-border-color, var(--lr-color-border))
    );
  }

  [part='compact-trigger']:where(:not(:disabled)):active {
    background: var(
      --lr-time-zone-picker-compact-active-bg,
      ${activeFill('var(--lr-time-zone-picker-compact-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }

  [part='compact-trigger']:focus-visible {
    ${focusRing}
  }

  [part='compact-trigger']:disabled {
    ${disabledControl}
  }

  :host(:where(:state(user-invalid))) [part='compact-trigger'] {
    border-color: var(--lr-form-control-invalid-border-color, var(--lr-color-danger));
  }

  ${forcedColorsPart('[part="compact-trigger"]:not(:disabled):is(:hover, :active):not(:focus-visible)')}
  @media (forced-colors: active) {
    [part='compact-trigger']:not(:disabled):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double HighlightText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }
`;
