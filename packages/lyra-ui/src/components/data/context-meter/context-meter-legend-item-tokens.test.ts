import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-context-meter.js';
import type { ContextMeterSegment, LyraContextMeter } from '../../lr-context-meter.js';

const SEGMENTS: ContextMeterSegment[] = [
  { label: 'Received', value: 2000, tone: 'neutral' },
  { label: 'Reviewing', value: 5000, tone: 'brand' },
];

const items = (el: LyraContextMeter): HTMLElement[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="legend-item"]')];

async function make(style: string): Promise<LyraContextMeter> {
  return fixture<LyraContextMeter>(html`<lr-context-meter with-legend .segments=${SEGMENTS} .total=${10000} style=${style}></lr-context-meter>`);
}

describe('lr-context-meter legend item tokens', () => {
  it('themes padding and radius of a static legend row, defaulting to none', async () => {
    const plain = await make('');
    expect(getComputedStyle(items(plain)[0]!).paddingLeft).to.equal('0px');
    const el = await make('--lr-context-meter-legend-item-padding: 3px 11px; --lr-context-meter-legend-item-radius: 9px');
    const item = getComputedStyle(items(el)[0]!);
    expect(item.paddingLeft).to.equal('11px');
    expect(item.paddingTop).to.equal('3px');
    expect(item.borderTopLeftRadius).to.equal('9px');
  });

  it('paints a selected interactive row from the selected tokens without disturbing unselected rows', async () => {
    const el = await make('--lr-context-meter-legend-item-selected-background: rgb(1, 2, 3); --lr-context-meter-legend-item-selected-color: rgb(4, 5, 6); --lr-context-meter-legend-item-padding: 5px');
    el.interactive = true;
    el.selectedIndices = [1];
    await el.updateComplete;
    const [off, on] = items(el).map((node) => getComputedStyle(node));
    expect(on!.backgroundImage).to.contain('rgb(1, 2, 3)');
    expect(on!.color).to.equal('rgb(4, 5, 6)');
    expect(on!.paddingLeft).to.equal('5px');
    expect(off!.backgroundImage).to.equal('none');
    expect(off!.color).to.not.equal('rgb(4, 5, 6)');
  });

  it('keeps an unset selected row looking as before', async () => {
    const el = await make('');
    el.interactive = true;
    el.selectedIndices = [1];
    await el.updateComplete;
    const on = getComputedStyle(items(el)[1]!);
    expect(on.backgroundImage).to.equal('none');
    expect(on.paddingLeft).to.not.equal('0px');
  });
});
