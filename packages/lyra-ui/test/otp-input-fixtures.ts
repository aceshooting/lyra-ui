import type { LyraOtpInput } from '../src/components/forms/otp-input/otp-input.class.js';

export const controlOf = (el: Element): HTMLInputElement =>
  el.shadowRoot!.querySelector('[part="control"]') as HTMLInputElement;

export const segmentsOf = (el: Element): HTMLElement[] =>
  [...el.shadowRoot!.querySelectorAll('[part~="segment"]')] as HTMLElement[];

export const requiredItem = <T>(items: ArrayLike<T>, index: number, description: string): T => {
  const item = items[index];
  if (item === undefined) {
    throw new Error(`Expected ${description} at index ${index}.`);
  }
  return item;
};

export const partOf = (el: Element, name: string): HTMLElement =>
  el.shadowRoot!.querySelector(`[part~="${name}"]`) as HTMLElement;

export const key = (el: Element, value: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', {
    key: value,
    bubbles: true,
    composed: true,
    cancelable: true,
    ...init,
  });
  controlOf(el).dispatchEvent(event);
  return event;
};

export const type = async (el: LyraOtpInput, text: string): Promise<void> => {
  const control = controlOf(el);
  control.value = text;
  control.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await el.updateComplete;
};
