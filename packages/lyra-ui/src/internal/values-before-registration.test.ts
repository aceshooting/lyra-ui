import { expect, waitUntil } from '@open-wc/testing';
import { LyraSwatchPicker } from '../components/forms/swatch-picker/swatch-picker.class.js';
import { LyraHeatmap } from '../components/data/heatmap/heatmap.class.js';
import { LyraSequenceStrip } from '../components/data/sequence-strip/sequence-strip.class.js';
import { LyraInput } from '../components/forms/input/input.class.js';

const matrix = { revision: 1, rowCount: 2, columnCount: 2, domain: { min: 0, max: 4 },
  query: (request: object) => [{ ...request, count: 4, validCount: 4, min: 0, max: 4, sum: 4 }],
  getCell: (row: number, col: number) => ({ value: row * 2 + col, rowLabel: `R${row}`, columnLabel: `C${col}` }) };
const sequence = { revision: 1, length: 3, getItem: (index: number) => ({ id: `id-${index}`, categoryId: 'a', label: `Exact ${index}` }),
  findIndex: (id: string) => Number(id.slice(3)),
  summarize: () => [{ startIndex: 0, endIndex: 3, categoryCounts: { a: 3 }, markerCount: 0, enabledCount: 3 }] };

// A parent that loads an inner element on demand sets its properties before the element is registered.
for (const [name, Base, values, shown] of [
  ['picker', LyraSwatchPicker, { mode: 'gemstone', value: 'ruby', items: [{ value: 'ruby', color: '#b33', label: 'Ruby', gemstone: 'ruby' }] },
    (root: ShadowRoot) => !!root.querySelector('[part="swatch-icon"] svg')],
  ['heatmap', LyraHeatmap, { accessibleCells: true, matrixSource: matrix, colorSteps: ['rgb(1, 2, 3)', 'rgb(4, 5, 6)'] },
    (root: ShadowRoot) => root.querySelectorAll('[part="cell"]').length === 4
      && getComputedStyle(root.querySelector('[part="legend"] .bar')!).backgroundImage.includes('rgb(1, 2, 3)')],
  ['strip', LyraSequenceStrip, { source: sequence }, (root: ShadowRoot) => !!root.querySelector('[data-range-start]')],
  ['input', LyraInput, { value: '1234', formatValue: (value: string) => `#${value}` }, (root: ShadowRoot) => root.querySelector('input')?.value === '#1234'],
] as const) {
  it(`uses the values that a ${name} got before its registration`, async () => {
    const tag = `early-value-${name}`;
    const element = Object.assign(document.createElement(tag), values);
    element.style.inlineSize = '320px';
    document.body.append(element);
    customElements.define(tag, class extends (Base as unknown as new () => HTMLElement) {});
    try {
      await waitUntil(() => shown(element.shadowRoot!), `${name} never showed its content`, { timeout: 4000 });
    } finally {
      element.remove();
    }
  });
}
