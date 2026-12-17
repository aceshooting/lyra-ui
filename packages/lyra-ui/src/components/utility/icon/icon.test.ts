import { svg } from 'lit';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, html, aTimeout, oneEvent, waitUntil } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import '../../lr-icon.js';
import { LyraIcon } from '../../lr-icon.js';
import { registerIconLibrary, setDefaultIconFamily, unregisterIconLibrary } from './icon-library.js';
import { clearDompurifyCache } from '../../../internal/dompurify-loader.js';
import { __setDompurifyImporterForTesting } from '../../../internal/dompurify-loader.js';
import { __clearIconResourceCacheForTesting } from './icon-resource.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { CIRCLE_SVG, RECT_SVG, svgResponse, stubFetch, partCount } from '../../../../test/icon-fixtures.js';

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
    clearDompurifyCache();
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
      clearDompurifyCache();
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
