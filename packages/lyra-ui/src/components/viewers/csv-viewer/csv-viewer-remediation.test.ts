import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-csv-viewer.js';
import type { LyraCsvViewer } from '../../lr-csv-viewer.js';

const wide = [Array.from({ length: 60 }, (_, col) => (col === 50 ? 'needle' : `c${col}`)).join(','), Array.from({ length: 60 }, (_, col) => `v${col}`).join(',')].join('\n');

/** Serves one pending response per URL; `settle(url, body | error)` resolves or rejects it. */
function pendingFetch(): { settle(url: string, outcome: string | Error): void; started(url: string): boolean; restore(): void } {
  const original = window.fetch;
  const pending = new Map<string, { resolve(response: Response): void; reject(reason: unknown): void }>();
  window.fetch = ((input: RequestInfo | URL) => new Promise<Response>((resolve, reject) => {
    pending.set(new URL(String(input), location.href).pathname, { resolve, reject });
  })) as typeof window.fetch;
  return {
    settle(url, outcome) {
      const entry = pending.get(url)!;
      if (outcome instanceof Error) entry.reject(outcome);
      else entry.resolve(new Response(outcome));
    },
    started: (url) => pending.has(url),
    restore: () => { window.fetch = original; },
  };
}

describe('lr-csv-viewer input precedence and replay', () => {
  it('fills a definite parent with a populated row list past the max-height cap', async () => {
    const rows = [['Name'], ...Array.from({ length: 100 }, (_, index) => [`Row ${index}`])];
    const stage = await fixture<HTMLElement>(html`<div style="block-size: 600px; display: flex; flex-direction: column">
      <lr-csv-viewer fill max-height="60px" .rows=${rows}></lr-csv-viewer></div>`);
    const el = stage.querySelector<LyraCsvViewer>('lr-csv-viewer')!;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="rows"]') !== null);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!.getBoundingClientRect();
    const sheet = el.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!.getBoundingClientRect();
    expect(sheet.height).to.be.greaterThan(400);
    expect(sheet.bottom).to.be.closeTo(base.bottom, 2);
  });

  it('replays a pending search against the rendered sheet so a header match reveals its column', async () => {
    const network = pendingFetch();
    try {
      const el = await fixture<LyraCsvViewer>(html`<lr-csv-viewer src="/wide.csv"></lr-csv-viewer>`);
      await waitUntil(() => network.started('/wide.csv'));
      expect(await el.search('needle')).to.equal(0);
      network.settle('/wide.csv', wide);
      const sheet = (): HTMLElement | null => el.shadowRoot!.querySelector('[part="sheet"]');
      await waitUntil(() => (sheet()?.scrollLeft ?? 0) > 0, 'the header match column was never revealed');
    } finally { network.restore(); }
  });

  it('retires an in-flight src fetch as soon as rows are assigned', async () => {
    const network = pendingFetch();
    try {
      const el = await fixture<LyraCsvViewer>(html`<lr-csv-viewer src="/slow.csv"></lr-csv-viewer>`);
      await waitUntil(() => network.started('/slow.csv'));
      const errors: unknown[] = [];
      el.addEventListener('lr-render-error', (event) => errors.push(event));
      el.rows = [['Owned'], ['row']];
      network.settle('/slow.csv', new TypeError('stale failure'));
      await waitUntil(() => el.shadowRoot!.querySelector('[role="columnheader"]')?.textContent?.trim() === 'Owned');
      expect(errors.length).to.equal(0);
    } finally { network.restore(); }
  });

  it('neither reloads nor re-announces owned rows when src changes while they take precedence', async () => {
    const el = await fixture<LyraCsvViewer>(html`<lr-csv-viewer .rows=${[['Name'], ['Ada'], ['Grace']]}></lr-csv-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="rows"]') !== null);
    const events: string[] = [];
    for (const type of ['lr-load', 'lr-render-error']) el.addEventListener(type, () => events.push(type));
    el.src = '/ignored.csv';
    await el.updateComplete;
    await el.updateComplete;
    expect(events).to.deep.equal([]);
  });

  it('keeps the active row on its raw row when without-header-row toggles', async () => {
    const el = await fixture<LyraCsvViewer>(html`<lr-csv-viewer .rows=${[['Name'], ['Ada'], ['Grace'], ['needle']]}></lr-csv-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="rows"]') !== null);
    expect(await el.search('needle')).to.equal(1);
    const list = (): { activeItemId: unknown } => el.shadowRoot!.querySelector('[part="rows"]') as unknown as { activeItemId: unknown };
    expect(list().activeItemId).to.equal(2);
    el.withoutHeaderRow = true;
    await el.updateComplete;
    expect(list().activeItemId).to.equal(3);
    el.withoutHeaderRow = false;
    await el.updateComplete;
    expect(list().activeItemId).to.equal(2);
  });

  it('reports a superseded fetch failure for neither a newer src nor its replacement rows', async () => {
    const network = pendingFetch();
    try {
      const el = await fixture<LyraCsvViewer>(html`<lr-csv-viewer src="/first.csv"></lr-csv-viewer>`);
      await waitUntil(() => network.started('/first.csv'));
      const failed = oneEvent(el, 'lr-render-error');
      el.src = '/second.csv';
      network.settle('/first.csv', new TypeError('stale failure'));
      await waitUntil(() => network.started('/second.csv'));
      network.settle('/second.csv', new TypeError('current failure'));
      const { detail } = await failed;
      expect((detail as { error: Error }).error.message).to.equal('current failure');
    } finally { network.restore(); }
  });
});
