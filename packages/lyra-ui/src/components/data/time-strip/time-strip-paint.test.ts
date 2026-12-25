import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-time-strip.js';
import type { LyraTimeStrip } from './time-strip.class.js';

const kinds = [
  { kind: 'work', label: 'Work', color: 'rgb(231, 221, 244)', edgeColor: 'rgb(77, 42, 109)', height: 0.6 },
  { kind: 'travel', label: 'Travel', color: 'rgb(82, 91, 126)', hatch: { label: 'Estimated', color: 'rgb(255, 255, 255)' } },
];
const segments = [
  { start: 0, end: 15, kind: 'work' },
  { start: 15, end: 30, kind: 'work', shortLabel: '15 min', hatch: { label: 'Overtime', color: 'rgb(156, 0, 66)' } },
  { start: 30, end: 50, kind: 'travel' },
  { start: 50, end: 60, kind: 'travel', hatch: null },
];

async function renderStrip() {
  return fixture<LyraTimeStrip>(html`
    <lr-time-strip max="60" .kinds=${kinds} .segments=${segments}></lr-time-strip>
  `);
}

it('retains the segment fill, height and inset edge beneath the hatch and shows matching swatches', async () => {
  const strip = await renderStrip();
  const [work, overtime, estimated, travel] = strip.shadowRoot!.querySelectorAll<HTMLElement>('[part="segment"]');
  const base = getComputedStyle(work!);
  const overlay = getComputedStyle(overtime!);
  expect(base.backgroundColor).to.equal('rgb(231, 221, 244)');
  expect(base.backgroundImage).to.equal('none');
  expect(overlay.backgroundColor).to.equal(base.backgroundColor);
  expect(overlay.backgroundImage).to.contain('rgb(156, 0, 66)');
  expect(overlay.boxShadow).to.contain('rgb(77, 42, 109)');
  expect(overtime!.getBoundingClientRect().height).to.equal(work!.getBoundingClientRect().height);
  expect(getComputedStyle(estimated!).backgroundImage).to.contain('rgb(255, 255, 255)');
  expect(getComputedStyle(travel!).backgroundImage).to.equal('none');

  const legend = strip.shadowRoot!.querySelector('[part="legend"]')!;
  expect(legend.textContent).to.contain('Overtime');
  expect(legend.textContent).to.contain('Estimated');
  const swatches = Array.from(legend.querySelectorAll('.swatch'), swatch => getComputedStyle(swatch));
  const match = swatches.find(swatch => swatch.backgroundImage === overlay.backgroundImage);
  expect(match?.backgroundColor).to.equal(overlay.backgroundColor);
  expect(match?.boxShadow).to.equal(overlay.boxShadow);
});

it('includes the caller-owned hatch label in the accessible name, tooltip and table', async () => {
  const strip = await renderStrip();
  const [work, overtime] = strip.shadowRoot!.querySelectorAll<HTMLElement>('[part="segment"]');
  expect(work!.getAttribute('aria-label')).not.to.contain('Overtime');
  expect(overtime!.getAttribute('aria-label')).to.match(/15 min.*Work.*Overtime/);
  const table = strip.shadowRoot!.querySelector('[part="table"]')!;
  expect(table.querySelectorAll('th[scope="row"]')[1]?.textContent).to.contain('Overtime');
  await focusByKeyboard(work!);
  await sendKeys({ press: 'ArrowRight' });
  await waitUntil(() => strip.shadowRoot!.querySelector('[role="tooltip"]')?.textContent?.includes('Overtime'));
});

it('updates the legend and paint when callers replace and remove a segment hatch and edge', async () => {
  const strip = await renderStrip();
  strip.segments = [{
    start: 0, end: 15, kind: 'work', edgeColor: 'rgb(35, 83, 111)',
    hatch: { label: 'Provisional', color: 'rgb(75, 120, 166)' },
  }];
  await strip.updateComplete;
  const segment = strip.shadowRoot!.querySelector('[part="segment"]')!;
  const legend = strip.shadowRoot!.querySelector('[part="legend"]')!;
  expect(getComputedStyle(segment).backgroundImage).to.contain('rgb(75, 120, 166)');
  expect(getComputedStyle(segment).boxShadow).to.contain('rgb(35, 83, 111)');
  expect(legend.textContent).to.contain('Provisional');
  strip.segments = [segments[0]!];
  await strip.updateComplete;
  expect(getComputedStyle(segment).backgroundImage).to.equal('none');
  expect(getComputedStyle(segment).boxShadow).to.contain('rgb(77, 42, 109)');
  expect(legend.textContent).not.to.contain('Provisional');
});

it('renders a two-tone hatch over a solid system-color fill in forced colors', async () => {
  await setForcedColors('active');
  try {
    const strip = await renderStrip();
    strip.annotations = [{ start: 30, end: 50, label: 'Break' }];
    await strip.updateComplete;
    const [work, overtime] = strip.shadowRoot!.querySelectorAll<HTMLElement>('[part="segment"]');
    const base = getComputedStyle(work!);
    const overlay = getComputedStyle(overtime!);
    const label = getComputedStyle(overtime!.querySelector('[part="segment-label"]')!);
    const note = getComputedStyle(strip.shadowRoot!.querySelector('[part="annotation-text"]')!);
    expect(note.color).to.equal(label.color);
    expect(note.backgroundColor).to.equal(label.backgroundColor);
    expect(label.color).not.to.equal(label.backgroundColor);
    expect(overlay.backgroundColor).to.equal(base.backgroundColor);
    expect(overlay.backgroundColor).not.to.equal(label.backgroundColor);
    expect(overlay.backgroundImage).to.contain(label.backgroundColor);
    expect(overlay.backgroundImage).to.match(/transparent|rgba\(0, 0, 0, 0\)/);
    const swatches = strip.shadowRoot!.querySelectorAll('.swatch');
    expect(Array.from(swatches).some(swatch => getComputedStyle(swatch).backgroundImage === overlay.backgroundImage)).to.be.true;
  } finally {
    await setForcedColors('none');
  }
});

it('keeps same-style categories distinguishable and matches their forced-colors legend swatches', async () => {
  await setForcedColors('active');
  try {
    const strip = await fixture<LyraTimeStrip>(html`<lr-time-strip max="20"
      .segments=${[{ start: 0, end: 9, kind: 'work' }, { start: 10, end: 20, kind: 'travel' }]}></lr-time-strip>`);
    const patterns = (selector: string) => [...strip.shadowRoot!.querySelectorAll(selector)]
      .map(element => getComputedStyle(element).backgroundImage);
    const marks = patterns('[part="segment"]');
    expect(new Set(marks).size).to.equal(2);
    expect(patterns('.swatch')).to.deep.equal(marks);
  } finally {
    await setForcedColors('none');
  }
});

for (const direction of ['ltr', 'rtl']) {
  it(`insets short labels at inline start and centers them on request in ${direction}`, async () => {
    const strip = await fixture<LyraTimeStrip>(html`<lr-time-strip dir=${direction} max="100"
      .segments=${[{ start: 5, end: 65, kind: 'work', shortLabel: '15 min' },
        { start: 70, end: 74, kind: 'travel', shortLabel: 'Long duration' }]}
      .annotations=${[{ start: 75, end: 100, label: 'Break' }]}></lr-time-strip>`);
    strip.style.inlineSize = '320px';
    strip.style.setProperty('--lr-color-text', 'rgb(246, 246, 246)');
    strip.style.setProperty('--lr-color-surface', 'rgb(24, 24, 24)');
    const [bar, narrow] = strip.shadowRoot!.querySelectorAll<HTMLElement>('[part="segment"]');
    const label = bar!.firstElementChild!;
    const barBox = bar!.getBoundingClientRect();
    const labelBox = label.getBoundingClientRect();
    const startInset = direction === 'ltr' ? labelBox.left - barBox.left : barBox.right - labelBox.right;
    expect(startInset).to.be.greaterThan(0);
    expect(startInset).to.be.lessThan(barBox.width / 4);
    expect(labelBox.height).to.be.lessThan(barBox.height);
    expect(parseFloat(getComputedStyle(label).borderStartStartRadius)).to.be.greaterThan(0);
    strip.style.setProperty('--lr-time-strip-label-justify', 'center');
    const centered = label.getBoundingClientRect();
    expect(centered.left + centered.width / 2).to.be.closeTo(barBox.left + barBox.width / 2, 1);
    expect(narrow!.firstElementChild!.getBoundingClientRect().width).to.be.lessThan(narrow!.getBoundingClientRect().width);
    const annotation = strip.shadowRoot!.querySelector('[part="annotation-text"]');
    expect(annotation?.textContent).to.equal('Break');
    expect(getComputedStyle(label).color).to.equal('rgb(246, 246, 246)');
    expect(getComputedStyle(label).backgroundColor).to.equal('rgb(24, 24, 24)');
    expect(getComputedStyle(annotation!).backgroundColor).to.equal(getComputedStyle(label).backgroundColor);
    expect(getComputedStyle(annotation!).color).to.equal(getComputedStyle(label).color);
  });
}

it('applies segment separator, radius, and min-inline-size tokens while preserving unset defaults', async () => {
  const baseline = await renderStrip();
  const baseSeg = baseline.shadowRoot!.querySelector<HTMLElement>('[part="segment"]')!;
  const baseStyle = getComputedStyle(baseSeg);
  expect(baseStyle.borderTopLeftRadius).to.equal('0px');
  expect(baseStyle.minInlineSize).to.equal('0px');
  expect(baseStyle.borderInlineEndStyle).to.equal('none');

  const themed = await fixture<LyraTimeStrip>(html`
    <lr-time-strip
      max="100"
      style="
        inline-size: 320px;
        --lr-time-strip-segment-separator: 2px solid rgb(12, 34, 56);
        --lr-time-strip-segment-radius: 6px;
        --lr-time-strip-segment-min-inline-size: 10px;
      "
      .kinds=${kinds}
      .segments=${[{ start: 0, end: 1, kind: 'work' }, { start: 1, end: 50, kind: 'travel' }, { start: 60, end: 70, kind: 'work' }]}
    ></lr-time-strip>
  `);
  expect([...themed.shadowRoot!.querySelectorAll('[part="segment"]')].map(part => getComputedStyle(part).borderInlineEndStyle),
    'only between segments that touch').to.deep.equal(['solid', 'none', 'none']);
  const seg = themed.shadowRoot!.querySelector<HTMLElement>('[part="segment"]')!;
  const style = getComputedStyle(seg);
  expect(style.borderInlineEndStyle).to.equal('solid');
  expect(style.borderInlineEndColor).to.equal('rgb(12, 34, 56)');
  expect(style.borderTopLeftRadius).to.equal('6px');
  expect(style.minInlineSize).to.equal('10px');
  expect(seg.getBoundingClientRect().width).to.be.at.least(10);
});

it('frames [part="track"] with Canvas fill and CanvasText border in forced-colors mode', async () => {
  await setForcedColors('active');
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const strip = await renderStrip();
    const track = strip.shadowRoot!.querySelector<HTMLElement>('[part="track"]')!;
    const style = getComputedStyle(track);
    expect(style.borderTopStyle).to.equal('solid');
    expect(Number.parseFloat(style.borderTopWidth)).to.be.greaterThan(0);
    expect(style.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
    expect(style.borderTopColor).to.not.equal(style.backgroundColor);
  } finally {
    await setForcedColors('none');
  }
});
