import { activeFill, disabledControl, focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { formControlRequiredMarker } from '../../../internal/form-control.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles: CSSResultGroup = [css`
  :host {
    ${blockHost}
  }
  [part='load-error'] {
    margin: 0;
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
  :host(:disabled) [part='base'] {
    color: var(--lr-color-text-quiet);
  }
  :host(:disabled) [part='field'] {
    cursor: not-allowed;
  }
  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-l);
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part='field'] {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part='label'] {
    display: block;
    font-size: var(--lr-font-size-md-sm);
    font-weight: var(--lr-font-weight-semibold);
  }
  /* The shared required marker (internal/form-control.styles.ts). The one component where
     "required" is per FIELD, not per host, which is why that sheet carries a second selector on
     [part="field"][data-required] beside the usual :host([required]). Boolean, enum and
     number/integer labels belong to their nested <lr-select>/<lr-number-input>. */
  `, formControlRequiredMarker, css`
  /* Keep a required parent fieldset's data-required attribute from painting markers on optional
     descendant fields inside it. */
  [part='field']:not([data-required]) > [part='label']::after,
  [part='field']:not([data-required]) > fieldset > [part='label']::after {
    content: none;
  }

  [part='field'] > lr-select,
  [part='field'] > lr-number-input,
  [part='field'] > input.control {
    inline-size: 100%;
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  input.control {
    min-block-size: var(--lr-form-control-height);
    padding: var(--lr-form-control-padding-block) var(--lr-form-control-padding-inline);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-form-control-radius);
    background: var(--lr-color-surface);
    color: inherit;
    font: inherit;
    font-size: var(--lr-form-control-font-size);
    ${interactiveTransition}
  }
  input.control:focus-visible {
    ${focusRing}
  }
  /* A read-only (const) field is not editable, so it keeps its resting edge under the pointer. */
  input.control:where(:hover):where(:not(:disabled, [readonly])) {
    border-color: var(--lr-tool-param-form-control-hover-border-color, var(--lr-color-brand));
  }
  input.control[aria-invalid='true'] {
    border-color: var(--lr-tool-param-form-invalid-border-color, var(--lr-color-danger));
  }
  input.control:disabled {
    ${disabledControl}
  }

  [part='description'] {
    margin: 0;
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text-quiet);
  }
  [part='label'],
  [part='description'],
  [part='error'],
  [part='unsupported'],
  [part='empty'] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
  [part='error'] {
    margin: 0;
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-danger);
  }
  /* no-hover-state: a missing-property error takes focus only by script, when a submit attempt
     reveals it; it is read-only text, not a pointer target. */
  [part='error']:focus-visible {
    ${focusRing}
  }
  .unsupported {
    margin: 0;
    font-size: var(--lr-font-size-sm);
    font-style: italic;
    color: var(--lr-color-text-quiet);
  }
  [part='empty'] {
    margin: 0;
    font-size: var(--lr-font-size-md-sm);
    color: var(--lr-color-text-quiet);
  }
  [part='group'],
  [part='array'] {
    inline-size: 100%;
    min-inline-size: 0;
    max-inline-size: 100%;
    margin: 0;
    padding: var(--lr-space-m);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-m);
  }
  [part='group'][aria-invalid='true'],
  [part='array'][aria-invalid='true'] {
    border-color: var(--lr-tool-param-form-invalid-border-color, var(--lr-color-danger));
  }
  [part='group'] > legend[part='label'],
  [part='array'] > legend[part='label'] {
    padding-inline: var(--lr-space-xs);
  }
  [part='array-item'] {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--lr-space-s);
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  .array-item-content {
    flex: 1 1 var(--lr-size-12rem);
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part='array-add'],
  [part='array-remove'] {
    ${iconHitTarget}
    align-self: flex-start;
    max-inline-size: 100%;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    font-size: var(--lr-font-size-sm);
    cursor: pointer;
    overflow-wrap: anywhere;
    ${interactiveTransition}
  }
  [part='array-remove'] {
    align-self: flex-end;
  }
  [part='array-add']:where(:hover:not(:disabled)),
  [part='array-remove']:where(:hover:not(:disabled)) {
    background: var(--lr-color-surface-raised);
  }
  [part='array-add']:where(:active:not(:disabled)),
  [part='array-remove']:where(:active:not(:disabled)) {
    background: ${activeFill('var(--lr-color-surface-raised)')};
  }
  [part='array-add']:focus-visible,
  [part='array-remove']:focus-visible {
    ${focusRing}
  }
  [part='array-add']:disabled,
  [part='array-remove']:disabled {
    ${disabledControl}
  }
  @media (forced-colors: active) {
    [part='array-add']:where(:hover:not(:disabled)),
    [part='array-remove']:where(:hover:not(:disabled)),
    [part='array-add']:where(:active:not(:disabled)),
    [part='array-remove']:where(:active:not(:disabled)) {
      border-color: Highlight;
    }
    input.control:disabled,
    [part='array-add']:disabled,
    [part='array-remove']:disabled {
      opacity: 1;
      border-color: GrayText;
      color: GrayText;
    }
  }
`];
