import { fixture, expect, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-app-rail-item.js';
import '../../lr-app-rail.js';
import type { LyraAppRailItem } from '../../lr-app-rail-item.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusAfterPointer, focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resolvedInShadowUnshrunk as resolvedInShadow } from '../../../../test/shadow-style.js';
import { captureReentrantUpdateWarning } from '../../../../test/expected-lit-update.js';
import type { LyraAppRail } from '../../lr-app-rail.js';

if (!customElements.get('app-rail-icon-forwarder')) {
  customElements.define(
    'app-rail-icon-forwarder',
    class extends HTMLElement {
      constructor() {
        super();
        this.attachShadow({ mode: 'open' }).append(document.createElement('slot'));
      }
    },
  );
}

describe("host aria-label precedence", () => {
  for (const [name, markup] of [
    [
      "link",
      html`<lr-app-rail-item href="/inbox" aria-label="">Inbox</lr-app-rail-item>`,
    ],
    [
      "button",
      html`<lr-app-rail-item aria-label="">Settings</lr-app-rail-item>`,
    ],
  ] as const) {
    it(`preserves an explicit empty host label on its ${name} owner and restores name-from-content when removed`, async () => {
      const el = (await fixture(markup)) as LyraAppRailItem;
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;

      expect(base.getAttribute("aria-label")).to.equal("");

      el.setAttribute("aria-label", "Archived item");
      await el.updateComplete;
      expect(base.getAttribute("aria-label")).to.equal("Archived item");

      el.removeAttribute("aria-label");
      await el.updateComplete;
      expect(base.hasAttribute("aria-label")).to.be.false;
    });
  }

  it("does not replace an explicit empty host label with tooltip text", async () => {
    const el = (await fixture(html`
      <lr-app-rail-item tooltip icon-only aria-label="">Dashboard</lr-app-rail-item>
    `)) as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;

    base.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    await el.updateComplete;

    expect(
      el.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!.textContent!.trim()
    ).to.equal("");
  });
});

describe("host focus() and blur()", () => {
  for (const [name, markup] of [
    ["button", html`<lr-app-rail-item>Settings</lr-app-rail-item>`],
    ["link", html`<lr-app-rail-item href="/settings">Settings</lr-app-rail-item>`],
  ] as const) {
    it(`forwards to the internal ${name}`, async () => {
      const el = (await fixture(markup)) as LyraAppRailItem;
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      el.focus();
      expect(el.shadowRoot!.activeElement === base).to.equal(true);
      el.blur();
      expect(el.shadowRoot!.activeElement === null).to.equal(true);
    });
  }

  it("honors autofocus on the host", async () => {
    const el = (await fixture(html`<lr-app-rail-item autofocus>Settings</lr-app-rail-item>`)) as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await waitUntil(() => el.shadowRoot!.activeElement === base);
  });
});

describe("host click()", () => {
  for (const [name, markup] of [
    ["button", html`<lr-app-rail-item>Settings</lr-app-rail-item>`],
    ["link", html`<lr-app-rail-item href="/settings">Settings</lr-app-rail-item>`],
  ] as const) {
    it(`activates the internal ${name}`, async () => {
      const el = (await fixture(markup)) as LyraAppRailItem;
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      let activations = 0;
      base.addEventListener("click", (event) => {
        event.preventDefault();
        activations += 1;
      });

      el.click();

      expect(activations).to.equal(1);
    });
  }

  it("does not activate the internal button while disabled", async () => {
    const el = (await fixture(
      html`<lr-app-rail-item disabled>Settings</lr-app-rail-item>`
    )) as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    let activations = 0;
    base.addEventListener("click", () => (activations += 1));

    el.click();

    expect(activations).to.equal(0);
  });
});

describe("current", () => {
  it('reflects aria-current="page" onto [part=base] when true', async () => {
    const el = (await fixture(
      html`<lr-app-rail-item href="/inbox" current>Inbox</lr-app-rail-item>`
    )) as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.getAttribute("aria-current")).to.equal("page");
  });

  it('defaults to false and renders aria-current="false" (not omitted)', async () => {
    const el = (await fixture(
      html`<lr-app-rail-item href="/inbox">Inbox</lr-app-rail-item>`
    )) as LyraAppRailItem;
    expect(el.current).to.be.false;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.getAttribute("aria-current")).to.equal("false");
  });

  it("reflects on the button-rendering path too (no href)", async () => {
    const el = (await fixture(
      html`<lr-app-rail-item current>Settings</lr-app-rail-item>`
    )) as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.tagName).to.equal("BUTTON");
    expect(base.getAttribute("aria-current")).to.equal("page");
  });

  it('renders aria-current="false" (not omitted) on the button-rendering path too', async () => {
    const el = (await fixture(
      html`<lr-app-rail-item>Settings</lr-app-rail-item>`
    )) as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.tagName).to.equal("BUTTON");
    expect(base.getAttribute("aria-current")).to.equal("false");
  });
});

describe("tooltip", () => {
  it('keeps hover, leave and keyboard peek free of post-update warnings', async () => {
    const warnings = await captureReentrantUpdateWarning('lr-app-rail-item', async () => {
      const wrapper = await fixture<HTMLElement>(html`
        <div style="display:flex;inline-size:700px;block-size:360px">
          <lr-app-rail auto-hide resizable force-mode="icon-only" without-toggle label="Navigation"
            peek-open-delay="120" peek-close-delay="160">
            <span slot="header">Example</span>
            <lr-app-rail-item tooltip href="#one"><span slot="start">A</span>One</lr-app-rail-item>
            <lr-app-rail-item tooltip href="#two"><span slot="start">B</span>Two</lr-app-rail-item>
          </lr-app-rail>
          <main style="flex:1 1 auto"><button type="button">Outside</button></main>
        </div>
      `);
      const rail = wrapper.querySelector<LyraAppRail>('lr-app-rail')!;
      const item = wrapper.querySelector<LyraAppRailItem>('lr-app-rail-item')!;
      const base = item.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      try {
        await hoverUntilMatched(base, 'the first rail link was not hovered');
        // Entering alone does not open the rail. Move again inside after the boundary event,
        // whose movement can be zero even though the pointer now matches :hover.
        const inside = base.getBoundingClientRect();
        await sendMouse({ type: 'move', position: [
          Math.round(inside.left + inside.width / 2 + 4), Math.round(inside.top + inside.height / 2),
        ] });
        await waitUntil(() => rail.peeking, 'pointer hover did not open the rail');
        const outside = wrapper.querySelector('main')!.getBoundingClientRect();
        await sendMouse({ type: 'move', position: [Math.round(outside.right - 10), Math.round(outside.bottom - 10)] });
        await waitUntil(() => !rail.peeking && item.hasAttribute('icon-only'), 'pointer leave did not restore the strip');
        await focusByKeyboard(base);
        await waitUntil(() => rail.peeking, 'keyboard focus did not open the rail');
        await item.updateComplete;
        expect(item.shadowRoot!.activeElement === base, 'the link retains keyboard focus').to.equal(true);
        expect(base.getAttribute('href')).to.equal('#one');
        const label = item.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
        expect(getComputedStyle(label).display, 'the peek exposes the link label').not.to.equal('none');
        await focusByKeyboard(wrapper.querySelector<HTMLButtonElement>('main button')!);
        await waitUntil(() => !rail.peeking, 'leaving keyboard focus did not close the rail');
      } finally { await resetMouse(); }
    });
    expect(warnings, 'the native pointer/focus sequence must not schedule an update during post-update').to.equal(0);
  });

  it("shows a flyout with the label text on hover/focus when tooltip is set and icon-only is active", async () => {
    const el = (await fixture(
      html`<lr-app-rail-item tooltip icon-only>Dashboard</lr-app-rail-item>`
    )) as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    let flyout = el.shadowRoot!.querySelector('[part="tooltip"]');
    expect((flyout) == null).to.equal(true);
    base.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    await el.updateComplete;
    flyout = el.shadowRoot!.querySelector('[part="tooltip"]');
    expect((flyout) != null).to.equal(true);
    expect(flyout!.textContent!.trim()).to.equal("Dashboard");
    base.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="tooltip"]')) == null).to.be.true;
  });

  it('shows the flyout on keyboard focus only, still recording the focus-return target', async () => {
    const wrapper = await fixture(html`
      <div>
        <button id="app-rail-flyout-outside">Outside</button>
        <lr-app-rail-item tooltip icon-only>Dashboard</lr-app-rail-item>
      </div>
    `);
    const el = wrapper.querySelector('lr-app-rail-item') as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const outside = wrapper.querySelector<HTMLButtonElement>('#app-rail-flyout-outside')!;
    const flyout = () => el.shadowRoot!.querySelector('[part="tooltip"]');

    await focusByKeyboard(base);
    await el.updateComplete;
    expect(flyout() != null, 'keyboard focus shows the flyout').to.equal(true);
    await expect(el).to.be.accessible();
    base.blur();
    await el.updateComplete;
    expect(flyout() == null).to.equal(true);

    await focusAfterPointer(base);
    await el.updateComplete;
    expect(flyout() == null, 'pointer-then-script focus shows no flyout').to.equal(true);
    base.blur();

    outside.focus();
    window.dispatchEvent(new PointerEvent('pointerdown'));
    base.focus();
    await el.updateComplete;
    expect(flyout() == null, 'pointer focus shows no flyout').to.equal(true);
    const recorded = (el as unknown as { focusReturnTarget?: HTMLElement }).focusReturnTarget;
    expect(recorded?.id, 'the focus-return target is still recorded').to.equal('app-rail-flyout-outside');
    base.blur();
  });

  it("does not show a flyout when tooltip is unset (the default)", async () => {
    const el = (await fixture(
      html`<lr-app-rail-item icon-only>Dashboard</lr-app-rail-item>`
    )) as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="tooltip"]')) == null).to.be.true;
  });

  it("does not show a flyout when tooltip is set but icon-only is not active (label is already visible)", async () => {
    const el = (await fixture(
      html`<lr-app-rail-item tooltip>Dashboard</lr-app-rail-item>`
    )) as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="tooltip"]')) == null).to.be.true;
  });

  it("dismisses a visible flyout when tooltip is revoked", async () => {
    const el = (await fixture(
      html`<lr-app-rail-item tooltip icon-only>Dashboard</lr-app-rail-item>`
    )) as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="tooltip"]').length).to.equal(
      1
    );

    el.tooltip = false;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="tooltip"]').length).to.equal(
      0
    );
  });

  it("dismisses a visible flyout when icon-only is revoked", async () => {
    const el = (await fixture(
      html`<lr-app-rail-item tooltip icon-only>Dashboard</lr-app-rail-item>`
    )) as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="tooltip"]').length).to.equal(
      1
    );

    el.removeAttribute("icon-only");
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="tooltip"]').length).to.equal(
      0
    );
  });

  it("excludes icon-slot text from the flyout label, using only the default slot content", async () => {
    const el = (await fixture(html`
      <lr-app-rail-item tooltip icon-only>
        <span slot="start">📥</span>Dashboard
      </lr-app-rail-item>
    `)) as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    await el.updateComplete;
    const flyout = el.shadowRoot!.querySelector('[part="tooltip"]');
    expect(flyout!.textContent!.trim()).to.equal("Dashboard");
    expect(base.contains(flyout)).to.be.false;
    expect(flyout!.getAttribute("aria-hidden")).to.equal("true");
  });

  it("refreshes an open flyout when a slotted label subtree mutates", async () => {
    const el = (await fixture(html`
      <lr-app-rail-item tooltip icon-only><span>Inbox</span></lr-app-rail-item>
    `)) as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    await el.updateComplete;
    const label = el.querySelector("span")!;
    label.textContent = "Archive";
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="tooltip"]')!.textContent!.trim()).to.equal("Archive");
  });

  it("reads a destination-realm element label after adoption", async () => {
    const el = (await fixture(
      html`<lr-app-rail-item tooltip icon-only></lr-app-rail-item>`
    )) as LyraAppRailItem;
    el.remove();
    const frame = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameDocument = frame.contentDocument;
    const frameWindow = frame.contentWindow;
    if (!frameDocument || !frameWindow)
      throw new Error("The iframe realm was unavailable.");

    try {
      frameDocument.adoptNode(el);
      frameDocument.body.append(el);
      const label = frameDocument.createElement("span");
      label.textContent = "Destination dashboard";
      el.append(label);
      await el.updateComplete;

      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      base.dispatchEvent(new frameWindow.MouseEvent('mouseenter', { bubbles: true }));
      await el.updateComplete;

      expect(
        el.shadowRoot!.querySelector('[part="tooltip"]')!.textContent!.trim()
      ).to.equal("Destination dashboard");
    } finally {
      el.remove();
      frame.remove();
    }
  });

  it("clears transient tooltip state across disconnect and reconnect", async () => {
    const el = (await fixture(html`
      <lr-app-rail-item tooltip icon-only>Dashboard</lr-app-rail-item>
    `)) as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="tooltip"]').length).to.equal(
      1
    );

    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('[part="tooltip"]').length).to.equal(
      0
    );
  });

  it("wraps a long tooltip within the available viewport width", async () => {
    const el = (await fixture(html`
      <lr-app-rail-item tooltip icon-only>
        Dashboard-with-a-very-long-unbroken-localized-navigation-label-that-must-wrap
      </lr-app-rail-item>
    `)) as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="tooltip"]') !== null, 'the tooltip flyout did not render');
    await nextFrame();

    const flyout = el.shadowRoot!.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement;
    expect(flyout.getBoundingClientRect().width).to.be.at.most(
      window.innerWidth - 16
    );
    expect(getComputedStyle(flyout).overflowWrap).to.equal("anywhere");
  });
});

describe("current-state cssprops", () => {
  async function themed(style: string): Promise<LyraAppRailItem> {
    const wrapper = (await fixture(
      html`<div style=${style}>
        <lr-app-rail-item href="/home" current>Home</lr-app-rail-item>
      </div>`
    )) as HTMLElement;
    const el = wrapper.querySelector("lr-app-rail-item") as LyraAppRailItem;
    await el.updateComplete;
    return el;
  }

  const overrides =
    "--lr-app-rail-item-current-bg: rgb(0, 51, 102); --lr-app-rail-item-current-color: rgb(255, 255, 255); --lr-app-rail-item-current-font-weight: 900;";

  it("recolors the aria-current item from an ancestor, not a :host-declared prop", async () => {
    const el = await themed(overrides);
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.getAttribute("aria-current")).to.equal("page");
    const rendered = getComputedStyle(base);
    expect(rendered.backgroundColor).to.equal("rgb(0, 51, 102)");
    expect(rendered.color).to.equal("rgb(255, 255, 255)");
    // The current item's font-weight has its own dedicated cssprop, decoupled from the shared
    // --lr-font-weight-semibold token every other semibold-weighted element in the page also
    // reads -- retheming it must not repaint any of those. Mirrors lr-stepper's
    // --lr-stepper-current-font-weight/lr-segmented's --lr-segmented-selected-font-weight.
    expect(rendered.fontWeight).to.equal("900");
    // The prop is never declared on :host, so an ancestor value is not shadowed.
    expect(el.shadowRoot!.querySelector('[part="base"]')!).to.exist;
  });

  it("renders byte-identically to the pre-cssprop output when the props are unset", async () => {
    const el = await themed("");
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    const rendered = getComputedStyle(base);
    expect(rendered.backgroundColor).to.equal(
      resolvedInShadow(
        el,
        "background: var(--lr-color-brand-quiet)",
        "background-color"
      )
    );
    expect(rendered.color).to.equal(
      resolvedInShadow(el, "color: var(--lr-color-brand)", "color")
    );
    expect(rendered.fontWeight).to.equal(
      resolvedInShadow(
        el,
        "font-weight: var(--lr-font-weight-semibold)",
        "font-weight"
      )
    );
  });

  it("is accessible with the current-state props themed", async () => {
    const el = await themed(overrides);
    await expect(el).to.be.accessible();
  });
});

// `active` was ADDED as public API and documented ("`lr-app-rail-item`: add an `active` property
// that reflects `aria-current="page"` onto the item"), then renamed to `current` with no CHANGELOG
// entry, no alias and no deprecation record. It was restored in 11.2.0 as a deprecated alias read
// alongside `current`, with `removalNotBefore: '13.0.0'`. That version is long past, so 16.0.0
// removes it outright -- `active` is now a plain, unobserved expando: Lit no longer manages it as
// a reactive property, and setting it (as an attribute or after mount) has no effect on the
// rendered current state.
async function withRemovedActiveWarning(body: () => Promise<LyraAppRailItem>): Promise<LyraAppRailItem> {
  const global = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
  const previousStore = global.litIssuedWarnings;
  const store = (global.litIssuedWarnings ??= new Set<string>());
  const key = 'lyra-unknown-attribute:lr-app-rail-item:active';
  const wasSeeded = store.delete(key);
  const originalWarn = console.warn;
  const warnings: string[] = [];
  console.warn = (...args: unknown[]) => {
    const message = args.map(String).join(' ');
    if (message === "<lr-app-rail-item>: unknown attribute 'active'") warnings.push(message);
    else originalWarn.apply(console, args);
  };
  try {
    const el = await body();
    expect(warnings).to.have.length(1);
    return el;
  } finally {
    console.warn = originalWarn;
    if (wasSeeded) store.add(key);
    else store.delete(key);
    if (previousStore === undefined) delete global.litIssuedWarnings;
  }
}

describe('active (removed 16.0.0; no longer an alias for current)', () => {
  it('is not registered as a Lit reactive property', async () => {
    const el = (await fixture(html`<lr-app-rail-item>Reports</lr-app-rail-item>`)) as LyraAppRailItem;
    const ctor = el.constructor as unknown as { elementProperties: Map<string, unknown> };
    expect(ctor.elementProperties.has('active')).to.be.false;
  });

  it('does not mark the item current when set as the active attribute', async () => {
    const el = await withRemovedActiveWarning(() => fixture<LyraAppRailItem>(
      html`<lr-app-rail-item active>Reports</lr-app-rail-item>`
    ));
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]')!;
    expect(base.getAttribute('aria-current')).to.equal('false');
  });

  it('does not mark the item current when set as a property after mount', async () => {
    const el = (await fixture(html`<lr-app-rail-item>Reports</lr-app-rail-item>`)) as LyraAppRailItem;
    (el as unknown as { active: boolean }).active = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('aria-current')).to.equal(
      'false'
    );
  });
});

describe('current-indicator part', () => {
  it('is absent when the item is not current', async () => {
    const el = (await fixture(
      html`<lr-app-rail-item href="/home">Home</lr-app-rail-item>`
    )) as LyraAppRailItem;
    expect(
      el.shadowRoot!.querySelector('[part="current-indicator"]') === null,
      'current-indicator should not render when the item is not current'
    ).to.be.true;
  });

  it('renders only while aria-current="page" (the `current` property)', async () => {
    const el = (await fixture(
      html`<lr-app-rail-item href="/home" current>Home</lr-app-rail-item>`
    )) as LyraAppRailItem;
    expect(el.shadowRoot!.querySelector('[part="current-indicator"]')).to.exist;

    el.current = false;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="current-indicator"]') === null,
      'current-indicator should not render once current is cleared'
    ).to.be.true;
  });

  it('does not render for the removed `active` attribute', async () => {
    const el = await withRemovedActiveWarning(() => fixture<LyraAppRailItem>(
      html`<lr-app-rail-item href="/home" active>Home</lr-app-rail-item>`
    ));
    expect(
      el.shadowRoot!.querySelector('[part="current-indicator"]') === null,
      'current-indicator should not render for the removed active attribute'
    ).to.be.true;
  });

  it('renders in both the link and button paths', async () => {
    const link = (await fixture(
      html`<lr-app-rail-item href="/home" current>Home</lr-app-rail-item>`
    )) as LyraAppRailItem;
    expect(link.shadowRoot!.querySelector('[part="base"]')!.tagName).to.equal('A');
    expect(link.shadowRoot!.querySelector('[part="current-indicator"]')).to.exist;

    const button = (await fixture(
      html`<lr-app-rail-item current>Home</lr-app-rail-item>`
    )) as LyraAppRailItem;
    expect(button.shadowRoot!.querySelector('[part="base"]')!.tagName).to.equal('BUTTON');
    expect(button.shadowRoot!.querySelector('[part="current-indicator"]')).to.exist;
  });

  it('renders its color/width/inset-inline tokens byte-identical to the mirrored lr-conversation-item defaults when unset', async () => {
    const el = (await fixture(
      html`<lr-app-rail-item href="/home" current>Home</lr-app-rail-item>`
    )) as LyraAppRailItem;
    const indicator = el.shadowRoot!.querySelector(
      '[part="current-indicator"]'
    ) as HTMLElement;
    const rendered = getComputedStyle(indicator);
    expect(rendered.backgroundColor).to.equal(
      resolvedInShadow(el, 'background: var(--lr-color-brand)', 'background-color')
    );
    expect(rendered.width).to.equal(
      resolvedInShadow(el, 'width: var(--lr-size-2px)', 'width')
    );
    expect(rendered.insetInlineStart).to.equal('0px');
  });

  it('recolors, resizes, and repositions the indicator from an ancestor', async () => {
    const wrapper = (await fixture(html`
      <div style="
        --lr-app-rail-item-current-indicator-color: rgb(1, 2, 3);
        --lr-app-rail-item-current-indicator-width: 6px;
        --lr-app-rail-item-current-indicator-inset-inline: auto 0;
      ">
        <lr-app-rail-item href="/home" current>Home</lr-app-rail-item>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-app-rail-item') as LyraAppRailItem;
    const indicator = el.shadowRoot!.querySelector(
      '[part="current-indicator"]'
    ) as HTMLElement;
    const rendered = getComputedStyle(indicator);
    expect(rendered.backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(rendered.width).to.equal('6px');
    expect(rendered.insetInlineEnd).to.equal('0px');
  });

  it('is accessible while current with the indicator rendered', async () => {
    const el = (await fixture(
      html`<lr-app-rail-item href="/home" aria-label="Home" current>Home</lr-app-rail-item>`
    )) as LyraAppRailItem;
    await expect(el).to.be.accessible();
  });
});

describe('current-indicator icon-only presentation', () => {
  it('renders the indicator display byte-identical to unset (block, via absolute positioning) in full presentation', async () => {
    const el = (await fixture(
      html`<lr-app-rail-item href="/home" current>Home</lr-app-rail-item>`
    )) as LyraAppRailItem;
    const indicator = el.shadowRoot!.querySelector(
      '[part="current-indicator"]'
    ) as HTMLElement;
    expect(getComputedStyle(indicator).display).to.not.equal('none');
  });

  it('suppresses the indicator by default in icon-only presentation', async () => {
    const el = (await fixture(
      html`<lr-app-rail-item icon-only current href="/home">Home</lr-app-rail-item>`
    )) as LyraAppRailItem;
    const indicator = el.shadowRoot!.querySelector(
      '[part="current-indicator"]'
    ) as HTMLElement;
    // Still rendered (current drives its presence in the DOM, not icon-only) -- only its
    // computed display is suppressed, so a set --lr-app-rail-item-current-indicator-display can
    // restore it without a re-render.
    expect(indicator).to.exist;
    expect(getComputedStyle(indicator).display).to.equal('none');
  });

  it('restores the icon-only indicator from a set --lr-app-rail-item-current-indicator-display', async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-app-rail-item-current-indicator-display: block;">
        <lr-app-rail-item icon-only current href="/home">Home</lr-app-rail-item>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-app-rail-item') as LyraAppRailItem;
    const indicator = el.shadowRoot!.querySelector(
      '[part="current-indicator"]'
    ) as HTMLElement;
    expect(getComputedStyle(indicator).display).to.equal('block');
  });

  it('suppresses the icon-only indicator the same way under dir="rtl"', async () => {
    const el = (await fixture(
      html`<lr-app-rail-item dir="rtl" icon-only current href="/home">Home</lr-app-rail-item>`
    )) as LyraAppRailItem;
    const indicator = el.shadowRoot!.querySelector(
      '[part="current-indicator"]'
    ) as HTMLElement;
    expect(getComputedStyle(indicator).display).to.equal('none');
  });
});

describe('current-ring token', () => {
  it('renders no ring in full presentation when unset (regression)', async () => {
    const el = (await fixture(
      html`<lr-app-rail-item href="/home" current>Home</lr-app-rail-item>`
    )) as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).boxShadow).to.equal('none');
  });

  it('renders no ring on a non-current icon-only item', async () => {
    const el = (await fixture(
      html`<lr-app-rail-item icon-only href="/home">Home</lr-app-rail-item>`
    )) as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).boxShadow).to.equal('none');
  });

  it('adds a non-color-only ring on a current icon-only item by default, replacing the suppressed bar', async () => {
    const el = (await fixture(
      html`<lr-app-rail-item icon-only current href="/home">Home</lr-app-rail-item>`
    )) as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const boxShadow = getComputedStyle(base).boxShadow;
    expect(boxShadow).to.not.equal('none');
    expect(boxShadow).to.contain('inset');
  });

  it('applies an explicit --lr-app-rail-item-current-ring identically in full and icon-only presentations', async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-app-rail-item-current-ring: inset 0 0 0 3px rgb(9, 8, 7);">
        <lr-app-rail-item href="/home" current id="full-current">Home</lr-app-rail-item>
        <lr-app-rail-item icon-only current href="/inbox" id="icon-current">Inbox</lr-app-rail-item>
      </div>
    `)) as HTMLElement;
    const full = wrapper.querySelector('#full-current') as LyraAppRailItem;
    const icon = wrapper.querySelector('#icon-current') as LyraAppRailItem;
    const fullBase = full.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const iconBase = icon.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const expected = getComputedStyle(fullBase).boxShadow;
    expect(expected).to.not.equal('none');
    expect(getComputedStyle(iconBase).boxShadow).to.equal(expected);
  });

  it('keeps the ring perceivable under dir="rtl"', async () => {
    const el = (await fixture(
      html`<lr-app-rail-item dir="rtl" icon-only current href="/home">Home</lr-app-rail-item>`
    )) as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).boxShadow).to.not.equal('none');
  });

  it('is accessible while current, icon-only, and ringed', async () => {
    const el = (await fixture(
      html`<lr-app-rail-item href="/home" aria-label="Home" icon-only current
        ><span slot="start" aria-hidden="true">*</span>Home</lr-app-rail-item
      >`
    )) as LyraAppRailItem;
    await expect(el).to.be.accessible();
  });
});

describe('geometry hooks (min-block-size, padding, gap, icon-size)', () => {
  it('renders min-block-size/padding/gap/icon-size byte-identical to their prior hard-wired values when unset', async () => {
    const el = (await fixture(
      html`<lr-app-rail-item href="/home"
        ><span slot="start" aria-hidden="true">*</span>Home</lr-app-rail-item
      >`
    )) as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const icon = el.shadowRoot!.querySelector('[part="icon"]') as HTMLElement;
    expect(getComputedStyle(base).minBlockSize).to.equal(
      resolvedInShadow(el, 'min-block-size: var(--lr-icon-button-size)', 'min-block-size')
    );
    expect(getComputedStyle(base).padding).to.equal(
      resolvedInShadow(el, 'padding: var(--lr-space-s)', 'padding')
    );
    expect(getComputedStyle(base).gap).to.equal(
      resolvedInShadow(el, 'gap: var(--lr-space-s)', 'gap')
    );
    expect(getComputedStyle(icon).inlineSize).to.equal(
      resolvedInShadow(el, 'inline-size: var(--lr-icon-button-size)', 'inline-size')
    );
  });

  it('grows the row height, padding, gap, and icon column from ancestor overrides', async () => {
    const wrapper = (await fixture(html`
      <div style="
        --lr-app-rail-item-min-block-size: 64px;
        --lr-app-rail-item-padding: 20px;
        --lr-app-rail-item-gap: 24px;
        --lr-app-rail-item-icon-size: 40px;
      ">
        <lr-app-rail-item href="/home"
          ><span slot="start" aria-hidden="true">*</span>Home</lr-app-rail-item
        >
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-app-rail-item') as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const icon = el.shadowRoot!.querySelector('[part="icon"]') as HTMLElement;
    expect(getComputedStyle(base).minBlockSize).to.equal('64px');
    expect(getComputedStyle(base).padding).to.equal('20px');
    expect(getComputedStyle(base).gap).to.equal('24px');
    expect(getComputedStyle(icon).inlineSize).to.equal('40px');
  });

  it('keeps an accessible row floor with a smaller custom value', async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-app-rail-item-min-block-size: 4px;">
        <lr-app-rail-item href="/home">Home</lr-app-rail-item>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-app-rail-item') as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const floor = parseFloat(
      resolvedInShadow(el, 'min-block-size: var(--lr-icon-button-size)', 'min-block-size')
    );
    const compact = matchMedia('(hover: hover) and (pointer: fine) and (not (any-pointer: coarse))').matches;
    expect(parseFloat(getComputedStyle(base).minBlockSize)).to.equal(compact ? 24 : Math.max(24, floor));
    wrapper.style.setProperty('--lr-app-rail-item-min-block-size', '32px');
    expect(parseFloat(getComputedStyle(base).minBlockSize)).to.equal(compact ? 32 : Math.max(32, floor));
  });

  it('renders font-size byte-identical to the inherited value when unset', async () => {
    const wrapper = (await fixture(html`
      <div style="font-size: 22px;">
        <lr-app-rail-item href="/home">Home</lr-app-rail-item>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-app-rail-item') as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).fontSize).to.equal('22px');
  });

  it('resizes the label text from an ancestor override', async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-app-rail-item-font-size: 24px;">
        <lr-app-rail-item href="/home">Home</lr-app-rail-item>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-app-rail-item') as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).fontSize).to.equal('24px');
  });
});

describe('icon-only square hit area', () => {
  it('resolves the icon-only item to a square instead of stretching the row', async () => {
    const el = (await fixture(html`
      <lr-app-rail-item icon-only href="/inbox">
        <span slot="start" aria-hidden="true">*</span>Inbox
      </lr-app-rail-item>
    `)) as LyraAppRailItem;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const rect = base.getBoundingClientRect();
    expect(rect.width).to.be.above(0);
    expect(Math.abs(rect.width - rect.height)).to.be.below(1);
  });

  it('does not constrain the row to a square outside icon-only mode', async () => {
    const wrapper = (await fixture(html`
      <div style="inline-size: 240px;">
        <lr-app-rail-item href="/inbox">
          <span slot="start" aria-hidden="true">*</span>Inbox
        </lr-app-rail-item>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-app-rail-item') as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const rect = base.getBoundingClientRect();
    expect(rect.width).to.be.above(rect.height);
  });

  it('keeps deriving the square from a taller row height when --lr-app-rail-item-icon-only-size is unset (regression)', async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-app-rail-item-min-block-size: 64px;">
        <lr-app-rail-item icon-only href="/inbox">
          <span slot="start" aria-hidden="true">*</span>Inbox
        </lr-app-rail-item>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-app-rail-item') as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const rect = base.getBoundingClientRect();
    expect(Math.abs(rect.width - rect.height)).to.be.below(1);
    expect(Math.round(rect.height)).to.equal(64);
  });

  it('sizes the icon-only square from --lr-app-rail-item-icon-only-size independently of a taller row height', async () => {
    const wrapper = (await fixture(html`
      <div
        style="
          --lr-app-rail-item-min-block-size: 64px;
          --lr-app-rail-item-icon-only-size: 40px;
        "
      >
        <lr-app-rail-item icon-only href="/inbox">
          <span slot="start" aria-hidden="true">*</span>Inbox
        </lr-app-rail-item>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-app-rail-item') as LyraAppRailItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const rect = base.getBoundingClientRect();
    expect(Math.abs(rect.width - rect.height)).to.be.below(1);
    expect(Math.round(rect.width)).to.equal(40);
  });
});
