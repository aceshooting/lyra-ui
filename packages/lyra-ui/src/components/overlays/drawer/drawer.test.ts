import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { pageOverflow } from "../../../../test/scroll-lock-state.js";
import { expect, fixture, html, oneEvent, waitUntil } from "@open-wc/testing";
import { sendKeys } from "@web/test-runner-commands";
import "../../lr-drawer.js";
import type { LyraDrawer } from "../../lr-drawer.js";
import { setAnimation } from "../../../utilities/animation-registry.js";
import { toRgba } from '../../../../test/color-contrast.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-drawer', 'accessible-label');

// Importing this file's other modules is enough to trip it: with them present, WebKit never
// recomputes a shadow descendant's inherited custom property after only the host's inline style
// changes -- confirmed permanent, not a flush/timing race (neither a forced layout read nor a
// 1000ms waitUntil poll unwedges it; the identical assertion passes standalone, without those
// imports). Investigate with real WebKit devtools/native debugging before removing this skip.
const isWebKit =
  /Safari\//.test(navigator.userAgent) &&
  !/Chrome|Chromium|Edg\//.test(navigator.userAgent);

it("renders an open drawer with the requested placement and accessible panel", async () => {
  const el = (await fixture(html`
    <lr-drawer open placement="end" heading="Filters">
      <p>Filter controls</p>
    </lr-drawer>
  `)) as LyraDrawer;
  await el.updateComplete;

  const panel = el.shadowRoot!.querySelector('[part~="panel"]')!;
  expect(el.getAttribute("placement")).to.equal("end");
  expect(panel.getAttribute("role")).to.equal("dialog");
  expect(panel.getAttribute("aria-modal")).to.equal("true");
  expect(panel.getAttribute("aria-labelledby")).to.match(/^lr-dialog-heading-/);
});

it('includes a prose body in the drawer Tab order when narrowing makes it overflow', async () => {
  const prose = Array.from({ length: 18 }, () => 'Long drawer prose wraps across multiple lines at a narrow width.').join(' ');
  // Override the inherited dialog size cap as well, so the wide phase is not held at 32rem.
  const el = (await fixture(html`
    <lr-drawer open label="Filters" style="--lr-drawer-width: 70rem; --lr-dialog-max-width: 70rem">
      <span>${prose}</span><button slot="footer">Done</button>
    </lr-drawer>
  `)) as LyraDrawer;
  await el.updateComplete;
  const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  const footer = el.querySelector<HTMLButtonElement>('[slot="footer"]')!;
  const close = el.shadowRoot!.querySelector<HTMLElement>('[part~="close-button"]')!;
  expect(body.scrollHeight, 'the wide drawer prose should fit without scrolling').to.be.at.most(body.clientHeight);

  close.focus();
  el.style.setProperty('--lr-drawer-width', '20rem');
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  expect(body.scrollHeight, 'the narrow drawer prose should actually overflow').to.be.greaterThan(body.clientHeight);
  expect(body.tabIndex, 'an overflowing drawer body must be a native sequential Tab stop').to.equal(0);

  await sendKeys({ press: 'Tab' });
  expect(el.shadowRoot!.activeElement === body, 'Tab from close should reach the overflowing drawer body').to.be.true;
  await expect(el).to.be.accessible();
  await sendKeys({ press: 'Tab' });
  expect(document.activeElement === footer, 'the next Tab stop should be the footer action').to.be.true;
  await sendKeys({ press: 'Shift+Tab' });
  expect(el.shadowRoot!.activeElement === body, 'reverse Tab from the footer should reach the body').to.be.true;
});

it("reflects the inherited pinned Web Awesome label property", async () => {
  const el = (await fixture(html`<lr-drawer></lr-drawer>`)) as LyraDrawer;
  el.label = "Filters";
  await el.updateComplete;
  expect(el.getAttribute("label")).to.equal("Filters");
});

it("inherits guarded reentrant preflight so an opposite close supersedes show", async () => {
  const el = (await fixture(
    html`<lr-drawer label="Filters"></lr-drawer>`
  )) as LyraDrawer;
  let shows = 0;
  el.addEventListener(
    "lr-show",
    () => {
      shows++;
      void el.hide();
    },
    { once: true }
  );
  await el.show();
  expect(shows).to.equal(1);
  expect(el.open).to.equal(false);
});

it("closes through the inherited cancelable close contract", async () => {
  const el = (await fixture(html`
    <lr-drawer open heading="Details"></lr-drawer>
  `)) as LyraDrawer;
  await el.updateComplete;

  const button = el.shadowRoot!.querySelector(
    '[part~="close-button"]'
  ) as HTMLButtonElement;
  const eventPromise = oneEvent(el, "lr-close");
  button.click();
  const event = await eventPromise;

  expect(event.detail).to.deep.equal({ reason: "close-button" });
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it("emits non-cancelable lr-hide and lr-close with unmount reason when an open drawer is externally removed", async () => {
  const el = (await fixture(
    html`<lr-drawer open heading="Details"></lr-drawer>`
  )) as LyraDrawer;
  let hideCancelable: boolean | undefined;
  let hideDetail: unknown;
  let closeDetail: unknown;
  el.addEventListener("lr-hide", (event) => {
    hideCancelable = event.cancelable;
    hideDetail = (event as CustomEvent).detail;
    event.preventDefault();
  });
  el.addEventListener("lr-close", (event) => {
    closeDetail = (event as CustomEvent).detail;
  });

  el.remove();
  await Promise.resolve();
  await Promise.resolve();

  expect(hideCancelable).to.equal(false);
  expect(hideDetail).to.deep.equal({ reason: "unmount" });
  expect(closeDetail).to.deep.equal({ reason: "unmount" });
  expect(el.open).to.equal(false);
  expect(el.hasAttribute("open")).to.equal(false);
});

it("does not activate inherited modal infrastructure when opened while detached", async () => {
  const el = (await fixture(
    html`<lr-drawer heading="Details"></lr-drawer>`
  )) as LyraDrawer;
  const parent = el.parentElement!;
  el.remove();
  el.open = true;
  await el.updateComplete;

  expect(pageOverflow()).to.equal("");
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
  );
  await el.updateComplete;
  expect(el.open).to.be.true;

  parent.append(el);
  await el.updateComplete;
  expect(pageOverflow()).to.equal("hidden");
  await el.close();
  expect(pageOverflow()).to.equal("");
});

it("is accessible while open", async () => {
  const el = (await fixture(html`
    <lr-drawer open aria-label="Navigation drawer"><p>Navigation</p></lr-drawer>
  `)) as LyraDrawer;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it("defaults placement to end, matching wa-drawer", async () => {
  // It used to default to `start`, so a mechanical `wa-drawer` -> `lr-drawer` rename silently
  // moved every migrated drawer to the other edge.
  const el = (await fixture(
    html`<lr-drawer open heading="Filters"><p>Body</p></lr-drawer>`
  )) as LyraDrawer;
  await el.updateComplete;
  expect(el.placement).to.equal("end");
  expect(el.getAttribute("placement")).to.equal("end");
});

it("flips the private enter-animation default under RTL without declaring the public hook", async () => {
  const rtlStartWrapper = (await fixture(html`
    <div dir="rtl">
      <lr-drawer open placement="start" heading="Filters"
        ><p>Filter controls</p></lr-drawer
      >
    </div>
  `)) as HTMLElement;
  const startDrawer = rtlStartWrapper.querySelector("lr-drawer") as LyraDrawer;
  await startDrawer.updateComplete;
  const startPanel = startDrawer.shadowRoot!.querySelector(
    '[part~="panel"]'
  ) as HTMLElement;
  // A 'start' drawer rests at the physical right edge under RTL, so it must enter
  // from further right -- the same positive offset an LTR 'end' drawer uses.
  expect(
    getComputedStyle(startPanel).getPropertyValue("--lr-drawer-enter-x").trim()
  ).to.equal("");
  expect(
    getComputedStyle(startPanel).getPropertyValue("--_lr-drawer-enter-x").trim()
  ).to.equal("1rem");

  const rtlEndWrapper = (await fixture(html`
    <div dir="rtl">
      <lr-drawer open placement="end" heading="Filters"
        ><p>Filter controls</p></lr-drawer
      >
    </div>
  `)) as HTMLElement;
  const endDrawer = rtlEndWrapper.querySelector("lr-drawer") as LyraDrawer;
  await endDrawer.updateComplete;
  const endPanel = endDrawer.shadowRoot!.querySelector(
    '[part~="panel"]'
  ) as HTMLElement;
  // An 'end' drawer rests at the physical left edge under RTL -- the mirror image,
  // so it must enter from further left, same as an LTR 'start' (default) drawer.
  expect(
    getComputedStyle(endPanel).getPropertyValue("--lr-drawer-enter-x").trim()
  ).to.equal("");
  expect(
    getComputedStyle(endPanel).getPropertyValue("--_lr-drawer-enter-x").trim()
  ).to.equal("calc(-1 * 1rem)");
});

it("keeps an inherited enter offset authoritative while a direct host value wins normally", async function () {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-drawer-enter-x: 23px">
      <lr-drawer open contained placement="start" heading="Filters"
        ><p>Body</p></lr-drawer
      >
    </div>
  `);
  const el = wrapper.querySelector("lr-drawer") as LyraDrawer;
  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
  expect(
    getComputedStyle(panel).getPropertyValue("--lr-drawer-enter-x").trim()
  ).to.equal("23px");

  if (isWebKit) this.skip();
  el.style.setProperty("--lr-drawer-enter-x", "17px");
  expect(
    getComputedStyle(panel).getPropertyValue("--lr-drawer-enter-x").trim()
  ).to.equal("17px");
});

it("contains RTL unbroken body and footer content in a 320px viewport-bound drawer allocation", async () => {
  const longContent = "محتوىدرججانبيمحليطويلجداًبدونأيفرصةللفصلالتلقائي";
  const paragraphs = Array.from(
    { length: 20 },
    () => html`<p>${longContent}</p>`
  );
  const el = (await fixture(html`
    <lr-drawer
      open
      dir="rtl"
      placement="end"
      heading="تصفيةالإعداداتالدوليةالطويلةجداً"
      style="inline-size: 320px; block-size: 20rem; inset-inline-end: auto; inset-block-end: auto;"
    >
      ${paragraphs}
      <div slot="footer">
        <button type="button">${longContent}</button>
        <button type="button">${longContent}</button>
      </div>
    </lr-drawer>
  `)) as LyraDrawer;
  await el.updateComplete;

  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
  const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;

  expect(getComputedStyle(panel).direction).to.equal("rtl");
  expect(
    panel.clientWidth,
    "the drawer panel must fit its 320px host allocation"
  ).to.be.at.most(320);
  expect(
    panel.scrollWidth,
    "the drawer panel must not overflow its 320px allocation"
  ).to.be.at.most(panel.clientWidth);
  expect(
    body.scrollWidth,
    "unbroken body text must wrap inside the drawer body"
  ).to.be.at.most(body.clientWidth);
  expect(
    footer.scrollWidth,
    "long footer actions must remain inside the drawer footer"
  ).to.be.at.most(footer.clientWidth);
  expect(
    body.scrollHeight,
    "long body content must remain independently scrollable"
  ).to.be.greaterThan(body.clientHeight);
  body.scrollTop = 1;
  expect(
    body.scrollTop,
    "the body scrolling surface must accept a keyboard/mouse scroll position"
  ).to.be.greaterThan(0);
});

it("keeps a long header-actions projection and the close target inside a 319px drawer", async () => {
  const el = (await fixture(html`
    <lr-drawer
      open
      heading="Settings"
      style="inline-size:319px;block-size:16rem;inset-inline-end:auto;inset-block-end:auto"
    >
      <button slot="header-actions">${"LocalizedAction".repeat(120)}</button>
      Body
    </lr-drawer>
  `)) as LyraDrawer;
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
  const actions = el.shadowRoot!.querySelector(
    '[part="header-actions"]'
  ) as HTMLElement;
  const close = el.shadowRoot!.querySelector(
    '[part~="close-button"]'
  ) as HTMLElement;
  const panelRect = panel.getBoundingClientRect();
  for (const target of [actions, close]) {
    const rect = target.getBoundingClientRect();
    expect(rect.left).to.be.at.least(panelRect.left - 1);
    expect(rect.right).to.be.at.most(panelRect.right + 1);
  }
});

it("does not stretch a short body to fill the panel, unlike lr-dialog's own opt-in --lr-dialog-height fill chain", async () => {
  // The drawer's own [part~="panel"] rule always gives placement="bottom" a definite block-size
  // (a min() driven by --lr-drawer-height), unlike lr-dialog's panel, which is only definite once a
  // consumer opts in with --lr-dialog-height. lr-dialog's inherited [part="body"] { flex: 1 1 auto }
  // is therefore never a no-op here: it would always stretch the body across the whole panel and
  // push the footer down to the panel edge, contradicting the drawer's own natural-size layout.
  const el = (await fixture(html`
    <lr-drawer
      open
      placement="bottom"
      heading="Filters"
      style="--lr-drawer-height: 300px; --lr-duration-base: 0ms"
    >
      <p>Short body</p>
      <div slot="footer"><button type="button">Close</button></div>
    </lr-drawer>
  `)) as LyraDrawer;
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
  const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
  const panelRect = panel.getBoundingClientRect();
  expect(
    panelRect.height,
    "the panel itself resolves --lr-drawer-height, unaffected by the body fix below"
  ).to.be.closeTo(300, 1);
  expect(
    body.getBoundingClientRect().height,
    "the body stays sized to its short content instead of growing to fill the 300px panel"
  ).to.be.lessThan(100);
  expect(
    footer.getBoundingClientRect().bottom,
    "the footer follows right after the short body instead of being pushed to the panel's bottom edge"
  ).to.be.lessThan(panelRect.bottom - 50);
});

describe("inherited show/hide lifecycle", () => {
  it("runs the same four-event lifecycle as lr-dialog", async () => {
    const el = (await fixture(
      html`<lr-drawer heading="Filters"><p>Body</p></lr-drawer>`
    )) as LyraDrawer;
    const order: string[] = [];
    for (const name of [
      "lr-show",
      "lr-after-show",
      "lr-hide",
      "lr-after-hide",
    ]) {
      el.addEventListener(name, () => order.push(name));
    }

    const afterShow = oneEvent(el, "lr-after-show");
    el.show();
    expect(el.open).to.be.true;
    await afterShow;

    const afterHide = oneEvent(el, "lr-after-hide");
    el.hide();
    expect(el.open).to.be.false;
    await afterHide;

    expect(order).to.deep.equal([
      "lr-show",
      "lr-after-show",
      "lr-hide",
      "lr-after-hide",
    ]);
  });

  it("vetoing lr-show keeps the drawer closed", async () => {
    const el = (await fixture(
      html`<lr-drawer heading="Filters"><p>Body</p></lr-drawer>`
    )) as LyraDrawer;
    el.addEventListener("lr-show", (event) =>
      (event as Event).preventDefault()
    );
    el.show();
    await el.updateComplete;
    expect(el.open).to.be.false;
  });

  it("promotes an open drawer into the top layer", async () => {
    const el = (await fixture(
      html`<lr-drawer heading="Filters"><p>Body</p></lr-drawer>`
    )) as LyraDrawer;
    const afterShow = oneEvent(el, "lr-after-show");
    el.show();
    await el.updateComplete;
    expect(el.matches(":popover-open")).to.be.true;
    await afterShow;
    const afterHide = oneEvent(el, "lr-after-hide");
    el.hide();
    await afterHide;
    expect(el.matches(":popover-open")).to.be.false;
  });
});

describe("slide animation", () => {
  it("slides out with the drawer exit keyframes, not the dialog panel ones", async () => {
    const el = (await fixture(
      html`<lr-drawer heading="Filters" open><p>Body</p></lr-drawer>`
    )) as LyraDrawer;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector(
      '[part~="panel"]'
    ) as HTMLElement;
    const afterHide = oneEvent(el, "lr-after-hide");
    el.hide();
    await el.updateComplete;
    expect(
      panel
        .getAnimations()
        .some((animation) => animation.id === "drawer.hideEnd")
    ).to.be.true;
    await afterHide;
    const afterShow = oneEvent(el, "lr-after-show");
    el.show();
    await el.updateComplete;
    expect(
      panel
        .getAnimations()
        .some((animation) => animation.id === "drawer.showEnd")
    ).to.be.true;
    await afterShow;
  });

  it("slides out along the block axis for top/bottom placements", async () => {
    const el = (await fixture(
      html`<lr-drawer heading="Filters" placement="bottom" open
        ><p>Body</p></lr-drawer
      >`
    )) as LyraDrawer;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector(
      '[part~="panel"]'
    ) as HTMLElement;
    const afterHide = oneEvent(el, "lr-after-hide");
    el.hide();
    await el.updateComplete;
    expect(
      panel
        .getAnimations()
        .some((animation) => animation.id === "drawer.hideBottom")
    ).to.be.true;
    await afterHide;
  });

  it("reads its duration from the shared panel-duration knob, so reduced motion still settles", async () => {
    const el = (await fixture(
      html`<lr-drawer heading="Filters"><p>Body</p></lr-drawer>`
    )) as LyraDrawer;
    el.style.setProperty("--lr-duration-base", "0.001ms");
    const afterShow = oneEvent(el, "lr-after-show");
    el.show();
    await afterShow;
    const afterHide = oneEvent(el, "lr-after-hide");
    el.hide();
    await afterHide;
    expect(el.open).to.be.false;
  });

  it("selects an RTL keyframe override from the placement-specific drawer namespace", async () => {
    const el = (await fixture(
      html`<lr-drawer dir="rtl" placement="start" heading="Filters"
        ><p>Body</p></lr-drawer
      >`
    )) as LyraDrawer;
    const releasePanel = setAnimation(el, "drawer.showStart", {
      keyframes: [
        { transform: "translateX(-14px)" },
        { transform: "translateX(0)" },
      ],
      rtlKeyframes: [
        { transform: "translateX(14px)" },
        { transform: "translateX(0)" },
      ],
      options: { duration: 10_000 },
    });
    const releaseBackdrop = setAnimation(el, "drawer.overlay.show", null);
    const releasePanelHide = setAnimation(el, "drawer.hideStart", null);
    const releaseBackdropHide = setAnimation(el, "drawer.overlay.hide", null);
    try {
      const shown = el.show();
      await el.updateComplete;
      const panel = el.shadowRoot!.querySelector(
        '[part~="panel"]'
      ) as HTMLElement;
      const animation = panel
        .getAnimations()
        .find((candidate) => candidate.id === "drawer.showStart");
      expect(animation?.id).to.equal("drawer.showStart");
      const effect = animation?.effect;
      if (!(effect instanceof KeyframeEffect)) {
        throw new Error('expected drawer.showStart to use a KeyframeEffect');
      }
      expect(
        String(effect.getKeyframes()[0]?.['transform'])
      ).to.include("14px");
      expect(
        String(effect.getKeyframes()[0]?.['transform']).includes(
          "-14px"
        )
      ).to.equal(false);
      animation?.finish();
      await shown;
      await el.hide();
    } finally {
      releaseBackdropHide();
      releasePanelHide();
      releaseBackdrop();
      releasePanel();
    }
  });
});

// --- dark-mode panel separation -----------------------------------------------------
//
// lr-drawer inherits lr-dialog's [part~="panel"] rule, so the same dark-mode failure applies: a
// panel painted with the page surface token is the same near-black as the page behind it and the
// open drawer reads as a scrim with floating text. Both colours are read back at runtime from the
// component's own scope -- a hardcoded literal here would assert the generated palette instead of
// this component's token wiring.

let darkThemeSheetPromise: Promise<CSSStyleSheet> | undefined;

function loadThemeSheet(): Promise<CSSStyleSheet> {
  darkThemeSheetPromise ??= fetch(
    new URL("../../../theme.css", import.meta.url)
  )
    .then((response) => response.text())
    .then((text) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(text);
      return sheet;
    });
  return darkThemeSheetPromise;
}

async function withThemeCss<T>(run: () => Promise<T>): Promise<T> {
  const sheet = await loadThemeSheet();
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  try {
    return await run();
  } finally {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
      (adopted) => adopted !== sheet
    );
  }
}

// Resolve token syntax through CSS, then compare RGBA bytes independently of color serialization.
function toComputedColor(rawTokenValue: string): [number, number, number, number] {
  expect(rawTokenValue, 'color token resolved').to.not.equal('');
  expect(CSS.supports('background-color', rawTokenValue), 'color token is valid').to.equal(true);
  const probe = document.createElement("div");
  probe.style.backgroundColor = rawTokenValue;
  document.body.append(probe);
  try {
    return toRgba(getComputedStyle(probe).backgroundColor);
  } finally {
    probe.remove();
  }
}

it("paints its panel a surface distinct from the page surface in dark mode", async () => {
  await withThemeCss(async () => {
    const wrapper = (await fixture(
      html`<div class="lr-dark" data-lr-surface="solid">
        <lr-drawer heading="Filters" open><p>Body</p></lr-drawer>
      </div>`
    )) as HTMLElement;
    const el = wrapper.querySelector("lr-drawer") as LyraDrawer;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector(
      '[part~="panel"]'
    ) as HTMLElement;

    const pageSurface = toComputedColor(
      getComputedStyle(el).getPropertyValue("--lr-color-surface").trim()
    );
    const overlaySurface = toComputedColor(
      getComputedStyle(el).getPropertyValue("--lr-color-surface-overlay").trim()
    );
    const panelBackground = toRgba(getComputedStyle(panel).backgroundColor);

    expect(pageSurface[3], 'page surface is opaque').to.equal(255);
    expect(overlaySurface[3], 'overlay surface is opaque').to.equal(255);
    expect(panelBackground[3], 'Solid panel is opaque').to.equal(255);
    expect(
      overlaySurface,
      "dark mode moves the overlay surface off the page surface"
    ).to.not.deep.equal(pageSurface);

    expect(panelBackground).to.deep.equal(overlaySurface);
    expect(panelBackground).to.not.deep.equal(pageSurface);
    el.close("api");
  });
});

// Same normalization trick as toComputedColor, for the elevation scale: a shadow token expands to
// a length triple plus an rgb(), while computed boxShadow reorders it and resolves the colour.
function toComputedShadow(rawTokenValue: string): string {
  const probe = document.createElement("div");
  probe.style.boxShadow = rawTokenValue;
  document.body.append(probe);
  try {
    return getComputedStyle(probe).boxShadow;
  } finally {
    probe.remove();
  }
}

it("steps its edge-anchored panel back to the lower modal tier, overriding the dialog rule", async () => {
  const el = (await fixture(
    html`<lr-drawer heading="Filters" open><p>Body</p></lr-drawer>`
  )) as LyraDrawer;
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
  const scope = getComputedStyle(el);

  const drawerTier = toComputedShadow(
    scope.getPropertyValue("--lr-shadow-l").trim()
  );
  const dialogTier = toComputedShadow(
    scope.getPropertyValue("--lr-shadow-xl").trim()
  );

  expect(drawerTier, "the l step resolved").to.not.equal("none");
  // Proves the drawer sheet really lands after the inherited dialog panel rule -- if the override
  // silently lost the cascade, the panel would still carry lr-dialog's xl step.
  expect(drawerTier, "l and xl are distinct steps").to.not.equal(dialogTier);
  expect(getComputedStyle(panel).boxShadow).to.equal(drawerTier);
  // Only the default steps down: a consumer modal elevation still reaches the drawer panel.
  el.style.setProperty("--lr-overlay-shadow-modal", "none");
  expect(getComputedStyle(panel).boxShadow).to.equal("none");
  el.close("api");
});

describe("inherited dialog size property", () => {
  const maxInlineSizeFor = async (size?: string): Promise<string> => {
    const el = (await fixture(
      size == null
        ? html`<lr-drawer open label="Filters"><p>Body</p></lr-drawer>`
        : html`<lr-drawer open label="Filters" size=${size}><p>Body</p></lr-drawer>`
    )) as LyraDrawer;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    return getComputedStyle(panel).maxInlineSize;
  };

  it("renders the panel at its pre-existing default width when size is left unset (regression)", async () => {
    const el = (await fixture(html`<lr-drawer open label="Filters"><p>Body</p></lr-drawer>`)) as LyraDrawer;
    await el.updateComplete;
    expect(el.size, "size defaults to the pre-existing m tier without markup authoring it").to.equal("m");
    // The m tier's cap (32rem) is looser than the panel's own default inline-size formula
    // (24rem), so it stays a no-op and the rendered width is unchanged from before size was
    // wired up on the drawer's max-inline-size.
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
    expect(panel.getBoundingClientRect().width).to.equal(24 * remPx);
  });

  it("caps the panel's max-inline-size with the inherited size tier instead of leaving it inert", async () => {
    const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
    expect(await maxInlineSizeFor("2xs")).to.equal(`min(${20 * remPx}px, 100%)`);
    expect(await maxInlineSizeFor("xl")).to.equal(`min(${48 * remPx}px, 100%)`);
  });

  it("still honors an explicit --lr-dialog-max-width override over the size tier", async () => {
    const el = (await fixture(
      html`<lr-drawer open label="Filters" size="2xs" style="--lr-dialog-max-width: 500px"><p>Body</p></lr-drawer>`
    )) as LyraDrawer;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    expect(getComputedStyle(panel).maxInlineSize).to.equal("min(500px, 100%)");
  });
});

describe("contained drawer compatibility", () => {
  it("lets pointer input reach content beside the contained panel", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="position: relative; inline-size: 600px; block-size: 300px;">
        <button id="beside" style="position: absolute; inset-inline-start: 8px; inset-block-start: 8px;">Beside</button>
        <lr-drawer contained open label="Filters" style="--lr-drawer-width: 200px"><button>Inside</button></lr-drawer>
      </div>
    `);
    await (wrapper.querySelector("lr-drawer") as LyraDrawer).updateComplete;
    const box = wrapper.querySelector("#beside")!.getBoundingClientRect();
    expect(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)?.id).to.equal("beside");
  });

  it("returns focus to the opener when it closes with focus inside", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="position: relative; inline-size: 500px; block-size: 300px;">
        <button id="opener">Filters</button>
        <lr-drawer contained label="Filters"><button id="inside">Inside</button></lr-drawer>
      </div>
    `);
    const el = wrapper.querySelector("lr-drawer") as LyraDrawer;
    const opener = wrapper.querySelector<HTMLButtonElement>("#opener")!;
    await focusByKeyboard(opener);
    await el.show();
    await focusByKeyboard(wrapper.querySelector<HTMLButtonElement>("#inside")!);
    await el.hide();
    await waitUntil(() => document.activeElement === opener, "focus fell out of the closed drawer");
  });

  it("renders in its containing block without modal ownership, overlay, or Escape dismissal", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="position: relative; inline-size: 500px; block-size: 300px;">
        <lr-drawer contained open label="Filters"
          ><button>Inside</button></lr-drawer
        >
      </div>
    `);
    const el = wrapper.querySelector("lr-drawer") as LyraDrawer;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector(
      '[part~="panel"]'
    ) as HTMLElement;
    const backdrop = el.shadowRoot!.querySelector(
      '[part~="backdrop"]'
    ) as HTMLElement;
    expect(getComputedStyle(el).position).to.equal("absolute");
    expect(panel.hasAttribute("aria-modal")).to.equal(false);
    expect(getComputedStyle(backdrop).display).to.equal("none");
    expect(pageOverflow()).to.equal("");
    expect(el.matches(":popover-open")).to.equal(false);

    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
    await el.updateComplete;
    expect(el.open).to.equal(true);
  });

  it("restores modal behavior when contained is unset while open", async () => {
    const el = (await fixture(
      html`<lr-drawer contained open label="Filters"
        ><button>Inside</button></lr-drawer
      >`
    )) as LyraDrawer;
    el.contained = false;
    await el.updateComplete;
    expect(
      (
        el.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement
      ).getAttribute("aria-modal")
    ).to.equal("true");
    expect(pageOverflow()).to.equal("hidden");
    await el.hide();
  });

  it("maps --size to the active drawer axis", async () => {
    const el = (await fixture(
      html`<lr-drawer contained open label="Filters" style="--size: 320px"
        ><p>Body</p></lr-drawer
      >`
    )) as LyraDrawer;
    const panel = el.shadowRoot!.querySelector(
      '[part~="panel"]'
    ) as HTMLElement;
    expect(getComputedStyle(panel).inlineSize).to.equal("320px");
  });

  it("keeps inherited dialog width hooks effective for side drawers", async () => {
    const el = (await fixture(html`
      <lr-drawer
        contained
        open
        label="Filters"
        style="--lr-dialog-width: 200px; --lr-dialog-max-width: 220px"
        ><p>Body</p></lr-drawer
      >
    `)) as LyraDrawer;
    const panel = el.shadowRoot!.querySelector(
      '[part~="panel"]'
    ) as HTMLElement;

    expect(getComputedStyle(panel).inlineSize).to.equal("200px");
    el.style.setProperty("--lr-dialog-width", "300px");
    expect(panel.getBoundingClientRect().width).to.equal(220);
  });

  it("preserves focused drawer content when an open modal becomes contained", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <button id="opener">Open</button>
        <lr-drawer
          label="Filters"
          style="--show-duration: 0ms; --hide-duration: 0ms"
        >
          <button id="inside">Inside</button>
        </lr-drawer>
      </div>
    `);
    const opener = wrapper.querySelector<HTMLButtonElement>("#opener")!;
    const inside = wrapper.querySelector<HTMLButtonElement>("#inside")!;
    const el = wrapper.querySelector<LyraDrawer>("lr-drawer")!;
    opener.focus();
    await el.show();
    inside.focus();

    el.contained = true;
    await el.updateComplete;

    expect(document.activeElement?.id).to.equal("inside");
    await el.hide();
  });

  it("preserves focused drawer content when an open contained drawer becomes modal", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <button id="opener">Open</button>
        <lr-drawer
          contained
          open
          label="Filters"
          style="--show-duration: 0ms; --hide-duration: 0ms"
        >
          <button id="inside">Inside</button>
        </lr-drawer>
      </div>
    `);
    const inside = wrapper.querySelector<HTMLButtonElement>("#inside")!;
    const el = wrapper.querySelector<LyraDrawer>("lr-drawer")!;
    inside.focus();

    el.contained = false;
    await el.updateComplete;

    expect(document.activeElement?.id).to.equal("inside");
    await el.hide();
  });

  it("does not restore the opener during a mode change when the focused target was removed", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <button id="opener">Open</button>
        <lr-drawer
          label="Filters"
          style="--show-duration: 0ms; --hide-duration: 0ms"
        >
          <button id="inside">Inside</button>
        </lr-drawer>
      </div>
    `);
    const opener = wrapper.querySelector<HTMLButtonElement>("#opener")!;
    const inside = wrapper.querySelector<HTMLButtonElement>("#inside")!;
    const el = wrapper.querySelector<LyraDrawer>("lr-drawer")!;
    opener.focus();
    await el.show();
    inside.focus();
    inside.remove();

    el.contained = true;
    await el.updateComplete;

    expect(el.open).to.equal(true);
    expect(document.activeElement?.id).to.not.equal("opener");
    await el.hide();
  });
});

it('returns focus to an opener the host hides while open and re-shows after lr-hide', async () => {
  const opener = document.createElement('button');
  opener.type = 'button';
  opener.id = 'drawer-opener';
  opener.textContent = 'Open';
  document.body.append(opener);
  const el = await fixture<LyraDrawer>(html`
    <lr-drawer label="Filters" style="--show-duration: 0ms; --hide-duration: 0ms">
      <button id="drawer-inside" type="button">Inside</button>
    </lr-drawer>
  `);
  const onShow = (): void => {
    opener.style.visibility = 'hidden';
  };
  const onHide = (): void => {
    requestAnimationFrame(() => {
      opener.style.visibility = '';
    });
  };
  el.addEventListener('lr-show', onShow);
  el.addEventListener('lr-hide', onHide);
  try {
    opener.focus();
    await el.show();
    expect(document.activeElement?.id).to.equal('drawer-inside');
    await sendKeys({ press: 'Escape' });
    await el.updateComplete;
    expect(el.open).to.equal(false);
    await waitUntil(
      () => document.activeElement === opener,
      `focus stayed on ${document.activeElement?.localName ?? 'null'}`,
    );
  } finally {
    el.removeEventListener('lr-show', onShow);
    el.removeEventListener('lr-hide', onHide);
    opener.remove();
  }
});

describe('lr-drawer renamed members', () => {
  const mount = async (markup: string): Promise<LyraDrawer> => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    host.innerHTML = markup;
    const el = host.firstElementChild as LyraDrawer;
    await el.updateComplete;
    return el;
  };
  const closeButtons = (el: LyraDrawer): number =>
    el.shadowRoot!.querySelectorAll('[part~="close-button"]').length;
  const panelName = (el: LyraDrawer): string | null =>
    el.shadowRoot!.querySelector('[part~="panel"]')!.getAttribute('aria-label');

  it('removes the close button with without-close and keeps deprecated without-close-button synced without reflection', async () => {
    const bare = await mount('<lr-drawer open label="Title">Body</lr-drawer>');
    expect(bare.withoutClose).to.be.false;
    expect(closeButtons(bare)).to.equal(1);
    expect(bare.hasAttribute('without-close')).to.be.false;
    expect(bare.hasAttribute('without-close-button')).to.be.false;
    await bare.close('api');

    const without = await mount('<lr-drawer open label="Title" without-close>Body</lr-drawer>');
    expect(without.withoutClose).to.be.true;
    expect(without.withoutCloseButton).to.be.true;
    expect(without.hasAttribute('without-close')).to.be.true;
    expect(without.hasAttribute('without-close-button')).to.be.false;
    expect(closeButtons(without)).to.equal(0);
    expect('closable' in without).to.equal(false);
    await expect(without).to.be.accessible();
    await without.close('api');

    const warnings = await captureDeprecationWarnings(
      [{ tag: 'lr-drawer', kind: 'property', name: 'withoutCloseButton' }],
      async () => {
        const aliased = await mount('<lr-drawer open label="Title" without-close-button>Body</lr-drawer>');
        expect(aliased.withoutClose).to.be.true;
        expect(aliased.withoutCloseButton).to.be.true;
        expect(aliased.hasAttribute('without-close')).to.be.true;
        expect(closeButtons(aliased)).to.equal(0);
        aliased.withoutCloseButton = false;
        await aliased.updateComplete;
        expect(aliased.withoutClose).to.be.false;
        expect(aliased.hasAttribute('without-close')).to.be.false;
        expect(closeButtons(aliased)).to.equal(1);
        await aliased.close('api');
      },
    );
    expect(warnings.map((warning) => warning.key)).to.deep.equal([
      'lyra-deprecated:lr-drawer:property:withoutCloseButton',
    ]);
  });

  it('names the panel through host aria-label while ignoring accessible-label', async () => {
    const canonical = await mount('<lr-drawer open aria-label="Announced">Body</lr-drawer>');
    expect(panelName(canonical)).to.equal('Announced');
    await expect(canonical).to.be.accessible();
    canonical.close('api');
    let aliased!: LyraDrawer;
    aliased = await mount('<lr-drawer open accessible-label="Announced">Body</lr-drawer>');
    await mount('<lr-drawer accessible-label="Other">Body</lr-drawer>');
    expect(panelName(aliased)).to.equal(null);
    aliased.close('api');
  });

  it('lets the host aria-label win over the retired accessible-label', async () => {
    const el = await mount('<lr-drawer open accessible-label="Alias" aria-label="Host">Body</lr-drawer>');
    expect(panelName(el)).to.equal('Host');
    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(panelName(el)).to.equal(null);
    el.close('api');
  });

  it('forwards the close control under close-button-control without its removed close-button__control alias', async () => {
    const wrapper = await fixture(html`
      <div>
        <style>
          lr-drawer.canonical::part(close-button-control) { background-color: rgb(1, 2, 3); }
          lr-drawer.alias::part(close-button__control) { background-color: rgb(4, 5, 6); }
        </style>
        <lr-drawer class="canonical" open label="Canonical">Body</lr-drawer>
        <lr-drawer class="alias" label="Alias">Body</lr-drawer>
      </div>
    `);
    const [canonical, alias] = Array.from(wrapper.querySelectorAll('lr-drawer')) as LyraDrawer[];
    await Promise.all([canonical!.updateComplete, alias!.updateComplete]);
    const control = (el: LyraDrawer): HTMLElement =>
      el.shadowRoot!.querySelector<HTMLElement>('[part~="close-button"]')!;
    expect(getComputedStyle(control(canonical!)).backgroundColor).to.equal('rgb(1, 2, 3)');
    await canonical!.close('api');
    alias!.open = true;
    await alias!.updateComplete;
    expect(getComputedStyle(control(alias!)).backgroundColor).to.not.equal('rgb(4, 5, 6)');
    await alias!.close('api');
  });
});

describe('external removal while open', () => {
  it('closes with non-cancelable unmount lr-hide and lr-close matching lr-dialog', async () => {
    const el = (await fixture(html`<lr-drawer open label="Plain">Body</lr-drawer>`)) as LyraDrawer;
    let cancelable: boolean | undefined;
    const hideReasons: string[] = [];
    const reasons: string[] = [];
    el.addEventListener('lr-hide', (event) => {
      cancelable = event.cancelable;
      hideReasons.push((event as CustomEvent<{ reason: string }>).detail.reason);
      event.preventDefault();
    });
    el.addEventListener('lr-close', (event) => reasons.push((event as CustomEvent<{ reason: string }>).detail.reason));
    el.remove();
    await Promise.resolve();
    await Promise.resolve();
    expect(cancelable, 'unmount lr-hide is non-cancelable').to.equal(false);
    expect(hideReasons).to.deep.equal(['unmount']);
    expect(reasons).to.deep.equal(['unmount']);
    expect(el.open).to.be.false;
  });
});

// See the matching lr-dialog test: with no surface chosen, the built-in Glass blurs through the
// panel's glass layer pseudo-element, so translucency never appears without a backdrop blur.
it('pairs a translucent default panel with a backdrop blur, and paints Solid opaque without one', async function () {
  if (!CSS.supports('backdrop-filter', 'blur(1px)') && !CSS.supports('-webkit-backdrop-filter', 'blur(1px)')) this.skip();
  const el = (await fixture(html`<lr-drawer label="Filters"><p>Body</p></lr-drawer>`)) as LyraDrawer;
  await el.show();
  const panel = el.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
  const layer = panel.querySelector('.glass-scroll-layer') ?? panel;
  const blurOf = (): string => {
    const before = getComputedStyle(layer, '::before');
    return before.content === 'none' ? 'none' : (before.backdropFilter || before.getPropertyValue('-webkit-backdrop-filter'));
  };
  expect(document.documentElement.hasAttribute('data-lr-surface'), 'no surface chosen').to.equal(false);
  expect(toRgba(getComputedStyle(panel).backgroundColor)[3], 'default Glass is translucent').to.be.below(255);
  expect(blurOf(), 'translucent panel blurs its backdrop').to.match(/blur\(1\dpx\)/);

  el.setAttribute('data-lr-surface', 'solid');
  expect(toRgba(getComputedStyle(panel).backgroundColor)[3], 'Solid panel is opaque').to.equal(255);
  expect(blurOf(), 'Solid panel has no backdrop blur').to.equal('none');
  await el.hide();
});

it('suppresses the browser focus outline when initial fallback focus lands on the drawer panel', async () => {
  const el = await fixture<LyraDrawer>(html`
    <lr-drawer open placement="end" label="Filters" style="--lr-duration-base: 0ms">
      <p>Static drawer copy with no focusable body controls.</p>
      <button slot="footer" type="button">Apply</button>
    </lr-drawer>
  `);
  const panel = el.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
  await waitUntil(() => el.shadowRoot!.activeElement === panel);
  expect(getComputedStyle(panel).outlineStyle).to.equal('none');
  await el.hide();
});

describe("contained drawer focus return", () => {
  it("moves focus near an opener that was removed while the drawer was open", async () => {
    const page = await fixture<HTMLElement>(html`<main><ul>
      <li><button id="one">Open one</button></li><li><button id="two">Open two</button></li></ul>
      <lr-drawer contained label="Details" style="--show-duration: 0ms; --hide-duration: 0ms"><button id="field">Field</button></lr-drawer></main>`);
    const drawer = page.querySelector<LyraDrawer>("lr-drawer")!;
    await focusByKeyboard(page.querySelector<HTMLElement>("#two")!);
    await drawer.show();
    await focusByKeyboard(page.querySelector<HTMLElement>("#field")!);
    page.querySelector("li:has(#two)")!.remove();
    await drawer.hide();
    await waitUntil(() => document.activeElement?.id === "one", "focus returns next to the removed opener");
  });
});
