import { css } from 'lit';
import {
  forcedColorsInteractiveOutline,
  forcedColorsPart,
} from '../../../internal/forced-colors.styles.js';
import { iconActionStyles, outlinedActionStyles } from '../../../internal/icon-action.styles.js';
import {
  activeFill,
  disabledControl,
  focusRing,
  hoverFill,
  iconHitTarget,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';
import { containerHost, limitNote, wrapGuard } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${containerHost}
    min-inline-size: 0;
    max-inline-size: 100%;
    font-size: var(--lr-font-size-md-sm);
    line-height: var(--lr-line-height-normal);
    color: var(--lr-color-text);
  }

  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-comment-thread-gap, var(--lr-space-m));
    min-inline-size: 0;
    max-inline-size: 100%;
    padding: var(--lr-comment-thread-padding, var(--lr-space-m));
    border: var(--lr-border-width-thin) solid var(--lr-comment-thread-border-color, var(--lr-color-border-subtle));
    border-radius: var(--lr-comment-thread-radius, var(--lr-radius-container));
    background: var(--lr-comment-thread-bg, var(--lr-color-surface));
  }

  [part='base']:focus-visible {
    ${focusRing}
  }

  [part='header'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-s);
    min-inline-size: 0;
    padding-block-end: var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }

  [part='header'][hidden],
  .anchor-wrap[hidden],
  .header-actions-wrap[hidden],
  .thread-body[hidden],
  [part='list'][hidden],
  .empty-state[hidden] {
    display: none !important;
  }

  .anchor-wrap {
    flex: 1 1 auto;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }

  .header-controls {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    margin-inline-start: auto;
  }

  .header-actions-wrap {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
  }

  [part='resolved-banner'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-space-s);
    padding: var(--lr-space-s) var(--lr-space-m);
    border: var(--lr-border-width-thin) solid var(--lr-comment-thread-resolved-border-color, var(--lr-color-border-subtle));
    border-radius: var(--lr-radius);
    background: var(--lr-comment-thread-resolved-bg, var(--lr-color-surface-raised));
    color: var(--lr-comment-thread-resolved-color, var(--lr-color-text));
  }

  .resolved-summary {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    font-weight: var(--lr-font-weight-medium);
    overflow-wrap: anywhere;
  }

  .resolved-icon {
    display: inline-flex;
    flex: 0 0 auto;
    color: var(--lr-color-success);
  }

  .resolved-icon svg {
    inline-size: var(--lr-size-1rem);
    block-size: var(--lr-size-1rem);
  }

  .resolved-controls {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    margin-inline-start: auto;
  }

  .thread-body {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-m);
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  [part='list'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-comment-thread-item-gap, var(--lr-space-m));
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  .empty-state {
    min-inline-size: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }

  .empty-fallback {
    margin: 0;
    padding-block: var(--lr-space-s);
  }

  .limit-notice {
    ${limitNote}
    margin: 0;
  }

  [part='comment'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  [part='comment'][data-depth]:not([data-depth='0']) {
    margin-inline-start: calc(
      var(--_lr-comment-depth, 0) * var(--lr-comment-thread-indent, var(--lr-space-l))
    );
    padding-inline-start: var(--lr-space-m);
    border-inline-start: var(--lr-border-width-medium) solid
      var(--lr-comment-thread-rail-color, var(--lr-color-border-subtle));
  }

  [part='comment']:focus-visible {
    ${focusRing}
  }

  .comment-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }

  [part='avatar'] {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: var(--lr-comment-thread-avatar-size, var(--lr-size-1-75rem));
    block-size: var(--lr-comment-thread-avatar-size, var(--lr-size-1-75rem));
    border-radius: var(--lr-radius-pill);
    background: var(--lr-comment-thread-avatar-bg, var(--lr-color-surface-raised));
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    color: var(--lr-comment-thread-avatar-color, var(--lr-color-text));
    font-size: var(--lr-font-size-xs);
    font-weight: var(--lr-font-weight-semibold);
    overflow: hidden;
    user-select: none;
  }

  [part='avatar'] img {
    inline-size: 100%;
    block-size: 100%;
    object-fit: cover;
    display: block;
  }

  [part='author'] {
    font-weight: var(--lr-font-weight-semibold);
    color: var(--lr-color-text);
    ${wrapGuard}
  }

  .author-badge {
    display: inline-flex;
    align-items: center;
    padding: 0 var(--lr-space-xs);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius-pill);
    background: var(--lr-color-surface-raised);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    font-weight: var(--lr-font-weight-medium);
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }

  [part='timestamp'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    white-space: nowrap;
    direction: ltr;
    unicode-bidi: isolate;
  }

  .edited-tag {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
  }

  .reply-context {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    ${wrapGuard}
  }

  [part='body'] {
    white-space: pre-wrap;
    ${wrapGuard}
    color: var(--lr-color-text);
  }

  [part='reactions'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }

  [part='reaction'] {
    --_lr-reaction-bg: var(--lr-comment-thread-reaction-bg, var(--lr-color-surface-raised));
    --_lr-reaction-color: var(--lr-comment-thread-reaction-color, var(--lr-color-text));
    --_lr-reaction-border: var(--lr-comment-thread-reaction-border-color, var(--lr-color-border));
    ${iconHitTarget}
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--lr-space-2xs);
    padding: var(--lr-space-2xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--_lr-reaction-border);
    border-radius: var(--lr-radius-pill);
    background: var(--_lr-reaction-bg);
    color: var(--_lr-reaction-color);
    font: inherit;
    font-size: var(--lr-font-size-xs);
    cursor: pointer;
    ${interactiveTransition}
  }

  [part='reaction']:where([aria-pressed='true']) {
    --_lr-reaction-bg: var(--lr-comment-thread-reaction-reacted-bg, var(--lr-color-brand-quiet));
    --_lr-reaction-color: var(--lr-comment-thread-reaction-reacted-color, var(--lr-color-brand));
    --_lr-reaction-border: var(--lr-comment-thread-reaction-reacted-border-color, var(--lr-color-brand));
  }

  :where([part='reaction']):hover:where(:not(:disabled)) {
    background: var(--lr-comment-thread-reaction-hover-bg, ${hoverFill('var(--_lr-reaction-bg)')});
  }

  :where([part='reaction']):active:where(:not(:disabled)) {
    background: var(
      --lr-comment-thread-reaction-active-bg,
      ${activeFill('var(--lr-comment-thread-reaction-hover-bg, var(--_lr-reaction-bg))')}
    );
  }

  [part='reaction']:focus-visible {
    ${focusRing}
  }

  [part='reaction']:disabled {
    ${disabledControl}
  }

  .reaction-count {
    font-variant-numeric: tabular-nums;
  }

  [part='actions'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }

  ${outlinedActionStyles('.secondary-btn', {
    padding: 'var(--lr-space-2xs) var(--lr-space-s)',
    extra:
      'box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; gap: var(--lr-space-2xs); font-size: var(--lr-font-size-xs); max-inline-size: 100%; white-space: normal; overflow-wrap: anywhere;',
  })}

  .comment-action-btn {
    ${iconHitTarget}
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--lr-space-2xs);
    padding: var(--lr-space-2xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid transparent;
    border-radius: var(--lr-radius);
    background: transparent;
    color: var(--lr-color-text-quiet);
    font: inherit;
    font-size: var(--lr-font-size-xs);
    cursor: pointer;
    ${interactiveTransition}
  }

  .comment-action-btn:hover:not(:disabled) {
    background: var(--lr-color-surface-raised);
    color: var(--lr-color-text);
  }

  .comment-action-btn:active:not(:disabled) {
    background: ${activeFill('var(--lr-color-surface-raised)')};
    color: var(--lr-color-text);
  }

  .comment-action-btn:focus-visible {
    ${focusRing}
  }

  .comment-action-btn:disabled {
    ${disabledControl}
  }

  .comment-action-btn[data-danger]:hover:not(:disabled) {
    background: var(--lr-color-danger-quiet);
    color: var(--lr-color-danger);
  }

  .comment-action-btn[data-danger]:active:not(:disabled) {
    background: ${activeFill('var(--lr-color-danger-quiet)')};
    color: var(--lr-color-danger);
  }

  [part='edit-form'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  .edit-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--lr-space-xs);
  }

  [part='composer'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    max-inline-size: 100%;
    padding-block-start: var(--lr-space-s);
    border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }

  .reply-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-space-xs);
    padding-inline-start: var(--lr-space-s);
    padding-inline-end: var(--lr-space-2xs);
    padding-block: var(--lr-space-2xs);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface-raised);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
  }

  .reply-banner-text {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }

  ${iconActionStyles('.reply-cancel-btn', {
    color: 'var(--lr-color-text-quiet)',
    hoverBackground: 'var(--lr-color-surface)',
    hoverColor: 'var(--lr-color-text)',
    activeBackground: activeFill('var(--lr-icon-button-hover-bg, var(--lr-color-surface))').cssText,
    activeColor: 'var(--lr-icon-button-hover-color, var(--lr-color-text))',
  })}

  .reply-cancel-btn svg {
    inline-size: var(--lr-size-0-875em);
    block-size: var(--lr-size-0-875em);
  }

  [part='composer-input'],
  .edit-input {
    box-sizing: border-box;
    inline-size: 100%;
    min-block-size: var(--lr-size-3-5rem);
    padding: var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-comment-thread-input-border-color, var(--lr-color-border));
    border-radius: var(--lr-radius);
    background: var(--lr-comment-thread-input-bg, var(--lr-color-surface));
    color: var(--lr-comment-thread-input-color, var(--lr-color-text));
    font: inherit;
    line-height: var(--lr-line-height-normal);
    resize: vertical;
    ${interactiveTransition}
  }

  /* no-pressed-state: [part='composer-input'] is a textarea -- pressing it raises the focus ring. */
  :where([part='composer-input'], .edit-input):hover:where(:not(:disabled)) {
    border-color: var(--lr-comment-thread-input-hover-border-color, var(--lr-color-brand));
  }

  [part='composer-input']:focus-visible,
  .edit-input:focus-visible {
    ${focusRing}
  }

  [part='composer-input']:disabled,
  .edit-input:disabled {
    ${disabledControl}
  }

  [part='composer-input']::placeholder,
  .edit-input::placeholder {
    color: var(--lr-color-text-quiet);
  }

  .composer-footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--lr-space-xs);
  }

  [part='submit-button'],
  .primary-btn {
    --_lr-submit-fill: var(--lr-comment-thread-submit-bg, var(--lr-color-brand));
    ${iconHitTarget}
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--lr-space-xs);
    max-inline-size: 100%;
    padding: var(--lr-space-xs) var(--lr-space-m);
    border: var(--lr-border-width-thin) solid var(--lr-comment-thread-submit-border-color, var(--lr-color-border));
    border-radius: var(--lr-radius-button);
    background: var(--_lr-submit-fill);
    color: var(--lr-comment-thread-submit-color, var(--lr-color-on-brand));
    font: inherit;
    font-size: var(--lr-font-size-sm);
    font-weight: var(--lr-font-weight-medium);
    white-space: normal;
    overflow-wrap: anywhere;
    cursor: pointer;
    ${interactiveTransition}
  }

  :where([part='submit-button'], .primary-btn):hover:where(:not(:disabled)) {
    background: var(--lr-comment-thread-submit-hover-bg, ${hoverFill('var(--_lr-submit-fill)')});
  }

  :where([part='submit-button'], .primary-btn):active:where(:not(:disabled)) {
    background: var(
      --lr-comment-thread-submit-active-bg,
      ${activeFill('var(--lr-comment-thread-submit-hover-bg, var(--_lr-submit-fill))')}
    );
  }

  [part='submit-button']:focus-visible,
  .primary-btn:focus-visible {
    ${focusRing}
  }

  [part='submit-button']:disabled,
  .primary-btn:disabled {
    ${disabledControl}
  }

  @container (max-width: 24rem) {
    [part='base'] {
      padding: var(--lr-comment-thread-padding, var(--lr-space-s));
    }

    [part='comment'][data-depth]:not([data-depth='0']) {
      margin-inline-start: calc(
        var(--_lr-comment-depth, 0) * var(--lr-comment-thread-indent, var(--lr-space-s))
      );
      padding-inline-start: var(--lr-space-s);
    }

    [part='resolved-banner'] {
      padding: var(--lr-space-s);
    }
  }

  ${forcedColorsPart(
    "[part='reaction'][aria-pressed='true']:not(:disabled), [part='reaction'][aria-pressed='true']:not(:disabled):is(:hover, :active)",
  )}
  ${forcedColorsInteractiveOutline("[part='reaction']:not([aria-pressed='true']):not(:disabled)")}
  ${forcedColorsPart("[part='submit-button']:not(:disabled):is(:hover, :active):not(:focus-visible), .primary-btn:not(:disabled):is(:hover, :active):not(:focus-visible)")}
  ${forcedColorsInteractiveOutline('.comment-action-btn:not(:disabled)')}

  @media (forced-colors: active) {
    [part='submit-button']:not(:disabled):is(:hover, :active):focus-visible,
    .primary-btn:not(:disabled):is(:hover, :active):focus-visible {
      forced-color-adjust: none;
      background-color: Highlight;
      color: HighlightText;
    }

    [part='reaction']:disabled,
    [part='submit-button']:disabled,
    .primary-btn:disabled,
    .secondary-btn:disabled,
    .comment-action-btn:disabled,
    .reply-cancel-btn:disabled {
      background-color: Canvas;
      color: GrayText;
      border-color: GrayText;
      opacity: 1;
    }

    [part='reaction'][aria-pressed='true']:disabled {
      background-color: Canvas;
      color: GrayText;
      border-color: GrayText;
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }

    [part='comment'][data-depth]:not([data-depth='0']) {
      border-inline-start-color: CanvasText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    [part='reaction'],
    [part='submit-button'],
    [part='composer-input'],
    .edit-input,
    .secondary-btn,
    .primary-btn,
    .comment-action-btn,
    .reply-cancel-btn {
      transition: none;
    }
  }

  :host([data-lr-motion='reduce']) [part='reaction'],
  :host([data-lr-motion='reduce']) [part='submit-button'],
  :host([data-lr-motion='reduce']) [part='composer-input'],
  :host([data-lr-motion='reduce']) .edit-input,
  :host([data-lr-motion='reduce']) .secondary-btn,
  :host([data-lr-motion='reduce']) .primary-btn,
  :host([data-lr-motion='reduce']) .comment-action-btn,
  :host([data-lr-motion='reduce']) .reply-cancel-btn {
    transition: none;
  }
`;
