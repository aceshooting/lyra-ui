import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-style-panel.js';
import type { LyraStylePanel } from './style-panel.class.js';

const AXES = 'mode look surface density accent';

/** The panel's rendered controls, in DOM order, as their rounded border boxes. */
type ControlName = 'mode' | 'look' | 'surface' | 'density' | 'accent' | 'reset';

function boxes(panel: LyraStylePanel): Partial<Record<ControlName, DOMRect>> {
  const result: Partial<Record<ControlName, DOMRect>> = {};
  for (const node of panel.shadowRoot!.querySelectorAll<HTMLElement>('[part="base"] > [part]')) {
    result[node.getAttribute('part') as ControlName] = node.getBoundingClientRect();
  }
  return result;
}

async function mount(style: string, axes = AXES, dir = 'ltr'): Promise<LyraStylePanel> {
  const holder = await fixture<HTMLElement>(html`<div dir=${dir} style=${style}>
    <lr-style-panel axes=${axes}></lr-style-panel></div>`);
  const panel = holder.querySelector('lr-style-panel')!;
  await panel.updateComplete;
  return panel;
}

describe('<lr-style-panel> panel columns', () => {
  it('keeps one stacked column when the column tokens are unset', async () => {
    const panel = await mount('inline-size: 60rem');
    const base = panel.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const width = base.getBoundingClientRect().width;
    const { mode, look, surface, accent, reset } = boxes(panel);
    for (const box of [mode!, look!, surface!, accent!]) {
      expect(Math.round(box.width)).to.equal(Math.round(width));
    }
    expect(look!.top).to.be.greaterThan(mode!.bottom - 1);
    expect(surface!.top).to.be.greaterThan(look!.bottom - 1);
    // The reset button keeps its own size at the inline start, as before.
    expect(reset!.width).to.be.lessThan(width / 2);
    expect(Math.round(reset!.left)).to.equal(Math.round(base.getBoundingClientRect().left));
  });

  it('lays the axes out in the requested columns with the accent and reset rows spanning them', async () => {
    const panel = await mount('inline-size: 60rem; --lr-style-panel-columns: 2');
    const width = panel.shadowRoot!.querySelector('[part="base"]')!.getBoundingClientRect().width;
    const { mode, look, surface, density, accent, reset } = boxes(panel);
    expect(Math.round(look!.top)).to.equal(Math.round(mode!.top));
    expect(look!.left).to.be.greaterThan(mode!.right - 1);
    expect(mode!.width).to.be.lessThan(width / 2);
    expect(Math.round(density!.top)).to.equal(Math.round(surface!.top));
    expect(surface!.top).to.be.greaterThan(mode!.top);
    expect(Math.round(accent!.width)).to.equal(Math.round(width));
    expect(accent!.top).to.be.greaterThan(density!.top);
    expect(reset!.top).to.be.greaterThan(accent!.bottom - 1);
  });

  it('collapses to one column below the column minimum and honours a custom minimum', async () => {
    const narrow = await mount('inline-size: 20rem; --lr-style-panel-columns: 2');
    const stacked = boxes(narrow);
    expect(stacked.look!.top).to.be.greaterThan(stacked.mode!.bottom - 1);
    expect(Math.round(stacked.look!.left)).to.equal(Math.round(stacked.mode!.left));

    const custom = await mount('inline-size: 20rem; --lr-style-panel-columns: 2; --lr-style-panel-column-min-inline-size: 8rem');
    const paired = boxes(custom);
    expect(Math.round(paired.look!.top)).to.equal(Math.round(paired.mode!.top));
  });

  it('never exceeds the requested count and never overflows a narrow host', async () => {
    const panel = await mount('inline-size: 90rem; --lr-style-panel-columns: 3; --lr-style-panel-column-min-inline-size: 4rem');
    const { mode, look, surface, density } = boxes(panel);
    expect(Math.round(surface!.top)).to.equal(Math.round(mode!.top));
    expect(density!.top).to.be.greaterThan(mode!.top);
    expect(Math.round(density!.left)).to.equal(Math.round(mode!.left));
    expect(look!.left).to.be.greaterThan(mode!.right - 1);

    const tiny = await mount('inline-size: 8rem; --lr-style-panel-columns: 2');
    const base = tiny.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
  });

  it('starts the columns at the inline start in RTL', async () => {
    const panel = await mount('inline-size: 60rem; --lr-style-panel-columns: 2', AXES, 'rtl');
    const { mode, look } = boxes(panel);
    expect(Math.round(look!.top)).to.equal(Math.round(mode!.top));
    expect(mode!.left).to.be.greaterThan(look!.right - 1);
  });

  it('keeps its width in a shrink-to-fit allocation', async () => {
    const holder = await fixture<HTMLElement>(html`<div style="display: grid; place-items: center; inline-size: 60rem">
      <lr-style-panel axes=${AXES} style="--lr-style-panel-columns: 2"></lr-style-panel></div>`);
    const panel = holder.querySelector('lr-style-panel')!;
    await panel.updateComplete;
    const { mode, look } = boxes(panel);
    expect(mode!.width).to.be.greaterThan(0);
    expect(look!.width).to.be.greaterThan(0);
    expect(panel.getBoundingClientRect().width).to.be.at.most(holder.getBoundingClientRect().width + 1);
    await expect(panel).to.be.accessible();
  });
});

it('returns to the default launcher order when the order is removed', async () => {
  const el = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" without-language launcher-order="end mode"></lr-style-panel>`);
  const reference = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" without-language></lr-style-panel>`);
  const order = (panel: LyraStylePanel): string[] => [...panel.shadowRoot!.querySelectorAll('[id$="-trigger"], slot[name="end"]')]
    .map(node => node.id || node.getAttribute('name')!);
  expect(order(el)).not.to.deep.equal(order(reference));
  el.removeAttribute('launcher-order');
  await el.updateComplete;
  expect(order(el)).to.deep.equal(order(reference));
});
