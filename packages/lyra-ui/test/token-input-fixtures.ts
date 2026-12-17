import type { LyraTokenInput } from '../src/components/lr-token-input.js';

export function tokenLabels(el: LyraTokenInput): HTMLElement[] {
  return Array.from(
    el.shadowRoot!.querySelectorAll('[part~="token-label"]')
  ) as HTMLElement[];
}

export function tokenLabel(el: LyraTokenInput, index: number): HTMLElement {
  const label = tokenLabels(el)[index];
  if (!label) throw new Error(`Missing token label at index ${index}.`);
  return label;
}

export function editor(el: LyraTokenInput): HTMLInputElement | null {
  return el.shadowRoot!.querySelector(
    '[part="token-editor"]'
  ) as HTMLInputElement | null;
}

export function removeButtons(el: LyraTokenInput): HTMLButtonElement[] {
  return Array.from(
    el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="remove"]')
  );
}

export function typeInto(field: HTMLInputElement, next: string): void {
  field.value = next;
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

export function press(target: HTMLElement, key: string): KeyboardEvent {
  // `composed: true` matches a real key event: without it nothing dispatched inside the shadow root
  // could ever reach a document listener, which would make the Escape-containment test vacuous.
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    composed: true,
  });
  target.dispatchEvent(event);
  return event;
}
