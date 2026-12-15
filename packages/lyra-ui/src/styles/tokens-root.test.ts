import { expect, fixture, html, waitUntil } from '@open-wc/testing';

import { setColorScheme, setForcedColors, setReducedMotion } from '../../test/wtr-media.js';
import { toRgba } from '../../test/color-contrast.js';

import '../components/lr-card.js';
import { expectDevWarning } from '../../test/expected-dev-warnings.js';
import { lyraTokenLayerPending } from '../internal/document-tokens.js';

// Captured at module evaluation, i.e. BEFORE the `before()` hook links the stylesheet and before any
// Lyra element connects, but after `lr-card.js` registered lr-card: since 28.0.0 registering the first
// Lyra class adopts the layer into the document, so it exists at document scope once its text has
// loaded (the layer text is a lazy chunk when no stylesheet provides it).
await lyraTokenLayerPending();
const baselineNames = ['--lr-color-brand', '--lr-color-border', '--lr-space-m', '--lr-radius'];
const baseline = new Map(
  baselineNames.map((name) => [name, getComputedStyle(document.documentElement).getPropertyValue(name).trim()]),
);

const sheetHref = new URL('./tokens-root.css', import.meta.url).href;
let sheetText = '';
let curatedNames: string[] = [];
const injected: HTMLElement[] = [];

function loadStylesheet(href: string): Promise<HTMLLinkElement> {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  const settled = new Promise<void>((resolve, reject) => {
    link.addEventListener('load', () => resolve(), { once: true });
    link.addEventListener('error', () => reject(new Error(`Failed to load ${href}`)), { once: true });
  });
  document.head.append(link);
  injected.push(link);
  return settled.then(() => link);
}

/** Every public custom property the sheet declares (comments ignored), deduplicated. */
function declaredNames(css: string): string[] {
  const names = new Set<string>();
  const code = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const match of code.matchAll(/[{;]\s*(--lr-[a-z0-9-]+)\s*:/g)) names.add(match[1]!);
  return [...names];
}

/** The names the header promises as stable public API. */
function stableNames(css: string): string[] {
  const header = /STABILITY PROMISE\.([\s\S]*?)HOW IT LAYERS\./.exec(css)?.[1] ?? '';
  return [...new Set(header.match(/--lr-[a-z0-9-]+/g) ?? [])];
}

before(async () => {
  const response = await fetch(sheetHref);
  expect(response.status).to.equal(200);
  sheetText = await response.text();
  curatedNames = declaredNames(sheetText);
  await loadStylesheet(sheetHref);
});

after(() => {
  for (const node of injected) node.remove();
});

it('has the layer at document scope once a Lyra class is registered, without the stylesheet', () => {
  expect([...baseline.values()].filter((value) => value === '')).to.deep.equal([]);
});

it('publishes the whole document layer, and names its stable subset in the header', () => {
  // Since 28.0.0 the file is the document token layer itself: the same text components adopt.
  expect(curatedNames.length).to.be.greaterThan(200);
  const stable = stableNames(sheetText);
  expect(stable.length).to.be.greaterThan(40);
  expect(curatedNames).to.include.members(stable);
  expect(stable).to.include.members([
    '--lr-color-surface',
    '--lr-color-text',
    '--lr-color-border',
    '--lr-color-border-subtle',
    '--lr-color-brand',
    '--lr-color-brand-fill-loud',
    '--lr-color-brand-on-loud',
    '--lr-space-m',
    '--lr-radius',
    '--lr-shadow-m',
    '--lr-font',
    '--lr-font-size-m',
    '--lr-focus-ring',
  ]);
  // Never in the layer: tooling ramps, the per-host specialist palettes, the form-control ladder and
  // the host-local names, which resolve per element.
  const withheld = curatedNames.filter((name) =>
    /^--lr-(?:ramp-|color-chart-|graph-cat-|terminal-|form-control-|icon-button-size$|safe-area-inline-|radius-button$)/.test(name),
  );
  expect(withheld).to.deep.equal([]);
  // The stable subset stays a deliberate, smaller promise than "everything visible on :root".
  const unstable = stable.filter((name) => /^--lr-(?:size-|layer-|color-mix-|line-height-)/.test(name));
  expect(unstable).to.deep.equal([]);
});

it('resolves every curated token to a non-empty value at document scope', async () => {
  const root = getComputedStyle(document.documentElement);
  const plainElement = await fixture<HTMLElement>(html`<div></div>`);
  const plain = getComputedStyle(plainElement);
  // These three default to the CSS-wide keyword `inherit`: unset, they deliberately resolve to nothing
  // so the consuming declaration keeps the authored value instead of forcing one.
  const inheritsWhenUnset = new Set(['--lr-font-heading', '--lr-line-break', '--lr-word-break']);
  const checked = curatedNames.filter((name) => !inheritsWhenUnset.has(name));
  const emptyOnRoot = checked.filter((name) => root.getPropertyValue(name).trim() === '');
  const emptyOnPlainElement = checked.filter((name) => plain.getPropertyValue(name).trim() === '');

  expect(emptyOnRoot).to.deep.equal([]);
  expect(emptyOnPlainElement).to.deep.equal([]);
});

it('resolves each curated token to the same value a real lr-* component computes', async () => {
  const card = await fixture<HTMLElement>(html`<lr-card>Token parity</lr-card>`);
  const root = getComputedStyle(document.documentElement);
  const component = getComputedStyle(card);
  const mismatches = curatedNames
    .map((name) => ({
      name,
      root: root.getPropertyValue(name).trim(),
      component: component.getPropertyValue(name).trim(),
    }))
    .filter((entry) => entry.root !== entry.component)
    .map((entry) => `${entry.name}: root=${entry.root} component=${entry.component}`);

  expect(mismatches).to.deep.equal([]);
});

it('moves the whole subset to its dark value inside an explicit dark scope', async () => {
  const scope = await fixture<HTMLElement>(html`<div class="lr-dark"></div>`);
  const scopeStyle = getComputedStyle(scope);
  const rootStyle = getComputedStyle(document.documentElement);
  const unchanged = ['--lr-color-surface', '--lr-color-text', '--lr-color-border', '--lr-shadow-m'].filter(
    (name) => scopeStyle.getPropertyValue(name).trim() === rootStyle.getPropertyValue(name).trim(),
  );
  expect(unchanged).to.deep.equal([]);
  // An alias has to re-resolve against the dark grid rather than inherit :root's finished colour.
  expect(scopeStyle.getPropertyValue('--lr-color-brand').trim()).to.equal(
    scopeStyle.getPropertyValue('--lr-color-brand-fill-loud').trim(),
  );
});

it('restores light values on a nested light scope inside a dark one', async () => {
  const scope = await fixture<HTMLElement>(html`
    <div class="lr-dark"><div id="relight" class="lr-light"></div></div>
  `);
  const relight = scope.querySelector<HTMLElement>('#relight')!;
  expect(getComputedStyle(relight).getPropertyValue('--lr-color-surface').trim()).to.equal(
    getComputedStyle(document.documentElement).getPropertyValue('--lr-color-surface').trim(),
  );
});

it('stays in the lr-theme layer so an unlayered application rule wins', async () => {
  const override = document.createElement('style');
  override.textContent = ':root { --lr-color-brand: rgb(1, 2, 3); }';
  document.head.append(override);
  injected.push(override);
  try {
    expect(getComputedStyle(document.documentElement).getPropertyValue('--lr-color-brand').trim()).to.equal(
      'rgb(1, 2, 3)',
    );
  } finally {
    override.remove();
  }
});

it('re-derives an input set on a theme scope, and not one set on a plain wrapper', async () => {
  // The plain wrapper is the point of this test, so the development diagnostic about it is expected.
  expectDevWarning('lyra-theme-scope:unscoped-input');
  const scope = await fixture<HTMLElement>(html`
    <div>
      <div data-lr-not-a-scope id="plain" style="--lr-theme-color-brand-fill-loud: rgb(4, 5, 6)"><lr-card id="plain-card">Plain</lr-card></div>
      <div id="marked" data-lr-theme-scope style="--lr-theme-color-brand-fill-loud: rgb(4, 5, 6)"><lr-card id="themed-card">Themed</lr-card></div>
    </div>
  `);
  const rootBrand = getComputedStyle(document.documentElement).getPropertyValue('--lr-color-brand').trim();
  // A plain wrapper is not a scope: the layer resolved at :root, and the finished value inherits.
  // The component keeps the root value -- the breaking change a data-lr-theme-scope marker undoes.
  expect(getComputedStyle(scope.querySelector('#plain-card')!).getPropertyValue('--lr-color-brand').trim()).to.equal(rootBrand);
  expect(getComputedStyle(scope.querySelector('#plain')!).getPropertyValue('--lr-color-brand').trim()).to.equal(rootBrand);
  // A marked wrapper re-derives the layer for itself and everything below it.
  expect(getComputedStyle(scope.querySelector('#marked')!).getPropertyValue('--lr-color-brand').trim()).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(scope.querySelector('#themed-card')!).getPropertyValue('--lr-color-brand').trim()).to.equal('rgb(4, 5, 6)');
});

it('re-derives the resolved layer on a subtree that carries a mode scope', async () => {
  const scope = await fixture<HTMLElement>(html`
    <div class="lr-light" style="--lr-theme-color-brand-fill-loud: rgb(4, 5, 6)">
      <span id="child"></span>
      <lr-card id="scoped-card">Themed</lr-card>
    </div>
  `);
  const child = scope.querySelector<HTMLElement>('#child')!;
  const card = scope.querySelector<HTMLElement>('#scoped-card')!;
  expect(getComputedStyle(scope).getPropertyValue('--lr-color-brand').trim()).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(child).getPropertyValue('--lr-color-brand').trim()).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(card).getPropertyValue('--lr-color-brand').trim()).to.equal('rgb(4, 5, 6)');
});

it('keeps the default decorative border role independent and accepts its own input', async () => {
  const scope = await fixture<HTMLElement>(html`
    <div>
      <div id="dark" class="lr-dark"></div>
      <div id="themed" class="lr-light" style="--lr-theme-color-surface-border-subtle: rgb(4, 5, 6)"></div>
    </div>
  `);
  const read = (element: Element, name: string) => getComputedStyle(element).getPropertyValue(name).trim();
  const root = document.documentElement;
  const dark = scope.querySelector('#dark')!;
  const themed = scope.querySelector('#themed')!;
  expect(toRgba(read(root, '--lr-color-border-subtle'))).to.deep.equal([229, 229, 229, 255]);
  expect(read(root, '--lr-color-border')).to.equal('#919191');
  expect(toRgba(read(dark, '--lr-color-border-subtle'))).to.deep.equal(toRgba('rgb(255 255 255 / 0.1)'));
  expect(read(dark, '--lr-color-border')).to.equal('#646464');
  expect(read(dark, '--lr-color-border'), 'the dark scope must really be a different mode').to.not.equal(
    read(root, '--lr-color-border'),
  );
  expect(read(themed, '--lr-color-border-subtle')).to.equal('rgb(4, 5, 6)');
  expect(read(themed, '--lr-color-border'), 'the control border must not follow the decorative input').to.equal(
    read(root, '--lr-color-border'),
  );
});

// --- The media overrides have to survive the OS dark route -----------------------------
//
// The OS dark route changes inherited private mode switches. Outputs re-resolve on each theme
// scope; later forced-colors and reduced-motion rules must still reach them. The colour scheme is
// emulated for real, and each assertion reads a computed value.
describe('with the OS dark route live', () => {
  const squash = (value: string) => value.trim().replace(/\s+/g, ' ');

  function eachRule(container: CSSStyleSheet | CSSGroupingRule, visit: (rule: CSSRule) => void): void {
    for (const rule of Array.from(container.cssRules)) {
      visit(rule);
      if ((rule as CSSGroupingRule).cssRules !== undefined) eachRule(rule as CSSGroupingRule, visit);
    }
  }

  const mediaOf = (rule: CSSRule) => (rule as CSSMediaRule).media as MediaList | undefined;

  /** Every declaration the named media block makes, keyed by custom property name. */
  function overridesUnder(condition: string): Map<string, string> {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(sheetText);
    const declared = new Map<string, string>();
    eachRule(sheet, (rule) => {
      if (mediaOf(rule)?.mediaText.includes(condition) !== true) return;
      eachRule(rule as CSSMediaRule, (inner) => {
        const style = (inner as CSSStyleRule).style as CSSStyleDeclaration | undefined;
        if (style === undefined) return;
        for (const name of Array.from(style)) declared.set(name, squash(style.getPropertyValue(name)));
      });
    });
    return declared;
  }

  let lightSurface = '';

  beforeEach(async () => {
    lightSurface = squash(getComputedStyle(document.documentElement).getPropertyValue('--lr-color-surface'));
    await setColorScheme('dark');
  });

  afterEach(async () => {
    await leaveMediaEmulation();
    await setColorScheme('no-preference');
  });

  /**
   * Enter real media emulation, reporting whether the engine honoured it. Playwright drives this
   * through `page.emulateMedia()`; an engine that does not implement the feature either rejects the
   * command or leaves the media query unmatched, and the assertion has to skip there rather than
   * redden for an unrelated reason. Same guard `src/internal/tokens.test.ts` uses.
   */
  async function enterMedia(enable: () => Promise<void>, query: string): Promise<boolean> {
    try {
      await enable();
      await waitUntil(() => matchMedia(query).matches, `${query} never matched`, { timeout: 1000 });
      return true;
    } catch {
      await leaveMediaEmulation();
      return false;
    }
  }

  async function leaveMediaEmulation(): Promise<void> {
    await setForcedColors('none').catch(() => undefined);
    await setReducedMotion('no-preference').catch(() => undefined);
  }

  const enterForcedColors = () =>
    enterMedia(() => setForcedColors('active'), '(forced-colors: active)');
  const enterReducedMotion = () =>
    enterMedia(() => setReducedMotion('reduce'), '(prefers-reduced-motion: reduce)');

  /** Every declared override the named media block makes, against one element's computed style. */
  function unappliedOverrides(element: Element, expected: Map<string, string>): string[] {
    const style = getComputedStyle(element);
    return [...expected]
      .filter(([name, value]) => squash(style.getPropertyValue(name)) !== value)
      .map(([name, value]) => `${name}: ${squash(style.getPropertyValue(name))} !== ${value}`);
  }

  it('moves the subset to its dark values, so the later blocks are genuinely contested', () => {
    // Guards both assertions below from passing vacuously: if the forced condition stopped moving
    // anything, "the override held" would be indistinguishable from "nothing ever changes".
    expect(squash(getComputedStyle(document.documentElement).getPropertyValue('--lr-color-surface'))).to.not.equal(
      lightSurface,
    );
  });

  it('still applies the whole forced-colors set at :root', async function () {
    if (!(await enterForcedColors())) this.skip();
    const wrong = unappliedOverrides(document.documentElement, overridesUnder('forced-colors: active'));
    expect(wrong.join('\n'), 'forced-colors overrides the OS dark route swallowed').to.equal('');
  });

  it('still applies the whole prefers-reduced-motion set at :root', async function () {
    if (!(await enterReducedMotion())) this.skip();
    const wrong = unappliedOverrides(document.documentElement, overridesUnder('prefers-reduced-motion: reduce'));
    expect(wrong.join('\n'), 'reduced-motion overrides the OS dark route swallowed').to.equal('');
  });

  it('still applies the forced-colors set inside an explicit light and an explicit dark scope', async function () {
    const scope = await fixture<HTMLElement>(html`
      <div>
        <div id="pinned-light" class="lr-light"></div>
        <div id="pinned-dark" data-lr-theme="dark"></div>
      </div>
    `);
    if (!(await enterForcedColors())) this.skip();
    const expected = overridesUnder('forced-colors: active');
    const wrong = ['#pinned-light', '#pinned-dark'].flatMap((selector) =>
      unappliedOverrides(scope.querySelector<HTMLElement>(selector)!, expected).map(
        (failure) => `${selector} ${failure}`,
      ),
    );
    expect(wrong.join('\n'), 'forced-colors overrides missing on a pinned scope').to.equal('');
  });

  for (const mode of ['forced-colors: active', 'prefers-reduced-motion: reduce']) {
    it(`applies ${mode} across preference-only boundaries inside the OS dark scope`, async function () {
      const scope = await fixture<HTMLElement>(html`
        <section data-lr-contrast="system"><div data-lr-motion="system"></div></section>
      `);
      if (!(await (mode === 'forced-colors: active' ? enterForcedColors() : enterReducedMotion()))) this.skip();
      const expected = overridesUnder(mode);
      const wrong = [scope, scope.firstElementChild!].flatMap(element => unappliedOverrides(element, expected));
      expect(wrong.join('\n')).to.equal('');
    });
  }
});


// With theme.css supplying the inputs, a component and the scope it sits in agree on every layer
// token in every engine: the component no longer resolves anything itself, it inherits.
describe('with theme.css supplying the input layer', () => {
  before(async () => {
    await loadStylesheet(new URL('../theme.css', import.meta.url).href);
  });

  it('agrees with a component inside a dark scope on every curated token', async () => {
    const scope = await fixture<HTMLElement>(html`
      <div class="lr-dark"><lr-card id="dark-card">Dark</lr-card></div>
    `);
    const card = scope.querySelector<HTMLElement>('#dark-card')!;
    const scopeStyle = getComputedStyle(scope);
    const cardStyle = getComputedStyle(card);
    const mismatches = curatedNames
      .map((name) => ({
        name,
        scope: scopeStyle.getPropertyValue(name).trim(),
        component: cardStyle.getPropertyValue(name).trim(),
      }))
      .filter((entry) => entry.scope !== entry.component)
      .map((entry) => `${entry.name}: scope=${entry.scope} component=${entry.component}`);

    expect(mismatches).to.deep.equal([]);
    expect(scopeStyle.getPropertyValue('--lr-color-surface').trim()).to.not.equal(
      getComputedStyle(document.documentElement).getPropertyValue('--lr-color-surface').trim(),
    );
  });

  it('agrees with a component at :root on every curated token', async () => {
    const card = await fixture<HTMLElement>(html`<lr-card>Light</lr-card>`);
    const root = getComputedStyle(document.documentElement);
    const component = getComputedStyle(card);
    const mismatches = curatedNames
      .map((name) => ({
        name,
        root: root.getPropertyValue(name).trim(),
        component: component.getPropertyValue(name).trim(),
      }))
      .filter((entry) => entry.root !== entry.component)
      .map((entry) => `${entry.name}: root=${entry.root} component=${entry.component}`);

    expect(mismatches).to.deep.equal([]);
  });

  it('sets color-scheme on design-tokens.css light and dark fixture scopes alongside theme.css in either load order', async () => {
    const [themeCss, fixtureCss] = await Promise.all([
      fetch(new URL('../theme.css', import.meta.url)).then((response) => response.text()),
      fetch(new URL('./design-tokens.css', import.meta.url)).then((response) => response.text()),
    ]);
    for (const order of [[themeCss, fixtureCss], [fixtureCss, themeCss]]) {
      const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Design token modes"></iframe>`);
      const doc = frame.contentDocument!;
      const win = frame.contentWindow!;
      for (const cssText of order) {
        const style = doc.createElement('style');
        style.textContent = cssText;
        doc.head.append(style);
      }
      doc.documentElement.className = 'lr-token-dark';
      doc.body.innerHTML = '<div class="lr-dark"><div id="light" class="lr-token-light"></div></div><div id="override" class="lr-token-dark lr-light"></div>';
      expect(win.getComputedStyle(doc.documentElement).colorScheme).to.equal('dark');
      expect(win.getComputedStyle(doc.getElementById('light')!).colorScheme).to.equal('light');
      expect(win.getComputedStyle(doc.getElementById('override')!).colorScheme).to.equal('light');
    }
  });
});
