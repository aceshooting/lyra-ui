import '../../lr-button.js';

import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-widget.js';
import '../../lr-switch.js';
import type { LyraWidget } from '../../lr-widget.js';
import { registerLyraLocale } from '../../../internal/localization.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-widget', 'compact');

it("toggles collapsed on collapse-button click and emits lr-toggle", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" collapsible>content</lr-widget>`
  )) as LyraWidget;
  let detail: unknown;
  el.addEventListener(
    "lr-toggle",
    (e) => (detail = (e as CustomEvent).detail)
  );

  (
    el.shadowRoot!.querySelector(
      '[part="collapse-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;

  expect(el.collapsed).to.be.true;
  expect(detail).to.deep.equal({ expanded: false });
  expect(el.shadowRoot!.querySelector('[part="body"]')!.hasAttribute("hidden"))
    .to.be.true;
});

it("no longer emits the removed lr-collapse-request or lr-collapse-change events", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" collapsible>content</lr-widget>`
  )) as LyraWidget;
  const removed: string[] = [];
  el.addEventListener("lr-collapse-request", () => removed.push("lr-collapse-request"));
  el.addEventListener("lr-collapse-change", () => removed.push("lr-collapse-change"));
  const toggled: string[] = [];
  el.addEventListener("lr-toggle", () => toggled.push("lr-toggle"));
  (el.shadowRoot!.querySelector('[part="collapse-button"]') as HTMLButtonElement).click();
  await el.updateComplete;
  expect(toggled).to.have.length(1);
  expect(removed).to.have.length(0);
});

it('emits canonical toggle with expanded polarity and guards request reentry', async () => {
  const el = (await fixture(html`<lr-widget label="x" collapsible>content</lr-widget>`)) as LyraWidget;
  const button = el.shadowRoot!.querySelector('[part="collapse-button"]') as HTMLButtonElement;
  const seen: boolean[] = [];
  el.addEventListener('lr-toggle-request', (event) => {
    seen.push((event as CustomEvent<{ expanded: boolean }>).detail.expanded);
    button.click();
  });
  el.addEventListener('lr-toggle', (event) => seen.push((event as CustomEvent<{ expanded: boolean }>).detail.expanded));
  button.click();
  expect(el.collapsed).to.equal(true);
  expect(seen).to.deep.equal([false, false]);
});

it('does not overwrite an identical host collapsed write made in a toggle request', async () => {
  const el = (await fixture(html`<lr-widget label="x" collapsible>content</lr-widget>`)) as LyraWidget;
  const button = el.shadowRoot!.querySelector('[part="collapse-button"]') as HTMLButtonElement;
  let accepted = 0;
  el.addEventListener('lr-toggle-request', () => { el.collapsed = false; });
  el.addEventListener('lr-toggle', () => { accepted += 1; });
  button.click();
  expect(el.collapsed).to.equal(false);
  expect(accepted).to.equal(0);
});

it("emits a cancelable collapse request before the committed event and keeps direct assignments silent", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" collapsible>content</lr-widget>`
  )) as LyraWidget;
  const button = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLButtonElement;
  let requests = 0;
  let committed = 0;
  let request:
    | { expanded: boolean; cancelable: boolean; collapsedAtDispatch: boolean }
    | undefined;
  let change:
    | { expanded: boolean; cancelable: boolean; collapsedAtDispatch: boolean }
    | undefined;
  el.addEventListener("lr-toggle-request", (event) => {
    const requestEvent = event as CustomEvent<{ expanded: boolean }>;
    requests += 1;
    request = {
      expanded: requestEvent.detail.expanded,
      cancelable: requestEvent.cancelable,
      collapsedAtDispatch: el.collapsed,
    };
  });
  el.addEventListener("lr-toggle", (event) => {
    const changeEvent = event as CustomEvent<{ expanded: boolean }>;
    committed += 1;
    change = {
      expanded: changeEvent.detail.expanded,
      cancelable: changeEvent.cancelable,
      collapsedAtDispatch: el.collapsed,
    };
  });

  button.click();
  await el.updateComplete;

  expect(request).to.deep.equal({
    expanded: false,
    cancelable: true,
    collapsedAtDispatch: false,
  });
  expect(change).to.deep.equal({
    expanded: false,
    cancelable: false,
    collapsedAtDispatch: true,
  });

  el.collapsed = false;
  await el.updateComplete;
  expect(requests).to.equal(1);
  expect(committed).to.equal(1);
});

it("lets listeners veto a collapse request without changing or persisting the state", async () => {
  const storageKey = `widget-vetoed-collapse-${Math.random()}`;
  const fullKey = `lr-widget:${storageKey}`;
  localStorage.removeItem(fullKey);
  const el = (await fixture(
    html`<lr-widget label="x" collapsible storage-key=${storageKey}
      >content</lr-widget
    >`
  )) as LyraWidget;
  const button = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLButtonElement;
  let request:
    | { expanded: boolean; cancelable: boolean; collapsedAtDispatch: boolean }
    | undefined;
  let committed = 0;
  const veto = (event: Event): void => {
    const requestEvent = event as CustomEvent<{ expanded: boolean }>;
    request = {
      expanded: requestEvent.detail.expanded,
      cancelable: requestEvent.cancelable,
      collapsedAtDispatch: el.collapsed,
    };
    requestEvent.preventDefault();
  };
  const countCommitted = (): void => {
    committed += 1;
  };
  el.addEventListener("lr-toggle-request", veto);
  el.addEventListener("lr-toggle", countCommitted);

  try {
    button.click();
    await el.updateComplete;

    expect(request).to.deep.equal({
      expanded: false,
      cancelable: true,
      collapsedAtDispatch: false,
    });
    expect(el.collapsed).to.equal(false);
    expect(committed).to.equal(0);
    expect(localStorage.getItem(fullKey)).to.equal(null);
  } finally {
    el.removeEventListener("lr-toggle-request", veto);
    el.removeEventListener("lr-toggle", countCommitted);
    localStorage.removeItem(fullKey);
  }
});

it("keeps one collapse-button name in both states while aria-expanded carries the state", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" collapsible>content</lr-widget>`
  )) as LyraWidget;
  const btn = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLButtonElement;
  expect(btn.getAttribute("aria-expanded")).to.equal("true");
  expect(btn.getAttribute("aria-label")).to.equal("Toggle x");

  btn.click();
  await el.updateComplete;

  expect(btn.getAttribute("aria-expanded")).to.equal("false");
  expect(btn.getAttribute("aria-label")).to.equal("Toggle x");
});

it("qualifies each widget's header controls with its own label, and keeps the generic names unlabeled", async () => {
  const host = await fixture(html`<div>
    <lr-widget label="Revenue" collapsible expandable>a</lr-widget>
    <lr-widget label="Costs" collapsible expandable>b</lr-widget>
    <lr-widget collapsible expandable>c</lr-widget>
  </div>`);
  const widgets = [...host.querySelectorAll("lr-widget")] as LyraWidget[];
  await Promise.all(widgets.map((widget) => widget.updateComplete));
  const names = (part: string) => widgets.map((widget) =>
    widget.shadowRoot!.querySelector(`[part="${part}"]`)!.getAttribute("aria-label"));
  expect(names("collapse-button")).to.deep.equal(["Toggle Revenue", "Toggle Costs", "Toggle panel"]);
  expect(names("fullscreen-button")).to.deep.equal([
    "Expand Revenue to fullscreen",
    "Expand Costs to fullscreen",
    "Expand to fullscreen",
  ]);
  (widgets[0]!.shadowRoot!.querySelector('[part="fullscreen-button"]') as HTMLButtonElement).click();
  await widgets[0]!.updateComplete;
  expect(names("fullscreen-button")[0]).to.equal("Exit fullscreen: Revenue");
  widgets[0]!.fullscreen = false;
  await widgets[0]!.updateComplete;
});

it("a registered locale supplies the constant collapse-button name", async () => {
  registerLyraLocale("fr-test-widget-collapse", {
    appRailItemToggle: "Basculer {label}",
  });
  const el = (await fixture(
    html`<lr-widget label="x" collapsible locale="fr-test-widget-collapse"
      >content</lr-widget
    >`
  )) as LyraWidget;
  await el.updateComplete;
  const btn = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLButtonElement;
  expect(btn.getAttribute("aria-label")).to.equal("Basculer x");

  btn.click();
  await el.updateComplete;
  expect(btn.getAttribute("aria-label")).to.equal("Basculer x");
});

it('rotates the wrapping [part="collapse-button"] itself, not the inner svg, per the icons.ts rotation contract', async () => {
  // internal/icons.ts documents: "callers needing 'up'/'left'/'open' etc.
  // rotate the wrapping part element via CSS transform: rotate(...), not the svg."
  const el = (await fixture(
    html`<lr-widget label="x" collapsible>content</lr-widget>`
  )) as LyraWidget;
  const btn = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLElement;
  const svgEl = btn.querySelector("svg") as unknown as HTMLElement;

  expect(getComputedStyle(btn).transform).to.not.equal("none");
  expect(getComputedStyle(svgEl).transform).to.equal("none");
});

it("animates the collapse-button rotation via the CSS transition, not an instant snap", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" collapsible>content</lr-widget>`
  )) as LyraWidget;
  const btn = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLElement;

  expect(getComputedStyle(btn).transitionProperty).to.include("transform");
});

it("lets a consumer retint just the collapse-button hover fill without repainting the fullscreen-button (regression)", async () => {
  const el = (await fixture(html`
    <lr-widget
      label="x"
      collapsible
      expandable
      style="--lr-widget-collapse-button-hover-bg: rgb(0, 51, 102); --lr-widget-collapse-button-hover-color: rgb(255, 255, 255);"
      >content</lr-widget
    >
  `)) as LyraWidget;
  const collapseButton = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLElement;
  const fullscreenButton = el.shadowRoot!.querySelector(
    '[part="fullscreen-button"]'
  ) as HTMLElement;
  const fullscreenRestingBg = getComputedStyle(fullscreenButton).backgroundColor;
  try {
    await hoverUntilMatched(
      collapseButton,
      "collapse-button never reported :hover"
    );
    await waitUntil(
      () => getComputedStyle(collapseButton).backgroundColor === "rgb(0, 51, 102)",
      "collapse-button hover background never picked up the scoped cssprop"
    );
    expect(getComputedStyle(collapseButton).color).to.equal("rgb(255, 255, 255)");
  } finally {
    await resetMouse();
  }
  // The scoped token is per-button: hovering the collapse-button must not bleed into the
  // fullscreen-button's own (unset, still shared-token) resting paint.
  expect(getComputedStyle(fullscreenButton).backgroundColor).to.equal(
    fullscreenRestingBg
  );
});

it("lets a consumer retint the fullscreen-button hover fill, and mixes the pressed fill from that same scoped token, the same way view-toggle mixes its hover token", async () => {
  const el = (await fixture(html`
    <lr-widget
      label="x"
      collapsible
      expandable
      style="--lr-widget-fullscreen-button-hover-bg: rgb(0, 51, 102);"
      >content</lr-widget
    >
  `)) as LyraWidget;
  const fullscreenButton = el.shadowRoot!.querySelector(
    '[part="fullscreen-button"]'
  ) as HTMLElement;
  try {
    await hoverUntilMatched(
      fullscreenButton,
      "fullscreen-button never reported :hover"
    );
    await waitUntil(
      () => getComputedStyle(fullscreenButton).backgroundColor === "rgb(0, 51, 102)",
      "fullscreen-button hover background never picked up the scoped cssprop"
    );
    await sendMouse({ type: "down" });
    await waitUntil(
      () => getComputedStyle(fullscreenButton).backgroundColor !== "rgb(0, 51, 102)",
      "fullscreen-button pressed background never mixed away from the flat hover cssprop"
    );
  } finally {
    await sendMouse({ type: "up" });
    await resetMouse();
  }
});

it("exposes --lr-widget-collapse-button-hover-bg/-hover-color and --lr-widget-fullscreen-button-hover-bg/-hover-color, defaulting to the shared brand-quiet/brand tokens", async () => {
  const el = (await fixture(html`
    <lr-widget label="x" collapsible expandable>content</lr-widget>
  `)) as LyraWidget;
  const collapseButton = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLElement;
  const fullscreenButton = el.shadowRoot!.querySelector(
    '[part="fullscreen-button"]'
  ) as HTMLElement;
  const probe = document.createElement("span");
  probe.style.color = "var(--lr-color-brand-quiet)";
  el.shadowRoot!.append(probe);
  const sharedBrandQuiet = getComputedStyle(probe).color;
  probe.remove();
  try {
    await hoverUntilMatched(
      collapseButton,
      "collapse-button never reported :hover"
    );
    await waitUntil(
      () => getComputedStyle(collapseButton).backgroundColor === sharedBrandQuiet,
      "collapse-button hover background did not default to the shared brand-quiet token"
    );
  } finally {
    await resetMouse();
  }
  try {
    await hoverUntilMatched(
      fullscreenButton,
      "fullscreen-button never reported :hover"
    );
    await waitUntil(
      () => getComputedStyle(fullscreenButton).backgroundColor === sharedBrandQuiet,
      "fullscreen-button hover background did not default to the shared brand-quiet token"
    );
  } finally {
    await resetMouse();
  }
});

it("mirrors the collapsed collapse-button chevron under RTL", async () => {
  const el = (await fixture(html`
    <lr-widget dir="rtl" collapsible collapsed>content</lr-widget>
  `)) as LyraWidget;
  const button = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLElement;
  expect(getComputedStyle(button).transform).to.contain("matrix(-1");
});

it('hides a collapsed body that fills its widget', async () => {
  const el = await fixture<LyraWidget>(html`<lr-widget label="x" collapsible collapsed fill-body>content</lr-widget>`);
  const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  expect(getComputedStyle(body).display).to.equal('none');
  el.collapsed = false;
  await el.updateComplete;
  expect(getComputedStyle(body).display).to.equal('flex');
});
