import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-graph-legend.js';
import type { LyraGraphLegend } from './graph-legend.class.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';

const labels = (el: LyraGraphLegend): string[] =>
  [...el.shadowRoot!.querySelectorAll('[part="label"]')].map((label) => label.textContent ?? '');

describe('graph-legend hardening', () => {
  it('ignores a type removed from the visible rows during click capture', async () => {
    const east = { id: 'a', label: 'East' };
    const rows = Array.from({ length: 200 }, (_, i) => ({ id: String(i), label: String(i) }));
    for (const replacement of [[{ id: 'b', label: 'West' }], [{ id: 'a', label: ' ' }], [...rows, east]]) {
      const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend .types=${[east]}></lr-graph-legend>`);
      const events: string[] = [];
      el.addEventListener('lr-visibility-change-request', () => events.push('request'));
      el.addEventListener('lr-visibility-change', () => events.push('change'));
      el.addEventListener('click', () => {
        el.types = replacement;
        el.hiddenTypes = [];
      }, { capture: true, once: true });
      el.shadowRoot!.querySelector('button')!.click();
      await el.updateComplete;
      expect(events).to.deep.equal([]);
      expect(el.hiddenTypes).to.deep.equal([]);
      expect(el.shadowRoot!.querySelector('[part="live-region"]')!.textContent).to.equal('');
    }
  });

  it('toggles a surviving id using its current first valid label and visibility', async () => {
    const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend .types=${[{ id: 'a', label: 'East' }]}></lr-graph-legend>`);
    el.strings = { legendTypeShown: 'Showing {label}' };
    el.addEventListener('click', () => {
      el.types = [{ id: 'b', label: 'West' }, { id: 'a', label: ' ' }, { id: 'a', label: 'North' }, { id: 'a', label: 'South' }];
      el.hiddenTypes = ['b', 'a'];
    }, { capture: true, once: true });
    el.shadowRoot!.querySelector('button')!.click();
    await el.updateComplete;
    expect(el.hiddenTypes).to.deep.equal(['b']);
    expect(el.shadowRoot!.querySelector('[part="live-region"]')!.textContent).to.equal('Showing North');
  });

  it('does not toggle a replacement type when a press ends over the new row', async () => {
    const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend .types=${[{ id: 'a', label: 'East' }]}></lr-graph-legend>`);
    const first = el.shadowRoot!.querySelector('button')!;
    let requests = 0;
    el.addEventListener('lr-visibility-change-request', () => requests++);
    try {
      await hoverUntilMatched(first, 'the pointer did not reach East');
      await sendMouse({ type: 'down' });
      await waitUntil(() => first.matches(':active'), 'East was not pressed');
      el.types = [{ id: 'b', label: 'West' }];
      await el.updateComplete;
      await sendMouse({ type: 'up' });
      expect(requests).to.equal(0);
      expect(el.hiddenTypes).to.deep.equal([]);
      el.shadowRoot!.querySelector('button')!.click();
      expect(el.hiddenTypes).to.deep.equal(['b']);
    } finally {
      await resetMouse();
    }
  });

  it('keeps keyboard focus on the same type when the legend reorders', async () => {
    const types = [{ id: 'a', label: 'East' }, { id: 'b', label: 'West' }];
    const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend .types=${types}></lr-graph-legend>`);
    const first = el.shadowRoot!.querySelector('button')!;
    await focusByKeyboard(first);
    el.types = [...types].reverse();
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.textContent?.trim()).to.equal('East');
    expect(el.shadowRoot!.activeElement === first).to.equal(true);
  });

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
