import { html } from '@open-wc/testing';
import type { LyraSelect } from '../src/components/lr-select.js';

export const basic = () => html`
  <lr-select>
    <lr-option value="a">Apple</lr-option>
    <lr-option value="b">Banana</lr-option>
    <lr-option value="c">Cherry</lr-option>
  </lr-select>
`;

export function requiredItem<T>(
  items: ArrayLike<T>,
  index: number,
  description: string
): T {
  const item = items[index];
  if (item === undefined) {
    throw new Error(`Expected ${description} at index ${index}.`);
  }
  return item;
}

export function trigger(el: LyraSelect): HTMLButtonElement {
  return el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
}

export function rows(el: LyraSelect): NodeListOf<HTMLElement> {
  return el.shadowRoot!.querySelectorAll('[part="option"]');
}

export const multi = () => html`
  <lr-select multiple>
    <lr-option value="a">Apple</lr-option>
    <lr-option value="b">Banana</lr-option>
    <lr-option value="c">Cherry</lr-option>
  </lr-select>
`;

/** Every rendered tag, including the "+N" overflow chip (which carries both part names). */
export function tags(el: LyraSelect): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll('[part~="tag"]')] as HTMLElement[];
}

export function overflowTag(el: LyraSelect): HTMLElement | null {
  return el.shadowRoot!.querySelector('[part~="tag-overflow"]');
}

export function clearButton(el: LyraSelect): HTMLButtonElement | null {
  return el.shadowRoot!.querySelector('[part="clear-button"]');
}
