import { twoFrames } from '../../../../test/frames.js';

import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-include.js';
import type { LyraInclude } from '../../lr-include.js';
import { __setDompurifyImporterForTesting } from '../../../internal/dompurify-loader.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import type { HtmlSanitizer } from '../../../internal/optional-peer-capabilities.js';
import {
  __clearIncludeResourceCacheForTesting,
  MAX_INCLUDE_BYTES,
} from './include-resource.js';
import { response } from '../../../../test/include-fixtures.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-include', 'cache');

describe('lr-include', () => {

  afterEach(() => {
    __setDompurifyImporterForTesting();
    __clearIncludeResourceCacheForTesting();
  });

  it('blocks a disallowed URL scheme without calling fetch, and leaves existing content untouched', async () => {
    let called = false;
    const original = window.fetch;
    window.fetch = (() => { called = true; return Promise.reject(new Error('fetch should not be called')); }) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include src="javascript:alert(1)">Fallback</lr-include>`);
      await el.updateComplete;
      await twoFrames();
      expect(called).to.equal(false);
      expect(el.textContent).to.equal('Fallback');
    } finally { window.fetch = original; }
  });

  it('emits lr-include-error with reason blocked-url for a disallowed scheme', async () => {
    const el = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
    const errorPromise = oneEvent(el, 'lr-include-error');
    el.src = 'javascript:alert(1)';
    const event = await errorPromise;
    expect(event.detail.status).to.equal(0);
    expect(event.detail.reason).to.equal('blocked-url');
  });

  it('announces the same failure under both upstream spellings, with one shared detail object', async () => {
    // Web Awesome spells this `wa-include-error` and Shoelace spells it `sl-error`, so both
    // migrated listeners have to reach identical behaviour. Neither spelling is deprecated.
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response('', { ok: false, status: 503 }))) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include>Fallback</lr-include>`);
      const canonicalPromise = oneEvent(el, 'lr-include-error');
      const aliasPromise = oneEvent(el, 'lr-error');
      el.src = 'https://example.test/unavailable.html';
      const [canonical, alias] = await Promise.all([canonicalPromise, aliasPromise]);
      expect(
        alias.detail === canonical.detail,
        'both names carry the very same detail object',
      ).to.equal(true);
      expect(alias.detail.status).to.equal(503);
      expect(alias.detail.reason).to.equal('http');
      expect(alias.bubbles).to.equal(canonical.bubbles);
      expect(alias.composed).to.equal(canonical.composed);
      expect(alias.cancelable, 'neither spelling is a veto point').to.equal(false);
      expect(canonical.cancelable).to.equal(false);
    } finally { window.fetch = original; }
  });

  it('emits the alias for a rejected src that never reaches fetch()', async () => {
    // The blocked-url path returns before `fail()`, so it needs its own coverage: an alias that
    // only fires from one of the two failure paths is worse than no alias at all.
    const el = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
    const aliasPromise = oneEvent(el, 'lr-error');
    el.src = 'javascript:alert(1)';
    const event = await aliasPromise;
    expect(event.detail.status).to.equal(0);
    expect(event.detail.reason).to.equal('blocked-url');
  });

  it('does not emit the alias on a successful include', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response('<p>Loaded</p>'))) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
      let aliasCount = 0;
      el.addEventListener('lr-error', () => { aliasCount += 1; });
      const loaded = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/ok.html';
      await loaded;
      await twoFrames();
      expect(aliasCount).to.equal(0);
    } finally { window.fetch = original; }
  });

  it('emits lr-include-error with reason http for a failed fetch, without an unhandled rejection', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response('', { ok: false, status: 404 }))) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include>Fallback</lr-include>`);
      const errorPromise = oneEvent(el, 'lr-include-error');
      el.src = 'https://example.test/missing.html';
      const event = await errorPromise;
      expect(event.detail.status).to.equal(404);
      expect(event.detail.reason).to.equal('http');
      expect(el.textContent).to.equal('Fallback');
      expect(el.getAttribute('aria-busy')).to.equal('false');
    } finally { window.fetch = original; }
  });

  it('emits lr-include-error with reason network when reading an ok response body fails', async () => {
    const original = window.fetch;
    const failing = { ...response('ignored'), text: () => Promise.reject(new TypeError('body stream failed')) } as unknown as Response;
    window.fetch = (() => Promise.resolve(failing)) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include>Fallback</lr-include>`);
      const errorPromise = oneEvent(el, 'lr-include-error');
      el.src = 'https://example.test/broken-body.html';
      const event = await errorPromise;
      expect(event.detail.reason).to.equal('network');
      expect(el.textContent).to.equal('Fallback');
      expect(el.getAttribute('aria-busy')).to.equal('false');
    } finally { window.fetch = original; }
  });

  it('emits lr-include-error with reason network for a rejected fetch', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.reject(new Error('network down'))) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
      const errorPromise = oneEvent(el, 'lr-include-error');
      el.src = 'https://example.test/unreachable.html';
      const event = await errorPromise;
      expect(event.detail.status).to.equal(0);
      expect(event.detail.reason).to.equal('network');
      expect(event.detail.error).to.exist;
    } finally { window.fetch = original; }
  });

  it('emits lr-include-error with reason resource-too-large for an oversized response', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response('<p>Too big</p>', { contentLength: MAX_INCLUDE_BYTES + 1 }))) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
      const errorPromise = oneEvent(el, 'lr-include-error');
      el.src = 'https://example.test/huge.html';
      const event = await errorPromise;
      expect(event.detail.status).to.equal(0);
      expect(event.detail.reason).to.equal('resource-too-large');
    } finally { window.fetch = original; }
  });

  it('emits lr-include-error with reason missing-sanitizer and writes nothing when the optional dompurify peer is unavailable', async () => {
    expectDevWarning('lyra-dompurify-unavailable');
    __setDompurifyImporterForTesting(() => Promise.resolve(null));
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response('<p>Safe</p>'))) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include>Fallback</lr-include>`);
      const errorPromise = oneEvent(el, 'lr-include-error');
      el.src = 'https://example.test/needs-sanitizer.html';
      const event = await errorPromise;
      expect(event.detail.status).to.equal(0);
      expect(event.detail.reason).to.equal('missing-sanitizer');
      expect(el.textContent).to.equal('Fallback');
    } finally { window.fetch = original; }
  });

  it('reports resource-too-large for an oversized same-page source', async () => {
    const fixtureRoot = await fixture<HTMLDivElement>(html`
      <div>
        <div id="huge-same-page-source"></div>
        <lr-include>Fallback</lr-include>
      </div>
    `);
    const source = fixtureRoot.querySelector('#huge-same-page-source')!;
    source.textContent = 'x'.repeat(MAX_INCLUDE_BYTES + 16);
    const el = fixtureRoot.querySelector('lr-include') as LyraInclude;
    const errorPromise = oneEvent(el, 'lr-include-error');
    el.src = '#huge-same-page-source';
    const event = await errorPromise;
    expect(event.detail.reason).to.equal('resource-too-large');
    expect(el.textContent).to.equal('Fallback');
  });

  it('reports missing-sanitizer for a same-page source when dompurify is unavailable', async () => {
    expectDevWarning('lyra-dompurify-unavailable');
    __setDompurifyImporterForTesting(() => Promise.resolve(null));
    const fixtureRoot = await fixture<HTMLDivElement>(html`
      <div>
        <p id="same-page-missing-sanitizer-source">Safe</p>
        <lr-include>Fallback</lr-include>
      </div>
    `);
    const el = fixtureRoot.querySelector('lr-include') as LyraInclude;
    const errorPromise = oneEvent(el, 'lr-include-error');
    el.src = '#same-page-missing-sanitizer-source';
    const event = await errorPromise;
    expect(event.detail.reason).to.equal('missing-sanitizer');
    expect(el.textContent).to.equal('Fallback');
  });

  it('discards a same-page sanitize result once the generation is stale', async () => {
    const fixtureRoot = await fixture<HTMLDivElement>(html`
      <div>
        <div id="stale-generation-source"><p>Stale</p></div>
        <lr-include></lr-include>
      </div>
    `);
    const el = fixtureRoot.querySelector('lr-include') as LyraInclude;
    const source = fixtureRoot.querySelector('#stale-generation-source')!;
    const access = el as unknown as {
      sanitizeSamePage(source: Element, generation: number): Promise<string | null>;
    };
    // The element's own generation counter only ever increments from 0, so -1 can never match --
    // exercising the post-await staleness guard without racing a real timing window.
    const result = await access.sanitizeSamePage(source, -1);
    expect(result).to.equal(null);
  });

  it('emits reason network -- not IncludeResourceError -- when the same-page sanitizer throws unexpectedly', async () => {
    const throwingSanitizer: HtmlSanitizer = {
      sanitize: () => {
        throw new Error('sanitizer exploded');
      },
    };
    __setDompurifyImporterForTesting(() => Promise.resolve(throwingSanitizer));
    const fixtureRoot = await fixture<HTMLDivElement>(html`
      <div>
        <p id="sanitizer-throws-source">Safe</p>
        <lr-include>Fallback</lr-include>
      </div>
    `);
    const el = fixtureRoot.querySelector('lr-include') as LyraInclude;
    const errorPromise = oneEvent(el, 'lr-include-error');
    el.src = '#sanitizer-throws-source';
    const event = await errorPromise;
    expect(event.detail.reason).to.equal('network');
    expect(event.detail.error).to.be.instanceOf(Error);
    expect(el.textContent).to.equal('Fallback');

    const original = window.fetch;
    window.fetch = async () => response('<p>Fetched</p>');
    try {
      const fetched = oneEvent(el, 'lr-include-error');
      el.src = '/sanitizer-throws.html';
      expect((await fetched).detail.reason).to.equal('network');
      expect(el.textContent).to.equal('Fallback');
    } finally { window.fetch = original; }
  });});

describe('lr-include reload, slot assignment and clone ids', () => {
  afterEach(() => {
    __setDompurifyImporterForTesting();
    __clearIncludeResourceCacheForTesting();
  });

  it('reports nothing for a same-page fragment whose source changed while the sanitizer loaded', async () => {
    let release!: (value: null) => void;
    __setDompurifyImporterForTesting(() => new Promise((resolve) => { release = resolve as (value: null) => void; }) as never);
    const root = await fixture<HTMLDivElement>(html`<div><div id="superseded-fragment"><p>Old</p></div><lr-include src="#superseded-fragment"></lr-include></div>`);
    const el = root.querySelector('lr-include') as LyraInclude;
    await waitUntil(() => el.getAttribute('aria-busy') === 'true');
    const errors: unknown[] = [];
    el.addEventListener('lr-include-error', (event) => errors.push((event as CustomEvent).detail));
    // The sanitizer answers while the update for the new source is still pending.
    const seam = el as unknown as { scheduleUpdate(): unknown };
    const schedule = seam.scheduleUpdate.bind(el);
    seam.scheduleUpdate = () => new Promise((resolve) => setTimeout(resolve, 60)).then(schedule);
    el.src = '';
    release(null);
    await el.updateComplete;
    await aTimeout(10);
    expect(errors).to.deep.equal([]);
  });

  it('reports an SVG nested past the passive-markup depth as too large', async () => {
    const depth = 300;
    const original = window.fetch;
    window.fetch = async () => response(`<svg xmlns="http://www.w3.org/2000/svg">${'<g>'.repeat(depth)}${'</g>'.repeat(depth)}</svg>`);
    try {
      const el = await fixture<LyraInclude>(html`<lr-include>Fallback</lr-include>`);
      const failed = oneEvent(el, 'lr-include-error');
      el.src = '/deep.svg';
      expect((await failed).detail.reason).to.equal('resource-too-large');
      expect(el.textContent).to.equal('Fallback');
    } finally { window.fetch = original; }
  });
});
