import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-xml-viewer.js';
import type { LyraXmlViewer } from '../../lr-xml-viewer.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import { DEFAULT_MAX_RESOURCE_BYTES } from '../../../internal/resource-loader.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { stubClipboard } from '../../../../test/clipboard.js';
import { SIMPLE_XML, stubFetch, textResponse } from '../../../../test/xml-viewer-fixtures.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-xml-viewer', 'collapsed-depth');

// Search locale changes use explicit UI messages rather than triggering fallback warnings.
registerLyraLocale('fr', LYRA_DEFAULT_STRINGS);

describe('defaults', () => {
  it('defaults to empty src/xml/name, copyable false', async () => {
    const el = (await fixture(html`<lr-xml-viewer></lr-xml-viewer>`)) as LyraXmlViewer;
    expect(el.src).to.equal('');
    expect(el.xml).to.be.undefined;
    expect(el.source).to.equal(null);
    expect(el.name).to.equal('');
    expect(el.copyable).to.be.false;
  });

  it('does not throw when source is bound as a lit-html property, e.g. `.source=${x}`', async () => {
    const el = (await fixture(
      html`<lr-xml-viewer src="https://example.test/remote.xml" .source=${{ kind: 'inline', value: 'ignored' }}></lr-xml-viewer>`,
    )) as LyraXmlViewer;
    expect(el.source).to.deep.equal({ kind: 'url', url: 'https://example.test/remote.xml' });
  });

  it('exposes one discriminated source authority as inline content is set and cleared', () => {
    const el = document.createElement('lr-xml-viewer') as LyraXmlViewer;
    el.src = 'https://example.test/remote.xml';
    expect(el.source).to.deep.equal({ kind: 'url', url: 'https://example.test/remote.xml' });
    el.xml = '';
    expect(el.source).to.deep.equal({ kind: 'inline', value: '' });
    el.xml = SIMPLE_XML;
    expect(el.source).to.deep.equal({ kind: 'inline', value: SIMPLE_XML });
    el.xml = undefined;
    expect(el.source).to.deep.equal({ kind: 'url', url: 'https://example.test/remote.xml' });
  });

  it('renders the empty-document placeholder when neither src nor xml is set', async () => {
    const el = (await fixture(html`<lr-xml-viewer></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="tree"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="base"]')!.textContent).to.include('No document to display.');
  });

  it('renders the idle note with the same reset and tokenized spacing as other viewer states', async () => {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer></lr-xml-viewer>`);
    const note = el.shadowRoot!.querySelector('.empty-note') as HTMLElement;
    const style = getComputedStyle(note);
    expect(style.marginBlockStart).to.equal('0px');
    expect(style.marginBlockEnd).to.equal('0px');
    expect(parseFloat(style.paddingBlockStart)).to.be.greaterThan(0);
  });

  it('keeps the shared anchor live region visually hidden once it carries an announcement', async () => {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer></lr-xml-viewer>`);
    await el.scrollToAnchor('no-such-highlight');
    await el.updateComplete;
    const region = el.shadowRoot!.querySelector('[part="anchor-live-region"]') as HTMLElement;
    expect(region !== null, 'the mixin live region is rendered').to.equal(true);
    expect((region.textContent ?? '').trim().length).to.be.greaterThan(0);
    const rect = region.getBoundingClientRect();
    expect(rect.height, 'live-region block size stays clipped to 1px').to.be.at.most(1);
    expect(rect.width, 'live-region inline size stays clipped to 1px').to.be.at.most(1);
  });
});

describe('parsing and tree rendering', () => {
  it('indents element, text, comment, CDATA and PI rows without inline style attribute writes (style-src CSP)', async () => {
    let el!: LyraXmlViewer;
    const writes = await recordInlineStyleWrites(async () => {
      el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .xml=${'<root><!-- note --><![CDATA[raw]]><?pi body?><item>text</item></root>'}></lr-xml-viewer>`);
      await el.updateComplete;
    });
    expect(writes).to.deep.equal([]);
    const indent = (part: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!.style.getPropertyValue('padding-inline-start');
    // Non-element children share their parent element's indent: root's at depth 0, item's at depth 1.
    expect(['node', 'comment', 'cdata', 'pi'].map(indent)).to.deep.equal(Array(4).fill('calc(0 * var(--lr-space-l))'));
    expect(indent('text')).to.equal('calc(1 * var(--lr-space-l))');
  });
  it('caps expanded rows and localizes the truncation notice without rejecting the document', async () => {
    const xml = `<root>${'<item/>'.repeat(5_005)}</root>`;
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .xml=${xml}
      .strings=${{ xmlViewerLimit: 'Showing at most {count} rows.' }}></lr-xml-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="limit"]') !== null);
    expect(el.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(5_000);
    expect(el.shadowRoot!.querySelector('[part="limit"]')!.textContent).to.equal('Showing at most 5,000 rows.');
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    expect(await el.scrollToAnchor({ kind: 'node-path', path: [5_004] })).to.equal(false);
    expect(await el.search('item')).to.equal(5_005);
    expect(el.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(5_000);
    el.clearSearch();
    (el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement).click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
  });

  it('resolves revealSourceKey() false for parsed XML without a hierarchy source', async () => {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer>`);
    await el.updateComplete;
    expect(await el.revealSourceKey('k1')).to.equal(false);
    expect(el.shadowRoot!.querySelectorAll('[part="node"]').length).to.be.greaterThan(0);
  });

  it('renders one node row per element and text leaf', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    const tags = [...el.shadowRoot!.querySelectorAll('[part="tag"]')].map((t) => t.textContent);
    expect(tags).to.include('root');
    expect(tags.filter((t) => t === 'item').length).to.equal(2);
  });

  it('retints the tag name from --lr-xml-viewer-tag-color', async () => {
    const el = (await fixture(
      html`<lr-xml-viewer .xml=${SIMPLE_XML} style="--lr-xml-viewer-tag-color: rgb(1, 2, 3);"></lr-xml-viewer>`,
    )) as LyraXmlViewer;
    await el.updateComplete;
    const tag = el.shadowRoot!.querySelector('[part="tag"]') as HTMLElement;
    expect(getComputedStyle(tag).color).to.equal('rgb(1, 2, 3)');
  });

  it('renders attribute name/value pairs on an element row', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    const attrNames = [...el.shadowRoot!.querySelectorAll('[part="attribute-name"]')].map((n) => n.textContent);
    expect(attrNames).to.include('id');
  });

  it('fires lr-render-error and shows a parse-error region for malformed XML', async () => {
    const el = (await fixture(html`<lr-xml-viewer></lr-xml-viewer>`)) as LyraXmlViewer;
    const eventPromise = oneEvent(el, 'lr-render-error');
    el.xml = '<root><unclosed></root>';
    await eventPromise;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(1);
  });

  for (const fragment of ['<!-- unfinished', '<![CDATA[unfinished', '<?target unfinished']) {
    it(`reports an unterminated XML construct and recovers after replacement: ${fragment}`, async () => {
      const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer
        .strings=${{ xmlViewerParseError: 'Invalid XML input' }}></lr-xml-viewer>`);
      const error = oneEvent(el, 'lr-render-error');
      el.xml = `<root>${fragment}`;
      await error;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal('Invalid XML input');
      expect(el.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(0);
      el.xml = '<root><recovered /></root>';
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(0);
      expect(Array.from(el.shadowRoot!.querySelectorAll('[part="tag"]'), node => node.textContent)).to.include('recovered');
    });
  }

  it('renders the stable localized parse-error message, never the raw browser-engine parser diagnostic glued onto it', async () => {
    const el = (await fixture(html`<lr-xml-viewer></lr-xml-viewer>`)) as LyraXmlViewer;
    const eventPromise = oneEvent(el, 'lr-render-error');
    el.xml = '<root><unclosed></root>';
    await eventPromise;
    await el.updateComplete;
    // Exact-equality (not just "contains the localized text") is the point: the raw,
    // engine-dependent <parsererror> diagnostic (Chrome/Firefox/Safari each word this
    // completely differently) must never be appended to the stable localized message.
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('This document could not be parsed as XML.');
  });

  it('detects a parsererror nested inside the root element, not just one standing as the root itself', async () => {
    // Different browser engines shape DOMParser's synthesized error document differently: some
    // put <parsererror> as the document's own root, others nest it as the root's first child.
    // Stubbing parseFromString to return the nested shape deterministically exercises the branch
    // the currently-running engine's own <parsererror> shape does not happen to produce.
    const original = DOMParser.prototype.parseFromString;
    DOMParser.prototype.parseFromString = function (): Document {
      const doc = original.call(this, '<html></html>', 'application/xml');
      const errorEl = doc.createElementNS('http://www.w3.org/1999/xhtml', 'parsererror');
      errorEl.textContent = 'engine-specific nested diagnostic';
      doc.documentElement.appendChild(errorEl);
      return doc;
    };
    try {
      const el = (await fixture(html`<lr-xml-viewer></lr-xml-viewer>`)) as LyraXmlViewer;
      const eventPromise = oneEvent(el, 'lr-render-error');
      el.xml = SIMPLE_XML;
      await eventPromise;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('This document could not be parsed as XML.');
    } finally {
      DOMParser.prototype.parseFromString = original;
    }
  });

  it('an xml property wins over src', async () => {
    const el = (await fixture(html`<lr-xml-viewer src="https://example.test/should-not-fetch.xml"></lr-xml-viewer>`)) as LyraXmlViewer;
    el.xml = SIMPLE_XML;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="tag"]').length).to.be.greaterThan(0);
  });

  it('the deferred src-load no-ops once an xml assignment already won, without ever fetching', async () => {
    const el = (await fixture(html`<lr-xml-viewer src="https://example.test/should-not-fetch.xml"></lr-xml-viewer>`)) as LyraXmlViewer;
    let fetchCalled = false;
    const restore = stubFetch(() => {
      fetchCalled = true;
      return Promise.reject(new Error('unexpected fetch'));
    });
    try {
      el.xml = SIMPLE_XML;
      // Directly re-invokes the same private method scheduleAfterUpdate()'s queued microtask
      // would call, deterministically exercising the "a synchronous xml assignment already won"
      // guard instead of racing that microtask's actual timing (see loadFromSrc()'s doc comment).
      await (el as unknown as { loadFromSrc(): Promise<void> }).loadFromSrc();
      expect(fetchCalled).to.be.false;
      expect(el.shadowRoot!.querySelectorAll('[part="tag"]').length).to.be.greaterThan(0);
    } finally {
      restore();
    }
  });

  it('resumes the configured remote source when an inline xml override is cleared', async () => {
    let fetchCount = 0;
    const restore = stubFetch(async () => {
      fetchCount++;
      return textResponse('<remote><loaded/></remote>');
    });
    try {
      const el = (await fixture(
        html`<lr-xml-viewer src="https://example.test/remote.xml" .xml=${SIMPLE_XML}></lr-xml-viewer>`,
      )) as LyraXmlViewer;
      expect(fetchCount).to.equal(0);

      el.xml = undefined;
      await waitUntil(() => el.shadowRoot!.textContent!.includes('remote'));
      expect(fetchCount).to.equal(1);
      expect(el.shadowRoot!.textContent).to.include('loaded');
    } finally {
      restore();
    }
  });

  it('handles a synchronous DOMParser throw with the same error state as a parser-reported error', async () => {
    const original = DOMParser.prototype.parseFromString;
    DOMParser.prototype.parseFromString = function (): never {
      throw new Error('boom');
    };
    try {
      const el = (await fixture(html`<lr-xml-viewer></lr-xml-viewer>`)) as LyraXmlViewer;
      const eventPromise = oneEvent(el, 'lr-render-error');
      el.xml = SIMPLE_XML;
      const event = await eventPromise;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('This document could not be parsed as XML.');
      expect(event.detail.error).to.exist;
    } finally {
      DOMParser.prototype.parseFromString = original;
    }
  });

  it('does not mistake DOCTYPE-like text inside a comment or CDATA section for an actual doctype declaration', async () => {
    const el = (await fixture(html`<lr-xml-viewer></lr-xml-viewer>`)) as LyraXmlViewer;
    el.xml = '<root><!-- <!DOCTYPE fake> --><data><![CDATA[<!DOCTYPE alsofake>]]></data></root>';
    await el.updateComplete;
    // The scanner must skip past comment/CDATA contents wholesale rather than independently
    // spotting the "<!DOCTYPE" substring living inside them -- a false positive here would reject
    // a perfectly well-formed document with the parse-error state instead of rendering it.
    expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(0);
    const tags = [...el.shadowRoot!.querySelectorAll('[part="tag"]')].map((t) => t.textContent);
    expect(tags).to.deep.equal(['root', 'data']);
  });

  it('still finds a lowercase doctype that follows comments, CDATA and ordinary markup', async () => {
    const el = (await fixture(html`<lr-xml-viewer></lr-xml-viewer>`)) as LyraXmlViewer;
    const eventPromise = oneEvent(el, 'lr-render-error');
    el.xml = '<?xml version="1.0"?><!-- a < b --><![CDATA[<x>]]>text < more <!doctype root><root/>';
    await eventPromise;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal(
      'This document could not be parsed as XML.',
    );
  });

  it('fails closed with the parse-error state when xml is set without a browsing context', async () => {
    const el = (await fixture(html`<lr-xml-viewer></lr-xml-viewer>`)) as LyraXmlViewer;
    const ownerlessDocument = document.implementation.createHTMLDocument('ownerless');
    el.remove();
    ownerlessDocument.adoptNode(el);
    try {
      const eventPromise = oneEvent(el, 'lr-render-error');
      el.xml = SIMPLE_XML;
      const event = await eventPromise as CustomEvent<{ error: unknown }>;
      expect(event.detail.error).to.be.instanceOf(Error);
      expect((event.detail.error as Error).message).to.equal('DOMParser is unavailable without a browsing context.');
    } finally {
      el.remove();
    }
  });

  it('renders namespace-prefixed tag and attribute names exactly as authored', async () => {
    const nsXml = '<ns:root xmlns:ns="urn:example:ns"><ns:item ns:attr="v">text</ns:item></ns:root>';
    const el = (await fixture(html`<lr-xml-viewer .xml=${nsXml}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    const tags = [...el.shadowRoot!.querySelectorAll('[part="tag"]')].map((t) => t.textContent);
    expect(tags).to.deep.equal(['ns:root', 'ns:item']);
    const attrNames = [...el.shadowRoot!.querySelectorAll('[part="attribute-name"]')].map((n) => n.textContent);
    expect(attrNames).to.include('ns:attr');
  });

  it('rejects document type declarations before DOMParser can expand internal entities', async () => {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer></lr-xml-viewer>`);
    const original = DOMParser.prototype.parseFromString;
    let parseCalls = 0;
    DOMParser.prototype.parseFromString = function (...args): Document {
      parseCalls++;
      return original.apply(this, args);
    };
    try {
      const eventPromise = oneEvent(el, 'lr-render-error');
      el.xml = `<!DOCTYPE root [
        <!ENTITY a "1234567890">
        <!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">
        <!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;">
      ]><root>&c;</root>`;
      const event = await eventPromise as CustomEvent<{ error: unknown }>;
      await el.updateComplete;
      expect(parseCalls).to.equal(0);
      expect(event.detail.error).to.be.instanceOf(Error);
      expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(1);
      expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal(
        'This document could not be parsed as XML.',
      );
    } finally {
      DOMParser.prototype.parseFromString = original;
    }
  });
});

describe('loading xml via src', () => {
  it('paints a visible busy treatment while pending and replaces it with parsed content', async () => {
    let resolveFetch!: (response: Response) => void;
    const restore = stubFetch(() => new Promise<Response>((resolve) => { resolveFetch = resolve; }));
    try {
      const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer></lr-xml-viewer>`);
      el.src = 'https://example.test/pending.xml';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="spinner"]') !== null);
      const base = el.shadowRoot!.querySelector('[part="base"]')!;
      const label = el.shadowRoot!.querySelector<HTMLElement>('.viewer-loading-label')!;
      expect(base.getAttribute('aria-busy')).to.equal('true');
      expect(label.textContent).to.equal('Loading document…');
      expect(label.getBoundingClientRect().height).to.be.greaterThan(0);
      resolveFetch(textResponse(SIMPLE_XML));
      await waitUntil(() => el.shadowRoot!.querySelector('[part="tree"]') !== null);
      expect(base.getAttribute('aria-busy')).to.equal('false');
      expect(el.shadowRoot!.querySelector('[part="spinner"]') === null).to.equal(true);
    } finally {
      restore();
    }
  });

  it('fetches, parses, and renders a document reached via src', async () => {
    const restore = stubFetch(async () => textResponse(SIMPLE_XML));
    try {
      const el = (await fixture(html`<lr-xml-viewer src="https://example.test/doc.xml"></lr-xml-viewer>`)) as LyraXmlViewer;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="tree"]') !== null);
      const tags = [...el.shadowRoot!.querySelectorAll('[part="tag"]')].map((t) => t.textContent);
      expect(tags).to.include('root');
    } finally {
      restore();
    }
  });

  it('reports a generic failure message for a non-OK HTTP response', async () => {
    const restore = stubFetch(async () => textResponse('', false, 404));
    try {
      // Mounted without src first so the lr-render-error listener attaches before the load that
      // src= triggers -- setting src straight in the fixture markup risks the whole (stubbed,
      // fast-resolving) fetch settling during fixture()'s own await, before oneEvent() ever runs.
      const el = (await fixture(html`<lr-xml-viewer></lr-xml-viewer>`)) as LyraXmlViewer;
      const eventPromise = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/missing.xml';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Failed to load document.');
      expect((await eventPromise).detail.error).to.exist;
    } finally {
      restore();
    }
  });

  it('reports a distinct message when the response exceeds the resource size limit', async () => {
    const restore = stubFetch(
      async () =>
        ({
          ok: true,
          status: 200,
          statusText: 'OK',
          headers: { get: (name: string) => (name.toLowerCase() === 'content-length' ? String(DEFAULT_MAX_RESOURCE_BYTES + 1) : null) },
          text: () => Promise.resolve(''),
        }) as unknown as Response,
    );
    try {
      const el = (await fixture(html`<lr-xml-viewer src="https://example.test/huge.xml"></lr-xml-viewer>`)) as LyraXmlViewer;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('This document is too large to preview.');
    } finally {
      restore();
    }
  });

  it('re-fetches src after a disconnect/reconnect cycle', async () => {
    let fetchCount = 0;
    const restore = stubFetch(async () => {
      fetchCount++;
      return textResponse(SIMPLE_XML);
    });
    try {
      const el = (await fixture(html`<lr-xml-viewer src="https://example.test/doc.xml"></lr-xml-viewer>`)) as LyraXmlViewer;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="tree"]') !== null);
      expect(fetchCount).to.equal(1);
      const parent = el.parentNode!;
      el.remove();
      await waitUntil(() => el.shadowRoot!.querySelector('[part="tree"]') === null);
      parent.appendChild(el);
      await waitUntil(() => fetchCount === 2);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="tree"]') !== null);
      expect(fetchCount).to.equal(2);
    } finally {
      restore();
    }
  });

  it('discards a stale in-flight response once a faster later src wins', async () => {
    const pending = new Map<string, (response: Response) => void>();
    const restore = stubFetch((url) => new Promise<Response>((resolve) => { pending.set(url, resolve); }));
    try {
      const el = (await fixture(html`<lr-xml-viewer></lr-xml-viewer>`)) as LyraXmlViewer;
      el.src = 'https://example.test/first.xml';
      await waitUntil(() => pending.has('https://example.test/first.xml'));
      el.src = 'https://example.test/second.xml';
      await waitUntil(() => pending.has('https://example.test/second.xml'));

      // The second (later) request resolves first; the first (stale) request resolves after --
      // its result must never win over the second's.
      pending.get('https://example.test/second.xml')!(textResponse('<second><winner/></second>'));
      await waitUntil(() => el.shadowRoot!.querySelector('[part="tree"]') !== null);
      pending.get('https://example.test/first.xml')!(textResponse('<first><loser/></first>'));
      await el.updateComplete;

      const tags = [...el.shadowRoot!.querySelectorAll('[part="tag"]')].map((t) => t.textContent);
      expect(tags).to.include('second');
      expect(tags).to.not.include('first');
    } finally {
      restore();
    }
  });

  it('reports the same stable parse-error message for a DOCTYPE-bearing document reached via src, without ever calling DOMParser', async () => {
    const restore = stubFetch(async () => textResponse(`<!DOCTYPE root [
      <!ENTITY a "1234567890">
    ]><root>&a;</root>`));
    const original = DOMParser.prototype.parseFromString;
    let parseCalls = 0;
    DOMParser.prototype.parseFromString = function (...args): Document {
      parseCalls++;
      return original.apply(this, args);
    };
    try {
      const el = (await fixture(html`<lr-xml-viewer></lr-xml-viewer>`)) as LyraXmlViewer;
      const eventPromise = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/doctype.xml';
      await eventPromise;
      await el.updateComplete;
      expect(parseCalls).to.equal(0);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('This document could not be parsed as XML.');
    } finally {
      DOMParser.prototype.parseFromString = original;
      restore();
    }
  });

  it('rejects a disallowed src URL without ever fetching', async () => {
    let called = false;
    const restore = stubFetch(async () => {
      called = true;
      return textResponse('');
    });
    try {
      const el = (await fixture(html`<lr-xml-viewer></lr-xml-viewer>`)) as LyraXmlViewer;
      const eventPromise = oneEvent(el, 'lr-render-error');
      el.src = 'javascript:alert(1)';
      expect((await eventPromise).detail.error).to.exist;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(called).to.be.false;
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Document URL is not allowed.');
    } finally {
      restore();
    }
  });
});

describe('expandDepth and toggling', () => {
  it('builds no rows for the descendants of a collapsed node', async () => {
    const xml = '<root>' + ('<item>' + '<leaf/>'.repeat(10) + '</item>').repeat(100) + '</root>';
    const prototype = customElements.get('lr-xml-viewer')!.prototype as unknown as {
      renderNode(...args: unknown[]): unknown;
    };
    const original = prototype.renderNode;
    let calls = 0;
    prototype.renderNode = function (this: unknown, ...args: unknown[]) {
      calls++;
      return original.apply(this, args);
    };
    try {
      const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer expand-depth="1" .xml=${xml}></lr-xml-viewer>`);
      await el.updateComplete;
      calls = 0;
      el.requestUpdate();
      await el.updateComplete;
      // The root and its 100 collapsed items are rendered; their 1,000 leaves are not built.
      expect(el.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(101);
      expect(calls).to.equal(101);
    } finally {
      prototype.renderNode = original;
    }
  });

  it('collapses nodes at or beyond expand-depth, showing a child-count preview', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML} expand-depth="1"></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    const toggles = [...el.shadowRoot!.querySelectorAll('[part="toggle"]')] as HTMLButtonElement[];
    const rootToggle = toggles[0];
    expect(rootToggle!.getAttribute('aria-expanded')).to.equal('true');
  });

  it('normalizes a NaN expandDepth to 0 (fully collapsed) instead of silently disabling auto-collapse', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    el.expandDepth = NaN;
    await el.updateComplete;
    const rootToggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement;
    expect(rootToggle.getAttribute('aria-expanded')).to.equal('false');
  });

  it('leaves every node expanded when expand-depth is unset (unset regression)', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    expect(el.expandDepth).to.equal(undefined);
    const toggles = [...el.shadowRoot!.querySelectorAll('[part="toggle"]')];
    expect(toggles.length).to.be.greaterThan(0);
    expect(toggles.every((toggle) => toggle.getAttribute('aria-expanded') === 'true')).to.equal(true);
  });

  describe('retired collapsed-depth alias', () => {
    const expandedStates = (el: LyraXmlViewer): (string | null)[] =>
      [...el.shadowRoot!.querySelectorAll('[part="toggle"]')].map((toggle) => toggle.getAttribute('aria-expanded'));

    it('ignores retired collapsed-depth inputs while canonical expand-depth still controls nested rows', async () => {
      const baseline = (await fixture(
        html`<lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer>`,
      )) as LyraXmlViewer;
      const legacy = (await fixture(
        html`<lr-xml-viewer .xml=${SIMPLE_XML} collapsed-depth="0"></lr-xml-viewer>`,
      )) as LyraXmlViewer;
      Reflect.set(legacy, 'collapsedDepth', 0);
      await legacy.updateComplete;
      expect(legacy.expandDepth).to.equal(undefined);
      expect(expandedStates(legacy)).to.deep.equal(expandedStates(baseline));

      const canonical = (await fixture(
        html`<lr-xml-viewer .xml=${SIMPLE_XML} expand-depth="1"></lr-xml-viewer>`,
      )) as LyraXmlViewer;
      expect(canonical.expandDepth).to.equal(1);
      expect(expandedStates(canonical)).to.deep.equal(['true', 'false', 'false']);
    });
  });

  it('toggling a node flips its expand state and survives an xml reassignment with the same shape', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement;
    toggle.click();
    await el.updateComplete;
    expect(toggle.getAttribute('aria-expanded')).to.equal('false');
    el.xml = SIMPLE_XML.replace('First', 'Updated First');
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement).getAttribute('aria-expanded')).to.equal('false');
  });

  it('prunes a stale expandedOverrides entry once its path no longer exists after a reshape', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    const toggles = [...el.shadowRoot!.querySelectorAll('[part="toggle"]')] as HTMLButtonElement[];
    toggles[1]!.click(); // collapses the first <item>, creating an override keyed to path "[0]"
    await el.updateComplete;
    const overrides = () => (el as unknown as { expandedOverrides: Map<string, boolean> }).expandedOverrides;
    expect(overrides().has('[0]')).to.be.true;
    el.xml = '<root></root>'; // reshapes away path "[0]" entirely
    await el.updateComplete;
    expect(overrides().has('[0]')).to.be.false;
  });
});

describe('copy', () => {
  it('paints attribute syntax from the attribute color tokens', async () => {
    const el = (await fixture(html`<lr-xml-viewer
      .xml=${'<root a="b"></root>'}
      style="--lr-xml-viewer-attribute-name-color: rgb(1, 2, 3); --lr-xml-viewer-attribute-value-color: rgb(4, 5, 6)"
    ></lr-xml-viewer>`)) as LyraXmlViewer;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="attribute-name"]') !== null, 'attributes render');
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="attribute-name"]')!).color).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="attribute-value"]')!).color).to.equal('rgb(4, 5, 6)');
  });

  it('paints the copy button and node toggle from --lr-xml-viewer-action-bg', async () => {
    const el = (await fixture(html`<lr-xml-viewer
      .xml=${SIMPLE_XML}
      copyable
      style="--lr-xml-viewer-action-bg: rgb(1, 2, 3)"
    ></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    const copy = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"] [part="copy-button"]')!;
    const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!;
    expect(getComputedStyle(copy).backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(toggle).backgroundColor).to.equal('rgb(1, 2, 3)');
  });

  it('floors the copy button at the icon-button hit area', async () => {
    const el = (await fixture(html`<lr-xml-viewer
      .xml=${SIMPLE_XML}
      copyable
      style="--lr-icon-button-size: 44px"
    ></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    const box = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"] [part="copy-button"]')!.getBoundingClientRect();
    expect(box.height).to.be.at.least(44);
    expect(box.width).to.be.at.least(44);
  });

  it('clears copy feedback on its own after the feedback window elapses', async function () {
    this.timeout(5_000);
    const restore = stubClipboard(navigator, { writeText: async () => {} });
    try {
      const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML} copyable></lr-xml-viewer>`)) as LyraXmlViewer;
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector('[part="toolbar"] [part="copy-button"]') as HTMLButtonElement;
      const eventPromise = oneEvent(el, 'lr-copy');
      button.click();
      await eventPromise;
      await el.updateComplete;
      expect(button.textContent!.trim()).to.equal('Copied!');
      await waitUntil(() => button.textContent!.trim() !== 'Copied!', 'copy feedback clears after its timer', {
        timeout: 3_000,
        interval: 50,
      });
      expect(button.textContent!.trim()).to.equal('Copy');
    } finally {
      restore();
    }
  });

  it('renders a whole-document copy button and emits success only after clipboard fulfillment', async () => {
    const writes: string[] = [];
    const restore = stubClipboard(navigator, { writeText: async (text: string) => { writes.push(text); } });
    try {
      const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML} copyable></lr-xml-viewer>`)) as LyraXmlViewer;
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector('[part="toolbar"] [part="copy-button"]') as HTMLButtonElement;
      expect((button) != null).to.equal(true);
      const eventPromise = oneEvent(el, 'lr-copy');
      button.click();
      const event = await eventPromise;
      expect(event.detail).to.deep.include({ ok: true });
      expect(event.detail.text).to.include('<root>');
      expect(writes).to.deep.equal([event.detail.text]);
      await el.updateComplete;
      expect(button.textContent!.trim()).to.equal('Copied!');
    } finally {
      restore();
    }
  });

  it('uses the adopted owner clipboard and fails closed in an ownerless document', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const frameDocument = frame.contentDocument!;
    const frameWindow = frame.contentWindow! as Window & typeof globalThis;
    const ownerlessDocument = document.implementation.createHTMLDocument('ownerless');
    const mainClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const frameClipboard = Object.getOwnPropertyDescriptor(frameWindow.navigator, 'clipboard');
    const MainXMLSerializer = window.XMLSerializer;
    const FrameXMLSerializer = frameWindow.XMLSerializer;
    let mainWrites = 0;
    let mainSerializations = 0;
    let frameSerializations = 0;
    const frameWrites: string[] = [];
    class MainTrackedXMLSerializer {
      serializeToString(node: Node): string {
        mainSerializations++;
        return new MainXMLSerializer().serializeToString(node);
      }
    }
    class FrameTrackedXMLSerializer {
      serializeToString(node: Node): string {
        frameSerializations++;
        return new FrameXMLSerializer().serializeToString(node);
      }
    }
    window.XMLSerializer = MainTrackedXMLSerializer as unknown as typeof XMLSerializer;
    frameWindow.XMLSerializer = FrameTrackedXMLSerializer as unknown as typeof XMLSerializer;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => { mainWrites++; return Promise.resolve(); } },
    });
    Object.defineProperty(frameWindow.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: (text: string) => { frameWrites.push(text); return Promise.resolve(); } },
    });
    const el = (await fixture(
      html`<lr-xml-viewer .xml=${SIMPLE_XML} copyable></lr-xml-viewer>`,
    )) as LyraXmlViewer;
    const button = el.shadowRoot!.querySelector('[part="toolbar"] [part="copy-button"]') as HTMLButtonElement;

    try {
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      const copied = oneEvent(el, 'lr-copy');
      button.click();
      expect((await copied).detail).to.deep.include({ ok: true });
      expect(mainWrites).to.equal(0);
      expect(frameWrites).to.have.length(1);
      expect(frameWrites[0]).to.include('<root>');
      expect(mainSerializations).to.equal(0);
      expect(frameSerializations).to.equal(1);

      el.remove();
      ownerlessDocument.adoptNode(el);
      button.click();
      await Promise.resolve();
      expect(mainWrites).to.equal(0);
      expect(frameWrites).to.have.length(1);
      expect(mainSerializations).to.equal(0);
      expect(frameSerializations).to.equal(1);
    } finally {
      el.remove();
      window.XMLSerializer = MainXMLSerializer;
      frameWindow.XMLSerializer = FrameXMLSerializer;
      if (mainClipboard) Object.defineProperty(navigator, 'clipboard', mainClipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
      if (frameClipboard) Object.defineProperty(frameWindow.navigator, 'clipboard', frameClipboard);
      else Reflect.deleteProperty(frameWindow.navigator, 'clipboard');
      frame.remove();
    }
  });
});
