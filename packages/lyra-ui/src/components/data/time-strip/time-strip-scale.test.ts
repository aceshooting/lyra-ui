import { expect, fixture, html } from '@open-wc/testing';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';
import '../../lr-time-strip.js';

it('reuses packed rows, formatted positions and closed disclosure across pointer moves', async () => {
  const segments = Array.from({ length: 400 }, (_, index) => ({
    start: index,
    end: index + 2,
    kind: index % 2 ? 'active' : 'idle',
  }));
  let calls = 0;
  const formatter = (position: number) => {
    calls++;
    return `T${position}`;
  };
  const strip = await fixture<HTMLElementTagNameMap['lr-time-strip']>(html`
    <lr-time-strip lane-mode="pack" .max=${segments.length + 2} .segments=${segments}
      .positionFormatter=${formatter}></lr-time-strip>
  `);
  const root = strip.shadowRoot!;
  const rows = [...root.querySelectorAll('[part="segment"]')];
  const table = root.querySelector('[part="table"]');
  const initialCalls = calls;
  const started = performance.now();
  for (const row of rows.slice(0, 24)) {
    row.dispatchEvent(new PointerEvent('pointerenter'));
    await strip.updateComplete;
  }
  recordScaleMeasurement('lr-time-strip', 'packed 400 rows, 24 pointer moves', {
    formatterCalls: calls - initialCalls,
  }, { elapsedMilliseconds: Math.round(performance.now() - started) });
  expect(initialCalls).to.equal(802);
  expect(calls - initialCalls).to.equal(0);
  expect(root.querySelector('[role="tooltip"]')?.textContent).to.contain('T23');
  expect(root.querySelector('[part="table"]') === table).to.equal(true);
  expect(root.querySelector('details')?.open).to.equal(false);

  strip.positionFormatter = value => `Position ${value}`;
  await strip.updateComplete;
  expect(root.querySelector('[role="tooltip"]')?.textContent).to.contain('Position 23');
  expect(table?.textContent).to.contain('Position 23');
});

it('formats auxiliary geometry only when the graph is visible', async () => {
  const values: number[] = [];
  const strip = await fixture<HTMLElementTagNameMap['lr-time-strip']>(html`
    <lr-time-strip .edges=${[{ start: 5, end: 15 }]} .ticks=${[{ value: 10, label: 'Middle' }]}
      .positionFormatter=${(value: number) => { values.push(value); return String(value); }}
    ></lr-time-strip>
  `);
  expect(values).to.deep.equal([0, 100]);
  strip.withEmptyAxis = true;
  await strip.updateComplete;
  expect(values.slice(2)).to.deep.equal([0, 100, 5, 15, 10]);
});
