import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-graph-legend.js';
import type { LyraGraphLegend } from './graph-legend.class.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';

const labels = (el: LyraGraphLegend): string[] =>
  [...el.shadowRoot!.querySelectorAll('[part="label"]')].map((label) => label.textContent ?? '');

describe('graph-legend hardening', () => {
  it('lets a later valid type keep an id an earlier unlabeled entry used', async () => {
    const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend .types=${[
      { id: 'person', label: '   ' },
      { id: 'person', label: 'Person' },
      { id: 'org', label: 7 },
      { id: 'org', label: 'Organization' },
    ] as unknown as LyraNodeTypeStyle[]}></lr-graph-legend>`);
    expect(labels(el)).to.deep.equal(['Person', 'Organization']);
  });

  it('mixes the pressed fill from a custom hover fill', async () => {
    const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend
      style="--lr-graph-legend-item-hover-bg: rgb(200, 0, 0)" .types=${[{ id: 'a', label: 'Alpha' }]}></lr-graph-legend>`);
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('button[part~="item"]')!;
    const probe = document.createElement('span');
    el.shadowRoot!.append(probe);
    probe.style.backgroundColor = 'color-mix(in oklab, rgb(200, 0, 0), var(--lr-color-mix-partner) var(--lr-color-mix-active))';
    const expected = getComputedStyle(probe).backgroundColor;
    probe.remove();
    try {
      await hoverUntilMatched(button, 'pointer did not reach the item');
      await sendMouse({ type: 'down' });
      await waitUntil(() => button.matches(':active'), 'the item is pressed');
      await waitUntil(() => getComputedStyle(button).backgroundColor === expected, `pressed fill ${getComputedStyle(button).backgroundColor} is not ${expected}`, { timeout: 2000 });
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });

  it('outlines a hovered item under forced colors', async () => {
    const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend .types=${[{ id: 'a', label: 'Alpha' }]}></lr-graph-legend>`);
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('button[part~="item"]')!;
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      await hoverUntilMatched(button, 'pointer did not reach the item');
      await waitUntil(() => getComputedStyle(button).outlineStyle === 'solid', 'hover drew no forced-colors outline');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
