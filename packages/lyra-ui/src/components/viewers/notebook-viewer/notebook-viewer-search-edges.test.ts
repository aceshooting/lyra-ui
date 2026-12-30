import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-notebook-viewer.js';
import type { LyraNotebookViewer } from '../../lr-notebook-viewer.js';
import { __setDompurifyImporterForTesting, clearDompurifyCache } from '../../../internal/dompurify-loader.js';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';

type Notebook = Exclude<LyraNotebookViewer['notebook'], string | undefined>;
type Output = NonNullable<Notebook['cells'][number]['outputs']>[number];

const doc = (data: unknown): Notebook => ({
  nbformat: 4, nbformat_minor: 5,
  cells: [{ cell_type: 'code', source: 'x', outputs: [{ output_type: 'display_data', data }] as Output[] }],
});
const alertText = (el: LyraNotebookViewer): string | undefined => el.shadowRoot!.querySelector('[part="error"]')?.textContent?.trim();

async function mount(notebook: Notebook | string): Promise<LyraNotebookViewer> {
  const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer></lr-notebook-viewer>`);
  const loaded = oneEvent(el, 'lr-load');
  el.notebook = notebook;
  await loaded;
  await el.updateComplete;
  return el;
}

describe('lr-notebook-viewer search and input edges', () => {
  it('searches JSON output delivered as serialized text', async () => {
    const el = await mount(doc({ 'application/json': '{"city":"Reykjavik"}' }));
    expect(await el.search('reykjavik')).to.equal(1);
    expect(await el.search('oslo')).to.equal(0);
  });

  it('keeps a quoted attribute value hidden when whitespace follows its equals sign', async () => {
    const el = await mount(doc({ 'text/html': '<p title= "left > hidden">shown</p>' }));
    expect(await el.search('shown')).to.equal(1);
    expect(await el.search('hidden')).to.equal(0);
  });

  it('rejects serialized notebooks that are not an object', async () => {
    for (const source of ['null', '5', '"text"']) {
      const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer></lr-notebook-viewer>`);
      const failed = oneEvent(el, 'lr-render-error');
      el.notebook = source;
      await failed;
      await el.updateComplete;
      expect(alertText(el)).to.not.equal(undefined);
      expect(await el.search('text')).to.equal(0);
    }
  });

  it('fetches its source once when inline authority is dropped repeatedly in one task', async () => {
    const native = window.fetch;
    let requests = 0;
    window.fetch = async () => { requests += 1; return new Response(JSON.stringify(doc({ 'text/plain': 'from source' }))); };
    try {
      const el = await mount(doc({ 'text/plain': 'inline' }));
      el.src = 'https://example.test/book.ipynb';
      el.notebook = undefined;
      el.notebook = doc({ 'text/plain': 'inline again' });
      el.notebook = undefined;
      el.notebook = undefined;
      await oneEvent(el, 'lr-load');
      expect(requests).to.equal(1);
      expect(await el.search('from source')).to.equal(1);
    } finally {
      window.fetch = native;
    }
  });

  it('skips inherited JSON prototype keys, renders empty notebooks without a virtual list, and caps highlight overflow', async () => {
    const inherited = Object.assign(Object.create({ inheritedKey: 'hiddenProto' }) as Record<string, unknown>, { ownKey: 'visibleOwn' });
    const el = await mount(doc({ 'application/json': inherited }));
    const payload = (el.notebook as Notebook).cells[0]!.outputs![0]!.data!['application/json'] as Readonly<Record<string, unknown>>;
    expect(Object.keys(payload)).to.deep.equal(['ownKey']);
    expect('inheritedKey' in payload).to.equal(false);
    expect(await el.search('visibleOwn')).to.equal(1);
    expect(await el.search('hiddenProto')).to.equal(0);

    const idle = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer></lr-notebook-viewer>`);
    await idle.updateComplete;
    expect(idle.shadowRoot!.querySelector('lr-virtual-list') === null).to.equal(true);

    const empty = await mount({ nbformat: 4, nbformat_minor: 5, cells: [] });
    const emptyList = empty.shadowRoot!.querySelector<HTMLElement & { items: unknown[] }>('lr-virtual-list');
    expect(emptyList !== null).to.equal(true);
    expect(emptyList!.items.length).to.equal(0);

    const manyCells: Notebook = {
      nbformat: 4,
      nbformat_minor: 5,
      cells: Array.from({ length: 5 }, (_, i) => ({ id: `c${i}`, cell_type: 'code', source: `cell ${i}` })),
    };
    const hlViewer = await mount(manyCells);
    hlViewer.highlights = Array.from({ length: 1_005 }, (_, i) => ({
      id: `h${i}`,
      anchor: i % 2 === 0 ? { kind: 'node-path' as const, path: [i % 5] } : { kind: 'fragment' as const, id: `c${i % 5}` },
    }));
    await hlViewer.updateComplete;
    expect(hlViewer.shadowRoot!.querySelector('[part="limit"]') !== null).to.equal(true);
  });

  it('aborts setDoc if an lr-search-change listener replaces the notebook during source load', async () => {
    const native = window.fetch;
    let finishFetch!: (response: Response) => void;
    window.fetch = () => new Promise<Response>((resolve) => { finishFetch = resolve; });
    try {
      const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer src="https://example.test/reentrant.ipynb"></lr-notebook-viewer>`);
      await waitUntil(() => finishFetch !== undefined, 'fetch started');
      expect(await el.search('queued')).to.equal(0);
      let replaced = false;
      el.addEventListener('lr-search-change', () => {
        if (!replaced) {
          replaced = true;
          el.notebook = doc({ 'text/plain': 'winner' });
        }
      });
      finishFetch(new Response(JSON.stringify(doc({ 'text/plain': 'stale-fetched' }))));
      await waitUntil(() => replaced, 're-entrant replacement occurred');
      await el.updateComplete;
      expect(await el.search('winner')).to.equal(1);
      expect(await el.search('stale-fetched')).to.equal(0);
    } finally {
      window.fetch = native;
    }
  });

  it('handles offscreen HTML/SVG search caching, sanitizer unavailability, limit throws, and pending-load cancellations', async () => {
    let defs = '<g id="g0"><rect width="1" height="1"/></g>';
    for (let level = 1; level <= 5; level += 1) {
      defs += `<g id="g${level}">${`<use href="#g${level - 1}"/>`.repeat(10)}</g>`;
    }
    const svgBomb = `<svg xmlns="http://www.w3.org/2000/svg"><defs>${defs}</defs><use href="#g5"/><text>bombneedle</text></svg>`;
    const realDompurify = await import('dompurify');
    try {
      // 1. Visible oversized SVG caches 'too-large' (string entry); subsequent search skips it cleanly.
      const codes: string[] = [];
      const tooLargeViewer = await fixture<LyraNotebookViewer>(html`
        <lr-notebook-viewer
          style="display: block; block-size: 160px"
          @lr-viewer-diagnostic=${(event: CustomEvent<{ diagnostic: { code: string } }>) => {
            codes.push(event.detail.diagnostic.code);
          }}
        ></lr-notebook-viewer>
      `);
      const loadedTooLarge = oneEvent(tooLargeViewer, 'lr-load');
      tooLargeViewer.notebook = doc({ 'image/svg+xml': svgBomb });
      await loadedTooLarge;
      await waitUntil(() => codes.includes('notebook-output-too-large'), 'oversized output diagnostic');
      await tooLargeViewer.updateComplete;
      expect(await tooLargeViewer.search('bombneedle')).to.equal(0);

      // 2. Isolate offscreen uncached SVG ('passive-svg'), offscreen HTML ('passive-document'),
      //    and offscreen oversized SVG (catch returning '') so prior searches cannot reveal adjacent cells.
      const mountOffscreen = async (source: string, data: Record<string, unknown>): Promise<LyraNotebookViewer> => {
        const viewer = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer style="display: block; block-size: 160px"></lr-notebook-viewer>`);
        const loaded = oneEvent(viewer, 'lr-load');
        viewer.notebook = {
          nbformat: 4,
          nbformat_minor: 5,
          cells: [
            ...Array.from({ length: 50 }, (_, i) => ({ cell_type: 'code' as const, source: `row ${i}` })),
            { cell_type: 'code' as const, source, outputs: [{ output_type: 'display_data', data }] as Output[] },
          ],
        };
        await loaded;
        await viewer.updateComplete;
        const listRoot = viewer.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!;
        expect(listRoot.querySelector('[data-row-index="50"]') === null, `${source} must start offscreen`).to.equal(true);
        return viewer;
      };

      const offscreenSvg = await mountOffscreen('svg-cell', {
        'image/svg+xml': '<svg xmlns="http://www.w3.org/2000/svg"><text>svgneedle</text></svg>',
      });
      expect(await offscreenSvg.search('svgneedle')).to.equal(1);
      offscreenSvg.remove();

      const offscreenHtml = await mountOffscreen('html-cell', { 'text/html': '<p>htmlneedle</p>' });
      expect(await offscreenHtml.search('htmlneedle')).to.equal(1);
      offscreenHtml.remove();

      const offscreenBomb = await mountOffscreen('bomb-cell', { 'image/svg+xml': svgBomb });
      expect(await offscreenBomb.search('bombneedle')).to.equal(0);
      offscreenBomb.remove();

      // 3. Pending loadDompurify() superseded by a newer search and by disconnect.
      let releasePurify!: (mod: unknown) => void;
      __setDompurifyImporterForTesting(() => new Promise((resolve) => { releasePurify = resolve; }));
      const htmlViewer = await mount(doc({ 'text/html': '<p>hello world</p>' }));
      const supersededSearch = htmlViewer.search('hello');
      const newerSearch = htmlViewer.search('world');
      await waitUntil(() => releasePurify !== undefined);
      releasePurify(realDompurify);
      expect(await supersededSearch).to.equal(0);
      expect(await newerSearch).to.equal(1);

      let releaseDisconnect!: (mod: unknown) => void;
      __setDompurifyImporterForTesting(() => new Promise((resolve) => { releaseDisconnect = resolve; }));
      const disconnectViewer = await mount(doc({ 'text/html': '<p>bye</p>' }));
      const detachedSearch = disconnectViewer.search('bye');
      await waitUntil(() => releaseDisconnect !== undefined);
      disconnectViewer.remove();
      releaseDisconnect(realDompurify);
      expect(await detachedSearch).to.equal(0);

      // 4. DOMPurify unavailable on an offscreen HTML output returns 0 without throwing.
      await captureConsoleWarnings(async () => {
        __setDompurifyImporterForTesting(() => Promise.reject(new Error('missing dompurify')));
        const noSanitizer = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer style="display: block; block-size: 160px"></lr-notebook-viewer>`);
        const loadedNoSan = oneEvent(noSanitizer, 'lr-load');
        noSanitizer.notebook = {
          nbformat: 4,
          nbformat_minor: 5,
          cells: [
            ...Array.from({ length: 40 }, (_, i) => ({ cell_type: 'code' as const, source: `plain ${i}` })),
            {
              cell_type: 'code' as const,
              source: 'offscreen-html',
              outputs: [{ output_type: 'display_data', data: { 'text/html': '<p>hiddenhtml</p>' } }] as Output[],
            },
          ],
        };
        await loadedNoSan;
        await noSanitizer.updateComplete;
        expect(await noSanitizer.search('hiddenhtml')).to.equal(0);
      });
    } finally {
      __setDompurifyImporterForTesting(undefined);
      clearDompurifyCache();
    }
  });
});
