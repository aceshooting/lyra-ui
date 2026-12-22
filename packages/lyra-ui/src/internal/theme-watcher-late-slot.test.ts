import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { LitElement } from 'lit';
import '../components/lr-line-chart.js';
import '../components/lr-code-block-core.js';
import type { LyraChart } from '../components/charts/chart/chart.class.js';
import { lyraTokenLayerPending } from './document-tokens.js';
import { ThemeWatcher } from './theme-watcher.js';
import { makeHost } from '../../test/theme-watcher-fixtures.js';

/** A parent whose slot exists only once its own first update ran. */
class LateSlotPanel extends LitElement {
  protected override render(): unknown {
    return document.createElement('slot');
  }
}
customElements.define('late-slot-panel', LateSlotPanel);

/** An unslotted light child has no computed styles, so whatever it read then must be read again. */
describe('ThemeWatcher: a host connected before its parent renders a slot', () => {
  // The token layer fills its sheet once its text arrives, and every watcher re-reads the theme for that too.
  before(() => lyraTokenLayerPending());

  for (const { when, hasUpdated, calls: expected } of [
    { when: 'a host that updated before the slot existed', hasUpdated: false, calls: 1 },
    { when: 'a host that had already updated when it moved here', hasUpdated: true, calls: 1 },
  ]) {
    it(`re-reads the theme of ${when}, once per rendering`, async () => {
      const { host, connect, disconnect, updated } = await makeHost();
      Object.assign(host, { hasUpdated });
      const shell = document.createElement('div');
      host.replaceWith(shell);
      const slot = document.createElement('slot');
      const wrapper = shell.attachShadow({ mode: 'open' }).appendChild(document.createElement('div'));
      shell.append(host);
      let calls = 0;
      new ThemeWatcher(host, () => calls++);
      try {
        connect();
        if (!hasUpdated) updated();
        await aTimeout(0);
        expect(calls, 'there are no styles to read yet').to.equal(0);
        wrapper.append(slot);
        await aTimeout(0);
        expect(calls).to.equal(expected);
        updated();
        slot.remove();
        await aTimeout(0);
        updated();
        wrapper.append(slot);
        await aTimeout(0);
        expect(calls, 'updated again while the slot was away').to.equal(expected + 1);
        slot.remove();
        await aTimeout(0);
        wrapper.append(slot);
        await aTimeout(0);
        expect(calls, 'nothing was read while the slot was away').to.equal(expected + 1);
      } finally {
        disconnect();
        shell.remove();
      }
    });
  }

  it('leaves a host alone that first updates once its slot exists', async () => {
    const { host, connect, disconnect, updated } = await makeHost();
    const shell = document.createElement('div');
    host.replaceWith(shell);
    const root = shell.attachShadow({ mode: 'open' });
    shell.append(host);
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    try {
      connect();
      root.append(document.createElement('slot'));
      updated();
      await aTimeout(0);
      expect(calls).to.equal(0);
    } finally {
      disconnect();
      shell.remove();
    }
  });

  it('keeps the theme colors of a chart whose new data arrives while it moves', async () => {
    const stage = await fixture<HTMLElement>(html`
      <div data-lr-theme-scope style="--lr-theme-color-surface-border-subtle: rgb(1, 2, 3); --lr-theme-color-text-quiet: rgb(4, 5, 6)">
        <lr-line-chart .labels=${['A', 'B']} .datasets=${[{ label: 'Revenue', data: [1, 2] }]}></lr-line-chart>
      </div>
    `);
    const chart = stage.querySelector<LyraChart>('lr-line-chart')!;
    const drawn = (): { data: number[] | undefined; grid: unknown; tick: unknown } | undefined => {
      const peer = chart.chart as unknown as {
        data: { datasets: { data: number[] }[] };
        options: { scales: { y: { grid: { color: unknown }; ticks: { color: unknown } } } };
      } | undefined;
      const y = peer?.options.scales.y;
      return peer && y && { data: peer.data.datasets[0]?.data, grid: y.grid.color, tick: y.ticks.color };
    };
    const themed = { grid: 'rgb(1, 2, 3)', tick: 'rgb(4, 5, 6)' };
    await waitUntil(() => drawn() !== undefined, 'first draw', { timeout: 5000 });
    expect(drawn()).to.deep.equal({ data: [1, 2], ...themed });
    // wait-reason: get past the first size report, whose own redraw would hide a stale one.
    await aTimeout(100);

    chart.datasets = [{ label: 'Revenue', data: [3, 4] }];
    const panel = document.createElement('late-slot-panel');
    stage.append(panel);
    panel.append(chart);
    await aTimeout(50);
    await waitUntil(() => drawn()?.data?.[0] === 3 && drawn()?.grid === themed.grid, 'redrawn in the theme colors');
    expect(drawn()).to.deep.equal({ data: [3, 4], ...themed });
  });

  it('keeps a code block dark when it moves', async () => {
    const stage = await fixture<HTMLElement>(html`
      <div data-lr-theme-scope style="--lr-theme-color-text-normal: #f2f2f2; --lr-theme-color-surface-default: #1a1a1a">
        <lr-code-block-core code="a"></lr-code-block-core>
      </div>
    `);
    const block = stage.querySelector('lr-code-block-core')!;
    const dark = (): string | null | undefined =>
      block.shadowRoot!.querySelector('[part="body"]')?.getAttribute('data-dark-theme');
    await waitUntil(() => dark() === 'true', 'dark at first');
    const panel = document.createElement('late-slot-panel');
    stage.append(panel);
    panel.append(block);
    await aTimeout(50);
    await waitUntil(() => dark() === 'true', 'dark after the move');
  });
});
