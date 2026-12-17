import { LyraKnownDate } from '../src/components/lr-known-date.js';

export class KnownDateErrorForwardWrapper extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const knownDate = this.ownerDocument.createElement('lr-known-date');
    const errorSlot = this.ownerDocument.createElement('slot');
    errorSlot.name = 'error';
    errorSlot.slot = 'error';
    knownDate.append(errorSlot);
    root.append(knownDate);
  }
}

export function fields(el: LyraKnownDate): HTMLInputElement[] {
  return Array.from(el.shadowRoot!.querySelectorAll('input[part="field-input"]'));
}

export function fieldOrder(el: LyraKnownDate): string[] {
  return fields(el).map((input) => input.dataset['field']!);
}

export function fieldFor(el: LyraKnownDate, name: 'day' | 'month' | 'year'): HTMLInputElement {
  return el.shadowRoot!.querySelector(`input[data-field="${name}"]`) as HTMLInputElement;
}

export function typeInto(input: HTMLInputElement, text: string): void {
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
}
