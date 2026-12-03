import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';

const labels = ['April', 'May', 'June'];
const datasets = [{ label: 'Coast', data: [1, 0, 100] }, { label: 'Valley', data: [2, null, 50] }];

function categories(chart: LyraLiteChart) {
  return [...chart.shadowRoot!.querySelectorAll<SVGGraphicsElement>('[part="category-target"]')];
}

for (const dir of ['ltr', 'rtl']) {
  it(`activates a whole nonempty bar lane by pointer and keyboard in ${dir}`, async () => {
    const selected: unknown[] = [];
    const pointEvents: Event[] = [];
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart dir=${dir} stacked rounded-bars skip-zero
      bar-interaction="category" style="width:340px" bar-slot-width="24" height="8rem"
      .barX=${(index: number) => [48, 96, 182][index]} .labels=${labels} .datasets=${datasets}
      .categoryText=${(label: string, index: number) => `${label}, survey ${index + 1}`}
      .selectedIndices=${[2]} @lr-category-activate=${(e: CustomEvent) => selected.push(e.detail)}
      @lr-point-activate=${(e: Event) => pointEvents.push(e)} @lr-datum-activate=${(e: Event) => pointEvents.push(e)}></lr-lite-chart>`);
    await waitUntil(() => chart.shadowRoot!.querySelectorAll('[part="bar"]').length === 4);
    const targets = categories(chart);
    expect(targets.map(node => node.getAttribute('aria-label'))).to.deep.equal(['April, survey 1', 'June, survey 3']);
    expect(targets.map(node => node.getAttribute('tabindex'))).to.deep.equal(['0', '-1']);
    expect(targets.map(node => node.getAttribute('aria-pressed'))).to.deep.equal(['false', 'true']);
    expect(chart.shadowRoot!.querySelectorAll('svg [role="button"]').length).to.equal(2);
    const first = targets[0]!;
    const last = targets[1]!;
    const segment = first.querySelector('[part="bar"]')!;
    expect(segment.localName).to.equal('path');
    expect(segment.querySelector('title')?.textContent).to.contain('Coast');
    const bounds = first.getBoundingClientRect();
    const paint = segment.getBoundingClientRect();
    expect(paint.top - bounds.top).to.be.greaterThan(30);
    const x = Math.round(paint.left + paint.width / 2);
    try {
      await sendMouse({ type: 'click', position: [x, Math.ceil(bounds.top + 2)] });
      await sendMouse({ type: 'click', position: [x, Math.floor(paint.bottom - 0.1)] });
      await sendMouse({ type: 'click', position: [Math.ceil(bounds.right + 2), Math.ceil(bounds.top + 2)] });
    } finally {
      await resetMouse();
    }
    await focusByKeyboard(first);
    // Category plots are not mirrored under RTL, so ArrowRight reaches the mark on the right.
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => chart.shadowRoot!.activeElement === last);
    await sendKeys({ press: 'Enter' });
    await sendKeys({ press: 'Space' });
    expect(selected).to.deep.equal([0, 0, 2, 2].map(index => ({ index, label: labels[index] })));
    expect(pointEvents.length).to.equal(0);
    expect(chart.selectedIndices).to.deep.equal([2]);
    await expect(chart).to.be.accessible();
  });
}

it('keeps bars individually activatable by default and preserves the focused category when switching modes', async () => {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart layout="scroll" stacked .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
  const bars = [...chart.shadowRoot!.querySelectorAll<SVGGraphicsElement>('[part="bar"][role="button"]')];
  expect(bars.length).to.equal(5);
  expect(categories(chart).length).to.equal(0);
  await focusByKeyboard(bars[4]!);
  chart.setAttribute('bar-interaction', 'category');
  await chart.updateComplete;
  expect(chart.shadowRoot!.activeElement?.getAttribute('aria-label')).to.equal('June');
  chart.removeAttribute('bar-interaction');
  await chart.updateComplete;
  expect(chart.shadowRoot!.activeElement?.getAttribute('data-index')).to.equal('2');
  expect(chart.shadowRoot!.querySelectorAll('[part="bar"][role="button"]').length).to.equal(5);
});

it('retains the sampled data index, accessible values and gaps when visible series change', async () => {
  const values = Array.from({ length: 42 }, (_, index) => index);
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart layout="scroll" bar-interaction="category"
    max-records="12" with-data-table .labels=${values.map(() => '')}
    .categoryText=${() => ' '} .datasets=${[{ label: 'East', data: values }, { label: 'West', data: values }]}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  const targets = categories(chart);
  expect(targets.length).to.be.lessThan(values.length);
  const last = targets.at(-1)!;
  const activations: unknown[] = [];
  chart.addEventListener('lr-category-activate', event => activations.push((event as CustomEvent).detail));
  expect(last.getAttribute('aria-label')).to.equal('42');
  last.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(activations).to.deep.equal([{ index: 41, label: '' }]);
  expect([...root.querySelectorAll('tbody tr:last-child td')].map(cell => cell.textContent)).to.deep.equal(['41', '41']);
  chart.type = 'line';
  await chart.updateComplete;
  expect(categories(chart).length).to.equal(0);
  expect(root.querySelectorAll('[part="point"][role="button"]').length).to.be.greaterThan(0);
  last.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(activations.length).to.equal(1);

  chart.type = 'bar';
  chart.labels = ['North', 'South', 'West'];
  chart.datasets = [{ label: 'Rain', data: [4, null, null] }, { label: 'Snow', data: [null, 1, null] }];
  chart.hiddenDatasets = [0];
  chart.missingCategories = [2];
  await chart.updateComplete;
  expect(categories(chart).map(button => button.getAttribute('aria-label'))).to.deep.equal(['South']);
  await focusByKeyboard(categories(chart)[0]!);
  await sendKeys({ press: 'End' });
  await waitUntil(() => root.activeElement?.getAttribute('part') === 'category-gap');
  await sendKeys({ press: 'Enter' });
  expect(activations.length).to.equal(1);
});
