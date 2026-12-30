import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from '../../lr-lite-chart.js';

let attempt = 0;

it('names one series without constructing a list formatter and joins a second series in the chart locale', async () => {
  // A fresh cache key on every attempt attributes the construction to this chart.
  const locale = `en-US-x-series-${++attempt}`;
  const joined = new Intl.ListFormat(locale, { type: 'conjunction' }).format(['Sales', 'Orders']);
  const descriptor = Object.getOwnPropertyDescriptor(Intl, 'ListFormat')!;
  let constructions = 0;
  const observed = new Proxy(Intl.ListFormat, {
    construct(target, args, newTarget) {
      if (args[0] === locale) constructions++;
      return Reflect.construct(target, args, newTarget) as Intl.ListFormat;
    },
  });
  Object.defineProperty(Intl, 'ListFormat', { ...descriptor, value: observed });
  try {
    const first = { label: 'Sales', data: [1, 2] };
    const chart = await fixture<LyraLiteChart>(html`
      <lr-lite-chart locale=${locale} type="bar" .labels=${['Mon', 'Tue']} .datasets=${[first]}></lr-lite-chart>
    `);
    const name = () => chart.shadowRoot!.querySelector('svg[role="group"]')?.getAttribute('aria-label');
    expect(name()).to.equal('Sales');
    const single = constructions;

    chart.datasets = [first, { label: 'Orders', data: [3, 4] }];
    await chart.updateComplete;
    expect(name()).to.equal(joined);
    expect(constructions, 'the chart uses the observed locale for the pair').to.equal(1);
    expect(single, 'the single series already supplies the entire name').to.equal(0);
  } finally {
    Object.defineProperty(Intl, 'ListFormat', descriptor);
  }
});
