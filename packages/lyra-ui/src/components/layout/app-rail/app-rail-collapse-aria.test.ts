import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-app-rail.js';
import { type LyraAppRail } from '../../lr-app-rail.js';
import { sendKeys } from '@web/test-runner-commands';
import { normalizeColor, fireMobileChange } from '../../../../test/app-rail-fixtures.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-app-rail', 'hide-toggle');

let originalMatchMedia: typeof window.matchMedia;

beforeEach(() => {
  originalMatchMedia = window.matchMedia;
  window.matchMedia = ((query: string) =>
    ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as MediaQueryList)) as typeof window.matchMedia;
});

expectLocaleFallback('ar-EG', ['navigation', 'toggleNavigation', 'resizeNavigation']);

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

// -- part swap / inert / aria semantics ------------------------------------

it('uses part="base" while inline and part="panel" while mobile -- never both', async () => {
  const el = (await fixture(
    html`<lr-app-rail><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  expect(
    el
      .shadowRoot!.querySelector('[part="base"], [part="panel"]')!
      .getAttribute("part")
  ).to.equal("base");

  fireMobileChange(el, true);
  await el.updateComplete;
  expect(
    el
      .shadowRoot!.querySelector('[part="base"], [part="panel"]')!
      .getAttribute("part")
  ).to.equal("panel");
});

it("marks the panel inert while mobile and closed, interactive once open", async () => {
  const el = (await fixture(
    html`<lr-app-rail><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  const nav = el.shadowRoot!.querySelector(
    '[part="base"], [part="panel"]'
  ) as HTMLElement;
  expect(nav.inert).to.be.true;

  el.open = true;
  await el.updateComplete;
  expect(nav.inert).to.be.false;
});

it("is never inert outside mobile mode", async () => {
  const el = (await fixture(
    html`<lr-app-rail><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  expect(
    (
      el.shadowRoot!.querySelector(
        '[part="base"], [part="panel"]'
      ) as HTMLElement
    ).inert
  ).to.be.false;
});

it("only sets dialog role/aria-modal while the mobile overlay is actually open", async () => {
  const el = (await fixture(
    html`<lr-app-rail><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  const nav = el.shadowRoot!.querySelector(
    '[part="base"], [part="panel"]'
  ) as HTMLElement;
  // A plain landmark role (not "dialog") while closed -- a literal <nav> tag
  // can't have its implicit role swapped for "dialog" without an
  // aria-allowed-role violation, so this is a <div role="navigation"> instead.
  expect(nav.getAttribute("role")).to.equal("navigation");
  expect(nav.hasAttribute("aria-modal")).to.be.false;

  el.open = true;
  await el.updateComplete;
  expect(nav.getAttribute("role")).to.equal("dialog");
  expect(nav.getAttribute("aria-modal")).to.equal("true");
});

// -- header/footer slot presence --------------------------------------------

it("hides the header/footer wrappers when nothing is slotted, shows them once slotted", async () => {
  const el = (await fixture(
    html`<lr-app-rail><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
  const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
  expect(header.hasAttribute("hidden")).to.be.true;
  expect(footer.hasAttribute("hidden")).to.be.true;

  const logo = document.createElement("span");
  logo.slot = "header";
  el.appendChild(logo);
  el.shadowRoot!.querySelector('slot[name="header"]')!.dispatchEvent(
    new Event("slotchange")
  );
  await waitUntil(() => !header.hasAttribute("hidden"), "the header wrapper shows once slotted");
});

it("renders the header wrapper visible on first paint when header content is present before upgrade", async () => {
  const el = (await fixture(
    html`<lr-app-rail
      ><span slot="header">Brand</span><button>a</button></lr-app-rail
    >`
  )) as LyraAppRail;
  const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
  expect(header.hasAttribute("hidden")).to.be.false;
});

// -- accessibility ------------------------------------------------------

it("is accessible in full mode, empty", async () => {
  const el = (await fixture(html`<lr-app-rail></lr-app-rail>`)) as LyraAppRail;
  await expect(el).to.be.accessible();
});

it("is accessible in full mode with header/nav/footer content", async () => {
  const el = (await fixture(html`
    <lr-app-rail>
      <span slot="header">Brand</span>
      <a href="/inbox" aria-label="Inbox">Inbox</a>
      <a href="/settings" aria-label="Settings">Settings</a>
      <span slot="footer">Account</span>
    </lr-app-rail>
  `)) as LyraAppRail;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it("is accessible with the mobile overlay open", async () => {
  const el = (await fixture(html`
    <lr-app-rail open>
      <span slot="header">Brand</span>
      <a href="/inbox" aria-label="Inbox">Inbox</a>
      <span slot="footer">Account</span>
    </lr-app-rail>
  `)) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

// -- external trigger ARIA (aria-expanded / aria-controls) ------------------
// The resolved external trigger has to announce the overlay's expanded state and what it
// controls; `lr-popover` is the reference for the same association.

function expectControls(trigger: HTMLElement, rail: LyraAppRail, panel: HTMLElement): void {
  const reflected = trigger as HTMLElement & { ariaControlsElements?: Element[] | null };
  if (Reflect.has(reflected, 'ariaControlsElements')) {
    expect(reflected.ariaControlsElements?.length ?? 0).to.equal(
      1,
      'external trigger should control exactly one element'
    );
    // A light-DOM trigger cannot hold a raw reference into another element's shadow tree: the
    // engine retargets it to the nearest public shadow host, which is what `<lr-popover>`'s own
    // trigger wiring documents. Either resolution proves the relationship reached the trigger.
    const controlled = reflected.ariaControlsElements?.[0] ?? null;
    expect(controlled === rail || controlled === panel).to.equal(
      true,
      'external trigger should control the rail surface'
    );
    return;
  }
  expect(trigger.getAttribute('aria-controls')).to.equal(panel.id);
}

it('gives a direct `trigger` reference aria-expanded and aria-controls in mobile mode', async () => {
  const external = document.createElement('button');
  document.body.appendChild(external);
  const el = (await fixture(
    html`<lr-app-rail without-toggle><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  el.trigger = external;
  fireMobileChange(el, true);
  await el.updateComplete;

  expect(external.getAttribute('aria-expanded')).to.equal('false');
  expectControls(external, el, el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement);

  el.open = true;
  await el.updateComplete;
  expect(external.getAttribute('aria-expanded')).to.equal('true');

  el.open = false;
  await el.updateComplete;
  expect(external.getAttribute('aria-expanded')).to.equal('false');
  external.remove();
});

it('gives a `for`-resolved trigger the same association', async () => {
  const external = document.createElement('button');
  external.id = 'rail-aria-for';
  document.body.appendChild(external);
  const el = (await fixture(
    html`<lr-app-rail without-toggle for="rail-aria-for"><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;

  expect(external.getAttribute('aria-expanded')).to.equal('false');
  expectControls(external, el, el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement);
  external.remove();
});

it('releases the external trigger ARIA when the rail leaves mobile mode', async () => {
  const external = document.createElement('button');
  document.body.appendChild(external);
  const el = (await fixture(
    html`<lr-app-rail without-toggle><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  el.trigger = external;
  fireMobileChange(el, true);
  await el.updateComplete;
  expect(external.getAttribute('aria-expanded')).to.equal('false');

  fireMobileChange(el, false);
  await el.updateComplete;
  expect(external.hasAttribute('aria-expanded')).to.equal(
    false,
    'a rail with no overlay to open leaves no stale disclosure state behind'
  );
  external.remove();
});

it('releases the external trigger ARIA when the rail disconnects', async () => {
  const external = document.createElement('button');
  document.body.appendChild(external);
  const el = (await fixture(
    html`<lr-app-rail without-toggle><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  el.trigger = external;
  fireMobileChange(el, true);
  await el.updateComplete;
  expect(external.getAttribute('aria-expanded')).to.equal('false');

  el.open = true;
  el.remove();
  expect(external.hasAttribute('aria-expanded')).to.equal(false);
  expect(external.hasAttribute('aria-controls')).to.equal(false);
  await el.updateComplete;
  expect(external.hasAttribute('aria-expanded')).to.equal(false);
  expect(external.hasAttribute('aria-controls')).to.equal(false);
  expect(external.ariaControlsElements?.length ?? 0).to.equal(0);
  external.remove();
});

// -- desktop collapse control ----------------------------------------------

it('renders no collapse toggle unless `collapsible` is set', async () => {
  const el = (await fixture(
    html`<lr-app-rail><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="collapse-toggle"]') === null).to.equal(true);
  expect(el.collapsible).to.equal(false);
});

it('flips preferredMode between full and icon-only from the collapse toggle', async () => {
  const el = (await fixture(
    html`<lr-app-rail collapsible><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector('[part="collapse-toggle"]') as HTMLButtonElement;
  expect(toggle.getAttribute('aria-expanded')).to.equal('true');

  toggle.click();
  await el.updateComplete;
  expect(el.preferredMode).to.equal('icon-only');
  expect(el.mode).to.equal('icon-only');
  const collapsed = el.shadowRoot!.querySelector('[part="collapse-toggle"]') as HTMLButtonElement;
  expect(collapsed.getAttribute('aria-expanded')).to.equal('false');

  collapsed.click();
  await el.updateComplete;
  expect(el.preferredMode).to.equal('full');
  expect(el.mode).to.equal('full');
});

it('points the collapse toggle at the nav list it re-presents, never at its own ancestor', async () => {
  const el = (await fixture(
    html`<lr-app-rail collapsible><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector('[part="collapse-toggle"]') as HTMLButtonElement;
  const controlled = toggle.getAttribute('aria-controls')!;
  const target = el.shadowRoot!.getElementById(controlled);
  // Ids, never the nodes themselves: a chai failure carrying a live DOM node hangs the whole file.
  expect(target === null).to.equal(false);
  expect(target!.getAttribute('part')).to.equal('nav');
  expect(target!.contains(toggle)).to.equal(false);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(controlled === base.id).to.equal(false);
});

it('persists the collapse preference through storage-key and persist="preferred-mode"', async () => {
  localStorage.removeItem('lr-app-rail:collapse-pref');
  const el = (await fixture(html`
    <lr-app-rail collapsible storage-key="collapse-pref" persist="preferred-mode">
      <button>a</button>
    </lr-app-rail>
  `)) as LyraAppRail;
  await el.updateComplete;
  el.toggleCollapse();
  await el.updateComplete;
  expect(el.preferredMode).to.equal('icon-only');
  expect(localStorage.getItem('lr-app-rail:collapse-pref')).to.contain('icon-only');

  const restored = (await fixture(html`
    <lr-app-rail collapsible storage-key="collapse-pref" persist="preferred-mode">
      <button>a</button>
    </lr-app-rail>
  `)) as LyraAppRail;
  await restored.updateComplete;
  expect(restored.mode).to.equal('icon-only');
  localStorage.removeItem('lr-app-rail:collapse-pref');
});

it('renders no collapse toggle in mobile mode and `toggleCollapse()` is inert there', async () => {
  const el = (await fixture(
    html`<lr-app-rail collapsible><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="collapse-toggle"]') === null).to.equal(true);

  el.toggleCollapse();
  await el.updateComplete;
  expect(el.preferredMode == null).to.equal(true);
  expect(el.mode).to.equal('mobile');
});

it('honors a strings override for the collapse toggle name', async () => {
  const el = (await fixture(html`
    <lr-app-rail
      collapsible
      .strings=${{ toggleNavigation: 'Basculer la navigation' }}
    >
      <button>a</button>
    </lr-app-rail>
  `)) as LyraAppRail;
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector('[part="collapse-toggle"]') as HTMLButtonElement;
  expect(toggle.getAttribute('aria-label')).to.equal('Basculer la navigation');

  el.toggleCollapse();
  await el.updateComplete;
  const collapsed = el.shadowRoot!.querySelector('[part="collapse-toggle"]') as HTMLButtonElement;
  expect(collapsed.getAttribute('aria-label')).to.equal('Basculer la navigation');
});

it('activates the collapse toggle from the keyboard when it holds focus', async () => {
  const el = (await fixture(
    html`<lr-app-rail collapsible><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector('[part="collapse-toggle"]') as HTMLButtonElement;
  toggle.focus();
  expect(el.shadowRoot!.activeElement === toggle).to.equal(true);
  // A real key press, and no programmatic .click(): a synthetic KeyboardEvent never produces a
  // native click, so a dispatch-then-click pair asserts nothing about the keyboard -- it would
  // still pass with this button replaced by a <div role="button"> carrying no key handler.
  await sendKeys({ press: 'Enter' });
  await waitUntil(
    () => el.mode === 'icon-only',
    'Enter on the focused collapse toggle collapses the rail'
  );
});

it('keeps the collapse toggle reachable and accessible in a populated rail', async () => {
  const el = (await fixture(html`
    <lr-app-rail collapsible>
      <span slot="header">Brand</span>
      <lr-app-rail-item href="/a">Alpha</lr-app-rail-item>
      <span slot="footer">Account</span>
    </lr-app-rail>
  `)) as LyraAppRail;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('points the collapse glyph the opposite way under dir="rtl"', async () => {
  // Every reading is captured as a string the moment it is taken: getComputedStyle() returns a
  // LIVE declaration, so holding one across the toggle below would silently re-read the new state.
  const glyphTransform = (el: LyraAppRail): string =>
    getComputedStyle(el.shadowRoot!.querySelector('[part="collapse-icon"]') as HTMLElement)
      .transform;
  const ltr = (await fixture(
    html`<lr-app-rail collapsible><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  const rtl = (await fixture(
    html`<lr-app-rail dir="rtl" collapsible><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  await ltr.updateComplete;
  await rtl.updateComplete;
  const ltrExpanded = glyphTransform(ltr);
  const rtlExpanded = glyphTransform(rtl);

  ltr.toggleCollapse();
  rtl.toggleCollapse();
  await ltr.updateComplete;
  await rtl.updateComplete;
  const ltrCollapsed = glyphTransform(ltr);
  const rtlCollapsed = glyphTransform(rtl);

  expect(ltrExpanded).to.not.equal(ltrCollapsed);
  expect(rtlExpanded).to.equal(ltrCollapsed);
  expect(rtlCollapsed).to.equal(ltrExpanded);
});

it('restores the external trigger ARIA after the rail reconnects at an unchanged mode', async () => {
  // The mobile query matches for the whole test, so the reconnect below lands on the mode the rail
  // already held -- setEffectiveMode() early-returns, no update is scheduled, and updated() (the
  // only other caller of syncExternalTriggerA11y) never runs. Nothing but connectedCallback's own
  // catch-up can bring the lease back, which is exactly the regression this guards.
  window.matchMedia = ((query: string) =>
    ({
      matches: query.includes('600px'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as MediaQueryList)) as typeof window.matchMedia;
  const external = document.createElement('button');
  document.body.appendChild(external);
  const el = (await fixture(
    html`<lr-app-rail without-toggle><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  el.trigger = external;
  await el.updateComplete;
  expect(el.mode).to.equal('mobile');
  expect(external.getAttribute('aria-expanded')).to.equal('false');

  const parent = el.parentElement!;
  el.remove();
  await el.updateComplete;
  expect(external.hasAttribute('aria-expanded')).to.equal(false);

  parent.appendChild(el);
  await el.updateComplete;
  expect(el.mode).to.equal('mobile');
  await waitUntil(
    () => external.getAttribute('aria-expanded') === 'false',
    'the reconnected rail re-acquires the external trigger lease on its own'
  );
  external.remove();
});

it('re-acquires the external trigger ARIA when a reconnect is followed by a breakpoint change', async () => {
  const external = document.createElement('button');
  document.body.appendChild(external);
  const el = (await fixture(
    html`<lr-app-rail without-toggle><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  el.trigger = external;
  fireMobileChange(el, true);
  await el.updateComplete;
  const parent = el.parentElement!;
  el.remove();
  await el.updateComplete;
  expect(external.hasAttribute('aria-expanded')).to.equal(false);

  // The default stub reports every query unmatched, so this reconnect genuinely leaves mobile
  // mode: the association must stay off until the rail is back in mobile.
  parent.appendChild(el);
  await el.updateComplete;
  expect(el.mode).to.equal('full');
  expect(external.hasAttribute('aria-expanded')).to.equal(false);
  fireMobileChange(el, true);
  await el.updateComplete;
  expect(external.getAttribute('aria-expanded')).to.equal('false');
  external.remove();
});

describe("app-rail canonical names and the retired hide-toggle attribute", () => {
  const resizer = (el: LyraAppRail) =>
    el.shadowRoot!.querySelector('[part="resizer"]') as HTMLElement;
  const base = (el: LyraAppRail) =>
    el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  it("keeps the mobile toggle visible when only hide-toggle is set", async () => {
    const hidden: string[] = [];
    for (let index = 0; index < 2; index += 1) {
      const el = (await fixture(html`<lr-app-rail hide-toggle></lr-app-rail>`)) as LyraAppRail;
      fireMobileChange(el, true);
      await el.updateComplete;
      await el.updateComplete;
      expect(el.withoutToggle).to.equal(false);
      expect(el.hasAttribute("without-toggle")).to.equal(false);
      hidden.push(getComputedStyle(el.shadowRoot!.querySelector('[part="toggle"]') as HTMLElement).display);
    }
    expect(hidden.every(display => display !== "none")).to.equal(true);
  });

  it("accepts CSS lengths on rail-width, min-rail-width and max-rail-width, resolved live", async () => {
    const el = (await fixture(html`
      <lr-app-rail force-mode="full" resizable rail-width="15rem" min-rail-width="12rem" max-rail-width="20rem"></lr-app-rail>
    `)) as LyraAppRail;
    await el.updateComplete;
    const rootSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    expect(el.railWidth).to.equal("15rem");
    expect(resizer(el).getAttribute("aria-valuemin")).to.equal(String(12 * rootSize));
    expect(resizer(el).getAttribute("aria-valuemax")).to.equal(String(20 * rootSize));
    expect(resizer(el).getAttribute("aria-valuenow")).to.equal(String(15 * rootSize));
    expect(base(el).style.getPropertyValue("inline-size")).to.equal(`${15 * rootSize}px`);
    const previous = document.documentElement.style.fontSize;
    try {
      document.documentElement.style.fontSize = "20px";
      el.requestUpdate();
      await el.updateComplete;
      expect(resizer(el).getAttribute("aria-valuenow")).to.equal("300");
    } finally {
      document.documentElement.style.fontSize = previous;
    }
  });

  it("parses a plain number on the width attributes as pixels", async () => {
    const el = (await fixture(html`<lr-app-rail resizable rail-width="240" min-rail-width="200"></lr-app-rail>`)) as LyraAppRail;
    expect(el.railWidth).to.equal(240);
    expect(el.minRailWidth).to.equal(200);
  });

  it("ignores hide-toggle attribute changes after the first render", async () => {
    const el = (await fixture(html`<lr-app-rail hide-toggle></lr-app-rail>`)) as LyraAppRail;
    await el.updateComplete;
    expect(el.hasAttribute("without-toggle")).to.equal(false);
    el.removeAttribute("hide-toggle");
    await el.updateComplete;
    expect(el.withoutToggle).to.equal(false);
    expect(el.hasAttribute("without-toggle")).to.equal(false);
    el.setAttribute("hide-toggle", "");
    await el.updateComplete;
    expect(el.withoutToggle).to.equal(false);
  });

  it("does not recolor the base and panel through the retired -background custom properties", async () => {
    const el = (await fixture(
      html`<lr-app-rail data-lr-surface="solid"
        open
        style="--lr-app-rail-background: rgb(10, 20, 30); --lr-app-rail-panel-background: rgb(40, 50, 60);"
        ><button>a</button></lr-app-rail
      >`
    )) as LyraAppRail;
    expect(normalizeColor(getComputedStyle(base(el)).backgroundColor)).to.not.equal("rgb(10, 20, 30)");
    el.style.setProperty("--lr-app-rail-bg", "rgb(1, 2, 3)");
    expect(normalizeColor(getComputedStyle(base(el)).backgroundColor), "the canonical name wins").to.equal("rgb(1, 2, 3)");
    fireMobileChange(el, true);
    await el.updateComplete;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
    expect(normalizeColor(getComputedStyle(panel).backgroundColor)).to.not.equal("rgb(40, 50, 60)");
  });

  it("reports the overlay state as expanded", async () => {
    const el = (await fixture(html`<lr-app-rail><button>a</button></lr-app-rail>`)) as LyraAppRail;
    fireMobileChange(el, true);
    await el.updateComplete;
    const details: string[] = [];
    el.addEventListener("lr-toggle", (event) => details.push(JSON.stringify((event as CustomEvent).detail)));
    const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement;
    toggle.click();
    await el.updateComplete;
    expect(details).to.deep.equal([JSON.stringify({ expanded: true })]);
    fireMobileChange(el, false);
    await el.updateComplete;
    expect(details.at(-1)).to.equal(JSON.stringify({ expanded: false }));
  });
});

it('themes the collapse control and stacks it beneath the brand in the icon rail', async () => {
  const rail = await fixture<LyraAppRail>(html`
    <lr-app-rail collapsible
      style="--lr-app-rail-collapse-toggle-size: 48px; --lr-app-rail-collapse-toggle-color: rgb(30, 40, 50);">
      <span slot="header">Brand</span>
    </lr-app-rail>
  `);
  const button = rail.shadowRoot!.querySelector<HTMLButtonElement>('[part="collapse-toggle"]')!;
  expect(getComputedStyle(button).inlineSize).to.equal('48px');
  expect(getComputedStyle(button).blockSize).to.equal('48px');
  expect(getComputedStyle(button).color).to.equal('rgb(30, 40, 50)');
  button.click();
  await rail.updateComplete;
  const brand = rail.querySelector('span')!.getBoundingClientRect();
  const control = button.getBoundingClientRect();
  expect(control.top).to.be.at.least(brand.bottom);
  expect(control.left + control.width / 2).to.be.closeTo(brand.left + brand.width / 2, 1);
});

it('lets the public collapse-icon part override the default chevron transform', async () => {
  const wrapper = await fixture(html`
    <div>
      <style>lr-app-rail::part(collapse-icon) { transform: none; }</style>
      <lr-app-rail collapsible><span slot="header">Brand</span></lr-app-rail>
    </div>
  `);
  const glyph = wrapper.querySelector('lr-app-rail')!.shadowRoot!.querySelector('[part="collapse-icon"]')!;
  expect(getComputedStyle(glyph).transform).to.equal('none');
});

it('keeps a custom collapse glyph upright and the toggle named in RTL', async () => {
  const rail = await fixture<LyraAppRail>(html`
    <lr-app-rail dir="rtl" collapsible>
      <span slot="collapse-icon">▣</span>
    </lr-app-rail>
  `);
  const button = rail.shadowRoot!.querySelector<HTMLButtonElement>('[part="collapse-toggle"]')!;
  const wrapper = button.querySelector<HTMLElement>('[part="collapse-icon"]')!;
  const slot = wrapper.querySelector('slot');
  expect(slot?.assignedElements().map(element => element.textContent)).to.deep.equal(['▣']);
  expect(wrapper.getAttribute('aria-hidden')).to.equal('true');
  expect(button.getAttribute('aria-label')).to.equal('Toggle navigation');
  expect(getComputedStyle(wrapper).transform).to.equal('none');
  button.click();
  await rail.updateComplete;
  expect(button.getAttribute('aria-expanded')).to.equal('false');
  expect(getComputedStyle(wrapper).transform).to.equal('none');

  const reassigned = oneEvent(slot!, 'slotchange');
  rail.querySelector('[slot="collapse-icon"]')!.remove();
  await reassigned;
  await waitUntil(() => getComputedStyle(wrapper).transform === 'matrix(-1, 0, 0, -1, 0, 0)',
    'the default chevron turns again once the custom glyph is gone');
});

it('applies separator shorthands to the logical edges in RTL', async () => {
  const rail = await fixture<LyraAppRail>(html`
    <lr-app-rail dir="rtl" style="--lr-app-rail-header-border: none;
      --lr-app-rail-footer-border: 2px dashed red; --lr-app-rail-edge-border: 3px solid blue;">
      <span slot="header">Brand</span>
      <span slot="footer">Settings</span>
    </lr-app-rail>
  `);
  const root = rail.shadowRoot!;
  expect(getComputedStyle(root.querySelector('[part="header"]')!).borderBottomStyle).to.equal('none');
  expect(getComputedStyle(root.querySelector('[part="footer"]')!).borderTop).to.equal('2px dashed rgb(255, 0, 0)');
  expect(getComputedStyle(root.querySelector('[part="base"]')!).borderLeft).to.equal('3px solid rgb(0, 0, 255)');
});

it('preserves the plain frame edge default when the resizer is present', async () => {
  const rail = await fixture<LyraAppRail>(html`<lr-app-rail frame="plain" resizable></lr-app-rail>`);
  const base = rail.shadowRoot!.querySelector('[part="base"]')!;
  expect(getComputedStyle(base).borderInlineEndWidth).to.equal('0px');
  rail.style.setProperty('--lr-app-rail-edge-border', '2px solid red');
  expect(getComputedStyle(base).borderInlineEndWidth).to.equal('2px');
});

it('keeps the declared default for a blank numeric attribute instead of coercing it to 0', async () => {
  const el = await fixture(html`<lr-app-rail peek-open-delay="" peek-close-delay=""></lr-app-rail>`);
  const props = el as unknown as Record<string, unknown>;
  expect(['peekOpenDelay', 'peekCloseDelay'].map((key) => props[key])).to.deep.equal([150, 300]);
});
