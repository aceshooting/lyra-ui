import { css, html, type TemplateResult } from 'lit';
import { shadowFocusTarget } from '../../internal/active-element.js';
import { chevronIcon } from '../../internal/icons.js';
import { activeFill, disabledControl, focusRingShorthand, interactiveTransition } from '../../internal/interactive-control.styles.js';

/** Default paired pager buttons that inherit focus when their counterpart disables itself. */
export const PAGER_FOCUS_TWINS: ReadonlyMap<string, string> = new Map([
  ['previous-button', 'next-button'],
  ['next-button', 'previous-button'],
]);

/** Captures the `part` of a focused enabled shadow `<button>` before an update may disable it. */
export function captureFocusedButtonPart(host: HTMLElement): string | null {
  const active = shadowFocusTarget(host);
  return active?.localName === 'button' && !(active as HTMLButtonElement).disabled
    ? active.getAttribute('part')
    : null;
}

/** Moves focus to the paired control when the previously focused shadow button disabled itself. */
export function keepPagerFocus(
  host: HTMLElement,
  focusedPart: string | null,
  twins: ReadonlyMap<string, string> = PAGER_FOCUS_TWINS,
): void {
  const twin = focusedPart === null ? undefined : twins.get(focusedPart);
  const root = host.shadowRoot;
  if (!twin || !root) return;
  if (!root.querySelector<HTMLButtonElement>(`[part="${focusedPart}"]`)?.disabled) return;
  root.querySelector<HTMLButtonElement>(`[part="${twin}"]:not(:disabled)`)?.focus();
}

/** Shared icon pager controls for chapter and slide navigation. */
export function renderViewerPagerButton(
  direction: 'previous' | 'next',
  label: string,
  disabled: boolean,
  onClick: () => void,
): TemplateResult {
  const part = direction === 'previous' ? 'previous-button' : 'next-button';
  const iconPart = direction === 'previous' ? 'previous-icon' : 'next-icon';
  return html`<button part=${part} type="button" aria-label=${label} ?disabled=${disabled} @click=${onClick}>
    <span part=${iconPart} aria-hidden="true">${chevronIcon()}</span>
  </button>`;
}

export const viewerPagerStyles = css`
  [part="previous-button"],
  [part="next-button"] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    /* Keep the full target on the button itself. */
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: var(--lr-icon-button-size);
    padding: 0;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    cursor: pointer;
    ${interactiveTransition}
  }
  [part="previous-button"]:hover:not(:disabled),
  [part="next-button"]:hover:not(:disabled) {
    background: var(--lr-viewer-pager-button-hover-bg, var(--lr-color-brand-quiet));
  }
  [part="previous-button"]:active:not(:disabled),
  [part="next-button"]:active:not(:disabled) {
    background: ${activeFill('var(--lr-viewer-pager-button-hover-bg, var(--lr-color-brand-quiet))')};
  }
  [part="previous-button"]:disabled,
  [part="next-button"]:disabled {
    ${disabledControl}
  }
  [part="previous-button"]:focus-visible,
  [part="next-button"]:focus-visible {
    ${focusRingShorthand}
  }
  [part="previous-icon"],
  [part="next-icon"] {
    display: inline-flex;
  }
  [part="previous-icon"] {
    transform: rotate(180deg);
  }
  :host(:dir(rtl)) [part="previous-icon"] {
    transform: rotate(0deg);
  }
  :host(:dir(rtl)) [part="next-icon"] {
    transform: rotate(180deg);
  }
  @media (prefers-reduced-motion: reduce) {
    [part="previous-button"],
    [part="next-button"] { transition: none; }
  }
`;
