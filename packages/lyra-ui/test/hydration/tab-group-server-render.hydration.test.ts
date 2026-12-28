import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { enterForcedColors, setForcedColors } from '../wtr-media.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import type { LyraTabGroup } from '../../src/components/lr-tab-group.js';

const tabs = html`<lr-tab panel="a" href="#a">First</lr-tab><lr-tab panel="b" href="#b">Second</lr-tab>`;
const panels = html`<lr-tab-panel id="a" name="a">Panel A</lr-tab-panel><lr-tab-panel id="b" name="b">Panel B</lr-tab-panel>`;
const fallback = html`<lr-tab-group static-fallback active="b" aria-label="Prices">${tabs}${panels}</lr-tab-group>`;
const replaced = { allowReplacedServerNodes: 'the group renders its tab controls in place of the served links' };

const active = (root: ParentNode): string[] =>
  [...root.querySelectorAll('lr-tab[active], lr-tab-panel[active]')].map((node) => `${node.localName} ${node.getAttribute('panel') ?? node.getAttribute('name')}`);
const visible = (root: ParentNode): (string | null)[] =>
  [...root.querySelectorAll('lr-tab-panel')].filter((panel) => panel.getBoundingClientRect().height > 0).map((panel) => panel.getAttribute('name'));

for (const [name, template, shown] of [
  ['the key of the group', html`<lr-tab-group active="b">${tabs}${panels}</lr-tab-group>`, 'b'],
  ['the key of the group over child attributes', html`<lr-tab-group active="b"><lr-tab panel="a" active>A</lr-tab><lr-tab panel="b">B</lr-tab><lr-tab-panel name="a" active>A</lr-tab-panel><lr-tab-panel name="b">B</lr-tab-panel></lr-tab-group>`, 'b'],
  ['an active tab', html`<lr-tab-group><lr-tab panel="a">A</lr-tab><lr-tab panel="b" active>B</lr-tab>${panels}</lr-tab-group>`, 'b'],
  ['the first tab', html`<lr-tab-group>${tabs}${panels}</lr-tab-group>`, 'a'],
  ['the first enabled tab', html`<lr-tab-group><lr-tab panel="a" disabled>A</lr-tab><lr-tab panel="b">B</lr-tab>${panels}</lr-tab-group>`, 'b'],
  ['the first enabled tab when the key names a disabled one', html`<lr-tab-group active="a"><lr-tab panel="a" disabled>A</lr-tab><lr-tab panel="b">B</lr-tab>${panels}</lr-tab-group>`, 'b'],
  ['the first enabled tab when the active one is inert', html`<lr-tab-group><lr-tab panel="a" active inert>A</lr-tab><lr-tab panel="b">B</lr-tab>${panels}</lr-tab-group>`, 'b'],
  ['the first tab when no tab has the key', html`<lr-tab-group active="missing">${tabs}${panels}</lr-tab-group>`, 'a'],
  ['the first tab when a second tab of one panel is active', html`<lr-tab-group>${tabs}<lr-tab panel="b" active>Again</lr-tab>${panels}</lr-tab-group>`, 'a'],
  ['the first of two panels with one name', html`<lr-tab-group active="b">${tabs}${panels}<lr-tab-panel name="b">Again</lr-tab-panel></lr-tab-group>`, 'b'],
  ['interleaved pairs and the key of the group', html`<lr-tab-group active="b"><lr-tab panel="a">A</lr-tab><lr-tab-panel name="a">A</lr-tab-panel><lr-tab panel="b">B</lr-tab><lr-tab-panel name="b">B</lr-tab-panel></lr-tab-group>`, 'b'],
  ['interleaved pairs with their own attributes', html`<lr-tab-group><lr-tab panel="a">A</lr-tab><lr-tab-panel name="a">A</lr-tab-panel><lr-tab panel="b" active>B</lr-tab><lr-tab-panel name="b" active>B</lr-tab-panel></lr-tab-group>`, 'b'],
  ['its own tabs and panels, not those inside a card', html`<lr-tab-group active="b"><lr-tab panel="a">A</lr-tab><lr-card><lr-tab panel="b" disabled>Own</lr-tab></lr-card><lr-tab panel="b">B</lr-tab><lr-tab-panel name="a"><lr-card><lr-tab-panel name="b">Own</lr-tab-panel></lr-card></lr-tab-panel><lr-tab-panel name="b">B</lr-tab-panel></lr-tab-group>`, 'b'],
] as [string, TemplateResult, string][]) {
  it(`serves the panel that hydration keeps, from ${name}`, async () => {
    const served = await ssrStaticDocument(template);
    expect(visible(served)).to.deep.equal([shown]);
    expect(active(served).filter((name) => name.startsWith('lr-tab ') && name !== `lr-tab ${shown}`)).to.deep.equal([]);
    const group = await ssrFixture<LyraTabGroup>(template);
    expect(visible(group)).to.deep.equal([shown]);
    expect([...new Set(active(group))]).to.deep.equal([`lr-tab ${shown}`, `lr-tab-panel ${shown}`]);
  });
}

// The server gives children from nested templates the slot name of an element around their group.
for (const [name, template] of [
  ['nav', html`<lr-card><lr-tab-group slot="nav" static-fallback active="b">${tabs}${panels}</lr-tab-group></lr-card>`],
  ['nav, on an element around the group', html`<lr-card><div slot="nav"><lr-tab-group static-fallback active="b">${tabs}${panels}</lr-tab-group></div></lr-card>`],
  ['nav-start', html`<lr-card><lr-tab-group slot="nav-start" active="b">${tabs}${panels}</lr-tab-group></lr-card>`],
  ['nav-end, with static-fallback', html`<lr-card><lr-tab-group slot="nav-end" static-fallback active="b">${tabs}${panels}</lr-tab-group></lr-card>`],
] as [string, TemplateResult][]) {
  it(`serves the selection of a group in a slot of another component: ${name}`, async () => {
    expect(active(await ssrStaticDocument(template))).to.deep.equal(['lr-tab b', 'lr-tab-panel b']);
  });
}

it('serves no link and no navigation landmark without static-fallback', async () => {
  const group = (await ssrStaticDocument(html`<lr-tab-group active="b">${tabs}${panels}</lr-tab-group>`)).querySelector('lr-tab-group')!;
  expect(group.querySelector('lr-tab')!.shadowRoot!.querySelectorAll('a').length).to.equal(0);
  expect(group.querySelector('lr-tab')!.hasAttribute('slot')).to.equal(false);
  expect(group.shadowRoot!.querySelectorAll('[role="navigation"], [data-static], slot[name="nav"]').length).to.equal(0);
  expect(group.shadowRoot!.querySelectorAll('[role="tablist"]').length).to.equal(1);
});

it('serves safe links with static-fallback and hydrates them into the usual tabs', async () => {
  const served = await ssrStaticDocument(html`<lr-tab-group static-fallback active="b">${tabs}
    <lr-tab panel="c" href="javascript:alert(1)">Unsafe</lr-tab><lr-tab panel="d" href="#d" disabled>Off</lr-tab>${panels}</lr-tab-group>`);
  expect([...served.querySelectorAll('lr-tab')].map((tab) => tab.shadowRoot!.querySelector('a')!.getAttribute('href')))
    .to.deep.equal(['#a', '#b', null, null]);
  const look = (tab: Element): string => served.defaultView!.getComputedStyle(tab).cursor;
  expect([...served.querySelectorAll('lr-tab')].map(look)).to.deep.equal(['pointer', 'pointer', 'default', 'not-allowed']);
  expect(served.querySelectorAll('lr-tab')[2]!.getAttribute('href')).to.equal('');
  const strip = served.querySelector('lr-tab-group')!.shadowRoot!.querySelector('[part~="tablist"]')!;
  expect([strip.getAttribute('role'), strip.hasAttribute('aria-orientation')]).to.deep.equal(['navigation', false]);

  const group = await ssrFixture<LyraTabGroup>(fallback, replaced);
  expect(visible(group)).to.deep.equal(['b']);
  expect(group.querySelector('lr-tab')!.shadowRoot!.querySelectorAll('a').length).to.equal(0);
  expect([...group.shadowRoot!.querySelectorAll('[role="tablist"] > a[role="tab"]')].map((tab) => tab.getAttribute('aria-selected')))
    .to.deep.equal(['false', 'true']);
});

it('keeps the focus of a served link on its tab, silently and also beside a fragment', async () => {
  const url = location.href;
  const events: string[] = [];
  const group = await ssrFixture<LyraTabGroup>(fallback, {
    ...replaced,
    skipClientRenderComparison: 'the focus moves the selection in the hydrated group only',
    afterHydrate: (container) => {
      for (const type of ['lr-tab-hide', 'lr-tab-show']) container.addEventListener(type, () => events.push(type));
      location.hash = '#b';
      container.querySelector('lr-tab')!.shadowRoot!.querySelector('a')!.focus();
    },
  });
  history.replaceState(null, '', url);
  expect(events).to.deep.equal([]);
  const focused = group.shadowRoot!.activeElement;
  expect(focused?.getAttribute('role')).to.equal('tab');
  expect(focused?.textContent).to.contain('First');
  expect(group.active).to.equal('a');
});

/** The server output with the design tokens, as a page links them. */
async function servedPage(template: TemplateResult): Promise<Document> {
  const page = await ssrStaticDocument(template);
  const tokens = page.createElement('link');
  tokens.rel = 'stylesheet';
  tokens.href = new URL('../../src/styles/tokens-root.css', import.meta.url).href;
  const loaded = new Promise((resolve) => tokens.addEventListener('load', resolve, { once: true }));
  page.head.append(tokens);
  await loaded;
  await Promise.all(page.getAnimations().map((animation) => animation.finished));
  return page;
}

it('keeps the active served link and its focus visible in forced colors', async function () {
  if (!(await enterForcedColors())) this.skip();
  try {
    const page = await servedPage(fallback);
    const tab = page.querySelector('lr-tab[active]')!;
    const link = tab.shadowRoot!.querySelector('a')!;
    const style = (pseudo?: string) => page.defaultView!.getComputedStyle(pseudo ? link : tab, pseudo);
    const fill = style().backgroundColor;
    expect([style().outlineStyle, style().outlineColor === fill]).to.deep.equal(['solid', false]);
    link.focus();
    expect(link.matches(':focus-visible')).to.equal(true);
    expect([style('::after').outlineStyle, style('::after').outlineColor === fill]).to.deep.equal(['solid', false]);
  } finally {
    await setForcedColors('none');
  }
});

const anchors = (group: Element): number => [...group.querySelectorAll('lr-tab')].filter((tab) => tab.shadowRoot!.querySelector('a')).length;

for (const [name, fragment, group, expected] of [
  ['its active panel without static-fallback', '#b', html`<lr-tab-group active="a">${tabs}${panels}</lr-tab-group>`, 'a'],
  ['the panel of the fragment', '#b', html`<lr-tab-group static-fallback active="a">${tabs}${panels}</lr-tab-group>`, 'b'],
  ['the panel around the fragment', '#in', html`<lr-tab-group static-fallback active="a">${tabs}<lr-tab-panel name="a">A</lr-tab-panel><lr-tab-panel name="b">B<p id="in">In</p></lr-tab-panel></lr-tab-group>`, 'b'],
  ['its key when the tab of the fragment is disabled', '#c', html`<lr-tab-group static-fallback active="b">${tabs}<lr-tab panel="c" disabled>C</lr-tab>${panels}<lr-tab-panel id="c" name="c">C</lr-tab-panel></lr-tab-group>`, 'b'],
  ['its key when the panel of the fragment has no tab', '#c', html`<lr-tab-group static-fallback active="b">${tabs}${panels}<lr-tab-panel id="c" name="c">C</lr-tab-panel></lr-tab-group>`, 'b'],
] as [string, string, TemplateResult, string][]) {
  it(`starts on ${name}`, async () => {
    const url = location.href;
    try {
      const hydrated = await ssrFixture<LyraTabGroup>(group, {
        ...replaced,
        skipClientRenderComparison: 'the fragment names an element of the hydrated group only',
        afterHydrate: () => { location.hash = fragment; },
      });
      expect(hydrated.active).to.equal(expected);
      expect(visible(hydrated)).to.deep.equal([expected]);
    } finally {
      history.replaceState(null, '', url);
    }
  });
}

it('removes every served link, also of tabs the group leaves out', async () => {
  const group = await ssrFixture(html`<lr-tab-group static-fallback active="a">${tabs}<lr-tab panel="a" href="#x">Twice</lr-tab>
    <lr-tab></lr-tab><lr-tab hidden>Hidden</lr-tab>${panels}</lr-tab-group>`, replaced);
  expect(anchors(group)).to.equal(0);
});

it('does not go back to served links when its tabs are replaced later', async () => {
  const group = await ssrFixture<LyraTabGroup>(fallback, replaced);
  const strip = group.shadowRoot!.querySelector('[part~="tablist"]')!;
  const roles: (string | null)[] = [];
  const observer = new MutationObserver(() => roles.push(strip.getAttribute('role')));
  observer.observe(strip, { attributes: true, attributeFilter: ['role'] });
  for (const tab of group.querySelectorAll('lr-tab')) tab.remove();
  await waitUntil(() => !strip.querySelector('[role="tab"]'));
  group.insertAdjacentHTML('afterbegin', '<lr-tab panel="a">New</lr-tab>');
  // This render runs while the new tab still waits for its place.
  group.requestUpdate();
  await group.updateComplete;
  observer.disconnect();
  expect(roles).to.deep.equal([]);
  expect(group.active).to.equal('a');
});

for (const attributes of ['', 'overflow="menu"', 'overflow="wrap"', 'placement="bottom"', 'placement="start"', 'placement="end"']) {
  it(`serves links with the box and colours of the hydrated tabs, ${attributes || 'by default'}`, async () => {
    const [, name = 'overflow', value = 'scroll'] = /^(\w+)="(\w+)"/.exec(attributes) ?? [];
    const labels = html`<lr-tab panel="a" href="#a" ?closable=${attributes !== 'overflow="menu"'}>First section with a long label</lr-tab><lr-tab panel="b" href="#b">Second section with a long label</lr-tab>
      <lr-tab panel="c" disabled>Third section with a long label</lr-tab><lr-tab-panel name="b">B</lr-tab-panel>`;
    const template = html`<lr-tab-group static-fallback active="b" style="inline-size: 320px; font: 16px monospace"
      overflow=${name === 'overflow' ? value : 'scroll'} placement=${name === 'placement' ? value : 'top'}>${labels}</lr-tab-group>`;
    const look = (tab: Element): string => {
      const { width, height } = tab.getBoundingClientRect();
      const style = tab.ownerDocument.defaultView!.getComputedStyle(tab);
      const colours = [style.color, style.borderBlockColor, style.borderInlineColor, style.opacity];
      return [Math.round(width), Math.round(height), style.marginBlock, ...colours].join(' | ');
    };
    const page = await servedPage(template);
    const served = [...page.querySelectorAll('lr-tab')];
    const links = served.map((tab) => tab.shadowRoot!.querySelector('a')!);
    expect(links.map((link) => [link.getAttribute('aria-current'), link.getAttribute('aria-disabled')]))
      .to.deep.equal([[null, null], ['true', null], [null, 'true']]);
    const looks = served.map(look);
    const group = await ssrFixture<LyraTabGroup>(template, replaced);
    expect(looks).to.deep.equal([...group.shadowRoot!.querySelectorAll('[part="tab"]')].map(look));
    expect(looks[0]).not.to.equal(looks[1]);
  });
}
