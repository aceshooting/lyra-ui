import { css } from 'lit';
import { forcedColorsInteractiveOutline } from '../../internal/forced-colors.styles.js';
import { activeFillTowardText, focusRing, hoverFillTowardText, iconHitTarget } from '../../internal/interactive-control.styles.js';
import { blockHost } from '../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
  }
  [exportparts] { inline-size: 100%; min-inline-size: 0; }
  :host(:where(:state(user-invalid))) [exportparts]:where(:not([open], :focus-within))::part(trigger),
  :host(:where(:state(user-invalid))) [exportparts]:where(:not([open], :focus-within))::part(combobox) {
    border-color: var(--lr-form-control-invalid-border-color, var(--lr-color-danger));
  }
  [exportparts]::part(display-input), [exportparts]::part(combobox-input),
  [exportparts]::part(option-label), [exportparts]::part(option-sub) { unicode-bidi: isolate; }
  /* The trigger flag lives in this tree; option rows clone theirs into the composed control's
     shadow root, reached through its exported flag part. */
  [part='flag'], [exportparts]::part(flag) { display: inline-flex; align-items: center; flex-shrink: 0; font-size: var(--lr-font-size-lg); line-height: var(--lr-line-height-none); }

  [part='limit'], [part='search-error'] {
    margin: 0;
    padding: var(--lr-space-xs) var(--lr-space-s);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
  /* A failed search is an error, not a neutral limit notice: the danger foreground separates the
     two states, as lr-emoji-picker's load-error does. */
  [part='search-error'] {
    color: var(--lr-color-danger);
  }
  .search-failure {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
  }
  /* Same quiet bordered action as lr-emoji-picker's load-retry. */
  [part='search-retry'] {
    ${iconHitTarget}
    max-inline-size: 100%;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-button);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    overflow-wrap: anywhere;
    cursor: pointer;
    transition: var(--lr-transition-interactive);
  }
  [part='search-retry']:where(:hover:not(:disabled)) {
    background: ${hoverFillTowardText('var(--lr-color-surface)')};
  }
  [part='search-retry']:where(:active:not(:disabled)) {
    background: ${activeFillTowardText('var(--lr-color-surface)')};
  }
  [part='search-retry']:focus-visible {
    ${focusRing}
  }
  [part='search-retry']:where(:disabled) {
    cursor: not-allowed;
    opacity: var(--lr-opacity-disabled);
  }
  ${forcedColorsInteractiveOutline("[part='search-retry']:not(:disabled)")}
  @media (forced-colors: active) {
    [part='search-retry']:where(:disabled) {
      opacity: 1;
      color: GrayText;
      border-color: GrayText;
    }
  }
`;
