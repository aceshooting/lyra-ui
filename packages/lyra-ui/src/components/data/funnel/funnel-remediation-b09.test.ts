import { setForcedColors } from '../../../../test/wtr-media.js';
import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-funnel.js';
import type { LyraFunnel } from '../../lr-funnel.js';

it('isolates stage numbers from an RTL host', async () => {
  const el = await fixture<LyraFunnel>(html`<lr-funnel dir="rtl" .stages=${[{ label: 'A', value: -5 }, { label: 'B', value: 3 }]}></lr-funnel>`);
  const value = el.shadowRoot!.querySelector<HTMLElement>('[part="stage-value"]')!;
  expect(getComputedStyle(value).unicodeBidi).to.equal('plaintext');
});

it('keeps small nonzero stage values and shares readable', async () => {
  const el = await fixture<LyraFunnel>(html`<lr-funnel .stages=${[{ label: 'Start', value: 1 }, { label: 'End', value: 0.0004 }]}></lr-funnel>`);
  const stage = el.shadowRoot!.querySelectorAll('[part~="stage"]')[1]!;
  expect(stage.querySelector('[part="stage-value"]')?.textContent).to.equal('0.0004');
  expect(stage.querySelector('[part="stage-share"]')?.textContent?.trim()).to.equal('0.04%');
});

it('keeps data paint visible in forced colors', async () => {
  await setForcedColors('active');
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-funnel .stages=${[{ label: 'Start', value: 10 }, { label: 'End', value: 5 }]}></lr-funnel><div style="forced-color-adjust:none;background:Highlight"></div></div>`);
    const el = wrapper.firstElementChild!;
    const probe = getComputedStyle(wrapper.lastElementChild!);
    const bar = getComputedStyle(el.shadowRoot!.querySelector('[part~="bar"]')!);
    expect(bar.backgroundColor).to.equal(probe.backgroundColor);
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="track"]')!).borderTopStyle).to.equal('solid');
  } finally {
    await setForcedColors('none');
  }
});

it('paints colored and overflowing stages with system colors in forced colors', async () => {
  const stages = [{ label: 'Start', value: 10, color: 'rgb(255, 0, 0)' }, { label: 'Re-entry', value: 20 }];
  const normal = await fixture<LyraFunnel>(html`<lr-funnel .stages=${stages}></lr-funnel>`);
  expect(getComputedStyle(normal.shadowRoot!.querySelector('[part~="bar"]')!).backgroundColor).to.equal('rgb(255, 0, 0)');
  await setForcedColors('active');
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const el = await fixture<LyraFunnel>(html`<lr-funnel .stages=${stages}></lr-funnel>`);
    const [colored, overflow] = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="bar"]')].map((bar) => getComputedStyle(bar));
    const track = getComputedStyle(el.shadowRoot!.querySelector('[part="track"]')!);
    expect([colored!.backgroundColor, overflow!.borderInlineEndColor]).to.deep.equal([overflow!.backgroundColor, track.borderTopColor]);
  } finally {
    await setForcedColors('none');
  }
});

it('aligns the comparison line with the host direction, isolates its label and wraps long text', async () => {
  const stages = [{ label: 'A', value: 10 }, { label: 'B', value: 5 }];
  const long = 'x'.repeat(160);
  const el = await fixture<LyraFunnel>(html`<lr-funnel dir="rtl" style="inline-size: 320px" comparison-label="Acme Corp"
    .valueFormatter=${() => long} .stages=${stages} .comparison=${stages}></lr-funnel>`);
  const comparison = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="comparison-value"]')[1]!;
  expect(getComputedStyle(comparison).unicodeBidi).to.not.equal('plaintext');
  expect(comparison.querySelector('bdi')?.textContent).to.equal('Acme Corp');
  expect(comparison.textContent).to.equal('Acme Corp: 50%');
  el.comparisonLabel = long;
  await el.updateComplete;
  for (const name of ['comparison-value', 'stage-value', 'dropoff']) {
    const node = el.shadowRoot!.querySelectorAll<HTMLElement>(`[part="${name}"]`)[0]!;
    expect(node.scrollWidth, name).to.be.at.most(Math.ceil(node.getBoundingClientRect().width) + 1);
    expect(node.getBoundingClientRect().width, name).to.be.at.most(320.5);
  }
});
