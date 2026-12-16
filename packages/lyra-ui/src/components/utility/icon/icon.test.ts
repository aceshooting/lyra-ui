import { svg } from 'lit';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, html, aTimeout, oneEvent, waitUntil } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import '../../lr-icon.js';
import { LyraIcon } from '../../lr-icon.js';
import {
  getIconLibrary,
  registerIconLibrary,
  setDefaultIconFamily,
  subscribeIconLibrary,
  unregisterIconLibrary,
} from './icon-library.js';
import { clearIconSanitizerCache, loadIconSanitizer } from './dompurify-loader.js';
import { __setDompurifyImporterForTesting } from '../../../internal/dompurify-loader.js';
import { __clearIconResourceCacheForTesting } from './icon-resource.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-icon', 'fixed-width');
expectStaleAttribute('lr-icon', 'auto-width');

it('uses mapped defaults and reflects name changes', async () => {
  const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
  expect(el.library).to.equal('default');
  expect(el.rotate).to.equal(0);
  el.name = 'search';
  await el.updateComplete;
  expect(el.getAttribute('name')).to.equal('search');
});

it('renders a named SVG path as a decorative icon', async () => {
  const el = (await fixture(html`<lr-icon name="search"></lr-icon>`)) as LyraIcon;
  expect(el.shadowRoot!.querySelector('path') != null).to.equal(true);
  expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-hidden')).to.equal('true');
});

it('renders the built-in refresh glyph without an accessible name', async () => {
  const el = (await fixture(html`<lr-icon name="refresh"></lr-icon>`)) as LyraIcon;
  expect(el.shadowRoot!.querySelector('path')!.getAttribute('d')).to.equal(
    'M20 11a8 8 0 0 0-14.9-4M4 5v4h4m-4 4a8 8 0 0 0 14.9 4M20 19v-4h-4',
  );
  expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-hidden')).to.equal('true');
});

for (const name of ['sun', 'moon', 'monitor', 'gem', 'sliders-horizontal', 'palette', 'expand', 'collapse', 'external-link']) {
  it(`renders the built-in ${name} glyph as decorative`, async () => {
    const el = (await fixture(html`<lr-icon name=${name}></lr-icon>`)) as LyraIcon;
    expect(el.shadowRoot!.querySelectorAll('svg path')).to.have.length(1);
    expect(el.shadowRoot!.querySelector('path')!.getAttribute('d')!.length).to.be.greaterThan(10);
    expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-hidden')).to.equal('true');
  });
}

it('keeps an unknown built-in name blank while preserving its accessible label', async () => {
  const el = (await fixture(
    html`<lr-icon name="gear" label="Settings"></lr-icon>`,
  )) as LyraIcon;
  const owner = el.shadowRoot!.querySelector('.semantic-owner')!;

  expect(el.shadowRoot!.querySelectorAll('svg path')).to.have.length(0);
  expect(owner.getAttribute('role')).to.equal('img');
  expect(owner.getAttribute('aria-label')).to.equal('Settings');
});

it('is accessible when given a label', async () => {
  const el = await fixture(html`<lr-icon name="search" label="Search"></lr-icon>`);
  await expect(el).to.be.accessible();
});

it('forwards the host accessible name to one stable semantic owner, including late changes', async () => {
  const el = (await fixture(html`<lr-icon name="search" aria-label="Find"></lr-icon>`)) as LyraIcon;
  const svg = el.shadowRoot!.querySelector('svg')!;
  const owner = el.shadowRoot!.querySelector('.semantic-owner')!;

  expect(owner.getAttribute('role')).to.equal('img');
  expect(owner.getAttribute('aria-label')).to.equal('Find');
  expect(owner.getAttribute('aria-hidden')).to.equal('false');
  expect(svg.getAttribute('aria-hidden')).to.equal('true');

  el.setAttribute('aria-label', 'Search');
  await el.updateComplete;
  expect(owner.getAttribute('aria-label')).to.equal('Search');

  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(owner.hasAttribute('aria-label')).to.be.false;
  expect(owner.hasAttribute('role')).to.be.false;
  expect(owner.getAttribute('aria-hidden')).to.equal('true');
});

it('renders custom SVG nodes inside the shadow SVG', async () => {
  const el = await fixture<HTMLElement & { updateComplete: Promise<unknown> }>(html`
    <lr-icon>
      <path d="M4 12h16"></path>
      <circle cx="12" cy="12" r="3"></circle>
    </lr-icon>
  `);

  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('svg > path')).to.exist;
  expect(el.shadowRoot!.querySelector('svg > circle')).to.exist;
});

it('renders bundled Lit SVG geometry without fetching', async () => {
  const requests: string[] = [];
  const restore = stubFetch((url) => {
    requests.push(url);
    return Promise.reject(new Error('Bundled geometry should load locally'));
  });
  try {
    const geometry = svg`<path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"></path>
      <circle cx="12" cy="10" r="2.5"></circle>`;
    const el = await fixture<LyraIcon>(html`<lr-icon label="Map pin">${geometry}</lr-icon>`);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('svg > path, svg > circle').length === 2);
    expect(el.shadowRoot!.querySelector('svg > circle')!.getAttribute('r')).to.equal('2.5');
    expect(requests).to.deep.equal([]);
  } finally {
    restore();
  }
});

it('does not clone hyphenated light-DOM custom elements into the SVG namespace', async () => {
  const el = await fixture(html`
    <lr-icon>
      <x-icon-test-node><path d="M0 0"></path></x-icon-test-node>
      <path d="M4 12h16"></path>
    </lr-icon>
  `);
  await (el as LyraIcon).updateComplete;
  expect(el.shadowRoot!.querySelector('svg > x-icon-test-node') == null).to.be.true;
  expect(el.shadowRoot!.querySelector('svg > path')).to.exist;
});

it('strips event-handler and href attributes when cloning slotted custom SVG content (defense in depth)', async () => {
  // Unlike a fetched `src` document (sanitized via DOMPurify -- see the "strips scripting from
  // fetched SVG markup" test below), slotted custom content is cloned directly with no sanitizer
  // in the loop. Many apps feed dynamic/CMS-sourced markup into an icon's default slot, so this
  // clone step is its own trust boundary.
  const el = (await fixture(html`
    <lr-icon>
      <circle cx="12" cy="12" r="5" onload="window.__lrIconSlotXss = 'onload'"></circle>
      <a href="javascript:window.__lrIconSlotXss = 'href'"><rect width="4" height="4"></rect></a>
    </lr-icon>
  `)) as LyraIcon;
  await el.updateComplete;
  const circle = el.shadowRoot!.querySelector('svg > circle')!;
  expect(circle.hasAttribute('onload')).to.be.false;
  const anchor = el.shadowRoot!.querySelector('svg a');
  expect(anchor === null || !anchor.hasAttribute('href')).to.be.true;
});

it('bounds the nesting of cloned custom content and keeps its siblings', async () => {
  const el = await fixture<LyraIcon>(html`<lr-icon></lr-icon>`);
  const root = document.createElement('g');
  let parent: Element = root;
  for (let level = 0; level < 400; level++) {
    const child = document.createElement('g');
    parent.append(child);
    parent = child;
  }
  el.append(root, document.createElement('path'));
  await waitUntil(() => el.shadowRoot!.querySelector('svg > path') !== null);
  let depth = 0;
  for (let node = el.shadowRoot!.querySelector('svg > g'); node; node = node.firstElementChild) depth++;
  expect(depth).to.equal(256);
});

it('keeps a same-document href on slotted use elements, written as an unprefixed href', async () => {
  const el = (await fixture(html`
    <lr-icon>
      <defs><path id="glyph" d="M0 0h4v4z"></path></defs>
      <use id="same" href="#glyph"></use>
      <use id="legacy" xlink:href="#glyph"></use>
      <use id="external" href="https://tracker.test/a.svg#x"></use>
    </lr-icon>
  `)) as LyraIcon;
  await el.updateComplete;
  const href = (id: string) => el.shadowRoot!.querySelector(`#${id}`)!.getAttribute('href');
  expect([href('same'), href('legacy'), href('external')]).to.deep.equal(['#glyph', '#glyph', null]);
});

it('rejects executable and embedded elements and secondary resource sinks from inert slotted SVG', async () => {
  const flag = window as unknown as Record<string, unknown>;
  delete flag['__lrIconSlotXss'];
  const source = new DOMParser().parseFromString(
    '<svg xmlns="http://www.w3.org/2000/svg">' +
      '<script>window.__lrIconSlotXss = "script";</script>' +
      '<foreignObject><div>embedded</div></foreignObject>' +
      '<style>path { stroke: url(https://tracker.test/style.svg#x); }</style>' +
      '<image href="https://tracker.test/image.svg" />' +
      '<path id="external" fill="url(https://tracker.test/paint.svg#x)" ' +
        'style="stroke: url(https://tracker.test/stroke.svg#x)" />' +
      '<path id="local" fill="url(#paint)" />' +
    '</svg>',
    'image/svg+xml',
  );
  const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
  for (const child of [...source.documentElement.children]) {
    el.append(document.importNode(child, true));
  }
  await el.updateComplete;

  const shadow = el.shadowRoot!;
  expect(shadow.querySelectorAll('script, foreignObject, style, image')).to.have.length(0);
  expect(shadow.querySelector('#external')?.hasAttribute('fill')).to.be.false;
  expect(shadow.querySelector('#external')?.hasAttribute('style')).to.be.false;
  expect(shadow.querySelector('#local')?.getAttribute('fill')).to.equal('url(#paint)');
  expect(flag['__lrIconSlotXss']).to.equal(undefined);
  expect(shadow.innerHTML.includes('tracker.test')).to.be.false;
});

it('tracks assigned SVG attribute and descendant mutations only while connected', async () => {
  const el = (await fixture(html`
    <lr-icon
      ><g><path d="M1 1"></path></g
    ></lr-icon>
  `)) as LyraIcon;
  const parent = el.parentElement!;
  const sourceGroup = el.querySelector('g')!;
  const sourcePath = sourceGroup.querySelector('path')!;

  sourcePath.setAttribute('d', 'M2 2');
  const sourceCircle = document.createElement('circle');
  sourceCircle.setAttribute('r', '4');
  sourceGroup.append(sourceCircle);
  await aTimeout(0);
  expect(el.shadowRoot!.querySelector('svg > g > path')!.getAttribute('d')).to.equal('M2 2');
  expect(el.shadowRoot!.querySelector('svg > g > circle')!.getAttribute('r')).to.equal('4');

  el.remove();
  sourcePath.setAttribute('d', 'M3 3');
  await aTimeout(0);
  expect(el.shadowRoot!.querySelector('svg > g > path')!.getAttribute('d')).to.equal('M2 2');

  parent.append(el);
  await aTimeout(0);
  expect(el.shadowRoot!.querySelector('svg > g > path')!.getAttribute('d')).to.equal('M3 3');
});

it('clones and observes custom SVG content with the adopted owner-document realm', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const frameDocument = frame.contentDocument!;
    // Upgrade and render in the defining realm first; Lit constructed stylesheets cannot be
    // installed for the first time in a different document.
    const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
    el.remove();
    frameDocument.adoptNode(el);
    const group = frameDocument.createElementNS('http://www.w3.org/2000/svg', 'g');
    const path = frameDocument.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M1 1');
    group.append(path);
    el.append(group);
    frameDocument.body.append(el);
    await el.updateComplete;

    const copy = el.shadowRoot!.querySelector<SVGPathElement>('svg > g > path');
    expect(Boolean(copy), 'foreign-realm Element checks do not discard assigned geometry').to.be.true;
    expect(copy!.ownerDocument === frameDocument).to.be.true;
    path.setAttribute('d', 'M2 2');
    await aTimeout(0);
    expect(el.shadowRoot!.querySelector('svg > g > path')!.getAttribute('d')).to.equal('M2 2');
    (frame.contentWindow as Window & typeof globalThis).fetch = (() => new Promise(() => {})) as typeof fetch;
    el.src = 'https://icons.test/adopted-sink.svg';
    await waitUntil(
      () => frameDocument.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`) !== null,
      'the adopted icon acquires its sink in the active document',
    );
  } finally {
    frame.remove();
  }
});

it('acquires its assertive announcement sink only when a remote load starts, and releases it on disconnect', async () => {
  const selector = `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`;
  const builtIn = (await fixture(html`<lr-icon name="search"></lr-icon>`)) as LyraIcon;
  expect(document.querySelector(selector) === null, 'a built-in glyph can never announce').to.be.true;
  builtIn.remove();

  const restore = stubFetch(() => new Promise<Response>(() => {}));
  try {
    const el = (await fixture(html`<lr-icon src="https://icons.test/pending-sink.svg"></lr-icon>`)) as LyraIcon;
    await waitUntil(() => document.querySelector(selector) !== null, 'the sink mounts when the load starts');
    const sink = document.querySelector<HTMLElement>(selector)!;
    expect(sink.parentElement === document.body).to.be.true;
    expect(sink.childElementCount).to.equal(0);
    el.remove();
    expect(document.querySelector(selector) === null, 'the last icon holder releases the sink').to.be.true;
  } finally {
    restore();
  }
});

// ---------------------------------------------------------------------------
// Icon libraries, remote `src`, and the sanitization pipeline
// ---------------------------------------------------------------------------

const CIRCLE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="5"></circle></svg>';
const RECT_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="2" y="2" width="8" height="8"></rect></svg>';

function svgResponse(body: string, ok = true): Response {
  return {
    ok,
    status: ok ? 200 : 404,
    statusText: ok ? 'OK' : 'Not Found',
    text: () => Promise.resolve(body),
  } as Response;
}

/** Stubs `window.fetch`, returning the restore function every caller runs from a `finally`. */
function stubFetch(handler: (url: string, init?: RequestInit) => Promise<Response>): () => void {
  const original = window.fetch;
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
    handler(String(input), init)) as typeof window.fetch;
  return () => {
    window.fetch = original;
  };
}

const partCount = (el: LyraIcon, selector: string): number => el.shadowRoot!.querySelectorAll(selector).length;

describe('lr-icon stroke weight', () => {
  it('draws built-in icons at the 1.75 default, follows the token and theme hook, and leaves fetched SVG alone', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-icon name="search"></lr-icon><lr-icon></lr-icon></div>`);
    const [builtIn, fetched] = [...wrapper.querySelectorAll<LyraIcon>('lr-icon')] as [LyraIcon, LyraIcon];
    const stroke = (el: LyraIcon): string => getComputedStyle(el.shadowRoot!.querySelector('[part="svg"]')!).strokeWidth;
    expect(builtIn.shadowRoot!.querySelector('[part="svg"]')!.hasAttribute('stroke-width')).to.equal(false);
    expect(stroke(builtIn)).to.equal('1.75px');
    wrapper.style.setProperty('--lr-theme-icon-stroke-width', '1.5');
    expect(stroke(builtIn)).to.equal('1.5px');
    builtIn.style.setProperty('--lr-icon-stroke-width', '2');
    expect(stroke(builtIn)).to.equal('2px');

    const restore = stubFetch(() => Promise.resolve(svgResponse(CIRCLE_SVG)));
    try {
      const loaded = oneEvent(fetched, 'lr-load');
      fetched.src = 'https://icons.test/stroke-weight.svg';
      await loaded;
      fetched.style.setProperty('--lr-icon-stroke-width', '3');
      expect(stroke(fetched)).to.equal('1px');
    } finally {
      restore();
    }
  });
});

describe('lr-icon icon libraries', () => {
  afterEach(() => {
    __clearIconResourceCacheForTesting();
    unregisterIconLibrary('test-lib');
    unregisterIconLibrary('late-lib');
    unregisterIconLibrary('swap-lib');
    unregisterIconLibrary('mutator-lib');
    unregisterIconLibrary('revert-lib');
    unregisterIconLibrary('async-lib');
    unregisterIconLibrary('mutator-a');
    unregisterIconLibrary('mutator-b');
    unregisterIconLibrary('duotone-lib');
    unregisterIconLibrary('notify-lib');
    unregisterIconLibrary('invalid-resolver');
    unregisterIconLibrary('empty-resolver');
    unregisterIconLibrary('bundled-icons');
  });

  it('registers, looks up, and unregisters a library', () => {
    const resolver = (name: string) => `https://icons.test/${name}.svg`;
    registerIconLibrary('test-lib', { resolver });
    expect(getIconLibrary('test-lib')?.name).to.equal('test-lib');
    expect(getIconLibrary('test-lib')?.resolver('star', '', '')).to.equal('https://icons.test/star.svg');
    unregisterIconLibrary('test-lib');
    expect(getIconLibrary('test-lib')).to.equal(undefined);
  });

  it('continues notifying icon subscribers with one fixed dev diagnostic that omits listener failures', () => {
    let failure = new Error('subscriber failed; listener-secret');
    const notifications: string[] = [];
    const warnings: unknown[][] = [];
    const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
    const originalIssuedWarnings = runtime.litIssuedWarnings;
    const unsubscribeThrowing = subscribeIconLibrary(() => {
      throw failure;
    });
    const unsubscribeHealthy = subscribeIconLibrary((name) => notifications.push(name));
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => warnings.push(args);
    runtime.litIssuedWarnings = new Set();
    try {
      registerIconLibrary('notify-lib', { resolver: () => '' });
      failure = new Error('second failure');
      registerIconLibrary('notify-lib', { resolver: () => '' });
    } finally {
      unsubscribeThrowing();
      unsubscribeHealthy();
      console.warn = originalWarn;
      if (originalIssuedWarnings === undefined) delete runtime.litIssuedWarnings;
      else runtime.litIssuedWarnings = originalIssuedWarnings;
    }

    expect(notifications).to.deep.equal(['notify-lib', 'notify-lib']);
    expect(warnings).to.have.lengthOf(1);
    const message = warnings.flat().map(String).join(' ');
    expect(message).to.equal('<lr-icon> ignored a throwing icon library listener.');
    expect(message).to.not.contain('subscriber failed; listener-secret');
    expect(message).to.not.contain('second failure');
  });

  it('stays silent for throwing icon-library listeners when Lit development diagnostics are unavailable', () => {
    const warnings: unknown[][] = [];
    const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
    const originalIssuedWarnings = runtime.litIssuedWarnings;
    const unsubscribeThrowing = subscribeIconLibrary(() => {
      throw new Error('production secret');
    });
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => warnings.push(args);
    delete runtime.litIssuedWarnings;
    try {
      registerIconLibrary('notify-lib', { resolver: () => '' });
    } finally {
      unsubscribeThrowing();
      console.warn = originalWarn;
      if (originalIssuedWarnings === undefined) delete runtime.litIssuedWarnings;
      else runtime.litIssuedWarnings = originalIssuedWarnings;
    }

    expect(warnings).to.have.lengthOf(0);
  });

  it('fails closed when an icon-library resolver returns a non-string value', async () => {
    registerIconLibrary('invalid-resolver', {
      resolver: () => 42 as unknown as string,
    });
    const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
    const errored = oneEvent(el, 'lr-error');
    el.library = 'invalid-resolver';
    el.name = 'bad-icon';
    const event = await errored;

    expect((event.detail as { src: string }).src).to.equal('bad-icon');
    expect(partCount(el, '[part="error"]')).to.equal(1);
    expect(partCount(el, 'svg')).to.equal(0);
  });

  it('treats an empty icon-library resolution as idle input', async () => {
    registerIconLibrary('empty-resolver', { resolver: () => '' });
    const el = (await fixture(
      html`<lr-icon library="empty-resolver" name="missing"></lr-icon>`,
    )) as LyraIcon;
    const seam = el as unknown as { fetchState: { kind: string } };

    await waitUntil(() => seam.fetchState.kind === 'idle');
    expect(partCount(el, '[part="error"]')).to.equal(0);
    expect(partCount(el, '[part="empty"]')).to.equal(0);
  });

  it('resolves and sanitizes bundled geometry without fetching and mutates private copies', async () => {
    const raw = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
      '<rect x="2" y="2" width="20" height="20" fill="currentColor"/>' +
      '<circle cx="12" cy="12" r="4"/><image href="https://icons.test/external.png"/></svg>';
    let fetches = 0;
    let mutations = 0;
    let copiesStartedClean = true;
    const restore = stubFetch(() => {
      fetches++;
      return Promise.reject(new TypeError('bundled icons must not fetch'));
    });
    try {
      registerIconLibrary('bundled-icons', {
        inlineSvg: true,
        resolver: (name, family, variant) => name === 'status' && family === 'badge' && variant === 'solid' ? raw : '',
        mutator: node => {
          copiesStartedClean &&= !node.hasAttribute('data-instance') && !node.querySelector('[href]');
          node.setAttribute('data-instance', String(++mutations));
        },
      });
      const first = await fixture<LyraIcon>(html`<lr-icon library="bundled-icons" family="badge" variant="solid" label="Status"></lr-icon>`);
      const second = await fixture<LyraIcon>(html`<lr-icon library="bundled-icons" family="badge" variant="solid"></lr-icon>`);
      const loaded = oneEvent(first, 'lr-load');
      first.name = 'status';
      expect(((await loaded).detail as { src: string }).src).to.equal('status');
      const secondLoaded = oneEvent(second, 'lr-load');
      second.name = 'status';
      await secondLoaded;
      expect(mutations).to.equal(2);
      expect(fetches).to.equal(0);
      expect(copiesStartedClean).to.equal(true);
      expect(partCount(first, '[part="svg"] rect[fill="currentColor"]')).to.equal(1);
      expect(partCount(first, '[part="svg"] circle')).to.equal(1);
      expect(first.shadowRoot!.querySelector('[part="svg"]')!.getAttribute('data-instance')).to.equal('1');
      expect(second.shadowRoot!.querySelector('[part="svg"]')!.getAttribute('data-instance')).to.equal('2');
      await expect(first).to.be.accessible();
    } finally {
      restore();
    }
  });

  it('rejects bundled SVG over the UTF-8 byte limit before rendering or mutating it', async () => {
    const raw = '<svg xmlns="http://www.w3.org/2000/svg"><desc>' + 'é'.repeat(530_000) + '</desc></svg>';
    let mutations = 0;
    registerIconLibrary('bundled-icons', {
      inlineSvg: true,
      resolver: () => raw,
      mutator: () => { mutations++; },
    });
    const el = await fixture<LyraIcon>(html`<lr-icon library="bundled-icons"></lr-icon>`);
    const errored = oneEvent(el, 'lr-error');
    el.name = 'oversized';
    const { src, error } = (await errored).detail as { src: string; error: { reason: string } };
    expect(src).to.equal('oversized');
    expect(error.reason).to.equal('too-large');
    expect(mutations).to.equal(0);
    expect(partCount(el, '[part="svg"]')).to.equal(0);
  });

  it('ignores a bundled icon resolution superseded by a new name', async () => {
    let finishSlow: ((raw: string) => void) | undefined;
    let requestedSlow = false;
    const slow = new Promise<string>(resolve => { finishSlow = resolve; });
    registerIconLibrary('bundled-icons', {
      inlineSvg: true,
      resolver: name => {
        if (name !== 'slow') return RECT_SVG;
        requestedSlow = true;
        return slow;
      },
    });
    const el = await fixture<LyraIcon>(html`<lr-icon library="bundled-icons" name="slow"></lr-icon>`);
    await waitUntil(() => requestedSlow);
    const loaded = oneEvent(el, 'lr-load');
    el.name = 'current';
    expect(((await loaded).detail as { src: string }).src).to.equal('current');
    finishSlow?.(CIRCLE_SVG);
    await slow;
    await el.updateComplete;
    expect(partCount(el, '[part="svg"] rect')).to.equal(1);
    expect(partCount(el, '[part="svg"] circle')).to.equal(0);
  });

  it('resolves a library icon through the resolver and renders the sanitized SVG', async () => {
    const requested: string[] = [];
    const restore = stubFetch((url) => {
      requested.push(url);
      return Promise.resolve(svgResponse(CIRCLE_SVG));
    });
    try {
      registerIconLibrary('test-lib', {
        resolver: (name) => `https://icons.test/${name}.svg`,
      });
      const el = (await fixture(html`<lr-icon library="test-lib" name="star"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(el, '[part="svg"] circle') === 1);
      expect(requested).to.deep.equal(['https://icons.test/star.svg']);
      expect(partCount(el, '[part="error"]')).to.equal(0);
    } finally {
      restore();
    }
  });

  it('loads a direct `src` and emits lr-load once the icon is in the DOM', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse(CIRCLE_SVG)));
    try {
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      const loaded = oneEvent(el, 'lr-load');
      el.src = 'https://icons.test/star.svg';
      const event = await loaded;
      expect((event.detail as { src: string }).src).to.equal('https://icons.test/star.svg');
      expect(partCount(el, '[part="svg"] circle')).to.equal(1);
    } finally {
      restore();
    }
  });

  it('turns a rejected network request into the localized load fallback', async () => {
    const restore = stubFetch(() => Promise.reject(new TypeError('offline')));
    try {
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      const errored = oneEvent(el, 'lr-error');
      el.src = 'https://icons.test/offline.svg';
      const event = await errored;

      expect((event.detail as { src: string }).src).to.equal('https://icons.test/offline.svg');
      expect(partCount(el, '[part="error"]')).to.equal(1);
      expect(el.shadowRoot!.textContent).to.not.include('offline');
    } finally {
      restore();
    }
  });

  it('turns a rejected response body into the localized load fallback', async () => {
    const restore = stubFetch(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        statusText: 'OK',
        text: () => Promise.reject(new Error('stream failed')),
      } as Response),
    );
    try {
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      const errored = oneEvent(el, 'lr-error');
      el.src = 'https://icons.test/broken-stream.svg';
      await errored;

      expect(partCount(el, '[part="error"]')).to.equal(1);
      expect(el.shadowRoot!.textContent).to.not.include('stream failed');
    } finally {
      restore();
    }
  });

  it('imports a cached canonical SVG into the adopted owner realm before running a mutator', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const frameView = frame.contentWindow!;
    const originalOwnerFetch = frameView.fetch;
    frameView.fetch = (() => Promise.resolve(svgResponse(CIRCLE_SVG))) as typeof frameView.fetch;
    try {
      const frameDocument = frame.contentDocument!;
      let mutatorDocument: Document | undefined;
      registerIconLibrary('owner-realm-lib', {
        resolver: () => 'https://icons.test/owner-realm.svg',
        mutator: (svg) => {
          mutatorDocument = svg.ownerDocument;
        },
      });
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      el.remove();
      el.library = 'owner-realm-lib';
      el.name = 'star';
      frameDocument.adoptNode(el);
      const loaded = oneEvent(el, 'lr-load');
      frameDocument.body.append(el);
      await loaded;

      expect(mutatorDocument === frameDocument).to.be.true;
      expect(el.shadowRoot!.querySelector('[part="svg"]')!.ownerDocument === frameDocument).to.be.true;
    } finally {
      unregisterIconLibrary('owner-realm-lib');
      __clearIconResourceCacheForTesting();
      frameView.fetch = originalOwnerFetch;
      frame.remove();
    }
  });

  it('resolves and fetches relative sources in each pre-connect adopted owner realm', async () => {
    const firstFrame = document.createElement('iframe');
    const secondFrame = document.createElement('iframe');
    document.body.append(firstFrame, secondFrame);
    const firstView = firstFrame.contentWindow!;
    const secondView = secondFrame.contentWindow!;
    const originalAmbientFetch = window.fetch;
    const originalFirstFetch = firstView.fetch;
    const originalSecondFetch = secondView.fetch;
    const firstRequests: string[] = [];
    const secondRequests: string[] = [];
    let ambientRequests = 0;
    try {
      const firstBase = firstFrame.contentDocument!.createElement('base');
      firstBase.href = 'https://first-owner.test/app/';
      firstFrame.contentDocument!.head.append(firstBase);
      const secondBase = secondFrame.contentDocument!.createElement('base');
      secondBase.href = 'https://second-owner.test/dashboard/';
      secondFrame.contentDocument!.head.append(secondBase);

      window.fetch = (() => {
        ambientRequests += 1;
        return Promise.reject(new Error('ambient fetch must not service an adopted icon'));
      }) as typeof window.fetch;
      firstView.fetch = ((input: RequestInfo | URL) => {
        firstRequests.push(String(input));
        return Promise.resolve(svgResponse(CIRCLE_SVG));
      }) as typeof firstView.fetch;
      secondView.fetch = ((input: RequestInfo | URL) => {
        secondRequests.push(String(input));
        return Promise.resolve(svgResponse(RECT_SVG));
      }) as typeof secondView.fetch;

      // Render once in the defining realm so Lit can install its shared constructed stylesheet;
      // the remote source itself is still configured and first loaded only after disconnected
      // adoption into the destination document.
      const first = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      first.remove();
      firstFrame.contentDocument!.adoptNode(first);
      first.src = 'icons/shared.svg';
      const firstLoaded = oneEvent(first, 'lr-load');
      firstFrame.contentDocument!.body.append(first);

      const second = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      second.remove();
      secondFrame.contentDocument!.adoptNode(second);
      second.src = 'icons/shared.svg';
      const secondLoaded = oneEvent(second, 'lr-load');
      secondFrame.contentDocument!.body.append(second);
      await Promise.all([firstLoaded, secondLoaded]);

      expect(ambientRequests).to.equal(0);
      expect(firstRequests).to.deep.equal(['https://first-owner.test/app/icons/shared.svg']);
      expect(secondRequests).to.deep.equal(['https://second-owner.test/dashboard/icons/shared.svg']);
      expect(first.shadowRoot!.querySelectorAll('[part="svg"] circle').length).to.equal(1);
      expect(second.shadowRoot!.querySelectorAll('[part="svg"] rect').length).to.equal(1);

      // An absolute URL can still produce different responses in different client contexts
      // (same-origin credentials, service workers, and policy all belong to the calling window),
      // so the canonical cache must not let one owner satisfy another owner's request.
      const firstShared = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      firstShared.remove();
      firstFrame.contentDocument!.adoptNode(firstShared);
      firstShared.src = 'https://shared-icons.test/icon.svg';
      const firstSharedLoaded = oneEvent(firstShared, 'lr-load');
      firstFrame.contentDocument!.body.append(firstShared);

      const secondShared = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      secondShared.remove();
      secondFrame.contentDocument!.adoptNode(secondShared);
      secondShared.src = 'https://shared-icons.test/icon.svg';
      const secondSharedLoaded = oneEvent(secondShared, 'lr-load');
      secondFrame.contentDocument!.body.append(secondShared);
      await Promise.all([firstSharedLoaded, secondSharedLoaded]);

      expect(firstRequests).to.deep.equal([
        'https://first-owner.test/app/icons/shared.svg',
        'https://shared-icons.test/icon.svg',
      ]);
      expect(secondRequests).to.deep.equal([
        'https://second-owner.test/dashboard/icons/shared.svg',
        'https://shared-icons.test/icon.svg',
      ]);
      expect(firstShared.shadowRoot!.querySelectorAll('[part="svg"] circle').length).to.equal(1);
      expect(secondShared.shadowRoot!.querySelectorAll('[part="svg"] rect').length).to.equal(1);
    } finally {
      window.fetch = originalAmbientFetch;
      firstView.fetch = originalFirstFetch;
      secondView.fetch = originalSecondFetch;
      __clearIconResourceCacheForTesting();
      firstFrame.remove();
      secondFrame.remove();
    }
  });

  it('strips scripting from fetched SVG markup before it reaches the DOM', async () => {
    const flag = window as unknown as Record<string, unknown>;
    delete flag['__lrIconXss'];
    const malicious =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
      '<script>window.__lrIconXss = "script";</script>' +
      '<circle cx="12" cy="12" r="5" onload="window.__lrIconXss = \'onload\'"></circle>' +
      '<a href="javascript:window.__lrIconXss = \'href\'"><rect width="4" height="4"></rect></a>' +
      '</svg>';
    const restore = stubFetch(() => Promise.resolve(svgResponse(malicious)));
    try {
      const el = (await fixture(html`<lr-icon src="https://icons.test/evil.svg"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(el, '[part="svg"]') === 1);
      // wait-reason: negative assertion, a sanitized payload must not execute scripts or handlers after it renders
      await aTimeout(20);
      expect(partCount(el, 'script')).to.equal(0);
      expect(el.shadowRoot!.querySelector('circle')!.hasAttribute('onload')).to.be.false;
      expect(el.shadowRoot!.innerHTML.includes('javascript:')).to.be.false;
      expect(flag['__lrIconXss']).to.equal(undefined);
    } finally {
      delete flag['__lrIconXss'];
      restore();
    }
  });

  it('strips every external SVG resource sink while retaining local fragment references', async () => {
    const remote =
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">' +
      '<defs><path id="local" d="M0 0h1v1z"/></defs>' +
      '<use id="same" href="#local"/><use id="external" href="https://tracker.test/a.svg#x"/>' +
      '<image id="image" xlink:href="https://tracker.test/pixel.png"/>' +
      '<path id="paint" fill="url(https://tracker.test/paint.svg#x)" style="filter:url(https://tracker.test/f.svg#x)"/>' +
      '<path id="safe-paint" fill="currentColor"/>' +
      '<path id="escaped-paint" fill="u\\72l(https://tracker.test/escaped.svg#x)"/>' +
      '<style>@import url(https://tracker.test/icon.css); path{stroke:url(https://tracker.test/s.svg#x)}</style>' +
      '</svg>';
    const restore = stubFetch(() => Promise.resolve(svgResponse(remote)));
    try {
      const el = (await fixture(html`<lr-icon src="https://icons.test/resources.svg"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(el, '[part="svg"]') === 1);
      const same = el.shadowRoot!.querySelector('#same')!;
      const external = el.shadowRoot!.querySelector('#external')!;
      const image = el.shadowRoot!.querySelector('#image');
      const paint = el.shadowRoot!.querySelector('#paint')!;
      const safePaint = el.shadowRoot!.querySelector('#safe-paint')!;
      const escapedPaint = el.shadowRoot!.querySelector('#escaped-paint')!;
      expect(same.getAttribute('href')).to.equal('#local');
      expect(external.hasAttribute('href')).to.be.false;
      expect(image?.hasAttribute('href') ?? false).to.be.false;
      expect(image?.hasAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? false).to.be.false;
      expect(paint.hasAttribute('fill')).to.be.false;
      expect(paint.hasAttribute('style')).to.be.false;
      expect(safePaint.getAttribute('fill')).to.equal('currentColor');
      expect(escapedPaint.hasAttribute('fill')).to.be.false;
      expect(el.shadowRoot!.querySelectorAll('style').length).to.equal(0);
      expect(el.shadowRoot!.innerHTML.includes('tracker.test')).to.be.false;
    } finally {
      restore();
    }
  });

  it('keeps a local xlink:href use reference in a remote sprite', async () => {
    const remote =
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">' +
      '<defs><path id="local" d="M0 0h1v1z"/></defs><use id="legacy" xlink:href="#local"/></svg>';
    const restore = stubFetch(() => Promise.resolve(svgResponse(remote)));
    try {
      const el = (await fixture(html`<lr-icon src="https://icons.test/legacy-sprite.svg"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(el, '[part="svg"]') === 1);
      const legacy = el.shadowRoot!.querySelector('#legacy')!;
      const reference = legacy.getAttribute('href') ?? legacy.getAttribute('xlink:href');
      expect(reference).to.equal('#local');
    } finally {
      restore();
    }
  });

  it('never fetches a URL the fetch allowlist rejects, and fails closed instead', async () => {
    let calls = 0;
    const restore = stubFetch(() => {
      calls += 1;
      return Promise.resolve(svgResponse(CIRCLE_SVG));
    });
    try {
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      const errored = oneEvent(el, 'lr-error');
      el.src = 'javascript:alert(1)';
      await errored;
      expect(calls).to.equal(0);
      expect(partCount(el, '[part="error"]')).to.equal(1);
      expect(partCount(el, 'svg')).to.equal(0);
    } finally {
      restore();
    }
  });

  it('announces a localized failure through light DOM, not a shadow live region', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse('', false)));
    try {
      const el = (await fixture(html`<lr-icon label="Status"></lr-icon>`)) as LyraIcon;
      const errored = oneEvent(el, 'lr-error');
      el.src = 'https://icons.test/missing.svg';
      await errored;
      const alert = el.shadowRoot!.querySelector('[part="error"]')!;
      expect(alert.getAttribute('role')).to.equal(null);
      expect(alert.getAttribute('aria-hidden')).to.equal('true');
      expect(alert.textContent!.trim().length > 0).to.be.true;
      expect(alert.textContent!.includes('404')).to.be.false;
      expect(alert.textContent!.includes('Not Found')).to.be.false;
      const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)!;
      expect(sink.parentElement === document.body).to.be.true;
      expect(sink.childElementCount).to.equal(1);
      expect(sink.textContent).to.equal(alert.textContent);
      expect(partCount(el, 'svg')).to.equal(0);
    } finally {
      restore();
    }
  });

  it('keeps a remote failure silent for a decorative icon but still emits lr-error', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse('', false)));
    try {
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      const errored = oneEvent(el, 'lr-error');
      el.src = 'https://icons.test/decorative-missing.svg';
      await errored;
      const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`);
      expect(sink?.textContent ?? '').to.equal('');
    } finally {
      restore();
    }
  });

  it('keeps a remote failure silent while the icon host is hidden', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse('', false)));
    try {
      const el = (await fixture(html`<lr-icon hidden></lr-icon>`)) as LyraIcon;
      const errored = oneEvent(el, 'lr-error');
      el.src = 'https://icons.test/hidden-missing.svg';
      await errored;
      const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)!;

      expect(sink.childElementCount).to.equal(0);
      expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(1);
    } finally {
      restore();
    }
  });

  it('routes the failure message through .strings so it can be translated', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse('', false)));
    try {
      const el = (await fixture(
        html`<lr-icon .strings=${{ iconLoadError: 'Icone indisponible' }}></lr-icon>`,
      )) as LyraIcon;
      const errored = oneEvent(el, 'lr-error');
      el.src = 'https://icons.test/missing.svg';
      await errored;
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent!.trim()).to.equal('Icone indisponible');
    } finally {
      restore();
    }
  });

  it('treats an empty-but-valid response as its own state, not an error', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse('')));
    try {
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      const loaded = oneEvent(el, 'lr-load');
      el.src = 'https://icons.test/blank.svg';
      await loaded;
      expect(partCount(el, '[part="empty"]')).to.equal(1);
      expect(partCount(el, '[part="error"]')).to.equal(0);
    } finally {
      restore();
    }
  });

  it('fails closed when the dompurify peer cannot be loaded', async () => {
    const originalWarn = console.warn;
    console.warn = () => {};
    clearIconSanitizerCache();
    // The sanitizer is shared and a failed load is retried, so the missing peer is simulated at the
    // shared import itself; every consumer of the shared loader, the icon included, sees it fail.
    __setDompurifyImporterForTesting(() => Promise.reject(new Error('no dompurify')));
    const restore = stubFetch(() => Promise.resolve(svgResponse(CIRCLE_SVG)));
    try {
      expect(await loadIconSanitizer()).to.equal(null);
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      const errored = oneEvent(el, 'lr-error');
      el.src = 'https://icons.test/star.svg';
      await errored;
      expect(partCount(el, '[part="error"]')).to.equal(1);
      expect(partCount(el, 'circle')).to.equal(0);
    } finally {
      restore();
      __setDompurifyImporterForTesting(undefined);
      clearIconSanitizerCache();
      console.warn = originalWarn;
    }
  });

  it('re-resolves already-rendered icons when their library is registered late', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse(CIRCLE_SVG)));
    try {
      const el = (await fixture(html`<lr-icon library="late-lib" name="search"></lr-icon>`)) as LyraIcon;
      expect(partCount(el, 'svg > path')).to.equal(1);
      const loaded = oneEvent(el, 'lr-load');
      registerIconLibrary('late-lib', {
        resolver: (name) => `https://icons.test/${name}.svg`,
      });
      await loaded;
      expect(partCount(el, '[part="svg"] circle')).to.equal(1);
    } finally {
      restore();
    }
  });

  it('re-resolves when a library is re-registered with a different resolver', async () => {
    const restore = stubFetch((url) => Promise.resolve(svgResponse(url.includes('/v2/') ? RECT_SVG : CIRCLE_SVG)));
    try {
      registerIconLibrary('swap-lib', {
        resolver: (name) => `https://icons.test/${name}.svg`,
      });
      const el = (await fixture(html`<lr-icon library="swap-lib" name="star"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(el, '[part="svg"] circle') === 1);
      const loaded = oneEvent(el, 'lr-load');
      registerIconLibrary('swap-lib', {
        resolver: (name) => `https://icons.test/v2/${name}.svg`,
      });
      await loaded;
      expect(partCount(el, '[part="svg"] rect')).to.equal(1);
      expect(partCount(el, '[part="svg"] circle')).to.equal(0);
    } finally {
      restore();
    }
  });

  it('falls back to the built-in glyph set when a library is unregistered', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse(CIRCLE_SVG)));
    try {
      registerIconLibrary('revert-lib', {
        resolver: (name) => `https://icons.test/${name}.svg`,
      });
      const el = (await fixture(html`<lr-icon library="revert-lib" name="search"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(el, '[part="svg"] circle') === 1);
      unregisterIconLibrary('revert-lib');
      await waitUntil(() => partCount(el, 'svg > path') === 1);
      expect(partCount(el, 'circle')).to.equal(0);
    } finally {
      restore();
    }
  });

  it('runs a library mutator on the sanitized SVG', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse(CIRCLE_SVG)));
    try {
      registerIconLibrary('mutator-lib', {
        resolver: (name) => `https://icons.test/${name}.svg`,
        mutator: (svg) => svg.setAttribute('data-mutated', 'yes'),
      });
      const el = (await fixture(html`<lr-icon library="mutator-lib" name="star"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(el, '[part="svg"]') === 1);
      expect(el.shadowRoot!.querySelector('[part="svg"]')!.getAttribute('data-mutated')).to.equal('yes');
    } finally {
      restore();
    }
  });

  it('keeps the built-in fallback when a mutator unregisters its own library', async () => {
    const library = 'self-unregistering-mutator';
    const restore = stubFetch(() => Promise.resolve(svgResponse(CIRCLE_SVG)));
    let el: LyraIcon | undefined;
    let mutations = 0;
    try {
      registerIconLibrary(library, {
        resolver: () => 'https://icons.test/self-unregistering.svg',
        mutator: () => {
          mutations += 1;
          unregisterIconLibrary(library);
        },
      });
      el = await fixture<LyraIcon>(html`<lr-icon></lr-icon>`);
      const events: string[] = [];
      el.addEventListener('lr-load', () => events.push('load'));
      el.addEventListener('lr-error', () => events.push('error'));
      el.library = library;
      el.name = 'search';
      await waitUntil(() => mutations === 1, 'the library mutator unregisters itself');
      await el.updateComplete;
      await Promise.resolve();

      expect(getIconLibrary(library)).to.equal(undefined);
      expect(partCount(el, '[part="svg"] > path')).to.equal(1);
      expect(partCount(el, '[part="svg"] circle')).to.equal(0);
      expect(partCount(el, '[part="error"]')).to.equal(0);
      expect(events).to.deep.equal([]);
    } finally {
      el?.remove();
      unregisterIconLibrary(library);
      restore();
    }
  });

  it('retires a mutator that disconnects its icon and loads freshly after reconnect', async () => {
    const library = 'disconnecting-mutator';
    const source = 'https://icons.test/disconnecting-mutator.svg';
    const restore = stubFetch(() => Promise.resolve(svgResponse(CIRCLE_SVG)));
    let el: LyraIcon | undefined;
    let resolutions = 0;
    let mutations = 0;
    try {
      registerIconLibrary(library, {
        resolver: () => {
          resolutions += 1;
          return source;
        },
        mutator: (svg) => {
          mutations += 1;
          svg.setAttribute('data-mutator-invocation', String(mutations));
          if (mutations === 1) el!.remove();
        },
      });
      const container = await fixture<HTMLDivElement>(html`<div><lr-icon></lr-icon></div>`);
      el = container.querySelector<LyraIcon>('lr-icon')!;
      const loads: string[] = [];
      let errors = 0;
      el.addEventListener('lr-load', (event) => loads.push(event.detail.src));
      el.addEventListener('lr-error', () => errors += 1);
      el.library = library;
      el.name = 'search';
      await waitUntil(() => mutations === 1, 'the first mutator invocation disconnects its icon');
      await el.updateComplete;
      await Promise.resolve();

      expect(el.isConnected).to.equal(false);
      expect(resolutions).to.equal(1);
      expect(partCount(el, '[part="svg"] > path')).to.equal(1);
      expect(partCount(el, '[part="svg"] circle')).to.equal(0);
      expect(partCount(el, '[data-mutator-invocation]')).to.equal(0);
      expect(partCount(el, '[part="error"]')).to.equal(0);
      expect(loads).to.deep.equal([]);
      expect(errors).to.equal(0);

      const loaded = oneEvent(el, 'lr-load');
      container.append(el);
      await loaded;
      expect(el.isConnected).to.equal(true);
      expect(resolutions).to.equal(2);
      expect(mutations).to.equal(2);
      expect(partCount(el, '[part="svg"] circle')).to.equal(1);
      expect(el.shadowRoot!.querySelector('[part="svg"]')!.getAttribute('data-mutator-invocation')).to.equal('2');
      expect(partCount(el, '[part="error"]')).to.equal(0);
      expect(loads).to.deep.equal([source]);
      expect(errors).to.equal(0);
    } finally {
      el?.remove();
      unregisterIconLibrary(library);
      restore();
    }
  });

  it('reports an active request AbortError and recovers when its source changes', async () => {
    const failedSource = 'https://icons.test/active-abort.svg';
    const recoveredSource = 'https://icons.test/after-active-abort.svg';
    const message = 'Remote glyph unavailable';
    const failure = new DOMException('transport ended unexpectedly', 'AbortError');
    let rejectFetch: ((reason: unknown) => void) | undefined;
    let requestSignal: AbortSignal | null | undefined;
    const requested: string[] = [];
    const restore = stubFetch((url, init) => {
      requested.push(url);
      if (url === failedSource) {
        requestSignal = init?.signal;
        return new Promise<Response>((_resolve, reject) => { rejectFetch = reject; });
      }
      return Promise.resolve(svgResponse(RECT_SVG));
    });
    let el: LyraIcon | undefined;
    try {
      el = await fixture<LyraIcon>(html`<lr-icon label="Glyph" .strings=${{ iconLoadError: message }}></lr-icon>`);
      const loads: string[] = [];
      const errors: Array<{ src: string; error: unknown }> = [];
      el.addEventListener('lr-load', (event) => loads.push(event.detail.src));
      el.addEventListener('lr-error', (event) => errors.push(event.detail));
      el.src = failedSource;
      await waitUntil(() => rejectFetch !== undefined, 'the current request starts');
      expect(el.isConnected).to.equal(true);
      expect(requestSignal?.aborted).to.equal(false);
      rejectFetch!(failure);
      await waitUntil(() => partCount(el!, '[part="error"]') === 1, 'an active transport abort receives an error fallback');

      expect(errors.length).to.equal(1);
      expect(errors[0]!.src).to.equal(failedSource);
      expect(errors[0]!.error === failure).to.equal(true);
      expect(loads).to.deep.equal([]);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(message);
      expect(el.shadowRoot!.textContent).not.to.include(failure.message);
      const sink = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)!;
      expect(sink.lastElementChild?.textContent).to.equal(message);

      const loaded = oneEvent(el, 'lr-load');
      el.src = recoveredSource;
      await loaded;
      expect(partCount(el, '[part="svg"] rect')).to.equal(1);
      expect(partCount(el, '[part="error"]')).to.equal(0);
      expect(errors.length).to.equal(1);
      expect(loads).to.deep.equal([recoveredSource]);
      expect(requested).to.deep.equal([failedSource, recoveredSource]);
    } finally {
      el?.remove();
      restore();
    }
  });

  for (const retirement of ['disconnect', 'replacement'] as const) {
    it(`keeps a retired request AbortError silent after ${retirement}`, async () => {
      const retiredSource = `https://icons.test/retired-${retirement}.svg`;
      const replacementSource = 'https://icons.test/abort-replacement.svg';
      let requestSignal: AbortSignal | null | undefined;
      let aborted = false;
      const restore = stubFetch((url, init) => {
        if (url !== retiredSource) return Promise.resolve(svgResponse(RECT_SVG));
        requestSignal = init?.signal;
        return new Promise<Response>((_resolve, reject) => {
          requestSignal?.addEventListener('abort', () => {
            aborted = true;
            reject(new DOMException('retired request', 'AbortError'));
          }, { once: true });
        });
      });
      let el: LyraIcon | undefined;
      try {
        el = await fixture<LyraIcon>(html`<lr-icon></lr-icon>`);
        const loads: string[] = [];
        let errors = 0;
        el.addEventListener('lr-load', (event) => loads.push(event.detail.src));
        el.addEventListener('lr-error', () => errors += 1);
        el.src = retiredSource;
        await waitUntil(() => requestSignal !== undefined, 'the pending request owns an abort signal');
        expect(requestSignal?.aborted).to.equal(false);

        if (retirement === 'disconnect') el.remove();
        else el.src = replacementSource;
        await waitUntil(() => aborted, 'retiring the last resource lease aborts its request');
        if (retirement === 'replacement') {
          await waitUntil(() => loads.length === 1, 'the replacement resource finishes loading');
          expect(loads).to.deep.equal([replacementSource]);
          expect(partCount(el, '[part="svg"] rect')).to.equal(1);
        }
        // wait-reason: negative assertion, the retired fetch rejection must settle without error feedback
        await aTimeout(0);
        expect(errors).to.equal(0);
        expect(partCount(el, '[part="error"]')).to.equal(0);
        if (retirement === 'disconnect') expect(loads).to.deep.equal([]);
      } finally {
        el?.remove();
        restore();
      }
    });
  }

  it('contains a throwing mutator without changing the cached canonical SVG', async () => {
    const library = 'throwing-cached-mutator';
    const source = 'https://icons.test/throwing-mutator.svg';
    const message = 'Custom glyph unavailable';
    const failure = new Error('mutator failed after changing its clone');
    let fetches = 0;
    let mutations = 0;
    const restore = stubFetch(() => {
      fetches += 1;
      return Promise.resolve(svgResponse(CIRCLE_SVG));
    });
    let failed: LyraIcon | undefined;
    let plain: LyraIcon | undefined;
    try {
      registerIconLibrary(library, {
        resolver: () => source,
        mutator: (svg) => {
          mutations += 1;
          svg.setAttribute('data-failed-mutator', 'true');
          svg.querySelector('circle')!.remove();
          throw failure;
        },
      });
      failed = await fixture<LyraIcon>(html`<lr-icon label="Glyph" .strings=${{ iconLoadError: message }}></lr-icon>`);
      let loads = 0;
      const errors: Array<{ src: string; error: unknown }> = [];
      failed.addEventListener('lr-load', () => loads += 1);
      failed.addEventListener('lr-error', (event) => errors.push(event.detail));
      const errored = oneEvent(failed, 'lr-error');
      failed.library = library;
      failed.name = 'search';
      await errored;

      expect(mutations).to.equal(1);
      expect(errors.length).to.equal(1);
      expect(errors[0]!.src).to.equal(source);
      expect(errors[0]!.error === failure).to.equal(true);
      expect(loads).to.equal(0);
      expect(partCount(failed, '[part="svg"]')).to.equal(0);
      expect(failed.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(message);
      expect(failed.shadowRoot!.textContent).not.to.include(failure.message);
      const sink = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)!;
      expect(sink.lastElementChild?.textContent).to.equal(message);

      plain = await fixture<LyraIcon>(html`<lr-icon></lr-icon>`);
      const loaded = oneEvent(plain, 'lr-load');
      plain.src = source;
      const event = await loaded;
      expect((event.detail as { src: string }).src).to.equal(source);
      expect(partCount(plain, '[part="svg"] circle')).to.equal(1);
      expect(partCount(plain, '[data-failed-mutator]')).to.equal(0);
      expect(partCount(plain, '[part="error"]')).to.equal(0);
      expect(fetches).to.equal(1);
      expect(mutations).to.equal(1);
      expect(errors.length).to.equal(1);
      expect(loads).to.equal(0);
    } finally {
      failed?.remove();
      plain?.remove();
      unregisterIconLibrary(library);
      restore();
    }
  });

  it('awaits async resolvers with family and variant and drops a superseded result', async () => {
    const resolverCalls: Array<[string, string, string]> = [];
    const requested: string[] = [];
    let resolveClassic!: (url: string) => void;
    const restore = stubFetch((url) => {
      requested.push(url);
      return Promise.resolve(svgResponse(url.includes('sharp') ? RECT_SVG : CIRCLE_SVG));
    });
    try {
      registerIconLibrary('async-lib', {
        resolver: (name, family, variant) => {
          resolverCalls.push([name, family, variant]);
          if (family === 'classic') {
            return new Promise<string>((resolve) => {
              resolveClassic = resolve;
            });
          }
          return Promise.resolve(`https://icons.test/${family}/${variant}/${name}.svg`);
        },
      });
      const el = (await fixture(html`
        <lr-icon library="async-lib" name="star" family="classic" variant="regular"></lr-icon>
      `)) as LyraIcon;
      await waitUntil(() => resolverCalls.length === 1);
      el.family = 'sharp';
      el.variant = 'solid';
      await waitUntil(() => resolverCalls.length === 2);
      await waitUntil(() => partCount(el, '[part="svg"] rect') === 1);
      resolveClassic('https://icons.test/classic/regular/star.svg');
      // wait-reason: negative assertion, the superseded resolver result must not paint or fetch after it resolves
      await aTimeout(20);

      expect(resolverCalls).to.deep.equal([
        ['star', 'classic', 'regular'],
        ['star', 'sharp', 'solid'],
      ]);
      expect(requested).to.deep.equal(['https://icons.test/sharp/solid/star.svg']);
      expect(partCount(el, 'circle')).to.equal(0);
    } finally {
      restore();
    }
  });

  it('deduplicates a remote SVG and does not abort another connected subscriber', async () => {
    let calls = 0;
    let signal: AbortSignal | null | undefined;
    let resolveFetch!: (response: Response) => void;
    const restore = stubFetch((_url, init) => {
      calls += 1;
      signal = init?.signal;
      return new Promise<Response>((resolve, reject) => {
        resolveFetch = resolve;
        init?.signal?.addEventListener('abort', () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });
    });
    try {
      const first = (await fixture(html`<lr-icon src="https://icons.test/shared.svg"></lr-icon>`)) as LyraIcon;
      const second = (await fixture(html`<lr-icon src="https://icons.test/shared.svg"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => calls === 1);
      first.remove();
      expect(signal?.aborted).to.equal(false);

      resolveFetch(svgResponse(CIRCLE_SVG));
      await waitUntil(() => partCount(second, '[part="svg"] circle') === 1);
      expect(calls).to.equal(1);
    } finally {
      restore();
    }
  });

  it('caches a canonical sanitized SVG and clones it before each trusted mutator', async () => {
    let calls = 0;
    const restore = stubFetch(() => {
      calls += 1;
      return Promise.resolve(svgResponse(CIRCLE_SVG));
    });
    try {
      registerIconLibrary('mutator-a', {
        resolver: () => 'https://icons.test/canonical.svg',
        mutator: (svg) => svg.setAttribute('data-owner', 'a'),
      });
      registerIconLibrary('mutator-b', {
        resolver: () => 'https://icons.test/canonical.svg',
        mutator: (svg) => svg.setAttribute('data-owner', 'b'),
      });
      const first = (await fixture(html`<lr-icon library="mutator-a" name="star"></lr-icon>`)) as LyraIcon;
      const second = (await fixture(html`<lr-icon library="mutator-b" name="star"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(first, '[part="svg"]') === 1);
      await waitUntil(() => partCount(second, '[part="svg"]') === 1);

      const plain = (await fixture(html`<lr-icon src="https://icons.test/canonical.svg"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(plain, '[part="svg"]') === 1);
      const firstSvg = first.shadowRoot!.querySelector('[part="svg"]')!;
      const secondSvg = second.shadowRoot!.querySelector('[part="svg"]')!;
      const plainSvg = plain.shadowRoot!.querySelector('[part="svg"]')!;
      expect(firstSvg.getAttribute('data-owner')).to.equal('a');
      expect(secondSvg.getAttribute('data-owner')).to.equal('b');
      expect(plainSvg.hasAttribute('data-owner')).to.equal(false);
      expect(firstSvg.isSameNode(secondSvg)).to.equal(false);
      expect(calls).to.equal(1);
    } finally {
      restore();
    }
  });

  it('evicts retryable remote failures instead of poisoning the icon cache', async () => {
    let calls = 0;
    const restore = stubFetch(() => {
      calls += 1;
      return Promise.resolve(calls === 1 ? svgResponse('', false) : svgResponse(RECT_SVG));
    });
    try {
      const failed = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      const errored = oneEvent(failed, 'lr-error');
      failed.src = 'https://icons.test/retry.svg';
      await errored;

      const retried = (await fixture(html`<lr-icon src="https://icons.test/retry.svg"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(retried, '[part="svg"] rect') === 1);
      expect(calls).to.equal(2);
    } finally {
      restore();
    }
  });

  it('never lets a superseded load paint over a newer one', async () => {
    const restore = stubFetch((url) =>
      url.includes('slow')
        ? new Promise<Response>((resolve) => {
            setTimeout(() => resolve(svgResponse(CIRCLE_SVG)), 80);
          })
        : Promise.resolve(svgResponse(RECT_SVG)),
    );
    try {
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      el.src = 'https://icons.test/slow.svg';
      await aTimeout(0);
      el.src = 'https://icons.test/fast.svg';
      await waitUntil(() => partCount(el, '[part="svg"] rect') === 1);
      // wait-reason: negative assertion, the superseded slow load (80ms stub) must not paint over the newer one
      await aTimeout(200);
      expect(partCount(el, '[part="svg"] rect')).to.equal(1);
      expect(partCount(el, 'circle')).to.equal(0);
    } finally {
      restore();
    }
  });

  it('names a fetched icon through label and stays hidden without one', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse(CIRCLE_SVG)));
    try {
      const el = (await fixture(
        html`<lr-icon src="https://icons.test/star.svg" label="Favorite"></lr-icon>`,
      )) as LyraIcon;
      await waitUntil(() => partCount(el, '[part="svg"]') === 1);
      const svg = el.shadowRoot!.querySelector('[part="svg"]')!;
      const owner = el.shadowRoot!.querySelector('.semantic-owner')!;
      expect(owner.getAttribute('role')).to.equal('img');
      expect(owner.getAttribute('aria-label')).to.equal('Favorite');
      expect(svg.getAttribute('aria-hidden')).to.equal('true');
      await expect(el).to.be.accessible();

      el.label = '';
      await el.updateComplete;
      expect(owner.hasAttribute('aria-label')).to.be.false;
      expect(owner.getAttribute('aria-hidden')).to.equal('true');
    } finally {
      restore();
    }
  });

  it('keeps the same named semantic owner through loading, loaded, empty, and error states', async () => {
    let resolveSlow: ((response: Response) => void) | undefined;
    const slow = new Promise<Response>((resolve) => {
      resolveSlow = resolve;
    });
    const restore = stubFetch((url) => {
      if (url.endsWith('/slow.svg')) return slow;
      if (url.endsWith('/empty.svg')) return Promise.resolve(svgResponse('   '));
      return Promise.resolve(svgResponse('', false));
    });
    try {
      const el = (await fixture(
        html`<lr-icon src="https://icons.test/slow.svg" label="Remote status"></lr-icon>`,
      )) as LyraIcon;
      await aTimeout(0);
      const owner = el.shadowRoot!.querySelector('.semantic-owner')!;
      expect(owner.getAttribute('role')).to.equal('img');
      expect(owner.getAttribute('aria-label')).to.equal('Remote status');
      expect(el.shadowRoot!.querySelectorAll('[part="svg"]').length).to.equal(0);

      resolveSlow?.(svgResponse(CIRCLE_SVG));
      await waitUntil(() => partCount(el, '[part="svg"]') === 1);
      expect(el.shadowRoot!.querySelector('.semantic-owner') === owner).to.be.true;
      expect(owner.getAttribute('aria-label')).to.equal('Remote status');

      el.src = 'https://icons.test/empty.svg';
      await waitUntil(() => partCount(el, '[part="empty"]') === 1);
      expect(el.shadowRoot!.querySelector('.semantic-owner') === owner).to.be.true;
      expect(owner.getAttribute('aria-label')).to.equal('Remote status');

      const errored = oneEvent(el, 'lr-error');
      el.src = 'https://icons.test/error.svg';
      await errored;
      expect(el.shadowRoot!.querySelector('.semantic-owner') === owner).to.be.true;
      expect(owner.getAttribute('aria-label')).to.equal('Remote status');
    } finally {
      restore();
    }
  });

  it('exposes fetched use parts and applies independently themeable duotone layers', async () => {
    const duotone =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
      '<defs><path id="shape" d="M2 2h8v8H2z"></path></defs>' +
      '<path class="fa-secondary" d="M14 14h8v8h-8z"></path>' +
      '</svg>';
    const restore = stubFetch(() => Promise.resolve(svgResponse(duotone)));
    try {
      registerIconLibrary('duotone-lib', {
        resolver: () => 'https://icons.test/duotone.svg',
        mutator: (svg) => {
          const primary = document.createElementNS('http://www.w3.org/2000/svg', 'use');
          primary.setAttribute('class', 'fa-primary');
          primary.setAttribute('href', '#shape');
          svg.append(primary);
        },
      });
      const el = (await fixture(html`
        <lr-icon
          library="duotone-lib"
          name="shape"
          style="--primary-color: rgb(255 0 0); --primary-opacity: 0.8; --secondary-color: rgb(0 128 0); --secondary-opacity: 0.2"
        ></lr-icon>
      `)) as LyraIcon;
      await waitUntil(() => partCount(el, '[part~="svg"]') === 1);
      const primary = el.shadowRoot!.querySelector<SVGElement>('.fa-primary')!;
      const secondary = el.shadowRoot!.querySelector<SVGElement>('.fa-secondary')!;
      expect(primary.getAttribute('part')?.split(/\s+/)).to.include('use');
      expect(getComputedStyle(primary).fill).to.equal('rgb(255, 0, 0)');
      expect(getComputedStyle(primary).opacity).to.equal('0.8');
      expect(getComputedStyle(secondary).fill).to.equal('rgb(0, 128, 0)');
      expect(getComputedStyle(secondary).opacity).to.equal('0.2');

      el.swapOpacity = true;
      await el.updateComplete;
      expect(getComputedStyle(primary).opacity).to.equal('0.2');
      expect(getComputedStyle(secondary).opacity).to.equal('0.8');
    } finally {
      restore();
    }
  });

  it('refuses an oversized icon document before it is parsed', async () => {
    const huge = `<svg xmlns="http://www.w3.org/2000/svg"><title>${'x'.repeat(1024 * 1024)}</title></svg>`;
    const restore = stubFetch(() => Promise.resolve(svgResponse(huge)));
    try {
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      const errored = oneEvent(el, 'lr-error');
      el.src = 'https://icons.test/huge.svg';
      await errored;
      expect(partCount(el, '[part="error"]')).to.equal(1);
      expect(partCount(el, 'svg')).to.equal(0);
    } finally {
      restore();
    }
  });

  it('rejects a response that is not an SVG document', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse('<p>Not an icon</p>')));
    try {
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      const errored = oneEvent(el, 'lr-error');
      el.src = 'https://icons.test/page.html';
      await errored;
      expect(partCount(el, '[part="error"]')).to.equal(1);
      expect(el.shadowRoot!.textContent!.includes('Not an icon')).to.be.false;
    } finally {
      restore();
    }
  });

  it('re-resolves a remote icon after a disconnect and reconnect', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse(CIRCLE_SVG)));
    try {
      const el = (await fixture(html`<lr-icon src="https://icons.test/star.svg"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(el, '[part="svg"] circle') === 1);
      const parent = el.parentElement!;
      el.remove();
      await aTimeout(0);
      expect(partCount(el, 'circle')).to.equal(0);
      parent.append(el);
      await waitUntil(() => partCount(el, '[part="svg"] circle') === 1);
    } finally {
      restore();
    }
  });

  it('leaves the built-in glyph path untouched when no remote source is configured', async () => {
    let calls = 0;
    const events: string[] = [];
    const restore = stubFetch(() => {
      calls += 1;
      return Promise.resolve(svgResponse(CIRCLE_SVG));
    });
    try {
      const el = (await fixture(html`<lr-icon name="search"></lr-icon>`)) as LyraIcon;
      el.addEventListener('lr-load', () => events.push('load'));
      el.addEventListener('lr-error', () => events.push('error'));
      // wait-reason: negative assertion, a name-only icon must not fetch or emit lr-load/lr-error
      await aTimeout(30);
      expect(calls).to.equal(0);
      expect(events).to.deep.equal([]);
      expect(partCount(el, 'svg > path')).to.equal(1);
      expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-hidden')).to.equal('true');
      expect(partCount(el, '[part="error"]')).to.equal(0);
      expect(partCount(el, '[part="empty"]')).to.equal(0);
      // The transform rule keys off these attributes, so an unrotated, unflipped icon must not
      // carry either one — otherwise every icon in the library would grow a stacking context.
      expect(el.hasAttribute('rotate')).to.be.false;
      expect(el.hasAttribute('flip')).to.be.false;
      expect(el.hasAttribute('fixed-width')).to.be.false;
      expect(el.hasAttribute('family')).to.be.false;
      expect(el.hasAttribute('variant')).to.be.false;
      expect(el.hasAttribute('canvas')).to.be.false;
      expect(el.hasAttribute('swap-opacity')).to.be.false;
      expect(el.hasAttribute('animation')).to.be.false;
    } finally {
      restore();
    }
  });
});

describe('lr-icon presentation knobs', () => {
  const matrixOf = (el: Element): number[] => {
    const { transform } = getComputedStyle(el);
    if (transform === 'none') return [1, 0, 0, 1, 0, 0];
    const m = new DOMMatrixReadOnly(transform);
    return [m.a, m.b, m.c, m.d, m.e, m.f].map((value) => Math.round(value));
  };

  it('rotates the icon box by the requested angle', async () => {
    const el = (await fixture(html`<lr-icon name="search"></lr-icon>`)) as LyraIcon;
    expect(matrixOf(el)).to.deep.equal([1, 0, 0, 1, 0, 0]);
    el.rotate = 180;
    await el.updateComplete;
    expect(matrixOf(el)).to.deep.equal([-1, 0, 0, -1, 0, 0]);
    el.rotate = Number.NaN;
    await el.updateComplete;
    expect(matrixOf(el)).to.deep.equal([1, 0, 0, 1, 0, 0]);
  });

  it('flips physically, identically in LTR and RTL', async () => {
    const el = (await fixture(html`<lr-icon name="search" flip="horizontal"></lr-icon>`)) as LyraIcon;
    expect(matrixOf(el)).to.deep.equal([-1, 0, 0, 1, 0, 0]);
    el.setAttribute('dir', 'rtl');
    await el.updateComplete;
    expect(matrixOf(el)).to.deep.equal([-1, 0, 0, 1, 0, 0]);

    el.flip = 'vertical';
    await el.updateComplete;
    expect(matrixOf(el)).to.deep.equal([1, 0, 0, -1, 0, 0]);

    el.flip = 'both';
    await el.updateComplete;
    expect(matrixOf(el)).to.deep.equal([-1, 0, 0, -1, 0, 0]);

    el.flip = 'x';
    await el.updateComplete;
    expect(matrixOf(el)).to.deep.equal([-1, 0, 0, 1, 0, 0]);

    el.flip = 'y';
    await el.updateComplete;
    expect(matrixOf(el)).to.deep.equal([1, 0, 0, -1, 0, 0]);
  });

  it('implements fixed, intrinsic, square, and roomy canvases', async () => {
    const icon = async (attributes = ''): Promise<LyraIcon> =>
      (await fixture(
        html`<lr-icon name="search" style="font-size: 20px" .canvas=${attributes || undefined}></lr-icon>`,
      )) as LyraIcon;
    const plain = await icon();
    const fixed = await icon('fixed');
    const auto = await icon('auto');
    const square = await icon('square');
    const roomy = await icon('roomy');

    for (const el of [plain, fixed]) {
      expect(el.getBoundingClientRect().width).to.be.closeTo(25, 0.25);
      expect(el.getBoundingClientRect().height).to.be.closeTo(20, 0.25);
    }
    for (const el of [auto]) {
      expect(el.getBoundingClientRect().width).to.be.closeTo(20, 0.25);
      expect(el.getBoundingClientRect().height).to.be.closeTo(20, 0.25);
    }
    expect(square.getBoundingClientRect().width).to.be.closeTo(25, 0.25);
    expect(square.getBoundingClientRect().height).to.be.closeTo(25, 0.25);
    expect(roomy.getBoundingClientRect().width).to.be.closeTo(30, 0.25);
    expect(roomy.getBoundingClientRect().height).to.be.closeTo(30, 0.25);
  });

  it('no longer supports the removed auto-width alias', async () => {
    const el = (await fixture(
      html`<lr-icon name="search" style="font-size: 20px" auto-width></lr-icon>`,
    )) as LyraIcon;
    expect('autoWidth' in el).to.equal(false);
    expect(LyraIcon.observedAttributes.includes('auto-width')).to.equal(false);
    expect(el.getBoundingClientRect().width).to.be.closeTo(25, 0.25);
  });

  it('runs every documented animation and resolves the shared timing hooks', async function () {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) this.skip();
    const names = [
      'beat',
      'fade',
      'beat-fade',
      'bounce',
      'flip',
      'flip-360',
      'shake',
      'spin',
      'spin-pulse',
      'spin-reverse',
      'spin-snap',
      'spin-snap-4',
      'spin-snap-8',
      'buzz',
      'wag',
      'float',
      'swing',
      'jello',
    ] as const;
    const el = (await fixture(html`
      <lr-icon
        name="search"
        style="--animation-delay: 0.25s; --animation-duration: 2s; --animation-iteration-count: 3; --animation-timing: linear"
      ></lr-icon>
    `)) as LyraIcon;
    const svg = el.shadowRoot!.querySelector<SVGSVGElement>('[part~="svg"]')!;

    for (const name of names) {
      el.animation = name;
      await el.updateComplete;
      const animation = getComputedStyle(svg);
      expect(animation.animationName, name).to.not.equal('none');
      expect(animation.animationDelay, name).to.equal('0.25s');
      expect(animation.animationDuration, name).to.equal('2s');
      expect(animation.animationIterationCount, name).to.equal('3');
      expect(animation.animationTimingFunction, name).to.equal('linear');
    }
  });

  it('defaults an icon animation cycle to the mirrored one-second duration token', async function () {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) this.skip();
    const el = (await fixture(html`<lr-icon name="search" animation="spin"></lr-icon>`)) as LyraIcon;
    const svg = el.shadowRoot!.querySelector<SVGSVGElement>('[part~="svg"]')!;
    expect(getComputedStyle(svg).animationDuration).to.equal('1s');
  });

  it('uses the beat scale hook exactly once for default and custom peaks', async function () {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) this.skip();
    const el = (await fixture(html`<lr-icon name="search" animation="beat"></lr-icon>`)) as LyraIcon;
    const svg = el.shadowRoot!.querySelector<SVGSVGElement>('[part~="svg"]')!;
    const middleTransform = (): string => {
      const animation = svg.getAnimations()[0];
      const frames = (animation?.effect as KeyframeEffect | undefined)?.getKeyframes() ?? [];
      return String(frames.find((frame) => frame.offset === 0.5)?.['transform'] ?? '');
    };
    expect(middleTransform()).to.match(/1\.25/);
    expect(middleTransform()).not.to.match(/1\.5625/);

    el.style.setProperty('--beat-scale', '1.4');
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(middleTransform()).to.match(/1\.4/);
  });

  it('stops icon animations under prefers-reduced-motion', async () => {
    const el = (await fixture(html`<lr-icon name="search" animation="spin"></lr-icon>`)) as LyraIcon;
    const svg = el.shadowRoot!.querySelector<SVGSVGElement>('[part~="svg"]')!;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      expect(getComputedStyle(svg).animationName).to.equal('none');
      return;
    }

    try {
      await setReducedMotion('reduce');
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      expect(getComputedStyle(svg).animationName).to.equal('none');
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('ignores the retired fixed-width property and token while inline-size preserves wide glyph geometry', async () => {
    const wideSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 24"><rect x="0" y="0" width="30" height="24"></rect></svg>';
    const svgWidth = (el: LyraIcon): number => el.shadowRoot!.querySelector('svg')!.getBoundingClientRect().width;
    const restore = stubFetch(() => Promise.resolve(svgResponse(wideSvg)));
    try {
      const plain = (await fixture(
        html`<lr-icon src="https://icons.test/wide.svg" style="font-size: 20px"></lr-icon>`,
      )) as LyraIcon;
      const legacy = (await fixture(
        html`<lr-icon src="https://icons.test/wide.svg" fixed-width style="font-size: 20px; --lr-icon-fixed-width: 32px"></lr-icon>`,
      )) as LyraIcon;
      Reflect.set(legacy, 'fixedWidth', true);
      const sized = (await fixture(
        html`<lr-icon src="https://icons.test/wide.svg" style="font-size: 20px; inline-size: 30px"></lr-icon>`,
      )) as LyraIcon;
      await waitUntil(() => [plain, legacy, sized].every((el) => partCount(el, '[part="svg"]') === 1));

      expect(legacy.getBoundingClientRect().width).to.be.closeTo(plain.getBoundingClientRect().width, 0.01);
      expect(svgWidth(legacy)).to.be.closeTo(svgWidth(plain), 0.01);
      expect(sized.getBoundingClientRect().width).to.be.closeTo(30, 0.5);
      expect(svgWidth(sized)).to.be.closeTo(25, 0.5);
    } finally {
      restore();
    }
  });
});


it('keeps native SVG text and its updates when cloning caller-supplied custom glyphs', async () => {
  const el = await fixture<LyraIcon>(html`<lr-icon label="Count"></lr-icon>`);
  const namespace = 'http://www.w3.org/2000/svg';
  const group = document.createElementNS(namespace, 'g');
  const text = document.createElementNS(namespace, 'text');
  text.setAttribute('x', '2');
  text.setAttribute('y', '16');
  text.textContent = '42';
  group.append(text);
  el.append(group);
  await waitUntil(() => el.shadowRoot!.querySelector('svg > g > text')?.textContent === '42');
  const copy = el.shadowRoot!.querySelector('svg > g > text')!;
  expect(copy.namespaceURI).to.equal(namespace);
  expect(copy === text).to.equal(false);
  expect(text.parentNode === group).to.equal(true);
  expect(copy.getAttribute('x')).to.equal('2');
  text.textContent = '43';
  await waitUntil(() => el.shadowRoot!.querySelector('svg > g > text')?.textContent === '43');
  (text.firstChild as Text).data = '44';
  await waitUntil(() => el.shadowRoot!.querySelector('svg > g > text')?.textContent === '44');
  expect(el.shadowRoot!.querySelector('.semantic-owner')?.getAttribute('aria-label')).to.equal('Count');
  await expect(el).to.be.accessible();
});

describe('lr-icon naming, cloning and resolution hardening', () => {
  afterEach(() => {
    __clearIconResourceCacheForTesting();
    unregisterIconLibrary('hardening-lib');
    setDefaultIconFamily('', '');
  });

  it('treats inherited object keys as unknown built-in names', async () => {
    for (const name of ['constructor', 'toString', '__proto__']) {
      const el = await fixture<LyraIcon>(html`<lr-icon name=${name}></lr-icon>`);
      expect(partCount(el, 'svg path'), name).to.equal(0);
      expect(partCount(el, 'slot'), name).to.equal(1);
    }
  });

  it('never names the semantic owner with blank text and keeps the empty aria-label opt-out', async () => {
    const el = await fixture<LyraIcon>(html`<lr-icon name="search" label="   "></lr-icon>`);
    const owner = (): Element => el.shadowRoot!.querySelector('.semantic-owner')!;
    expect([owner().getAttribute('role'), owner().getAttribute('aria-hidden')]).to.deep.equal([null, 'true']);
    el.label = ' Search ';
    el.setAttribute('aria-label', '   ');
    await el.updateComplete;
    expect([owner().getAttribute('role'), owner().getAttribute('aria-label')]).to.deep.equal(['img', 'Search']);
    await expect(el).to.be.accessible();
    el.setAttribute('aria-label', '');
    await el.updateComplete;
    expect([owner().getAttribute('role'), owner().getAttribute('aria-hidden')]).to.deep.equal([null, 'true']);
  });

  it('keeps cloned geometry unfocusable, honours a mixed-case xlink:href and reuses clones across unrelated updates', async () => {
    const namespace = 'http://www.w3.org/2000/svg';
    const el = await fixture<LyraIcon>(html`<lr-icon></lr-icon>`);
    const circle = document.createElementNS(namespace, 'circle');
    circle.setAttribute('r', '4');
    const use = document.createElementNS(namespace, 'use');
    use.setAttribute('XLink:Href', '#dot');
    el.append(circle, use);
    await waitUntil(() => partCount(el, 'svg > circle') === 1 && partCount(el, 'svg > use') === 1);
    circle.setAttribute('tabindex', '0');
    circle.setAttribute('autofocus', '');
    await waitUntil(() => el.shadowRoot!.querySelector('svg > circle')?.getAttribute('r') === '4');
    await aTimeout(0);
    const copy = el.shadowRoot!.querySelector('svg > circle')!;
    expect([copy.hasAttribute('tabindex'), copy.hasAttribute('autofocus')]).to.deep.equal([false, false]);
    expect(el.shadowRoot!.querySelector('svg > use')!.getAttribute('href')).to.equal('#dot');
    el.label = 'Dot';
    el.rotate = 90;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('svg > circle') === copy).to.equal(true);
  });

  it('re-resolves on a default style change only the icons that read the default', async () => {
    const seen: string[] = [];
    registerIconLibrary('hardening-lib', {
      resolver: (name, family, variant) => {
        seen.push(`${name}|${family}|${variant}`);
        return '';
      },
    });
    const restore = stubFetch(() => Promise.resolve(svgResponse(CIRCLE_SVG)));
    try {
      const direct = await fixture<LyraIcon>(html`<lr-icon src="https://icons.test/default-style.svg"></lr-icon>`);
      await waitUntil(() => partCount(direct, '[part="svg"] circle') === 1);
      let loads = 0;
      direct.addEventListener('lr-load', () => loads++);
      await fixture(html`<div>
        <lr-icon library="hardening-lib" name="own" family="f" variant="v"></lr-icon>
        <lr-icon library="hardening-lib" name="inherits" family="f"></lr-icon>
      </div>`);
      await waitUntil(() => seen.length === 2);
      seen.length = 0;
      setDefaultIconFamily('', 'bold');
      await waitUntil(() => seen.length >= 1);
      await aTimeout(10);
      expect(seen).to.deep.equal(['inherits|f|bold']);
      expect(loads).to.equal(0);
      expect(partCount(direct, '[part="svg"] circle')).to.equal(1);
    } finally {
      restore();
    }
  });

  it('does not resolve an icon that another library listener detached during the same notification', async () => {
    const seen: string[] = [];
    let detach: Element | undefined;
    const resolver = (name: string): string => {
      seen.push(name);
      if (name === 'first') detach?.remove();
      return '';
    };
    registerIconLibrary('hardening-lib', { resolver });
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-icon library="hardening-lib" name="first"></lr-icon>
      <lr-icon library="hardening-lib" name="second"></lr-icon>
    </div>`);
    await waitUntil(() => seen.length === 2);
    seen.length = 0;
    detach = wrapper.querySelectorAll('lr-icon')[1];
    registerIconLibrary('hardening-lib', { resolver });
    await aTimeout(0);
    expect(seen).to.deep.equal(['first']);
  });

  it('sanitizes identical bundled markup once while each icon mutates its own copy', async () => {
    let sanitized = 0;
    clearIconSanitizerCache();
    __setDompurifyImporterForTesting(async () => {
      const purify = (await import('dompurify')).default as unknown as { sanitize(raw: string, config?: unknown): unknown };
      return { sanitize: (raw: string, config?: unknown) => { sanitized++; return purify.sanitize(raw, config); } };
    });
    let mutations = 0;
    registerIconLibrary('hardening-lib', {
      inlineSvg: true,
      resolver: () => RECT_SVG,
      mutator: (node) => node.setAttribute('data-copy', String(++mutations)),
    });
    try {
      const wrapper = await fixture<HTMLElement>(html`<div>
        <lr-icon library="hardening-lib" name="a"></lr-icon>
        <lr-icon library="hardening-lib" name="b"></lr-icon>
      </div>`);
      const icons = [...wrapper.querySelectorAll<LyraIcon>('lr-icon')];
      await waitUntil(() => icons.every((icon) => partCount(icon, '[part="svg"] rect') === 1));
      expect(sanitized).to.equal(1);
      expect(icons.map((icon) => icon.shadowRoot!.querySelector('[part="svg"]')!.getAttribute('data-copy')).sort())
        .to.deep.equal(['1', '2']);
    } finally {
      __setDompurifyImporterForTesting(undefined);
      clearIconSanitizerCache();
    }
  });

  it('paints an unfilled sprite symbol with the text color', async () => {
    registerIconLibrary('hardening-lib', { resolver: (name) => `/package.json#${name}`, spriteSheet: true });
    const el = await fixture<LyraIcon>(html`<lr-icon library="hardening-lib" name="star" style="color: rgb(1, 2, 3)"></lr-icon>`);
    await waitUntil(() => partCount(el, 'use') === 1);
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="svg"]')!).fill).to.equal('rgb(1, 2, 3)');
  });

  it('sizes the auto canvas from --lr-icon-size and gives only the 3D flips depth', async () => {
    const auto = await fixture<LyraIcon>(html`<lr-icon name="search" canvas="auto" style="--lr-icon-size: 40px"></lr-icon>`);
    const box = auto.getBoundingClientRect();
    expect([Math.round(box.width), Math.round(box.height)]).to.deep.equal([40, 40]);
    const spin = await fixture<LyraIcon>(html`<lr-icon name="search" animation="spin"></lr-icon>`);
    const flip = await fixture<LyraIcon>(html`<lr-icon name="search" animation="flip"></lr-icon>`);
    const depth = (el: LyraIcon): string[] =>
      [getComputedStyle(el).perspective, getComputedStyle(el.shadowRoot!.querySelector('.semantic-owner')!).perspective];
    expect(depth(spin)).to.deep.equal(['none', 'none']);
    expect(depth(flip)[0]).to.equal('none');
    expect(depth(flip)[1]).to.not.equal('none');
  });

  it('strips contenteditable from cloned custom SVG nodes while preserving part hooks', async () => {
    const el = await fixture<LyraIcon>(html`
      <lr-icon>
        <path part="glyph" contenteditable="true" d="M4 12h16"></path>
      </lr-icon>
    `);
    await el.updateComplete;
    const cloned = el.shadowRoot!.querySelector<SVGElement>('svg > path[data-lr-custom-copy]')!;
    expect(Boolean(cloned)).to.equal(true);
    expect(cloned.hasAttribute('contenteditable')).to.equal(false);
    expect(cloned.getAttribute('part')).to.equal('glyph');
  });

  it('synchronously invalidates an in-flight load when source inputs change and snapshots name across resolver awaits', async () => {
    const errors: string[] = [];
    let rejectFirst!: (reason: unknown) => void;
    registerIconLibrary('hardening-lib', {
      resolver: (name) => {
        if (name === 'first') {
          return new Promise<string>((_resolve, reject) => {
            rejectFirst = reject;
          });
        }
        return '';
      },
    });
    const el = await fixture<LyraIcon>(html`<lr-icon library="hardening-lib" name="first"></lr-icon>`);
    el.addEventListener('lr-error', (event) => errors.push((event as CustomEvent<{ src: string }>).detail.src));
    await waitUntil(() => Boolean(rejectFirst));
    el.name = 'second';
    await el.updateComplete;
    rejectFirst(new Error('stale'));
    await aTimeout(10);
    expect(errors).to.deep.equal([]);
  });

  it('validates custom-scheme icon URLs against the owning document realm rather than the defining realm', async () => {
    const el = await fixture<LyraIcon>(html`<lr-icon></lr-icon>`);
    const fetched: string[] = [];
    const ownerLocation = { protocol: 'app:', host: 'shell', origin: 'app://shell' };
    let ownerDocument!: Document;
    const ownerView = {
      get document() {
        return ownerDocument;
      },
      URL,
      Element,
      CustomEvent,
      MutationObserver,
      location: ownerLocation,
      getComputedStyle: window.getComputedStyle.bind(window),
      setTimeout: window.setTimeout.bind(window),
      clearTimeout: window.clearTimeout.bind(window),
      fetch: (input: RequestInfo | URL) => {
        fetched.push(String(input));
        return Promise.resolve(svgResponse(CIRCLE_SVG));
      },
    } as unknown as Window & typeof globalThis;
    ownerDocument = new Proxy(document, {
      get(target, prop) {
        if (prop === 'defaultView') return ownerView;
        if (prop === 'baseURI') return 'app://shell/';
        const value = Reflect.get(target, prop, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    Object.defineProperty(el, 'ownerDocument', { configurable: true, value: ownerDocument });
    try {
      const loaded = oneEvent(el, 'lr-load');
      el.src = 'app://shell/icons/logo.svg';
      const event = await loaded;
      expect(event.detail.src).to.equal('app://shell/icons/logo.svg');
      expect(fetched).to.deep.equal(['app://shell/icons/logo.svg']);
      expect(el.shadowRoot!.querySelectorAll('[part="svg"] circle').length).to.equal(1);

      const errored = oneEvent(el, 'lr-error');
      el.src = 'app://other/icons/logo.svg';
      await errored;
      expect(fetched).to.deep.equal(['app://shell/icons/logo.svg']);
    } finally {
      el.remove();
      delete (el as unknown as { ownerDocument?: Document }).ownerDocument;
      __clearIconResourceCacheForTesting();
    }
  });

  it('skips XML-illegal custom SVG attribute names and uncreatable elements without aborting sibling clones', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    wrapper.innerHTML = '<lr-icon><path [invalid]="1" d="M4 12h16"></path></lr-icon>';
    const el = wrapper.querySelector<LyraIcon>('lr-icon')!;
    await el.updateComplete;
    const cloned = el.shadowRoot!.querySelector<SVGElement>('svg > path[data-lr-custom-copy]')!;
    expect(cloned !== null).to.equal(true);
    expect(cloned.getAttribute('d')).to.equal('M4 12h16');

    const originalCreateElementNS = document.createElementNS.bind(document);
    document.createElementNS = ((namespace: string | null, qualifiedName: string, options?: ElementCreationOptions) => {
      if (qualifiedName === 'bad') {
        throw new DOMException('Invalid element name', 'InvalidCharacterError');
      }
      return originalCreateElementNS(namespace, qualifiedName, options);
    }) as typeof document.createElementNS;
    try {
      const siblingWrapper = await fixture<HTMLDivElement>(html`<div></div>`);
      siblingWrapper.innerHTML = '<lr-icon><bad></bad><path d="M2 6h20"></path></lr-icon>';
      const siblingIcon = siblingWrapper.querySelector<LyraIcon>('lr-icon')!;
      await siblingIcon.updateComplete;
      const clonedSibling = siblingIcon.shadowRoot!.querySelector<SVGElement>('svg > path[data-lr-custom-copy]')!;
      expect(clonedSibling !== null).to.equal(true);
      expect(clonedSibling.getAttribute('d')).to.equal('M2 6h20');
    } finally {
      document.createElementNS = originalCreateElementNS;
    }
  });
});
