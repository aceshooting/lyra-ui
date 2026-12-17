import { html } from '@open-wc/testing';
import type { LyraTourStep } from '../src/components/lr-tour.js';

export class TourComposedFocusTarget extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const first = document.createElement('button');
    first.id = 'shadow-target-first';
    first.textContent = 'Shadow first';
    const slot = document.createElement('slot');
    const last = document.createElement('button');
    last.id = 'shadow-target-last';
    last.textContent = 'Shadow last';
    root.append(first, slot, last);
  }
}

export function makeSteps(count: number, overridesFor?: (index: number) => Partial<LyraTourStep>): LyraTourStep[] {
  return Array.from({ length: count }, (_, index) => ({
    stepId: `step-${index}`,
    target: `#tour-target-${index}`,
    heading: `Heading ${index}`,
    content: `Body ${index}`,
    ...(overridesFor ? overridesFor(index) : {}),
  }));
}

export function targetButtons(count: number) {
  return html`${Array.from(
    { length: count },
    (_, index) => html`<button id="tour-target-${index}">target ${index}</button>`,
  )}`;
}

/** Deep-walks shadow roots to describe the truly focused element without ever comparing raw DOM
 *  nodes directly (a failed element-vs-element `expect().to.equal()` can hang the wtr/Playwright
 *  reporter -- compare a descriptive string instead). */
export function focusedDescriptor(): string {
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  if (!active) return '';
  return `${active.tagName}#${active.id}[part=${active.getAttribute('part') ?? ''}]`;
}

export async function waitFor<T>(read: () => T, until: (v: T) => boolean, timeoutMs = 2000): Promise<T> {
  const start = performance.now();
  for (;;) {
    const value = read();
    if (until(value)) return value;
    if (performance.now() - start > timeoutMs) throw new Error(`waitFor timed out after ${timeoutMs}ms`);
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
  }
}

/** Describes an `elementFromPoint()` hit by tag name + id instead of returning the raw node --
 *  same reasoning as `focusedDescriptor()` above (a failed element-vs-element
 *  `expect().to.equal()` can hang the wtr/Playwright reporter via a structuredClone
 *  DataCloneError -- compare a descriptive string instead). */
export function hitDescriptor(el: Element | null): string {
  if (!el) return '(none)';
  return `${el.tagName}#${el.id}`;
}

export function press(target: EventTarget, key: string, extra: KeyboardEventInit = {}): void {
  target.dispatchEvent(
    new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      composed: true,
      cancelable: true,
      ...extra,
    }),
  );
}
