import { fixture, fixtureCleanup, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-map.js';
import { loadMapDataLayerRuntime } from './map-feature-loader.js';
import { mapEngineChromeStyles } from './map-engine-chrome.styles.js';
import { MapMarkerRuntime } from './map-marker-runtime.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../../translations/ar.js';
import '../../../translations/fr.js';
import { requireWebgl2 } from '../../../../test/webgl2.js';
import { type LyraMap, LOCAL_STYLE, choropleth } from '../../../../test/map-fixtures.js';
import { connectedMapWithoutMaplibre, CATEGORY_LEGEND, legendToggles, interactiveLegendMap } from '../../../../test/map-fixtures.js';

// The private paint seams below run synchronously, so the on-demand projection runtime loads first.
before(() => loadMapDataLayerRuntime());

function politeAnnouncements(): string[] {
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  );
  return sink ? Array.from(sink.children, (child) => child.textContent ?? '') : [];
}

// MapLibre owns WebGL contexts and workers outside the fixture's DOM subtree. Clearing fixtures
// after every test exercises the component's disconnect cleanup before the next map is mounted.
afterEach(() => fixtureCleanup());

it('leaves a legend row with no category key inert under legendInteractive', async () => {
  const el = await interactiveLegendMap([
    { color: '#f00', label: 'Home', pattern: 'solid', value: 'home' },
    { color: '#0f0', label: 'Unkeyed', pattern: 'diagonal' },
  ]);
  const rows = [...el.shadowRoot!.querySelectorAll('.legend-row')];

  expect(rows.length).to.equal(2);
  expect(rows[0]!.querySelectorAll('button').length).to.equal(1);
  expect(rows[1]!.querySelectorAll('button').length).to.equal(0);
  expect(rows[1]!.querySelector('[part~="legend-toggle"]') === null).to.be.true;

  const readOnly = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  readOnly.legend = [{ color: '#0f0', label: 'Unkeyed', pattern: 'diagonal' }];
  await readOnly.updateComplete;
  expect(rows[1]!.innerHTML).to.equal(
    readOnly.shadowRoot!.querySelector('.legend-row')!.innerHTML,
  );
});

it('treats hiddenCategories as a key set shared by every row carrying that key', async () => {
  const el = await interactiveLegendMap([
    { color: '#f00', label: 'Home A', pattern: 'solid', value: 'home' },
    { color: '#0f0', label: 'Home B', pattern: 'dots', value: 'home' },
  ]);
  const buttons = legendToggles(el);
  expect(buttons.map((button) => button.getAttribute('aria-pressed'))).to.deep.equal(['true', 'true']);

  buttons[0]!.click();
  await el.updateComplete;
  expect(legendToggles(el).map((button) => button.getAttribute('aria-pressed'))).to.deep.equal([
    'false',
    'false',
  ]);

  legendToggles(el)[1]!.click();
  await el.updateComplete;
  expect(legendToggles(el).map((button) => button.getAttribute('aria-pressed'))).to.deep.equal([
    'true',
    'true',
  ]);
  expect(el.hiddenCategories).to.deep.equal([]);
});

it('toggles a legend category from a native pointer press', async () => {
  const el = await interactiveLegendMap();
  const button = legendToggles(el)[1]!;
  expect(button.getBoundingClientRect().width, 'the toggle has real geometry to point at').to.be.greaterThan(0);
  try {
    await hoverUntilMatched(button, 'the legend toggle never reported :hover');
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'up' });
    await waitUntil(
      () => legendToggles(el)[1]!.getAttribute('aria-pressed') === 'false',
      'the pressed legend toggle never reported aria-pressed="false"',
    );
    expect(el.hiddenCategories).to.deep.equal(['work']);
  } finally {
    await resetMouse();
  }
});

it('toggles a focused legend category with Enter and Space', async () => {
  const el = await interactiveLegendMap();
  await focusByKeyboard(legendToggles(el)[0]!);
  expect(el.shadowRoot!.activeElement === legendToggles(el)[0]).to.be.true;

  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
  expect(el.hiddenCategories).to.deep.equal(['home']);
  expect(legendToggles(el)[0]!.getAttribute('aria-pressed')).to.equal('false');

  await sendKeys({ press: ' ' });
  await el.updateComplete;
  expect(el.hiddenCategories).to.deep.equal([]);
  expect(legendToggles(el)[0]!.getAttribute('aria-pressed')).to.equal('true');
});

it('gives every keyed legend row its own tab stop in DOM order and skips inert rows', async () => {
  const el = await interactiveLegendMap([
    { color: '#f00', label: 'Home', pattern: 'solid', value: 'home' },
    { color: '#0f0', label: 'Unkeyed', pattern: 'diagonal' },
    { color: '#00f', label: 'Work', pattern: 'dots', value: 'work' },
  ]);
  const buttons = legendToggles(el);
  expect(buttons.length).to.equal(2);

  await focusByKeyboard(buttons[0]!);
  await sendKeys({ press: 'Tab' });
  expect(el.shadowRoot!.activeElement === buttons[1]).to.be.true;
  expect(buttons.some((button) => button.hasAttribute('tabindex'))).to.be.false;
});

it('keeps the interactive legend accessible in both visible and hidden states', async () => {
  const el = await interactiveLegendMap();
  await expect(el).to.be.accessible();
  el.hiddenCategories = ['work'];
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('charges label length and truncation only to accepted legend entries', async () => {
  const invalid = { color: 'red', label: 'x'.repeat(257), get value(): string { throw new Error('Unreadable'); } };
  const el = await interactiveLegendMap([...Array.from({ length: 32 }, () => invalid), ...CATEGORY_LEGEND]);
  expect(el.legend.map(row => row.label)).to.deep.equal(CATEGORY_LEGEND.map(row => row.label));
  expect(el.legendProjection.truncatedLabelCount).to.equal(0);
  expect(el.legendProjection.omittedCount).to.equal(32);
});

it('announces the saved category limit when a requested hide cannot be committed', async () => {
  const saved = Array.from({ length: 100 }, (_, index) => String(index));
  const el = await interactiveLegendMap(CATEGORY_LEGEND, saved);
  el.strings = { keyValueInputLimitReached: 'Limit {max}', legendTypeHidden: 'Incorrect hide' };
  await el.updateComplete;
  const requested = oneEvent(el, 'lr-map-legend-toggle-request');
  legendToggles(el)[0]!.click();
  expect((await requested).detail).to.deep.equal({ value: 'home', visible: false, hiddenCategories: [...saved, 'home'] });
  await el.updateComplete;
  expect(el.hiddenCategories).to.deep.equal(saved);
  expect(legendToggles(el)[0]!.getAttribute('aria-pressed')).to.equal('true');
  await waitUntil(() => politeAnnouncements().includes('Limit 100'), 'category limit announced');
  expect(politeAnnouncements()).not.to.include('Incorrect hide');
});

it('announces a legend visibility change through the shared polite light-DOM sink', async () => {
  const el = await interactiveLegendMap();
  legendToggles(el)[0]!.click();
  await el.updateComplete;
  await waitUntil(
    () => politeAnnouncements().includes('Home hidden'),
    'the hide announcement never reached the shared polite sink',
  );
  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;
  expect(
    sink.parentElement === document.body,
    'the live region lives in the light DOM, not a shadow root',
  ).to.be.true;
  expect(el.shadowRoot!.querySelector('[aria-live]') === null).to.be.true;

  legendToggles(el)[0]!.click();
  await el.updateComplete;
  await waitUntil(
    () => politeAnnouncements().includes('Home shown'),
    'the show announcement never reached the shared polite sink',
  );
});

it('honours a .strings override of legendTypeHidden in the legend toggle announcement', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre" legend-interactive></lr-map>`)) as LyraMap;
  el.strings = { legendTypeHidden: '{label} masqué' };
  el.legend = CATEGORY_LEGEND;
  await el.updateComplete;

  legendToggles(el)[0]!.click();
  await el.updateComplete;
  await waitUntil(
    () => politeAnnouncements().includes('Home masqué'),
    'the overridden hide announcement never reached the shared polite sink',
  );
});

it('keeps a hidden legend toggle distinguishable without color in forced colors', async () => {
  await setForcedColors('active');
  try {
    const el = await interactiveLegendMap(CATEGORY_LEGEND, ['work']);
    const buttons = legendToggles(el);
    expect(getComputedStyle(buttons[1]!).textDecorationLine).to.equal('line-through');
    expect(getComputedStyle(buttons[0]!).textDecorationLine).to.equal('none');
  } finally {
    await setForcedColors('none');
  }
});

it('lays a legend toggle out from the inline start under RTL', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre" dir="rtl" legend-interactive></lr-map>`)) as LyraMap;
  el.legend = CATEGORY_LEGEND;
  await el.updateComplete;
  const button = legendToggles(el)[0]!;

  // Engines report the logical keyword verbatim rather than resolving it, so this asserts that no
  // physical `left`/`right` was hardcoded; the rendered geometry below is the RTL proof.
  expect(getComputedStyle(button).textAlign).to.equal('start');
  const swatch = button.querySelector<HTMLElement>('[part="legend-swatch"]')!;
  const label = button.querySelector<HTMLElement>('span:last-child')!;
  expect(
    swatch.getBoundingClientRect().left,
    'the swatch stays at the inline start, which is the right edge under RTL',
  ).to.be.greaterThan(label.getBoundingClientRect().left);
});

it('floors an interactive legend toggle at the shared icon-button hit area', async () => {
  const el = await interactiveLegendMap();
  const rect = legendToggles(el)[0]!.getBoundingClientRect();
  const probe = document.createElement('span');
  probe.setAttribute('style', 'display:block;inline-size:var(--lr-icon-button-size)');
  el.shadowRoot!.append(probe);
  const floor = Number.parseFloat(getComputedStyle(probe).inlineSize);
  probe.remove();

  expect(floor).to.be.greaterThan(0);
  expect(rect.height).to.be.at.least(floor - 0.5);
  expect(rect.width).to.be.at.least(floor - 0.5);
});

it('emits one cancelable lr-map-legend-toggle-request proposal per legend activation', async () => {
  const el = await interactiveLegendMap();
  const button = legendToggles(el)[1]!;

  const hidePromise = oneEvent(el, 'lr-map-legend-toggle-request');
  button.click();
  const hide = await hidePromise;
  expect(hide.bubbles).to.be.true;
  expect(hide.composed).to.be.true;
  expect(hide.cancelable).to.be.true;
  expect(hide.detail).to.deep.equal({ value: 'work', visible: false, hiddenCategories: ['work'] });
  await el.updateComplete;

  const showPromise = oneEvent(el, 'lr-map-legend-toggle-request');
  legendToggles(el)[1]!.click();
  const show = await showPromise;
  expect(show.detail).to.deep.equal({ value: 'work', visible: true, hiddenCategories: [] });
  await el.updateComplete;
  expect(el.hiddenCategories).to.deep.equal([]);
});

it('lets a lr-map-legend-toggle-request listener veto the visibility change outright', async () => {
  const el = await interactiveLegendMap();
  const announcementsBefore = politeAnnouncements().length;
  el.addEventListener('lr-map-legend-toggle-request', (event) => {
    event.preventDefault();
  });

  legendToggles(el)[0]!.click();
  await el.updateComplete;

  expect(el.hiddenCategories).to.deep.equal([]);
  expect(legendToggles(el)[0]!.getAttribute('aria-pressed')).to.equal('true');
  expect(legendToggles(el)[0]!.getAttribute('part')).to.equal('legend-toggle');
  expect(politeAnnouncements().length).to.equal(announcementsBefore);
});

it('freezes the lr-map-legend-toggle-request detail and its proposed hidden set', async () => {
  const el = await interactiveLegendMap();
  const received = oneEvent(el, 'lr-map-legend-toggle-request');
  legendToggles(el)[0]!.click();
  const event = await received;
  await el.updateComplete;

  expect(Object.isFrozen(event.detail)).to.be.true;
  expect(Object.isFrozen(event.detail.hiddenCategories)).to.be.true;
  expect(() => {
    (event.detail.hiddenCategories as string[]).push('work');
  }).to.throw();
  expect(el.hiddenCategories).to.deep.equal(['home']);
});

it('emits nothing for a programmatic hiddenCategories assignment', async () => {
  const el = await interactiveLegendMap();
  let emitted = 0;
  el.addEventListener('lr-map-legend-toggle-request', () => {
    emitted += 1;
  });

  el.hiddenCategories = ['home'];
  await el.updateComplete;
  el.hiddenCategories = [];
  await el.updateComplete;

  expect(emitted).to.equal(0);
  expect(legendToggles(el)[0]!.getAttribute('aria-pressed')).to.equal('true');
});

// ---------------------------------------------------------------------------
// `legendControlRole` lets an interactive legend row present as a checkbox instead of the default
// toggle button. Default is 'button', which is exactly what 18.1.0 already renders -- these tests
// pin the unset case byte-identical, then check the 'checkbox' branch shares every other behavior
// (click, keyboard, veto, hiddenCategories, sections, collapsing) with the button branch, differing
// only in the exposed role and the aria-pressed/aria-checked attribute.
// ---------------------------------------------------------------------------

it('defaults legendControlRole to button and renders unchanged aria-pressed markup', async () => {
  const el = await interactiveLegendMap();
  expect(el.legendControlRole).to.equal('button');
  // Like every other accessor-backed closed-string reflect property in this codebase (e.g.
  // `lr-heatmap`'s `stickyLabels`), Lit reflects the default onto the attribute on first update
  // because the property is backed by a user-defined get/set pair; that host attribute is
  // unrelated to the LEGEND MARKUP byte-identity this test actually pins below.
  expect(el.getAttribute('legend-control-role')).to.equal('button');

  const buttons = legendToggles(el);
  expect(buttons.map((button) => button.getAttribute('role'))).to.deep.equal([null, null]);
  expect(buttons.map((button) => button.hasAttribute('aria-checked'))).to.deep.equal([false, false]);
  expect(buttons.map((button) => button.getAttribute('aria-pressed'))).to.deep.equal(['true', 'true']);

  el.hiddenCategories = ['work'];
  await el.updateComplete;
  expect(legendToggles(el).map((button) => button.getAttribute('aria-pressed'))).to.deep.equal([
    'true',
    'false',
  ]);
});

it('reflects legendControlRole as a dash-cased attribute and normalizes an unsupported value', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.legendControlRole = 'checkbox';
  await el.updateComplete;
  expect(el.getAttribute('legend-control-role')).to.equal('checkbox');
  expect(el.hasAttribute('legendcontrolrole')).to.be.false;

  el.setAttribute('legend-control-role', 'radio');
  await el.updateComplete;
  expect(el.legendControlRole, 'an unsupported value falls back to button').to.equal('button');
  expect(el.getAttribute('legend-control-role')).to.equal('button');
});

function legendCheckboxes(el: LyraMap): HTMLButtonElement[] {
  return [
    ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>(
      'button[part~="legend-toggle"][role="checkbox"]',
    ),
  ];
}

it('renders checkbox semantics with both aria-checked values under legendControlRole="checkbox"', async () => {
  const el = (await fixture(
    html`<lr-map engine="maplibre" legend-interactive legend-control-role="checkbox"></lr-map>`,
  )) as LyraMap;
  el.legend = CATEGORY_LEGEND;
  await el.updateComplete;

  const checkboxes = legendCheckboxes(el);
  expect(checkboxes.length).to.equal(2);
  expect(checkboxes.map((box) => box.getAttribute('role'))).to.deep.equal(['checkbox', 'checkbox']);
  expect(checkboxes.map((box) => box.getAttribute('aria-checked'))).to.deep.equal(['true', 'true']);
  expect(checkboxes.map((box) => box.hasAttribute('aria-pressed'))).to.deep.equal([false, false]);

  el.hiddenCategories = ['work'];
  await el.updateComplete;
  const afterHide = legendCheckboxes(el);
  expect(
    afterHide.map((box) => box.getAttribute('aria-checked')),
    'a hidden category renders unchecked',
  ).to.deep.equal(['true', 'false']);
  expect(afterHide[1]!.getAttribute('part')).to.equal('legend-toggle legend-toggle-hidden');
});

it('toggles a checkbox legend row from a click and round-trips hiddenCategories', async () => {
  const el = (await fixture(
    html`<lr-map engine="maplibre" legend-interactive legend-control-role="checkbox"></lr-map>`,
  )) as LyraMap;
  el.legend = CATEGORY_LEGEND;
  await el.updateComplete;

  legendCheckboxes(el)[0]!.click();
  await el.updateComplete;
  expect(el.hiddenCategories).to.deep.equal(['home']);
  expect(legendCheckboxes(el)[0]!.getAttribute('aria-checked')).to.equal('false');

  legendCheckboxes(el)[0]!.click();
  await el.updateComplete;
  expect(el.hiddenCategories).to.deep.equal([]);
  expect(legendCheckboxes(el)[0]!.getAttribute('aria-checked')).to.equal('true');
});

it('toggles a focused checkbox legend row with Enter and Space', async () => {
  const el = (await fixture(
    html`<lr-map engine="maplibre" legend-interactive legend-control-role="checkbox"></lr-map>`,
  )) as LyraMap;
  el.legend = CATEGORY_LEGEND;
  await el.updateComplete;
  await focusByKeyboard(legendCheckboxes(el)[0]!);
  expect(el.shadowRoot!.activeElement === legendCheckboxes(el)[0]).to.be.true;

  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
  expect(el.hiddenCategories).to.deep.equal(['home']);
  expect(legendCheckboxes(el)[0]!.getAttribute('aria-checked')).to.equal('false');

  await sendKeys({ press: ' ' });
  await el.updateComplete;
  expect(el.hiddenCategories).to.deep.equal([]);
  expect(legendCheckboxes(el)[0]!.getAttribute('aria-checked')).to.equal('true');
});

it('ignores retired lr-map-legend-toggle vetoes while preserving the canonical proposal', async () => {
    const el = await interactiveLegendMap();
    let retired = 0;
    let requested = 0;
    el.addEventListener('lr-map-legend-toggle', (event) => { retired += 1; event.preventDefault(); });
    el.addEventListener('lr-map-legend-toggle-request', () => { requested += 1; });
    legendToggles(el)[0]!.click();
    await el.updateComplete;
    expect(retired).to.equal(0);
    expect(requested).to.equal(1);
    expect(el.hiddenCategories).to.deep.equal(['home']);
  });

it('lets a lr-map-legend-toggle-request listener veto a checkbox row activation outright', async () => {
  const el = (await fixture(
    html`<lr-map engine="maplibre" legend-interactive legend-control-role="checkbox"></lr-map>`,
  )) as LyraMap;
  el.legend = CATEGORY_LEGEND;
  await el.updateComplete;
  el.addEventListener('lr-map-legend-toggle-request', (event) => {
    event.preventDefault();
  });

  legendCheckboxes(el)[0]!.click();
  await el.updateComplete;

  expect(el.hiddenCategories).to.deep.equal([]);
  expect(legendCheckboxes(el)[0]!.getAttribute('aria-checked')).to.equal('true');
  expect(legendCheckboxes(el)[0]!.getAttribute('part')).to.equal('legend-toggle');
});

it('composes legendControlRole="checkbox" with grouped sections', async () => {
  const el = (await fixture(
    html`<lr-map engine="maplibre" legend-interactive legend-control-role="checkbox"></lr-map>`,
  )) as LyraMap;
  el.legend = [
    { color: '#f00', label: 'Bus', pattern: 'solid', value: 'bus', group: 'Transit' },
    { color: '#0f0', label: 'Tram', pattern: 'dots', value: 'tram', group: 'Transit' },
  ];
  await el.updateComplete;

  const checkboxes = legendCheckboxes(el);
  expect(checkboxes.length).to.equal(2);
  expect(checkboxes[0]!.closest('[part="legend-group"]'), 'the checkbox lives inside its section').to
    .exist;

  checkboxes[0]!.click();
  await el.updateComplete;
  expect(el.hiddenCategories).to.deep.equal(['bus']);
  expect(legendCheckboxes(el)[0]!.getAttribute('aria-checked')).to.equal('false');
});

it('composes legendControlRole="checkbox" with legendCollapsible', async () => {
  const el = (await fixture(
    html`<lr-map engine="maplibre" legend-interactive legend-control-role="checkbox" legend-collapsible></lr-map>`,
  )) as LyraMap;
  el.legend = CATEGORY_LEGEND;
  await el.updateComplete;

  expect(legendCheckboxes(el).length).to.equal(2);
  el.legendOpen = false;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('.legend-list')!.hasAttribute('hidden')).to.be.true;
  expect(legendCheckboxes(el).length, 'the checkbox rows still exist while collapsed').to.equal(2);
});

it('stays axe-clean with a checkbox legend, populated and collapsed', async () => {
  const el = (await fixture(
    html`<lr-map engine="maplibre" legend-interactive legend-control-role="checkbox" legend-collapsible></lr-map>`,
  )) as LyraMap;
  el.legend = CATEGORY_LEGEND;
  await el.updateComplete;
  await expect(el).to.be.accessible();

  el.legendOpen = false;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('normalizes a legend assignment that fails Array.isArray (a revoked Proxy) to empty instead of throwing', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  el.legend = proxy as never;
  await el.updateComplete;

  expect(el.legend.length).to.equal(0);
  expect(el.legendProjection.inputCount).to.equal(0);
  expect(el.legendProjection.renderedCount).to.equal(0);
  expect(el.legendProjection.omittedCount).to.equal(0);
  expect(el.legendProjection.truncated).to.be.false;
});

it('normalizes a legend assignment whose own length getter throws to empty instead of throwing', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  const hostileLength = new Proxy([{ color: '#f00', label: 'Unreachable', pattern: 'solid' }], {
    get(target, prop, receiver) {
      if (prop === 'length') throw new Error('hostile length getter');
      return Reflect.get(target, prop, receiver);
    },
  });
  el.legend = hostileLength as never;
  await el.updateComplete;

  expect(el.legend.length).to.equal(0);
  expect(el.legendProjection.inputCount).to.equal(0);
  expect(el.legendProjection.renderedCount).to.equal(0);
});

it('keeps every color-only legend category pattern distinct in forced colors', async () => {
  await setForcedColors('active');
  try {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.legend = [
      { color: '#f00', label: 'Solid', pattern: 'solid' },
      { color: '#0f0', label: 'Diagonal', pattern: 'diagonal' },
      { color: '#00f', label: 'Dots', pattern: 'dots' },
      { color: '#ff0', label: 'Crosshatch', pattern: 'crosshatch' },
      { color: '#0ff', label: 'Second solid', pattern: 'solid' },
    ];
    await el.updateComplete;
    const swatches = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="legend-swatch"]')];
    const styles = swatches.map((swatch) => getComputedStyle(swatch).borderStyle);
    expect(styles).to.deep.equal(['solid', 'dashed', 'dotted', 'double', 'solid']);
    const widths = swatches.map((swatch) => getComputedStyle(swatch).borderTopWidth);
    expect(
      widths[4],
      'the second solid swatch keeps the same drawn border as the first',
    ).to.equal(widths[0]);
  } finally {
    await setForcedColors('none');
  }
});

it('projects stable parts onto every supported peer-chrome class without erasing tokens', async () => {
  const el = (await fixture(html`
    <lr-map engine="maplibre" .strings=${{ mapToggleAttribution: 'Afficher les attributions' }}></lr-map>
  `)) as LyraMap;
  const root = document.createElement('div');
  const cases = [
    ['maplibregl-marker', 'marker'],
    ['maplibregl-popup', 'popup'],
    ['maplibregl-popup-content', 'popup-content'],
    ['maplibregl-popup-close-button', 'popup-close-button'],
    ['maplibregl-ctrl-attrib', 'attribution'],
    ['maplibregl-ctrl-attrib-button', 'attribution-toggle'],
  ] as const;
  for (const [className] of cases) {
    const node = document.createElement(className.includes('button') ? 'button' : 'div');
    node.className = className;
    node.setAttribute('part', 'peer-token');
    root.append(node);
  }
  el['session'].chrome.syncPeerChromeParts(root);
  for (const [className, part] of cases) {
    const tokens = root.querySelector(`.${className}`)!.getAttribute('part')!.split(/\s+/);
    expect(tokens.includes('peer-token')).to.be.true;
    expect(tokens.includes(part)).to.be.true;
  }
  const toggle = root.querySelector('.maplibregl-ctrl-attrib-button')!;
  expect(toggle.getAttribute('aria-label')).to.equal('Afficher les attributions');
  expect(toggle.getAttribute('title')).to.equal('Afficher les attributions');
});

it('uses the localized map-specific fallback name for unlabeled markers', async () => {
  const el = (await fixture(html`
    <lr-map engine="maplibre" .strings=${{ mapMarker: 'Repère cartographique' }}></lr-map>
  `)) as LyraMap;
  const marker = document.createElement('div');
  const privateMap = new MapMarkerRuntime(el['session'].markers, el['session'], el);
  privateMap.configureMarkerInteraction(marker, {
    id: undefined,
    lngLat: [0, 0],
    marker: { lngLat: [0, 0] },
  });
  expect(marker.getAttribute('aria-label')).to.equal('Repère cartographique');
});

it('projects parts onto peer chrome added after map construction', async () => {
  const { el } = await connectedMapWithoutMaplibre();
  const internals = el['session'];
  internals.view.loading = false;
  el.requestUpdate();
  await el.updateComplete;
  internals.chrome.observePeerChrome();
  const container = el.shadowRoot!.querySelector('[part="container"]')!;
  const attribution = document.createElement('div');
  attribution.className = 'maplibregl-ctrl-attrib';
  const toggle = document.createElement('button');
  toggle.className = 'maplibregl-ctrl-attrib-button';
  attribution.append(toggle);
  container.append(attribution);
  await waitUntil(
    () => attribution.part.contains('attribution') && toggle.part.contains('attribution-toggle'),
    'late peer chrome never received stable parts',
  );
  expect(attribution.part.contains('attribution-expanded')).to.equal(true);
  expect(toggle.part.contains('attribution-expanded')).to.equal(true);
});

it('lets public CSS offset the geolocation control group without enlarging its button', async () => {
  const { wrapper, el } = await connectedMapWithoutMaplibre();
  adoptStyles(el.shadowRoot!, mapEngineChromeStyles.cssText);
  el.classList.add('offset-geolocation');
  const style = document.createElement('style');
  style.textContent = 'lr-map.offset-geolocation::part(geolocate-control) { margin-block-end: 56px; }';
  wrapper.append(style);
  const internals = el['session'];
  internals.view.loading = false;
  el.requestUpdate();
  await el.updateComplete;
  internals.chrome.observePeerChrome();
  const group = document.createElement('div');
  group.className = 'maplibregl-ctrl maplibregl-ctrl-group';
  group.setAttribute('part', 'peer-group');
  const button = document.createElement('button');
  button.className = 'maplibregl-ctrl-geolocate';
  group.append(button);
  el.shadowRoot!.querySelector('[part="container"]')!.append(group);

  await waitUntil(() => getComputedStyle(group).marginBlockEnd === '56px', 'the public part offsets the whole geolocation control');
  expect(group.getAttribute('part')?.split(/\s+/)).to.include('peer-group');
  expect(button.getAttribute('part')?.split(/\s+/)).to.include('geolocate');
  expect(getComputedStyle(button).marginBlockEnd).to.equal('0px');
  expect(group.getBoundingClientRect().height).to.be.closeTo(button.getBoundingClientRect().height + 2 * parseFloat(getComputedStyle(group).borderTopWidth), 1);
});

for (const direction of ['ltr', 'rtl'] as const) {
  it(`lets public CSS bound expanded attribution independently of its compact toggle in ${direction}`, async () => {
    const { wrapper, el } = await connectedMapWithoutMaplibre();
    adoptStyles(el.shadowRoot!, mapEngineChromeStyles.cssText);
    wrapper.dir = direction;
    el.classList.add('bounded-attribution');
    el.style.cssText = 'inline-size: 320px; block-size: 240px';
    const style = document.createElement('style');
    style.textContent = `lr-map.bounded-attribution::part(attribution-content) {
      position: absolute; inset-inline-end: 0; inset-block-end: calc(100% + 8px);
      inline-size: 200px; max-block-size: 64px; overflow: auto;
    }`;
    wrapper.append(style);
    const internals = el['session'];
    internals.view.loading = false;
    el.requestUpdate();
    await el.updateComplete;
    internals.chrome.observePeerChrome();
    const attribution = document.createElement('details');
    attribution.className = 'maplibregl-ctrl maplibregl-ctrl-attrib maplibregl-compact';
    const toggle = document.createElement('summary');
    toggle.className = 'maplibregl-ctrl-attrib-button';
    const credits = document.createElement('div');
    credits.className = 'maplibregl-ctrl-attrib-inner';
    credits.setAttribute('part', 'peer-credits');
    credits.textContent = 'Map data contributors and detailed licensing information. '.repeat(20);
    attribution.append(toggle, credits);
    el.shadowRoot!.querySelector('[part="container"]')!.append(attribution);
    await waitUntil(() => getComputedStyle(credits).position === 'absolute', 'the public part positions the credits independently');
    const closedHeight = attribution.getBoundingClientRect().height;
    const closedToggle = toggle.getBoundingClientRect();
    expect(attribution.open).to.be.false;
    attribution.open = true;
    attribution.classList.add('maplibregl-compact-show');

    expect(credits.getAttribute('part')?.split(/\s+/)).to.include('peer-credits');
    expect(getComputedStyle(credits).overflowY).to.equal('auto');
    expect(credits.getBoundingClientRect().height).to.be.closeTo(64, 1);
    expect(credits.scrollHeight).to.be.greaterThan(credits.clientHeight);
    expect(credits.getBoundingClientRect().bottom).to.be.at.most(attribution.getBoundingClientRect().top - 7);
    expect(attribution.getBoundingClientRect().height).to.be.closeTo(closedHeight, 1);
    expect(toggle.getBoundingClientRect().top).to.be.closeTo(closedToggle.top, 1);
    expect(toggle.getBoundingClientRect().width).to.be.closeTo(closedToggle.width, 1);
  });
}

it('paints a theme-aware compact attribution glyph while preserving native disclosure and compact hit targets', async function () {
  requireWebgl2.call(this);
  let loaded = false;
  const el = await fixture<LyraMap>(html`<lr-map engine="maplibre" .mapStyle=${LOCAL_STYLE} label="Attribution example"
    style="inline-size:320px;block-size:240px" @lr-map-load=${() => { loaded = true; }}></lr-map>`);
  await waitUntil(() => loaded, 'map loaded', { timeout: 5000 });
  const { AttributionControl } = await import('maplibre-gl');
  (el.map as unknown as import('maplibre-gl').Map).addControl(new AttributionControl({
    compact: true, customAttribution: '<a href="https://example.com">Example map data</a>',
  }));
  await waitUntil(() => [...el.shadowRoot!.querySelectorAll('[part~="attribution"]')]
    .some((node) => node.textContent?.includes('Example map data')), 'attribution parts ready');
  const attribution = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="attribution"]')]
    .find((node) => node.textContent?.includes('Example map data'))!;
  const summary = attribution.querySelector<HTMLElement>('[part~="attribution-toggle"]')!;
  const glyph = getComputedStyle(summary, '::before');
  expect(glyph.maskImage).to.not.equal('none');
  expect(parseFloat(glyph.width)).to.be.greaterThan(0);
  expect(glyph.backgroundColor).to.equal(getComputedStyle(summary).color);
  expect(summary.getAttribute('aria-label')).to.be.a('string').and.not.equal('');
  const details = summary.parentElement as HTMLDetailsElement;
  const opened = details.open;
  await focusByKeyboard(summary);
  await sendKeys({ press: 'Enter' });
  await waitUntil(() => details.open !== opened, 'native keyboard toggle');
  expect(attribution.querySelector('a')?.getAttribute('href')).to.equal('https://example.com');
  expect(summary.getBoundingClientRect().width).to.be.greaterThan(24);
  const recipe = document.createElement('style');
  recipe.textContent = 'lr-map::part(attribution) { --lr-icon-button-size: 24px; }';
  document.head.append(recipe);
  try {
    expect(summary.getBoundingClientRect().width).to.equal(24);
    expect(summary.getBoundingClientRect().height).to.equal(24);
  } finally {
    recipe.remove();
  }
  el.setAttribute('data-lr-theme-scope', '');
  el.style.setProperty('--lr-color-text', 'rgb(221, 238, 255)');
  el.style.setProperty('--lr-color-surface', 'rgb(17, 34, 51)');
  await waitUntil(() => getComputedStyle(summary, '::before').backgroundColor === 'rgb(221, 238, 255)', 'the glyph colour settles after the transition');
  expect(getComputedStyle(summary, '::before').backgroundColor).to.equal('rgb(221, 238, 255)');
  await setForcedColors('active');
  try {
    if (matchMedia('(forced-colors: active)').matches) {
      await waitUntil(() => getComputedStyle(summary, '::before').backgroundColor === getComputedStyle(summary).color, 'forced-colors glyph settles');
      expect(getComputedStyle(summary, '::before').backgroundColor).to.equal(getComputedStyle(summary).color);
    }
  } finally { await setForcedColors('none'); }
});

it('does not let a LyraMapLegendEntry.color value inject extra CSS declarations via the swatch style attribute', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.legend = [{ color: 'red; position: fixed; top: 0px', label: 'Bad', pattern: 'solid' }];
  await el.updateComplete;
  const swatch = el.shadowRoot!.querySelector('[part="legend-swatch"]') as HTMLElement;
  // Read the parsed inline style declaration directly — this is what actually
  // detects a second CSS declaration having been injected into the style
  // attribute via string concatenation.
  expect(swatch.style.position).to.equal('');
  expect(swatch.style.top).to.equal('');
});

it('does not accept a non-color CSS value (e.g. url()) as a legend swatch background', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.legend = [{ color: 'url(https://attacker.example/beacon.gif)', label: 'Bad', pattern: 'solid' }];
  await el.updateComplete;
  const swatch = el.shadowRoot!.querySelector('[part="legend-swatch"]') as HTMLElement;
  expect(swatch.style.background).to.equal('');
});

it('does not render the legend panel when legend is empty (the default)', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  await el.updateComplete;
  // A Lit template's own whitespace/comment nodes mean `[part="legend"]:empty` in CSS
  // never matches (it always has child nodes), so the panel must be omitted from the
  // render output entirely rather than hidden via an `:empty` selector.
  expect(el.shadowRoot!.querySelector('[part="legend"]') == null).to.be.true;
});

it('renders the legend panel once entries are set, and removes it again once cleared', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.legend = [{ color: '#f00', label: 'High', pattern: 'solid' }];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="legend"]') != null).to.be.true;

  el.legend = [];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="legend"]') == null).to.be.true;
});

it('is accessible', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  el.legend = [
    { color: '#f00', label: 'High', pattern: 'diagonal' },
    { color: '#0f0', label: 'Low', pattern: 'dots' },
  ];
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  await expect(el).to.be.accessible();
});

it('adds a choropleth source + fill layer, and re-applies the color expression on update', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });

  el.choropleth = choropleth('demo-choropleth', [
    [0, '#000000'],
    [10, '#ffffff'],
  ]);
  await el.updateComplete;
  await waitUntil(() => el.map!.getLayer('demo-choropleth-fill') != null, 'layer never added', {
    timeout: 2000,
  });

  expect(el.map!.getSource('demo-choropleth') != null).to.be.true;
  expect(el.map!.getPaintProperty('demo-choropleth-fill', 'fill-color')).to.deep.equal([
    'interpolate',
    ['linear'],
    ['get', 'value'],
    0,
    '#000000',
    10,
    '#ffffff',
  ]);

  // Same sourceId, different stops — the fill-color expression must be re-applied,
  // not just the underlying GeoJSON data.
  el.choropleth = choropleth('demo-choropleth', [
    [0, '#111111'],
    [10, '#eeeeee'],
  ]);
  await el.updateComplete;
  await waitUntil(
    () => {
      const expr = el.map!.getPaintProperty('demo-choropleth-fill', 'fill-color') as unknown[];
      return expr[4] === '#111111';
    },
    'fill-color expression never updated',
    { timeout: 2000 },
  );

  expect(el.map!.getPaintProperty('demo-choropleth-fill', 'fill-color')).to.deep.equal([
    'interpolate',
    ['linear'],
    ['get', 'value'],
    0,
    '#111111',
    10,
    '#eeeeee',
  ]);
});

it('updates fill opacity when existing choropleth and data layers are reused', async () => {
  const { wrapper, el } = await connectedMapWithoutMaplibre('--lr-map-choropleth-fill-opacity: 0.42');
  try {
    const paintCalls: Array<{ layerId: string; name: string; value: unknown }> = [];
    const fakeSource = { setData(): void {} };
    const sources = new Map<string, typeof fakeSource>([
      ['regions', fakeSource],
      ['lr-data-layer-0', fakeSource],
    ]);
    const layers = new Set([
      'regions-fill',
      'lr-data-layer-0-fill',
      'lr-data-layer-0-line',
      'lr-data-layer-0-circle',
    ]);
    const fakeMap = {
      getSource(sourceId: string): typeof fakeSource | undefined {
        return sources.get(sourceId);
      },
      getLayer(layerId: string): object | undefined {
        return layers.has(layerId) ? {} : undefined;
      },
      setPaintProperty(layerId: string, name: string, value: unknown): void {
        paintCalls.push({ layerId, name, value });
      },
      remove(): void {},
    };
    const privateMap = el['session'] as unknown as {
      map?: unknown; styleLoaded: boolean;
      layers: { sourceIds: Map<string, string>; applyDataLayers(): void; };
      fill: { sourceId?: string; fillLayerId?: string; applyChoropleth(): void; };
    };
    privateMap.map = fakeMap;
    privateMap.fill.sourceId = 'regions';
    privateMap.fill.fillLayerId = 'regions-fill';
    privateMap.layers.sourceIds = new Map([['zones', 'lr-data-layer-0']]);
    el.choropleth = choropleth('regions', [[0, '#000000'], [10, '#ffffff']]);
    el.dataLayers = [{
      sourceId: 'zones',
      geojson: { type: 'FeatureCollection', features: [] },
    }];
    await el.updateComplete;

    privateMap.styleLoaded = true;
    privateMap.fill.applyChoropleth();
    privateMap.layers.applyDataLayers();

    expect(
      paintCalls.find((call) => call.layerId === 'regions-fill' && call.name === 'fill-opacity')?.value,
    ).to.equal(0.42);
    expect(
      paintCalls.find((call) => call.layerId === 'lr-data-layer-0-fill' && call.name === 'fill-opacity')
        ?.value,
    ).to.equal(0.42);
    expect(privateMap.map === fakeMap).to.equal(true);
    expect(sources.get('regions') === fakeSource).to.equal(true);
    expect(sources.get('lr-data-layer-0') === fakeSource).to.equal(true);
    expect(layers.size).to.equal(4);
  } finally {
    wrapper.remove();
  }
});

it('shows the label of a hidden entry in the gray of its disabled button under forced colors', async () => {
  const el = await interactiveLegendMap([{ color: '#f00', label: 'Home', pattern: 'solid', value: 'home' }]);
  el.hiddenCategories = ['home'];
  el.setAttribute('disabled', '');
  await waitUntil(() => el.shadowRoot!.querySelector('[part~="legend-toggle-hidden"]:disabled'), 'the entry is hidden and disabled');
  const button = el.shadowRoot!.querySelector('[part~="legend-toggle-hidden"]')!;
  const label = button.querySelector(':scope > span:last-child')!;
  try {
    await setForcedColors('active');
    if (!matchMedia('(forced-colors: active)').matches) return;
    expect(getComputedStyle(label).color).to.equal(getComputedStyle(button).color);
    expect(getComputedStyle(button).color).to.not.equal(getComputedStyle(el).color);
  } finally {
    await setForcedColors('none');
  }
});
