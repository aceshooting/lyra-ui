import { expect, fixture, html } from '@open-wc/testing';
import { ifDefined } from 'lit/directives/if-defined.js';
import '../../lr-segmented.js';
import type { LyraSegmented, LyraSegmentedItem } from '../../lr-segmented.js';

const ITEMS: LyraSegmentedItem[] = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly and then some' },
];

async function mount(attrs: 'wrap' | 'grid', labelBreak?: string, width = 150): Promise<LyraSegmented> {
  const wrap = await fixture<HTMLElement>(html`<div style="inline-size: ${width}px">
    <lr-segmented
      layout=${attrs}
      label-break=${ifDefined(labelBreak)}
      style="--lr-segmented-columns: 3"
      .items=${ITEMS}
      value="weekly"
    ></lr-segmented>
  </div>`);
  const el = wrap.querySelector('lr-segmented') as LyraSegmented;
  await el.updateComplete;
  return el;
}

const segments = (el: LyraSegmented): HTMLElement[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="segment"]')];

/** Width of the segment's longest word on one line, and the room its content box offers. */
function wordFit(segment: HTMLElement): { word: number; room: number } {
  const style = getComputedStyle(segment);
  const probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;overflow-wrap:normal';
  probe.textContent = (segment.textContent ?? '').trim().split(/\s+/).sort((x, y) => y.length - x.length)[0]!;
  segment.appendChild(probe);
  const word = probe.getBoundingClientRect().width;
  probe.remove();
  const room = segment.clientWidth - parseFloat(style.paddingInlineStart) - parseFloat(style.paddingInlineEnd);
  return { word, room };
}
const breaksMidWord = (segment: HTMLElement): boolean => {
  const { word, room } = wordFit(segment);
  return room < word - 1;
};

describe('lr-segmented label-break', () => {
  it('defaults to anywhere and reflects', async () => {
    const el = await mount('grid');
    expect(el.labelBreak).to.equal('anywhere');
    expect(el.getAttribute('label-break')).to.equal('anywhere');
    expect(getComputedStyle(segments(el)[0]!).overflowWrap).to.equal('anywhere');
    el.setAttribute('label-break', 'sideways');
    await el.updateComplete;
    expect([el.labelBreak, el.getAttribute('label-break')]).to.deep.equal(['anywhere', 'anywhere']);
  });

  for (const layout of ['wrap', 'grid'] as const) {
    it(`word keeps whole words in layout=${layout} at a narrow width`, async () => {
      const el = await mount(layout, 'word', 150);
      for (const segment of segments(el)) {
        const style = getComputedStyle(segment);
        expect([style.overflowWrap, style.wordBreak], segment.textContent ?? '').to.deep.equal(['normal', 'normal']);
        expect(breaksMidWord(segment), `${segment.textContent} wrapped mid-word`).to.equal(false);
      }
    });

    it(`anywhere still breaks mid-word in layout=${layout} at a narrow width`, async () => {
      const el = await mount(layout, 'anywhere', layout === 'wrap' ? 50 : 90);
      expect(segments(el).some(breaksMidWord)).to.equal(true);
    });
  }

  it('word still wraps between words', async () => {
    const el = await mount('wrap', 'word', 150);
    const last = segments(el).at(-1)!;
    expect(getComputedStyle(last).whiteSpace).to.equal('normal');
  });

  it('passes axe with word', async () => {
    const el = await mount('grid', 'word', 150);
    expect(segments(el)).to.have.length(3);
    await expect(el).to.be.accessible();
  });

  for (const layout of ['wrap', 'grid'] as const) {
    it(`word keeps the minimum segment width of the token in layout=${layout}`, async () => {
      const el = await mount(layout, 'word', 400);
      el.style.setProperty('--lr-segmented-segment-min-inline-size', '100px');
      el.items = [{ value: 'a', label: 'I' }, { value: 'b', label: 'II' }];
      await el.updateComplete;
      for (const segment of segments(el)) expect(segment.getBoundingClientRect().width).to.be.at.least(99.5);
    });
  }
});
