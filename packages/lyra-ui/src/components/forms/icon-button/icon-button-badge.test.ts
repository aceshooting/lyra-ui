import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { accessibleName } from '../../../../test/accessible-name.js';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import '../../../translations/ar/forms.js';
import '../../lr-icon-button.js';
import type { LyraIconButton } from './icon-button.class.js';

const indicator = (el: LyraIconButton) => el.shadowRoot!.querySelector<HTMLElement>('[part="badge"]');
const control = (el: LyraIconButton) => el.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;

it('shows a positive badge, caps its display and names the button with the exact count', async () => {
  const el = await fixture<LyraIconButton>(html`<lr-icon-button icon="check" label="Cart"></lr-icon-button>`);
  await expect(el).to.be.accessible();
  expect(indicator(el) === null).to.equal(true);
  expect(accessibleName(control(el))).to.equal('Cart');
  el.badge = 100;
  await el.updateComplete;
  expect(indicator(el)?.textContent).to.equal('99+');
  expect(accessibleName(control(el))).to.equal('Cart 100');
  el.badgeMax = 0;
  await el.updateComplete;
  expect(indicator(el)?.textContent).to.equal('99+');
  el.setAttribute('badge', '');
  await el.updateComplete;
  expect(indicator(el) === null).to.equal(true);
  for (const value of [-1, NaN, Infinity, 0]) {
    el.badge = value;
    await el.updateComplete;
    expect(indicator(el) === null).to.equal(true);
    expect(accessibleName(control(el))).to.equal('Cart');
  }
});

it('formats RTL counts and overflow overrides on a link while preserving a slotted name', async () => {
  const el = await fixture<LyraIconButton>(html`<lr-icon-button href="/messages" lang="ar" dir="rtl"
    badge="12" badge-max="9" .strings=${{ iconButtonBadgeOverflow: 'over {max}' }}>Messages</lr-icon-button>`);
  await expect(el).to.be.accessible();
  expect(control(el).localName).to.equal('a');
  const format = new Intl.NumberFormat('ar');
  expect(indicator(el)?.textContent).to.equal('over ' + format.format(9));
  expect(accessibleName(control(el))).to.equal('Messages ' + format.format(12));
  const rect = control(el).getBoundingClientRect();
  expect(indicator(el)!.getBoundingClientRect().left).to.be.at.most(rect.left);
  el.badge = 9;
  await el.updateComplete;
  expect(indicator(el)?.textContent).to.equal(format.format(9));
});

it('keeps the host labelling relationship ahead of the count as its target changes', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div><span id="cart-name">My cart</span>
    <lr-icon-button label="Items" aria-labelledby="cart-name" badge="3"></lr-icon-button></div>`);
  const el = wrapper.querySelector('lr-icon-button')!;
  const target = control(el) as HTMLElement & { ariaLabelledByElements?: readonly Element[] };
  if ('ariaLabelledByElements' in target) {
    expect(target.ariaLabelledByElements?.map(node => node.textContent)).to.deep.equal(['My cart', '3']);
    wrapper.querySelector('span')!.remove();
    await waitUntil(() => target.getAttribute('aria-labelledby') === 'badge-name badge-count');
  }
  el.badge = 0;
  await el.updateComplete;
  expect(target.getAttribute('aria-label')).to.equal('Items');
});

it('restarts attention only for count updates and respects reduced motion', async () => {
  const el = await fixture<LyraIconButton>(html`<lr-icon-button label="Cart" badge="2" badge-attention></lr-icon-button>`);
  expect(getComputedStyle(indicator(el)!).animationName).to.equal('none');
  try {
    await setReducedMotion('no-preference');
    el.badge = 3;
    await el.updateComplete;
    const updated = indicator(el)!;
    expect(getComputedStyle(updated).animationName).to.equal('lr-icon-button-badge-pulse');
    el.label = 'Basket';
    await el.updateComplete;
    expect(indicator(el) === updated).to.equal(true);
    el.badge = 4;
    await el.updateComplete;
    expect(indicator(el) === updated).to.equal(false);
    await setReducedMotion('reduce');
    expect(getComputedStyle(indicator(el)!).animationName).to.equal('none');
    el.badgeAttention = false;
    await el.updateComplete;
    await setReducedMotion('no-preference');
    expect(getComputedStyle(indicator(el)!).animationName).to.equal('none');
  } finally { await setReducedMotion('no-preference'); }
});

it('ends the attention pulse when it finishes or the host moves, so it never replays', async () => {
  const el = await fixture<LyraIconButton>(html`<lr-icon-button label="Cart" badge="2" badge-attention></lr-icon-button>`);
  el.badge = 3;
  await el.updateComplete;
  expect(indicator(el)!.hasAttribute('data-pulse')).to.equal(true);
  indicator(el)!.dispatchEvent(new AnimationEvent('animationend', { animationName: 'lr-icon-button-badge-pulse' }));
  await el.updateComplete;
  expect(indicator(el)!.hasAttribute('data-pulse')).to.equal(false);
  el.badge = 4;
  await el.updateComplete;
  expect(indicator(el)!.hasAttribute('data-pulse')).to.equal(true);
  const parent = el.parentNode!;
  el.remove();
  parent.append(el);
  await el.updateComplete;
  expect(indicator(el)!.hasAttribute('data-pulse')).to.equal(false);
});

it('edges the count indicator under forced colors', async function () {
  const el = await fixture<LyraIconButton>(html`<lr-icon-button label="Cart" badge="2"></lr-icon-button>`);
  expect(getComputedStyle(indicator(el)!).borderTopStyle).to.equal('none');
  try {
    await setForcedColors('active');
  } catch {
    this.skip();
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) this.skip();
    expect(getComputedStyle(indicator(el)!).borderTopStyle).to.equal('solid');
  } finally { await setForcedColors('none'); }
});

it('isolates the overflow count badge while preserving RTL corner placement', async () => {
  const el = await fixture<LyraIconButton>(html`
    <lr-icon-button dir="rtl" lang="ar" icon="check" label="الإشعارات" badge="120"></lr-icon-button>
  `);
  await el.updateComplete;
  const badge = indicator(el)!;
  expect(getComputedStyle(badge).unicodeBidi).to.equal('isolate');
  expect(badge.getBoundingClientRect().left).to.be.at.most(control(el).getBoundingClientRect().left);
  const isolated = badge.querySelector('bdi')!;
  expect(isolated.getAttribute('dir')).to.equal('auto');
  expect(getComputedStyle(isolated).direction).to.equal('ltr');
});
