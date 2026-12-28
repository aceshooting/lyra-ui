import { forcedColorsInteractiveOutline, forcedColorsPart, forcedColorsSelectedOutline } from '../../../internal/forced-colors.styles.js';
import { activeFill, focusRing } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { inlineSizeContainer, limitNote } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
    max-inline-size: 100%;
    ${inlineSizeContainer}
  }

  [part='load-error'] {
    margin: 0;
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }

  [part='base'] {
    display: flex;
    min-inline-size: 0;
    max-inline-size: 100%;
    flex-direction: column;
    gap: var(--lr-space-s);
  }

  [part='heading-row'] {
    display: flex;
    min-inline-size: 0;
    max-inline-size: 100%;
    flex-wrap: wrap;
    gap: var(--lr-space-xs);
    align-items: baseline;
    justify-content: space-between;
  }

  [part='heading'] {
    margin: 0;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    font-size: var(--lr-font-size-lg);
    font-weight: var(--lr-font-weight-semibold);
  }

  [part='count'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  /* no-hover-state: a read-only count that only takes focus by script, once no pending row is left. */
  [part='count']:focus-visible {
    ${focusRing}
  }

  [part='list'] {
    display: flex;
    min-inline-size: 0;
    max-inline-size: 100%;
    flex-direction: column;
    gap: var(--lr-space-2xs);
  }

  [part='request'] {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--lr-space-xs);
    align-items: center;
    inline-size: 100%;
    padding: var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    text-align: start;
    cursor: pointer;
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
  }

  /* A row whose request is no longer pending renders its button disabled; without this an approved
     or denied request stayed pixel-identical to a pending one -- full opacity, hand cursor, full
     hover/press feedback -- and read as still actionable. :disabled rather than [disabled] because
     only the pseudo-class also tracks a <fieldset disabled> cascade; every interactive rule below
     excludes it likewise. Matches lr-chip and lr-button. */
  [part='request']:disabled {
    cursor: not-allowed;
  }

  /* Only the request description recedes; the decision badge is the row's remaining information
     and keeps full strength. */
  [part='request']:disabled [part='request-info'] {
    opacity: var(--lr-opacity-disabled);
  }

  [part='request']:where(:not(:disabled)):hover {
    background: var(--lr-approval-queue-row-hover-bg, var(--lr-color-surface-raised));
  }

  /* Pressed pushes the hovered tint a further --lr-color-mix-active toward --lr-color-mix-partner
     (which follows the text colour), so it reads as a distinctly deeper step than hover in both
     light and dark themes. */
  [part='request']:where(:not(:disabled)):active {
    background: var(--lr-approval-queue-row-active-bg, ${activeFill('var(--lr-approval-queue-row-hover-bg, var(--lr-color-surface-raised))')});
  }

  [part='request']:focus-visible {
    ${focusRing}
  }

  [part='request'][data-selected='true'] {
    border-color: var(--lr-approval-queue-selected-border-color, var(--lr-color-brand));
  }

  [part='request-info'] {
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  [part='tool-name'] {
    display: block;
    unicode-bidi: isolate;
    max-inline-size: 100%;
    font-weight: var(--lr-font-weight-semibold);
    overflow-wrap: anywhere;
  }

  [part='request-id'] {
    display: block;
    direction: ltr;
    text-align: start;
    unicode-bidi: isolate;
    max-inline-size: 100%;
    color: var(--lr-color-text-quiet);
    font-family: var(--lr-font-mono);
    font-size: var(--lr-font-size-xs);
    overflow-wrap: anywhere;
  }

  [part='empty'] {
    color: var(--lr-color-text-quiet);
  }

  [part='limit'] {
    ${limitNote}
  }

  @container ${compactContainerQuery} {
    [part='request'] {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  ${forcedColorsPart('[part="request"][aria-current="true"]:where(:not(:disabled):not([aria-disabled="true"]))')}
  ${forcedColorsInteractiveOutline('[part="request"]:not(:disabled, [aria-disabled="true"], [aria-current="true"])')}
  ${forcedColorsSelectedOutline('[part="request"][aria-current="true"]:not(:disabled, [aria-disabled="true"])')}
  @media (forced-colors: active) {
    [part='request'][aria-current='true']:where(:not(:disabled):not([aria-disabled='true'])) [part='request-id'] {
      color: HighlightText;
    }
    [part='request']:disabled,
    [part='request'][aria-disabled='true'] {
      background: Canvas;
      color: GrayText;
      border-color: GrayText;
      opacity: 1;
    }
    [part='request'][aria-current='true']:is(:disabled, [aria-disabled='true']) {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`;
