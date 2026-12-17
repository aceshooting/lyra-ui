import { fixture, html } from '@open-wc/testing';
import type { LyraColorPicker } from '../src/components/lr-color-picker.js';

export interface WindowWithColorPickerConstructors extends Window {
  AbortSignal: typeof AbortSignal;
  PointerEvent: typeof PointerEvent;
}

export const part = (el: LyraColorPicker, name: string): HTMLElement =>
  el.shadowRoot!.querySelector(`[part~="${name}"]`) as HTMLElement;

export const parts = (el: LyraColorPicker, name: string): HTMLElement[] =>
  Array.from(
    el.shadowRoot!.querySelectorAll(`[part~="${name}"]`)
  ) as HTMLElement[];

export const count = (el: LyraColorPicker, name: string): number =>
  el.shadowRoot!.querySelectorAll(`[part~="${name}"]`).length;

export async function opened(
  markup = html`<lr-color-picker label="Accent"></lr-color-picker>`
): Promise<LyraColorPicker> {
  const el = (await fixture(markup)) as LyraColorPicker;
  el.open = true;
  await el.updateComplete;
  return el;
}

export function press(target: HTMLElement, key: string, shiftKey = false): void {
  target.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      shiftKey,
      bubbles: true,
      composed: true,
    })
  );
  target.dispatchEvent(
    new KeyboardEvent("keyup", { key, shiftKey, bubbles: true, composed: true })
  );
}
