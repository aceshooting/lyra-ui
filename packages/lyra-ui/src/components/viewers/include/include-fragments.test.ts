import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-include.js';
import type { LyraInclude } from '../../lr-include.js';
import { __setDompurifyImporterForTesting } from '../../../internal/dompurify-loader.js';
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

  it('clones same-page template content without fetching, moving sources, or duplicating ids', async () => {
    const original = window.fetch;
    let fetches = 0;
    window.fetch = (() => {
      fetches += 1;
      return Promise.reject(new Error('same-page fragments must not fetch'));
    }) as typeof window.fetch;
    const fixtureRoot = await fixture<HTMLDivElement>(html`
      <div>
        <template id="include-template">
          <h2 id="template-heading">Template heading</h2>
          <p aria-labelledby="template-heading">Template field</p>
          <input id="removed-control" />
          <script>window.__includeScriptShouldNotRun = true;<\/script>
        </template>
        <lr-include>Fallback one</lr-include>
        <lr-include>Fallback two</lr-include>
      </div>
    `);
    try {
      const template = fixtureRoot.querySelector('template')!;
      const includes = [...fixtureRoot.querySelectorAll<LyraInclude>('lr-include')];
      const first = includes[0];
      const second = includes[1];
      if (first === undefined || second === undefined) {
        throw new Error('Expected two include elements in the fixture');
      }
      const firstLoaded = oneEvent(first, 'lr-load');
      const secondLoaded = oneEvent(second, 'lr-load');
      first.src = '#include-template';
      second.src = '#include-template';
      await Promise.all([firstLoaded, secondLoaded]);

      expect(fetches).to.equal(0);
      expect(template.content.querySelectorAll('input').length).to.equal(1);
      expect(first.querySelectorAll('input').length).to.equal(0);
      expect(second.querySelectorAll('input').length).to.equal(0);
      expect(first.querySelectorAll('script').length).to.equal(0);
      expect(second.querySelectorAll('script').length).to.equal(0);
      const firstHeadingId = first.querySelector('h2')!.id;
      const secondHeadingId = second.querySelector('h2')!.id;
      expect(firstHeadingId).to.not.equal('template-heading');
      expect(secondHeadingId).to.not.equal(firstHeadingId);
      expect(first.querySelector('p')!.getAttribute('aria-labelledby')).to.equal(firstHeadingId);
      expect(second.querySelector('p')!.getAttribute('aria-labelledby')).to.equal(secondHeadingId);
      expect(document.querySelectorAll(`#${CSS.escape(firstHeadingId)}`).length).to.equal(1);
      expect(document.querySelectorAll(`#${CSS.escape(secondHeadingId)}`).length).to.equal(1);
    } finally {
      window.fetch = original;
    }
  });

  it('resolves a same-page id inside the shadow root that contains the include', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<template id="shadow-only"><p class="shadow-copy">From the shadow tree</p></template><lr-include>Fallback</lr-include>';
    const el = root.querySelector('lr-include') as LyraInclude;
    const loaded = oneEvent(el, 'lr-load');
    el.src = '#shadow-only';
    await loaded;
    expect(el.querySelector('.shadow-copy')?.textContent).to.equal('From the shadow tree');
  });

  it('clones a same-page element’s children rather than the source wrapper', async () => {
    const fixtureRoot = await fixture<HTMLDivElement>(html`
      <div>
        <section id="include-element"><p>Element child</p></section>
        <lr-include></lr-include>
      </div>
    `);
    const source = fixtureRoot.querySelector('#include-element')!;
    const el = fixtureRoot.querySelector('lr-include') as LyraInclude;
    const loaded = oneEvent(el, 'lr-load');
    el.src = '#include-element';
    await loaded;

    expect(source.querySelectorAll('p').length).to.equal(1);
    expect(el.querySelectorAll(':scope > p').length).to.equal(1);
    expect(el.querySelectorAll(':scope > section').length).to.equal(0);
  });

  it('fetches a remote document without its fragment, sanitizes it, then selects the target', async () => {
    const original = window.fetch;
    const requested: string[] = [];
    window.fetch = ((url: string) => {
      requested.push(url);
      return Promise.resolve(
        response(
          '<main><section id="first">First</section><template id="chosen"><h2 id="heading">Chosen</h2><script>alert(1)<\/script></template></main>',
        ),
      );
    }) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include>Fallback</lr-include>`);
      const loaded = oneEvent(el, 'lr-load');
      el.src = '/partials.html#chosen';
      await loaded;

      expect(requested).to.deep.equal([new URL('/partials.html', document.baseURI).href]);
      expect(el.textContent!.trim()).to.equal('Chosen');
      expect(el.querySelectorAll('script').length).to.equal(0);
      expect(el.querySelectorAll('#first').length).to.equal(0);
      expect(el.querySelector('h2')!.id).to.not.equal('heading');
    } finally {
      window.fetch = original;
    }
  });

  it('shares only fragmentless remote work while selecting each subscriber’s own fragment', async () => {
    const original = window.fetch;
    const requested: string[] = [];
    window.fetch = ((url: string) => {
      requested.push(url);
      return Promise.resolve(
        response('<section id="alpha"><p>Alpha</p></section><section id="beta"><p>Beta</p></section>'),
      );
    }) as typeof window.fetch;
    try {
      const first = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
      const second = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
      const firstLoaded = oneEvent(first, 'lr-load');
      const secondLoaded = oneEvent(second, 'lr-load');
      first.src = '/shared-partials.html#alpha';
      second.src = '/shared-partials.html#beta';
      await Promise.all([firstLoaded, secondLoaded]);

      expect(requested).to.deep.equal([
        new URL('/shared-partials.html', document.baseURI).href,
      ]);
      expect(first.textContent).to.equal('Alpha');
      expect(second.textContent).to.equal('Beta');
    } finally {
      window.fetch = original;
    }
  });

  it('keys retained resources by request mode as well as the fragmentless URL', async () => {
    const original = window.fetch;
    const modes: Array<RequestMode | undefined> = [];
    window.fetch = ((_url: string, init?: RequestInit) => {
      modes.push(init?.mode);
      return Promise.resolve(response('<p>Mode-specific response</p>'));
    }) as typeof window.fetch;
    try {
      const sameOrigin = await fixture<LyraInclude>(html`
        <lr-include src="https://example.test/mode-key.html"></lr-include>
      `);
      await waitUntil(() => sameOrigin.querySelector('p') !== null);
      const cors = await fixture<LyraInclude>(html`
        <lr-include src="https://example.test/mode-key.html" mode="cors"></lr-include>
      `);
      await waitUntil(() => cors.querySelector('p') !== null);
      expect(modes).to.deep.equal(['same-origin', 'cors']);
    } finally {
      window.fetch = original;
    }
  });

  it('reports a missing same-page or remote fragment without replacing prior content', async () => {
    const samePage = await fixture<LyraInclude>(html`<lr-include>Fallback</lr-include>`);
    const samePageError = oneEvent(samePage, 'lr-include-error');
    samePage.src = '#does-not-exist';
    expect((await samePageError).detail.reason).to.equal('missing-fragment');
    expect(samePage.textContent).to.equal('Fallback');

    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response('<p id="available">Available</p>'))) as typeof window.fetch;
    try {
      const remote = await fixture<LyraInclude>(html`<lr-include>Prior</lr-include>`);
      const remoteError = oneEvent(remote, 'lr-include-error');
      remote.src = '/partials.html#missing';
      expect((await remoteError).detail.reason).to.equal('missing-fragment');
      expect(remote.textContent).to.equal('Prior');
    } finally {
      window.fetch = original;
    }
  });

  it('includes the whole sanitized document with without-fragment, ignoring a remote hash', async () => {
    const original = window.fetch;
    window.fetch = (() =>
      Promise.resolve(response('<p id="wanted">Wanted</p><p>Other</p><script>window.__x = 1</script>'))) as typeof window.fetch;
    try {
      const whole = await fixture<LyraInclude>(html`
        <lr-include without-fragment src="https://example.test/whole.html#wanted"></lr-include>
      `);
      await waitUntil(() => whole.querySelector('p') !== null);
      expect(whole.querySelectorAll('p').length).to.equal(2);
      expect(whole.querySelector('script') === null).to.equal(true);
      const missing = await fixture<LyraInclude>(html`
        <lr-include without-fragment src="https://example.test/whole.html#absent"></lr-include>
      `);
      await waitUntil(() => missing.querySelector('p') !== null);
      expect(missing.querySelectorAll('p').length).to.equal(2);
      whole.withoutFragment = false;
      await whole.updateComplete;
      await waitUntil(() => whole.textContent === 'Wanted');
      expect(whole.textContent).to.equal('Wanted');
    } finally {
      window.fetch = original;
    }
  });

  it('does not affect a same-page #id source', async () => {
    const host = await fixture<HTMLDivElement>(html`
      <div><p id="local-source">Local</p><lr-include without-fragment src="#local-source"></lr-include></div>
    `);
    const el = host.querySelector('lr-include') as LyraInclude;
    await waitUntil(() => el.textContent === 'Local');
  });

  it('falls back to the literal fragment text when it is not valid percent-encoding', async () => {
    // decodeURIComponent('%') throws a URIError (a lone '%' is not a full escape sequence);
    // decodedFragment() must recover by treating the text as a literal id rather than throwing.
    const el = await fixture<LyraInclude>(html`<lr-include>Fallback</lr-include>`);
    const errorPromise = oneEvent(el, 'lr-include-error');
    el.src = '#%';
    const event = await errorPromise;
    expect(event.detail.reason).to.equal('missing-fragment');
    expect(el.textContent).to.equal('Fallback');
  });

  it('rejects a dangling internal hash href after rebasing ids', async () => {
    const fixtureRoot = await fixture<HTMLDivElement>(html`
      <div>
        <div id="href-dangling-source"><a href="#not-in-fragment">Link</a></div>
        <lr-include></lr-include>
      </div>
    `);
    const el = fixtureRoot.querySelector('lr-include') as LyraInclude;
    const loaded = oneEvent(el, 'lr-load');
    el.src = '#href-dangling-source';
    await loaded;
    expect(el.querySelector('a')!.hasAttribute('href')).to.equal(false);
  });

  it('rewrites an internal hash href that resolves to a rebased id', async () => {
    const fixtureRoot = await fixture<HTMLDivElement>(html`
      <div>
        <div id="href-rewrite-source">
          <a href="#link-target">Link</a>
          <span id="link-target">Target</span>
        </div>
        <lr-include></lr-include>
      </div>
    `);
    const el = fixtureRoot.querySelector('lr-include') as LyraInclude;
    const loaded = oneEvent(el, 'lr-load');
    el.src = '#href-rewrite-source';
    await loaded;
    const target = el.querySelector('span[id]')!;
    expect(target.id).to.not.equal('link-target');
    expect(el.querySelector('a')!.getAttribute('href')).to.equal(`#${target.id}`);
  });

  it('rebases a local hash href written with surrounding whitespace', async () => {
    const fixtureRoot = await fixture<HTMLDivElement>(html`
      <div>
        <div id="href-padded-source">
          <a href="  #padded-target ">Link</a>
          <span id="padded-target">Target</span>
        </div>
        <lr-include></lr-include>
      </div>
    `);
    const el = fixtureRoot.querySelector('lr-include') as LyraInclude;
    const loaded = oneEvent(el, 'lr-load');
    el.src = '#href-padded-source';
    await loaded;
    const target = el.querySelector('span[id]')!;
    expect(target.id).to.not.equal('padded-target');
    expect(el.querySelector('a')!.getAttribute('href')).to.equal(`#${target.id}`);
  });

  it('rewrites quoted, whitespace-variant and mixed-case local URL references', async () => {
    const fixtureRoot = await fixture<HTMLDivElement>(html`
      <div>
        <div id="url-rewrite-source">
          <svg><linearGradient id="grad-target"></linearGradient><rect fill="URL( '#grad-target' )"></rect></svg>
        </div>
        <lr-include></lr-include>
      </div>
    `);
    const el = fixtureRoot.querySelector('lr-include') as LyraInclude;
    const loaded = oneEvent(el, 'lr-load');
    el.src = '#url-rewrite-source';
    await loaded;
    const gradient = el.querySelector('linearGradient')!;
    expect(gradient.id).to.not.equal('grad-target');
    expect(el.querySelector('rect')!.getAttribute('fill')).to.equal(`url(#${gradient.id})`);
  });

  it('rejects dangling, external, escaped and compound URL references', async () => {
    const fixtureRoot = await fixture<HTMLDivElement>(html`
      <div>
        <div id="url-dangling-source">
          <svg>
            <rect class="dangling-url" fill="url(#not-a-real-id)"></rect>
            <rect class="external-url" fill="url(https://example.test/a.svg#x)"></rect>
            <rect class="compound-url" fill="url(#not-a-real-id) url(#also-missing)"></rect>
          </svg>
          <svg><rect data-escaped-marker fill="u\\72l(#not-a-real-id)"></rect></svg>
        </div>
        <lr-include></lr-include>
      </div>
    `);
    const el = fixtureRoot.querySelector('lr-include') as LyraInclude;
    const loaded = oneEvent(el, 'lr-load');
    el.src = '#url-dangling-source';
    await loaded;
    for (const kind of ['dangling', 'external', 'compound']) expect(el.querySelector(`.${kind}-url`)!.hasAttribute('fill'), kind).to.equal(false);
    expect(el.querySelector('[data-escaped-marker]')!.hasAttribute('fill')).to.equal(false);
  });

  it('rebases id references to cloned ids and drops dangling references and external links', async () => {
    const fixtureRoot = await fixture<HTMLDivElement>(html`
      <div>
        <div id="idref-source">
          <span id="idref-label">Label</span>
          <span id="idref-hint">Hint</span>
          <div class="partial" role="group" aria-labelledby="idref-label missing-label idref-hint">Group</div>
          <p class="dangling" aria-describedby="nowhere elsewhere">Para</p>
          <a class="external" href="https://example.test/page">External</a>
        </div>
        <lr-include></lr-include>
      </div>
    `);
    const el = fixtureRoot.querySelector('lr-include') as LyraInclude;
    const loaded = oneEvent(el, 'lr-load');
    el.src = '#idref-source';
    await loaded;
    const [label, hint] = [...el.querySelectorAll('span[id]')].map((span) => span.id);
    expect(label).to.not.equal('idref-label');
    expect(el.querySelector('.partial')!.getAttribute('aria-labelledby')).to.equal(`${label} ${hint}`);
    expect(el.querySelector('.dangling')!.hasAttribute('aria-describedby')).to.equal(false);
    expect(el.querySelector('.external')!.hasAttribute('href')).to.equal(false);
    expect(el.querySelector('.external')!.textContent).to.equal('External');
  });});

it('selects nested template content after adoption into another document', () => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  try {
    const foreignDocument = iframe.contentDocument!;
    const el = foreignDocument.adoptNode(document.createElement('lr-include')) as LyraInclude;
    const access = el as unknown as {
      fragmentFromSanitized(markup: string, fragmentId: string): DocumentFragment | null;
    };
    const fragment = access.fragmentFromSanitized(
      '<main><template id="chosen"><p id="inside">Chosen content</p></template></main>',
      'chosen',
    );

    expect(fragment?.ownerDocument === foreignDocument).to.equal(true);
    expect(fragment?.querySelector('p')?.textContent).to.equal('Chosen content');
  } finally {
    iframe.remove();
  }
});

it('reports missing-fragment when a remote document has nested templates without the target id', async () => {
  const original = window.fetch;
  window.fetch = (() => Promise.resolve(
    response('<main><template><section id="other">Other</section></template></main>'),
  )) as typeof window.fetch;
  try {
    const el = await fixture<LyraInclude>(html`<lr-include>Fallback</lr-include>`);
    const failed = oneEvent(el, 'lr-include-error');
    el.src = 'https://example.test/with-template.html#absent';
    expect((await failed).detail.reason).to.equal('missing-fragment');
    expect(el.textContent).to.equal('Fallback');
  } finally {
    window.fetch = original;
  }
});

it('enforces the UTF-8 byte cap for multi-byte same-page markup shorter than MAX_INCLUDE_BYTES in code units', async () => {
  const host = await fixture<HTMLDivElement>(html`
    <div>
      <div id="utf8-oversized-source"></div>
      <lr-include>Fallback</lr-include>
    </div>
  `);
  const source = host.querySelector('#utf8-oversized-source')!;
  // Each '€' is 1 UTF-16 code unit and 3 UTF-8 bytes, crossing MAX_INCLUDE_BYTES only after encoding.
  source.textContent = '€'.repeat(Math.floor(MAX_INCLUDE_BYTES / 3) + 16);
  expect(source.innerHTML.length).to.be.below(MAX_INCLUDE_BYTES);
  const el = host.querySelector('lr-include') as LyraInclude;
  const failed = oneEvent(el, 'lr-include-error');
  el.src = '#utf8-oversized-source';
  expect((await failed).detail.reason).to.equal('resource-too-large');
  expect(el.textContent).to.equal('Fallback');
});

it('re-clones mutated same-page DOM on reload() and rebases duplicate ids to the first match', async () => {
  const host = await fixture<HTMLDivElement>(html`
    <div>
      <div id="same-page-reload-source">
        <span id="dup">First</span>
        <span id="dup">Second</span>
        <a href="#dup">Jump</a>
      </div>
      <lr-include></lr-include>
    </div>
  `);
  const source = host.querySelector('#same-page-reload-source')!;
  const el = host.querySelector('lr-include') as LyraInclude;
  const firstLoad = oneEvent(el, 'lr-load');
  el.src = '#same-page-reload-source';
  await firstLoad;

  const spans = [...el.querySelectorAll('span[id]')];
  expect(spans).to.have.length(2);
  expect(spans[0]!.id).to.not.equal('dup');
  expect(spans[1]!.id).to.not.equal(spans[0]!.id);
  expect(el.querySelector('a')!.getAttribute('href')).to.equal(`#${spans[0]!.id}`);

  source.innerHTML = '<p>Updated local content</p>';
  const reloaded = oneEvent(el, 'lr-load');
  await el.reload();
  await reloaded;
  expect(el.textContent).to.equal('Updated local content');
});

it('strips non-hash href and xlink:href attributes in fragmentFromSanitized defense in depth', async () => {
  const el = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
  // Assigning the current mode is a no-op; changing mode triggers an update cleanly.
  el.mode = 'same-origin';
  expect(el.mode).to.equal('same-origin');
  const access = el as unknown as {
    fragmentFromSanitized(markup: string, fragmentId: string): DocumentFragment | null;
  };
  const fragment = access.fragmentFromSanitized(
    '<a href="https://example.test/out">Link</a><svg><a xlink:href="https://example.test/svg">SVG</a></svg>',
    '',
  );
  expect(fragment?.querySelector('a')?.hasAttribute('href')).to.equal(false);
  expect(fragment?.querySelector('svg a')?.hasAttribute('xlink:href')).to.equal(false);
});

it('keeps ordinary text that mentions url( and still rebases SVG references', async () => {
  const original = window.fetch;
  window.fetch = (async () => response(`<p title="Uses CSS url(icon.svg)" data-tip="libcurl(3)"><a href="#paint" aria-label="Read curl(1) examples">curl</a></p>
    <p title="url(icon.svg) in CSS" aria-label="url() function" data-tip="url(#paint)"><img alt="URL (address)"></p>
    <svg aria-label="curl(1)"><linearGradient id="paint"></linearGradient><rect fill="url(#paint)" stroke="url(#gone)"></rect></svg>`)) as typeof window.fetch;
  try {
    const el = await fixture<LyraInclude>(html`<lr-include src="https://example.test/curl.html"></lr-include>`);
    await waitUntil(() => el.querySelector('rect') !== null);
    expect(el.querySelector('p')!.title).to.equal('Uses CSS url(icon.svg)');
    expect(el.querySelector('p')!.dataset['tip']).to.equal('libcurl(3)');
    expect(el.querySelector('a')!.getAttribute('aria-label')).to.equal('Read curl(1) examples');
    expect(el.querySelector('svg')!.getAttribute('aria-label')).to.equal('curl(1)');
    const second = el.querySelectorAll('p')[1]!;
    expect([second.title, second.getAttribute('aria-label'), second.dataset['tip'], second.querySelector('img')!.alt])
      .to.deep.equal(['url(icon.svg) in CSS', 'url() function', 'url(#paint)', 'URL (address)']);
    expect(el.querySelector('rect')!.getAttribute('fill')).to.equal(`url(#${el.querySelector('linearGradient')!.id})`);
    expect(el.querySelector('rect')!.hasAttribute('stroke')).to.equal(false);
  } finally {
    window.fetch = original;
  }
});
