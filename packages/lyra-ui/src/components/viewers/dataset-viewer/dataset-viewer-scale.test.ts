import { setViewport } from '@web/test-runner-commands';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { describeTabularViewerScaleContract } from '../../../../test/contracts/tabular-viewer-contracts.js';
import type { LyraDatasetViewer } from './dataset-viewer.class.js';
import '../../lr-dataset-viewer.js';

type ViewerSeam = {
  fetchState: unknown;
  tableController: { setActiveRow(key: number): void };
};

async function populated(): Promise<LyraDatasetViewer> {
  const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer style="width:400px" max-height="240px"></lr-dataset-viewer>`);
  const fields = Array.from({ length: 100 }, (_, col) => `Column ${col}`);
  const rows = Array.from({ length: 1000 }, (_, row) => fields.map((_, col) => `CELL ${row} ${col}`));
  (el as unknown as ViewerSeam).fetchState = { kind: 'loaded', table: { fields, rows: rows.map((row) => Object.fromEntries(fields.map((field, col) => [field, row[col]]))) } };
  await el.updateComplete;
  await (el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & { updateComplete: Promise<boolean> }).updateComplete;
  return el;
}

describeTabularViewerScaleContract<LyraDatasetViewer>({
  tag: 'lr-dataset-viewer',
  populated,
  setActiveRow: (el, key) => { (el as unknown as ViewerSeam).tableController.setActiveRow(key); },
});

it('fills the page viewport when a wide table overflows a narrow host', async () => {
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  await setViewport({ width: 1200, height: 800 });
  try {
    const el = await populated();
    el.style.width = '200px';
    el.scrollMode = 'page';
    await el.updateComplete;
    const header = el.shadowRoot!.querySelector('[part="header-row"]')!;
    const first = header.querySelector('[role="columnheader"]')!.getBoundingClientRect();
    const visibleColumns = Math.floor((window.innerWidth - first.left) / first.width);
    expect(header.querySelectorAll('[role="columnheader"]').length).to.be.at.least(visibleColumns);
  } finally { await setViewport(viewport); }
});

for (const direction of ['ltr', 'rtl']) it(`initializes and follows the ${direction} page's horizontal viewport`, async () => {
  const previousDirection = document.documentElement.getAttribute('dir');
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const previousScroll = { left: window.scrollX, top: window.scrollY };
  await setViewport({ width: 1200, height: 800 });
  document.documentElement.setAttribute('dir', direction);
  try {
    const fields = Array.from({ length: 100 }, (_, index) => `Column ${index}`);
    const table = { fields, rows: [Object.fromEntries(fields.map(field => [field, field]))] };
    const el = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer scroll-mode="page" style="width:200px" .table=${table}></lr-dataset-viewer>`);
    await el.updateComplete;
    window.scrollTo({ left: direction === 'rtl' ? -1024 : 1024, top: 0 });
    await waitUntil(() => Math.abs(window.scrollX) > 500);
    await waitUntil(() => !el.shadowRoot!.querySelector('[part="header-row"] [aria-colindex="1"]'));
    const mounted = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer scroll-mode="page" style="width:200px" .table=${table}></lr-dataset-viewer>`);
    await mounted.updateComplete;
    const header = mounted.shadowRoot!.querySelector('[part="header-row"]')!;
    expect(header.querySelector('[aria-colindex="1"]') === null).to.equal(true);
    expect(header.querySelectorAll('[role="columnheader"]').length).to.be.at.least(9).and.at.most(20);
    expect(await mounted.scrollToAnchor({ kind: 'cell-range', range: 'CV2' })).to.equal(true);
    const list = mounted.shadowRoot!.querySelector('lr-virtual-list')!;
    expect(list.shadowRoot!.querySelector('[aria-colindex="100"]')).to.exist;
  } finally {
    if (previousDirection === null) document.documentElement.removeAttribute('dir');
    else document.documentElement.setAttribute('dir', previousDirection);
    window.scrollTo(previousScroll);
    await setViewport(viewport);
  }
});
