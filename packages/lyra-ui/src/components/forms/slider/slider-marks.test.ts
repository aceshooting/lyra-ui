import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-slider.js';
import type { LyraSlider, LyraSliderMark } from './slider.class.js';

const HOURS: LyraSliderMark[] = Array.from({ length: 13 }, (_unused, index) => ({
  value: index * 2,
  label: `${String(index * 2).padStart(2, '0')}:00`,
}));

async function mount(width: number, dir: 'ltr' | 'rtl' = 'ltr', marks: readonly LyraSliderMark[] = HOURS) {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div dir=${dir} style="inline-size: ${width}px">
      <lr-slider label="Hour" min="0" max="24" .marks=${marks}></lr-slider>
    </div>
  `);
  const el = wrapper.querySelector('lr-slider') as LyraSlider;
  await el.updateComplete;
  return { wrapper, el };
}

const parts = (el: LyraSlider, part: string) => [...el.shadowRoot!.querySelectorAll<HTMLElement>(`[part~="${part}"]`)];
const centre = (node: HTMLElement) => {
  const rect = node.getBoundingClientRect();
  return rect.left + rect.width / 2;
};
const thinned = (el: LyraSlider) => parts(el, 'mark-label-thinned').length;

describe('lr-slider marks', () => {
  it('centres each tick and label on its logical position, mirrored under RTL', async () => {
    for (const dir of ['ltr', 'rtl'] as const) {
      const { el } = await mount(800, dir, [{ value: 0, label: 'Start' }, { value: 6, label: 'Quarter' }, { value: 24 }]);
      const track = el.shadowRoot!.querySelector<HTMLElement>('[part="track"]')!.getBoundingClientRect();
      const [start, quarter, end] = parts(el, 'mark');
      const startEdge = dir === 'ltr' ? track.left : track.right;
      const sign = dir === 'ltr' ? 1 : -1;
      expect(Math.abs(centre(start!) - startEdge), `${dir} start`).to.be.below(1);
      expect(Math.abs(centre(quarter!) - (startEdge + sign * track.width * 0.25)), `${dir} quarter`).to.be.below(1);
      expect(Math.abs(centre(end!) - (startEdge + sign * track.width)), `${dir} end`).to.be.below(1);
      const labels = parts(el, 'mark-label');
      expect(labels.map((label) => label.textContent)).to.deep.equal(['Start', 'Quarter']);
      expect(Math.abs(centre(labels[1]!) - centre(quarter!)), `${dir} label centre`).to.be.below(1);
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!.getBoundingClientRect();
      expect(labels[1]!.getBoundingClientRect().bottom, 'base reserves the label line').to.be.at.most(base.bottom + parseFloat(getComputedStyle(el.shadowRoot!.querySelector('[part~="base"]')!).marginBlockEnd) + 1);
    }
  });

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`contains the endpoint labels and reserves their adjusted space before thinning (${dir})`, async () => {
      const monthMarks = ['September 2025', 'October 2025', 'November 2025'].map((label, value) => ({ value, label }));
      const wrapper = await fixture<HTMLDivElement>(html`
        <div dir=${dir} style="display: grid; grid-template-columns: minmax(0, 1fr); inline-size: 240px; overflow: hidden; font-family: monospace; --lr-slider-mark-label-font-size: 12px; --lr-slider-mark-label-gap: 8px;">
          <lr-slider aria-label="Date range" range min="0" max="2" min-value="0" max-value="2" .marks=${monthMarks}></lr-slider>
        </div>
      `);
      const el = wrapper.querySelector('lr-slider') as LyraSlider;
      await el.updateComplete;
      const [start, middle, end] = parts(el, 'mark-label');
      const bounds = wrapper.getBoundingClientRect();
      for (const label of [start!, end!]) {
        const box = label.getBoundingClientRect();
        expect(box.left, `${label.textContent} clears the left edge`).to.be.at.least(bounds.left - 1);
        expect(box.right, `${label.textContent} clears the right edge`).to.be.at.most(bounds.right + 1);
        expect(getComputedStyle(label).visibility).to.equal('visible');
      }
      expect(middle!.part.contains('mark-label-thinned')).to.be.true;
      const track = parts(el, 'track')[0]!.getBoundingClientRect();
      const [firstTick, middleTick, lastTick] = parts(el, 'mark');
      const [lowerThumb, upperThumb] = parts(el, 'thumb');
      expect(centre(firstTick!)).to.be.closeTo(dir === 'ltr' ? track.left : track.right, 1);
      expect(centre(middleTick!)).to.be.closeTo((track.left + track.right) / 2, 1);
      expect(centre(lastTick!)).to.be.closeTo(dir === 'ltr' ? track.right : track.left, 1);
      expect(centre(lowerThumb!)).to.be.closeTo(centre(firstTick!), 1);
      expect(centre(upperThumb!)).to.be.closeTo(centre(lastTick!), 1);

      wrapper.style.inlineSize = '400px';
      await waitUntil(() => thinned(el) === 0, 'the middle label returns when its rendered box fits');
      expect(centre(middle!)).to.be.closeTo(centre(middleTick!), 1);
      const boxes = [start!, middle!, end!].map((label) => label.getBoundingClientRect()).sort((a, b) => a.left - b.left);
      expect(boxes[1]!.left - boxes[0]!.right).to.be.at.least(8);
      expect(boxes[2]!.left - boxes[1]!.right).to.be.at.least(8);
    });
  }

  it('ellipsizes a label wider than its whole row and keeps the lower endpoint if both cannot fit', async () => {
    const longLabel = 'An unusually long label that cannot fit on a single line at this width';
    const { el } = await mount(80, 'ltr', [{ value: 0, label: longLabel }, { value: 24, label: 'End' }]);
    const [start, end] = parts(el, 'mark-label');
    const bounds = parts(el, 'base')[0]!.getBoundingClientRect();
    expect(start!.getBoundingClientRect().left).to.be.closeTo(bounds.left, 1);
    expect(start!.getBoundingClientRect().right).to.be.closeTo(bounds.right, 1);
    expect(start!.scrollWidth).to.be.above(start!.clientWidth);
    expect(getComputedStyle(start!).textOverflow).to.equal('ellipsis');
    expect(getComputedStyle(start!).visibility).to.equal('visible');
    expect(getComputedStyle(end!).visibility).to.equal('hidden');
    expect(parts(el, 'mark')).to.have.length(2);
  });

  it('fits a long vertical mark label inside the reserved column', async () => {
    for (const dir of ['ltr', 'rtl'] as const) {
      const { el } = await mount(96, dir, [{ value: 12, label: 'Unbroken'.repeat(20) }]);
      el.orientation = 'vertical';
      await el.updateComplete;
      const label = parts(el, 'mark-label')[0]!;
      expect(label.scrollWidth).to.be.above(label.clientWidth);
      expect(getComputedStyle(label).textOverflow).to.equal('ellipsis');
      expect(label.getBoundingClientRect().left).to.be.at.least(el.getBoundingClientRect().left - 1);
      expect(label.getBoundingClientRect().right).to.be.at.most(el.getBoundingClientRect().right + 1);
    }
  });

  it('re-thins when label text grows while the track width stays fixed', async () => {
    const { wrapper, el } = await mount(240, 'ltr', [
      { value: 0, label: 'September 2025' },
      { value: 12, label: 'October 2025' },
      { value: 24, label: 'November 2025' },
    ]);
    wrapper.style.setProperty('--lr-slider-mark-label-font-size', '8px');
    await waitUntil(() => thinned(el) === 0, 'all labels fit at the smaller font size');
    wrapper.style.setProperty('--lr-slider-mark-label-font-size', '14px');
    await waitUntil(() => thinned(el) === 1, 'the font size can make the middle label collide');
    expect(parts(el, 'mark-label-thinned')[0]!.textContent).to.equal('October 2025');
  });

  it('thins overlapping labels at 320px and restores them when the slider widens', async () => {
    const { wrapper, el } = await mount(320);
    const hidden = thinned(el);
    expect(hidden, 'some labels are thinned at 320px').to.be.above(0);
    const visible = parts(el, 'mark-label').filter((label) => !label.part.contains('mark-label-thinned'));
    const rects = visible.map((label) => label.getBoundingClientRect()).sort((a, b) => a.left - b.left);
    for (let index = 1; index < rects.length; index += 1) {
      expect(rects[index]!.left, `label ${index} clears its neighbour`).to.be.at.least(rects[index - 1]!.right);
    }
    expect(getComputedStyle(parts(el, 'mark-label-thinned')[0]!).visibility).to.equal('hidden');
    wrapper.style.inlineSize = '1600px';
    await waitUntil(() => thinned(el) === 0, 'labels return once there is room');
  });

  it('keeps re-thinning labels on resize after the slider is moved', async () => {
    const { wrapper, el } = await mount(1600);
    expect(thinned(el)).to.equal(0);
    el.remove();
    wrapper.append(el);
    await el.updateComplete;
    wrapper.style.inlineSize = '320px';
    await waitUntil(() => thinned(el) > 0, 'a reattached slider thins labels when it narrows');
    wrapper.style.inlineSize = '1600px';
    await waitUntil(() => thinned(el) === 0, 'and restores them when it widens again');
  });

  it('keeps marks decorative and the handle value text authoritative', async () => {
    const { el } = await mount(800);
    el.valueFormatter = (value) => `${value}:00`;
    el.value = 6;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="marks"]')!.getAttribute('aria-hidden')).to.equal('true');
    expect(el.shadowRoot!.querySelector('[part~="thumb"]')!.getAttribute('aria-valuetext')).to.equal('6:00');
    await expect(el).to.be.accessible();
  });

  it('skips out-of-domain and malformed marks, and renders nothing for an empty list', async () => {
    const { el } = await mount(400, 'ltr', [
      { value: -1, label: 'Before' },
      { value: 30, label: 'After' },
      { value: Number.NaN },
      null as unknown as LyraSliderMark,
      { value: 12, label: '   ' },
    ]);
    expect(parts(el, 'mark')).to.have.length(1);
    expect(parts(el, 'mark-label')).to.have.length(0);
    expect(el.shadowRoot!.querySelector('[part~="base"]')!.hasAttribute('data-mark-labels')).to.be.false;
    el.marks = [];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="marks"]') === null).to.be.true;
  });

  it('places labels beside a vertical scale and thins them bottom-up', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="block-size: 120px">
        <lr-slider label="Hour" orientation="vertical" min="0" max="24" .marks=${HOURS}></lr-slider>
      </div>
    `);
    const el = wrapper.querySelector('lr-slider') as LyraSlider;
    await el.updateComplete;
    const [first] = parts(el, 'mark-label');
    const track = el.shadowRoot!.querySelector<HTMLElement>('[part="track"]')!.getBoundingClientRect();
    expect(first!.getBoundingClientRect().left).to.be.above(track.right);
    expect(first!.part.contains('mark-label-thinned'), 'the bottom label stays').to.be.false;
    el.remove();
  });
  it('draws no marks over an empty domain and stops measuring once labels go away', async () => {
    const { el } = await mount(400);
    expect(parts(el, 'mark-label').length).to.be.above(0);
    el.marks = [{ value: 12 }];
    await el.updateComplete;
    expect(parts(el, 'mark-label')).to.have.length(0);
    el.min = 5;
    el.max = 5;
    await el.updateComplete;
    expect(parts(el, 'mark')).to.have.length(0);
  });
});
