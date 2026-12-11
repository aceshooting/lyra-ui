import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraDatasetViewer } from '../../lr-dataset-viewer.js';
import '../../lr-dataset-viewer.js';
import { twoFrames } from '../../../../test/frames.js';

const fields = Array.from({ length: 48 }, (_unused, index) => `c${index}`);
const table = { fields, rows: [Object.fromEntries(fields.map((field, index) => [field, `v${index}`]))] };

function headerColumns(viewer: LyraDatasetViewer): number[] {
  return [...viewer.shadowRoot!.querySelectorAll('[part="header-row"] [aria-colindex]')]
    .map((cell) => Number(cell.getAttribute('aria-colindex')));
}

async function wideViewer(): Promise<LyraDatasetViewer> {
  const viewer = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer
    style="inline-size:240px" scroll-mode="page" .table=${table}></lr-dataset-viewer>`);
  await waitUntil(() => headerColumns(viewer).length > 0, 'header row did not render');
  return viewer;
}

describe('lr-dataset-viewer page-scroll column window', () => {
  afterEach(() => window.scrollTo(0, 0));

  it('follows a horizontal page scroll, coalescing notifications that land in one frame', async () => {
    const viewer = await wideViewer();
    expect(headerColumns(viewer)[0]).to.equal(1);
    expect(document.documentElement.scrollWidth).to.be.greaterThan(2400 + window.innerWidth);
    window.scrollTo({ left: 2400, top: 0, behavior: 'instant' });
    // Two notifications before the next frame share one pending measurement.
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('scroll'));
    await waitUntil(() => (headerColumns(viewer)[0] ?? 0) > 10, 'header window did not follow the page scroll');
    const first = headerColumns(viewer)[0]!;
    expect(headerColumns(viewer)).to.include(Math.floor(2400 / 128) + 1);
    await twoFrames();
    expect(headerColumns(viewer)[0]).to.equal(first);
  });

  it('ignores page notifications once it leaves page mode and drops the pending measurement', async () => {
    const viewer = await wideViewer();
    window.scrollTo({ left: 2400, top: 0, behavior: 'instant' });
    await waitUntil(() => (headerColumns(viewer)[0] ?? 0) > 10, 'header window did not follow the page scroll');
    // A measurement is pending for the next frame when the mode switches back to self scrolling.
    window.dispatchEvent(new Event('scroll'));
    viewer.scrollMode = 'self';
    // Notifications that arrive before the switch renders no longer belong to the page.
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    await viewer.updateComplete;
    await twoFrames();
    expect(headerColumns(viewer)[0]).to.equal(1);
    const body = viewer.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    expect(getComputedStyle(body).overflowX).to.not.equal('visible');
  });

  it('keeps an empty page-mode viewer in its empty state through page scroll and resize', async () => {
    const viewer = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer scroll-mode="page"></lr-dataset-viewer>`);
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    await twoFrames();
    await viewer.updateComplete;
    expect(viewer.shadowRoot!.querySelectorAll('[part="header-row"]').length).to.equal(0);
    expect(viewer.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(0);
  });
});
