import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraAppRail } from './app-rail.class.js';
import '../../lr-app-rail.js';

// Deterministic matchMedia stand-in, so the rail's mode never depends on the test viewport.
let originalMatchMedia: typeof window.matchMedia;
beforeEach(() => {
  originalMatchMedia = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia;
});
afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

function setMobile(rail: LyraAppRail, matches: boolean): void {
  (rail as unknown as { onMobileChange(event: { matches: boolean }): void }).onMobileChange({ matches });
}

function toggleOf(rail: LyraAppRail): HTMLButtonElement {
  return rail.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!;
}

function shadowActive(rail: LyraAppRail): string {
  const active = rail.shadowRoot!.activeElement;
  return active ? active.getAttribute('part') ?? active.localName : document.activeElement?.localName ?? 'null';
}

async function mobileRail(withoutClose: boolean, withoutToggle = false): Promise<LyraAppRail> {
  const rail = await fixture<LyraAppRail>(html`<lr-app-rail
    ?without-close=${withoutClose} ?without-toggle=${withoutToggle}
    style="--lr-transition-base:0ms"><button id="item">Inbox</button></lr-app-rail>`);
  setMobile(rail, true);
  await rail.updateComplete;
  return rail;
}

it('defaults withoutClose to false, reflects without-close, and never reflects deprecated without-close-button', async () => {
  const rail = await fixture<LyraAppRail>(html`<lr-app-rail></lr-app-rail>`);
  expect(rail.withoutClose).to.equal(false);
  expect(rail.withoutCloseButton).to.equal(false);
  expect(rail.hasAttribute('without-close')).to.equal(false);
  expect(rail.hasAttribute('without-close-button')).to.equal(false);
  rail.withoutClose = true;
  await rail.updateComplete;
  expect(rail.hasAttribute('without-close')).to.equal(true);
  expect(rail.hasAttribute('without-close-button')).to.equal(false);
  expect(rail.withoutCloseButton).to.equal(true);
});

it('keeps deprecated without-close-button synced with without-close without reflection and warns once in dev', async () => {
  const warnings = await captureDeprecationWarnings(
    [{ tag: 'lr-app-rail', kind: 'property', name: 'withoutCloseButton' }],
    async () => {
      const authored = await fixture<LyraAppRail>(html`<lr-app-rail without-close-button style="--lr-transition-base:0ms"><button id="item">Inbox</button></lr-app-rail>`);
      setMobile(authored, true);
      authored.open = true;
      await authored.updateComplete;
      expect(authored.withoutClose).to.equal(true);
      expect(authored.withoutCloseButton).to.equal(true);
      expect(authored.hasAttribute('without-close')).to.equal(true);
      expect(getComputedStyle(toggleOf(authored)).display).to.equal('none');

      authored.removeAttribute('without-close-button');
      await authored.updateComplete;
      expect(authored.withoutClose).to.equal(false);
      expect(authored.hasAttribute('without-close')).to.equal(false);
      expect(getComputedStyle(toggleOf(authored)).display).to.not.equal('none');

      const rail = await mobileRail(false);
      rail.open = true;
      await rail.updateComplete;
      rail.withoutCloseButton = true;
      await rail.updateComplete;
      expect(rail.withoutClose).to.equal(true);
      expect(rail.hasAttribute('without-close')).to.equal(true);
      expect(rail.hasAttribute('without-close-button')).to.equal(false);
      expect(getComputedStyle(toggleOf(rail)).display).to.equal('none');

      rail.withoutCloseButton = false;
      await rail.updateComplete;
      expect(rail.withoutClose).to.equal(false);
      expect(rail.hasAttribute('without-close')).to.equal(false);
      expect(getComputedStyle(toggleOf(rail)).display).to.not.equal('none');
    },
  );
  expect(warnings.map((warning) => warning.key)).to.deep.equal([
    'lyra-deprecated:lr-app-rail:property:withoutCloseButton',
  ]);
});

it('keeps the in-panel close control when without-close is unset', async () => {
  const rail = await mobileRail(false);
  rail.open = true;
  await rail.updateComplete;
  const toggle = toggleOf(rail);
  expect(toggle.parentElement?.getAttribute('part')).to.equal('panel');
  expect(getComputedStyle(toggle).display).to.not.equal('none');
});

it('hides only the open-state close control while mobile', async () => {
  const rail = await mobileRail(true);
  const toggle = toggleOf(rail);
  expect(getComputedStyle(toggle).display, 'closed toggle stays').to.not.equal('none');
  rail.open = true;
  await rail.updateComplete;
  expect(toggle.parentElement?.getAttribute('part')).to.equal('panel');
  expect(getComputedStyle(toggle).display, 'open close control hidden').to.equal('none');
  rail.open = false;
  await rail.updateComplete;
  expect(getComputedStyle(toggle).display, 'closed toggle returns').to.not.equal('none');
});

it('also hides the open-state close control when without-toggle is set', async () => {
  const rail = await mobileRail(true, true);
  rail.open = true;
  await rail.updateComplete;
  expect(getComputedStyle(toggleOf(rail)).display).to.equal('none');
});

it('has no effect outside mobile mode', async () => {
  const rail = await fixture<LyraAppRail>(html`<lr-app-rail without-close><button>Inbox</button></lr-app-rail>`);
  expect(rail.mode).to.equal('full');
  expect(getComputedStyle(toggleOf(rail)).display).to.equal('none');
  expect(rail.shadowRoot!.querySelector('[part="base"]')).to.not.equal(null);
});

it('still closes on Escape and returns focus to the built-in toggle', async () => {
  const rail = await mobileRail(true);
  const toggle = toggleOf(rail);
  await focusByKeyboard(toggle);
  await sendKeys({ press: 'Enter' });
  await waitUntil(() => rail.open, 'the toggle opens the overlay');
  await rail.updateComplete;
  expect(getComputedStyle(toggle).display).to.equal('none');
  expect(shadowActive(rail) === 'toggle', 'focus moves off the hidden close control').to.equal(false);
  await sendKeys({ press: 'Escape' });
  await waitUntil(() => !rail.open, 'Escape closes the overlay');
  await waitUntil(() => rail.shadowRoot!.activeElement === toggle, `focus returns to the toggle, got ${shadowActive(rail)}`);
});

it('closes through the application setting open to false', async () => {
  const rail = await mobileRail(true);
  rail.open = true;
  await rail.updateComplete;
  rail.open = false;
  await rail.updateComplete;
  expect(rail.open).to.equal(false);
  expect(getComputedStyle(toggleOf(rail)).display).to.not.equal('none');
});

it('passes axe while open without the close control', async () => {
  const rail = await mobileRail(true);
  rail.open = true;
  await rail.updateComplete;
  await expect(rail).to.be.accessible();
});

for (const property of ['withoutClose', 'withoutCloseButton'] as const) {
  it(`shows the close control again after ${property} = false while the old attribute is still present`, async () => {
    await captureDeprecationWarnings([{ tag: 'lr-app-rail', kind: 'property', name: 'withoutCloseButton' }], async () => {
      const rail = await fixture<LyraAppRail>(html`<lr-app-rail without-close-button style="--lr-transition-base:0ms"><button>Inbox</button></lr-app-rail>`);
      setMobile(rail, true);
      rail.open = true;
      await rail.updateComplete;
      expect(getComputedStyle(toggleOf(rail)).display).to.equal('none');
      rail[property] = false;
      await rail.updateComplete;
      expect(rail.withoutClose).to.equal(false);
      expect(rail.hasAttribute('without-close-button')).to.equal(true);
      expect(getComputedStyle(toggleOf(rail)).display).to.equal('flex');
    });
  });
}
