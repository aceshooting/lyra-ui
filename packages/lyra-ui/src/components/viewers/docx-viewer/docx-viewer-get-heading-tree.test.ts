import { twoFrames } from '../../../../test/frames.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import '../../lr-docx-viewer.js';
import type { LyraDocxViewer, DocxHeadingItem } from '../../lr-docx-viewer.js';
import { findDocumentRenderer, getDefaultDocumentRendererRegistry } from '../document-viewer/registry.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import { DEFAULT_MAX_RESOURCE_BYTES } from '../../../internal/resource-loader.js';
import { stubFetch, useLibrary, BUFFER, loadWithMarkup } from '../../../../test/docx-viewer-fixtures.js';

/** An `Error` shaped like `DOMException('AbortError')` -- matches `<lr-include>`'s own test
 *  helper of the same name, since both components reject a stale/aborted fetch the same way. */
function abortError(): Error {
  const error = new Error('The operation was aborted.');
  error.name = 'AbortError';
  return error;
}

describe('lr-docx-viewer', () => {
  it('renders a local File and rejects malformed replacement bytes through normal archive admission', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    let requests = 0;
    const original = window.fetch;
    window.fetch = () => { requests++; return Promise.resolve(new Response(BUFFER)); };
    useLibrary(el, {
      mammoth: { convertToHtml: async () => ({ value: '<h1>Local document</h1>', messages: [] }) },
      DOMPurify: { sanitize: (markup: string) => markup },
    });
    try {
      el.src = '/fallback.docx';
      el.data = new File([BUFFER], 'local.docx');
      await waitUntil(() => el.shadowRoot!.querySelector('h1')?.textContent === 'Local document');
      const failed = oneEvent(el, 'lr-render-error');
      el.data = new Blob(['invalid archive']);
      await failed;
      expect(requests).to.equal(0);
    } finally {
      window.fetch = original;
    }
  });

  it('renders its empty state from the first update when a highlight omits its anchor', async () => {
    const el = document.createElement('lr-docx-viewer') as LyraDocxViewer;
    el.highlights = [{ id: 'missing-anchor' }] as unknown as LyraDocxViewer['highlights'];
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(el.highlights.map((highlight) => highlight.id)).to.deep.equal([]);
      expect(el.shadowRoot!.querySelectorAll('[part~="base"]').length).to.equal(1);
    } finally {
      el.remove();
    }
  });

  it('renders an empty localized state by default', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    expect(el.shadowRoot!.querySelector('.empty-note')!.textContent).to.equal('No document to display.');
  });

  it('keeps rendering its base when an unloaded assignment carries a missing or null anchor', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);

    el.highlights = [{ id: 'h1', label: 'Source 1' }] as unknown as readonly LyraHighlight[];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="base"]')).to.exist;

    el.highlights = [{ id: 'h1', label: 'Source 1', anchor: null }] as unknown as readonly LyraHighlight[];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="base"]')).to.exist;
  });

  it('converts and sanitizes DOCX HTML', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    useLibrary(el, {
      mammoth: { convertToHtml: () => Promise.resolve({ value: '<style>@import url(https://example.test/a.css)</style><h1 style="background:url(https://example.test/bg.png)">Report</h1><img src="https://example.test/pixel.png"><img src="data:image/png;base64,AA=="><a href="https://example.test/nav">link</a><form><button>send</button></form><script>bad()</script>', messages: [] }) },
      // The post-sanitization passive profile is independently fail-closed even if a peer-shaped
      // test double returns its input unchanged.
      DOMPurify: { sanitize: (value: string) => value },
    });
    const restore = stubFetch(BUFFER);
    try {
      el.src = 'https://example.test/report.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="content"]')!.textContent).to.contain('Report');
      expect((el.shadowRoot!.querySelector('script')) == null).to.equal(true);
      const content = el.shadowRoot!.querySelector('[part="content"]')!;
      expect(content.querySelectorAll('style,form,button').length).to.equal(0);
      expect(content.querySelectorAll('a[href]').length).to.equal(0);
      expect(content.querySelector('h1')!.hasAttribute('style')).to.equal(false);
      expect(content.querySelector('img')!.hasAttribute('src')).to.equal(false);
      expect(content.querySelectorAll('img')[1]!.getAttribute('src')).to.equal('data:image/png;base64,AA==');
      expect(content.textContent).to.contain('link');
      expect(content.textContent).to.contain('send');
    } finally {
      restore();
    }
  });

  it('shows a converter error when mammoth is unavailable', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    useLibrary(el, { mammoth: undefined, DOMPurify: { sanitize: (value: string) => value } });
    const restore = stubFetch(BUFFER);
    try {
      const event = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/report.docx';
      await event;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(
        'This viewer needs the optional "mammoth" package installed to convert this document.',
      );
    } finally {
      restore();
    }
  });

  it('shows the generic load error when the converter resolves a non-record result', async () => {
    for (const result of [null, '<p>bare markup</p>', 7]) {
      const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
      useLibrary(el, {
        mammoth: { convertToHtml: () => Promise.resolve(result) },
        DOMPurify: { sanitize: (value: string) => value },
      });
      const restore = stubFetch(BUFFER);
      try {
        const event = oneEvent(el, 'lr-render-error');
        el.src = 'https://example.test/report.docx';
        await event;
        await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
        expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent, String(result))
          .to.equal('Failed to load document.');
        expect(el.shadowRoot!.querySelector('[part="content"]') === null).to.equal(true);
      } finally {
        restore();
      }
    }
  });

  it('blocks rendering when DOMPurify is unavailable', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    useLibrary(el, { mammoth: { convertToHtml: () => Promise.resolve({ value: '<h1>Unsafe</h1>', messages: [] }) }, DOMPurify: undefined });
    const restore = stubFetch(BUFFER);
    try {
      const event = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/report.docx';
      await event;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(
        'This viewer needs the optional "dompurify" package installed to render safely.',
      );
      expect((el.shadowRoot!.querySelector('[part="content"]')) == null).to.be.true;
    } finally {
      restore();
    }
  });

  it('fails closed when the sanitizer peer throws during converted-markup processing', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    const sanitizerError = new Error('sanitizer rejected converted markup');
    useLibrary(el, {
      mammoth: {
        convertToHtml: () => Promise.resolve({ value: '<p>Unsafe</p>', messages: [] }),
      },
      DOMPurify: {
        sanitize: () => {
          throw sanitizerError;
        },
      },
    });
    const restore = stubFetch(BUFFER);
    try {
      const failure = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/report.docx';
      const event = await failure;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);

      expect(event.detail.error).to.equal(sanitizerError);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent)
        .to.equal('Failed to load document.');
      expect(el.shadowRoot!.querySelectorAll('[part="content"]')).to.have.lengthOf(0);
    } finally {
      restore();
    }
  });

  it('emits non-fatal Mammoth messages after rendering', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    useLibrary(el, {
      mammoth: { convertToHtml: () => Promise.resolve({ value: '<p>Ready</p>', messages: [{ type: 'warning', message: 'style' }] }) },
      DOMPurify: { sanitize: (value: string) => value },
    });
    const restore = stubFetch(BUFFER);
    try {
      let renderErrors = 0;
      el.addEventListener('lr-render-error', () => renderErrors++);
      const diagnostic = oneEvent(el, 'lr-viewer-diagnostic');
      el.src = 'https://example.test/report.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
      expect((await diagnostic).detail.diagnostic).to.deep.include({
        code: 'docx-conversion-message',
        severity: 'warning',
        fatal: false,
        source: 'mammoth',
        cause: { type: 'warning', message: 'style' },
      });
      await aTimeout(0);
      expect(renderErrors).to.equal(0);
    } finally {
      restore();
    }
  });

  it('retains sanitized markup and bounded opaque diagnostics from a descriptor-safe conversion result', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    const opaqueCause = new Proxy(Object.create(null), {
      get() {
        throw new Error('a diagnostic cause must remain opaque');
      },
      ownKeys() {
        throw new Error('a diagnostic cause must not be traversed');
      },
    });
    const messageTarget: unknown[] = new Array(101);
    Object.defineProperty(messageTarget, '0', {
      configurable: true,
      enumerable: true,
      value: opaqueCause,
      writable: true,
    });
    Object.defineProperty(messageTarget, '1', {
      configurable: true,
      enumerable: true,
      get() {
        throw new Error('accessor-backed diagnostic entries are malformed');
      },
    });
    Object.defineProperty(messageTarget, '2', {
      configurable: true,
      enumerable: true,
      value: { type: 'warning', message: 'later valid diagnostic' },
      writable: true,
    });
    let tailDescriptorReads = 0;
    const messages = new Proxy(messageTarget, {
      get() {
        throw new Error('conversion messages must not be value-read');
      },
      getOwnPropertyDescriptor(target, key) {
        if (key === '100') {
          tailDescriptorReads += 1;
          throw new Error('conversion diagnostics must stop before position 100');
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const converted = Object.create(null) as { value: string; messages: unknown[] };
    Object.defineProperties(converted, {
      value: {
        configurable: true,
        enumerable: true,
        value: '<p>Ready despite malformed diagnostics.</p>',
        writable: true,
      },
      messages: {
        configurable: true,
        enumerable: true,
        value: messages,
        writable: true,
      },
    });
    useLibrary(el, {
      mammoth: { convertToHtml: () => Promise.resolve(converted) },
      DOMPurify: { sanitize: (value: string) => value },
    });
    const restore = stubFetch(BUFFER);
    const diagnostics: unknown[] = [];
    let renderErrors = 0;
    el.addEventListener('lr-viewer-diagnostic', (event) => diagnostics.push(event.detail.diagnostic));
    el.addEventListener('lr-render-error', () => { renderErrors += 1; });
    try {
      el.src = 'https://example.test/report.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);

      expect(el.shadowRoot!.querySelector('[part="content"]')!.textContent)
        .to.contain('Ready despite malformed diagnostics.');
      expect(renderErrors).to.equal(0);
      expect(diagnostics).to.have.lengthOf(2);
      expect((diagnostics[0] as { cause: unknown }).cause).to.equal(opaqueCause);
      expect(tailDescriptorReads).to.equal(0);
    } finally {
      restore();
    }
  });

  it('drops a converter that arrives after the source changed', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    let release!: (deps: unknown) => void;
    let converted = 0;
    const deps = {
      mammoth: { convertToHtml: () => { converted += 1; return Promise.resolve({ value: '<p>late</p>', messages: [] }); } },
      DOMPurify: { sanitize: (value: string) => value },
    };
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => new Promise((resolve) => { release = resolve; });
    const restore = stubFetch(BUFFER);
    try {
      el.src = 'https://example.test/first.docx';
      await waitUntil(() => release !== undefined, 'library load never started');
      const first = release;
      el.src = '';
      await el.updateComplete;
      first(deps);
      await aTimeout(20);
      expect(converted).to.equal(0);
      expect(el.shadowRoot!.querySelector('[part="content"]') === null).to.equal(true);
    } finally {
      restore();
    }
  });

  it('cancels the unread body of a non-ok response', async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({ cancel() { cancelled = true; } });
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(new Response(body, { status: 500 }))) as typeof window.fetch;
    try {
      const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
      const event = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/broken.docx';
      await event;
      await waitUntil(() => cancelled, 'response body was not cancelled');
      expect(cancelled).to.equal(true);
    } finally {
      window.fetch = original;
    }
  });

  it('rejects unsafe URLs without fetching and emits exactly one render error', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    let called = false;
    const original = window.fetch;
    window.fetch = (() => { called = true; return Promise.reject(new Error('unexpected')); }) as typeof window.fetch;
    try {
      let count = 0;
      el.addEventListener('lr-render-error', () => { count++; });
      const event = oneEvent(el, 'lr-render-error');
      el.src = 'java\tscript:alert(1)';
      await event;
      await aTimeout(0);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(called).to.be.false;
      expect(count).to.equal(1);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Document URL is not allowed.');
      el.strings = { documentPreviewUrlNotAllowed: 'Blocked document address' };
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Blocked document address');
      expect(count).to.equal(1);
    } finally {
      window.fetch = original;
    }
  });

  it('applies max-height to the base custom property', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer max-height="32rem"></lr-docx-viewer>`);
    expect((el.shadowRoot!.querySelector('[part="base"]') as HTMLElement).style.getPropertyValue('--lr-docx-viewer-max-height')).to.equal('32rem');
  });

  it('is accessible in the empty state', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    await expect(el).to.be.accessible();
  });

  it('uses the localized document name', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer .strings=${{ docxViewerLabel: 'Word file' }}></lr-docx-viewer>`);
    useLibrary(el, { mammoth: { convertToHtml: () => Promise.resolve({ value: '<p>Text</p>', messages: [] }) }, DOMPurify: { sanitize: (value: string) => value } });
    const restore = stubFetch(BUFFER);
    try {
      el.src = 'https://example.test/report.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="content"]')!.getAttribute('aria-label')).to.equal('Word file');
    } finally {
      restore();
    }
  });

  it('makes a nonempty host aria-label the sole semantic owner and restores shadow semantics dynamically', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer aria-label="Q3 report"></lr-docx-viewer>`);
    useLibrary(el, { mammoth: { convertToHtml: () => Promise.resolve({ value: '<p>Text</p>', messages: [] }) }, DOMPurify: { sanitize: (value: string) => value } });
    const restore = stubFetch(BUFFER);
    try {
      el.src = 'https://example.test/report.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
      const content = el.shadowRoot!.querySelector('[part="content"]')!;
      expect(el.getAttribute('aria-label')).to.equal('Q3 report');
      expect(content.hasAttribute('role')).to.be.false;
      expect(content.hasAttribute('aria-label')).to.be.false;

      el.setAttribute('aria-label', '');
      await el.updateComplete;
      expect(content.getAttribute('role')).to.equal('document');
      expect(content.getAttribute('aria-label')).to.equal('');
      el.removeAttribute('aria-label');
      await el.updateComplete;
      expect(content.getAttribute('role')).to.equal('document');
      expect(content.getAttribute('aria-label')).to.equal('Word document');
    } finally {
      restore();
    }
  });

  it('lets a host aria-label override the name property on the role=document owner', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer name="Named report" aria-label="Q3 report"></lr-docx-viewer>`);
    useLibrary(el, { mammoth: { convertToHtml: () => Promise.resolve({ value: '<p>Text</p>', messages: [] }) }, DOMPurify: { sanitize: (value: string) => value } });
    const restore = stubFetch(BUFFER);
    try {
      el.src = 'https://example.test/report.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
      const content = el.shadowRoot!.querySelector('[part="content"]')!;
      expect(content.hasAttribute('role')).to.be.false;
      expect(content.hasAttribute('aria-label')).to.be.false;
    } finally {
      restore();
    }
  });

  it('preserves an explicitly empty host aria-label ahead of name on the document owner', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer name="Named report" aria-label=""></lr-docx-viewer>`);
    useLibrary(el, { mammoth: { convertToHtml: () => Promise.resolve({ value: '<p>Text</p>', messages: [] }) }, DOMPurify: { sanitize: (value: string) => value } });
    const restore = stubFetch(BUFFER);
    try {
      el.src = 'https://example.test/report.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
      const content = el.shadowRoot!.querySelector('[part="content"]')!;
      expect(content.getAttribute('role')).to.equal('document');
      expect(content.hasAttribute('aria-label')).to.be.true;
      expect(content.getAttribute('aria-label')).to.equal('');
    } finally {
      restore();
    }
  });

  it('keeps a converted document across a same-task move, and reloads after a genuine reconnect', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    useLibrary(el, {
      mammoth: { convertToHtml: () => Promise.resolve({ value: '<p>Ready</p>', messages: [] }) },
      DOMPurify: { sanitize: (value: string) => value },
    });
    const original = window.fetch;
    let calls = 0;
    window.fetch = (() => { calls++; return Promise.resolve({ ok: true, status: 200, statusText: 'OK', arrayBuffer: () => Promise.resolve(BUFFER) } as Response); }) as typeof window.fetch;
    try {
      el.src = 'https://example.test/report.docx';
      await waitUntil(() => calls === 1 && el.shadowRoot!.querySelector('[part="content"]') !== null);
      const parent = el.parentElement!;
      el.remove();
      parent.append(el); // a move: disconnect and reconnect within one task
      await twoFrames();
      expect(calls).to.equal(1);
      const content = el.shadowRoot!.querySelector('[part="content"]') as HTMLElement;
      expect(content.textContent).to.include('Ready');
      // Selection still reports after the move (stubbed: WebKit drops shadow-tree ranges).
      const range = document.createRange();
      range.selectNodeContents(content.querySelector('p')!);
      const originalGetSelection = window.getSelection;
      window.getSelection = (() => ({
        getComposedRanges: () => [{
          startContainer: range.startContainer,
          startOffset: range.startOffset,
          endContainer: range.endContainer,
          endOffset: range.endOffset,
        }],
        getRangeAt: () => range,
        isCollapsed: false,
        rangeCount: 1,
      })) as unknown as typeof window.getSelection;
      try {
        const selected = oneEvent(el, 'lr-text-select');
        content.querySelector('p')!.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, composed: true }));
        expect((await selected).detail.text).to.equal('Ready');
      } finally {
        window.getSelection = originalGetSelection;
      }
      el.remove();
      await aTimeout(0); // a genuine disconnect
      parent.append(el);
      await waitUntil(() => calls === 2);
    } finally { window.fetch = original; }
  });

  it('reports a generic failure message for a non-OK HTTP response', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    const restore = stubFetch(BUFFER, false);
    try {
      const errorEvent = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/report.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Failed to load document.');
      expect((await errorEvent).detail.error).to.exist;
    } finally {
      restore();
    }
  });

  it('reports a distinct message when the response exceeds the resource size limit', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    const original = window.fetch;
    window.fetch = (() => Promise.resolve({
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: { get: (name: string) => (name.toLowerCase() === 'content-length' ? String(DEFAULT_MAX_RESOURCE_BYTES + 1) : null) },
      arrayBuffer: () => Promise.resolve(BUFFER),
    } as unknown as Response)) as typeof window.fetch;
    try {
      el.src = 'https://example.test/huge.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('This document is too large to preview.');
    } finally {
      window.fetch = original;
    }
  });

  it('silently drops an aborted load (no error state, no lr-render-error) once a newer src supersedes it', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    useLibrary(el, {
      mammoth: { convertToHtml: () => Promise.resolve({ value: '<p>Fresh</p>', messages: [] }) },
      DOMPurify: { sanitize: (value: string) => value },
    });
    const original = window.fetch;
    const signals: (AbortSignal | null | undefined)[] = [];
    window.fetch = ((url: string, init?: RequestInit) => {
      signals.push(init?.signal);
      if (url === 'https://example.test/stale.docx') {
        // Never resolves on its own; only settles once the caller aborts it.
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(abortError()));
        });
      }
      return Promise.resolve({ ok: true, status: 200, statusText: 'OK', arrayBuffer: () => Promise.resolve(BUFFER) } as Response);
    }) as typeof window.fetch;
    let renderErrorCount = 0;
    el.addEventListener('lr-render-error', () => { renderErrorCount += 1; });
    try {
      el.src = 'https://example.test/stale.docx';
      await waitUntil(() => signals.length > 0);
      el.src = 'https://example.test/fresh.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
      expect(signals[0]?.aborted, 'the stale request should have been aborted').to.be.true;
      expect((el.shadowRoot!.querySelector('[part="error"]')) == null).to.be.true;
      expect(renderErrorCount).to.equal(0);
    } finally {
      window.fetch = original;
    }
  });

  it('omits the fetch signal when AbortController is unavailable in the environment', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    useLibrary(el, {
      mammoth: { convertToHtml: () => Promise.resolve({ value: '<p>No signal</p>', messages: [] }) },
      DOMPurify: { sanitize: (value: string) => value },
    });
    const originalAbortController = (globalThis as { AbortController?: typeof AbortController }).AbortController;
    const originalFetch = window.fetch;
    let observedSignal: AbortSignal | null | undefined = null;
    window.fetch = ((_url: string, init?: RequestInit) => {
      observedSignal = init?.signal;
      return Promise.resolve({ ok: true, status: 200, statusText: 'OK', arrayBuffer: () => Promise.resolve(BUFFER) } as Response);
    }) as typeof window.fetch;
    (globalThis as { AbortController?: typeof AbortController | undefined }).AbortController = undefined;
    try {
      el.src = 'https://example.test/report.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
      expect(observedSignal).to.equal(undefined);
    } finally {
      window.fetch = originalFetch;
      (globalThis as { AbortController?: typeof AbortController }).AbortController = originalAbortController;
    }
  });

  it('does not set state after being disconnected while the converter dependency is still loading', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    let loadLibraryCalled = false;
    let resolveDeps!: (deps: unknown) => void;
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => {
      loadLibraryCalled = true;
      return new Promise((resolve) => { resolveDeps = resolve; });
    };
    const restore = stubFetch(BUFFER);
    try {
      el.src = 'https://example.test/report.docx';
      await waitUntil(() => loadLibraryCalled);
      el.remove();
      resolveDeps({
        mammoth: { convertToHtml: () => Promise.resolve({ value: '<p>Too late</p>', messages: [] }) },
        DOMPurify: { sanitize: (value: string) => value },
      });
      await twoFrames();
      expect((el.shadowRoot!.querySelector('[part="content"]')) == null).to.be.true;
      expect((el.shadowRoot!.querySelector('[part="error"]')) == null).to.be.true;
    } finally {
      restore();
    }
  });

  it('does not set state after being disconnected while mammoth is still converting', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    let convertCalled = false;
    let resolveConvert!: (value: { value: string; messages: unknown[] }) => void;
    useLibrary(el, {
      mammoth: {
        convertToHtml: () => {
          convertCalled = true;
          return new Promise((resolve) => { resolveConvert = resolve; });
        },
      },
      DOMPurify: { sanitize: (value: string) => value },
    });
    const restore = stubFetch(BUFFER);
    try {
      el.src = 'https://example.test/report.docx';
      await waitUntil(() => convertCalled);
      el.remove();
      resolveConvert({ value: '<p>Too late</p>', messages: [] });
      await twoFrames();
      expect((el.shadowRoot!.querySelector('[part="content"]')) == null).to.be.true;
    } finally {
      restore();
    }
  });

  it('ignores a stale conversion result once a newer src has superseded it before mammoth resolves', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    let convertCalls = 0;
    let resolveStaleConvert!: (value: { value: string; messages: unknown[] }) => void;
    useLibrary(el, {
      mammoth: {
        convertToHtml: () => {
          convertCalls += 1;
          if (convertCalls === 1) return new Promise((resolve) => { resolveStaleConvert = resolve; });
          return Promise.resolve({ value: '<p>Fresh</p>', messages: [] });
        },
      },
      DOMPurify: { sanitize: (value: string) => value },
    });
    const restore = stubFetch(BUFFER);
    try {
      el.src = 'https://example.test/stale.docx';
      await waitUntil(() => convertCalls === 1);
      el.src = 'https://example.test/fresh.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="content"]')!.textContent!.trim()).to.equal('Fresh');
      resolveStaleConvert({ value: '<p>Stale</p>', messages: [] });
      await twoFrames();
      expect(el.shadowRoot!.querySelector('[part="content"]')!.textContent!.trim()).to.equal('Fresh');
    } finally {
      restore();
    }
  });
});

describe('DOCX registry', () => {
  it('registers the OOXML DOCX MIME type and extension fallback', () => {
    expect(findDocumentRenderer({ name: 'report.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', src: 'x' })).to.exist;
    expect(findDocumentRenderer({ name: 'report.docx', mimeType: 'application/octet-stream', src: 'x' })).to.exist;
    expect(findDocumentRenderer({ name: 'report.pdf', mimeType: 'application/pdf', src: 'x' })).to.not.exist;
  });

  it('declares its anchor/search/text-select capabilities', () => {
    const exact = findDocumentRenderer({ name: 'report.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', src: 'x' });
    expect(exact!.capabilities?.anchors).to.deep.equal(['fragment', 'text-quote']);
    expect(exact!.capabilities?.search).to.be.true;
    expect(exact!.capabilities?.textSelect).to.be.true;
  });

  it('forwards document anchors/highlights and advertises its text contracts', () => {
    const definition = getDefaultDocumentRendererRegistry().get(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    )!;
    const highlights: LyraHighlight[] = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'Ada' } }];
    const anchor = { kind: 'fragment' as const, id: 'section-one' };
    const host = document.createElement('div');
    render(
      definition.render!({
        name: 'report.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        src: 'https://example.test/report.docx',
        anchor,
        highlights,
      }) as never,
      host,
    );
    const rendered = host.querySelector('lr-docx-viewer') as LyraDocxViewer;
    expect(rendered.anchor).to.deep.equal(anchor);
    expect(rendered.highlights).to.deep.equal(highlights);
    expect(definition.capabilities).to.deep.equal({
      anchors: ['fragment', 'text-quote'],
      search: true,
      textSelect: true,
    });
  });

  it('defaults omitted registry anchors and highlights to inert viewer values', () => {
    const definition = getDefaultDocumentRendererRegistry().get(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    )!;
    const host = document.createElement('div');
    render(
      definition.render!({
        name: 'report.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        src: 'https://example.test/report.docx',
      }) as never,
      host,
    );

    const rendered = host.querySelector('lr-docx-viewer') as LyraDocxViewer;
    expect(rendered.anchor).to.equal(null);
    expect(rendered.highlights).to.deep.equal([]);
  });
});

describe('getHeadingTree', () => {
  it('derives a document-ordered heading tree from the rendered h1-h6 elements', async () => {
    const { el, restore } = await loadWithMarkup('<h1>Title</h1><p>Body.</p><h2>Section One</h2><h2>Section One</h2>');
    try {
      const expected: DocxHeadingItem[] = [
        { id: 'title', label: 'Title', level: 1 },
        { id: 'section-one', label: 'Section One', level: 2 },
        { id: 'section-one-1', label: 'Section One', level: 2 },
      ];
      expect(el.getHeadingTree()).to.deep.equal(expected);
    } finally {
      restore();
    }
  });

  it('resolves an empty array before anything has loaded', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    expect(el.getHeadingTree()).to.deep.equal([]);
  });

  it('matches markdown slugging on identical heading text (shared-util regression)', async () => {
    const { el, restore } = await loadWithMarkup('<h2>Getting Started!</h2>');
    try {
      expect(el.getHeadingTree()[0]!.id).to.equal('getting-started');
    } finally {
      restore();
    }
  });

  it('retints a rendered table header row from --lr-docx-viewer-table-header-bg', async () => {
    const el = await fixture<LyraDocxViewer>(
      html`<lr-docx-viewer style="--lr-docx-viewer-table-header-bg: rgb(1, 2, 3);"></lr-docx-viewer>`,
    );
    useLibrary(el, {
      mammoth: { convertToHtml: () => Promise.resolve({ value: '<table><tr><th>Name</th></tr><tr><td>Ada</td></tr></table>', messages: [] }) },
      DOMPurify: { sanitize: (value: string) => value },
    });
    const restore = stubFetch(BUFFER);
    el.src = 'https://example.test/report.docx';
    await waitUntil(() => el.shadowRoot!.querySelector('[part="content"] th') !== null);
    try {
      const th = el.shadowRoot!.querySelector('[part="content"] th') as HTMLElement;
      expect(getComputedStyle(th).backgroundColor).to.equal('rgb(1, 2, 3)');
    } finally {
      restore();
    }
  });

  it('stamps id attributes on the rendered headings', async () => {
    const { el, restore } = await loadWithMarkup('<h1>Title</h1>');
    try {
      expect(el.shadowRoot!.querySelector('h1')!.getAttribute('id')).to.equal('title');
    } finally {
      restore();
    }
  });

  it('keeps the sanitized heading nodes mounted through an unrelated render', async () => {
    const { el, restore } = await loadWithMarkup('<h1>Title</h1><p>Body.</p>');
    try {
      const heading = el.shadowRoot!.querySelector('h1');
      const paragraph = el.shadowRoot!.querySelector('[part="content"] p');
      expect(heading?.id).to.equal('title');
      el.name = 'Renamed document';
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('h1') === heading).to.equal(true);
      expect(el.shadowRoot!.querySelector('[part="content"] p') === paragraph).to.equal(true);
      expect(el.getHeadingTree()).to.deep.equal([{ id: 'title', label: 'Title', level: 1 }]);
    } finally {
      restore();
    }
  });

  it('getHeadingTree() returns a fresh array each call -- mutating the result cannot corrupt internal state', async () => {
    const { el, restore } = await loadWithMarkup('<h1>Title</h1>');
    try {
      const tree = el.getHeadingTree();
      tree.push({ id: 'injected', label: 'Injected', level: 1 });
      expect(el.getHeadingTree()).to.have.length(1);
    } finally {
      restore();
    }
  });
});
