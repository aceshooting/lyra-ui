import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';

async function chart(type: 'line' | 'bar' = 'bar') {
  const host = await fixture<LyraLiteChart>(html`<lr-lite-chart type=${type} dir="rtl" with-legend stacked
    .labels=${['Jan', 'Feb']} .datasets=${[{ label: 'Flights', data: [1000, 2000] }, { label: 'Walks', data: [2, 4] }]}>
  </lr-lite-chart>`);
  await waitUntil(() => !!host.shadowRoot!.querySelector('[data-dataset-index]'));
  return host;
}

for (const type of ['bar', 'line'] as const) {
  it(`hides and restores ${type} series with stable indices, colors, and a rescaled value axis`, async () => {
    const el = await chart(type);
    const root = el.shadowRoot!;
    const buttons = root.querySelectorAll<HTMLButtonElement>('button[part~="legend-item"]');
    expect(buttons.length).to.equal(2);
    const mark = () => root.querySelector<SVGGraphicsElement>('[part][data-dataset-index="1"]')!;
    const color = mark().getAttribute('fill');
    const ticks = () => [...root.querySelectorAll('[part="axis-label"]:not([data-full-label])')].map(node => node.textContent!.trim());
    const original = ticks();
    await focusByKeyboard(buttons[0]!);
    const accepted = oneEvent(el, 'lr-legend-visibility-change');
    await sendKeys({ press: 'Enter' });
    const detail = (await accepted).detail;
    expect(detail).to.deep.equal({ datasetIndex: 0, visible: false, hiddenDatasets: [0] });
    expect(Object.isFrozen(detail)).to.equal(true);
    expect(Object.isFrozen(detail.hiddenDatasets)).to.equal(true);
    await el.updateComplete;
    expect(root.activeElement === buttons[0]).to.equal(true);
    expect(buttons[0]!.getAttribute('aria-pressed')).to.equal('false');
    expect(root.querySelectorAll('[part][data-dataset-index="0"]').length).to.equal(0);
    expect(ticks()).not.to.deep.equal(original);
    expect(mark().getAttribute('fill')).to.equal(color);
    await focusByKeyboard(mark() as unknown as HTMLElement);
    const datum = oneEvent(el, 'lr-datum-activate');
    await sendKeys({ press: 'Enter' });
    expect((await datum).detail.datasetIndex).to.equal(1);
    buttons[1]!.click();
    await el.updateComplete;
    expect(root.querySelectorAll('[data-mark-index]').length).to.equal(0);
    expect(root.querySelectorAll('button[part~="legend-item-hidden"]').length).to.equal(2);
    buttons[0]!.click();
    await el.updateComplete;
    expect(root.querySelectorAll('[part][data-dataset-index="0"]').length).to.equal(2);
  });
}

it('sends immutable composed proposals and honors cancellation and synchronous superseding state', async () => {
  const el = await chart();
  const root = el.shadowRoot!;
  const button = root.querySelector<HTMLButtonElement>('button[part~="legend-item"]')!;
  let requests = 0, commits = 0;
  el.addEventListener('lr-legend-visibility-change', () => commits++);
  el.addEventListener('lr-legend-visibility-change-request', ev => {
    requests++;
    expect(ev.composed && ev.bubbles && ev.cancelable).to.equal(true);
    expect(Object.isFrozen(ev.detail.hiddenDatasets)).to.equal(true);
    ev.preventDefault();
  }, { once: true });
  button.click();
  expect(el.hiddenDatasets).to.equal(undefined);
  el.addEventListener('lr-legend-visibility-change-request', () => { el.hiddenDatasets = [1]; }, { once: true });
  button.click();
  await el.updateComplete;
  expect(el.hiddenDatasets).to.deep.equal([1]);
  el.hiddenDatasets = [0, 0, -1, 45];
  await el.updateComplete;
  expect(requests).to.equal(1);
  expect(commits).to.equal(0);
  expect(root.querySelectorAll('[part][data-dataset-index="1"]').length).to.equal(2);
});
