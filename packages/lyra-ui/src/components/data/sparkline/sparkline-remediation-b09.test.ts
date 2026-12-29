import { setForcedColors } from '../../../../test/wtr-media.js';
import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-sparkline.js';
import type { LyraSparkline } from '../../lr-sparkline.js';

it('skips line geometry in bar mode and reuses it across label updates', async () => {
  const el = await fixture<LyraSparkline>(html`<lr-sparkline mark="bar" .values=${[1, 5, 2]}></lr-sparkline>`);
  const geometry = () => (el as unknown as { directPathMemo?: { path: string } }).directPathMemo;
  el.label = 'Bars';
  await el.updateComplete;
  expect(geometry() === undefined).to.equal(true);
  el.mark = 'line';
  await el.updateComplete;
  const linear = geometry();
  expect(linear?.path).to.match(/^M\S+ L/);
  el.label = 'Line';
  await el.updateComplete;
  expect(geometry() === linear).to.equal(true);
  el.curve = 'step';
  await el.updateComplete;
  expect(geometry() === linear).to.equal(false);
  expect(el.shadowRoot!.querySelector('[part="line"]')!.getAttribute('d')).to.contain(' H');
});

it('does not clip the first and last points of its own plot', async () => {
  const el = await fixture<LyraSparkline>(html`<lr-sparkline mark="bar" .values=${[1, 5, 2]}></lr-sparkline>`);
  expect(getComputedStyle(el.shadowRoot!.querySelector('svg')!).overflow).to.equal('visible');
});

it('keeps small chart extremes readable in the prepared summary', async () => {
  const data = { kind: 'series', revision: 'one', getPoint: () => { throw new Error('Unexpected source read'); }, series: [{
    id: 's', label: 'Signal', counts: { sourceCount: 1000, validCount: 999, invalidCount: 1 },
    xDomain: { min: 0, max: 100 }, yDomain: { min: 0.0004, max: 0.0009 },
    samples: [0, 10, 90, 100].map((x, i) => ({ x, y: 0.0004 + i * 0.0001, sourceIndex: [0, 100, 900, 999][i]!, breakBefore: i === 0 || i === 2 })),
  }] };
  const el = await fixture<LyraSparkline>(html`<lr-sparkline .preparedData=${data as never}></lr-sparkline>`);
  const name = el.shadowRoot!.querySelector('svg')?.getAttribute('aria-label') ?? '';
  expect(name.includes('0.0004'), name).to.equal(true);
});

it('keeps data paint visible in forced colors', async () => {
  await setForcedColors('active');
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-sparkline fill-style="gradient" .values=${[2, 4, 1]}></lr-sparkline><svg style="forced-color-adjust:none;stroke:Highlight"></svg></div>`);
    const el = wrapper.firstElementChild!;
    const probe = getComputedStyle(wrapper.lastElementChild!);
    const line = getComputedStyle(el.shadowRoot!.querySelector('[part~="line"]')!);
    expect(line.stroke).to.equal(probe.stroke);
  } finally {
    await setForcedColors('none');
  }
});

it('prefers scoped sparkline tokens while preserving the mirrored tokens', async () => {
  const el = await fixture<LyraSparkline>(html`<lr-sparkline fill-style="solid" .values=${[1, 5, 2]}
    style="--line-color:red; --fill-color:green; --line-width:6px; --lr-sparkline-line-color:purple;
      --lr-sparkline-fill-color:orange; --lr-sparkline-line-width:4px"></lr-sparkline>`);
  const line = getComputedStyle(el.shadowRoot!.querySelector('[part~="line"]')!);
  const fill = getComputedStyle(el.shadowRoot!.querySelector('[part~="fill"]')!);
  expect([line.stroke, line.strokeWidth, fill.fill]).to.deep.equal(['rgb(128, 0, 128)', '4px', 'rgb(255, 165, 0)']);
  for (const suffix of ['line-color', 'line-width', 'fill-color']) el.style.removeProperty(`--lr-sparkline-${suffix}`);
  expect([line.stroke, line.strokeWidth, fill.fill]).to.deep.equal(['rgb(255, 0, 0)', '6px', 'rgb(0, 128, 0)']);
});

it('takes the color of a gradient fill from the fill part', async () => {
  const box = await fixture<HTMLElement>(html`<div>
    <style>.a::part(fill) { --lr-sparkline-fill-color: rgb(1, 2, 3); }</style>
    <lr-sparkline class="a" fill-style="gradient" .values=${[2, 4, 1]}></lr-sparkline>
  </div>`);
  const root = box.querySelector('lr-sparkline')!.shadowRoot!;
  const fill = root.querySelector('[part~="fill"]')!;
  // A transparent end color would darken the fade, so only the opacity differs.
  expect([...fill.querySelectorAll('stop')].map((stop) => getComputedStyle(stop).stopColor))
    .to.deep.equal(['rgb(1, 2, 3)', 'rgb(1, 2, 3)']);
  expect(getComputedStyle(fill.querySelector('.gradient-end')!).stopOpacity).to.equal('0');
  expect(fill.querySelector('path')!.getAttribute('fill')).to.equal(`url(#${fill.querySelector('linearGradient')!.id})`);
  // A mask or another effect per sparkline makes a page of them many times slower to draw.
  expect(root.querySelectorAll('mask, [mask], filter').length).to.equal(0);
});

it('paints a gradient fill from the system highlight in forced colors', async () => {
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-sparkline fill-style="gradient" .values=${[2, 4, 1]}></lr-sparkline><svg style="forced-color-adjust:none;stroke:Highlight"></svg></div>`);
    const el = wrapper.firstElementChild!;
    const probe = getComputedStyle(wrapper.lastElementChild!);
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part~="fill"] stop')!).stopColor).to.equal(probe.stroke);
  } finally {
    await setForcedColors('none');
  }
});

it('ignores a whitespace-only host aria-label and tolerates a non-string data write', async () => {
  const el = await fixture<LyraSparkline>(html`<lr-sparkline aria-label="   " label="Revenue" .values=${[1, 2, 3]}></lr-sparkline>`);
  expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal('Revenue');
  (el as unknown as { data: unknown }).data = 42;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part~="line"]')!.getAttribute('d')).to.match(/^M/);
});

it('grows to fit the unavailable message instead of overflowing the inline chart box', async () => {
  const invalid = { kind: 'series', revision: 'bad', getPoint: () => undefined, series: [] };
  const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 20rem"><lr-sparkline .preparedData=${invalid as never}></lr-sparkline></div>`);
  const el = wrapper.firstElementChild as LyraSparkline;
  await el.updateComplete;
  const status = el.shadowRoot!.querySelector<HTMLElement>('[part="status"]')!;
  expect(status.getBoundingClientRect().bottom).to.be.at.most(el.getBoundingClientRect().bottom + 0.5);
});
