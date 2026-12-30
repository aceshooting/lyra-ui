import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-xml-viewer.js';
import type { LyraXmlViewer } from '../../lr-xml-viewer.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { stubClipboard } from '../../../../test/clipboard.js';
import { SIMPLE_XML, RSS_XML } from '../../../../test/xml-viewer-fixtures.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-xml-viewer', 'collapsed-depth');

// Search locale changes use explicit UI messages rather than triggering fallback warnings.
registerLyraLocale('fr', LYRA_DEFAULT_STRINGS);

// `search`/`searchNext`/`searchPrevious`/`clearSearch` are a purely imperative API here -- the
// same uniform contract `lr-pdf-viewer`/`lr-ebook-viewer`/`lr-notebook-viewer` implement
// (see `AnchorTargetCapabilities.search`'s doc comment in `internal/document-anchors.ts`), not a
// settable `search` property/attribute like `lr-json-viewer`'s -- a single class member can't
// be both a plain string field (readable bare) and a callable method, so this viewer, which
// mirrors the anchor-target family's search surface, picks the imperative form.
describe('search', () => {
  it('re-renders when a new query keeps the same active match index', async () => {
    const el = (await fixture(
      html`<lr-xml-viewer .xml=${'<root><first>foo</first><second>bar</second></root>'}></lr-xml-viewer>`,
    )) as LyraXmlViewer;
    await el.search('foo');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="text"][data-match]')!.textContent).to.equal('foo');

    await el.search('bar');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="text"][data-match]')!.textContent).to.equal('bar');

    await el.search('missing');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[data-match]').length).to.equal(0);
  });

  it('search() auto-expands ancestors of a match and marks data-match, even under an expand-depth', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML} expand-depth="1"></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.search('Second');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="text"][data-match]')).to.exist;
  });

  it('the imperative search() API returns a match count', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    const count = await el.search('item');
    expect(count).to.be.greaterThan(0);
  });

  it('searchNext/searchPrevious move data-active-match and clearSearch resets it', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.search('item');
    const eventPromise = oneEvent(el, 'lr-search-change');
    el.searchNext();
    await eventPromise;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-active-match]')).to.exist;
    el.clearSearch();
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[data-active-match]')) == null).to.be.true;
  });

  it('searchPrevious wraps backward, mirroring searchNext', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.search('item');
    const eventPromise = oneEvent(el, 'lr-search-change');
    el.searchPrevious();
    await eventPromise;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-active-match]')).to.exist;
  });

  it('clears whitespace queries without retaining them for locale changes', async () => {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer>`);
    await el.search('item');
    const changes: string[] = [];
    el.addEventListener('lr-search-change', ({ detail }) => changes.push(detail.query));
    expect(await el.search('   ')).to.equal(0);
    await el.updateComplete;
    el.locale = 'fr';
    await el.updateComplete;
    expect(changes).to.deep.equal(['']);
    expect(el.shadowRoot!.querySelectorAll('[data-match]').length).to.equal(0);
  });

  it('emits a canonical empty search reset when the document is replaced', async () => {
    const el = await fixture<LyraXmlViewer>(html`
      <lr-xml-viewer .xml=${'<root><item/><item/><item/></root>'}></lr-xml-viewer>
    `);
    expect(await el.search('item')).to.equal(3);
    expect(await el.searchNext()).to.be.true;
    expect(await el.searchNext()).to.be.true;

    const eventPromise = oneEvent(el, 'lr-search-change');
    el.xml = '<root><item/></root>';
    const event = await eventPromise as CustomEvent<{
      query: string;
      matchCount: number;
      matchCountExact: boolean;
      activeIndex: number;
    }>;
    await el.updateComplete;
    expect(event.detail).to.deep.equal({ query: '', matchCount: 0, matchCountExact: true, activeIndex: -1 });
    expect(el.shadowRoot!.querySelectorAll('[data-active-match]').length).to.equal(0);
  });

  it('searchNext/searchPrevious no-op when there are no matches', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    const count = await el.search('nonexistent-zzz');
    expect(count).to.equal(0);
    el.searchNext();
    el.searchPrevious();
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[data-active-match]')) == null).to.be.true;
  });

  it('reports a retained lower bound when more than 10,000 nodes match', async function () {
    this.timeout(20_000);
    const xml = `<root>${'<hit hit=""/>'.repeat(10_001)}</root>`;
    const el = (await fixture(html`<lr-xml-viewer></lr-xml-viewer>`)) as LyraXmlViewer;
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const state = el as unknown as {
      xmlState: { kind: 'loaded'; doc: Document };
      scrollActiveMatchIntoView(): Promise<void>;
    };
    state.xmlState = { kind: 'loaded', doc };
    state.scrollActiveMatchIntoView = () => Promise.resolve();
    let detail: { matchCount: number; matchCountExact: boolean } | undefined;
    el.addEventListener('lr-search-change', (event) => { detail = event.detail; });

    expect(await el.search('hit')).to.equal(10_000);
    expect(detail).to.deep.include({ matchCount: 10_000, matchCountExact: false });
  });

  it('recomputes and clamps an active search when a loaded document is replaced in place', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    expect(await el.search('item')).to.equal(2);
    expect(await el.searchNext()).to.equal(true);
    const internals = el as unknown as {
      generation: number;
      setDoc(doc: Document, generation: number): void;
    };
    const replacement = new DOMParser().parseFromString(
      '<root><item>replacement</item></root>',
      'application/xml',
    );
    const changed = oneEvent(el, 'lr-search-change');

    internals.setDoc(replacement, internals.generation);
    const event = await changed as CustomEvent<{ matchCount: number; activeIndex: number }>;
    await el.updateComplete;

    expect(event.detail).to.deep.include({ matchCount: 1, activeIndex: 0 });
  });

  // Regression: this viewer moved `data-active-match` but never scrolled, so on a document taller
  // than the viewport searchNext()/searchPrevious() silently walked matches off-screen. Every other
  // search-capable viewer here brings the active match into view.
  it('scrolls the active match into view on search and on every navigation step', async () => {
    const rows = Array.from({ length: 40 }, (_unused, i) => `<item id="${i}">row ${i}</item>`).join('');
    const el = (await fixture(
      html`<lr-xml-viewer max-height="6rem" .xml=${`<root>${rows}<needle>found</needle><needle>found</needle></root>`}></lr-xml-viewer>`,
    )) as LyraXmlViewer;
    // The capped viewer reveals the match by scrolling its own scrollport only.
    const original = HTMLElement.prototype.scrollTo;
    const scrolled: Array<string | null> = [];
    const behaviors: Array<ScrollBehavior | undefined> = [];
    HTMLElement.prototype.scrollTo = function (this: HTMLElement, options?: ScrollToOptions | number) {
      scrolled.push(this.getAttribute('part'));
      behaviors.push(typeof options === 'object' ? options.behavior : undefined);
    } as typeof HTMLElement.prototype.scrollTo;
    try {
      expect(await el.search('needle')).to.equal(2);
      expect(scrolled, 'search() brings its first match on screen').to.deep.equal(['base']);
      expect(behaviors).to.deep.equal(['smooth']);

      expect(await el.searchNext()).to.be.true;
      expect(await el.searchPrevious()).to.be.true;
      expect(scrolled.length, 'every navigation step scrolls too').to.equal(3);
      expect(el.shadowRoot!.querySelectorAll('[data-active-match]').length).to.equal(1);
    } finally {
      HTMLElement.prototype.scrollTo = original;
    }
  });

  it('does not scroll to a match once clearSearch() has followed the search', async () => {
    const rows = Array.from({ length: 60 }, (_, index) => `<item>${index}</item>`).join('');
    const el = (await fixture(
      html`<lr-xml-viewer max-height="6rem" .xml=${`<root>${rows}<needle>found</needle></root>`}></lr-xml-viewer>`,
    )) as LyraXmlViewer;
    const original = HTMLElement.prototype.scrollTo;
    let scrolls = 0;
    HTMLElement.prototype.scrollTo = (() => { scrolls += 1; }) as typeof original;
    try {
      const cleared = el.search('needle');
      el.clearSearch();
      await cleared;
      expect(scrolls).to.equal(0);
      expect(await el.search('needle')).to.equal(1);
      expect(scrolls).to.equal(1);
    } finally {
      HTMLElement.prototype.scrollTo = original;
    }
  });

  it('honors reduced motion when scrolling to the active match', async () => {
    const el = (await fixture(
      html`<lr-xml-viewer .xml=${'<root><needle>found</needle></root>'}></lr-xml-viewer>`,
    )) as LyraXmlViewer;
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    const originalMatchMedia = window.matchMedia;
    const behaviors: Array<ScrollBehavior | undefined> = [];
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement, options?: boolean | ScrollIntoViewOptions) {
      behaviors.push(typeof options === 'object' ? options.behavior : undefined);
    };
    window.matchMedia = (() => ({ matches: true }) as MediaQueryList) as typeof window.matchMedia;
    try {
      expect(await el.search('needle')).to.equal(1);
      expect(behaviors).to.deep.equal(['instant']);
    } finally {
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
      window.matchMedia = originalMatchMedia;
    }
  });

  it('recomputes an active search and re-emits lr-search-change when the effective locale changes on a loaded document', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.search('item');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[data-match]').length).to.be.greaterThan(0);

    const eventPromise = oneEvent(el, 'lr-search-change');
    el.locale = 'fr';
    const event = await eventPromise as CustomEvent<{ query: string; matchCount: number }>;
    await el.updateComplete;
    expect(event.detail.query).to.equal('item');
    expect(event.detail.matchCount).to.be.greaterThan(0);
    expect(el.shadowRoot!.querySelectorAll('[data-match]').length).to.be.greaterThan(0);
  });

  it('keeps a match-less search inactive across an effective-locale change', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    expect(await el.search('zzz-absent')).to.equal(0);
    await el.updateComplete;
    const eventPromise = oneEvent(el, 'lr-search-change');
    el.locale = 'fr';
    const event = await eventPromise as CustomEvent<{ query: string; matchCount: number; activeIndex: number }>;
    expect(event.detail).to.include({ query: 'zzz-absent', matchCount: 0, activeIndex: -1 });
    expect(el.shadowRoot!.querySelectorAll('[data-active-match]').length).to.equal(0);
  });

  it('matches only an element tag name, attribute names/values, and its own text -- never a comment, CDATA, or processing-instruction body', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${'<root><!-- secretword --><![CDATA[secretword]]><?pi secretword?><item>secretword</item></root>'}></lr-xml-viewer>`)) as LyraXmlViewer;
    const count = await el.search('secretword');
    // Only the <item> element's own text node counts as a hit -- the identical word living
    // inside the comment, CDATA section, and processing instruction is out of search's documented
    // scope and must not inflate the match count.
    expect(count).to.equal(1);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="text"][data-match]').length).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[part="comment"][data-match]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="cdata"][data-match]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="pi"][data-match]').length).to.equal(0);
  });

  it('a query matching only an attribute name (not its value) still marks that attribute-value part as matched', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    // Both <item> elements carry an "id" attribute whose own value ("1"/"2") does not contain
    // "id" -- the hit comes solely from the attribute NAME, exercising the name-matching arm of
    // computeSearch()'s attribute loop rather than the (separately tested) value-matching arm.
    const count = await el.search('id');
    expect(count).to.equal(2);
    await el.updateComplete;
    const matchedValues = [...el.shadowRoot!.querySelectorAll('[part="attribute-value"][data-match]')].map((n) => n.textContent);
    expect(matchedValues).to.deep.equal(['1', '2']);
  });

  it('search()/clearSearch() fall back to an empty search state before any document is loaded', async () => {
    const el = (await fixture(html`<lr-xml-viewer></lr-xml-viewer>`)) as LyraXmlViewer;
    const count = await el.search('anything');
    expect(count).to.equal(0);
    el.clearSearch();
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[data-match]')) == null).to.be.true;
  });
});

describe('node-path anchors', () => {
  it('resolves an element node-path and an attribute-addressing trailing segment', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${RSS_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    // Shrunk from the 5000ms/250ms defaults -- an anchor that never resolves (out-of-bounds
    // index, an unsupported kind) otherwise retries for the full real timeout before settling
    // false, which would blow past mocha's per-test timeout given two such calls below.
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    const eventPromise = oneEvent(el, 'lr-anchor-result');
    expect(await el.scrollToAnchor({ kind: 'node-path', path: [0, 1] })).to.be.true;
    const event = await eventPromise as CustomEvent<{ found: boolean }>;
    expect(event.detail).to.deep.equal({ found: true });
    expect(event.cancelable).to.be.false;
    expect(await el.scrollToAnchor({ kind: 'node-path', path: [0, 1, 0, '@href'] })).to.be.true;
    expect(await el.scrollToAnchor({ kind: 'node-path', path: [99] })).to.be.false;
    expect(await el.scrollToAnchor({ kind: 'page', page: 1 })).to.be.false;
  });

  it('resolves false for a malformed node-path: a non-@ string segment, or an @-segment mid-path', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${RSS_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    expect(await el.scrollToAnchor({ kind: 'node-path', path: ['bogus'] })).to.be.false;
    expect(await el.scrollToAnchor({ kind: 'node-path', path: ['@href', 0] })).to.be.false;
  });

  it('distinguishes the specific attribute a trailing @segment addresses, not just its owning element', async () => {
    const multiAttr = '<root><item><link href="https://a.test" rel="next" title="A">A</link></item></root>';
    const el = (await fixture(html`<lr-xml-viewer .xml=${multiAttr}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;

    expect(await el.scrollToAnchor({ kind: 'node-path', path: [0, 0, '@rel'] })).to.be.true;
    await el.updateComplete;
    const active = el.shadowRoot!.querySelectorAll('[part="attribute"][data-active]');
    // Exactly one of the three attributes is distinguished, and it is the addressed one -- a
    // consumer citing one attribute value of a multi-attribute element could otherwise not tell
    // from the rendered DOM which attribute was meant.
    expect(active.length).to.equal(1);
    expect(active[0]!.querySelector('[part="attribute-name"]')!.textContent).to.equal('rel');
    expect(getComputedStyle(active[0]! as HTMLElement).outlineStyle).to.equal('solid');

    // Re-anchoring at element granularity clears the attribute-level distinction again.
    expect(await el.scrollToAnchor({ kind: 'node-path', path: [0, 0] })).to.be.true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="attribute"][data-active]').length).to.equal(0);
  });

  it('resolves false for an empty or missing trailing attribute segment', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${RSS_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    expect(await el.scrollToAnchor({ kind: 'node-path', path: [0, 1, 0, '@'] })).to.be.false;
    expect(await el.scrollToAnchor({ kind: 'node-path', path: [0, 1, 0, '@missing'] })).to.be.false;
  });
});

describe('node cap', () => {
  it('rejects a document with more than the node cap with a resource-limit message', async () => {
    const many = `<root>${'<n/>'.repeat(50_001)}</root>`;
    const el = (await fixture(html`<lr-xml-viewer></lr-xml-viewer>`)) as LyraXmlViewer;
    const eventPromise = oneEvent(el, 'lr-render-error');
    el.xml = many;
    await eventPromise;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')).to.exist;
  });

  it('fails closed with a resource error instead of overflowing render on a deeply nested document', async () => {
    const depth = 1_500;
    const deep = `${'<n>'.repeat(depth)}leaf${'</n>'.repeat(depth)}`;
    const el = (await fixture(html`<lr-xml-viewer></lr-xml-viewer>`)) as LyraXmlViewer;
    const eventPromise = oneEvent(el, 'lr-render-error');
    el.xml = deep;
    await eventPromise;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(1);
  });
});

describe('toggle geometry', () => {
  it('floors the node toggle at the shared icon-button target size on both axes', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement;
    const style = getComputedStyle(toggle);
    expect(style.minInlineSize).to.equal('36px');
    expect(style.minBlockSize).to.equal('36px');
    const box = toggle.getBoundingClientRect();
    expect(box.width).to.be.at.least(36);
    expect(box.height).to.be.at.least(36);
  });

  it('keeps the chevron box at its own size when --lr-icon-button-size is themed below it', async () => {
    const el = (await fixture(html`
      <lr-xml-viewer .xml=${SIMPLE_XML} style="--lr-icon-button-size: 1rem"></lr-xml-viewer>
    `)) as LyraXmlViewer;
    await el.updateComplete;
    const box = el.shadowRoot!.querySelector('[part="toggle"]')!.getBoundingClientRect();
    // The target size is a floor, so lowering it never squashes the glyph box below its own
    // 1.25rem size (the same shape lr-code-block's toggle already uses).
    expect(box.width).to.equal(20);
    expect(box.height).to.equal(20);
  });

  it('mirrors a collapsed chevron for inherited RTL while keeping the expanded chevron downward', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div dir="ltr">
        <lr-xml-viewer data-lr-theme-scope
          style="--lr-transition-fast: 0ms"
          expand-depth="0"
          .xml=${SIMPLE_XML}
        ></lr-xml-viewer>
      </div>
    `);
    const el = wrapper.querySelector('lr-xml-viewer') as LyraXmlViewer;
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement;
    const chevron = toggle.querySelector('.chevron') as HTMLElement;
    const matrix = (): DOMMatrix => {
      const transform = getComputedStyle(chevron).transform;
      return transform === 'none' ? new DOMMatrix() : new DOMMatrix(transform);
    };

    expect(toggle.getAttribute('aria-expanded')).to.equal('false');
    expect(matrix().a).to.be.closeTo(1, 0.001);
    wrapper.dir = 'rtl';
    await waitUntil(() => matrix().a < -0.99);
    expect(matrix().a).to.be.closeTo(-1, 0.001);

    toggle.click();
    await el.updateComplete;
    expect(toggle.getAttribute('aria-expanded')).to.equal('true');
    expect(matrix().a).to.be.closeTo(0, 0.001);
    expect(matrix().b).to.be.closeTo(1, 0.001);
  });
});

describe('accessibility', () => {
  it('leaves a non-empty host accessible name on the host instead of duplicating a region owner', async () => {
    const el = (await fixture(html`<lr-xml-viewer aria-label="XML source" .xml=${SIMPLE_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.getAttribute('role')).to.be.null;
    expect(base.getAttribute('aria-label')).to.be.null;
    expect(el.getAttribute('aria-label')).to.equal('XML source');
  });

  it('is accessible with an expanded tree and copyable on', async () => {
    const el = await fixture(html`<lr-xml-viewer name="feed.rss" .xml=${RSS_XML} copyable></lr-xml-viewer>`);
    await expect(el).to.be.accessible();
  });
});

describe('active-match cssprop escape hatch', () => {

  async function activeMatch(style = ''): Promise<{ el: LyraXmlViewer; node: HTMLElement }> {
    const wrapper = (await fixture(html`<div style=${style}><lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer></div>`)) as HTMLElement;
    const el = wrapper.querySelector('lr-xml-viewer') as LyraXmlViewer;
    await el.updateComplete;
    await el.search('item'); // activeSearchIndex starts at 0 -> the first match node carries data-active-match
    await el.updateComplete;
    const node = el.shadowRoot!.querySelector('[part="node"][data-active-match]') as HTMLElement;
    return { el, node };
  }

  it('recolors the active-match outline from an ancestor via --lr-xml-viewer-active-match-color', async () => {
    const { node } = await activeMatch('--lr-xml-viewer-active-match-color: rgb(0, 51, 102)');
    expect(getComputedStyle(node).outlineColor).to.equal('rgb(0, 51, 102)');
  });

  it('renders byte-identical to the warning token when unset', async () => {
    const { el, node } = await activeMatch();
    expect(getComputedStyle(node).outlineColor).to.equal(
      resolvedInShadow(el, 'outline: 1px solid var(--lr-color-warning)', 'outline-color'),
    );
  });

  it('is accessible with the active-match prop themed', async () => {
    const { el } = await activeMatch('--lr-xml-viewer-active-match-color: rgb(0, 51, 102)');
    await expect(el).to.be.accessible();
  });
});

describe('non-active match cssprop escape hatch', () => {
  // Every part of this single element matches the query 'match': its tag name, its `id`
  // attribute's value, and its own text -- so one fixture exercises the node outline, the
  // tag/attribute-value background, and the text tint all at once. Two identical siblings so
  // one match is the active one (index 0) and the other stays non-active, the state this
  // describe block is about (the active one already has its own dedicated cssprop, tested
  // above).
  const MATCH_XML = '<root><match id="value-match">TextMatchHere</match><match id="value-match">TextMatchHere</match></root>';

  async function nonActiveMatch(
    style = '',
  ): Promise<{ el: LyraXmlViewer; node: HTMLElement; tag: HTMLElement; attrValue: HTMLElement; text: HTMLElement }> {
    const wrapper = (await fixture(html`<div style=${style}><lr-xml-viewer .xml=${MATCH_XML}></lr-xml-viewer></div>`)) as HTMLElement;
    const el = wrapper.querySelector('lr-xml-viewer') as LyraXmlViewer;
    await el.updateComplete;
    await el.search('match');
    await el.updateComplete;
    const nodes = [...el.shadowRoot!.querySelectorAll('[part="node"][data-match]')] as HTMLElement[];
    const node = nodes.find((n) => !n.hasAttribute('data-active-match'))!;
    const tag = el.shadowRoot!.querySelector('[part="tag"][data-match]') as HTMLElement;
    const attrValue = el.shadowRoot!.querySelector('[part="attribute-value"][data-match]') as HTMLElement;
    const text = el.shadowRoot!.querySelector('[part="text"][data-match]') as HTMLElement;
    return { el, node, tag, attrValue, text };
  }

  it('recolors a non-active match outline from --lr-xml-viewer-match-color', async () => {
    const { node } = await nonActiveMatch('--lr-xml-viewer-match-color: rgb(10, 20, 30)');
    expect(getComputedStyle(node).outlineColor).to.equal('rgb(10, 20, 30)');
  });

  it('recolors the text-match tint from the same --lr-xml-viewer-match-color', async () => {
    const { el, text } = await nonActiveMatch('--lr-xml-viewer-match-color: rgb(10, 20, 30)');
    expect(getComputedStyle(text).backgroundColor).to.equal(
      resolvedInShadow(el, 'background: color-mix(in srgb, rgb(10, 20, 30) 30%, transparent)', 'background-color'),
    );
  });

  it('recolors the tag/attribute-value match background from --lr-xml-viewer-match-bg', async () => {
    const { tag, attrValue } = await nonActiveMatch('--lr-xml-viewer-match-bg: rgb(40, 50, 60)');
    expect(getComputedStyle(tag).backgroundColor).to.equal('rgb(40, 50, 60)');
    expect(getComputedStyle(attrValue).backgroundColor).to.equal('rgb(40, 50, 60)');
  });

  it('renders byte-identical to the shared warning tokens when the cssprops are unset', async () => {
    const { el, node, tag, text } = await nonActiveMatch();
    expect(getComputedStyle(node).outlineColor).to.equal(
      resolvedInShadow(el, 'outline: 1px dashed var(--lr-color-warning)', 'outline-color'),
    );
    expect(getComputedStyle(tag).backgroundColor).to.equal(resolvedInShadow(el, 'background: var(--lr-color-warning-quiet)', 'background-color'));
    expect(getComputedStyle(text).backgroundColor).to.equal(
      resolvedInShadow(el, 'background: color-mix(in srgb, var(--lr-color-warning) 30%, transparent)', 'background-color'),
    );
  });

  it('is accessible with the non-active match outline color themed', async () => {
    const { el } = await nonActiveMatch('--lr-xml-viewer-match-color: rgb(10, 20, 30)');
    await expect(el).to.be.accessible();
  });

  it('is accessible with the non-active match background themed to a contrast-safe color', async () => {
    // A dark override here would fail axe's text-contrast check against the fixed tag/
    // attribute-value text colors -- a themed-contrast concern for the consumer choosing the
    // color, not a defect in this cssprop indirection, so this uses a pale tone (in the same
    // register as the default --lr-color-warning-quiet) to isolate the two concerns.
    const { el } = await nonActiveMatch('--lr-xml-viewer-match-bg: rgb(255, 244, 200)');
    await expect(el).to.be.accessible();
  });
});

describe('hover-rule specificity (::part() theming escape hatch)', () => {
  it("a consumer's ::part(copy-button):hover wins over the internal reveal rule", async function () {
    if (window.matchMedia('(hover: none), (pointer: coarse)').matches) this.skip();
    // The reveal rule inside the shadow root is full-specificity ((0,3,0)) and this consumer
    // selector is (0,1,1) -- it still wins, because an outer tree's declarations sort ahead of the
    // shadow tree's regardless of specificity. Read off the rendered element under a real pointer,
    // never off the stylesheet text: the previous version of this test asserted the selector shape
    // instead and passed the whole time the reveal rule itself was being out-specificitied into
    // never applying.
    const style = document.createElement('style');
    style.textContent = `lr-xml-viewer::part(copy-button):hover { opacity: 0.5; }`;
    document.head.appendChild(style);
    try {
      const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML} copyable></lr-xml-viewer>`)) as LyraXmlViewer;
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector('.row [part="copy-button"]') as HTMLElement;
      button.scrollIntoView({ block: 'center', inline: 'center' });
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const rect = button.getBoundingClientRect();
      await resetMouse();
      await sendMouse({
        type: 'move',
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      await waitUntil(
        () => getComputedStyle(button).opacity === '0.5',
        "the consumer's ::part(copy-button):hover opacity never took effect",
      );
    } finally {
      await resetMouse();
      style.remove();
    }
  });
});

describe('localization coverage', () => {
  it('relocalizes a visible parse error without emitting it again', async () => {
    const el = (await fixture(
      html`<lr-xml-viewer .strings=${{ xmlViewerParseError: 'Document XML invalide.' }}></lr-xml-viewer>`,
    )) as LyraXmlViewer;
    const eventPromise = oneEvent(el, 'lr-render-error');
    el.xml = '<root><unclosed></root>';
    await eventPromise;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Document XML invalide.');

    let repeatedErrors = 0;
    el.addEventListener('lr-render-error', () => { repeatedErrors++; });
    registerLyraLocale('fr-test-xml-error', {
      ...LYRA_DEFAULT_STRINGS,
      xmlViewerParseError: 'Impossible de lire le XML.',
    });
    el.strings = {};
    el.locale = 'fr-test-xml-error';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Impossible de lire le XML.');
    expect(repeatedErrors).to.equal(0);
  });

  it('relabels the memoized tree when a private-use catalog is registered again', async () => {
    registerLyraLocale('x-xmlt', { ...LYRA_DEFAULT_STRINGS, xmlViewerToggleNode: 'First {name}' });
    const el = (await fixture(html`<lr-xml-viewer locale="x-xmlt" .xml=${SIMPLE_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    const toggle = () => el.shadowRoot!.querySelector('[part="toggle"]')?.getAttribute('aria-label') ?? '';
    await waitUntil(() => toggle().startsWith('First'), 'the first catalog names the toggle');
    registerLyraLocale('x-xmlt', { ...LYRA_DEFAULT_STRINGS, xmlViewerToggleNode: 'Second {name}' });
    await waitUntil(() => toggle().startsWith('Second'), 'the re-registered catalog renames the toggle');
  });

  it('a registered locale supplies xmlViewerLabel without an explicit .strings override', async () => {
    registerLyraLocale('fr-test-xml-viewer', {
      ...LYRA_DEFAULT_STRINGS,
      xmlViewerLabel: 'Visionneuse XML',
    });
    const el = (await fixture(html`<lr-xml-viewer locale="fr-test-xml-viewer"></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Visionneuse XML');
  });
});

describe('stale generation guards', () => {
  it('setDoc() ignores a call carrying a generation older than the current one', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    const before = el.shadowRoot!.querySelectorAll('[part="tag"]').length;
    const staleDoc = new DOMParser().parseFromString('<other/>', 'application/xml');
    (el as unknown as { setDoc(doc: Document, generation: number): void }).setDoc(staleDoc, -1);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="tag"]').length).to.equal(before);
  });
});

describe('leaf elements (no children of any kind)', () => {
  it('uses a non-interactive alignment placeholder instead of a CSS-revealable hidden button', async () => {
    const el = (await fixture(
      html`<lr-xml-viewer .xml=${'<root><empty/><item>x</item></root>'}></lr-xml-viewer>`,
    )) as LyraXmlViewer;
    await el.updateComplete;
    const toggles = [...el.shadowRoot!.querySelectorAll('[part="toggle"]')] as HTMLButtonElement[];
    expect(toggles).to.have.lengthOf(2); // root and <item>; <empty/> owns no button at all
    const placeholder = el.shadowRoot!.querySelector('[part="toggle-placeholder"]')!;
    expect(placeholder.localName).to.equal('span');
    expect(placeholder.getAttribute('aria-hidden')).to.equal('true');
    expect(placeholder.hasAttribute('tabindex')).to.be.false;
    expect(placeholder.hasAttribute('aria-expanded')).to.be.false;
  });

  it('renders a bare root element with no children of any kind as one row, distinct from the error and no-document states', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${'<root></root>'}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    // A well-formed but entirely empty document is its own valid "loaded" render -- neither the
    // parse-error region nor the no-src/no-xml placeholder state.
    expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="tag"]').length).to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="tag"]')!.textContent).to.equal('root');
    expect(el.shadowRoot!.querySelectorAll('[part="toggle"]').length).to.equal(0);
    const placeholder = el.shadowRoot!.querySelector('[part="toggle-placeholder"]');
    expect(placeholder !== null).to.equal(true);
  });

  it('preserves an explicitly empty host aria-label on the region owner', async () => {
    const el = await fixture<LyraXmlViewer>(
      html`<lr-xml-viewer name="Named document" aria-label="" .xml=${SIMPLE_XML}></lr-xml-viewer>`,
    );
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.hasAttribute('aria-label')).to.be.true;
    expect(base.getAttribute('aria-label')).to.equal('');
  });
});

describe('comment, CDATA, and processing-instruction leaves', () => {
  const RICH_XML = '<root><!-- a comment --><![CDATA[raw <data>]]><?myapp key="value"?></root>';

  it('renders one row each for a comment, a CDATA section, and a processing instruction', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${RICH_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="comment"]')!.textContent).to.equal('<!-- a comment -->');
    expect(el.shadowRoot!.querySelector('[part="cdata"]')!.textContent).to.include('raw <data>');
    expect(el.shadowRoot!.querySelector('[part="pi"]')!.textContent).to.include('myapp');
  });

  it('preserves mixed element, text, comment, CDATA, and processing-instruction source order', async () => {
    const el = await fixture<LyraXmlViewer>(html`
      <lr-xml-viewer
        .xml=${'<root>before<a/>between<!--note--><b/><![CDATA[data]]><?app value?>after</root>'}
      ></lr-xml-viewer>
    `);
    const rows = Array.from(el.shadowRoot!.querySelectorAll(
      '[part="node"], [part="text"], [part="comment"], [part="cdata"], [part="pi"]',
    ));
    const sequence = rows.map((row) => {
      const parts = row.getAttribute('part') ?? '';
      if (parts.split(/\s+/).includes('node')) {
        return `node:${row.querySelector('[part="tag"]')?.textContent ?? ''}`;
      }
      return `${parts}:${row.textContent?.trim() ?? ''}`;
    });
    expect(sequence).to.deep.equal([
      'node:root',
      'text:before',
      'node:a',
      'text:between',
      'comment:<!--note-->',
      'node:b',
      'cdata:<![CDATA[data]]>',
      'pi:<?app value?>',
      'text:after',
    ]);
  });
});

describe('collapsed child-count preview pluralization', () => {
  it('uses the singular key for exactly one child, plural for more than one', async () => {
    const one = (await fixture(
      html`<lr-xml-viewer .xml=${'<root><only/></root>'} expand-depth="0"></lr-xml-viewer>`,
    )) as LyraXmlViewer;
    await one.updateComplete;
    expect(one.shadowRoot!.querySelector('.preview')!.textContent).to.equal('1 child');

    const two = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML} expand-depth="0"></lr-xml-viewer>`)) as LyraXmlViewer;
    await two.updateComplete;
    expect(two.shadowRoot!.querySelector('.preview')!.textContent).to.equal('2 children');
  });

  it('counts rendered text, comment, CDATA, and processing-instruction children in the preview', async () => {
    const el = await fixture<LyraXmlViewer>(
      html`<lr-xml-viewer
        .xml=${'<root>text<!--note--><![CDATA[data]]><?app value?></root>'}
        expand-depth="0"
      ></lr-xml-viewer>`,
    );
    expect(el.shadowRoot!.querySelector('.preview')!.textContent).to.equal('4 children');
  });
});

describe('per-node copy button', () => {
  it("copies a single node's serialized XML and stops the click from also toggling its row", async () => {
    const restore = stubClipboard(navigator, { writeText: async () => {} });
    try {
      const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML} copyable></lr-xml-viewer>`)) as LyraXmlViewer;
      await el.updateComplete;
      const nodeButtons = [...el.shadowRoot!.querySelectorAll('[part="node"] [part="copy-button"]')] as HTMLButtonElement[];
      const itemButton = nodeButtons[0]; // the first element row's own per-node button
      const eventPromise = oneEvent(el, 'lr-copy');
      itemButton!.click();
      const event = await eventPromise;
      expect(event.detail).to.deep.include({ ok: true });
      expect(event.detail.text).to.include('<item');
      // A row-toggle click would have flipped an aria-expanded value; none did.
      expect(el.shadowRoot!.querySelectorAll('[part="toggle"][aria-expanded="false"]').length).to.equal(0);
    } finally {
      restore();
    }
  });
});
