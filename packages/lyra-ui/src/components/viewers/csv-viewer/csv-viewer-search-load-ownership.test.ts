import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { captureReentrantUpdateWarning } from '../../../../test/expected-lit-update.js';
import { loadPapaParseCached } from '../../../internal/papaparse-loader.js';
import type { LyraCsvViewer } from './csv-viewer.class.js';
import '../../lr-csv-viewer.js';
import '../../lr-dataset-viewer.js';

for (const transition of ['replace', 'clear', 'detach'] as const) {
  it(`discards obsolete parse diagnostics after ${transition} in a search-result callback`, async () => {
    await loadPapaParseCached();
    const viewer = await fixture<LyraCsvViewer>(html`<lr-csv-viewer></lr-csv-viewer>`);
    const parent = viewer.parentNode!;
    const originalFetch = window.fetch;
    const requested: string[] = [];
    let releaseResponse: (() => void) | undefined;
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.endsWith('/search-obsolete.csv') || url.endsWith('/search-current.csv')) {
        requested.push(url);
        if (url.endsWith('/search-obsolete.csv')) {
          return new Promise<Response>(resolve => { releaseResponse = () => resolve(new Response('Header\n"Needle')); });
        }
        return new Response('Current\nReplacement');
      }
      return originalFetch.call(window, input, init);
    };
    let transitioned = false;
    let diagnostics = 0, errors = 0;
    viewer.addEventListener('lr-viewer-diagnostic', () => diagnostics++);
    viewer.addEventListener('lr-render-error', () => errors++);
    viewer.addEventListener('lr-search-change', event => {
      if (transitioned || event.detail.query !== 'Needle' || event.detail.matchCount !== 1) return;
      transitioned = true;
      if (transition === 'detach') viewer.remove();
      else viewer.src = transition === 'replace' ? '/search-current.csv' : '';
    });
    try {
      viewer.src = '/search-obsolete.csv';
      await waitUntil(() => releaseResponse !== undefined, 'the pending response leaves time to enter a search');
      expect(await viewer.search('Needle')).to.equal(0);
      releaseResponse!();
      await waitUntil(() => transitioned, 'the loaded CSV reapplies the retained search');
      await viewer.updateComplete;
      if (transition === 'clear') {
        await waitUntil(() => viewer.shadowRoot!.querySelector('[role="table"]') === null);
        viewer.src = '/search-current.csv';
      } else if (transition === 'detach') {
        expect(viewer.isConnected).to.equal(false);
        viewer.src = '/search-current.csv';
        parent.appendChild(viewer);
      }
      await waitUntil(() => viewer.shadowRoot!.querySelector('[role="columnheader"]')?.textContent?.trim() === 'Current');
      expect(await viewer.search('Replacement')).to.equal(1);
      expect(await viewer.search('Needle')).to.equal(0);
      expect(requested.filter(url => url.endsWith('/search-current.csv')).length).to.equal(1);
      expect(diagnostics).to.equal(0);
      expect(errors).to.equal(0);
    } finally {
      viewer.remove();
      window.fetch = originalFetch;
    }
  });
}

for (const name of ['csv', 'dataset'] as const) {
  for (const action of ['clear', 'replace', 'repeat', 'none'] as const) {
    it(`${name} keeps the search an lr-load listener starts during a limits reload (${action})`, async () => {
      const source = URL.createObjectURL(new Blob(['Value\nalpha\nbeta\nalpha\n'], { type: 'text/csv' }));
      try {
        const viewer = await fixture<LyraCsvViewer>(name === 'csv'
          ? html`<lr-csv-viewer></lr-csv-viewer>`
          : html`<lr-dataset-viewer></lr-dataset-viewer>`);
        const loaded = oneEvent(viewer, 'lr-load');
        viewer.src = source;
        await loaded;
        expect(await viewer.search('alpha')).to.equal(2);

        const seen: string[] = [];
        viewer.addEventListener('lr-load', () => {
          // Counted from here: retiring the old matches has its own event before the load.
          viewer.addEventListener('lr-search-change', event => seen.push(`${event.detail.query}:${event.detail.matchCount}:${event.detail.activeIndex}`));
          if (action === 'clear') viewer.clearSearch();
          else if (action === 'replace') void viewer.search('beta');
          else if (action === 'repeat') void viewer.search('alpha').then(() => viewer.searchNext());
        }, { once: true });
        // A listener that changes the viewer during its own update makes Lit report exactly that.
        await captureReentrantUpdateWarning(`lr-${name}-viewer`, async () => {
          const reloaded = oneEvent(viewer, 'lr-load');
          viewer.maxRows = 10_001;
          await reloaded;
          await aTimeout(50);
        });
        expect(seen).to.deep.equal({
          clear: [':0:-1'],
          replace: ['beta:1:0'],
          repeat: ['alpha:2:0', 'alpha:2:1'],
          none: ['alpha:2:0'],
        }[action]);
      } finally {
        URL.revokeObjectURL(source);
      }
    });
  }
}

it('releases the rows of the previous file when the viewer is cleared, empty or failed', async () => {
  await loadPapaParseCached();
  const viewer = await fixture<LyraCsvViewer>(html`<lr-csv-viewer></lr-csv-viewer>`);
  const originalFetch = window.fetch;
  window.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.endsWith('/rows.csv')) return new Response('Name\nAda');
    if (url.endsWith('/empty.csv')) return new Response('');
    if (url.endsWith('/failed.csv')) return new Response('', { status: 500 });
    return originalFetch.call(window, input, init);
  };
  const cached = () => (viewer as unknown as { virtualListInputsCache?: object }).virtualListInputsCache !== undefined;
  try {
    for (const next of ['', '/empty.csv', '/failed.csv']) {
      viewer.src = '/rows.csv';
      await waitUntil(() => viewer.shadowRoot!.querySelector('[role="table"]') !== null, 'rows');
      expect(cached()).to.equal(true);
      viewer.src = next;
      await waitUntil(() => viewer.shadowRoot!.querySelector('[role="table"]') === null, next);
      await viewer.updateComplete;
      expect(cached(), next || 'cleared').to.equal(false);
    }
  } finally {
    window.fetch = originalFetch;
  }
});
