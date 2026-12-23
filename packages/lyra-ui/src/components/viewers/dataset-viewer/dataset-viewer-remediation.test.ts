import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-dataset-viewer.js';
import type { LyraDatasetViewer } from '../../lr-dataset-viewer.js';

const source = `data:text/csv,${encodeURIComponent(['name,value', ...Array.from({ length: 80 }, (_, index) => `Row ${index},${index}`)].join('\n'))}`;

it('keeps a populated page-mode header at the page scrollport while table rows continue below it', async () => {
  const previous = window.scrollY;
  const stage = await fixture<HTMLDivElement>(html`<div style="padding-block-start:120px;padding-block-end:120vh">
    <lr-dataset-viewer scroll-mode="page" max-height="160px" src=${source}></lr-dataset-viewer>
  </div>`);
  const viewer = stage.querySelector<LyraDatasetViewer>('lr-dataset-viewer')!;
  await waitUntil(() => viewer.shadowRoot!.querySelector('[part="header-row"]') !== null);
  const base = viewer.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const header = viewer.shadowRoot!.querySelector<HTMLElement>('[part="header-row"]')!;
  const table = viewer.shadowRoot!.querySelector<HTMLElement>('[part="table"]')!;
  try {
    const target = base.getBoundingClientRect().top + window.scrollY + 100;
    window.scrollTo({ top: target, behavior: 'instant' });
    await waitUntil(() => Math.abs(window.scrollY - target) < 1);
    expect(table.getBoundingClientRect().bottom).to.be.greaterThan(header.getBoundingClientRect().height);
    expect(header.getBoundingClientRect().top).to.be.closeTo(0, 1);
    expect(parseFloat(getComputedStyle(base).borderTopWidth)).to.be.greaterThan(0);
    expect(parseFloat(getComputedStyle(base).borderTopLeftRadius)).to.be.greaterThan(0);
  } finally {
    window.scrollTo({ top: previous, behavior: 'instant' });
  }
});

it('preserves self-contained default scrolling and its sticky header', async () => {
  const viewer = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer max-height="160px" src=${source}></lr-dataset-viewer>`);
  await waitUntil(() => viewer.shadowRoot!.querySelector('[part="header-row"]') !== null);
  const base = viewer.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const body = viewer.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  const header = viewer.shadowRoot!.querySelector<HTMLElement>('[part="header-row"]')!;
  expect(viewer.scrollMode).to.equal('self');
  expect(getComputedStyle(base).overflowX).to.equal('hidden');
  body.scrollTop = 100;
  await waitUntil(() => body.scrollTop > 0);
  expect(header.getBoundingClientRect().top).to.be.closeTo(body.getBoundingClientRect().top, 1);
});

it('keeps page-mode horizontal overflow visible outside a narrow host', async () => {
  const viewer = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer style="inline-size:200px" scroll-mode="page" src=${source}></lr-dataset-viewer>`);
  await waitUntil(() => viewer.shadowRoot!.querySelector('[part="header-row"]') !== null);
  const base = viewer.shadowRoot!.querySelector('[part="base"]')!.getBoundingClientRect();
  const header = viewer.shadowRoot!.querySelector('[part="header-row"]')!.getBoundingClientRect();
  expect(header.right).to.be.greaterThan(base.right + 10);
  expect(document.elementFromPoint(base.right + 10, header.top + header.height / 2) === viewer).to.equal(true);
});

it('gives a capped, overflowing self-scrolling body a named tab stop only while it overflows', async () => {
  const viewer = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer max-height="120px" src=${source}></lr-dataset-viewer>`);
  await waitUntil(() => viewer.shadowRoot!.querySelector('[part="header-row"]') !== null);
  const body = viewer.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  await waitUntil(() => body.getAttribute('tabindex') === '0', 'overflowing body never became focusable');
  expect([body.getAttribute('role'), body.getAttribute('aria-label')]).to.deep.equal(['region', 'Dataset']);
  viewer.name = 'Sales';
  await viewer.updateComplete;
  // The scroll body keeps its purpose name instead of repeating the dataset region's name.
  expect(body.getAttribute('aria-label')).to.equal('Dataset');
  viewer.maxHeight = '400rem';
  await waitUntil(() => !body.hasAttribute('tabindex'), 'short body kept its tab stop');
  viewer.maxHeight = '120px';
  await waitUntil(() => body.getAttribute('tabindex') === '0');
  viewer.scrollMode = 'page';
  await viewer.updateComplete;
  expect(body.hasAttribute('tabindex')).to.equal(false);
});

it('leaves the frame as the only edge below the last row while earlier rows keep their divider', async () => {
  const short = `data:text/csv,${encodeURIComponent('name,status\nAda,Active\nGrace,Active')}`;
  const viewer = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer src=${short}></lr-dataset-viewer>`);
  const rowsOf = () => [...viewer.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelectorAll<HTMLElement>('[part~="data-row"]') ?? []];
  await waitUntil(() => rowsOf().length === 2, 'data rows did not render');
  const cellEdge = (row: HTMLElement) => parseFloat(getComputedStyle(row.querySelector<HTMLElement>('[part~="cell"]')!).borderBottomWidth);
  const [first, last] = rowsOf();
  expect(cellEdge(first!)).to.be.greaterThan(0);
  expect(cellEdge(last!)).to.equal(0);
  const base = viewer.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  expect(parseFloat(getComputedStyle(base).borderBottomWidth)).to.be.greaterThan(0);
  // Rows settle after their first measurement; the frame then hugs the last row.
  const frame = parseFloat(getComputedStyle(base).borderBottomWidth);
  await waitUntil(() => base.getBoundingClientRect().bottom - last!.getBoundingClientRect().bottom <= frame + 0.5, 'the frame did not close on the last row');
});

describe('lr-dataset-viewer input precedence, replay and untrusted headers', () => {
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
  const cellTexts = (el: LyraDatasetViewer): string[] => {
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    return [...list.shadowRoot!.querySelectorAll('[part~="cell"]')].map((cell) => cell.textContent?.trim() ?? '');
  };

  it('never reads inherited members through header names', async () => {
    const proto = `data:text/csv,${encodeURIComponent('id,toString,__proto__,constructor\n1\n2,b,c,d')}`;
    const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer src=${proto}></lr-dataset-viewer>`);
    await waitUntil(() => !!el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[part~="cell"]'));
    expect(await el.search('native code')).to.equal(0);
    expect(await el.search('object')).to.equal(0);
    expect(cellTexts(el).filter((text) => /function|object/.test(text))).to.deep.equal([]);
  });

  it('keeps keyboard focus on the scroll body across updates and draws an inset ring', async () => {
    const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer max-height="160px" src=${source}></lr-dataset-viewer>`);
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    await waitUntil(() => body.getAttribute('tabindex') === '0');
    await focusByKeyboard(body);
    el.name = 'Renamed';
    await el.updateComplete;
    el.highlights = [{ id: 'h', anchor: { kind: 'cell-range', range: 'A2' } }];
    await el.updateComplete;
    const style = getComputedStyle(body);
    expect([el.shadowRoot!.activeElement === body, body.getAttribute('tabindex'), style.outlineStyle !== 'none', parseFloat(style.outlineOffset) < 0])
      .to.deep.equal([true, '0', true, true]);
  });

  it('replays a pending search against the rendered table so a header match reveals its column', async () => {
    const network = pendingFetch();
    const wide = [Array.from({ length: 60 }, (_, col) => (col === 50 ? 'needle' : `c${col}`)).join(','), Array.from({ length: 60 }, (_, col) => `v${col}`).join(',')].join('\n');
    try {
      const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer src="/wide.csv"></lr-dataset-viewer>`);
      await waitUntil(() => network.started('/wide.csv'));
      expect(await el.search('needle')).to.equal(0);
      network.settle('/wide.csv', wide);
      const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
      await waitUntil(() => body.scrollLeft > 0, 'the header match column was never revealed');
    } finally { network.restore(); }
  });

  it('retires an in-flight src fetch as soon as a table is assigned and then never reloads for src', async () => {
    const network = pendingFetch();
    try {
      const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer src="/slow.csv"></lr-dataset-viewer>`);
      await waitUntil(() => network.started('/slow.csv'));
      const errors: unknown[] = [];
      el.addEventListener('lr-render-error', (event) => errors.push(event));
      el.table = { fields: ['Name'], rows: [{ Name: 'Ada' }, { Name: 'Grace' }] };
      network.settle('/slow.csv', new TypeError('stale failure'));
      await waitUntil(() => el.shadowRoot!.querySelector('[role="columnheader"]')?.textContent?.trim() === 'Name');
      const events: string[] = [];
      el.addEventListener('lr-load', () => events.push('lr-load'));
      el.src = '/ignored.csv';
      await el.updateComplete;
      await el.updateComplete;
      expect([errors.length, network.started('/ignored.csv'), ...events]).to.deep.equal([0, false]);
    } finally { network.restore(); }
  });

  it('rounds the page-mode sticky header with the viewer radius token', async () => {
    const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer scroll-mode="page" style="--lr-dataset-viewer-radius: 0px" src=${source}></lr-dataset-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="header-row"]') !== null);
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="header-row"]')!).borderTopLeftRadius).to.equal('0px');
  });

  it('admits scalar tables via fast path, rejects non-scalar cells, and coalesces scroll-region updates cleanly', async () => {
    const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer max-height="120px"></lr-dataset-viewer>`);
    await el.updateComplete;
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    // Idle viewer adds no scroll-region tab stop.
    expect(body.hasAttribute('tabindex')).to.equal(false);

    // Assigning a loaded scalar table activates the overflowing scroll region on the next frame.
    el.table = {
      fields: ['name', 'count', 'active'],
      rows: Array.from({ length: 60 }, (_, i) => ({
        name: `Row ${i}`,
        count: i as unknown as string,
        active: (i % 2 === 0) as unknown as string,
      })),
    };
    await el.updateComplete;
    await waitUntil(() => body.getAttribute('tabindex') === '0', 'loaded overflowing body activates tab stop');

    // Switching to page mode releases synchronously without waiting for a frame.
    el.scrollMode = 'page';
    await el.updateComplete;
    expect(body.hasAttribute('tabindex')).to.equal(false);

    // Adopting a loaded self-scrolling viewer into an iframe re-syncs scroll regions in the new realm.
    el.scrollMode = 'self';
    await el.updateComplete;
    await waitUntil(() => body.getAttribute('tabindex') === '0');
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      frame.contentDocument!.body.append(el);
      await el.updateComplete;
      expect(el.ownerDocument === frame.contentDocument).to.equal(true);
      document.body.append(el);
      await el.updateComplete;
    } finally {
      frame.remove();
    }

    // Non-scalar cell values fail closed with lr-render-error.
    let errorCount = 0;
    el.addEventListener('lr-render-error', () => { errorCount += 1; });
    el.table = {
      fields: ['bad'],
      rows: [{ bad: { nested: true } as unknown as string }],
    };
    await el.updateComplete;
    await waitUntil(() => errorCount === 1);
    expect(el.shadowRoot!.querySelector('[part="error"]')).to.exist;
  });
});
