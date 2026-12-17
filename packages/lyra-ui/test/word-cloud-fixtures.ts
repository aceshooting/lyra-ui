import { fixture, html } from '@open-wc/testing';
import type { LyraWordCloud } from '../src/components/lr-word-cloud.js';

export const WORDS = [
  { text: 'alpha', weight: 10 },
  { text: 'beta', weight: 5 },
  { text: 'gamma', weight: 1 },
];

export function mountWordCloud(): Promise<LyraWordCloud> {
  return fixture<LyraWordCloud>(html`<lr-word-cloud .words=${WORDS}></lr-word-cloud>`);
}

export function svgEl(el: LyraWordCloud): SVGSVGElement {
  return el.shadowRoot!.querySelector<SVGSVGElement>('[part="svg"]')!;
}

export function keydown(el: LyraWordCloud, key: string): void {
  svgEl(el).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true }));
}
