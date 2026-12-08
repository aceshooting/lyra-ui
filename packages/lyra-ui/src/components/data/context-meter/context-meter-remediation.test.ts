import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-context-meter.js';
import type { ContextMeterSegment, LyraContextMeter } from '../../lr-context-meter.js';

const CIRCUMFERENCE = 2 * Math.PI * 40;
const arcs = (el: LyraContextMeter): SVGElement[] => [...el.shadowRoot!.querySelectorAll<SVGElement>('circle[part~="segment"]')];
/** The top of a ring arc's geometry box lies on its stroke, where the arc is hit-testable. */
const onStroke = (rect: DOMRect): [number, number] => [rect.left + rect.width / 2, rect.top + 1];

describe('lr-context-meter rendering contracts', () => {
  it('cuts each forced-colours tone pattern to its own arc instead of wrapping the whole ring', async () => {
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const el = await fixture<LyraContextMeter>(html`<lr-context-meter shape="ring" total="100" .segments=${[
        { label: 'Docs', value: 40, tone: 'success' },
        { label: 'Chat', value: 20, tone: 'danger' },
        { label: 'Other', value: 10, tone: 'brand' },
      ]}></lr-context-meter>`);
      const dashes = arcs(el).slice(0, 2).map((arc) => getComputedStyle(arc).strokeDasharray.split(/[\s,]+/).map(parseFloat));
      for (const [index, share] of [0.4, 0.2].entries()) {
        const steps = dashes[index]!;
        const painted = steps.reduce((sum, step, position) => sum + (position % 2 === 0 ? step : 0), 0);
        const period = steps.reduce((sum, step) => sum + step, 0);
        expect(steps.length > 2, `arc ${index} keeps a visible pattern`).to.equal(true);
        expect(Math.abs(period - CIRCUMFERENCE) < 0.01, `arc ${index} repeats once per circle`).to.equal(true);
        expect(painted < share * CIRCUMFERENCE + 0.01, `arc ${index} paints no further than its share`).to.equal(true);
      }
    } finally {
      await setForcedColors('none');
    }
  });

  it('selects nothing, rather than failing to render, for a non-array selectedIndices', async () => {
    const el = await fixture<LyraContextMeter>(html`<lr-context-meter interactive total="100"
      .segments=${[{ label: 'Docs', value: 40 }]}></lr-context-meter>`);
    el.selectedIndices = null as unknown as number[];
    await el.updateComplete;
    el.selectedIndices = {} as unknown as number[];
    await el.updateComplete;
    const band = el.shadowRoot!.querySelector('[part~="segment"]')!;
    expect(band.getAttribute('aria-pressed')).to.equal('false');
    (band as HTMLButtonElement).click();
    expect([...el.selectedIndices]).to.deep.equal([0]);
  });

  it('keeps the hidden breakdown when an interactive capacity meter renders no control', async () => {
    const el = await fixture<LyraContextMeter>(html`<lr-context-meter interactive total="0"
      .segments=${[{ label: 'Docs', value: 40 }, { label: 'Chat', value: 10 }]}></lr-context-meter>`);
    expect(el.shadowRoot!.querySelectorAll('[part~="segment"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="segment-item"]').length).to.equal(2);
    el.total = 100;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="segment-list"]') === null).to.equal(true);
  });

  it('gives only interactive ring arcs pointer affordances', async () => {
    const full: ContextMeterSegment[] = [{ label: 'Docs', value: 100, tone: 'brand' }];
    const passive = await fixture<LyraContextMeter>(html`<lr-context-meter shape="ring" total="100" .segments=${full}></lr-context-meter>`);
    const active = await fixture<LyraContextMeter>(html`<lr-context-meter interactive shape="ring" total="100" .segments=${full}></lr-context-meter>`);
    expect(getComputedStyle(arcs(active)[0]!).cursor).to.equal('pointer');
    expect(getComputedStyle(arcs(passive)[0]!).cursor).to.not.equal('pointer');
    try {
      await hoverUntilMatched(arcs(passive)[0]!, 'the passive arc never registered :hover', onStroke);
      expect(getComputedStyle(arcs(passive)[0]!).opacity).to.equal('1');
      await hoverUntilMatched(arcs(active)[0]!, 'the interactive arc never registered :hover', onStroke);
      expect(getComputedStyle(arcs(active)[0]!).opacity).to.equal('0.8');
    } finally {
      await resetMouse();
    }
  });

  it('mixes a selected legend row hover from its own fill and keeps its selected text colour', async () => {
    const el = await fixture<LyraContextMeter>(html`<lr-context-meter interactive with-legend total="100"
      style="--lr-context-meter-legend-item-selected-bg: rgb(20, 30, 120); --lr-context-meter-legend-item-selected-color: rgb(250, 250, 250)"
      .selectedIndices=${[0]} .segments=${[{ label: 'Docs', value: 40 }, { label: 'Chat', value: 10 }]}></lr-context-meter>`);
    const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="legend-item-selected"]')!;
    const resting = getComputedStyle(row).backgroundImage;
    try {
      await hoverUntilMatched(row, 'the selected legend row never registered :hover');
      await waitUntil(
        () => getComputedStyle(row).color === 'rgb(250, 250, 250)' && getComputedStyle(row).backgroundImage !== resting,
        'the hovered selected row lost its text colour or kept its resting fill',
      );
      expect(getComputedStyle(row).backgroundImage).to.contain('gradient');
    } finally {
      await resetMouse();
    }
  });
});
