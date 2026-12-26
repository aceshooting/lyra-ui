import { twoFrames } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import type { PropertyValues } from 'lit';
import '../../lr-flag.js';
import './flag-peer.js';
import { registerLyraFlagPeer } from './flag-peer.js';
import { setFlagUrlResolver } from './flag-url-resolver.js';
import type { LyraFlag } from '../../lr-flag.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { rearmDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { TEST_FLAG_SRC, img } from '../../../../test/flag-fixtures.js';

beforeEach(() => rearmDevWarnings('lr-flag-peer'));

expectLocaleFallback('de', ['loading']);

expectLocaleFallback('fr', ['loading']);

it('shows a loading skeleton and aria-busy while the flag package loads, and ignores a stale resolution once the code is cleared first', async () => {
  const el = (await fixture(
    html`<lr-flag
      country="fr"
      .strings=${{ loading: 'Chargement du drapeau…' }}
    ></lr-flag>`,
  )) as LyraFlag;
  expect(el.getAttribute('aria-busy')).to.equal('true');
  const skeleton = el.shadowRoot!.querySelector<HTMLElement>('.skeleton')!;
  expect(skeleton !== null).to.equal(true);
  expect(el.shadowRoot!.querySelector('lr-skeleton') === null).to.equal(true);
  expect(skeleton.getAttribute('aria-hidden')).to.equal('true');
  expect(
    el.shadowRoot!.querySelectorAll('[role="alert"], [role="status"], [aria-live]').length,
  ).to.equal(0);
  expect(el.shadowRoot!.querySelector('.sr-only')?.textContent?.trim()).to.equal(
    'Chargement du drapeau…',
  );
  expect((el.shadowRoot!.querySelector('img')) == null).to.equal(true);

  // Clear the code while the (real, unstubbed) first-ever peer-package
  // resolution for 'fr' is still in flight -- this is the very first fixture
  // in the suite, so `@aceshooting/lyra-flags`'s dynamic import genuinely
  // hasn't settled yet (proven by the aria-busy assertion above).
  el.country = '';
  await el.updateComplete;
  expect(el.getAttribute('aria-busy')).to.equal('false');
  expect((el.shadowRoot!.querySelector('.skeleton')) == null).to.equal(true);
  expect((el.shadowRoot!.querySelector('img')) == null).to.equal(true);

  // Give the original 'fr' resolution every chance to land. A correctly
  // token-guarded implementation recognizes it as superseded and no-ops; a
  // buggy one overwrites the cleared state with the stale flag.
  // Awaiting the same peer resolution proves the original 'fr' request has landed, then two frames
  // let any (wrongly) accepted result render.
  await registerLyraFlagPeer();
  await twoFrames();
  expect((el.shadowRoot!.querySelector('img')) == null).to.equal(true);
  expect(el.getAttribute('aria-busy')).to.equal('false');
});

it('renders an img for a country code', async function () {
  // The first test in this file to await img()'s wait to completion uninterrupted (the very
  // first test above deliberately interrupts mid-resolution instead) -- genuinely exposed to
  // @aceshooting/lyra-flags' cold-start dynamic import latency under full-suite concurrency, the
  // same class of flake img()'s own comment gives its internal wait a coverage-safe margin for.
  // That inner ceiling is moot without also raising this test's own mocha-level timeout past the
  // 6000ms default, which mocha would otherwise still enforce first.
  this.timeout(60_000);
  const el = (await fixture(html`<lr-flag country="fr"></lr-flag>`)) as LyraFlag;
  const el2 = await img(el);
  expect(el2.getAttribute('src')).to.contain('fr.svg');
  expect(el2.getAttribute('alt')).to.equal(
    new Intl.DisplayNames([navigator.language], { type: 'region' }).of('FR'),
  );
  expect(el.getAttribute('aria-busy')).to.equal('false');
});

it('re-resolves the flag when country changes on an already-mounted element', async () => {
  const el = (await fixture(html`<lr-flag country="fr"></lr-flag>`)) as LyraFlag;
  await img(el);
  el.country = 'de';
  await waitUntil(
    () => el.shadowRoot!.querySelector('img')?.getAttribute('src')?.includes('de.svg'),
    'flag image should update to the new country',
  );
  expect(el.shadowRoot!.querySelector('img')!.getAttribute('alt')).to.equal(
    new Intl.DisplayNames([navigator.language], { type: 'region' }).of('DE'),
  );
});

it('country takes precedence over language when both are set', async () => {
  const el = (await fixture(html`<lr-flag country="fr" language="en"></lr-flag>`)) as LyraFlag;
  const el2 = await img(el);
  expect(el2.getAttribute('src')).to.contain('fr.svg');
  expect(el2.getAttribute('alt')).to.equal(
    new Intl.DisplayNames([navigator.language], { type: 'region' }).of('FR'),
  );
});

it('falls back to the standard fidelity when detailed is requested but the code has none', async () => {
  const el = (await fixture(html`<lr-flag country="fr" fidelity="detailed"></lr-flag>`)) as LyraFlag;
  const image = await img(el);
  expect(image.getAttribute('src')).to.contain('fr.svg');
  expect(image.getAttribute('src')).to.not.contain('/detailed/');
});

it('re-resolves when fidelity is set to detailed on an already-mounted element', async () => {
  const el = (await fixture(html`<lr-flag country="es"></lr-flag>`)) as LyraFlag;
  const first = await img(el);
  expect(first.getAttribute('src')).to.not.contain('/detailed/');

  el.fidelity = 'detailed';
  await waitUntil(
    () => el.shadowRoot!.querySelector('img')?.getAttribute('src')?.includes('/detailed/es.svg'),
    'flag image should update to the detailed fidelity',
  );
});

it('requests the compact (WebP raster) fidelity for a code that has one', async () => {
  const el = (await fixture(html`<lr-flag country="es" fidelity="compact"></lr-flag>`)) as LyraFlag;
  const image = await img(el);
  expect(image.getAttribute('src')).to.contain('/compact/es.webp');
});

it('falls back to the standard fidelity when compact is set but the code has none', async () => {
  const el = (await fixture(html`<lr-flag country="fr" fidelity="compact"></lr-flag>`)) as LyraFlag;
  const image = await img(el);
  expect(image.getAttribute('src')).to.contain('fr.svg');
  expect(image.getAttribute('src')).to.not.contain('/compact/');
});

it('fidelity="detailed" resolves the detailed vector', async () => {
  const el = (await fixture(html`<lr-flag country="es" fidelity="detailed"></lr-flag>`)) as LyraFlag;
  const image = await img(el);
  expect(image.getAttribute('src')).to.contain('/detailed/es.svg');
});

it('ignores a stray `detailed` attribute, which 8.0.0 removed', async () => {
  // The 7.x boolean alias is gone, not silently honoured: a migration that leaves the attribute
  // behind must render the default tier rather than keep working by accident and hide the break.
  const originalWarn = console.warn;
  console.warn = () => {};
  let el: LyraFlag;
  try {
    el = (await fixture(html`<lr-flag country="es" detailed></lr-flag>`)) as LyraFlag;
  } finally {
    console.warn = originalWarn;
  }
  const image = await img(el);
  expect(image.getAttribute('src')).to.not.contain('/detailed/');
});

it('re-resolves to the compact fidelity when fidelity is set on an already-mounted element', async () => {
  const el = (await fixture(html`<lr-flag country="es"></lr-flag>`)) as LyraFlag;
  const first = await img(el);
  expect(first.getAttribute('src')).to.not.contain('/compact/');

  el.fidelity = 'compact';
  await waitUntil(
    () => el.shadowRoot!.querySelector('img')?.getAttribute('src')?.includes('/compact/es.webp'),
    'flag image should update to the compact fidelity',
  );
});

it('reflects and normalizes the shape attribute', async () => {
  const el = (await fixture(html`<lr-flag country="fr" shape="circle"></lr-flag>`)) as LyraFlag;
  expect(el.shape).to.equal('circle');
  expect(el.getAttribute('shape')).to.equal('circle');

  el.shape = 'invalid' as 'circle';
  await el.updateComplete;
  expect(el.shape).to.equal('rect');
  expect(el.getAttribute('shape')).to.equal('rect');
});

it('reads the fidelity attribute into its property', async () => {
  const el = (await fixture(html`<lr-flag country="es" fidelity="detailed"></lr-flag>`)) as LyraFlag;
  expect(el.fidelity).to.equal('detailed');

  el.fidelity = 'compact';
  await el.updateComplete;
  expect(el.fidelity).to.equal('compact');
  expect(el.getAttribute('fidelity')).to.equal('compact');
});

it('normalizes a foreign fidelity value to the standard tier', async () => {
  const el = await fixture<LyraFlag>(html`
    <lr-flag country="es" fidelity="foreign"></lr-flag>
  `);
  expect(el.fidelity).to.equal('standard');
  expect(el.getAttribute('fidelity')).to.equal('standard');
  expect((await img(el)).getAttribute('src')).to.not.contain('/compact/');
  expect(el.shadowRoot!.querySelector('img')!.getAttribute('src')).to.not.contain('/detailed/');
});

it('resolves a language to a representative country flag', async () => {
  const el = (await fixture(html`<lr-flag language="en"></lr-flag>`)) as LyraFlag;
  expect((await img(el)).getAttribute('src')).to.contain('gb.svg');
});

it('resolves a region subtag to its country', async () => {
  const el = (await fixture(html`<lr-flag language="en-US"></lr-flag>`)) as LyraFlag;
  expect((await img(el)).getAttribute('src')).to.contain('us.svg');
});

it('resolves a region subtag past a 4-letter script subtag to its country (zh-Hant-TW -> Taiwan, not the zh base language default of China)', async () => {
  const el = (await fixture(html`<lr-flag language="zh-Hant-TW"></lr-flag>`)) as LyraFlag;
  expect((await img(el)).getAttribute('src')).to.contain('tw.svg');
});

it('distinguishes region-less Traditional and Simplified Chinese tags by their script', async () => {
  const traditional = (await fixture(html`<lr-flag language="zh-Hant"></lr-flag>`)) as LyraFlag;
  const simplified = (await fixture(html`<lr-flag language="zh-Hans"></lr-flag>`)) as LyraFlag;
  expect((await img(traditional)).getAttribute('src')).to.contain('tw.svg');
  expect((await img(simplified)).getAttribute('src')).to.contain('cn.svg');
});

it('honors a custom label for accessibility', async () => {
  const el = (await fixture(html`<lr-flag country="fr" label="Français"></lr-flag>`)) as LyraFlag;
  expect((await img(el)).getAttribute('alt')).to.equal('Français');
});

it('derives region names with the inherited effective locale', async () => {
  const wrapper = await fixture(html`
    <div lang="fr"><lr-flag src=${TEST_FLAG_SRC} country="de"></lr-flag></div>
  `);
  const el = wrapper.querySelector('lr-flag') as LyraFlag;
  const expected = new Intl.DisplayNames(['fr'], { type: 'region' }).of('DE');
  expect(el.shadowRoot!.querySelector('img')!.getAttribute('alt')).to.equal(expected);

  el.locale = 'de';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('img')!.getAttribute('alt')).to.equal(
    new Intl.DisplayNames(['de'], { type: 'region' }).of('DE'),
  );
});

it('prefers a host aria-label over label and the derived region name', async () => {
  const el = (await fixture(html`
    <lr-flag src=${TEST_FLAG_SRC} country="fr" label="France" aria-label="French flag"></lr-flag>
  `)) as LyraFlag;
  expect(el.shadowRoot!.querySelector('img')!.getAttribute('alt')).to.equal('French flag');
});

it('exposes themeable aspect-ratio and object-fit custom properties', async () => {
  const el = (await fixture(html`
    <lr-flag
      src=${TEST_FLAG_SRC}
      label="France"
      style="--lr-flag-aspect-ratio: 2 / 1; --lr-flag-object-fit: contain"
    ></lr-flag>
  `)) as LyraFlag;
  // `<img>` is one of three mutually exclusive branches -- the error branch renders
  // `[part="error"]` and no image at all -- so wait for it rather than assuming it won the race.
  await waitUntil(
    () => !!el.shadowRoot!.querySelector('img'),
    'the flag never committed an <img> to measure',
  );
  const image = el.shadowRoot!.querySelector('img') as HTMLImageElement;
  expect(getComputedStyle(el).aspectRatio).to.equal('2 / 1');
  expect(getComputedStyle(image).objectFit).to.equal('contain');
});

it('renders nothing for unknown input', async () => {
  const el = (await fixture(html`<lr-flag></lr-flag>`)) as LyraFlag;
  expect((el.shadowRoot!.querySelector('img')) == null).to.equal(true);
});

it('rejects a path-traversal-shaped country value instead of passing it to the flag resolver', async () => {
  const el = (await fixture(html`<lr-flag country="../../etc"></lr-flag>`)) as LyraFlag;
  // Give the (real, unstubbed) peer-package resolver every chance to run —
  // an un-validated `country` would resolve to a live <img> pointing outside
  // the intended flags/ directory; a validated one is treated as unknown and
  // never calls the resolver at all, so no <img> ever appears.
  // wait-reason: asserting a traversal-shaped country never reaches the resolver (no img ever appears)
  await aTimeout(50);
  expect((el.shadowRoot!.querySelector('img')) == null).to.equal(true);
  expect(el.getAttribute('aria-busy')).to.equal('false');
});

it('rejects a path-traversal-shaped language region subtag instead of passing it to the flag resolver', async () => {
  const el = (await fixture(html`<lr-flag language="xx-.."></lr-flag>`)) as LyraFlag;
  // Same escape as the country test above, reached via `language`'s region
  // subtag instead: an un-validated region would resolve to a live <img>
  // pointing outside the intended flags/ directory.
  // wait-reason: asserting a traversal-shaped region never reaches the resolver (no img ever appears)
  await aTimeout(50);
  expect((el.shadowRoot!.querySelector('img')) == null).to.equal(true);
  expect(el.getAttribute('aria-busy')).to.equal('false');
});

it('uses a human-readable region name as the default alt text', async () => {
  const el = (await fixture(html`<lr-flag country="fr"></lr-flag>`)) as LyraFlag;
  const image = await img(el);
  expect(image.getAttribute('alt')).to.equal(
    new Intl.DisplayNames([navigator.language], { type: 'region' }).of('FR'),
  );
});

it('falls back to the uppercase region code when Intl.DisplayNames rejects the code', async () => {
  const original = Intl.DisplayNames.prototype.of;
  Intl.DisplayNames.prototype.of = function (this: Intl.DisplayNames, code: string) {
    if (code === 'FR') throw new RangeError('region data unavailable');
    return original.call(this, code);
  };
  try {
    const el = (await fixture(html`
      <lr-flag country="fr" src=${TEST_FLAG_SRC}></lr-flag>
    `)) as LyraFlag;
    expect((await img(el)).getAttribute('alt')).to.equal('FR');
  } finally {
    Intl.DisplayNames.prototype.of = original;
  }
});

it('still prefers an explicit label over the derived display name', async () => {
  const el = (await fixture(html`<lr-flag country="fr" label="French flag"></lr-flag>`)) as LyraFlag;
  const image = await img(el);
  expect(image.getAttribute('alt')).to.equal('French flag');
});

it('maps a language-only tag through to its country display name', async () => {
  const el = (await fixture(html`<lr-flag language="en"></lr-flag>`)) as LyraFlag;
  const image = await img(el);
  expect(image.getAttribute('alt')).to.equal(
    new Intl.DisplayNames([navigator.language], { type: 'region' }).of('GB'),
  );
});

it('is accessible', async () => {
  const el = (await fixture(html`<lr-flag country="de" label="Deutsch"></lr-flag>`)) as LyraFlag;
  await img(el);
  await expect(el).to.be.accessible();
});

it('keeps stale native image terminal events from mutating a replacement request', async () => {
  const el = await fixture<LyraFlag>(html`<lr-flag src="/old-flag.svg"></lr-flag>`);
  const oldImage = el.shadowRoot!.querySelector('img')!;
  el.src = TEST_FLAG_SRC;
  await el.updateComplete;
  const replacement = el.shadowRoot!.querySelector('img')!;
  expect(replacement === oldImage).to.be.false;

  oldImage.dispatchEvent(new Event('error'));
  expect(el.hasAttribute('data-error')).to.be.false;
  replacement.dispatchEvent(new Event('load'));
  await el.updateComplete;
  expect(el.getAttribute('aria-busy')).to.equal('false');
  expect(el.shadowRoot!.querySelector('img')!.hasAttribute('hidden')).to.be.false;
});

it('rejects an A-to-B-to-A stale native event even when the source identity repeats', async () => {
  const el = await fixture<LyraFlag>(html`<lr-flag src="/same-flag.svg"></lr-flag>`);
  const firstA = el.shadowRoot!.querySelector('img')!;

  el.src = '/middle-flag.svg';
  await el.updateComplete;
  el.src = '/same-flag.svg';
  await el.updateComplete;
  const currentA = el.shadowRoot!.querySelector('img')!;
  expect(currentA === firstA).to.be.false;

  firstA.dispatchEvent(new Event('error'));
  firstA.dispatchEvent(new Event('load'));
  await el.updateComplete;
  expect(el.hasAttribute('data-error')).to.be.false;
  expect(el.getAttribute('aria-busy')).to.equal('true');
  expect(currentA.hasAttribute('hidden')).to.be.true;

  currentA.dispatchEvent(new Event('load'));
  await el.updateComplete;
  expect(el.getAttribute('aria-busy')).to.equal('false');
  expect(currentA.hasAttribute('hidden')).to.be.false;
});

it('keeps the still-loading image out of the layout instead of painting a second box below the skeleton', async () => {
  const el = await fixture<LyraFlag>(html`<lr-flag src="/pending-flag.svg"></lr-flag>`);
  const image = el.shadowRoot!.querySelector('img')!;
  expect(image.hasAttribute('hidden')).to.be.true;
  // The attribute alone proves nothing: [part='image'] declares display: block unconditionally,
  // and an author-origin declaration outranks the UA stylesheet's own [hidden] { display: none }
  // whatever their specificities. Assert the painted box, which is what a user sees.
  expect(getComputedStyle(image).visibility).to.equal('hidden');
  expect(el.shadowRoot!.querySelectorAll('.skeleton').length).to.equal(1);
  expect(el.shadowRoot!.querySelector('lr-skeleton') === null).to.equal(true);
  const hostBox = el.getBoundingClientRect();
  const loadingBox = image.getBoundingClientRect();
  expect(Math.round(loadingBox.top)).to.equal(Math.round(hostBox.top));
  expect(Math.round(loadingBox.bottom)).to.equal(Math.round(hostBox.bottom));
  // display: none would satisfy every assertion above and still be wrong: the img is
  // loading="lazy", and Chromium never starts a lazy fetch for an element that generates no box,
  // so the load event below would never arrive in a real browser.
  expect(getComputedStyle(image).display).to.equal('block');

  image.dispatchEvent(new Event('load'));
  await el.updateComplete;
  expect(image.hasAttribute('hidden')).to.be.false;
  expect(getComputedStyle(image).visibility).to.equal('visible');
  expect(image.getClientRects().length).to.equal(1);
  const loadedBox = image.getBoundingClientRect();
  expect(Math.round(loadedBox.width)).to.equal(Math.round(hostBox.width));
  expect(Math.round(loadedBox.height)).to.equal(Math.round(hostBox.height));
});

it('turns a current native image failure into the localized contained error state', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <span style="display:inline">before <lr-flag src="/broken.svg"></lr-flag> after</span>
  `);
  const flag = wrapper.querySelector('lr-flag') as LyraFlag;
  flag.shadowRoot!.querySelector('img')!.dispatchEvent(new Event('error'));
  await flag.updateComplete;
  expect(flag.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Flag unavailable');
  expect(flag.getAttribute('aria-busy')).to.equal('false');
  expect(flag.hasAttribute('data-error')).to.be.true;
  expect(getComputedStyle(flag).aspectRatio).to.equal('auto');
  expect(getComputedStyle(flag).lineHeight).to.not.equal('0px');
});

it('grows a circle-shaped flag to contain its error text on both axes instead of clipping it to the fixed circle size', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="inline-size:200px;max-inline-size:100%;">
      before
      <lr-flag src="/broken-circle.svg" shape="circle"></lr-flag>
      after
    </div>
  `);
  const flag = wrapper.querySelector('lr-flag') as LyraFlag;
  flag.shadowRoot!.querySelector('img')!.dispatchEvent(new Event('error'));
  await flag.updateComplete;

  const error = flag.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
  expect(error.textContent).to.equal('Flag unavailable');

  const flagRect = flag.getBoundingClientRect();
  const errorRect = error.getBoundingClientRect();
  // The circle sizing rule must not win over the error-state auto sizing: the host's own
  // rendered box has to actually contain its error text on BOTH axes, not just horizontally.
  expect(flagRect.top, 'error text top stays within the host box').to.be.at.most(errorRect.top + 0.5);
  expect(flagRect.bottom, 'error text bottom stays within the host box').to.be.at.least(errorRect.bottom - 0.5);
  expect(flagRect.left, 'error text left stays within the host box').to.be.at.most(errorRect.left + 0.5);
  expect(flagRect.right, 'error text right stays within the host box').to.be.at.least(errorRect.right - 0.5);
});

it('keeps the non-error circle shape a fixed square, unaffected by the error-state sizing fix', async () => {
  const el = await fixture<LyraFlag>(html`<lr-flag src=${TEST_FLAG_SRC} shape="circle"></lr-flag>`);
  await el.updateComplete;
  const style = getComputedStyle(el);
  expect(el.hasAttribute('data-error')).to.be.false;
  // The circle sizing rule pins both axes to the same 1em value directly (not via
  // aspect-ratio), so a fixed, equal block/inline size is the byte-identical behavior to
  // preserve -- unaffected by scoping that rule to the non-error state.
  expect(style.blockSize).to.equal(style.inlineSize);
  expect(style.blockSize).to.not.equal('auto');
});

it('contains long localized error copy at narrow LTR/RTL widths for both shapes', async () => {
  const message = 'Unavailable '.repeat(80);
  for (const direction of ['ltr', 'rtl'] as const) {
    for (const shape of ['rect', 'circle'] as const) {
      const wrapper = await fixture<HTMLElement>(html`
        <div dir=${direction} style="inline-size:319px;max-inline-size:100%;">
          before
          <lr-flag
            src="javascript:blocked"
            shape=${shape}
            .strings=${{ flagLoadError: message }}
          ></lr-flag>
          after
        </div>
      `);
      const flag = wrapper.querySelector('lr-flag') as LyraFlag;
      // The blocked-scheme rejection lands the error branch asynchronously, so wait for it the
      // same way every other error-state test here does. Reading straight through leaves a
      // getComputedStyle(null) TypeError on whichever engine loses the race.
      await waitUntil(
        () => !!flag.shadowRoot!.querySelector('[part="error"]'),
        'the flag never rendered its error branch',
      );
      const error = flag.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
      const wrapperRect = wrapper.getBoundingClientRect();
      const errorRect = error.getBoundingClientRect();
      expect(wrapper.scrollWidth, `${direction}/${shape} wrapper overflow`).to.be.at.most(
        wrapper.clientWidth,
      );
      expect(errorRect.left, `${direction}/${shape} inline start`).to.be.at.least(
        wrapperRect.left - 0.5,
      );
      expect(errorRect.right, `${direction}/${shape} inline end`).to.be.at.most(
        wrapperRect.right + 0.5,
      );
      expect(error.textContent).to.equal(message);
    }
  }
});

it('calls super.willUpdate so a future LyraElement/mixin lifecycle hook stays wired in (regression)', async () => {
  // Monkey-patch LyraElement.prototype.willUpdate (the established pattern, e.g.
  // checkbox.test.ts) to prove LyraFlag's own willUpdate() override actually calls
  // super.willUpdate(...) rather than shadowing it silently.
  const proto = LyraElement.prototype as unknown as { willUpdate: (changed: PropertyValues) => void };
  const original = proto.willUpdate;
  let called = false;
  proto.willUpdate = function (this: LyraElement, changed: PropertyValues): void {
    called = true;
    original.call(this, changed);
  };
  try {
    const el = (await fixture(html`<lr-flag></lr-flag>`)) as LyraFlag;
    await el.updateComplete;
    expect(called).to.be.true;
  } finally {
    proto.willUpdate = original;
  }
});

// Regression coverage for the lifecycle-super-call-omitted defect class -- no user-visible
// symptom today, but a future shared updated() behavior on LyraElement would silently never run
// for <lr-flag> if its own override shadows the base hook instead of calling it. Scoped by
// tagName (not the fixture()-returned element reference): <lr-flag> renders an <lr-skeleton>
// child in its shadow DOM while loading, which itself extends LyraElement directly and overrides
// updated() on its own, so an unscoped check risks conflating a *different* element's own call.
// Mirrors map.test.ts's identical "calls super.updated" test.
it('calls super.updated so a future LyraElement/mixin lifecycle hook stays wired in', async () => {
  const proto = LyraElement.prototype as unknown as { updated: (changed: PropertyValues) => void };
  const original = proto.updated;
  let calledOnSelf = false;
  proto.updated = function (this: LyraElement, changed: PropertyValues): void {
    if (this.tagName === 'LR-FLAG') calledOnSelf = true;
    original.call(this, changed);
  };
  try {
    const el = (await fixture(html`<lr-flag country="fr"></lr-flag>`)) as LyraFlag;
    await el.updateComplete;
    expect(calledOnSelf).to.be.true;
  } finally {
    proto.updated = original;
  }
});

it('calls super.adoptedCallback so owner-realm locale and direction caches are invalidated', async () => {
  const proto = LyraElement.prototype;
  const original = proto.adoptedCallback;
  let calledOnSelf = false;
  proto.adoptedCallback = function (this: LyraElement): void {
    if (this.tagName === 'LR-FLAG') calledOnSelf = true;
    original.call(this);
  };
  try {
    const el = (await fixture(html`<lr-flag></lr-flag>`)) as LyraFlag;
    el.adoptedCallback();
    expect(calledOnSelf).to.be.true;
  } finally {
    proto.adoptedCallback = original;
  }
});

it('mounts its assertive announcement sink lazily only when a flag load fails', async () => {
  const selector = `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`;
  const wrapper = await fixture<HTMLDivElement>(html`<div><lr-flag></lr-flag></div>`);
  const el = wrapper.querySelector('lr-flag') as LyraFlag;
  await el.updateComplete;
  // wait-reason: confirm no assertive region mounts for idle or healthy pending loads
  await aTimeout(50);
  expect(document.querySelector(selector) === null, 'an empty flag never mounts a sink').to.equal(true);
  el.src = '/pending-flag.svg';
  await el.updateComplete;
  expect(document.querySelector(selector) === null, 'a loading flag does not eagerly mount an assertive sink').to.equal(true);
  el.shadowRoot!.querySelector('img')!.dispatchEvent(new Event('error'));
  await waitUntil(() => document.querySelector(selector) !== null, 'the sink mounts on failure');
  expect(document.querySelector(selector)!.textContent, 'the region is there before its text').to.equal('');
  await waitUntil(() => document.querySelector(selector)!.textContent!.includes('Flag unavailable'), 'announced');
  el.remove();
});

it('ignores a whitespace-only label and keeps the derived region name as alt', async () => {
  const el = (await fixture(html`<lr-flag country="fr" label="   "></lr-flag>`)) as LyraFlag;
  await waitUntil(() => el.shadowRoot!.querySelector('img') !== null, 'no image');
  expect((el.shadowRoot!.querySelector('img')!.getAttribute('alt') ?? '').trim()).to.not.equal('');
});

it('renders the loading skeleton without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraFlag;
  const writes = await recordInlineStyleWrites(async () => {
    el = (await fixture(html`<lr-flag country="fr"></lr-flag>`)) as LyraFlag;
  });
  expect(writes).to.deep.equal([]);
  const skeleton = el.shadowRoot!.querySelector<HTMLElement>('.skeleton');
  expect(skeleton !== null).to.equal(true);
  expect(el.shadowRoot!.querySelector('lr-skeleton') === null).to.equal(true);
  expect(getComputedStyle(skeleton!).getPropertyValue('--lr-skeleton-border-radius').trim()).not.to.equal('');
});

it('scales rectangular and circular flags via --lr-flag-size independently of font-size', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="font-size: 12px">
    <lr-flag id="default-flag" src=${TEST_FLAG_SRC} label="Default"></lr-flag>
    <lr-flag id="sized-rect" src=${TEST_FLAG_SRC} label="Sized rect" style="--lr-flag-size: 36px"></lr-flag>
    <lr-flag id="sized-circle" src=${TEST_FLAG_SRC} label="Sized circle" shape="circle" style="--lr-flag-size: 36px"></lr-flag>
  </div>`);
  const defaultFlag = wrapper.querySelector<LyraFlag>('#default-flag')!;
  const sizedRect = wrapper.querySelector<LyraFlag>('#sized-rect')!;
  const sizedCircle = wrapper.querySelector<LyraFlag>('#sized-circle')!;
  await Promise.all([defaultFlag.updateComplete, sizedRect.updateComplete, sizedCircle.updateComplete]);
  expect(defaultFlag.getBoundingClientRect().height).to.be.closeTo(12, 1);
  expect(sizedRect.getBoundingClientRect().height).to.be.closeTo(36, 1);
  expect(sizedRect.getBoundingClientRect().width).to.be.closeTo(48, 1);
  expect(sizedCircle.getBoundingClientRect().height).to.be.closeTo(36, 1);
  expect(sizedCircle.getBoundingClientRect().width).to.be.closeTo(36, 1);
});

it('asks again for the oldest code once more codes are pending than the shared request table holds', async () => {
  const calls: string[] = [];
  const resolver = (code: string): Promise<string> => {
    calls.push(code);
    return new Promise(() => undefined);
  };
  setFlagUrlResolver(resolver);
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const codes = Array.from({ length: 257 }, (_, index) => letters[Math.floor(index / 26)]! + letters[index % 26]!);
  try {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const flags = codes.map((code) => Object.assign(document.createElement('lr-flag'), { country: code }));
    host.append(...flags);
    await Promise.all(flags.map((flag) => flag.updateComplete));
    await waitUntil(() => calls.length === codes.length, 'every code is requested once');
    const repeat = Object.assign(document.createElement('lr-flag'), { country: codes[0]! });
    host.append(repeat);
    await waitUntil(() => calls.length === codes.length + 1, 'the oldest request was dropped from the table');
    expect(calls.at(-1)).to.equal(codes[0]);
  } finally { setFlagUrlResolver(registerLyraFlagPeer()); }
});
