import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';
import '../../lr-tab-group.js';
import type { LyraTabGroup } from './tab-group.class.js';

const routes = () => html`<lr-tab panel="one" href="#one">One</lr-tab>
  <lr-tab panel="two" href="#two">Two</lr-tab>
  <lr-tab panel="disabled" href="#three" disabled>Disabled</lr-tab>
  <lr-tab panel="hidden" href="#four" hidden>Hidden</lr-tab>`;

it('offers native links in a named landmark, with focus independent of the current route', async () => {
  const group = await fixture<LyraTabGroup>(html`<lr-tab-group without-panels aria-label="Sections" dir="rtl">${routes()}</lr-tab-group>`);
  const root = group.shadowRoot!;
  const nav = root.querySelector('[role="navigation"]')!;
  expect(nav.getAttribute('aria-label')).to.equal('Sections');
  expect(root.querySelectorAll('[role="tab"], [role="tabpanel"], [part="body"], [aria-controls], [aria-selected], [aria-orientation]').length).to.equal(0);
  const links = Array.from(nav.querySelectorAll('a'));
  expect(links.map(link => [link.getAttribute('href'), link.tabIndex])).to.deep.equal([['#one', 0], ['#two', 0]]);
  expect(links[0]!.getAttribute('aria-current')).to.equal('page');
  expect(nav.querySelector<HTMLButtonElement>('[data-slot="disabled"]')!.disabled).to.equal(true);
  await focusByKeyboard(links[0]!);
  const key = (element: HTMLElement, value: string) => element.dispatchEvent(new KeyboardEvent('keydown', { key: value, cancelable: true, bubbles: true }));
  expect(key(links[0]!, 'ArrowLeft')).to.equal(false);
  expect(root.activeElement === links[1]).to.equal(true);
  expect(group.active).to.equal('one');
  expect(key(links[1]!, ' ')).to.equal(true);
  expect(key(links[1]!, 'Enter')).to.equal(true);
  // Block the test document's hash navigation after the component has processed the gesture.
  group.addEventListener('click', event => event.preventDefault());
  links[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, ctrlKey: true }));
  expect(group.active).to.equal('one');
  group.addEventListener('lr-tab-group-select-request', event => event.preventDefault(), { once: true });
  links[1]!.click();
  expect(group.active).to.equal('one');
  links[1]!.click();
  await group.updateComplete;
  expect(links[1]!.getAttribute('aria-current')).to.equal('page');
  expect(links[0]!.hasAttribute('aria-current')).to.equal(false);
});

it('restores tab roles and the original panel contents when without-panels is removed', async () => {
  const group = await fixture<LyraTabGroup>(html`<lr-tab-group>${routes()}
    <lr-tab-panel name="one"><input value="Original"></lr-tab-panel></lr-tab-group>`);
  const root = group.shadowRoot!;
  const input = group.querySelector('input')!;
  expect(root.querySelectorAll('[role="tablist"]').length).to.equal(1);
  input.value = 'Edited';
  await focusByKeyboard(input);
  group.withoutPanels = true;
  await group.updateComplete;
  expect(root.querySelectorAll('[part="body"]').length).to.equal(0);
  expect(root.activeElement?.getAttribute('data-slot')).to.equal('one');
  group.removeAttribute('without-panels');
  await group.updateComplete;
  const tab = root.querySelector('[role="tab"][aria-selected="true"]')!;
  expect(tab.getAttribute('aria-controls')).to.equal(root.querySelector('[role="tabpanel"]:not([hidden])')!.id);
  expect(group.querySelector('input')!.value).to.equal('Edited');
});

it('reflects canonical without-panels without stamping no-panels and keeps deprecated no-panels synced with one warning', async () => {
  const usage = [{ tag: 'lr-tab-group', kind: 'property', name: 'noPanels' }] as const;
  const canonicalWarnings = await captureDeprecationWarnings(usage, async () => {
    const group = await fixture<LyraTabGroup>(html`<lr-tab-group aria-label="Sections">${routes()}
      <lr-tab-panel name="one">Panel one</lr-tab-panel></lr-tab-group>`);
    expect([
      group.withoutPanels,
      group.noPanels,
      group.hasAttribute('without-panels'),
      group.hasAttribute('no-panels'),
    ]).to.deep.equal([false, false, false, false]);
    expect(group.shadowRoot!.querySelectorAll('[part="body"]').length).to.equal(1);

    group.withoutPanels = true;
    await group.updateComplete;
    expect([
      group.withoutPanels,
      group.noPanels,
      group.hasAttribute('without-panels'),
      group.hasAttribute('no-panels'),
    ]).to.deep.equal([true, true, true, false]);
    expect(group.shadowRoot!.querySelectorAll('[part="body"]').length).to.equal(0);
    expect(group.shadowRoot!.querySelectorAll('[role="navigation"]').length).to.equal(1);

    group.withoutPanels = false;
    await group.updateComplete;
    expect([
      group.withoutPanels,
      group.noPanels,
      group.hasAttribute('without-panels'),
      group.hasAttribute('no-panels'),
    ]).to.deep.equal([false, false, false, false]);
    expect(group.shadowRoot!.querySelectorAll('[part="body"]').length).to.equal(1);
  });
  expect(canonicalWarnings.length).to.equal(0);

  const aliasWarnings = await captureDeprecationWarnings(usage, async () => {
    const legacy = await fixture<LyraTabGroup>(html`<lr-tab-group no-panels aria-label="Sections">${routes()}
      <lr-tab-panel name="one">Panel one</lr-tab-panel></lr-tab-group>`);
    expect([legacy.withoutPanels, legacy.noPanels, legacy.hasAttribute('without-panels')]).to.deep.equal([
      true, true, true,
    ]);
    expect(legacy.shadowRoot!.querySelectorAll('[part="body"]').length).to.equal(0);
    const panel = legacy.querySelector('lr-tab-panel')!;
    expect(panel.getClientRects().length).to.equal(0);
    legacy.withoutPanels = false;
    await legacy.updateComplete;
    expect(legacy.hasAttribute('no-panels')).to.equal(true);
    expect(panel.getClientRects().length).to.be.greaterThan(0);
    legacy.withoutPanels = true;
    await legacy.updateComplete;
    legacy.removeAttribute('no-panels');
    await legacy.updateComplete;
    expect([legacy.withoutPanels, legacy.noPanels, legacy.hasAttribute('without-panels')]).to.deep.equal([
      false, false, false,
    ]);
    expect(legacy.shadowRoot!.querySelectorAll('[part="body"]').length).to.equal(1);

    legacy.noPanels = true;
    await legacy.updateComplete;
    expect([
      legacy.withoutPanels,
      legacy.noPanels,
      legacy.hasAttribute('without-panels'),
      legacy.hasAttribute('no-panels'),
    ]).to.deep.equal([true, true, true, false]);
    expect(legacy.shadowRoot!.querySelectorAll('[part="body"]').length).to.equal(0);
  });
  expect(aliasWarnings.length).to.equal(1);
  expect(aliasWarnings[0]!.message).to.contain('without-panels');
});

it('moves native navigation into the narrow drawer without introducing panel id references', async () => {
  const group = await fixture<LyraTabGroup>(html`<lr-tab-group without-panels overflow="drawer" style="inline-size:20rem">
    ${routes()}</lr-tab-group>`);
  const root = group.shadowRoot!;
  await waitUntil(() => typeof root.querySelector('lr-drawer')?.show === 'function');
  const drawer = root.querySelector('lr-drawer')!;
  root.querySelector<HTMLButtonElement>('[data-drawer-trigger]')!.click();
  await waitUntil(() => drawer.open);
  const link = drawer.querySelector<HTMLAnchorElement>('[role="navigation"] a[href="#two"]')!;
  expect(link.tabIndex).to.equal(0);
  group.addEventListener('click', event => event.preventDefault());
  link.click();
  await waitUntil(() => !drawer.open && link.getAttribute('aria-current') === 'page');
  expect(root.querySelectorAll('[part="tab"][aria-controls], [part="body"]').length).to.equal(0);
});

it('uses a menu button and route menuitems when navigation links overflow', async () => {
  const group = await fixture<LyraTabGroup>(html`<lr-tab-group without-panels overflow="menu" active="two" style="inline-size:60px">
    ${routes()}</lr-tab-group>`);
  const root = group.shadowRoot!;
  const trigger = root.querySelector<HTMLButtonElement>('[part="overflow-trigger"]')!;
  await waitUntil(() => !trigger.hidden);
  expect(trigger.getAttribute('role')).to.equal(null);
  expect(trigger.tabIndex).to.equal(0);
  expect(trigger.hasAttribute('aria-controls')).to.equal(false);
  trigger.click();
  await waitUntil(() => !!root.querySelector('[role="menuitem"][aria-current="page"]'));
  const current = root.querySelector<HTMLAnchorElement>('[role="menuitem"][aria-current="page"]')!;
  expect(current.getAttribute('href')).to.equal('#two');
  expect(current.hasAttribute('aria-checked')).to.equal(false);
  expect(root.querySelectorAll('[role="tab"], [role="menuitemradio"]').length).to.equal(0);
});
