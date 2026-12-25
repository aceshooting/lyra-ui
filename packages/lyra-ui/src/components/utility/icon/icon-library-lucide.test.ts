import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import '../../lr-icon.js';
import type { LyraIcon } from '../../lr-icon.js';
import { getIconLibrary } from './icon-library.js';
import {
  LUCIDE_ICONS_DEFAULT_VERSION,
  createLucideIconResolver,
  lucideIconMutator,
  normalizeLucideIconName,
  registerLucideIconLibrary,
} from './icon-library-lucide.js';
import { __clearIconResourceCacheForTesting } from './icon-resource.js';

const CDN = `https://cdn.jsdelivr.net/npm/lucide-static@${LUCIDE_ICONS_DEFAULT_VERSION}/icons`;
const SEARCH_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><path d="m21 21-4.3-4.3"></path></svg>';
const BARE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M5 12h14"></path></svg>';

function svgResponse(body: string, ok = true): Response {
  return {
    ok,
    status: ok ? 200 : 404,
    statusText: ok ? 'OK' : 'Not Found',
    text: () => Promise.resolve(body),
  } as Response;
}

/** Stubs `window.fetch`, records every URL, and returns the restore function. */
function stubFetch(handler: (url: string) => Promise<Response>): { urls: string[]; restore: () => void } {
  const original = window.fetch;
  const urls: string[] = [];
  window.fetch = ((input: RequestInfo | URL) => {
    urls.push(String(input));
    return handler(String(input));
  }) as typeof window.fetch;
  return {
    urls,
    restore: () => {
      window.fetch = original;
    },
  };
}

const resolve = (
  options: Parameters<typeof createLucideIconResolver>[0],
  name: string,
  family = '',
  variant = '',
) => createLucideIconResolver(options)(name, family, variant);

describe('Lucide Icons URL and name resolution', () => {
  it('resolves from a pinned release, accepts the lucide- prefix, and ignores family and variant', () => {
    expect(normalizeLucideIconName('search')).to.equal('search');
    expect(normalizeLucideIconName('lucide-arrow-right')).to.equal('arrow-right');
    expect(resolve({}, 'search')).to.equal(`${CDN}/search.svg`);
    expect(resolve({}, 'lucide-sliders-horizontal')).to.equal(`${CDN}/sliders-horizontal.svg`);
    expect(resolve({}, 'heading-1', 'sharp', 'thin')).to.equal(`${CDN}/heading-1.svg`);
    expect(resolve({ version: '0.475.0' }, 'check')).to.equal(
      'https://cdn.jsdelivr.net/npm/lucide-static@0.475.0/icons/check.svg',
    );
  });

  it('resolves configurable baseUrl and basePath instead of the CDN', () => {
    expect(resolve({ baseUrl: '/assets/lucide/' }, 'search')).to.equal('/assets/lucide/search.svg');
    expect(resolve({ baseUrl: '/assets/lucide///' }, 'search')).to.equal('/assets/lucide/search.svg');
    expect(resolve({ baseUrl: '  /assets/lucide///  ' }, 'search')).to.equal('/assets/lucide/search.svg');
    expect(resolve({ baseUrl: `\thttps://static.example/lucide/\n` }, 'arrow-up-right')).to.equal(
      'https://static.example/lucide/arrow-up-right.svg',
    );
    expect(resolve({ baseUrl: `/lucide${'/'.repeat(50_000)}` }, 'search')).to.equal('/lucide/search.svg');
    expect(resolve({ basePath: '/vendor/lucide-icons' }, 'trash-2')).to.equal('/vendor/lucide-icons/trash-2.svg');
    expect(resolve({ baseUrl: '/preferred', basePath: '/fallback' }, 'check')).to.equal('/preferred/check.svg');
  });

  it('rejects path traversal, unsafe icon names, and unsafe baseUrl or malformed options before any request', () => {
    const unsafeNames = [
      '',
      'lucide-',
      '../search',
      '..\\search',
      'a/b',
      'a\\b',
      'search.svg',
      'search?x=1',
      'search#a',
      'Search',
      '%2e%2e',
      '..%2fsearch',
      '-search',
      'search-',
      'a--b',
      'a'.repeat(129),
    ];
    for (const name of unsafeNames) {
      expect(() => resolve({}, name), name).to.throw(RangeError);
    }

    for (const badBase of [
      '',
      '   ',
      '/lucide?x=1',
      '/lucide#hash',
      'javascript:alert(1)',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
      'data:image/svg+xml,<svg/>',
      'blob:https://example.com/uuid',
      '/assets/../secret',
      'https://example.com/assets/../secret',
      '/assets/%2e%2e/secret',
    ]) {
      expect(() => createLucideIconResolver({ baseUrl: badBase }), badBase).to.throw(TypeError);
      expect(() => createLucideIconResolver({ basePath: badBase }), badBase).to.throw(TypeError);
    }

    expect(() => createLucideIconResolver({ version: '0.511' })).to.throw(TypeError);
    expect(() => createLucideIconResolver({ version: 'latest' })).to.throw(TypeError);
    expect(() => createLucideIconResolver({ strokeWidth: 0 })).to.throw(TypeError);
    expect(() => createLucideIconResolver({ strokeWidth: -1 })).to.throw(TypeError);
    expect(() => createLucideIconResolver({ strokeWidth: Number.NaN })).to.throw(TypeError);
    expect(() => createLucideIconResolver({ strokeWidth: Number.POSITIVE_INFINITY })).to.throw(TypeError);
    expect(() => createLucideIconResolver({ inlineSvg: true })).to.throw(TypeError);
    expect(() => createLucideIconResolver({ spriteSheet: true })).to.throw(TypeError);
    expect(() => createLucideIconResolver({
      resolver: () => '<svg></svg>',
      inlineSvg: true,
      spriteSheet: true,
    })).to.throw(TypeError);
    expect(() => registerLucideIconLibrary({ name: '  ' })).to.throw(TypeError);
  });

  it('validates icon names and safeFetchUrl compliance for sync and async custom resolvers', async () => {
    const seen: string[] = [];
    const customSync = createLucideIconResolver({
      resolver: (name) => {
        seen.push(name);
        if (name === 'missing') return '';
        if (name === 'evil') return 'javascript:alert(1)';
        return `https://icons.example/custom/${name}.svg`;
      },
    });

    expect(customSync('lucide-arrow-right', '', '')).to.equal('https://icons.example/custom/arrow-right.svg');
    expect(customSync('missing', '', '')).to.equal('');
    expect(() => customSync('evil', '', '')).to.throw(RangeError);
    expect(() => customSync('../escape', '', '')).to.throw(RangeError);
    expect(seen).to.deep.equal(['arrow-right', 'missing', 'evil']);

    const customAsync = createLucideIconResolver({
      resolver: async (name) => (name === 'evil' ? 'file:///etc/passwd' : `/local/${name}.svg`),
    });
    expect(await customAsync('check', '', '')).to.equal('/local/check.svg');
    let rejected = false;
    try {
      await customAsync('evil', '', '');
    } catch (error) {
      rejected = error instanceof RangeError;
    }
    expect(rejected).to.equal(true);
  });

  it('defaults stroke-style attributes on bare SVGs without overwriting declared ones', () => {
    const bare = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    lucideIconMutator(bare);
    expect(bare.getAttribute('fill')).to.equal('none');
    expect(bare.getAttribute('stroke')).to.equal('currentColor');
    expect(bare.getAttribute('stroke-width')).to.equal('2');
    expect(bare.getAttribute('stroke-linecap')).to.equal('round');
    expect(bare.getAttribute('stroke-linejoin')).to.equal('round');

    const styled = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    styled.setAttribute('fill', 'currentColor');
    styled.setAttribute('stroke', 'none');
    styled.setAttribute('stroke-width', '1.5');
    lucideIconMutator(styled);
    expect(styled.getAttribute('fill')).to.equal('currentColor');
    expect(styled.getAttribute('stroke')).to.equal('none');
    expect(styled.getAttribute('stroke-width')).to.equal('1.5');
  });
});

describe('registerLucideIconLibrary with <lr-icon>', () => {
  let unregister: (() => void) | undefined;
  beforeEach(() => __clearIconResourceCacheForTesting());
  afterEach(() => {
    unregister?.();
    unregister = undefined;
    __clearIconResourceCacheForTesting();
  });

  it('registers nothing on import, then fetches, sanitizes, and applies Lucide stroke defaults', async () => {
    expect(getIconLibrary('lucide')).to.equal(undefined);
    const fetch = stubFetch(() =>
      Promise.resolve(svgResponse(BARE_SVG.replace('<path', '<script>alert(1)</script><path'))),
    );
    try {
      const el = await fixture<LyraIcon>(html`<lr-icon library="lucide" name="minus" label="Remove"></lr-icon>`);
      expect(fetch.urls).to.deep.equal([]);
      const loaded = oneEvent(el, 'lr-load');
      unregister = registerLucideIconLibrary({
        strokeWidth: 1.75,
        mutator: (svg) => svg.setAttribute('data-custom-mutated', 'yes'),
      });
      await loaded;

      expect(fetch.urls).to.deep.equal([`${CDN}/minus.svg`]);
      const svg = el.shadowRoot!.querySelector('svg')!;
      expect(svg.getAttribute('fill')).to.equal('none');
      expect(svg.getAttribute('stroke')).to.equal('currentColor');
      expect(svg.getAttribute('stroke-width')).to.equal('1.75');
      expect(svg.getAttribute('data-custom-mutated')).to.equal('yes');
      expect(el.shadowRoot!.querySelector('script') === null).to.equal(true);
      await expect(el).to.be.accessible();
    } finally {
      fetch.restore();
    }
  });

  it('supports custom baseUrl and custom inlineSvg resolver end-to-end with <lr-icon>', async () => {
    const fetch = stubFetch(() => Promise.resolve(svgResponse(SEARCH_SVG)));
    try {
      unregister = registerLucideIconLibrary({ name: 'default', baseUrl: '/vendor/lucide' });
      const el = await fixture<LyraIcon>(html`<lr-icon label="Search"></lr-icon>`);
      const loaded = oneEvent(el, 'lr-load');
      el.name = 'search';
      await loaded;
      expect(fetch.urls.map((url) => new URL(url, document.baseURI).pathname)).to.deep.equal([
        '/vendor/lucide/search.svg',
      ]);
    } finally {
      fetch.restore();
    }

    unregister?.();
    const inlineUnregister = registerLucideIconLibrary({
      name: 'lucide-inline',
      inlineSvg: true,
      resolver: (name) => (name === 'search' ? SEARCH_SVG : ''),
    });
    try {
      const inlineEl = await fixture<LyraIcon>(
        html`<lr-icon library="lucide-inline" name="search" label="Search"></lr-icon>`,
      );
      await inlineEl.updateComplete;
      if (!inlineEl.shadowRoot!.querySelector('svg')) {
        await oneEvent(inlineEl, 'lr-load');
      }
      expect(inlineEl.shadowRoot!.querySelector('svg') !== null).to.equal(true);
    } finally {
      inlineUnregister();
    }
  });

  it('fails closed without issuing a network request for traversal names or blocked custom URLs', async () => {
    const fetch = stubFetch(() => Promise.resolve(svgResponse(SEARCH_SVG)));
    try {
      unregister = registerLucideIconLibrary({
        resolver: (name) => (name === 'bad-url' ? 'javascript:alert(1)' : `/lucide/${name}.svg`),
      });
      const el = await fixture<LyraIcon>(html`<lr-icon label="Icon"></lr-icon>`);

      const traversalErr = oneEvent(el, 'lr-error');
      Object.assign(el, { library: 'lucide', name: '../secret' });
      const traversalEvent = await traversalErr;
      expect(fetch.urls).to.deep.equal([]);
      expect(traversalEvent.detail.src).to.equal('../secret');
      expect(el.shadowRoot!.querySelectorAll('svg').length).to.equal(0);

      const urlErr = oneEvent(el, 'lr-error');
      el.name = 'bad-url';
      const urlEvent = await urlErr;
      expect(fetch.urls).to.deep.equal([]);
      expect(urlEvent.detail.src).to.equal('bad-url');
      expect(el.shadowRoot!.querySelectorAll('svg').length).to.equal(0);
    } finally {
      fetch.restore();
    }
  });

  it('unregisters only its own registration', () => {
    const first = registerLucideIconLibrary({ name: 'lucide-test' });
    const second = registerLucideIconLibrary({ name: 'lucide-test', baseUrl: '/lucide' });
    first();
    expect(getIconLibrary('lucide-test')).to.not.equal(undefined);
    second();
    expect(getIconLibrary('lucide-test')).to.equal(undefined);
  });
});

describe('Lucide option types', () => {
  it('rejects values of the wrong type instead of coercing them', () => {
    const bad = (options: object) => () => registerLucideIconLibrary({ name: 'lucide-bad', ...options });
    expect(bad({ baseUrl: 4 })).to.throw(TypeError, 'baseUrl');
    expect(bad({ basePath: '/a\u0001b' })).to.throw(TypeError, 'basePath');
    expect(bad({ resolver: 'x' })).to.throw(TypeError, 'resolver');
    expect(bad({ mutator: 'x' })).to.throw(TypeError, 'mutator');
    expect(() => normalizeLucideIconName(4 as unknown as string)).to.throw(RangeError);
    const resolve = createLucideIconResolver({ resolver: () => 4 as unknown as string });
    expect(() => resolve('search', 'classic', 'regular')).to.throw(RangeError, 'did not return a string');
    expect(createLucideIconResolver({ resolver: () => '' })('search', 'classic', 'regular')).to.equal('');
  });
});

it('registers a sprite resolver as a sprite sheet', () => {
  const unregister = registerLucideIconLibrary({ name: 'lucide-sprite', spriteSheet: true, resolver: name => `/icons.svg#${name}` });
  try {
    expect(getIconLibrary('lucide-sprite')?.spriteSheet).to.equal(true);
  } finally {
    unregister();
  }
  expect(getIconLibrary('lucide-sprite') === undefined).to.equal(true);
});
