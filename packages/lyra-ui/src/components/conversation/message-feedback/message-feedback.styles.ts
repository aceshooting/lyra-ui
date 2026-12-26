import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { iconActionStyles, outlinedActionStyles } from '../../../internal/icon-action.styles.js';
import { activeFill, disabledControl, focusRing, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
    max-inline-size: 100%;
  }
  [part="base"] {
    display: flex;
    flex-direction: column;
  }
  [part="thumbs"] {
    display: flex;
    gap: var(--lr-space-2xs);
  }
  ${iconActionStyles(":where([part='up-button'], [part='down-button'])", {
    color: 'var(--lr-color-text-quiet)',
    hoverBackground: 'var(--lr-color-surface-raised)',
    hoverColor: 'var(--lr-color-text)',
    activeBackground: activeFill('var(--lr-icon-button-hover-bg, var(--lr-color-surface-raised))').cssText,
    activeColor: 'var(--lr-icon-button-hover-color, var(--lr-color-text))',
  })}
  :where([part='up-button'], [part='down-button']) {
    --_lr-icon-button-border-default: var(--lr-border-width-thin) solid transparent;
    --_lr-icon-button-border-hover-default: var(--lr-icon-button-border, var(--_lr-icon-button-border-default));
    --_lr-icon-button-border-active-default: var(--lr-icon-button-hover-border, var(--_lr-icon-button-border-hover-default));
  }
  [part='up-button']:where([aria-pressed='true']) {
    --_lr-thumb-selected-bg: var(--lr-message-feedback-up-active-bg, var(--lr-color-success-quiet));
    --_lr-thumb-selected-color: var(--lr-message-feedback-up-active-color, var(--lr-color-success));
    --_lr-thumb-selected-border: var(--lr-message-feedback-up-active-border-color, var(--lr-color-success));
  }
  [part='down-button']:where([aria-pressed='true']) {
    --_lr-thumb-selected-bg: var(--lr-message-feedback-down-active-bg, var(--lr-color-danger-quiet));
    --_lr-thumb-selected-color: var(--lr-message-feedback-down-active-color, var(--lr-color-danger));
    --_lr-thumb-selected-border: var(--lr-message-feedback-down-active-border-color, var(--lr-color-danger));
  }
  [aria-pressed='true'],
  [aria-pressed='true']:not(:disabled):hover,
  [aria-pressed='true']:not(:disabled):active {
    background: var(--_lr-thumb-selected-bg);
    color: var(--_lr-thumb-selected-color);
    border-color: var(--_lr-thumb-selected-border);
  }
  [aria-pressed='true']:not(:disabled):hover {
    background: var(--lr-icon-button-hover-bg, ${hoverFill('var(--_lr-thumb-selected-bg)')});
  }
  [aria-pressed='true']:not(:disabled):active {
    background: var(--lr-icon-button-active-bg, ${activeFill('var(--_lr-thumb-selected-bg)')});
  }
  ${forcedColorsPart(
    ":is([part='up-button'], [part='down-button'])[aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true'])), :is([part='up-button'], [part='down-button'])[aria-pressed='true']:not(:disabled):is(:hover, :active)"
  )}
  /* A 0fr/1fr grid row animates the disclosure's block size without measuring content;
     min-block-size: 0 on the inner wrapper plus overflow: hidden here stops collapsed content
     leaking through during the transition. A closed panel fills the control but adds nothing to its
     width: a percentage minimum counts as zero while the control is sized to its content. Its width
     goes at the end of the closing transition, so the text is not wrapped anew meanwhile. */
  [part="panel"][hidden] {
    display: none !important;
  }
  [part="panel"] {
    display: grid;
    grid-template-rows: 0fr;
    inline-size: 0;
    min-inline-size: 100%;
    box-sizing: border-box;
    overflow: hidden;
    border: 0 solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    transition: grid-template-rows var(--lr-transition-base),
      border-width var(--lr-transition-base), inline-size var(--lr-duration-base) step-end;
    transition-behavior: allow-discrete;
  }
  [part="panel"]:where([data-open]) {
    margin-block-start: var(--lr-space-xs);
    grid-template-rows: 1fr;
    inline-size: auto;
    transition-property: grid-template-rows, border-width;
    border-width: var(--lr-border-width-thin);
  }
  [part="panel"] .panel-inner {
    overflow: hidden;
    min-block-size: 0;
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    padding: 0 var(--lr-space-m);
    transition: padding-block var(--lr-transition-base);
  }
  [part="panel"]:where([data-open]) .panel-inner {
    padding-block: var(--lr-space-m);
  }
  @media (prefers-reduced-motion: reduce) {
    [part="panel"],
    [part="panel"] .panel-inner {
      transition: none;
    }
  }
  [part="reasons"] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-2xs);
  }
  .reason-description,
  [part="comment-error"] {
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
  .reason-description {
    color: var(--lr-color-text-quiet);
  }
  [part="comment-error"],
  [part="error"] {
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-danger);
    overflow-wrap: anywhere;
  }
  [part="error"] {
    margin-block-start: var(--lr-space-xs);
  }
  .comment-footer {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--lr-space-xs);
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
  }
  .comment-footer[hidden],
  [part="comment-hint"][hidden],
  [part="error"][hidden] {
    display: none;
  }
  [part="comment-hint"] {
    flex: 1 1 auto;
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  [part="comment-count"] {
    margin-inline-start: auto;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  [part="comment"] {
    box-sizing: border-box;
    inline-size: 100%;
    min-block-size: var(--lr-size-2-5rem);
    padding: var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    resize: vertical;
  }
  [part="comment"][aria-invalid='true'] {
    border-color: var(--lr-color-danger);
  }
  [part="comment"]:focus-visible {
    ${focusRing}
  }
  /* no-pressed-state: [part='comment'] is a textarea -- pressing it raises the focus ring, which is
     stronger than any momentary pressed tint and outlasts the mouse button, so a competing
     mousedown flash would only add noise. */
  :where([part="comment"]):hover:where(:not(:disabled)) {
    border-color: var(--lr-message-feedback-comment-hover-border-color, var(--lr-color-brand));
  }
  [part="comment"]::placeholder {
    color: var(--lr-color-text-quiet);
  }
  .panel-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--lr-space-xs);
  }
  ${outlinedActionStyles(":is([part='withdraw-button'], [part='close-button'])", {
    padding: 'var(--lr-space-xs) var(--lr-space-m)',
    extra: 'box-sizing: border-box; max-inline-size: 100%; white-space: normal; overflow-wrap: anywhere;',
  })}
  [part="submit-button"] {
    box-sizing: border-box;
    ${iconHitTarget}
    align-self: flex-end;
    max-inline-size: 100%;
    padding-inline: var(--lr-space-m);
    padding-block: var(--lr-space-xs);
    --_lr-message-feedback-submit-fill: var(--lr-message-feedback-submit-bg, var(--lr-color-brand));
    border: var(--lr-border-width-thin) solid var(--lr-message-feedback-submit-border-color, var(--lr-color-border));
    border-radius: var(--lr-radius);
    background: var(--_lr-message-feedback-submit-fill);
    color: var(--lr-message-feedback-submit-color, var(--lr-color-on-brand));
    font: inherit;
    white-space: normal;
    overflow-wrap: anywhere;
    cursor: pointer;
    ${interactiveTransition}
  }
  /* Hover/press are a background mix, never filter: brightness(). Multiplying every channel
     lightens a dark fill and darkens a light one only by accident, does nothing at all to a pure
     white or pure black brand color, and dims the label with the fill since filter applies to the
     whole subtree. Mixing toward --lr-color-mix-partner, which tracks the text color, always moves
     the way the surface needs and leaves the label alone. */
  /* Gated on :not(:disabled) through the same :where() wrapper the thumb buttons use above: a
     submit button held disabled by the disabled or a long-lived pending state still matches
     :hover, so an ungated rule made the one control the user cannot activate look like the most
     activatable thing on the panel. */
  :where([part="submit-button"]):hover:where(:not(:disabled)) {
    background: var(--lr-message-feedback-submit-hover-bg, ${hoverFill('var(--_lr-message-feedback-submit-fill)')});
  }
  :where([part="submit-button"]):active:where(:not(:disabled)) {
    background: var(--lr-message-feedback-submit-active-bg, ${activeFill('var(--lr-message-feedback-submit-hover-bg, var(--_lr-message-feedback-submit-fill))')});
  }
  /* Matches the thumb buttons' disabled treatment, so every control reads as unavailable from the
     same two signals: dimmed fill and not-allowed cursor. */
  [part="submit-button"]:disabled {
    ${disabledControl}
  }
  [part="comment"]:disabled {
    ${disabledControl}
  }
  [part="submit-button"]:focus-visible {
    ${focusRing}
  }
  ${forcedColorsPart('[part="submit-button"]:not(:disabled):is(:hover, :active):not(:focus-visible)')}
  @media (forced-colors: active) {
    [part="submit-button"]:not(:disabled):is(:hover, :active):focus-visible {
      forced-color-adjust: none;
      background-color: Highlight;
      color: HighlightText;
    }
    :is([part='up-button'], [part='down-button'], [part="submit-button"]):disabled {
      background-color: ButtonFace;
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
    :is([part='up-button'], [part='down-button'])[aria-pressed='true']:disabled {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
  /* 320px baseline needs no extra rule: the panel already stacks in a flex column and the comment
     field is full-width by construction. */
`;
