import { openedUrls } from '../../../../test/viewer-link-opens.js';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { twoFrames } from '../../../../test/frames.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-html-viewer.js';
import type { LyraHtmlViewer } from '../../lr-html-viewer.js';
import { LyraHtmlViewer as LyraHtmlViewerClass } from '../../lr-html-viewer.js';
import { __setDompurifyImporterForTesting, loadDompurify } from '../../../internal/dompurify-loader.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { getDefaultDocumentRendererRegistry, loadDocumentRenderer } from '../document-viewer/registry.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';

function response(body: string, ok = true): Response { return { ok, status: ok ? 200 : 500, statusText: ok ? 'OK' : 'Error', text: () => Promise.resolve(body) } as Response; }

describe('lr-html-viewer', () => {

  it('makes the body a named keyboard stop only while content overflows', async () => {
    const original = window.fetch;
    window.fetch = async () => response('<p>Read this paragraph.</p>'.repeat(20));
    try {
      const el = await fixture<HTMLElementTagNameMap['lr-html-viewer']>(html`
        <lr-html-viewer name="Report" max-height="100px" src="https://example.test/document.html"></lr-html-viewer>
      `);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="html"]') !== null);
      const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
      await waitUntil(() => body.getAttribute('tabindex') === '0');
      expect(body.scrollHeight).to.be.greaterThan(body.clientHeight);
      expect(body.getAttribute('role')).to.equal('region');
      // The scroll body is named for its purpose; the viewer owner keeps the viewer name.
      expect(body.getAttribute('aria-label')).to.equal('Scrollable content');
      await focusByKeyboard(body);
      expect(el.shadowRoot!.activeElement === body).to.equal(true);
      await sendKeys({ press: 'ArrowDown' });
      await waitUntil(() => body.scrollTop > 0, 'arrow key did not scroll the focused body');

      const parent = el.parentElement!;
      el.remove();
      el.name = '  ';
      el.strings = { scrollerLabel: 'Document body' };
      await el.updateComplete;
      expect(body.hasAttribute('tabindex')).to.equal(false);
      parent.append(el);
      await waitUntil(() => body.getAttribute('tabindex') === '0');
      expect(body.getAttribute('aria-label')).to.equal('Document body');

      el.maxHeight = 'none';
      await waitUntil(() => !body.hasAttribute('tabindex'));
      expect(body.scrollHeight).to.be.at.most(body.clientHeight + 1);
      expect(body.hasAttribute('role')).to.equal(false);
      expect(body.hasAttribute('aria-label')).to.equal(false);
    } finally {
      window.fetch = original;
    }
  });
  it('does not search its own empty-state text', async () => {
    const el = await fixture<LyraHtmlViewer>(html`<lr-html-viewer></lr-html-viewer>`);
    const note = el.shadowRoot!.querySelector('[part="body"]')!.textContent!.trim();
    expect(note.length).to.be.greaterThan(0);
    expect(await el.search(note.split(' ')[0]!)).to.equal(0);
  });

  afterEach(() => __setDompurifyImporterForTesting());

  it('renders an empty localized state by default', async () => {
    const el = (await fixture(html`<lr-html-viewer></lr-html-viewer>`)) as LyraHtmlViewer;
    expect(el.shadowRoot!.querySelector('.empty-note')!.textContent).to.equal('No document to display.');
  });
  it('fetches and sanitizes HTML markup', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response(`
      <style>@import url(https://example.test/a.css)</style>
      <h1 style="background:url(https://example.test/bg.png)">Safe</h1>
      <img src="https://example.test/pixel.png">
      <a href="https://example.test/nav">link</a>
      <form action="https://example.test/post"><input><button>send</button></form>
      <script>alert(1)</script>
    `))) as typeof window.fetch;
    try {
      const el = (await fixture(html`<lr-html-viewer src="https://example.test/a.html" name="Report"></lr-html-viewer>`)) as LyraHtmlViewer;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="html"] h1') !== null);
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="html"] h1')!.textContent).to.equal('Safe');
      expect((el.shadowRoot!.querySelector('[part="html"] script')) == null).to.be.true;
      const surface = el.shadowRoot!.querySelector('[part="html"]')!;
      expect(surface.querySelectorAll('style,form,input,button').length).to.equal(0);
      expect(surface.querySelectorAll('a[href]').length).to.equal(0);
      expect(surface.querySelector('h1')!.hasAttribute('style')).to.equal(false);
      expect(surface.querySelector('img')!.hasAttribute('src')).to.equal(false);
      expect(surface.textContent).to.contain('link');
      expect(surface.textContent).to.contain('send');
      expect(el.shadowRoot!.querySelector('[part="html"]')!.getAttribute('aria-label')).to.equal('Report');
    } finally { window.fetch = original; }
  });
  it('contains fixed-position sanitized content without changing ordinary inline formatting', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response(`
      <span data-fixed style="position:fixed;inset:0;z-index:2147483647">Overlay</span>
      <p>Ordinary <strong data-inline>inline text</strong>.</p>
    `))) as typeof window.fetch;
    try {
      const el = (await fixture(html`
        <lr-html-viewer
          style="inline-size:240px"
          src="https://example.test/contained.html"
        ></lr-html-viewer>
      `)) as LyraHtmlViewer;
      await waitUntil(() => el.shadowRoot!.querySelector('[data-fixed]') !== null);
      const surface = el.shadowRoot!.querySelector('[part="html"]') as HTMLElement;
      const fixed = surface.querySelector('[data-fixed]') as HTMLElement;
      const inline = surface.querySelector('[data-inline]') as HTMLElement;
      const surfaceRect = surface.getBoundingClientRect();
      const fixedRect = fixed.getBoundingClientRect();

      expect(getComputedStyle(surface).contain).to.equal('paint');
      expect(fixedRect.left).to.be.at.least(surfaceRect.left);
      expect(fixedRect.right).to.be.at.most(surfaceRect.right);
      expect(getComputedStyle(inline).display).to.equal('inline');
    } finally {
      window.fetch = original;
    }
  });
  it('makes a nonempty host aria-label the sole semantic owner and restores shadow semantics dynamically', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response('<p>Safe</p>'))) as typeof window.fetch;
    try {
      const el = (await fixture(
        html`<lr-html-viewer src="https://example.test/a.html" aria-label="Q3 report"></lr-html-viewer>`,
      )) as LyraHtmlViewer;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="html"]') !== null);
      const surface = el.shadowRoot!.querySelector('[part="html"]')!;
      expect(el.getAttribute('aria-label')).to.equal('Q3 report');
      expect(surface.hasAttribute('role')).to.be.false;
      expect(surface.hasAttribute('aria-label')).to.be.false;

      el.setAttribute('aria-label', '');
      await el.updateComplete;
      expect(surface.getAttribute('role')).to.equal('document');
      expect(surface.getAttribute('aria-label')).to.equal('');

      el.removeAttribute('aria-label');
      await el.updateComplete;
      expect(surface.getAttribute('role')).to.equal('document');
      expect(surface.getAttribute('aria-label')).to.equal('HTML document');
    } finally { window.fetch = original; }
  });
  it('lets a host aria-label override the name property and localized default', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response('<p>Safe</p>'))) as typeof window.fetch;
    try {
      const el = (await fixture(
        html`<lr-html-viewer src="https://example.test/a.html" name="Named report" aria-label="Q3 report"></lr-html-viewer>`,
      )) as LyraHtmlViewer;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="html"]') !== null);
      const surface = el.shadowRoot!.querySelector('[part="html"]')!;
      expect(surface.hasAttribute('role')).to.be.false;
      expect(surface.hasAttribute('aria-label')).to.be.false;
    } finally { window.fetch = original; }
  });
  it('preserves an explicit empty host aria-label instead of falling back to name or the localized default', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response('<p>Safe</p>'))) as typeof window.fetch;
    try {
      const el = (await fixture(
        html`<lr-html-viewer src="https://example.test/a.html" name="Named report" aria-label=""></lr-html-viewer>`,
      )) as LyraHtmlViewer;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="html"]') !== null);
      const surface = el.shadowRoot!.querySelector('[part="html"]')!;
      expect(surface.getAttribute('role')).to.equal('document');
      expect(surface.getAttribute('aria-label')).to.equal('');
    } finally { window.fetch = original; }
  });
  it('rejects unsafe URLs and emits lr-render-error with a rendered failure message for a failed fetch', async () => {
    const el = (await fixture(html`<lr-html-viewer></lr-html-viewer>`)) as LyraHtmlViewer;
    const unsafeEvent = oneEvent(el, 'lr-render-error');
    el.src = 'javascript:alert(1)';
    expect((await unsafeEvent).detail.error).to.exist;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Document URL is not allowed.');
    expect(el.shadowRoot!.querySelectorAll('[role="alert"], [role="status"], [aria-live]').length).to.equal(0);
    const original = window.fetch;
    let requests = 0;
    window.fetch = (() => {
      requests++;
      return Promise.resolve(response('', false));
    }) as typeof window.fetch;
    try {
      const eventPromise = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/b.html';
      const event = await eventPromise;
      expect(event.detail.error).to.exist;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Failed to load document.');

      el.strings = { documentPreviewFailedToLoad: 'Impossible de charger le document.' };
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Impossible de charger le document.');
      expect(requests).to.equal(1);
    } finally { window.fetch = original; }
  });
  it('keeps its loaded content across a same-task DOM move', async () => {
    const original = window.fetch;
    let calls = 0;
    window.fetch = (() => { calls++; return Promise.resolve(new Response('<p>Loaded</p>')); }) as typeof window.fetch;
    try {
      const el = await fixture<LyraHtmlViewer>(html`<lr-html-viewer src="https://example.test/a.html"></lr-html-viewer>`);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="html"]') !== null);
      el.parentElement!.append(document.createElement('span'), el);
      await twoFrames();
      expect(calls).to.equal(1);
      expect(el.shadowRoot!.querySelector('[part="html"]') !== null).to.be.true;
    } finally {
      window.fetch = original;
    }
  });
  it('reloads the same HTML source after a disconnect/reconnect', async () => {
    const original = window.fetch;
    let fetchCount = 0;
    window.fetch = (() => {
      fetchCount++;
      return Promise.resolve(response(`<p>load ${fetchCount}</p>`));
    }) as typeof window.fetch;
    try {
      const el = (await fixture(html`
        <lr-html-viewer src="https://example.test/a.html"></lr-html-viewer>
      `)) as LyraHtmlViewer;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="html"]') !== null);
      const parent = el.parentElement!;
      el.remove();
      await aTimeout(0);
      parent.append(el);
      await twoFrames();
      expect(fetchCount).to.equal(2);
      expect(el.shadowRoot!.querySelector('[part="html"]')!.textContent).to.equal('load 2');
    } finally {
      window.fetch = original;
    }
  });
  it('shows a localized missing-sanitizer error instead of a silently empty document when the optional dompurify peer is unavailable', async () => {
    expectDevWarning('lyra-dompurify-unavailable');
    __setDompurifyImporterForTesting(() => Promise.resolve(null));
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response('<p>Safe</p>'))) as typeof window.fetch;
    try {
      const el = (await fixture(html`<lr-html-viewer src="https://example.test/c.html"></lr-html-viewer>`)) as LyraHtmlViewer;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(
        'This viewer needs the optional "dompurify" package installed to render safely.',
      );
      expect((el.shadowRoot!.querySelector('[part="html"]')) == null).to.be.true;
    } finally { window.fetch = original; }
  });
  it('renders a .strings override for the empty-state message', async () => {
    const el = (await fixture(
      html`<lr-html-viewer .strings=${{ documentPreviewEmpty: 'Aucun {type} à afficher.' }}></lr-html-viewer>`,
    )) as LyraHtmlViewer;
    expect(el.shadowRoot!.querySelector('.empty-note')!.textContent).to.equal('Aucun document à afficher.');
  });
  it('is accessible', async () => { const el = await fixture(html`<lr-html-viewer></lr-html-viewer>`); await expect(el).to.be.accessible(); });
  it('is accessible once real sanitized HTML content is loaded', async () => {
    const original = window.fetch;
    window.fetch = (() =>
      Promise.resolve(response('<h1>Report</h1><p>Some <a href="https://example.test">text</a>.</p>'))) as typeof window.fetch;
    try {
      const el = (await fixture(
        html`<lr-html-viewer src="https://example.test/a.html" name="Report"></lr-html-viewer>`,
      )) as LyraHtmlViewer;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="html"] h1') !== null);
      await expect(el).to.be.accessible();
    } finally { window.fetch = original; }
  });
});

it('validates maxHeight before assigning the base custom property', async () => {
  const el = await fixture<LyraHtmlViewer>(html`<lr-html-viewer></lr-html-viewer>`);
  el.maxHeight = '10rem;position:fixed';
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.style.position).to.equal('');
  expect(base.style.getPropertyValue('--lr-html-viewer-max-height')).to.equal('');
  el.maxHeight = 'calc(10rem + 2px)';
  await el.updateComplete;
  expect(base.style.getPropertyValue('--lr-html-viewer-max-height')).to.equal('calc(10rem + 2px)');
});

describe('HTML registry', () => {
  it('forwards document anchors/highlights and advertises its text contracts', async () => {
    const definition = getDefaultDocumentRendererRegistry().get('text/html')!;
    const loaded = await loadDocumentRenderer(definition);
    const highlights: LyraHighlight[] = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'Ada' } }];
    const anchor = { kind: 'fragment' as const, id: 'section-one' };
    const host = await fixture<HTMLElement>(html`<div>${loaded.render!({
      name: 'report.html',
      mimeType: 'text/html',
      src: 'https://example.test/report.html',
      anchor,
      highlights,
    })}</div>`);
    const rendered = host.querySelector('lr-html-viewer') as LyraHtmlViewer;
    expect(rendered.anchor).to.deep.equal(anchor);
    expect(rendered.anchor).not.to.equal(anchor);
    expect(Object.isFrozen(rendered.anchor)).to.be.true;
    expect(rendered.highlights).to.deep.equal(highlights);
    expect(definition.capabilities).to.deep.equal({
      anchors: ['text-quote', 'fragment'],
      search: true,
      textSelect: true,
    });
  });
});

// -- Document-renderer registry entry ---------------------------------------

it('registers a text/html renderer whose matches() and lazy render() behave as declared', async () => {
  const { getDefaultDocumentRendererRegistry } = await import('../document-viewer/registry.js');
  const def = getDefaultDocumentRendererRegistry().get('text/html');
  expect(def, 'importing the module registers the renderer').to.exist;
  expect(def!.matches!({ name: 'page.HTML', mimeType: 'text/html', src: 'https://example.test/f' }), 'page.HTML').to.be.true;
  expect(def!.matches!({ name: 'page.htm', mimeType: 'text/html', src: 'https://example.test/f' }), 'page.htm').to.be.true;
  expect(def!.matches!({ name: 'page.md', mimeType: 'text/markdown', src: 'https://example.test/f' }), 'page.md').to.be.false;
  expect(def!.capabilities, 'capabilities are declared for host feature-detection').to.exist;

  const loaded = await loadDocumentRenderer(def!);
  const host = (await fixture(html`<div>${loaded.render!({
    name: 'page.HTML', mimeType: 'text/html', src: 'https://example.test/f',
  })}</div>`)) as HTMLElement;
  expect(host.querySelector('lr-html-viewer'), 'render() produces the viewer element').to.exist;
});

it('keeps wide preformatted content horizontally scrollable', async () => {
  const original = window.fetch;
  window.fetch = async () => new Response('<pre>' + 'column'.repeat(120) + '</pre>');
  const restore = () => { window.fetch = original; };
  try {
    const el = await fixture<LyraHtmlViewer>(html`<lr-html-viewer src="/wide.html"></lr-html-viewer>`);
    el.style.inlineSize = '200px';
    await waitUntil(() => !!el.shadowRoot!.querySelector('[part="html"] pre'));
    const surface = el.shadowRoot!.querySelector<HTMLElement>('[part="html"]')!;
    expect(surface.scrollWidth).to.be.greaterThan(surface.clientWidth);
    expect(getComputedStyle(surface).overflowX).to.equal('auto');
    surface.scrollLeft = 80;
    expect(surface.scrollLeft).to.be.greaterThan(0);
  } finally { restore(); }
});

it('gives wide sanitized content its own keyboard scroll stop and an inset focus ring', async () => {
  const original = window.fetch;
  window.fetch = async () => new Response('<pre>' + 'column'.repeat(120) + '</pre>');
  try {
    const el = await fixture<LyraHtmlViewer>(html`<lr-html-viewer src="/wide.html" name="Wide"></lr-html-viewer>`);
    el.style.inlineSize = '200px';
    await waitUntil(() => !!el.shadowRoot!.querySelector('[part="html"] pre'));
    const surface = el.shadowRoot!.querySelector<HTMLElement>('[part="html"]')!;
    await waitUntil(() => surface.tabIndex === 0, 'wide content never became a scroll stop');
    expect([surface.getAttribute('role'), surface.getAttribute('aria-label')]).to.deep.equal(['document', 'Wide']);
    await focusByKeyboard(surface);
    const style = getComputedStyle(surface);
    expect([el.shadowRoot!.activeElement === surface, style.outlineStyle, parseFloat(style.outlineOffset) < 0])
      .to.deep.equal([true, 'solid', true]);
  } finally { window.fetch = original; }
});

describe('lr-html-viewer source supersession and passive slots', () => {
  const originalFetch = window.fetch;
  afterEach(() => { window.fetch = originalFetch; });

  it('never commits a response for a src that was replaced before its update ran', async () => {
    await loadDompurify();
    let openGate: () => void = () => undefined;
    let gate: Promise<void> | undefined;
    class GatedHtmlViewer extends LyraHtmlViewerClass {
      protected override async scheduleUpdate(): Promise<unknown> {
        if (gate) await gate;
        return super.scheduleUpdate();
      }
    }
    if (!customElements.get('test-gated-html-viewer')) customElements.define('test-gated-html-viewer', GatedHtmlViewer);
    let resolveFirst: (response: Response) => void = () => undefined;
    window.fetch = ((input: RequestInfo | URL) => String(input).endsWith('/first.html')
      ? new Promise<Response>(resolve => { resolveFirst = resolve; })
      : Promise.resolve(new Response('<p>second</p>'))) as typeof fetch;
    const viewer = await fixture<GatedHtmlViewer>(html`<test-gated-html-viewer src="https://example.test/first.html"></test-gated-html-viewer>`);
    const loads: string[] = [];
    viewer.addEventListener('lr-load', () => loads.push(viewer.shadowRoot!.querySelector('[part="html"]')?.textContent?.trim() ?? ''));
    await waitUntil(() => viewer.shadowRoot!.querySelector('[part="spinner"]') !== null);
    gate = new Promise<void>(resolve => { openGate = resolve; });
    viewer.src = 'https://example.test/second.html';
    resolveFirst(new Response('<p>first</p>'));
    await aTimeout(50);
    gate = undefined;
    openGate();
    await waitUntil(() => viewer.shadowRoot!.querySelector('[part="html"]')?.textContent?.includes('second'));
    await viewer.updateComplete;
    expect(loads).to.deep.equal(['second']);
  });

  it('cannot project host children through fetched slot markup', async () => {
    window.fetch = (() => Promise.resolve(new Response('<p>Fetched</p><slot>Fallback</slot>'))) as typeof fetch;
    const viewer = await fixture<LyraHtmlViewer>(html`<lr-html-viewer src="https://example.test/slot.html"><span>Host secret</span></lr-html-viewer>`);
    await waitUntil(() => viewer.shadowRoot!.querySelector('[part="html"]') !== null);
    const content = viewer.shadowRoot!.querySelector<HTMLElement>('[part="html"]')!;
    expect(content.querySelectorAll('slot').length).to.equal(0);
    expect(content.textContent).to.contain('Fallback');
    expect(viewer.shadowRoot!.querySelectorAll('slot').length).to.equal(0);
  });

  it('routes captured external links through cancelable lr-link-activate by default and keeps them passive when links="off"', async () => {
    window.fetch = (() => Promise.resolve(new Response('<p><a href="https://example.org/page">Read</a></p>'))) as typeof fetch;
    const viewer = await fixture<LyraHtmlViewer>(html`<lr-html-viewer src="https://example.test/links.html"></lr-html-viewer>`);
    await waitUntil(() => viewer.shadowRoot!.querySelector('[part="html"] a') !== null);
    expect(viewer.links).to.equal('event');
    const link = viewer.shadowRoot!.querySelector<HTMLAnchorElement>('[part="html"] a')!;
    expect(link.hasAttribute('href')).to.equal(false);
    const activated: string[] = [];
    viewer.addEventListener('lr-link-activate', (event) => { activated.push(event.detail.href); });
    link.click();
    expect(activated).to.deep.equal(['https://example.org/page']);
    // A source assigned by a listener retires the link at once, before the next update.
    expect(openedUrls(viewer, link)).to.deep.equal(['https://example.org/page']);
    expect(openedUrls(viewer, link, () => { viewer.src = 'https://example.test/next.html'; })).to.deep.equal([]);

    const passive = await fixture<LyraHtmlViewer>(html`<lr-html-viewer links="off" src="https://example.test/links.html"></lr-html-viewer>`);
    await waitUntil(() => passive.shadowRoot!.querySelector('[part="html"]') !== null);
    expect(passive.shadowRoot!.querySelectorAll('[part="html"] a').length).to.equal(0);
  });
});
