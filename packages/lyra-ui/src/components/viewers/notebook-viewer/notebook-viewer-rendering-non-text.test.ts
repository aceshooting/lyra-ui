import { twoFrames } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { aTimeout, fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-notebook-viewer.js';
import type { LyraNotebookViewer } from '../../lr-notebook-viewer.js';
import { __setDompurifyImporterForTesting } from '../../../internal/dompurify-loader.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { DEFAULT_MAX_RESOURCE_BYTES } from '../../../internal/resource-loader.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { type NotebookDocument, NOTEBOOK, rowRoot } from '../../../../test/notebook-viewer-fixtures.js';

afterEach(() => {
  __setDompurifyImporterForTesting();
});

expectLocaleFallback('tr', ['loadingDocument', 'notebookViewerInPromptEmpty', 'notebookViewerLabel', 'notebookViewerRawCell']);

describe('loading a notebook from src', () => {
  it('paints a visible busy treatment while pending and removes it on failure', async () => {
    const original = window.fetch;
    let rejectFetch!: (error: unknown) => void;
    window.fetch = (() => new Promise<Response>((_resolve, reject) => { rejectFetch = reject; })) as typeof window.fetch;
    try {
      const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer></lr-notebook-viewer>`);
      el.src = 'https://example.test/pending.ipynb';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="spinner"]') !== null);
      const base = el.shadowRoot!.querySelector('[part="base"]')!;
      const label = el.shadowRoot!.querySelector<HTMLElement>('.viewer-loading-label')!;
      expect(base.getAttribute('aria-busy')).to.equal('true');
      expect(label.textContent).to.equal('Loading document…');
      expect(label.getBoundingClientRect().height).to.be.greaterThan(0);
      rejectFetch(new Error('offline'));
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(base.getAttribute('aria-busy')).to.equal('false');
      expect(el.shadowRoot!.querySelector('[part="spinner"]') === null).to.equal(true);
    } finally {
      window.fetch = original;
    }
  });

  it('treats an empty inline string as present authority instead of fetching src', async () => {
    const original = window.fetch;
    let fetches = 0;
    window.fetch = (() => {
      fetches++;
      return Promise.reject(new Error('inline authority must suppress src'));
    }) as typeof window.fetch;
    try {
      const el = await fixture<LyraNotebookViewer>(html`
        <lr-notebook-viewer
          src="https://example.test/fallback.ipynb"
          .notebook=${''}
        ></lr-notebook-viewer>
      `);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent)
        .to.equal('This file is not a valid Jupyter notebook.');
      expect(fetches).to.equal(0);
    } finally {
      window.fetch = original;
    }
  });

  it('clears inline authority and immediately resumes the unchanged fallback src', async () => {
    const original = window.fetch;
    const fallback = {
      nbformat: 4,
      nbformat_minor: 5,
      cells: [{ cell_type: 'raw', id: 'from-url', source: 'Fallback URL document' }],
    };
    let fetches = 0;
    window.fetch = (() => {
      fetches++;
      return Promise.resolve({
        ok: true,
        status: 200,
        statusText: 'OK',
        text: () => Promise.resolve(JSON.stringify(fallback)),
      } as Response);
    }) as typeof window.fetch;
    try {
      const el = await fixture<LyraNotebookViewer>(html`
        <lr-notebook-viewer
          src="https://example.test/fallback.ipynb"
          .notebook=${NOTEBOOK}
        ></lr-notebook-viewer>
      `);
      await waitUntil(() => rowRoot(el).textContent?.includes('plain text') ?? false);
      expect(fetches).to.equal(0);

      const loaded = oneEvent(el, 'lr-load');
      el.notebook = undefined;
      await loaded;
      await waitUntil(() => rowRoot(el).textContent?.includes('Fallback URL document') ?? false);
      expect(fetches).to.equal(1);
      expect(el.source).to.deep.equal({ kind: 'url', url: 'https://example.test/fallback.ipynb' });
      expect(rowRoot(el).textContent).to.not.include('plain text');
    } finally {
      window.fetch = original;
    }
  });

  it('clearing inline authority without src exposes idle instead of retaining stale cells', async () => {
    const el = await fixture<LyraNotebookViewer>(html`
      <lr-notebook-viewer .notebook=${NOTEBOOK}></lr-notebook-viewer>
    `);
    await waitUntil(() => rowRoot(el).querySelectorAll('[part~="cell"]').length > 0);
    el.notebook = undefined;
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') === null);
    expect(el.source).to.equal(null);
    expect(el.shadowRoot!.textContent).to.contain('No document to display.');
  });

  it('renders the idle note with the reset, quiet colour and tokenized spacing of other viewer states', async () => {
    const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer></lr-notebook-viewer>`);
    const note = el.shadowRoot!.querySelector('.empty-note') as HTMLElement | null;
    expect(note === null).to.equal(false);
    expect(note!.textContent).to.equal('No document to display.');
    const style = getComputedStyle(note!);
    expect(style.marginBlockStart).to.equal('0px');
    expect(style.marginBlockEnd).to.equal('0px');
    expect(parseFloat(style.paddingBlockStart)).to.be.greaterThan(0);
    expect(style.textAlign).to.equal('center');
  });

  it('assigning inline authority aborts and cannot be overwritten by an in-flight src', async () => {
    const original = window.fetch;
    let signal: AbortSignal | null | undefined;
    window.fetch = ((_url: string, init?: RequestInit) => {
      signal = init?.signal;
      return new Promise<Response>((_resolve, reject) => {
        signal?.addEventListener('abort', () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });
    }) as typeof window.fetch;
    try {
      const el = await fixture<LyraNotebookViewer>(html`
        <lr-notebook-viewer src="https://example.test/slow.ipynb"></lr-notebook-viewer>
      `);
      await waitUntil(() => signal !== undefined);
      el.notebook = NOTEBOOK;
      await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot != null);
      await waitUntil(() => rowRoot(el).textContent?.includes('plain text') ?? false);
      expect(signal?.aborted).to.equal(true);
      expect(el.source?.kind).to.equal('inline');
      expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    } finally {
      window.fetch = original;
    }
  });

  it('blocks a disallowed src scheme without calling fetch, surfacing the url-not-allowed error', async () => {
    let called = false;
    const original = window.fetch;
    window.fetch = (() => { called = true; return Promise.reject(new Error('fetch should not be called')); }) as typeof window.fetch;
    try {
      const el = (await fixture(html`<lr-notebook-viewer src="ftp://example.test/nb.ipynb"></lr-notebook-viewer>`)) as LyraNotebookViewer;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(called).to.equal(false);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Document URL is not allowed.');
    } finally { window.fetch = original; }
  });

  it('fetches, parses, and renders a notebook from src, firing lr-load', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve({
      ok: true, status: 200, statusText: 'OK', text: () => Promise.resolve(JSON.stringify(NOTEBOOK)),
    } as Response)) as typeof window.fetch;
    try {
      const el = (await fixture(html`<lr-notebook-viewer src="https://example.test/nb.ipynb"></lr-notebook-viewer>`)) as LyraNotebookViewer;
      // rowRoot() throws until <lr-virtual-list> exists -- see the "drops a stale response" test
      // below for why that can't be called directly inside a waitUntil predicate.
      await waitUntil(() => (el.shadowRoot?.querySelector('lr-virtual-list')?.shadowRoot?.querySelectorAll('[part~="cell"]').length ?? 0) > 0);
      expect(rowRoot(el).querySelectorAll('[part~="cell"]').length).to.equal(3);
    } finally { window.fetch = original; }
  });

  it('surfaces a failed-to-load error for a non-OK fetch response, without an unhandled rejection', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve({
      ok: false, status: 404, statusText: 'Not Found', text: () => Promise.resolve(''),
    } as Response)) as typeof window.fetch;
    try {
      const el = (await fixture(html`<lr-notebook-viewer src="https://example.test/missing.ipynb"></lr-notebook-viewer>`)) as LyraNotebookViewer;
      // Not oneEvent(el, 'lr-render-error') here: the src-triggered load can dispatch it inside
      // fixture()'s own await, before a listener attached afterward could ever catch it -- same
      // reasoning as the sibling "disallowed src scheme"/"resource-too-large" tests above.
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Failed to load document.');
    } finally { window.fetch = original; }
  });

  it('surfaces a resource-too-large error when the fetched notebook exceeds the size cap', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve({
      ok: true, status: 200, statusText: 'OK',
      headers: { get: (name: string) => (name.toLowerCase() === 'content-length' ? String(DEFAULT_MAX_RESOURCE_BYTES + 1) : null) },
      text: () => Promise.resolve('{}'),
    } as unknown as Response)) as typeof window.fetch;
    try {
      const el = (await fixture(html`<lr-notebook-viewer src="https://example.test/huge.ipynb"></lr-notebook-viewer>`)) as LyraNotebookViewer;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('This document is too large to preview.');
    } finally { window.fetch = original; }
  });

  it('drops a src response that resolves after the element has disconnected', async () => {
    const original = window.fetch;
    let resolveFetch!: (value: Response) => void;
    window.fetch = (() => new Promise<Response>((resolve) => { resolveFetch = resolve; })) as typeof window.fetch;
    try {
      const el = (await fixture(html`<lr-notebook-viewer src="https://example.test/slow.ipynb"></lr-notebook-viewer>`)) as LyraNotebookViewer;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="spinner"]') !== null);
      el.remove();
      resolveFetch({ ok: true, status: 200, statusText: 'OK', text: () => Promise.resolve(JSON.stringify(NOTEBOOK)) } as Response);
      await twoFrames();
      expect((el.shadowRoot!.querySelector('[part~="cell"]')) == null).to.be.true;
      expect((el.shadowRoot!.querySelector('[part="error"]')) == null).to.be.true;
    } finally { window.fetch = original; }
  });

  it('drops a stale response when src changes before the first request resolves', async () => {
    const original = window.fetch;
    const signals: (AbortSignal | null | undefined)[] = [];
    let resolveSecond!: (value: Response) => void;
    window.fetch = ((url: string, init?: RequestInit) => {
      signals.push(init?.signal);
      if (url === 'https://example.test/first.ipynb') {
        // Never resolves on its own; only settles if the caller aborts it.
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const error = new Error('The operation was aborted.');
            error.name = 'AbortError';
            reject(error);
          });
        });
      }
      return new Promise<Response>((resolve) => { resolveSecond = resolve; });
    }) as typeof window.fetch;
    try {
      const el = (await fixture(html`<lr-notebook-viewer src="https://example.test/first.ipynb"></lr-notebook-viewer>`)) as LyraNotebookViewer;
      await waitUntil(() => signals.length > 0);
      el.src = 'https://example.test/second.ipynb';
      await waitUntil(() => signals.length > 1);
      expect(signals[0]?.aborted, 'the first request should have been aborted').to.equal(true);

      resolveSecond({ ok: true, status: 200, statusText: 'OK', text: () => Promise.resolve(JSON.stringify(NOTEBOOK)) } as Response);
      // rowRoot() throws until <lr-virtual-list> exists, which waitUntil's predicate can't be
      // allowed to do -- a throw aborts the retry loop instead of being treated as "not yet".
      await waitUntil(() => (el.shadowRoot?.querySelector('lr-virtual-list')?.shadowRoot?.querySelectorAll('[part~="cell"]').length ?? 0) > 0);
      // the aborted first request must not have surfaced any error state
      expect((el.shadowRoot!.querySelector('[part="error"]')) == null).to.be.true;
    } finally { window.fetch = original; }
  });

  it('drops a stale response body when src changes after the first response resolves', async () => {
    const original = window.fetch;
    const freshNotebook = {
      nbformat: 4,
      nbformat_minor: 5,
      cells: [{ cell_type: 'raw', id: 'fresh', source: 'Fresh notebook' }],
    };
    const staleNotebook = {
      nbformat: 4,
      nbformat_minor: 5,
      cells: [{ cell_type: 'raw', id: 'stale', source: 'Stale notebook' }],
    };
    let staleReadStarted = false;
    let resolveStale!: (value: string) => void;
    window.fetch = ((url: RequestInfo | URL) => {
      const body = String(url).includes('stale')
        ? new Promise<string>((resolve) => {
            staleReadStarted = true;
            resolveStale = resolve;
          })
        : Promise.resolve(JSON.stringify(freshNotebook));
      return Promise.resolve({
        ok: true,
        status: 200,
        statusText: 'OK',
        text: () => body,
      } as Response);
    }) as typeof window.fetch;
    try {
      const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer></lr-notebook-viewer>`);
      el.src = 'https://example.test/stale.ipynb';
      await waitUntil(() => staleReadStarted);
      el.src = 'https://example.test/fresh.ipynb';
      await waitUntil(
        () => el.shadowRoot?.querySelector('lr-virtual-list')?.shadowRoot?.textContent
          ?.includes('Fresh notebook') ?? false,
      );

      resolveStale(JSON.stringify(staleNotebook));
      await aTimeout(0);

      expect(rowRoot(el).textContent).to.include('Fresh notebook');
      expect(rowRoot(el).textContent).not.to.include('Stale notebook');
    } finally {
      window.fetch = original;
    }
  });

  it('loads a source without a signal when AbortController is unavailable', async () => {
    const originalAbortController = globalThis.AbortController;
    const originalFetch = window.fetch;
    let observedSignal: AbortSignal | null | undefined = null;
    globalThis.AbortController = undefined as unknown as typeof AbortController;
    window.fetch = ((_url: RequestInfo | URL, init?: RequestInit) => {
      observedSignal = init?.signal;
      return Promise.resolve({
        ok: true,
        status: 200,
        statusText: 'OK',
        text: () => Promise.resolve(JSON.stringify(NOTEBOOK)),
      } as Response);
    }) as typeof window.fetch;
    try {
      const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer></lr-notebook-viewer>`);
      el.src = 'https://example.test/no-abort-controller.ipynb';
      await waitUntil(
        () => (el.shadowRoot?.querySelector('lr-virtual-list')?.shadowRoot
          ?.querySelectorAll('[part~="cell"]').length ?? 0) > 0,
      );
      expect(observedSignal).to.equal(undefined);
    } finally {
      window.fetch = originalFetch;
      globalThis.AbortController = originalAbortController;
    }
  });

  it('resets to idle on a genuine disconnect and re-fetches from src on reconnect (unlike the inline-authority reconnect above)', async () => {
    const original = window.fetch;
    let fetches = 0;
    window.fetch = (() => {
      fetches++;
      return Promise.resolve({
        ok: true, status: 200, statusText: 'OK', text: () => Promise.resolve(JSON.stringify(NOTEBOOK)),
      } as Response);
    }) as typeof window.fetch;
    try {
      const el = (await fixture(html`<lr-notebook-viewer src="https://example.test/nb.ipynb"></lr-notebook-viewer>`)) as LyraNotebookViewer;
      await waitUntil(() => (el.shadowRoot?.querySelector('lr-virtual-list')?.shadowRoot?.querySelectorAll('[part~="cell"]').length ?? 0) > 0);
      expect(fetches).to.equal(1);

      el.remove();
      await aTimeout(0); // a genuine disconnect (a same-task move keeps the notebook)
      expect((el as unknown as { loadState: { kind: string } }).loadState.kind).to.equal('idle');

      document.body.append(el);
      await waitUntil(() => fetches === 2);
      await waitUntil(() => (el.shadowRoot?.querySelector('lr-virtual-list')?.shadowRoot?.querySelectorAll('[part~="cell"]').length ?? 0) > 0);
      expect(rowRoot(el).querySelectorAll('[part~="cell"]').length).to.equal(3);
    } finally { window.fetch = original; }
  });
});

describe('rendering non-text outputs', () => {
  it('ignores an invalidated sanitizer load that rejects after a reconnect', async () => {
    expectDevWarning('lyra-dompurify-unavailable');
    let rejectFirst!: (error: unknown) => void;
    const first = new Promise<{ sanitize(raw: string): string }>((_resolve, reject) => { rejectFirst = reject; });
    __setDompurifyImporterForTesting(() => Promise.resolve(first));
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{
        cell_type: 'code', id: 'c1', source: 'x',
        outputs: [{ output_type: 'display_data', data: { 'text/html': '<b>Safe</b>' } }],
      }],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).textContent?.includes('Loading document') ?? false);
    await aTimeout(0);
    el.remove();
    await aTimeout(0);
    __setDompurifyImporterForTesting(() => Promise.resolve({ sanitize: (raw: string) => raw }));
    let errors = 0;
    el.addEventListener('lr-render-error', () => { errors += 1; });
    document.body.append(el);
    await waitUntil(() => rowRoot(el).querySelector('b')?.textContent === 'Safe');
    rejectFirst(new Error('stale sanitizer failure'));
    await aTimeout(0);
    await el.updateComplete;
    expect(errors).to.equal(0);
    expect(rowRoot(el).querySelector('b')?.textContent).to.equal('Safe');
    el.remove();
  });

  it('restarts an invalidated inline sanitization after reconnect', async () => {
    let resolveFirst!: (value: { sanitize(raw: string): string }) => void;
    let resolveSecond!: (value: { sanitize(raw: string): string }) => void;
    const first = new Promise<{ sanitize(raw: string): string }>((resolve) => { resolveFirst = resolve; });
    const second = new Promise<{ sanitize(raw: string): string }>((resolve) => { resolveSecond = resolve; });
    __setDompurifyImporterForTesting(() => Promise.resolve(first));
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{
        cell_type: 'code', id: 'c1', source: 'x',
        outputs: [{ output_type: 'display_data', data: { 'text/html': '<b>Safe</b>' } }],
      }],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).textContent?.includes('Loading document') ?? false);
    const loading = rowRoot(el).querySelector<HTMLElement>('[part="output-loading"]');
    expect(loading?.textContent).to.include('Loading document');
    const rect = loading!.getBoundingClientRect();
    expect(rect.width).to.equal(1);
    expect(rect.height).to.equal(1);
    expect(getComputedStyle(loading!).clipPath).to.equal('inset(50%)');
    await aTimeout(0);
    await el.updateComplete;
    await aTimeout(0);
    el.remove();
    await aTimeout(0); // a genuine disconnect invalidates in-flight sanitization
    expect((el as unknown as { sanitizationTasks: Map<string, unknown> }).sanitizationTasks.size).to.equal(0);
    __setDompurifyImporterForTesting(() => Promise.resolve(second));
    document.body.append(el);
    await waitUntil(
      () => (el as unknown as { sanitizationTasks: Map<string, unknown> }).sanitizationTasks.size === 1,
    );
    resolveSecond({ sanitize: (raw) => raw });
    await waitUntil(() => rowRoot(el).querySelector('b')?.textContent === 'Safe');
    expect(rowRoot(el).querySelectorAll('b').length).to.equal(1);
    resolveFirst({ sanitize: (raw) => `stale:${raw}` });
    await aTimeout(0);
    expect(rowRoot(el).textContent).to.include('Safe');
    expect(rowRoot(el).textContent).to.not.include('stale:');
  });

  it('renders image/png and image/jpeg outputs as base64 data-URL images', async () => {
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [
        { cell_type: 'code', id: 'c1', source: 'x', execution_count: 1, outputs: [{ output_type: 'display_data', data: { 'image/png': 'AAAA', 'text/plain': 'Chart showing revenue' } }] },
        { cell_type: 'code', id: 'c2', source: 'y', execution_count: 2, outputs: [{ output_type: 'display_data', data: { 'image/jpeg': 'BBBB' } }] },
      ],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).querySelectorAll('[part~="output"] img').length >= 2);
    const imgs = [...rowRoot(el).querySelectorAll('[part~="output"] img')];
    expect(imgs[0]!.getAttribute('src')).to.equal('data:image/png;base64,AAAA');
    expect(imgs[1]!.getAttribute('src')).to.equal('data:image/jpeg;base64,BBBB');
    expect(imgs[0]!.getAttribute('alt')).to.equal('Chart showing revenue');
    expect(imgs[1]!.getAttribute('alt')).to.equal('Code cell 2');
  });

  it('lazily sanitizes and renders an image/svg+xml output, stripping unsafe markup', async () => {
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{
        cell_type: 'code', id: 'c1', source: 'x', execution_count: 1,
        outputs: [{ output_type: 'display_data', data: { 'image/svg+xml': '<svg><script>alert(1)</script><circle r="2" /></svg>' } }],
      }],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).querySelector('[part~="output"] circle') !== null);
    const output = rowRoot(el).querySelector('[part~="output"]')!;
    expect((output.querySelector('script')) == null).to.equal(true);
    expect((output.querySelector('circle')) != null).to.equal(true);
    expect(output.getAttribute('role')).to.equal('img');
    expect(output.getAttribute('aria-label')).to.equal('Code cell 1');
  });

  it('refuses an image/svg+xml output whose nested use references fan out exponentially', async () => {
    let defs = '<g id="g0"><rect width="1" height="1"/></g>';
    for (let level = 1; level <= 5; level++) defs += `<g id="g${level}">${`<use href="#g${level - 1}"/>`.repeat(10)}</g>`;
    const bomb = `<svg xmlns="http://www.w3.org/2000/svg"><defs>${defs}</defs><use href="#g5"/></svg>`;
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{
        cell_type: 'code', id: 'c1', source: 'x', execution_count: 1,
        outputs: [
          { output_type: 'display_data', data: { 'image/svg+xml': bomb } },
          { output_type: 'display_data', data: { 'image/svg+xml': bomb } },
          { output_type: 'stream', name: 'stdout', text: 'still readable' },
        ],
      }],
    };
    const codes: string[] = [];
    let errors = 0;
    const el = (await fixture(html`<lr-notebook-viewer
      .notebook=${notebook}
      @lr-render-error=${() => { errors++; }}
      @lr-viewer-diagnostic=${(event: CustomEvent<{ diagnostic: { code: string; fatal: boolean } }>) => {
        codes.push(`${event.detail.diagnostic.code}:${String(event.detail.diagnostic.fatal)}`);
      }}
    ></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => codes.length > 0 && rowRoot(el).querySelectorAll('[part~="output-loading"]').length === 0);
    await el.updateComplete;
    expect(rowRoot(el).querySelectorAll('use').length).to.equal(0);
    expect(rowRoot(el).textContent).to.include('still readable');
    expect(codes).to.deep.equal(['notebook-output-too-large:false']);
    expect(errors).to.equal(0);
  });

  it('lazily sanitizes and renders a text/html output, stripping unsafe markup', async () => {
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{
        cell_type: 'code', id: 'c1', source: 'x', execution_count: 1,
        outputs: [{ output_type: 'execute_result', data: { 'text/html': '<style>@import url(https://example.test/a.css)</style><h1 style="background:url(https://example.test/bg.png)">Safe</h1><img src="https://example.test/pixel.png"><a href="https://example.test/nav">link</a><form><button>send</button></form><script>alert(1)</script>' } }],
      }],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).querySelector('[part~="output"] h1') !== null);
    const output = rowRoot(el).querySelector('[part~="output"]')!;
    expect((output.querySelector('script')) == null).to.equal(true);
    expect(output.querySelectorAll('style,a[href],form,button').length).to.equal(0);
    expect(output.querySelector('h1')!.hasAttribute('style')).to.equal(false);
    expect(output.querySelector('img')!.hasAttribute('src')).to.equal(false);
    expect(output.textContent).to.include('link');
    expect(output.textContent).to.include('send');
    expect(output.textContent).to.include('Safe');
  });

  // Note: the missing-sanitizer notice is itself a <p>, so never assert `querySelector('p')` here.
  it('shows a localized missing-sanitizer notice for HTML/SVG outputs when the optional dompurify peer is unavailable', async () => {
    expectDevWarning('lyra-dompurify-unavailable');
    __setDompurifyImporterForTesting(() => Promise.resolve(null));
    const notebook: NotebookDocument = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{
        cell_type: 'code', id: 'c1', source: 'x', execution_count: 1,
        outputs: [{ output_type: 'execute_result', data: { 'text/html': '<p>Safe</p>' } }],
      }],
    };
    const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer></lr-notebook-viewer>`);
    const diagnostic = oneEvent(el, 'lr-viewer-diagnostic');
    el.notebook = notebook;
    const warning = (await diagnostic).detail.diagnostic;
    expect(warning.code).to.equal('notebook-sanitizer-unavailable');
    expect(warning.severity).to.equal('warning');
    expect(warning.fatal).to.equal(false);
    expect(warning.source).to.equal('dompurify');
    await waitUntil(() => rowRoot(el).querySelector('[part~="output"] p')?.textContent?.includes('dompurify') === true);
    const output = rowRoot(el).querySelector('[part~="output"]')!;
    // Exactly one <p> -- the notice itself. The raw `<p>Safe</p>` payload is never rendered, which
    // the textContent equality below also proves.
    expect(output.querySelectorAll('p').length).to.equal(1);
    expect(output.textContent).to.equal('This viewer needs the optional "dompurify" package installed to render safely.');
  });

  it('ends sanitizer notifications when the diagnostic listener removes the notebook', async () => {
    expectDevWarning('lyra-dompurify-unavailable');
    __setDompurifyImporterForTesting(() => Promise.resolve(null));
    const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer></lr-notebook-viewer>`);
    let errors = 0;
    el.addEventListener('lr-render-error', () => { errors++; });
    el.addEventListener('lr-viewer-diagnostic', () => el.remove(), { once: true });
    const diagnostic = oneEvent(el, 'lr-viewer-diagnostic');
    el.notebook = { nbformat: 4, nbformat_minor: 5, cells: [{
      cell_type: 'code', source: '', outputs: [{ output_type: 'display_data', data: { 'text/html': '<p>Chart</p>' } }],
    }] };
    await diagnostic;
    expect(el.isConnected).to.equal(false);
    expect(errors).to.equal(0);
  });

  it('also announces the missing-sanitizer failure through the shared assertive live region, not just the visible notice', async () => {
    // The visible fallback is asserted above; a screen-reader user who cannot see shadow-DOM
    // content depends on this separate document-level announcement (ViewerAnnouncementController /
    // acquireAnnouncementSink) to learn the same thing.
    expectDevWarning('lyra-dompurify-unavailable');
    __setDompurifyImporterForTesting(() => Promise.resolve(null));
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{
        cell_type: 'code', id: 'c1', source: 'x', execution_count: 1,
        outputs: [{ output_type: 'execute_result', data: { 'text/html': '<p>Safe</p>' } }],
      }],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).querySelector('[part~="output"] p')?.textContent?.includes('dompurify') === true);
    const sink = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`);
    expect(sink?.textContent).to.equal('This viewer needs the optional "dompurify" package installed to render safely.');
  });

  it('fails closed and announces once when the sanitizer peer itself throws, not only when it is missing', async () => {
    // ensureSanitized()'s catch branch (a thrown/rejected loadNotebookSanitizer()/sanitize() call)
    // is a distinct code path from the `!sanitizer` (peer absent) branch every other missing-peer
    // test above exercises -- neither this file nor any other exercised it before.
    __setDompurifyImporterForTesting(() => Promise.resolve({
      sanitize: () => { throw new Error('sanitizer exploded'); },
    }));
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{
        cell_type: 'code', source: '',
        outputs: [
          { output_type: 'display_data', data: { 'text/html': '<b>Chart</b>', 'text/plain': 'Chart fallback' } },
          { output_type: 'display_data', data: { 'text/html': '<b>Chart</b>', 'text/plain': 'Chart fallback' } },
        ],
      }],
    };
    const el = (await fixture(html`<lr-notebook-viewer></lr-notebook-viewer>`)) as LyraNotebookViewer;
    let errorCount = 0;
    let diagnosticCount = 0;
    let lastErrorMessage: string | undefined;
    el.addEventListener('lr-render-error', () => { errorCount++; });
    el.addEventListener('lr-viewer-diagnostic', (event) => {
      diagnosticCount++;
      lastErrorMessage = (event.detail.diagnostic.cause as Error)?.message;
    });
    el.notebook = notebook as never;
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.textContent?.includes('Chart fallback') ?? false,
    );
    expect([errorCount, diagnosticCount]).to.deep.equal([0, 1]);
    expect(lastErrorMessage).to.equal('sanitizer exploded');
    expect(rowRoot(el).textContent).to.include('Chart fallback');
    const sink = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`);
    expect(sink?.textContent).to.equal('This viewer needs the optional "dompurify" package installed to render safely.');
  });

  it('falls back to text/plain without a terminal render error when the sanitizer peer is missing', async () => {
    expectDevWarning('lyra-dompurify-unavailable');
    __setDompurifyImporterForTesting(() => Promise.resolve(null));
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{
        cell_type: 'code', source: '',
        outputs: [
          { output_type: 'display_data', data: { 'text/html': '<b>Chart</b>', 'text/plain': 'Chart fallback' } },
          { output_type: 'display_data', data: { 'text/html': '<b>Chart</b>', 'text/plain': 'Chart fallback' } },
        ],
      }],
    };
    const el = (await fixture(html`<lr-notebook-viewer></lr-notebook-viewer>`)) as LyraNotebookViewer;
    let errorCount = 0;
    el.addEventListener('lr-render-error', () => { errorCount++; });
    el.notebook = notebook as never;
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.textContent?.includes('Chart fallback') ?? false,
    );
    expect(errorCount).to.equal(0);
    expect(rowRoot(el).textContent).to.include('Chart fallback');
  });

  it('renders an application/json output through lr-json-viewer for both string and pre-parsed object payloads', async () => {
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [
        { cell_type: 'code', id: 'c1', source: 'x', execution_count: 1, outputs: [{ output_type: 'execute_result', data: { 'application/json': '{"a":1}' } }] },
        { cell_type: 'code', id: 'c2', source: 'y', execution_count: 2, outputs: [{ output_type: 'execute_result', data: { 'application/json': { b: 2 } as unknown as string } }] },
      ],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).querySelectorAll('lr-json-viewer').length >= 2);
    const viewers = [...rowRoot(el).querySelectorAll('lr-json-viewer')] as (HTMLElement & { data?: unknown })[];
    expect(viewers[0]!.data).to.deep.equal({ a: 1 });
    expect(viewers[1]!.data).to.deep.equal({ b: 2 });
  });

  it('shows a localized notice for an output with no renderable mime type', async () => {
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{
        cell_type: 'code', id: 'c1', source: 'x', execution_count: 1,
        outputs: [{ output_type: 'execute_result', data: { 'application/octet-stream': 'zzz' } }],
      }],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).querySelector('[part~="output"]') !== null);
    const output = rowRoot(el).querySelector('[part~="output"]')!;
    expect(output.getAttribute('data-output-type')).to.equal('execute_result');
    expect(output.textContent).to.equal('This output type cannot be displayed.');
  });

  it('shows the same unrendered-output notice for an output with no data field at all', async () => {
    // `data` is entirely optional on display_data/execute_result outputs (isNotebookOutput()
    // accepts an output with no `data` key), distinct from the sibling test above whose output
    // carries a present-but-unsupported MIME payload.
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{
        cell_type: 'code', id: 'c1', source: 'x', execution_count: 1,
        outputs: [{ output_type: 'display_data' }],
      }],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).querySelector('[part~="output"]') !== null);
    const output = rowRoot(el).querySelector('[part~="output"]')!;
    expect(output.getAttribute('data-output-type')).to.equal('display_data');
    expect(output.textContent).to.equal('This output type cannot be displayed.');
  });
});
