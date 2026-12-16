import { twoFrames } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import '../../lr-docx-viewer.js';
import type { LyraDocxViewer, DocxHeadingItem } from '../../lr-docx-viewer.js';
import { findDocumentRenderer, getDefaultDocumentRendererRegistry } from '../document-viewer/registry.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import { supportsCustomHighlights } from '../../../internal/text-highlights.js';
import { DEFAULT_MAX_RESOURCE_BYTES } from '../../../internal/resource-loader.js';
import { MINIMAL_DOCX_BASE64 } from './fixtures/minimal-docx-fixture.js';
import { HIGHLIGHT_SNAPSHOT_LIMIT } from '../../../internal/anchor-target.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
}

function stubFetch(
  buffer: ArrayBuffer,
  ok = true,
  view: Window = window,
): () => void {
  const original = view.fetch;
  view.fetch = (() => Promise.resolve({ ok, status: ok ? 200 : 500, statusText: ok ? 'OK' : 'Server Error', arrayBuffer: () => Promise.resolve(buffer) } as Response)) as typeof view.fetch;
  return () => { view.fetch = original; };
}

function useLibrary(el: LyraDocxViewer, deps: unknown): void {
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve(deps);
}

/** An `Error` shaped like `DOMException('AbortError')` -- matches `<lr-include>`'s own test
 *  helper of the same name, since both components reject a stale/aborted fetch the same way. */
function abortError(): Error {
  const error = new Error('The operation was aborted.');
  error.name = 'AbortError';
  return error;
}

const BUFFER = base64ToArrayBuffer(MINIMAL_DOCX_BASE64);

/** Fixtures a `<lr-docx-viewer>`, stubs `mammoth.convertToHtml` to resolve `markup` verbatim and
 *  `DOMPurify.sanitize` to the identity function, then sets `src` and awaits the loaded
 *  `[part="content"]` region. Mirrors the `useLibrary`/`stubFetch` primitives every other test in
 *  this file already uses -- just packaged as one helper for the anchor/search tests below, which
 *  don't otherwise care about the conversion/sanitization pipeline itself. */
async function loadWithMarkup(markup: string): Promise<{ el: LyraDocxViewer; restore: () => void }> {
  const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
  useLibrary(el, {
    mammoth: { convertToHtml: () => Promise.resolve({ value: markup, messages: [] }) },
    DOMPurify: { sanitize: (value: string) => value },
  });
  const restore = stubFetch(BUFFER);
  el.src = 'https://example.test/report.docx';
  await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
  return { el, restore };
}

it('discards conversion diagnostics if sanitizing the document replaces its source', async () => {
  const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
  const replacement = 'https://example.test/replacement.docx';
  useLibrary(el, {
    mammoth: {
      convertToHtml: () => Promise.resolve(el.src === replacement
        ? { value: '<p>Retained document</p>', messages: [] }
        : { value: '<p>Retired document</p>', messages: [{ type: 'warning', message: 'Retired diagnostic' }] }),
    },
    DOMPurify: {
      sanitize(markup: string) {
        el.src = replacement;
        return markup;
      },
    },
  });
  let diagnostics = 0;
  el.addEventListener('lr-viewer-diagnostic', () => diagnostics++);
  const restore = stubFetch(BUFFER);
  try {
    el.src = 'https://example.test/retired.docx';
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="content"] p')?.textContent === 'Retained document',
      'the replacement document never rendered',
    );
    expect(diagnostics).to.equal(0);
  } finally {
    restore();
  }
});

/** Turkish has no shipped lyra-ui catalog at all, so the `lang = 'tr'` Turkish-dotless-i
 *  case-folding tests below deliberately fall back to the English default for docxViewerLabel --
 *  expected, not a bug -- while they isolate the locale-aware search/anchor behavior under test.
 *  Suppresses (rather than lets escape under WTR_STRICT_CONSOLE) the resulting fallback warning;
 *  not asserted here because `devWarnOnce` dedupes per (locale, key) for the whole page, so only
 *  the first of these several call sites would ever actually observe it. */
async function withSuppressedLocaleFallbackWarning<T>(operation: () => Promise<T>): Promise<T> {
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    return await operation();
  } finally {
    console.warn = originalWarn;
  }
}

/** Whether a `text-quote` highlight painted with `tone` is currently visible, via whichever paint
 *  path this browser uses -- the CSS Custom Highlight API registers ranges with no DOM element to
 *  query, so this checks the shared `CSS.highlights` registry directly there, and falls back to the
 *  `<mark data-lr-highlight-tone>` element the fallback path creates otherwise. Mirrors
 *  `<lr-markdown>`'s own equivalent test helper. */
function highlightPainted(el: LyraDocxViewer, tone = 'accent'): boolean {
  if (supportsCustomHighlights()) {
    const registry = (globalThis as unknown as { CSS: { highlights: Map<string, { size: number }> } }).CSS.highlights;
    return (registry.get(`lr-highlight-${tone}`)?.size ?? 0) > 0;
  }
  return el.shadowRoot!.querySelector(`[part="content"] mark[data-lr-highlight-tone="${tone}"]`) !== null;
}

/** Whether the single "active" highlight channel (distinct from the tone-based ones above) is
 *  currently painted, via whichever paint path this browser uses. */
function activeHighlightPainted(el: LyraDocxViewer): boolean {
  if (supportsCustomHighlights()) {
    const registry = (globalThis as unknown as { CSS: { highlights: Map<string, { size: number }> } }).CSS.highlights;
    return (registry.get('lr-highlight-active')?.size ?? 0) > 0;
  }
  return el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-active"]') !== null;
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
      expect(content.querySelectorAll('style,a,form,button').length).to.equal(0);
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

it('validates maxHeight before assigning the base custom property', async () => {
  const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
  el.maxHeight = '10rem;position:fixed';
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.style.position).to.equal('');
  expect(base.style.getPropertyValue('--lr-docx-viewer-max-height')).to.equal('');
  el.maxHeight = 'calc(10rem + 2px)';
  await el.updateComplete;
  expect(base.style.getPropertyValue('--lr-docx-viewer-max-height')).to.equal('calc(10rem + 2px)');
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

describe('scrollToAnchor (fragment)', () => {
  it('scrolls to a heading by id', async () => {
    const { el, restore } = await loadWithMarkup('<h1>Title</h1><h2>Section One</h2>');
    try {
      let scrolled = false;
      const heading = el.shadowRoot!.querySelector('#section-one') as HTMLElement;
      heading.scrollIntoView = () => {
        scrolled = true;
      };
      expect(await el.scrollToAnchor({ kind: 'fragment', id: 'section-one' })).to.be.true;
      expect(scrolled).to.be.true;
    } finally {
      restore();
    }
  });

  it('resolves a selector-punctuation id after adoption without ambient or owner CSS.escape', async () => {
    const { el, restore } = await loadWithMarkup('<h1>Title</h1><h2>Section One</h2>');
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const ownerDocument = iframe.contentDocument!;
    const ownerWindow = iframe.contentWindow!;
    const specialId = 'section" ] owner';
    const heading = el.shadowRoot!.querySelector('#section-one') as HTMLElement;
    heading.id = specialId;
    const tree = (el as unknown as { headingTree: Array<{ id: string }> }).headingTree;
    tree[1]!.id = specialId;
    const originalParentEscape = window.CSS.escape;
    const originalOwnerEscape = ownerWindow.CSS.escape;
    const originalParentMatchMedia = window.matchMedia;
    const originalOwnerMatchMedia = ownerWindow.matchMedia;
    window.CSS.escape = () => {
      throw new Error('ambient CSS.escape must not be used');
    };
    (ownerWindow.CSS as unknown as { escape?: typeof CSS.escape }).escape = undefined;
    window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
    ownerWindow.matchMedia = (() => ({ matches: true })) as unknown as typeof ownerWindow.matchMedia;
    let behavior: ScrollBehavior | undefined;
    heading.scrollIntoView = (options) => {
      behavior = typeof options === 'object' ? options.behavior : undefined;
    };
    try {
      ownerDocument.adoptNode(el);
      expect(await el.scrollToAnchor({ kind: 'fragment', id: specialId })).to.be.true;
      expect(behavior).to.equal('instant');
    } finally {
      el.remove();
      window.CSS.escape = originalParentEscape;
      ownerWindow.CSS.escape = originalOwnerEscape;
      window.matchMedia = originalParentMatchMedia;
      ownerWindow.matchMedia = originalOwnerMatchMedia;
      iframe.remove();
      restore();
    }
  });

  it('resolves false for an unknown fragment id', async () => {
    const { el, restore } = await loadWithMarkup('<h1>Title</h1>');
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    try {
      expect(await el.scrollToAnchor({ kind: 'fragment', id: 'nope' })).to.be.false;
    } finally {
      restore();
    }
  });

  it('resolves false for an empty fragment id instead of matching the first heading', async () => {
    const { el, restore } = await loadWithMarkup('<h1>Title</h1>');
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    try {
      expect(await el.scrollToAnchor({ kind: 'fragment', id: '' })).to.be.false;
    } finally {
      restore();
    }
  });

  it('resolves false for any anchor before a document has ever loaded (no content root)', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    expect(await el.scrollToAnchor({ kind: 'fragment', id: 'title' })).to.be.false;
  });

  it('reports its supported anchor kinds', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    expect(el.anchorKinds).to.deep.equal(['fragment', 'text-quote']);
  });

  it('declines an anchor kind neither fragment nor text-quote (e.g. page)', async () => {
    const { el, restore } = await loadWithMarkup('<h1>Title</h1>');
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    try {
      expect(await el.scrollToAnchor({ kind: 'page', page: 1 })).to.be.false;
    } finally {
      restore();
    }
  });

  it('still resolves a heading fragment by computed position when its id attribute is missing from the DOM', async () => {
    const { el, restore } = await loadWithMarkup('<h1>Title</h1><h2>Section One</h2>');
    try {
      // Simulates DOMPurify's DOM-clobbering protection stripping an id that collides with a
      // `document` property name (see findHeadingByComputedId's own doc comment) -- the heading is
      // still reachable by re-deriving the same slug order getHeadingTree() was built in.
      const heading = el.shadowRoot!.querySelector('#section-one') as HTMLElement;
      heading.removeAttribute('id');
      let scrolled = false;
      heading.scrollIntoView = () => {
        scrolled = true;
      };
      expect(await el.scrollToAnchor({ kind: 'fragment', id: 'section-one' })).to.be.true;
      expect(scrolled).to.be.true;
    } finally {
      restore();
    }
  });
});

describe('scrollToAnchor / highlights (text-quote)', () => {
  it('resolves a quote spanning an inline <strong> boundary', async () => {
    const { el, restore } = await loadWithMarkup('<p>The <strong>quick brown</strong> fox jumps.</p>');
    try {
      let scrolled = false;
      // The quote starts inside <strong>, so the resolved range's own scroll target may be that
      // inline element rather than the paragraph itself -- stub scrollIntoView on every element in
      // the rendered content so the assertion doesn't depend on exactly which one is targeted.
      el.shadowRoot!.querySelectorAll('[part="content"] *').forEach((node) => {
        (node as HTMLElement).scrollIntoView = () => {
          scrolled = true;
        };
      });
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'quick brown fox' })).to.be.true;
      expect(scrolled).to.be.true;
    } finally {
      restore();
    }
  });

  it('resolves false for a text-quote anchor that matches nothing', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    try {
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'nothing to see here' })).to.be.false;
    } finally {
      restore();
    }
  });

  it('paints a text-quote highlight (CSS Custom Highlight API, or a <mark> fallback)', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    try {
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      await el.updateComplete;
      expect(highlightPainted(el)).to.be.true;
    } finally {
      restore();
    }
  });

  it('clears a previously-painted highlight once highlights is set back to empty', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    try {
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      await el.updateComplete;
      expect(highlightPainted(el)).to.be.true;
      el.highlights = [];
      await el.updateComplete;
      expect(highlightPainted(el)).to.be.false;
    } finally {
      restore();
    }
  });

  it('emits lr-highlight-activate when a painted highlight is clicked', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    try {
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      await el.updateComplete;

      const paragraph = el.shadowRoot!.querySelector('[part="content"] p')!;
      const textNode = paragraph.firstChild as Text;
      const offset = textNode.data.indexOf('world');
      const range = document.createRange();
      range.setStart(textNode, offset);
      range.setEnd(textNode, offset + 'world'.length);
      const rect = range.getClientRects()[0];
      if (rect === undefined) throw new Error('Expected a client rect for the highlighted text');

      const listener = oneEvent(el, 'lr-highlight-activate');
      paragraph.dispatchEvent(
        new MouseEvent('click', {
          bubbles: true,
          composed: true,
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
        }),
      );
      const event = (await listener) as CustomEvent<{ highlightId: string }>;
      expect(event.detail).to.deep.equal({ highlightId: 'h1' });
    } finally {
      restore();
    }
  });

  it('bounds highlight hit-testing when a range reports too many client rects', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    const originalGetClientRects = Range.prototype.getClientRects;
    try {
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      await el.updateComplete;
      Range.prototype.getClientRects = (() => Array.from(
        { length: 1_001 },
        () => new DOMRect(100, 100, 1, 1),
      ) as unknown as DOMRectList) as typeof Range.prototype.getClientRects;
      let activations = 0;
      el.addEventListener('lr-highlight-activate', () => { activations++; });

      el.shadowRoot!.querySelector('[part="content"] p')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true, composed: true, clientX: 0, clientY: 0 }),
      );
      await aTimeout(0);
      expect(activations).to.equal(0);
    } finally {
      Range.prototype.getClientRects = originalGetClientRects;
      restore();
    }
  });

  it('paints highlight actions with the shared highlight-action recipe', async () => {
    const { el, restore } = await loadWithMarkup('<p>Ada wrote the first program.</p>');
    try {
      el.highlights = [{ id: 'ada', label: 'Ada passage', anchor: { kind: 'text-quote', quote: 'Ada wrote' } }];
      await el.updateComplete;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null);
      const action = el.shadowRoot!.querySelector<HTMLElement>('[part="highlight-action"]')!;
      const probe = document.createElement('span');
      probe.setAttribute('style', 'color: var(--lr-color-text); border-radius: var(--lr-radius-xs)');
      el.shadowRoot!.appendChild(probe);
      const expected = { color: getComputedStyle(probe).color, radius: getComputedStyle(probe).borderStartStartRadius };
      probe.remove();
      expect(getComputedStyle(action).color).to.equal(expected.color);
      expect(getComputedStyle(action).borderStartStartRadius).to.equal(expected.radius);
    } finally {
      restore();
    }
  });

  it('paints highlight actions from --lr-docx-viewer-action-bg', async () => {
    const { el, restore } = await loadWithMarkup('<p>Ada wrote the first program.</p>');
    try {
      el.style.setProperty('--lr-docx-viewer-action-bg', 'rgb(1, 2, 3)');
      el.highlights = [{ id: 'ada', label: 'Ada passage', anchor: { kind: 'text-quote', quote: 'Ada wrote' } }];
      await el.updateComplete;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null);
      const action = el.shadowRoot!.querySelector<HTMLElement>('[part="highlight-action"]')!;
      expect(getComputedStyle(action).backgroundColor).to.equal('rgb(1, 2, 3)');
    } finally {
      restore();
    }
  });

  it('renders a native keyboard action for each resolved text-quote highlight', async () => {
    const { el, restore } = await loadWithMarkup('<p>Ada wrote the first program.</p>');
    try {
      el.highlights = [{
        id: 'ada',
        label: 'Ada passage',
        anchor: { kind: 'text-quote', quote: 'Ada wrote' },
      }];
      await el.updateComplete;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null);
      const action = el.shadowRoot!.querySelector('[part="highlight-action"]') as HTMLButtonElement | null;
      expect(action?.localName).to.equal('button');
      expect(action?.getAttribute('aria-label')).to.equal('Highlight: Ada passage');
      const eventPromise = oneEvent(el, 'lr-highlight-activate');
      action!.click();
      expect((await eventPromise).detail).to.deep.equal({ highlightId: 'ada' });
    } finally {
      restore();
    }
  });

  it('reveals an activated highlight without animation under reduced motion', async () => {
    const { el, restore } = await loadWithMarkup(`${'<p>Filler paragraph.</p>'.repeat(80)}<p>Ada wrote the first program.</p>`);
    const scrollTo = Element.prototype.scrollTo;
    const scrollIntoView = Element.prototype.scrollIntoView;
    const behaviors: unknown[] = [];
    try {
      el.style.cssText = 'display:block;block-size:160px';
      el.highlights = [{ id: 'ada', label: 'Ada passage', anchor: { kind: 'text-quote', quote: 'Ada wrote' } }];
      await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null);
      await setReducedMotion('reduce');
      Element.prototype.scrollTo = function (this: Element, ...args: unknown[]) {
        behaviors.push((args[0] as ScrollToOptions | undefined)?.behavior);
      } as typeof Element.prototype.scrollTo;
      Element.prototype.scrollIntoView = function (this: Element, options?: boolean | ScrollIntoViewOptions) {
        behaviors.push(typeof options === 'object' ? options.behavior : undefined);
      };
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="highlight-action"]')!.click();
      expect(behaviors.length, 'the activation reveals its target').to.be.greaterThan(0);
      expect(behaviors.every((behavior) => behavior === 'instant'), String(behaviors)).to.equal(true);
    } finally {
      Element.prototype.scrollTo = scrollTo;
      Element.prototype.scrollIntoView = scrollIntoView;
      await setReducedMotion('no-preference');
      restore();
    }
  });

  it('honors the composite focus-ring shorthand on a rendered highlight action', async () => {
    const { el, restore } = await loadWithMarkup('<p>Ada wrote the first program.</p>');
    try {
      el.style.setProperty('--lr-focus-ring', '5px dashed rgb(1, 2, 3)');
      el.highlights = [{
        id: 'ada',
        label: 'Ada passage',
        anchor: { kind: 'text-quote', quote: 'Ada wrote' },
      }];
      await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null);
      const action = el.shadowRoot!.querySelector('[part="highlight-action"]') as HTMLButtonElement;
      await focusByKeyboard(action);
      expect(action.matches(':focus-visible')).to.equal(true);
      const computed = getComputedStyle(action);
      expect(computed.outlineStyle).to.equal('dashed');
      expect(computed.outlineWidth).to.equal('5px');
      expect(computed.outlineColor).to.equal('rgb(1, 2, 3)');
    } finally {
      restore();
    }
  });

  it('names an unlabeled cross-inline quote action by position and scrolls its element ancestor', async () => {
    const { el, restore } = await loadWithMarkup('<p>Ada <strong>wrote</strong> the first program.</p>');
    try {
      const paragraph = el.shadowRoot!.querySelector('[part="content"] p') as HTMLElement;
      let scrolls = 0;
      paragraph.scrollIntoView = () => { scrolls++; };
      el.highlights = [{
        id: 'cross-inline',
        anchor: { kind: 'text-quote', quote: 'Ada wrote' },
      }];
      await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null);
      const action = el.shadowRoot!.querySelector('[part="highlight-action"]') as HTMLButtonElement;
      expect(action.getAttribute('aria-label')).to.equal('Highlight 1 of 1');

      const eventPromise = oneEvent(el, 'lr-highlight-activate');
      action.click();
      expect((await eventPromise).detail).to.deep.equal({ highlightId: 'cross-inline' });
      expect(scrolls).to.equal(1);
    } finally {
      restore();
    }
  });

  it('renders native actions only for text-quote highlights that resolve in the current document', async () => {
    const { el, restore } = await loadWithMarkup('<p>Ada wrote the first program.</p>');
    try {
      el.highlights = [
        {
          id: 'missing',
          label: 'Missing passage',
          anchor: { kind: 'text-quote', quote: 'This passage is absent' },
        },
        {
          id: 'ada',
          label: 'Ada passage',
          anchor: { kind: 'text-quote', quote: 'Ada wrote' },
        },
      ];
      await el.updateComplete;
      await aTimeout(0);
      await el.updateComplete;
      const actions = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="highlight-action"]');
      expect(actions).to.have.lengthOf(1);
      expect(actions[0]!.textContent).to.equal('Ada passage');
      const eventPromise = oneEvent(el, 'lr-highlight-activate');
      actions[0]!.click();
      expect((await eventPromise).detail).to.deep.equal({ highlightId: 'ada' });
    } finally {
      restore();
    }
  });

  it('synchronously drops a same-id action when its replacement anchor no longer resolves', async () => {
    const { el, restore } = await loadWithMarkup('<p>Ada wrote the first program.</p>');
    try {
      el.highlights = [{
        id: 'same',
        label: 'Present passage',
        anchor: { kind: 'text-quote', quote: 'Ada wrote' },
      }];
      await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null);

      el.highlights = [{
        id: 'same',
        label: 'Missing passage',
        anchor: { kind: 'text-quote', quote: 'This text is absent' },
      }];
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length).to.equal(0);
    } finally {
      restore();
    }
  });

  it('does not expose an unresolved duplicate-id highlight through a resolved sibling', async () => {
    const { el, restore } = await loadWithMarkup('<p>Ada wrote the first program.</p>');
    try {
      el.highlights = [
        {
          id: 'duplicate',
          label: 'Present passage',
          anchor: { kind: 'text-quote', quote: 'Ada wrote' },
        },
        {
          id: 'duplicate',
          label: 'Missing passage',
          anchor: { kind: 'text-quote', quote: 'This text is absent' },
        },
      ];
      await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null);
      const actions = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="highlight-action"]');
      expect(actions).to.have.lengthOf(1);
      expect(actions[0]!.textContent).to.equal('Present passage');
    } finally {
      restore();
    }
  });

  it('keeps highlight actions absent while the first document is loading, then exposes resolved ones', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    let finishConversion: ((value: { value: string; messages: unknown[] }) => void) | undefined;
    useLibrary(el, {
      mammoth: {
        convertToHtml: () => new Promise<{ value: string; messages: unknown[] }>((resolve) => {
          finishConversion = resolve;
        }),
      },
      DOMPurify: { sanitize: (value: string) => value },
    });
    const restore = stubFetch(BUFFER);
    try {
      el.highlights = [{
        id: 'ada',
        label: 'Ada passage',
        anchor: { kind: 'text-quote', quote: 'Ada wrote' },
      }];
      el.src = 'https://example.test/report.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="spinner"]') !== null);
      expect((el.shadowRoot!.querySelector('[part="highlight-action"]')) == null).to.be.true;
      await waitUntil(() => finishConversion !== undefined);
      finishConversion!({ value: '<p>Ada wrote the first program.</p>', messages: [] });
      await waitUntil(
        () => el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length === 1,
      );
      expect(el.shadowRoot!.querySelector('[part="highlight-action"]')!.textContent).to.equal('Ada passage');
    } finally {
      restore();
    }
  });

  it('never renders a stale resolved highlight action while src starts loading a replacement', async () => {
    const { el, restore } = await loadWithMarkup('<p>Ada wrote the first program.</p>');
    let finishConversion: ((value: { value: string; messages: unknown[] }) => void) | undefined;
    let sawStaleLoadingAction = false;
    const observer = new MutationObserver(() => {
      if (
        el.shadowRoot!.querySelector('[part="spinner"]')
        && el.shadowRoot!.querySelector('[part="highlight-action"]')
      ) {
        sawStaleLoadingAction = true;
      }
    });
    observer.observe(el.shadowRoot!, { childList: true, subtree: true });
    try {
      el.highlights = [{
        id: 'ada',
        label: 'Ada passage',
        anchor: { kind: 'text-quote', quote: 'Ada wrote' },
      }];
      await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null);
      useLibrary(el, {
        mammoth: {
          convertToHtml: () => new Promise<{ value: string; messages: unknown[] }>((resolve) => {
            finishConversion = resolve;
          }),
        },
        DOMPurify: { sanitize: (value: string) => value },
      });
      el.src = 'https://example.test/replacement.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="spinner"]') !== null);
      await aTimeout(0);
      expect(sawStaleLoadingAction).to.be.false;
      expect(el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length).to.equal(0);
      await waitUntil(() => finishConversion !== undefined);
      finishConversion!({ value: '<p>A replacement document.</p>', messages: [] });
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]')?.textContent?.includes('replacement') === true);
    } finally {
      observer.disconnect();
      finishConversion?.({ value: '<p>A replacement document.</p>', messages: [] });
      restore();
    }
  });

  it('does not retain a resolved highlight action across disconnect and reconnect loading', async () => {
    const { el, restore } = await loadWithMarkup('<p>Ada wrote the first program.</p>');
    const reconnectHost = document.createElement('div');
    document.body.append(reconnectHost);
    let finishConversion: ((value: { value: string; messages: unknown[] }) => void) | undefined;
    try {
      el.highlights = [{
        id: 'ada',
        label: 'Ada passage',
        anchor: { kind: 'text-quote', quote: 'Ada wrote' },
      }];
      await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null);
      useLibrary(el, {
        mammoth: {
          convertToHtml: () => new Promise<{ value: string; messages: unknown[] }>((resolve) => {
            finishConversion = resolve;
          }),
        },
        DOMPurify: { sanitize: (value: string) => value },
      });
      el.remove();
      await aTimeout(0); // a genuine disconnect: the highlight actions are released a microtask later
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length).to.equal(0);
      reconnectHost.append(el);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="spinner"]') !== null);
      expect(el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length).to.equal(0);
      await waitUntil(() => finishConversion !== undefined);
      finishConversion!({ value: '<p>A replacement document.</p>', messages: [] });
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]')?.textContent?.includes('replacement') === true);
    } finally {
      finishConversion?.({ value: '<p>A replacement document.</p>', messages: [] });
      reconnectHost.remove();
      restore();
    }
  });

  it('emits lr-text-select with a text-quote anchor on selection', async () => {
    const { el, restore } = await loadWithMarkup('<p>The quick brown fox jumps over the lazy dog.</p>');
    const originalGetSelection = window.getSelection;
    try {
      const paragraph = el.shadowRoot!.querySelector('[part="content"] p')!;
      const textNode = paragraph.firstChild!;
      const range = document.createRange();
      range.setStart(textNode, 10);
      range.setEnd(textNode, 15);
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
      const listener = oneEvent(el, 'lr-text-select');
      (paragraph as HTMLElement).dispatchEvent(new MouseEvent('pointerup', { bubbles: true, composed: true }));
      const event = (await listener) as CustomEvent<{ text: string; anchor: unknown }>;
      expect(event.detail.text).to.equal('brown');
    } finally {
      window.getSelection = originalGetSelection;
      restore();
    }
  });

  it('reads selection and binds selectionchange in its owner document after cross-realm adoption', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    useLibrary(el, {
      mammoth: {
        convertToHtml: () => Promise.resolve({
          value: '<p>The quick brown fox.</p>',
          messages: [],
        }),
      },
      DOMPurify: { sanitize: (value: string) => value },
    });
    const restore = stubFetch(BUFFER, true, frameWindow);
    frameDocument.body.append(el);
    try {
      el.src = 'https://example.test/report.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"] p') !== null);
      const paragraph = el.shadowRoot!.querySelector('[part="content"] p')!;
      const text = paragraph.firstChild!;
      const range = frameDocument.createRange();
      range.setStart(text, 10);
      range.setEnd(text, 15);
      const originalGetSelection = frameWindow.getSelection;
      frameWindow.getSelection = (() => ({
        getComposedRanges: () => [{
          startContainer: range.startContainer,
          startOffset: range.startOffset,
          endContainer: range.endContainer,
          endOffset: range.endOffset,
        }],
        getRangeAt: () => range,
        isCollapsed: false,
        rangeCount: 1,
      })) as unknown as typeof frameWindow.getSelection;
      const events: CustomEvent[] = [];
      el.addEventListener('lr-text-select', (event) => events.push(event as CustomEvent));
      try {
        paragraph.dispatchEvent(new MouseEvent('pointerup', {
          bubbles: true,
          composed: true,
        }));
        await twoFrames();
        expect(events).to.have.lengthOf(1);
        expect(events[0]!.detail.text).to.equal('brown');
      } finally {
        frameWindow.getSelection = originalGetSelection;
      }
    } finally {
      el.remove();
      iframe.remove();
      restore();
    }
  });

  it('skips a non-text-quote highlight and a text-quote highlight that resolves to nothing', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    try {
      el.highlights = [
        { id: 'h-page', anchor: { kind: 'page', page: 1 } },
        { id: 'h-miss', anchor: { kind: 'text-quote', quote: 'not present anywhere' } },
        { id: 'h-hit', anchor: { kind: 'text-quote', quote: 'world' } },
      ];
      await el.updateComplete;
      expect(highlightPainted(el)).to.be.true;
    } finally {
      restore();
    }
  });

  it('marks the highlight matching activeHighlightId as the active one', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    try {
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      el.activeHighlightId = 'h1';
      await el.updateComplete;
      expect(activeHighlightPainted(el)).to.be.true;
    } finally {
      restore();
    }
  });

  it('bounds active-id inspection and retains an active quote inside the candidate cap', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    try {
      let idReads = 0;
      el.highlights = Array.from({ length: 50_000 }, (_, index) => ({
        get id() {
          idReads++;
          return index === 999 ? 'active-at-cap' : `ordinary-${index}`;
        },
        anchor: { kind: 'text-quote' as const, quote: index === 999 ? 'world' : 'Hello' },
      }));
      el.activeHighlightId = 'active-at-cap';
      await el.updateComplete;

      const resolved = (el as unknown as { resolvedHighlightRanges: unknown[] }).resolvedHighlightRanges;
      expect(resolved).to.have.length(100);
      expect(idReads).to.be.at.most(HIGHLIGHT_SNAPSHOT_LIMIT + 1);
      expect(activeHighlightPainted(el)).to.be.true;
    } finally {
      restore();
    }
  });

  it('falls back to <mark>-wrapped highlights, stamping a highlight part, without the CSS Custom Highlight API', async () => {
    const originalHighlight = (globalThis as { Highlight?: unknown }).Highlight;
    (globalThis as { Highlight?: unknown }).Highlight = undefined;
    try {
      const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
      useLibrary(el, {
        mammoth: { convertToHtml: () => Promise.resolve({ value: '<p>Hello world</p>', messages: [] }) },
        DOMPurify: { sanitize: (value: string) => value },
      });
      const restore = stubFetch(BUFFER);
      try {
        el.src = 'https://example.test/report.docx';
        await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
        el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
        await el.updateComplete;
        const mark = el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-tone="accent"]');
        expect(mark !== null).to.equal(true);
        expect(mark!.getAttribute('part')).to.equal('highlight');
      } finally {
        restore();
      }
    } finally {
      (globalThis as { Highlight?: unknown }).Highlight = originalHighlight;
    }
  });

  it('repaints fallback <mark> highlights cleanly when activeHighlightId or highlights change', async () => {
    const originalHighlight = (globalThis as { Highlight?: unknown }).Highlight;
    (globalThis as { Highlight?: unknown }).Highlight = undefined;
    try {
      const { el, restore } = await loadWithMarkup('<p>Alpha beta gamma delta epsilon</p>');
      try {
        el.highlights = [
          { id: 'h1', tone: 'accent', anchor: { kind: 'text-quote', quote: 'beta' } },
          { id: 'h2', tone: 'warning', anchor: { kind: 'text-quote', quote: 'delta' } },
        ];
        el.activeHighlightId = 'h1';
        await el.updateComplete;
        expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-active"]')?.textContent).to.equal('beta');

        el.activeHighlightId = 'h2';
        await el.updateComplete;
        expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-accent"]')?.textContent).to.equal('beta');
        expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-warning"]')?.textContent).to.equal('delta');
        expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-active"]')?.textContent).to.equal('delta');

        expectLocaleFallback('fr', ['docxViewerLabel', 'loadingDocument', 'highlightOfTotal', 'scrollerLabel']);
        el.locale = 'fr';
        await el.updateComplete;
        expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-accent"]')?.textContent).to.equal('beta');
        expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-warning"]')?.textContent).to.equal('delta');
        expect(el.shadowRoot!.querySelector('[part="content"] mark[data-lr-highlight-name="lr-highlight-active"]')?.textContent).to.equal('delta');
      } finally {
        restore();
      }
    } finally {
      (globalThis as { Highlight?: unknown }).Highlight = originalHighlight;
    }
  });

  it('removes fallback mark transitions under reduced motion', async () => {
    const globals = globalThis as { Highlight?: unknown };
    const originalHighlight = globals.Highlight;
    globals.Highlight = undefined;
    try {
      await setReducedMotion('no-preference');
      const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
      try {
        el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
        await el.updateComplete;
        const mark = el.shadowRoot!.querySelector<HTMLElement>('[part="content"] mark[data-lr-highlight-tone]')!;
        expect(getComputedStyle(mark).transitionProperty.split(', ')).to.include('background-color');
        await setReducedMotion('reduce');
        expect(getComputedStyle(mark).transitionProperty).to.equal('none');
      } finally {
        restore();
      }
    } finally {
      globals.Highlight = originalHighlight;
      await setReducedMotion('no-preference');
    }
  });

  it('renders a neutral-tone highlight with real contrast against the ambient content background', async () => {
    const originalHighlight = (globalThis as { Highlight?: unknown }).Highlight;
    (globalThis as { Highlight?: unknown }).Highlight = undefined;
    try {
      const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
      useLibrary(el, {
        mammoth: { convertToHtml: () => Promise.resolve({ value: '<p>Hello world</p>', messages: [] }) },
        DOMPurify: { sanitize: (value: string) => value },
      });
      const restore = stubFetch(BUFFER);
      try {
        el.src = 'https://example.test/report.docx';
        await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
        el.highlights = [{ id: 'h1', tone: 'neutral', anchor: { kind: 'text-quote', quote: 'world' } }];
        await el.updateComplete;
        const mark = el.shadowRoot!.querySelector<HTMLElement>('[part="content"] mark[data-lr-highlight-tone="neutral"]')!;

        // `neutral` is a first-class documented tone. [part='content'] paints no background of its
        // own, so it shows [part='base']'s --lr-color-surface -- falling the neutral highlight
        // back to that same token renders it with zero contrast, i.e. visibly unhighlighted.
        const probe = document.createElement('span');
        probe.setAttribute('style', 'background: var(--lr-color-surface)');
        el.shadowRoot!.appendChild(probe);
        const ambient = getComputedStyle(probe).backgroundColor;
        probe.remove();
        expect(getComputedStyle(mark).backgroundColor).to.not.equal(ambient);
        expect(getComputedStyle(mark).backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');

        // Still fully retunable through the documented cssprop. `mark` is already rendered and
        // painted, so this is a live change to a transition-eligible property (background-color
        // eases over --lr-transition-fast) -- poll for the retinted value instead of reading
        // synchronously.
        el.style.setProperty('--lr-docx-viewer-highlight-neutral-bg', 'rgb(9, 8, 7)');
        await waitUntil(
          () => getComputedStyle(mark).backgroundColor === 'rgb(9, 8, 7)',
          'the neutral highlight never retinted to rgb(9, 8, 7)',
        );
      } finally {
        restore();
      }
    } finally {
      (globalThis as { Highlight?: unknown }).Highlight = originalHighlight;
    }
  });

  it('stamps the fallback part when its adopted owner registry rejects CSS highlight registration', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const ownerDocument = iframe.contentDocument!;
    const ownerWindow = iframe.contentWindow!;
    const ambientHighlight = Object.getOwnPropertyDescriptor(window, 'Highlight');
    const ambientCss = Object.getOwnPropertyDescriptor(window, 'CSS');
    const ownerHighlight = Object.getOwnPropertyDescriptor(ownerWindow, 'Highlight');
    const ownerCss = Object.getOwnPropertyDescriptor(ownerWindow, 'CSS');
    const ambientCssValue = window.CSS;
    class AmbientHighlight extends Set<Range> {
      priority = 0;
    }
    const cssWithHighlights = Object.create(ambientCssValue ?? null) as typeof window.CSS & {
      highlights: Map<string, AmbientHighlight>;
    };
    Object.defineProperty(cssWithHighlights, 'highlights', { value: new Map() });
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    el.remove();
    let restoreFetch: (() => void) | undefined;

    try {
      Object.defineProperty(window, 'Highlight', {
        configurable: true,
        value: AmbientHighlight,
      });
      Object.defineProperty(window, 'CSS', {
        configurable: true,
        value: cssWithHighlights,
      });
      Object.defineProperty(ownerWindow, 'Highlight', {
        configurable: true,
        value: AmbientHighlight,
      });
      Object.defineProperty(ownerWindow, 'CSS', {
        configurable: true,
        value: {
          highlights: {
            set() {
              throw new Error('owner registry rejected highlight registration');
            },
          },
        },
      });
      expect(supportsCustomHighlights(document)).to.be.true;
      expect(supportsCustomHighlights(ownerDocument)).to.be.true;

      useLibrary(el, {
        mammoth: {
          convertToHtml: () => Promise.resolve({ value: '<p>Hello world</p>', messages: [] }),
        },
        DOMPurify: { sanitize: (value: string) => value },
      });
      restoreFetch = stubFetch(BUFFER, true, ownerWindow);
      ownerDocument.body.append(ownerDocument.adoptNode(el));
      el.src = 'https://example.test/report.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      await el.updateComplete;

      const mark = el.shadowRoot!.querySelector(
        '[part="content"] mark[data-lr-highlight-tone="accent"]',
      );
      expect(supportsCustomHighlights(ownerDocument)).to.be.false;
      expect(mark !== null).to.equal(true);
      expect(mark!.getAttribute('part')).to.equal('highlight');
    } finally {
      el.remove();
      restoreFetch?.();
      if (ambientHighlight) Object.defineProperty(window, 'Highlight', ambientHighlight);
      else Reflect.deleteProperty(window, 'Highlight');
      if (ambientCss) Object.defineProperty(window, 'CSS', ambientCss);
      else Reflect.deleteProperty(window, 'CSS');
      if (ownerHighlight) Object.defineProperty(ownerWindow, 'Highlight', ownerHighlight);
      else Reflect.deleteProperty(ownerWindow, 'Highlight');
      if (ownerCss) Object.defineProperty(ownerWindow, 'CSS', ownerCss);
      else Reflect.deleteProperty(ownerWindow, 'CSS');
      iframe.remove();
    }
  });

  it('lets component-scoped properties theme fallback highlights and search states', async () => {
    const originalHighlight = (globalThis as { Highlight?: unknown }).Highlight;
    (globalThis as { Highlight?: unknown }).Highlight = undefined;
    const { el, restore } = await loadWithMarkup('<p>Hello world Hello</p>');
    try {
      el.style.setProperty('--lr-docx-viewer-highlight-accent-bg', 'rgb(1, 2, 3)');
      el.style.setProperty('--lr-docx-viewer-search-match-bg', 'rgb(4, 5, 6)');
      el.style.setProperty('--lr-docx-viewer-search-match-active-bg', 'rgb(7, 8, 9)');
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      await el.updateComplete;
      const highlight = el.shadowRoot!.querySelector<HTMLElement>(
        '[part="content"] mark[data-lr-highlight-tone="accent"]',
      );
      expect(highlight !== null).to.equal(true);
      expect(getComputedStyle(highlight!).backgroundColor).to.equal('rgb(1, 2, 3)');

      await el.search('Hello');
      const matches = Array.from(
        el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="search-match"]'),
      );
      expect(matches.length).to.equal(2);
      const active = matches.find((match) => match.getAttribute('part')?.includes('search-match-active'));
      const inactive = matches.find((match) => !match.getAttribute('part')?.includes('search-match-active'));
      expect(active !== undefined).to.equal(true);
      expect(inactive !== undefined).to.equal(true);
      expect(getComputedStyle(active!).backgroundColor).to.equal('rgb(7, 8, 9)');
      expect(getComputedStyle(inactive!).backgroundColor).to.equal('rgb(4, 5, 6)');
    } finally {
      restore();
      (globalThis as { Highlight?: unknown }).Highlight = originalHighlight;
    }
  });

  describe('canonical -bg/-color custom properties after alias retirement', () => {
    const tones = ['accent', 'success', 'warning', 'danger', 'neutral'] as const;
    const colorFor = (index: number): string => `rgb(${index + 1}, ${index + 2}, ${index + 3})`;
    const declarations = (legacy: boolean, offset: number): [string, string][] => {
      const bg = legacy ? 'background' : 'bg';
      return [
        [`--lr-docx-viewer-table-header-${bg}`, colorFor(offset)],
        ...tones.map((tone, index): [string, string] => [
          `--lr-docx-viewer-highlight-${tone}-${bg}`,
          colorFor(offset + 1 + index),
        ]),
        [`--lr-docx-viewer-highlight-active-${bg}`, colorFor(offset + 9)],
        [`--lr-docx-viewer-search-match-${bg}`, colorFor(offset + 10)],
        [`--lr-docx-viewer-search-match-active-${bg}`, colorFor(offset + 11)],
        [`--lr-docx-viewer-search-match-active-${legacy ? 'foreground' : 'color'}`, colorFor(offset + 12)],
      ];
    };

    const paints = async (...sets: [string, string][][]): Promise<string[]> => {
      const originalHighlight = (globalThis as { Highlight?: unknown }).Highlight;
      (globalThis as { Highlight?: unknown }).Highlight = undefined;
      const { el, restore } = await loadWithMarkup(
        '<table><tr><th>Head</th></tr></table><p>alpha beta gamma delta omega Hello Hello</p>',
      );
      try {
        for (const [name, value] of sets.flat()) el.style.setProperty(name, value);
        const words = ['alpha', 'beta', 'gamma', 'delta', 'omega'];
        el.highlights = tones.map((tone, index) => ({
          id: tone,
          tone,
          anchor: { kind: 'text-quote', quote: words[index]! },
        }));
        await el.updateComplete;
        const root = el.shadowRoot!;
        const result = [getComputedStyle(root.querySelector('[part="content"] th')!).backgroundColor];
        for (const tone of tones) {
          const mark = root.querySelector(`[part="content"] mark[data-lr-highlight-tone="${tone}"]`)!;
          result.push(getComputedStyle(mark).backgroundColor);
        }
        await el.search('Hello');
        const matches = Array.from(root.querySelectorAll<HTMLElement>('[part~="search-match"]'));
        const active = matches.find((match) => match.getAttribute('part')?.includes('search-match-active'))!;
        const inactive = matches.find((match) => !match.getAttribute('part')?.includes('search-match-active'))!;
        result.push(
          getComputedStyle(inactive).backgroundColor,
          getComputedStyle(active).backgroundColor,
          getComputedStyle(active).color,
        );
        return result;
      } finally {
        restore();
        (globalThis as { Highlight?: unknown }).Highlight = originalHighlight;
      }
    };

    const expected = (offset: number): string[] => [
      colorFor(offset),
      ...tones.map((_, index) => colorFor(offset + 1 + index)),
      colorFor(offset + 10),
      colorFor(offset + 11),
      colorFor(offset + 12),
    ];

    // Active backgrounds use the native Highlight API; fallback active marks use an outline.
    const activePaint = async (...sets: [string, string][][]): Promise<string> => {
      const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
      try {
        for (const [name, value] of sets.flat()) el.style.setProperty(name, value);
        el.highlights = [{ id: 'active', anchor: { kind: 'text-quote', quote: 'world' } }];
        el.activeHighlightId = 'active';
        await el.updateComplete;
        const registry = (CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights;
        const activeRange = (): Range | undefined => [...(registry.get('lr-highlight-active') ?? [])]
          .find((range) => el.shadowRoot!.contains(range.startContainer) && range.toString() === 'world');
        await waitUntil(() => activeRange() !== undefined, 'the document owns a painted native active range');
        const target = activeRange()!.startContainer.parentElement!;
        return getComputedStyle(target, '::highlight(lr-highlight-active)').backgroundColor;
      } finally {
        restore();
      }
    };

    it('paints the native active range from its canonical background token', async () => {
      expect(await activePaint(declarations(false, 0))).to.equal(colorFor(9));
    });

    it('ignores the retired active background token', async () => {
      expect(await activePaint(declarations(true, 50))).to.equal(await activePaint());
    });

    it('prefers the canonical active background when both spellings are set', async () => {
      expect(await activePaint(declarations(true, 50), declarations(false, 0))).to.equal(colorFor(9));
    });

    it('paints the table header, every tone and both search states from the canonical names', async () => {
      expect(await paints(declarations(false, 0))).to.deep.equal(expected(0));
    });

    it('ignores the retired spellings while canonical names still paint all states', async () => {
      expect(await paints(declarations(true, 50))).to.deep.equal(await paints());
      expect(await paints(declarations(false, 0))).to.deep.equal(expected(0));
    });

    it('lets the canonical name win when both spellings are set', async () => {
      expect(await paints(declarations(true, 50), declarations(false, 0))).to.deep.equal(expected(0));
    });
  });

  it('resolves a non-accent tone through the carrier and visibly mixes it on pointer hover', async () => {
    // Each tone sets one private carrier that the resting background and the hover/active mixes all
    // read, instead of declaring `background` per tone -- a per-tone background is invisible to the
    // generic mark[data-lr-highlight-tone]:hover rule, which is why the hover used to be a
    // subtree-wide filter. This asserts the toned highlight still paints its own colour.
    const originalHighlight = (globalThis as { Highlight?: unknown }).Highlight;
    (globalThis as { Highlight?: unknown }).Highlight = undefined;
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    try {
      el.style.setProperty('--lr-docx-viewer-highlight-success-bg', 'rgb(10, 20, 30)');
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' }, tone: 'success' }];
      await el.updateComplete;
      const toned = el.shadowRoot!.querySelector<HTMLElement>(
        '[part="content"] mark[data-lr-highlight-tone="success"]',
      );
      expect(toned !== null).to.equal(true);
      const resting = getComputedStyle(toned!).backgroundColor;
      expect(resting).to.equal('rgb(10, 20, 30)');
      const box = toned!.getBoundingClientRect();
      await resetMouse();
      await sendMouse({
        type: 'move',
        position: [
          Math.round(box.left + box.width / 2),
          Math.round(box.top + box.height / 2),
        ],
      });
      await waitUntil(
        () => getComputedStyle(toned!).backgroundColor !== resting,
        'the fallback highlight mark never entered its rendered hover state',
      );
      expect(getComputedStyle(toned!).backgroundColor).to.not.equal(resting);
    } finally {
      await resetMouse();
      restore();
      (globalThis as { Highlight?: unknown }).Highlight = originalHighlight;
    }
  });

  it('does not activate a highlight when a click misses every painted range', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    try {
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      await el.updateComplete;
      let activated = false;
      el.addEventListener('lr-highlight-activate', () => {
        activated = true;
      });
      const paragraph = el.shadowRoot!.querySelector('[part="content"] p')!;
      paragraph.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, clientX: -9999, clientY: -9999 }));
      await twoFrames();
      expect(activated).to.be.false;
    } finally {
      restore();
    }
  });
});

describe('search', () => {
  for (const operation of ['search', 'next', 'previous'] as const) {
    it(`stops ${operation} when a search-change listener clears the results`, async () => {
      const { el, restore } = await loadWithMarkup('<p>cat cat</p>');
      try {
        if (operation !== 'search') expect(await el.search('cat')).to.equal(2);
        el.addEventListener('lr-search-change', () => el.clearSearch(), { once: true });
        const result = operation === 'search' ? await el.search('cat')
          : operation === 'next' ? await el.searchNext() : await el.searchPrevious();
        expect(result).to.equal(operation === 'search' ? 0 : false);
        expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.equal(0);
        expect(await el.searchNext()).to.equal(false);
      } finally { restore(); }
    });
  }

  it('creates search walkers, ranges, and marks in its owner document after adoption', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    useLibrary(el, {
      mammoth: {
        convertToHtml: () => Promise.resolve({
          value: '<p>The quick brown fox.</p>',
          messages: [],
        }),
      },
      DOMPurify: { sanitize: (value: string) => value },
    });
    const restoreFetch = stubFetch(BUFFER, true, frameWindow);
    frameDocument.body.append(el);
    const originalCreateTreeWalker = frameDocument.createTreeWalker;
    const originalCreateRange = frameDocument.createRange;
    let walkerCalls = 0;
    let rangeCalls = 0;
    try {
      el.src = 'https://example.test/report.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"] p') !== null);
      frameDocument.createTreeWalker = ((
        root: Node,
        whatToShow?: number,
        filter?: NodeFilter | null,
      ) => {
        walkerCalls++;
        return originalCreateTreeWalker.call(frameDocument, root, whatToShow, filter);
      }) as typeof frameDocument.createTreeWalker;
      frameDocument.createRange = (() => {
        rangeCalls++;
        return originalCreateRange.call(frameDocument);
      }) as typeof frameDocument.createRange;

      expect(await el.search('brown')).to.equal(1);
      expect(walkerCalls, 'bounded indexing uses its own all-node traversal').to.equal(0);
      expect(rangeCalls).to.be.greaterThan(0);
      const mark = el.shadowRoot!.querySelector<HTMLElement>('mark[part~="search-match"]');
      expect(mark !== null).to.equal(true);
      expect(mark!.ownerDocument === frameDocument).to.equal(true);
    } finally {
      frameDocument.createTreeWalker = originalCreateTreeWalker;
      frameDocument.createRange = originalCreateRange;
      el.remove();
      iframe.remove();
      restoreFetch();
    }
  });

  it('finds and counts matches, clearing state fully on src change', async () => {
    const { el, restore } = await loadWithMarkup('<p>The cat sat on the mat, said the cat.</p>');
    try {
      const count = await el.search('cat');
      expect(count).to.equal(2);
      expect(await el.searchNext()).to.be.true;
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.be.greaterThan(0);
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match-active"]').length).to.equal(1);

      el.src = '';
      await waitUntil(() => el.shadowRoot!.querySelectorAll('[part~="search-match"]').length === 0);
    } finally {
      restore();
    }
  });

  it('uses instant scrolling for an active match when reduced motion is requested', async () => {
    const originalMatchMedia = window.matchMedia;
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    let behavior: ScrollBehavior | undefined;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => true,
    })) as typeof window.matchMedia;
    HTMLElement.prototype.scrollIntoView = ((options?: boolean | ScrollIntoViewOptions) => {
      if (typeof options === 'object') behavior = options.behavior;
    }) as typeof HTMLElement.prototype.scrollIntoView;
    const { el, restore } = await loadWithMarkup('<p>The cat sat.</p>');
    try {
      expect(await el.search('cat')).to.equal(1);
      expect(behavior).to.equal('instant');
    } finally {
      restore();
      window.matchMedia = originalMatchMedia;
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    }
  });

  it('recomputes an active search and repaints highlights when the effective locale changes on a loaded document', async () => {
    const { el, restore } = await loadWithMarkup('<p>İSTANBUL bright spot</p>');
    try {
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'bright spot' } }];
      await el.updateComplete;
      expect(highlightPainted(el)).to.be.true;

      // Under the default (non-Turkish) locale, a plain-ASCII 'istanbul' should not fold-match
      // the dotted-capital-İ text -- establishing the "before" state the locale change must move.
      expect(await el.search('istanbul')).to.equal(0);

      const eventPromise = oneEvent(el, 'lr-search-change');
      const event = await withSuppressedLocaleFallbackWarning(async () => {
        el.lang = 'tr';
        const resolvedEvent = (await eventPromise) as CustomEvent<{ query: string; matchCount: number }>;
        await el.updateComplete;
        return resolvedEvent;
      });
      expect(event.detail.query).to.equal('istanbul');
      expect(event.detail.matchCount).to.equal(1);
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.equal(1);
      // The locale change also re-triggers repaintHighlights(); the earlier highlight must
      // still be painted, not dropped by the recompute.
      expect(highlightPainted(el)).to.be.true;
    } finally { restore(); }
  });

  it('case-folds with the effective locale', async () => {
    const { el, restore } = await loadWithMarkup('<p>İSTANBUL</p>');
    try {
      await withSuppressedLocaleFallbackWarning(async () => {
        el.lang = 'tr';
        await el.updateComplete;
      });
      expect(await el.search('istanbul')).to.equal(1);
    } finally { restore(); }
  });

  it('maps length-changing locale folds back to the exact raw text offsets', async () => {
    const { el, restore } = await loadWithMarkup('<p>İSTANBUL</p>');
    try {
      el.lang = 'en';
      await el.updateComplete;
      expect(await el.search('tan')).to.equal(1);
      const active = el.shadowRoot!.querySelector('[part~="search-match-active"]')!;
      expect(active.textContent).to.equal('TAN');

      expect(await el.search('i')).to.equal(1);
      expect(el.shadowRoot!.querySelector('[part~="search-match-active"]')!.textContent).to.equal('İ');
    } finally { restore(); }
  });

  it('keeps fold-expansion offsets correct across text-node boundaries and combining marks', async () => {
    const { el, restore } = await loadWithMarkup('<p>ÍS<strong>TAN</strong>BUL</p>');
    try {
      await withSuppressedLocaleFallbackWarning(async () => {
        el.lang = 'lt';
        await el.updateComplete;
      });
      expect(await el.search('stan')).to.equal(1);
      const marks = [...el.shadowRoot!.querySelectorAll('[part~="search-match"]')];
      expect(marks.map((mark) => mark.textContent).join('')).to.equal('STAN');
      expect(el.shadowRoot!.querySelector('[part~="search-match-active"]')!.textContent).to.equal('S');
    } finally { restore(); }
  });

  it('caps retained matches and paints only a bounded active window for repetitive content', async () => {
    const { el, restore } = await loadWithMarkup(`<p>${'x '.repeat(1500)}</p>`);
    try {
      let detail: { matchCount: number; matchCountExact: boolean } | undefined;
      el.addEventListener('lr-search-change', (event) => { detail = event.detail; });
      expect(await el.search('x')).to.equal(1000);
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.equal(200);
      expect(detail).to.deep.include({ matchCount: 1000, matchCountExact: false });
    } finally { restore(); }
  });

  it('fails closed before a cross-node search match would exceed the 200-mark mutation ceiling', async () => {
    const markup = `<p>${'<span>x</span>'.repeat(201)}</p>`;
    const { el, restore } = await loadWithMarkup(markup);
    try {
      expect(await el.search('x'.repeat(201))).to.equal(1);
      expect(el.shadowRoot!.querySelector('mark[part~=search-match]') === null).to.be.true;
    } finally { restore(); }
  });

  it('keeps search results while declining paint when range intersection checks fail', async () => {
    const { el, restore } = await loadWithMarkup('<p>quick <strong>brown</strong> fox</p>');
    const originalIntersectsNode = Range.prototype.intersectsNode;
    Range.prototype.intersectsNode = () => { throw new Error('intersection unavailable'); };
    try {
      expect(await el.search('quick brown')).to.equal(1);
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]')).to.have.length(0);
    } finally {
      Range.prototype.intersectsNode = originalIntersectsNode;
      restore();
    }
  });

  it('does not split an over-budget single Text node to paint a small retained match', async () => {
    const { el, restore } = await loadWithMarkup('<p></p>');
    try {
      el.shadowRoot!.querySelector('[part=content] p')!
        .append(document.createTextNode('x'.repeat(1_000_001)));
      (el as unknown as { textIndexCache: null }).textIndexCache = null;
      expect(await el.search('x')).to.equal(1_000);
      expect(el.shadowRoot!.querySelector('mark[part~=search-match]') === null).to.be.true;
    } finally { restore(); }
  });

  it('clears search marks with local text merging instead of recursive parent normalization', async () => {
    const { el, restore } = await loadWithMarkup('<p>The cat sat.</p>');
    try {
      expect(await el.search('cat')).to.equal(1);
      const paragraph = el.shadowRoot!.querySelector('[part=content] p') as HTMLElement;
      let normalizeCalls = 0;
      Object.defineProperty(paragraph, 'normalize', {
        configurable: true,
        value: () => { normalizeCalls++; },
      });
      el.clearSearch();
      expect(normalizeCalls).to.equal(0);
      expect(paragraph.childNodes).to.have.length(1);
      expect(paragraph.textContent).to.equal('The cat sat.');
    } finally { restore(); }
  });

  it('removes an empty adjacent text node while unwrapping a search mark', async () => {
    const { el, restore } = await loadWithMarkup('<p>The cat sat.</p>');
    try {
      expect(await el.search('cat')).to.equal(1);
      const paragraph = el.shadowRoot!.querySelector('[part="content"] p') as HTMLElement;
      const mark = paragraph.querySelector('mark[part~="search-match"]')!;
      const before = mark.previousSibling as Text;
      before.data = '';

      el.clearSearch();

      expect(paragraph.textContent).to.equal('cat sat.');
      expect([...paragraph.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent === ''))
        .to.have.length(0);
    } finally {
      restore();
    }
  });

  it('rejects an oversized query without normalizing it and reports a lower bound', async () => {
    const { el, restore } = await loadWithMarkup('<p>needle</p>');
    try {
      let detail: { matchCount: number; matchCountExact: boolean } | undefined;
      el.addEventListener('lr-search-change', (event) => { detail = event.detail; });
      expect(await el.search('x'.repeat(4_097))).to.equal(0);
      expect(detail).to.deep.include({ matchCount: 0, matchCountExact: false });
    } finally { restore(); }
  });

  it('wraps around in both directions', async () => {
    const { el, restore } = await loadWithMarkup('<p>cat cat cat</p>');
    try {
      expect(await el.search('cat')).to.equal(3);
      let detail: { activeIndex: number } | undefined;
      el.addEventListener('lr-search-change', (e) => (detail = (e as CustomEvent).detail));
      expect(await el.searchPrevious()).to.be.true;
      expect(detail?.activeIndex).to.equal(2);
      expect(await el.searchNext()).to.be.true;
      expect(detail?.activeIndex).to.equal(0);
    } finally {
      restore();
    }
  });

  it('navigates the same matches correctly across many consecutive searchNext calls without the document changing (shared text-index cache stays valid)', async () => {
    const { el, restore } = await loadWithMarkup('<p>cat sat cat ran cat slept cat</p>');
    try {
      expect(await el.search('cat')).to.equal(4);
      for (let step = 0; step < 10; step++) {
        expect(await el.searchNext()).to.be.true;
        const marks = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="search-match"]')];
        expect(marks).to.have.lengthOf(4);
        const activeMarks = marks.filter((mark) => mark.getAttribute('part')?.includes('search-match-active'));
        expect(activeMarks).to.have.lengthOf(1);
        // querySelectorAll returns marks in document order, so its index of the active one is
        // directly comparable to searchActiveIndex's own left-to-right match ordering.
        expect(marks.indexOf(activeMarks[0]!)).to.equal((step + 1) % 4);
      }
    } finally {
      restore();
    }
  });

  it('rebuilds the cached text index when a new document loads, without leaking the previous document\'s matches', async () => {
    const { el, restore } = await loadWithMarkup('<p>The cat sat on the mat, said the cat.</p>');
    try {
      expect(await el.search('cat')).to.equal(2);
      // Prime the shared index cache further before the document changes underneath it.
      expect(await el.searchNext()).to.be.true;
      expect(await el.searchNext()).to.be.true;

      useLibrary(el, {
        mammoth: { convertToHtml: () => Promise.resolve({ value: '<p>A brand new document about dogs.</p>', messages: [] }) },
        DOMPurify: { sanitize: (value: string) => value },
      });
      el.src = 'https://example.test/second.docx';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]')?.textContent?.includes('dogs') === true);

      // A fresh search against the new document must reflect only its own content -- if
      // getTextIndex() had reused the first document's cached corpus/entries, "cat" would still
      // report matches (or "dogs" would report none, since it isn't in the old cached text at all).
      expect(await el.search('cat')).to.equal(0);
      expect(await el.search('dogs')).to.equal(1);
      const marks = el.shadowRoot!.querySelectorAll('[part~="search-match"]');
      expect(marks).to.have.lengthOf(1);
      expect(marks[0]!.textContent).to.equal('dogs');
    } finally {
      restore();
    }
  });

  it('paints two matches that share an exact text-node boundary (binary-search offset resolution)', async () => {
    const { el, restore } = await loadWithMarkup('<p><b>cat</b><i>cat</i></p>');
    try {
      expect(await el.search('cat')).to.equal(2);
      const marks = el.shadowRoot!.querySelectorAll('[part~="search-match"]');
      expect(marks).to.have.lengthOf(2);
      expect([...marks].map((mark) => mark.textContent)).to.deep.equal(['cat', 'cat']);
    } finally {
      restore();
    }
  });

  it('resolves 0 and no-ops searchNext/searchPrevious for a query with no matches', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    try {
      expect(await el.search('nope')).to.equal(0);
      expect(await el.searchNext()).to.be.false;
      expect(await el.searchPrevious()).to.be.false;
    } finally {
      restore();
    }
  });

  it('clearSearch() clears the query, matches, and painted marks, and fires lr-search-change', async () => {
    const { el, restore } = await loadWithMarkup('<p>The cat sat on the mat.</p>');
    try {
      await el.search('cat');
      const listener = oneEvent(el, 'lr-search-change');
      el.clearSearch();
      const event = (await listener) as CustomEvent<{ query: string; matchCount: number; matchCountExact: boolean; activeIndex: number }>;
      expect(event.detail).to.deep.equal({ query: '', matchCount: 0, matchCountExact: true, activeIndex: -1 });
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.equal(0);
    } finally {
      restore();
    }
  });

  it('is accessible with an active search match', async () => {
    const { el, restore } = await loadWithMarkup('<p>The cat sat on the mat.</p>');
    try {
      await el.search('cat');
      await expect(el).to.be.accessible();
    } finally {
      restore();
    }
  });

  it('finds a match spanning multiple text nodes created by inline markup', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello <b>world</b>, cat!</p>');
    try {
      expect(await el.search('cat')).to.equal(1);
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.be.greaterThan(0);
    } finally {
      restore();
    }
  });

  it('resolves 0 when the query is empty/whitespace-only, clearing any previous matches', async () => {
    const { el, restore } = await loadWithMarkup('<p>The cat sat on the mat.</p>');
    try {
      await el.search('cat');
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.be.greaterThan(0);
      const listener = oneEvent(el, 'lr-search-change');
      const count = await el.search('   ');
      const event = (await listener) as CustomEvent<{ query: string; matchCount: number; matchCountExact: boolean; activeIndex: number }>;
      expect(count).to.equal(0);
      expect(event.detail).to.deep.equal({ query: '   ', matchCount: 0, matchCountExact: true, activeIndex: -1 });
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.equal(0);
    } finally {
      restore();
    }
  });

  it('resolves 0 when no document has loaded (no content root)', async () => {
    const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
    expect(await el.search('cat')).to.equal(0);
  });

  it('re-derives fresh ranges from the current DOM on repaint, tolerating offsets that no longer resolve to any text node', async () => {
    // A long filler prefix puts stored matches beyond the text remaining after the paragraph shrinks.
    const filler = 'Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore. ';
    const { el, restore } = await loadWithMarkup(`<p>${filler}The cat sat on the mat, said the cat.</p>`);
    try {
      expect(await el.search('cat')).to.equal(2);
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.be.greaterThan(0);

      // Repaint must tolerate stored offsets that no longer resolve in the current paragraph.
      el.shadowRoot!.querySelector('[part="content"] p')!.textContent = 'x';

      expect(await el.searchNext()).to.be.true;
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.equal(0);
      expect((el.shadowRoot!.querySelector('mark[part~="search-match-active"]')) == null).to.be.true;
    } finally {
      restore();
    }
  });
});

describe('back-compat', () => {
  it('rendering is unchanged with no anchor/search method ever called (only the heading id is additive)', async () => {
    const { el, restore } = await loadWithMarkup('<h1>Title</h1><p>Body.</p>');
    try {
      const content = el.shadowRoot!.querySelector('[part="content"]')!;
      expect(content.querySelector('h1')!.textContent).to.equal('Title');
      expect(content.querySelector('p')!.textContent).to.equal('Body.');
      expect(el.shadowRoot!.querySelectorAll('[part~="search-match"]').length).to.equal(0);
    } finally {
      restore();
    }
  });
});

it('case-folds a text-quote ANCHOR with the effective locale, matching search()', async () => {
  const { el, restore } = await loadWithMarkup('<p>İSTANBUL</p>');
  try {
    await withSuppressedLocaleFallbackWarning(async () => {
      el.lang = 'tr';
      await el.updateComplete;
      (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
      (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
      // Turkish folds "İ" to "i", not "i̇", so a root-locale fold never matches. search() already
      // passed effectiveLocale; the anchor and highlight paths did not, so the identical quote
      // resolved in lr-email-viewer and silently failed here.
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'istanbul' })).to.be.true;
    });
  } finally { restore(); }
});


it('fails closed on revoked converter diagnostics and renders a subsequent valid source', async () => {
  const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
  const messages = Proxy.revocable([], {});
  messages.revoke();
  let first = true;
  useLibrary(el, {
    mammoth: { convertToHtml: () => {
      const result = first
        ? { value: '<p>Unadmitted conversion</p>', messages: messages.proxy }
        : { value: '<p>Recovered conversion</p>', messages: [] };
      first = false;
      return Promise.resolve(result);
    } },
    DOMPurify: { sanitize: (value: string) => value },
  });
  const restore = stubFetch(BUFFER);
  try {
    let errors = 0;
    el.addEventListener('lr-render-error', () => { errors++; });
    const failed = oneEvent(el, 'lr-render-error');
    el.src = 'https://example.test/revoked-diagnostics.docx';
    await failed;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
    expect(errors).to.equal(1);
    expect(el.shadowRoot!.textContent).not.to.contain('Unadmitted conversion');
    el.src = 'https://example.test/recovered-diagnostics.docx';
    await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]')?.textContent?.includes('Recovered conversion') === true);
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    expect(errors).to.equal(1);
  } finally { restore(); }
});

describe('lr-docx-viewer remediation', () => {
  it('does not activate a highlight when a drag selection ends over it', async function () {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    try {
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      await el.updateComplete;
      await waitUntil(() => highlightPainted(el));
      const paragraph = el.shadowRoot!.querySelector('[part="content"] p')!;
      const range = document.createRange();
      range.setStart(paragraph.firstChild!, 0);
      range.setEnd(paragraph.firstChild!, 5);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      // An engine that drops a range set inside a shadow root leaves nothing to test: skip, visibly.
      if (selection.isCollapsed) {
        selection.removeAllRanges();
        this.skip();
      }
      const originalGetClientRects = Range.prototype.getClientRects;
      Range.prototype.getClientRects = (() => [new DOMRect(0, 0, 1000, 1000)] as unknown as DOMRectList) as typeof Range.prototype.getClientRects;
      let activations = 0;
      el.addEventListener('lr-highlight-activate', () => { activations++; });
      try {
        paragraph.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, clientX: 5, clientY: 5 }));
        await aTimeout(0);
        expect(activations).to.equal(0);
      } finally {
        Range.prototype.getClientRects = originalGetClientRects;
        selection.removeAllRanges();
      }
    } finally {
      restore();
    }
  });

  it('marks the activated highlight active for a pointer click as the action list does', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hello world</p>');
    const originalGetClientRects = Range.prototype.getClientRects;
    try {
      el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'world' } }];
      await el.updateComplete;
      await waitUntil(() => highlightPainted(el));
      Range.prototype.getClientRects = (() => [new DOMRect(0, 0, 1000, 1000)] as unknown as DOMRectList) as typeof Range.prototype.getClientRects;
      window.getSelection()?.removeAllRanges();
      el.shadowRoot!.querySelector('[part="content"] p')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true, composed: true, clientX: 5, clientY: 5 }),
      );
      await aTimeout(0);
      expect(el.activeHighlightId).to.equal('h1');
    } finally {
      Range.prototype.getClientRects = originalGetClientRects;
      restore();
    }
  });

  it('names the region with the default for a whitespace-only name', async () => {
    const { el, restore } = await loadWithMarkup('<p>Hi</p>');
    try {
      el.name = '   ';
      await el.updateComplete;
      const labelled = el.shadowRoot!.querySelector('[aria-label]');
      expect(labelled?.getAttribute('aria-label')?.trim().length ?? 0).to.be.greaterThan(0);
    } finally {
      restore();
    }
  });

  it('makes an overflowing document body keyboard scrollable', async () => {
    const { el, restore } = await loadWithMarkup(Array.from({ length: 80 }, (_unused, i) => `<p>Paragraph ${i}</p>`).join(''));
    try {
      el.maxHeight = '6rem';
      await el.updateComplete;
      const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
      await waitUntil(() => body.getAttribute('tabindex') === '0', 'overflowing body never became focusable');
      expect(body.getAttribute('role')).to.equal('region');
    } finally {
      restore();
    }
  });
});
