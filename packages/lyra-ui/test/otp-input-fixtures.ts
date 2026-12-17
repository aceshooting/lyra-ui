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

export const segmentOf = (el: Element, index = 0): HTMLElement =>
  requiredItem(segmentsOf(el), index, 'OTP segment');

export const activeIndexOf = (el: Element): number =>
  segmentsOf(el).findIndex((segment) => segment.getAttribute('part')!.split(/\s+/).includes('active'));

/** The glyph a segment actually paints through its `::after`, or `''` when it paints nothing.
 *  Computed style, not stylesheet text — a rule that never matches reads as `''` here. */
export const maskGlyphOf = (segment: HTMLElement): string => {
  const content = getComputedStyle(segment, '::after').content;
  if (content === 'none' || content === 'normal' || content === '') return '';
  return content.replace(/^["']|["']$/g, '');
};
