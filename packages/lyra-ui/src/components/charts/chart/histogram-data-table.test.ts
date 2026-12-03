import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import '../../lr-histogram.js';

const samples = [
  { value: 1, category: 'North' },
  { value: 3, category: 'South' },
];

it('keeps the built-in histogram data alternative until a replacement is assigned', async () => {
  const histogram = await fixture<HTMLElementTagNameMap['lr-histogram']>(html`
    <lr-histogram renderer="builtin" bins="2" .samples=${samples}></lr-histogram>
  `);
  const chart = histogram.shadowRoot!.querySelector('lr-lite-chart')!;
  const root = chart.shadowRoot!;
  const generated = () => root.querySelector<HTMLTableElement>('[part="table"]');
  await waitUntil(() => generated() !== null);
  expect(getComputedStyle(generated()!).position).to.equal('absolute');
  expect(root.querySelector('[part="data-table-toggle"]') === null).to.equal(true);

  const replacement = document.createElement('table');
  replacement.slot = 'data-table';
  replacement.createCaption().textContent = 'Histogram observations';
  histogram.append(replacement);
  await waitUntil(() => root.querySelector<HTMLSlotElement>('slot[name="data-table"]')
    ?.assignedElements({ flatten: true }).includes(replacement) === true);
  expect(generated() === null).to.equal(true);
  expect(root.querySelector('[part="data-table"]')?.hasAttribute('data-visually-hidden')).to.equal(true);

  replacement.remove();
  await waitUntil(() => generated() !== null);
  expect(getComputedStyle(generated()!).position).to.equal('absolute');
});

it('exposes the histogram disclosure and table parts with either renderer', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <style>
        lr-histogram::part(data-table-toggle) { border-radius: 17px; }
        lr-histogram::part(data-table) { border-radius: 7px; }
      </style>
      <lr-histogram renderer="builtin" data-table-toggle bins="2" label="Observations" .samples=${samples}>
        <table slot="data-table">
          <caption>Histogram observations</caption>
          <thead><tr><th scope="col">Count</th></tr></thead>
          <tbody><tr><td>2</td></tr></tbody>
        </table>
      </lr-histogram>
    </div>
  `);
  const histogram = wrapper.querySelector('lr-histogram')!;
  for (const renderer of ['builtin', 'chartjs'] as const) {
    histogram.renderer = renderer;
    await histogram.updateComplete;
    const root = renderer === 'builtin'
      ? histogram.shadowRoot!.querySelector('lr-lite-chart')!.shadowRoot!
      : histogram.shadowRoot!;
    await waitUntil(() => root.querySelector('[part="data-table-toggle"]') !== null);
    const toggle = root.querySelector<HTMLButtonElement>('[part="data-table-toggle"]')!;
    const table = root.querySelector<HTMLElement>('[part="data-table"]')!;
    expect(getComputedStyle(toggle).borderTopLeftRadius).to.equal('17px');
    expect(getComputedStyle(table).borderTopLeftRadius).to.equal('7px');
    expect(toggle.getAttribute('aria-controls')).to.equal(table.id);
    expect(toggle.getAttribute('aria-expanded')).to.equal('false');
    expect(root.querySelector('table') === null).to.equal(true);
    toggle.click();
    await waitUntil(() => toggle.getAttribute('aria-expanded') === 'true');
    await expect(histogram).to.be.accessible();
  }
});

it('exposes built-in histogram legend, summary and limit styling on the host', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <style>
      lr-histogram::part(legend), lr-histogram::part(description), lr-histogram::part(limit) { border-radius: 13px; }
    </style>
    <lr-histogram description="A distribution" renderer="builtin" bins="2" .samples=${samples}></lr-histogram>
  </div>`);
  const histogram = wrapper.querySelector('lr-histogram')!;
  const inner = histogram.shadowRoot!.querySelector('lr-lite-chart')!;
  await waitUntil(() => inner.shadowRoot!.querySelector('[part="legend"]') !== null);
  for (const part of ['legend', 'description']) {
    expect(getComputedStyle(inner.shadowRoot!.querySelector(`[part="${part}"]`)!).borderTopLeftRadius).to.equal('13px');
  }
  expectDevWarning(collectionTruncationWarningKey('lr-histogram', 'values'));
  histogram.values = Array.from({ length: 10_001 }, () => 1);
  histogram.samples = null;
  await waitUntil(() => histogram.shadowRoot!.querySelector('[part="limit"]') !== null);
  expect(getComputedStyle(histogram.shadowRoot!.querySelector('[part="limit"]')!).borderTopLeftRadius).to.equal('13px');
});
