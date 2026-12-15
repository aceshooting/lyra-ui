import { aTimeout, expect, oneEvent, waitUntil } from '@open-wc/testing';
import { mountGantt, root } from '../../../../test/gantt-fixtures.js';

describe('<lr-gantt> zoom and range', () => {
  it('steps the scale with the toolbar and disables the ends', async () => {
    const el = await mountGantt();
    const zoomOut = root(el).querySelector<HTMLButtonElement>('[part="zoom-out-button"]')!;
    const zoomIn = root(el).querySelector<HTMLButtonElement>('[part="zoom-in-button"]')!;
    const change = oneEvent(el, 'lr-scale-change');
    zoomOut.click();
    expect((await change).detail).to.deep.equal({ scale: 'week', previousScale: 'day' });
    expect(el.getAttribute('scale')).to.equal('week');
    el.scale = 'hour';
    await el.updateComplete;
    expect(zoomIn.disabled).to.equal(true);
    el.scale = 'year';
    await el.updateComplete;
    expect(zoomOut.disabled).to.equal(true);
    await expect(el).to.be.accessible();
  });

  it('keeps the instant under the pointer in place for Ctrl+wheel and ignores a plain wheel', async () => {
    const el = await mountGantt();
    const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
    const rect = body.getBoundingClientRect();
    const timescale = root(el).querySelector<HTMLElement>('[part="timescale"]')!.getBoundingClientRect();
    const x = timescale.left + 200;
    const fraction = (x - timescale.left) / timescale.width;
    body.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, clientX: x, clientY: rect.top + 50, bubbles: true, cancelable: true }));
    expect(el.scale).to.equal('day');
    const change = oneEvent(el, 'lr-scale-change');
    body.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, ctrlKey: true, clientX: x, clientY: rect.top + 50, bubbles: true, cancelable: true }));
    expect((await change).detail.scale).to.equal('hour');
    await el.updateComplete;
    await waitUntil(() => root(el).querySelector<HTMLElement>('[part="timescale"]')!.getBoundingClientRect().width > timescale.width * 2);
    const after = root(el).querySelector<HTMLElement>('[part="timescale"]')!.getBoundingClientRect();
    expect(Math.abs(after.left + after.width * fraction - x)).to.be.lessThan(after.width / (14 * 24));
  });

  it('emits lr-range-change once scrolling settles', async () => {
    const el = await mountGantt(undefined, '30rem');
    const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
    const range = oneEvent(el, 'lr-range-change');
    body.scrollLeft = 100;
    const { detail } = await range;
    expect(detail.start).to.be.instanceOf(Date);
    expect(detail.end.getTime()).to.be.greaterThan(detail.start.getTime());
    expect(detail.start.getTime()).to.be.greaterThan(Date.UTC(2026, 2, 1));
    await aTimeout(0);
  });
});
