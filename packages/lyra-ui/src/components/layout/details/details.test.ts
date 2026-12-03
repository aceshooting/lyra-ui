import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";
import { LitElement, type PropertyValues } from "lit";
import "../../lr-details.js";
import "../../lr-accordion.js";
import "../../lr-accordion-item.js";
import type { LyraDetails } from "../../lr-details.js";
import type { LyraAccordion } from "../../lr-accordion.js";
import type { LyraAccordionItem } from "../../lr-accordion-item.js";
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from "../../../../test/wtr-mouse.js";
import { sendKeys } from "@web/test-runner-commands";
import '../../lr-checkbox.js';
import '../../lr-badge.js';
import type { LyraCheckbox } from '../../lr-checkbox.js';

function nativeDetailsOf(el: LyraDetails): HTMLDetailsElement {
  return el.shadowRoot!.querySelector<HTMLDetailsElement>('details:not([part])')!;
}

function summaryOf(el: LyraDetails): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="summary"]')!;
}

function contentGateOf(el: LyraDetails): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!.parentElement!;
}

function afterMicrotask(): Promise<void> {
  return new Promise((resolve) => queueMicrotask(resolve));
}

for (const width of [320, 390]) {
  for (const direction of ['ltr', 'rtl']) {
    it(`keeps rich independent header actions readable with the public-parts recipe at ${width}px ${direction}`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div style=${`inline-size:${width}px`} dir=${direction}>
        <style>
          lr-details.responsive-actions::part(header-actions) {
            flex: 1 1 12rem;
            min-inline-size: min(100%, 12rem);
            padding: var(--lr-space-xs);
            box-sizing: border-box;
          }
          .details-action-group { display:flex; flex-wrap:wrap; align-items:center; gap:var(--lr-space-s); min-inline-size:0; }
          .details-action-group lr-checkbox { flex:1 1 auto; min-inline-size:0; }
        </style>
        <lr-details class="responsive-actions" summary="Settings and preferences" disabled>
          <span slot="header-actions" class="details-action-group">
            <lr-checkbox size="s">Afficher les détails de distribution</lr-checkbox>
            <lr-badge>Live</lr-badge>
          </span>
          Distribution settings.
        </lr-details>
      </div>`);
      const el = wrapper.querySelector<LyraDetails>('lr-details')!;
      const checkbox = el.querySelector<LyraCheckbox>('lr-checkbox')!;
      await el.updateComplete;
      await checkbox.updateComplete;
      const actions = el.shadowRoot!.querySelector<HTMLElement>('[part="header-actions"]')!;
      const label = checkbox.shadowRoot!.querySelector<HTMLElement>('[part~="label"]')!;
      expect(actions.getBoundingClientRect().width).to.be.at.least(192);
      expect(label.getBoundingClientRect().width).to.be.greaterThan(160);
      expect(wrapper.scrollWidth).to.be.at.most(width + 1);
      expect(summaryOf(el).getAttribute('tabindex')).to.equal('-1');
      checkbox.focus();
      await sendKeys({ press: 'Space' });
      await checkbox.updateComplete;
      expect(checkbox.checked).to.equal(true);
      expect(el.open).to.equal(false);
      el.disabled = false;
      await el.updateComplete;
      summaryOf(el).focus();
      await sendKeys({ press: 'Enter' });
      await waitUntil(() => el.open, 'summary opens independently');
      expect(checkbox.checked).to.equal(true);
      await expect(el).to.be.accessible();
    });
  }
}

it('moves public wrapper parts to the outer disclosure container while keeping native details private', async () => {
  const el = (await fixture(html`
    <lr-details summary="Projects">
      <button slot="header-actions" id="new-project" type="button">New project</button>
      <p id="project-content">Project details</p>
    </lr-details>
  `)) as LyraDetails;
  const root = el.shadowRoot!;
  const base = root.querySelector<HTMLElement>('[part~="base"][part~="details"]');
  const header = root.querySelector<HTMLElement>('[part="header"]');
  const nativeDetails = root.querySelector<HTMLDetailsElement>('details:not([part])');
  const summary = root.querySelector<HTMLElement>('[part="summary"]');
  const actions = root.querySelector<HTMLElement>('[part~="header-actions"]');
  const content = root.querySelector<HTMLElement>('[part="content"]');
  const gate = content?.parentElement;

  expect(base?.localName ?? null).to.equal('div');
  expect(header?.parentElement === base).to.equal(true);
  expect(nativeDetails?.parentElement === header).to.equal(true);
  expect(nativeDetails?.children.length ?? -1).to.equal(1);
  expect(nativeDetails?.childNodes.length ?? -1).to.equal(1);
  expect(nativeDetails?.firstElementChild?.localName ?? null).to.equal('summary');
  expect(summary?.parentElement === nativeDetails).to.equal(true);
  expect(actions?.parentElement === header).to.equal(true);
  expect(nativeDetails?.nextElementSibling === actions).to.equal(true);
  expect(gate?.localName ?? null).to.equal('div');
  expect(gate?.hasAttribute('part') ?? true).to.equal(false);
  expect(summary?.getAttribute('aria-controls') ?? null).to.equal(gate?.id ?? null);

  const controlsId = summary?.getAttribute('aria-controls') ?? null;
  el.open = true;
  await el.updateComplete;
  el.open = false;
  await el.updateComplete;
  expect(summary?.getAttribute('aria-controls') ?? null).to.equal(controlsId);
});

it("renders a disclosure panel and reports its state", async () => {
  const el = (await fixture(
    html`<lr-details summary="More">Content</lr-details>`
  )) as LyraDetails;
  const summary = summaryOf(el);
  expect(summary.getAttribute("aria-expanded")).to.equal("false");
  el.open = true;
  await el.updateComplete;
  expect(nativeDetailsOf(el).open).to.be.true;
  expect(summary.getAttribute("aria-expanded")).to.equal("true");
  await expect(el).to.be.accessible();
});

it("forwards a host aria-label to the native summary by presence and restores content naming when removed", async () => {
  const el = (await fixture(
    html`<lr-details summary="Fallback details" aria-label=""
      >Content</lr-details
    >`
  )) as LyraDetails;
  const summary = el.shadowRoot!.querySelector(
    '[part="summary"]'
  ) as HTMLElement;

  expect(summary.hasAttribute("aria-label")).to.equal(true);
  expect(summary.getAttribute("aria-label")).to.equal("");

  el.setAttribute("aria-label", "Author details");
  await el.updateComplete;
  expect(summary.getAttribute("aria-label")).to.equal("Author details");

  el.removeAttribute("aria-label");
  await el.updateComplete;
  expect(summary.hasAttribute("aria-label")).to.equal(false);
  expect(summary.textContent).to.contain("Fallback details");
});

it("does not toggle for an interactive summary child created in another realm", async () => {
  const el = (await fixture(
    html`<lr-details>Content</lr-details>`
  )) as LyraDetails;
  const iframe = document.createElement("iframe");
  document.body.append(iframe);
  try {
    const link = iframe.contentDocument!.createElement("a");
    link.slot = "summary";
    link.href = "#foreign-details-target";
    link.textContent = "Read more";
    link.addEventListener("click", (event) => event.preventDefault());
    el.append(link);
    await el.updateComplete;

    expect(
      link instanceof Element,
      "fixture really crosses constructor realms"
    ).to.equal(false);
    link.click();
    await el.updateComplete;
    expect(el.open).to.be.false;
  } finally {
    iframe.remove();
  }
});

it("closes sibling items in single-collapsible mode", async () => {
  const el = await fixture(html`<lr-accordion mode="single-collapsible">
    <lr-accordion-item expanded label="One">A</lr-accordion-item>
    <lr-accordion-item label="Two">B</lr-accordion-item>
  </lr-accordion>`);
  const panels = [
    ...el.querySelectorAll("lr-accordion-item"),
  ] as LyraAccordionItem[];
  await panels[1]!.expand();
  await Promise.all(panels.map((panel) => panel.updateComplete));
  expect(panels[0]!.expanded).to.be.false;
});

it("reconciles multiple initially-expanded items in a single mode", async () => {
  const el = await fixture(html`<lr-accordion mode="single-collapsible">
    <lr-accordion-item expanded label="One">A</lr-accordion-item>
    <lr-accordion-item expanded label="Two">B</lr-accordion-item>
  </lr-accordion>`);
  const panels = [
    ...el.querySelectorAll("lr-accordion-item"),
  ] as LyraAccordionItem[];
  await Promise.all(panels.map((panel) => panel.updateComplete));

  expect(panels.map((panel) => panel.expanded)).to.deep.equal([true, false]);
});

it("reconciles expanded items when mode changes from multiple to single", async () => {
  const el = (await fixture(html`<lr-accordion mode="multiple">
    <lr-accordion-item expanded label="One">A</lr-accordion-item>
    <lr-accordion-item expanded label="Two">B</lr-accordion-item>
  </lr-accordion>`)) as LyraAccordion;
  el.mode = "single-collapsible";
  await el.updateComplete;
  const panels = [
    ...el.querySelectorAll("lr-accordion-item"),
  ] as LyraAccordionItem[];
  await Promise.all(panels.map((panel) => panel.updateComplete));

  expect(panels.map((panel) => panel.expanded)).to.deep.equal([true, false]);
});

it("reconciles accordion listener ownership when panels are appended, removed, or moved", async () => {
  const first = await fixture(html`<lr-accordion mode="single-collapsible">
    <lr-accordion-item expanded label="One">A</lr-accordion-item>
  </lr-accordion>`);
  const second = await fixture(html`<lr-accordion mode="single-collapsible">
    <lr-accordion-item expanded label="Other">Other</lr-accordion-item>
  </lr-accordion>`);
  const original = first.querySelector(
    "lr-accordion-item"
  ) as LyraAccordionItem;
  const appended = document.createElement(
    "lr-accordion-item"
  ) as LyraAccordionItem;
  appended.label = "Two";
  first.append(appended);
  await new Promise((resolve) => setTimeout(resolve, 0));

  await appended.expand();
  expect(original.expanded).to.be.false;

  const secondSibling = second.querySelector(
    "lr-accordion-item"
  ) as LyraAccordionItem;
  second.append(appended);
  original.expanded = true;
  await new Promise((resolve) => setTimeout(resolve, 0));

  await appended.expand();
  expect(original.expanded).to.be.true;
  expect(secondSibling.expanded).to.be.false;

  appended.remove();
  await new Promise((resolve) => setTimeout(resolve, 0));
  secondSibling.expanded = true;
  await appended.expand();
  expect(secondSibling.expanded).to.be.true;
});

it("does not treat panels owned by a nested accordion as direct siblings", async () => {
  const outer = await fixture(html`<lr-accordion>
    <lr-accordion-item expanded label="Outer">Outer</lr-accordion-item>
    <lr-accordion>
      <lr-accordion-item label="Inner">Inner</lr-accordion-item>
    </lr-accordion>
  </lr-accordion>`);
  const panels = [
    ...outer.querySelectorAll("lr-accordion-item"),
  ] as LyraAccordionItem[];
  await panels[1]!.expand();
  expect(panels[0]!.expanded).to.be.true;
});

it('suppresses the localized "Details" fallback once rich content is slotted into summary', async () => {
  const el = (await fixture(
    html`<lr-details
      ><span slot="summary">Custom Label</span>Content</lr-details
    >`
  )) as LyraDetails;
  const summary = el.shadowRoot!.querySelector(
    '[part="summary"]'
  ) as HTMLElement;
  // Slotted light-DOM content isn't reparented into the shadow tree, so `textContent` on the
  // shadow part only ever reflects the shadow-side fallback text node -- it must be empty once a
  // slot="summary" child exists, or the fallback renders ahead of the real label.
  expect(summary.textContent?.trim()).to.equal("");
  expect(el.textContent?.trim()).to.equal("Custom LabelContent");
});

it("renders header actions as a summary-row sibling outside the native summary toggle", async () => {
  const el = (await fixture(html`
    <lr-details summary="Projects"
      ><button slot="header-actions" id="add">+</button>Content</lr-details
    >`)) as LyraDetails;
  const summary = el.shadowRoot!.querySelector('[part="summary"]') as HTMLElement;
  const slot = el.shadowRoot!.querySelector<HTMLElement>('slot[name="header-actions"]');
  expect(slot?.localName ?? null, "a header-actions slot must exist in the summary row").to.equal('slot');
  expect(
    summary.contains(slot),
    "header actions must not become nested interactive summary content",
  ).to.be.false;
  expect(slot?.parentElement?.previousElementSibling?.localName ?? null).to.equal('details');
});

it("keeps collapsed header actions rendered, visible, and hit-testable", async () => {
  const el = (await fixture(html`
    <lr-details summary="Projects" style="max-inline-size:400px"
      ><button slot="header-actions" id="add">+</button>Panel body</lr-details
    >`)) as LyraDetails;
  const button = el.querySelector("#add") as HTMLButtonElement;
  await el.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  expect(
    button.checkVisibility({
      checkVisibilityCSS: true,
      contentVisibilityAuto: true,
    })
  ).to.be.true;
  const rect = button.getBoundingClientRect();
  expect(
    document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)?.id
  ).to.equal("add");
});

it("lays short open content below the full summary row", async () => {
  const el = (await fixture(html`
    <lr-details open summary="Projects" style="max-inline-size:400px"
      ><span>Short panel body</span></lr-details
    >`)) as LyraDetails;
  const summary = el.shadowRoot!.querySelector('[part="summary"]') as HTMLElement;
  const content = el.shadowRoot!.querySelector('[part="content"]') as HTMLElement;
  const summaryRect = summary.getBoundingClientRect();
  const contentRect = content.getBoundingClientRect();
  expect(contentRect.left).to.be.closeTo(summaryRect.left, 1);
  expect(contentRect.top).to.be.at.least(summaryRect.bottom - 1);
});

it("does not toggle the panel when a header-actions control is activated (bug)", async () => {
  const el = (await fixture(html`
    <lr-details summary="Projects"
      ><button slot="header-actions" id="add">+</button>Content</lr-details
    >`)) as LyraDetails;
  const button = el.querySelector("#add") as HTMLButtonElement;
  let clicked = 0;
  button.addEventListener("click", () => { clicked += 1; });

  button.click();

  expect(clicked, "the header-actions button must still receive its own click").to.equal(1);
  expect(el.open, "activating a header-actions control must not also toggle the panel").to.be.false;
});

it("does not toggle when the header-actions wrapper itself is activated", async () => {
  const el = (await fixture(html`
    <lr-details summary="Projects"
      ><span slot="header-actions">Status</span>Content</lr-details
    >`)) as LyraDetails;
  const actions = el.shadowRoot!.querySelector('[part~="header-actions"]') as HTMLElement;

  actions.click();
  await el.updateComplete;

  expect(el.open).to.be.false;
});

for (const direction of ['ltr', 'rtl']) {
  it(`reclaims the entire header width when actions are absent in ${direction}`, async () => {
    const el = await fixture<LyraDetails>(html`
      <lr-details dir=${direction} style="inline-size: 400px" summary="Projects">Content</lr-details>
    `);
    const actions = el.shadowRoot!.querySelector<HTMLElement>('[part~="header-actions"]')!;
    const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
    expect(actions.hidden).to.equal(true);
    expect(getComputedStyle(actions).display, 'empty actions do not participate in flex layout').to.equal('none');
    expect(summaryOf(el).getBoundingClientRect().width).to.be.closeTo(header.getBoundingClientRect().width, 1);
  });
}

it('keeps dynamic header actions outside the summary name and toggles their wrapper with slot assignment', async () => {
  const el = (await fixture(
    html`<lr-details summary="Projects">Project body</lr-details>`
  )) as LyraDetails;
  const summary = summaryOf(el);
  const actions = el.shadowRoot!.querySelector<HTMLElement>('[part~="header-actions"]')!;

  expect(actions.hidden).to.equal(true);
  expect(getComputedStyle(actions).display).to.equal('none');
  expect(summary.textContent?.includes('New project')).to.equal(false);

  const action = document.createElement('button');
  action.id = 'dynamic-header-action';
  action.slot = 'header-actions';
  action.type = 'button';
  action.textContent = 'New project';
  el.append(action);
  await el.updateComplete;
  await afterMicrotask();

  expect(actions.hidden).to.equal(false);
  expect(getComputedStyle(actions).display).to.equal('flex');
  expect(summary.textContent?.includes('New project')).to.equal(false);
  action.remove();
  await el.updateComplete;
  await afterMicrotask();
  expect(actions.hidden).to.equal(true);
  expect(getComputedStyle(actions).display).to.equal('none');
});

it('keeps header actions keyboard-operable and outside the disabled disclosure lifecycle', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <button id="before-details" type="button">Before</button>
      <lr-details summary="Projects" disabled>
        <button id="disabled-header-action" slot="header-actions" type="button">New project</button>
        Project body
      </lr-details>
      <button id="after-details" type="button">After</button>
    </div>
  `);
  const el = wrapper.querySelector<LyraDetails>('lr-details')!;
  const action = wrapper.querySelector<HTMLButtonElement>('#disabled-header-action')!;
  let activations = 0;
  let disclosureEvents = 0;
  action.addEventListener('click', () => {
    activations += 1;
  });
  for (const eventName of ['lr-show', 'lr-hide', 'lr-toggle']) {
    el.addEventListener(eventName, () => {
      disclosureEvents += 1;
    });
  }

  expect(action.disabled).to.equal(false);
  expect(action.checkVisibility({ checkVisibilityCSS: true, contentVisibilityAuto: true })).to.equal(true);
  wrapper.querySelector<HTMLButtonElement>('#before-details')!.focus();
  await sendKeys({ press: 'Tab' });
  await waitUntil(
    () => document.activeElement?.id === 'disabled-header-action',
    'the enabled header action was not the next tab stop after a disabled disclosure summary'
  );
  await sendKeys({ press: 'Space' });
  await waitUntil(
    () => activations === 1,
    'the enabled header action did not receive native keyboard activation'
  );

  expect(el.open).to.equal(false);
  expect(disclosureEvents).to.equal(0);
});

it('places the summary before header actions in the ordinary keyboard order without adding the action to its name', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <button id="before-summary" type="button">Before</button>
      <lr-details summary="Projects">
        <button id="ordered-header-action" slot="header-actions" type="button">New project</button>
        <button id="closed-content-action" type="button">Hidden project action</button>
      </lr-details>
      <button id="after-summary" type="button">After</button>
    </div>
  `);
  const el = wrapper.querySelector<LyraDetails>('lr-details')!;
  const summary = summaryOf(el);
  const action = wrapper.querySelector<HTMLButtonElement>('#ordered-header-action')!;
  let actionClicks = 0;
  action.addEventListener('click', () => {
    actionClicks += 1;
  });

  wrapper.querySelector<HTMLButtonElement>('#before-summary')!.focus();
  await sendKeys({ press: 'Tab' });
  await waitUntil(
    () => el.shadowRoot?.activeElement === summary,
    'the native summary was not the first disclosure tab stop'
  );
  expect(summary.textContent?.includes('New project')).to.equal(false);
  await sendKeys({ press: 'Tab' });
  await waitUntil(
    () => document.activeElement?.id === 'ordered-header-action',
    'the header action did not follow the summary in tab order'
  );
  action.click();
  await el.updateComplete;

  expect(actionClicks).to.equal(1);
  expect(el.open).to.equal(false);
  await sendKeys({ press: 'Tab' });
  await waitUntil(
    () => document.activeElement?.id === 'after-summary',
    'closed findable content became an unexpected sequential tab stop'
  );
});

it('runs the disclosure lifecycle from native Enter and Space summary activation, including a veto', async () => {
  const el = (await fixture(
    html`<lr-details summary="Projects">Project body</lr-details>`
  )) as LyraDetails;
  const summary = summaryOf(el);
  const events: string[] = [];
  for (const eventName of ['lr-show', 'lr-toggle', 'lr-after-show']) {
    el.addEventListener(eventName, () => {
      events.push(eventName);
    });
  }

  summary.focus();
  await sendKeys({ press: 'Enter' });
  await waitUntil(
    () => events.includes('lr-after-show'),
    'native Enter activation did not complete the disclosure lifecycle'
  );
  expect(events).to.deep.equal(['lr-show', 'lr-toggle', 'lr-after-show']);
  expect(el.open).to.equal(true);

  await el.hide();
  el.addEventListener('lr-show', (event) => event.preventDefault(), { once: true });
  summary.focus();
  await sendKeys({ press: 'Space' });
  await afterMicrotask();
  await el.updateComplete;

  expect(el.open).to.equal(false);
  expect(nativeDetailsOf(el).open).to.equal(false);
  expect(summary.getAttribute('aria-expanded')).to.equal('false');
});

it("exposes disabled to assistive tech via aria-disabled on the summary, rendered in both states", async () => {
  const el = (await fixture(
    html`<lr-details summary="More" disabled>Content</lr-details>`
  )) as LyraDetails;
  const summary = el.shadowRoot!.querySelector(
    '[part="summary"]'
  ) as HTMLElement;
  expect(summary.getAttribute("aria-disabled")).to.equal("true");
  expect(summary.getAttribute('tabindex')).to.equal('-1');

  el.disabled = false;
  await el.updateComplete;
  expect(summary.getAttribute("aria-disabled")).to.equal("false");
  expect(summary.hasAttribute('tabindex')).to.be.false;
});

it("blocks both pointer and synthesized keyboard activation while disabled", async () => {
  const el = (await fixture(
    html`<lr-details summary="More" disabled>Content</lr-details>`
  )) as LyraDetails;
  const base = nativeDetailsOf(el);
  const summary = summaryOf(el);

  // A native <summary> synthesizes a click for Enter/Space activation, so exercising the click
  // path (which onClick guards with event.preventDefault()) covers the keyboard path too.
  summary.click();
  await el.updateComplete;
  expect(el.open).to.be.false;
  expect(base.open).to.be.false;
});

it("keeps disabled summary paint unchanged on hover and press", async () => {
  const el = (await fixture(html`
    <lr-details
      summary="More"
      disabled
      style="--lr-details-summary-hover-bg:rgb(1,2,3);--lr-details-summary-active-bg:rgb(4,5,6)"
      >Content</lr-details
    >
  `)) as LyraDetails;
  const summary =
    el.shadowRoot!.querySelector<HTMLElement>('[part="summary"]')!;
  const rest = getComputedStyle(summary).backgroundColor;
  try {
    // "hover changed nothing" cannot be polled -- an unprocessed pointer event reads exactly
    // like a correctly inert one -- so prove the pointer arrived with hoverUntilMatched() (it
    // re-reads the rect and re-dispatches until :hover really matches), then give the browser
    // two frames to apply any paint it would have applied before reading the colour back.
    await hoverUntilMatched(
      summary,
      "the disabled details summary never reported :hover"
    );
    await settlePointer();
    expect(getComputedStyle(summary).backgroundColor).to.equal(rest);
    await sendMouse({ type: "down" });
    // A press that must change nothing cannot be polled for; settle first so the read is real.
    await settlePointer();
    expect(getComputedStyle(summary).backgroundColor).to.equal(rest);
  } finally {
    await sendMouse({ type: "up" });
    await resetMouse();
  }
});

it('rotates the rendered chevron vertically under a real dir="rtl" fixture in both states', async () => {
  function chevronAngleDeg(el: HTMLElement): number {
    const matrix = new DOMMatrixReadOnly(getComputedStyle(el).transform);
    return Math.atan2(matrix.b, matrix.a) * (180 / Math.PI);
  }
  const closedWrapper = await fixture(
    html`<div dir="rtl"><lr-details summary="More">Content</lr-details></div>`
  );
  const closedIcon = (
    closedWrapper.querySelector("lr-details") as LyraDetails
  ).shadowRoot!.querySelector(".icon-fallback") as HTMLElement;
  expect(chevronAngleDeg(closedIcon)).to.be.closeTo(90, 0.01);

  const openWrapper = await fixture(
    html`<div dir="rtl">
      <lr-details summary="More" open>Content</lr-details>
    </div>`
  );
  const openIcon = (
    openWrapper.querySelector("lr-details") as LyraDetails
  ).shadowRoot!.querySelector(".icon-fallback") as HTMLElement;
  expect(chevronAngleDeg(openIcon)).to.be.closeTo(-90, 0.01);
});

it("contains an expanded long summary, content, and action in an exact 320px RTL allocation", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div dir="rtl" style="inline-size: 320px; max-inline-size: 100%;">
      <lr-details open>
        <span slot="summary"
          >عنوانتفاصيلمحليطويلجداًبدونأيفرصةللفصلالتلقائي</span
        >
        <button id="rtl-header-action" slot="header-actions" type="button">إضافة</button>
        <p>محتوىتفصيليمحليطويلجداًبدونأيفرصةللفصلالتلقائي</p>
        <button type="button">إجراءمحليطويلجداًبدونأيفرصةللفصلالتلقائي</button>
      </lr-details>
    </div>
  `);
  const el = wrapper.querySelector("lr-details") as LyraDetails;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  const summary =
    el.shadowRoot!.querySelector<HTMLElement>('[part="summary"]')!;
  const content =
    el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
  const headerAction = el.querySelector<HTMLElement>('#rtl-header-action')!;

  expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
  expect(el.scrollWidth).to.be.at.most(el.clientWidth);
  expect(base.scrollWidth).to.be.at.most(base.clientWidth);
  expect(summary.scrollWidth).to.be.at.most(summary.clientWidth);
  expect(content.scrollWidth).to.be.at.most(content.clientWidth);
  expect(getComputedStyle(base).direction).to.equal("rtl");
  const baseRect = base.getBoundingClientRect();
  const actionRect = headerAction.getBoundingClientRect();
  expect(actionRect.left).to.be.at.least(baseRect.left - 1);
  expect(actionRect.right).to.be.at.most(baseRect.right + 1);
});

it('renders a localized "Details" fallback from a .strings override when no summary/slot is supplied', async () => {
  const el = (await fixture(
    html`<lr-details .strings=${{ details: "Détails" }}>Content</lr-details>`
  )) as LyraDetails;
  const summary = el.shadowRoot!.querySelector(
    '[part="summary"]'
  ) as HTMLElement;
  expect(summary.textContent?.trim()).to.equal("Détails");
});

it("chains willUpdate() to super.willUpdate() so a mixin layered under LyraElement would still run", async () => {
  // No shared mixin actually overrides willUpdate() today, so the only way to prove the chain is
  // live (rather than grepping source text for the call) is to patch the base-class hook itself
  // -- the exact hook a future mixin would extend -- and confirm it actually fires.
  const hadOwn = Object.prototype.hasOwnProperty.call(
    LitElement.prototype,
    "willUpdate"
  );
  const original = (
    LitElement.prototype as unknown as {
      willUpdate?: (changed: PropertyValues) => void;
    }
  ).willUpdate;
  let called = false;
  (
    LitElement.prototype as unknown as {
      willUpdate: (changed: PropertyValues) => void;
    }
  ).willUpdate = function (this: LitElement, changed: PropertyValues) {
    called = true;
    original?.call(this, changed);
  };
  try {
    const el = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    await el.updateComplete;
    expect(called).to.be.true;
  } finally {
    if (hadOwn) {
      (LitElement.prototype as unknown as { willUpdate: unknown }).willUpdate =
        original;
    } else {
      delete (LitElement.prototype as unknown as { willUpdate?: unknown })
        .willUpdate;
    }
  }
});

// The matching :hover/:active half is asserted against rendered paint further down
// ("inherits independent appearance and pointer-state paint without retinting shared tokens"),
// so this covers the focus-visible half the same way: a stylesheet-text match proves only that a
// rule was authored, never that it reaches the element or survives specificity.
it("gives the summary (the real focusable/clickable surface) focus-visible treatment", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <button id="before">before</button>
      <lr-details data-lr-theme-scope
        style="--lr-focus-ring-width: 3px; --lr-focus-ring-color: rgb(1, 2, 3)"
        summary="More"
        >Content</lr-details
      >
    </div>
  `);
  const el = wrapper.querySelector("lr-details") as LyraDetails;
  await el.updateComplete;
  const summary = el.shadowRoot!.querySelector<HTMLElement>(
    '[part="summary"]'
  )!;

  // Keyboard modality is what makes :focus-visible match on a pointer-activatable summary;
  // a bare summary.focus() does not match it reliably across engines.
  wrapper.querySelector<HTMLElement>("#before")!.focus();
  await sendKeys({ press: "Tab" });
  await waitUntil(
    () => summary.matches(":focus-visible"),
    "the summary never took keyboard focus"
  );

  const ring = getComputedStyle(summary);
  expect(ring.outlineStyle).to.equal("solid");
  expect(ring.outlineWidth).to.equal("3px");
  expect(ring.outlineColor).to.equal("rgb(1, 2, 3)");
  expect(ring.outlineOffset).to.equal("-3px");
});

it("inherits independent appearance and pointer-state paint without retinting shared tokens", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div
      style="
      --lr-details-outlined-bg: rgb(1, 2, 3);
      --lr-details-outlined-border-color: rgb(4, 5, 6);
      --lr-details-filled-bg: rgb(7, 8, 9);
      --lr-details-filled-border-color: rgb(10, 11, 12);
      --lr-details-filled-outlined-bg: rgb(13, 14, 15);
      --lr-details-filled-outlined-border-color: rgb(16, 17, 18);
      --lr-details-summary-hover-bg: rgb(19, 20, 21);
      --lr-details-summary-active-bg: rgb(22, 23, 24);
    "
    >
      <lr-details appearance="outlined" summary="Outlined">Content</lr-details>
      <lr-details appearance="filled" summary="Filled">Content</lr-details>
      <lr-details appearance="filled-outlined" summary="Filled outlined"
        >Content</lr-details
      >
    </div>
  `);
  const items = [...wrapper.querySelectorAll("lr-details")] as LyraDetails[];
  await Promise.all(items.map((item) => item.updateComplete));
  const bases = items.map(
    (item) => item.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!
  );

  expect(getComputedStyle(bases[0]!).backgroundColor).to.equal("rgb(1, 2, 3)");
  expect(getComputedStyle(bases[0]!).borderTopColor).to.equal("rgb(4, 5, 6)");
  expect(getComputedStyle(bases[1]!).backgroundColor).to.equal("rgb(7, 8, 9)");
  expect(getComputedStyle(bases[1]!).borderTopColor).to.equal(
    "rgb(10, 11, 12)"
  );
  expect(getComputedStyle(bases[2]!).backgroundColor).to.equal(
    "rgb(13, 14, 15)"
  );
  expect(getComputedStyle(bases[2]!).borderTopColor).to.equal(
    "rgb(16, 17, 18)"
  );

  const summary =
    items[0]!.shadowRoot!.querySelector<HTMLElement>('[part="summary"]')!;
  try {
    await hoverUntilMatched(summary, "the details summary never reported :hover");
    await waitUntil(
      () => getComputedStyle(summary).backgroundColor === "rgb(19, 20, 21)",
      'summary background color never reached its hover value',
    );
    await sendMouse({ type: "down" });
    await waitUntil(() => getComputedStyle(summary).backgroundColor === "rgb(22, 23, 24)", 'summary background color never reached "rgb(22, 23, 24)"');
  } finally {
    await resetMouse();
  }
});

it("inherits independent gap and radius hooks across the extreme size tiers", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-details-gap: 27px; --lr-details-radius: 19px;">
      <lr-details size="2xs" summary="Small">Content</lr-details>
      <lr-details size="xl" summary="Large">Content</lr-details>
    </div>
  `);
  const items = [...wrapper.querySelectorAll("lr-details")] as LyraDetails[];
  await Promise.all(items.map((item) => item.updateComplete));

  for (const item of items) {
    const base = item.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const header =
      item.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
    expect(getComputedStyle(base).borderTopLeftRadius).to.equal("19px");
    expect(getComputedStyle(header).columnGap).to.equal("27px");
  }
});

it("shrinks the summary row's height floor at the 2xs size tier instead of staying flat at --lr-icon-button-size", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <lr-details size="2xs" summary="Small">Content</lr-details>
      <lr-details summary="Default">Content</lr-details>
    </div>
  `);
  const items = [...wrapper.querySelectorAll("lr-details")] as LyraDetails[];
  await Promise.all(items.map((item) => item.updateComplete));
  const [small, medium] = items as [LyraDetails, LyraDetails];
  const smallHeight = summaryOf(small).getBoundingClientRect().height;
  const mediumHeight = summaryOf(medium).getBoundingClientRect().height;
  // Still meets the WCAG 2.5.8 24px minimum even at the tightest tier.
  expect(smallHeight).to.be.at.least(24);
  // But no longer flat at the default tier's ~40px icon-button-size floor.
  expect(smallHeight).to.be.lessThan(mediumHeight);
});

it("frames lr-accordion with one border, not a second block-end border stacked on the last panel", async () => {
  const el = (await fixture(html`
    <lr-accordion>
      <lr-accordion-item label="One">A</lr-accordion-item>
      <lr-accordion-item label="Two">B</lr-accordion-item>
    </lr-accordion>
  `)) as LyraAccordion;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  const style = getComputedStyle(base);
  const top = Number.parseFloat(style.borderTopWidth);
  expect(top).to.be.greaterThan(0);
  expect(Number.parseFloat(style.borderBottomWidth)).to.equal(top);
  const items = [...el.querySelectorAll<HTMLElement>('lr-accordion-item')];
  const last = items[items.length - 1]!;
  expect(
    base.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom,
    'only the frame border sits below the last panel'
  ).to.be.closeTo(top, 0.51);
});

describe("unified show/hide lifecycle", () => {
  it("emits lr-show, then lr-toggle, then lr-after-show when opening", async () => {
    const el = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    const order: string[] = [];
    let openWhenShowFired: boolean | undefined;
    el.addEventListener("lr-show", () => {
      order.push("lr-show");
      openWhenShowFired = el.open;
    });
    el.addEventListener("lr-toggle", () => order.push("lr-toggle"));
    el.addEventListener("lr-after-show", () => order.push("lr-after-show"));

    const afterShow = oneEvent(el, "lr-after-show");
    el.show();
    expect(el.open).to.be.true;
    await afterShow;

    expect(order).to.deep.equal(["lr-show", "lr-toggle", "lr-after-show"]);
    expect(openWhenShowFired).to.be.false;
  });

  it("emits lr-hide, then lr-toggle, then lr-after-hide when closing", async () => {
    const el = (await fixture(
      html`<lr-details summary="More" open>Content</lr-details>`
    )) as LyraDetails;
    await el.updateComplete;
    const order: string[] = [];
    el.addEventListener("lr-hide", () => order.push("lr-hide"));
    el.addEventListener("lr-toggle", () => order.push("lr-toggle"));
    el.addEventListener("lr-after-hide", () => order.push("lr-after-hide"));

    const afterHide = oneEvent(el, "lr-after-hide");
    el.hide();
    expect(el.open).to.be.false;
    await afterHide;

    expect(order).to.deep.equal(["lr-hide", "lr-toggle", "lr-after-hide"]);
  });

  it("reports whether an accepted toggle came from a user, API call, or named peer", async () => {
    const el = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    const summary = el.shadowRoot!.querySelector(
      '[part="summary"]'
    ) as HTMLElement;

    const userToggle = oneEvent(el, "lr-toggle") as Promise<
      CustomEvent<{ expanded: boolean; source: string }>
    >;
    summary.click();
    expect((await userToggle).detail).to.deep.equal({
      expanded: true,
      source: "user",
    });

    const apiToggle = oneEvent(el, "lr-toggle") as Promise<
      CustomEvent<{ expanded: boolean; source: string }>
    >;
    await el.hide();
    expect((await apiToggle).detail).to.deep.equal({
      expanded: false,
      source: "programmatic",
    });

    const pair = await fixture<HTMLElement>(html`
      <div>
        <lr-details name="answers" summary="First" open>First panel</lr-details>
        <lr-details name="answers" summary="Second">Second panel</lr-details>
      </div>
    `);
    const [first, second] = [
      ...pair.querySelectorAll("lr-details"),
    ] as [LyraDetails, LyraDetails];
    await Promise.all([first.updateComplete, second.updateComplete]);
    const peerToggle = oneEvent(first, "lr-toggle") as Promise<
      CustomEvent<{ expanded: boolean; source: string }>
    >;
    await second.show();
    expect((await peerToggle).detail).to.deep.equal({
      expanded: false,
      source: "peer",
    });
  });

  it("honours a vetoed lr-show from the summary click, leaving the native details closed", async () => {
    const el = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    const base = nativeDetailsOf(el);
    const summary = summaryOf(el);
    let toggles = 0;
    el.addEventListener("lr-toggle", () => toggles++);
    el.addEventListener("lr-show", (event) =>
      (event as Event).preventDefault()
    );

    summary.click();
    await el.updateComplete;

    expect(el.open).to.be.false;
    expect(base.open, "a vetoed open must not leave the native panel expanded")
      .to.be.false;
    expect(el.hasAttribute("open")).to.be.false;
    expect(toggles).to.equal(0);
  });

  it("honours a vetoed lr-hide from the summary click", async () => {
    const el = (await fixture(
      html`<lr-details summary="More" open>Content</lr-details>`
    )) as LyraDetails;
    await el.updateComplete;
    const base = nativeDetailsOf(el);
    const summary = summaryOf(el);
    el.addEventListener("lr-hide", (event) =>
      (event as Event).preventDefault()
    );

    summary.click();
    await el.updateComplete;

    expect(el.open).to.be.true;
    expect(base.open).to.be.true;
    expect(el.hasAttribute("open")).to.be.true;
  });

  it("announces nothing after a vetoed lr-hide, and still settles hide()", async () => {
    const el = (await fixture(
      html`<lr-details summary="More" open>Content</lr-details>`
    )) as LyraDetails;
    await el.updateComplete;
    const seen: string[] = [];
    for (const name of ["lr-toggle", "lr-after-hide"]) {
      el.addEventListener(name, () => seen.push(name));
    }
    el.addEventListener("lr-hide", (event) =>
      (event as Event).preventDefault()
    );

    // `lr-after-hide` announces a close that happened, so a rejected request must never reach it,
    // and the rejected `hide()` must still resolve rather than hang on a settle that never comes.
    // `hideWithSource()` reads that outcome off a flag its own commit sets, mirroring
    // `beginShow()` -- the only reading that stays correct if this pair ever gains a veto-write
    // guard, where a suppressed commit leaves `defaultPrevented` false.
    await el.hide();
    await el.updateComplete;

    expect(seen, "a vetoed close announces nothing").to.deep.equal([]);
    expect(el.open).to.be.true;
    expect(el.hasAttribute("open")).to.be.true;
    expect(nativeDetailsOf(el).open).to.be.true;
  });

  it("toggles from the summary click through the lifecycle when nothing vetoes", async () => {
    const el = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    const base = nativeDetailsOf(el);
    const summary = summaryOf(el);
    let toggles = 0;
    el.addEventListener("lr-toggle", () => toggles++);

    summary.click();
    await el.updateComplete;
    expect(el.open).to.be.true;
    expect(base.open).to.be.true;

    summary.click();
    await el.updateComplete;
    expect(el.open).to.be.false;
    expect(base.open).to.be.false;
    expect(toggles, "exactly one lr-toggle per real state change").to.equal(2);
  });

  it("assigning open drives the same lifecycle, and initially-open markup emits nothing", async () => {
    let fired = 0;
    const initiallyOpen = (await fixture(
      html`<lr-details summary="More" open>Content</lr-details>`
    )) as LyraDetails;
    for (const name of [
      "lr-show",
      "lr-after-show",
      "lr-hide",
      "lr-after-hide",
      "lr-toggle",
    ]) {
      initiallyOpen.addEventListener(name, () => fired++);
    }
    await initiallyOpen.updateComplete;
    expect(fired).to.equal(0);

    const el = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    const shown = oneEvent(el, "lr-show");
    el.open = true;
    await shown;
    expect(el.open).to.be.true;

    const hidden = oneEvent(el, "lr-hide");
    el.open = false;
    await hidden;
    expect(el.open).to.be.false;
  });

  it("lr-after-show and lr-after-hide are not cancelable", async () => {
    const el = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    const shown = oneEvent(el, "lr-after-show");
    el.show();
    expect((await shown).cancelable).to.be.false;
    const hidden = oneEvent(el, "lr-after-hide");
    el.hide();
    expect((await hidden).cancelable).to.be.false;
  });

  it("never opens through show() while disabled", async () => {
    const el = (await fixture(
      html`<lr-details summary="More" disabled>Content</lr-details>`
    )) as LyraDetails;
    let fired = 0;
    el.addEventListener("lr-show", () => fired++);
    el.show();
    await el.updateComplete;
    expect(el.open).to.be.false;
    expect(fired).to.equal(0);
  });

  it('lets a nested disclosure reach an outer listener, separated only by event.target', async () => {
    const outer = (await fixture(html`<lr-details id="outer-disclosure" summary="Outer">
      Outer content.
      <lr-details id="inner-disclosure" summary="Inner">Inner content.</lr-details>
    </lr-details>`)) as LyraDetails;
    const inner = outer.querySelector('lr-details') as LyraDetails;
    await Promise.all([outer.updateComplete, inner.updateComplete]);

    // Exactly the guard the class JSDoc hands consumers: a disclosure event is scoped by
    // comparing target with currentTarget, never by trusting the event name to be this panel.
    const seen: Array<{ id: string; type: string; scoped: boolean }> = [];
    const record = (event: Event): void => {
      seen.push({
        id: (event.target as Element).id,
        type: event.type,
        scoped: event.target === event.currentTarget,
      });
    };
    for (const type of ['lr-show', 'lr-toggle', 'lr-after-show']) {
      outer.addEventListener(type, record);
    }

    await outer.show();
    await inner.show();

    expect(
      seen.map((entry) => `${entry.type}:${entry.id}`),
      'every nested disclosure event bubbles through the outer panel'
    ).to.deep.equal([
      'lr-show:outer-disclosure',
      'lr-toggle:outer-disclosure',
      'lr-after-show:outer-disclosure',
      'lr-show:inner-disclosure',
      'lr-toggle:inner-disclosure',
      'lr-after-show:inner-disclosure',
    ]);
    expect(
      seen.filter((entry) => entry.scoped).map((entry) => `${entry.type}:${entry.id}`),
      'the documented event.target === event.currentTarget guard keeps exactly the outer panel events'
    ).to.deep.equal([
      'lr-show:outer-disclosure',
      'lr-toggle:outer-disclosure',
      'lr-after-show:outer-disclosure',
    ]);
    expect(inner.open, 'the inner disclosure opened').to.be.true;
    expect(outer.open, 'the outer disclosure stayed open').to.be.true;
    await expect(outer).to.be.accessible();
  });

});

describe('findable closed-content gate', () => {
  it('keeps hostile public content styling inside a private zero-size hidden-until-found gate', async () => {
    const style = document.createElement('style');
    style.textContent = `
      lr-details::part(content) {
        display: block !important;
        min-block-size: 240px !important;
        margin-block: 48px !important;
        padding-block: 72px !important;
        background: rgb(1, 2, 3) !important;
      }
    `;
    document.head.append(style);
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <lr-details id="empty-details" summary="Projects"></lr-details>
        <lr-details id="guarded-details" summary="Projects">
          <button id="closed-content-target" type="button">Hidden project action</button>
        </lr-details>
      </div>
    `);
    const empty = wrapper.querySelector<LyraDetails>('#empty-details')!;
    const guarded = wrapper.querySelector<LyraDetails>('#guarded-details')!;
    const gate = contentGateOf(guarded);
    const emptyBase = empty.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const guardedBase = guarded.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    try {
      const gateStyle = getComputedStyle(gate);
      const gateRect = gate.getBoundingClientRect();
      expect(gate.getAttribute('hidden')).to.equal('until-found');
      expect(gate.hidden).to.equal('until-found');
      expect(gate.hasAttribute('inert')).to.equal(false);
      expect(gate.hasAttribute('aria-hidden')).to.equal(false);
      expect(gate.hasAttribute('part')).to.equal(false);
      expect(gateStyle.display).to.equal('block');
      expect(gateStyle.visibility).to.not.equal('hidden');
      expect(gateRect.height).to.equal(0);
      expect(guardedBase.getBoundingClientRect().height).to.be.closeTo(
        emptyBase.getBoundingClientRect().height,
        1
      );
      expect(
        document.elementFromPoint(gateRect.left + 1, gateRect.top + 1)?.id ?? null
      ).to.not.equal('closed-content-target');
    } finally {
      style.remove();
    }
  });

  it('opens synchronously through beforematch with the existing programmatic lifecycle', async () => {
    const el = (await fixture(
      html`<lr-details summary="Projects">Project body</lr-details>`
    )) as LyraDetails;
    const gate = contentGateOf(el);
    const summary = summaryOf(el);
    const order: string[] = [];
    let toggleDetail: { expanded: boolean; source: string } | undefined;
    el.addEventListener('lr-show', () => order.push('lr-show'));
    el.addEventListener('lr-toggle', (event) => {
      order.push('lr-toggle');
      toggleDetail = (event as CustomEvent<{ expanded: boolean; source: string }>).detail;
    });
    el.addEventListener('lr-after-show', () => order.push('lr-after-show'));
    const afterShow = oneEvent(el, 'lr-after-show');
    const beforematch = new Event('beforematch');

    gate.dispatchEvent(beforematch);

    expect(beforematch.cancelable).to.equal(false);
    expect(el.open).to.equal(true);
    expect(nativeDetailsOf(el).open).to.equal(true);
    expect(gate.hasAttribute('hidden')).to.equal(false);
    expect(summary.getAttribute('aria-expanded')).to.equal('true');
    await afterShow;
    expect(order).to.deep.equal(['lr-show', 'lr-toggle', 'lr-after-show']);
    expect(toggleDetail).to.deep.equal({
      expanded: true,
      source: 'programmatic',
    });
  });

  it('uses an ordinary hidden attribute during a rejected beforematch, then safely rearms until-found', async () => {
    const el = (await fixture(
      html`<lr-details summary="Projects">Project body</lr-details>`
    )) as LyraDetails;
    const gate = contentGateOf(el);
    el.addEventListener('lr-show', (event) => event.preventDefault());

    gate.dispatchEvent(new Event('beforematch'));

    expect(gate.getAttribute('hidden')).to.equal('');
    expect(el.open).to.equal(false);
    expect(nativeDetailsOf(el).open).to.equal(false);
    await afterMicrotask();
    expect(gate.getAttribute('hidden')).to.equal('until-found');
  });

  it('rearms a disabled disclosure after beforematch without emitting its show lifecycle', async () => {
    const el = (await fixture(
      html`<lr-details summary="Projects" disabled>Project body</lr-details>`
    )) as LyraDetails;
    const gate = contentGateOf(el);
    let showEvents = 0;
    el.addEventListener('lr-show', () => {
      showEvents += 1;
    });

    gate.dispatchEvent(new Event('beforematch'));

    expect(gate.getAttribute('hidden')).to.equal('');
    expect(el.open).to.equal(false);
    expect(showEvents).to.equal(0);
    await afterMicrotask();
    expect(gate.getAttribute('hidden')).to.equal('until-found');
  });

  it('rearms a peer-vetoed beforematch without changing either disclosure', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <lr-details name="projects" summary="Open peer" open>Peer body</lr-details>
        <lr-details name="projects" summary="Candidate">Candidate body</lr-details>
      </div>
    `);
    const [peer, candidate] = [
      ...wrapper.querySelectorAll<LyraDetails>('lr-details'),
    ] as [LyraDetails, LyraDetails];
    const gate = contentGateOf(candidate);
    let candidateToggles = 0;
    peer.addEventListener('lr-hide', (event) => event.preventDefault());
    candidate.addEventListener('lr-toggle', () => {
      candidateToggles += 1;
    });

    gate.dispatchEvent(new Event('beforematch'));

    expect(gate.getAttribute('hidden')).to.equal('');
    expect(peer.open).to.equal(true);
    expect(candidate.open).to.equal(false);
    expect(candidateToggles).to.equal(0);
    await afterMicrotask();
    expect(gate.getAttribute('hidden')).to.equal('until-found');
  });

  it('does not let a stale rejected-beforematch rearm overwrite a later accepted open', async () => {
    const el = (await fixture(
      html`<lr-details summary="Projects">Project body</lr-details>`
    )) as LyraDetails;
    const gate = contentGateOf(el);
    let veto = true;
    el.addEventListener('lr-show', (event) => {
      if (veto) event.preventDefault();
    });

    gate.dispatchEvent(new Event('beforematch'));
    expect(gate.getAttribute('hidden')).to.equal('');
    veto = false;
    const showing = el.show();
    expect(el.open).to.equal(true);
    expect(gate.hasAttribute('hidden')).to.equal(false);
    await showing;
    await afterMicrotask();

    expect(gate.hasAttribute('hidden')).to.equal(false);
    expect(summaryOf(el).getAttribute('aria-expanded')).to.equal('true');
  });

  it('rearms a rejected beforematch after a disconnect and reconnect before its microtask runs', async () => {
    const staging = document.createElement('div');
    document.body.append(staging);
    const el = (await fixture(
      html`<lr-details summary="Projects">Project body</lr-details>`
    )) as LyraDetails;
    const gate = contentGateOf(el);
    const gateId = gate.id;
    try {
      el.addEventListener('lr-show', (event) => event.preventDefault());
      gate.dispatchEvent(new Event('beforematch'));
      expect(gate.getAttribute('hidden')).to.equal('');

      // Move synchronously before the rejected handler's rearm microtask can run.
      staging.append(el);
      await el.updateComplete;
      await afterMicrotask();

      const currentGate = contentGateOf(el);
      expect(currentGate.id).to.equal(gateId);
      expect(currentGate.getAttribute('hidden')).to.equal('until-found');
      expect(el.open).to.equal(false);
    } finally {
      el.remove();
      staging.remove();
    }
  });

  it('delivers toggle and after-events for a same-task move during show or hide', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-details summary="Projects">Project body</lr-details>
      <div id="destination"></div>
    </div>`);
    const el = wrapper.querySelector('lr-details')!;
    const destination = wrapper.querySelector('#destination')!;
    await el.updateComplete;
    const events: string[] = [];
    for (const type of ['lr-show', 'lr-hide', 'lr-toggle', 'lr-after-show', 'lr-after-hide']) {
      wrapper.addEventListener(type, (event) => events.push(event.type));
    }

    const showing = el.show();
    destination.append(el);
    await showing;
    expect(el.open).to.equal(true);
    expect(events).to.deep.equal(['lr-show', 'lr-toggle', 'lr-after-show']);

    const hiding = el.hide();
    wrapper.append(el);
    await hiding;
    expect(el.open).to.equal(false);
    expect(events.slice(3)).to.deep.equal(['lr-hide', 'lr-toggle', 'lr-after-hide']);
  });

  it('suppresses pending toggle and after-events on permanent detach', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details summary="Projects">Project body</lr-details>`);
    const events: string[] = [];
    for (const type of ['lr-toggle', 'lr-after-show']) {
      el.addEventListener(type, (event) => events.push(event.type));
    }

    const showing = el.show();
    el.remove();
    await showing;

    expect(el.open).to.equal(true);
    expect(events).to.deep.equal([]);
  });

  it('suppresses an after-event when a toggle listener detaches the panel', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details summary="Projects">Project body</lr-details>`);
    let afterShows = 0;
    el.addEventListener('lr-toggle', () => el.remove(), { once: true });
    el.addEventListener('lr-after-show', () => { afterShows += 1; });

    await el.show();

    expect(el.isConnected).to.equal(false);
    expect(afterShows).to.equal(0);
  });

  it('restores a divergent private native toggle after a veto', async () => {
    const el = (await fixture(
      html`<lr-details summary="Projects">Project body</lr-details>`
    )) as LyraDetails;
    const gate = contentGateOf(el);
    const nativeDetails = nativeDetailsOf(el);
    el.addEventListener('lr-show', (event) => event.preventDefault());

    nativeDetails.open = true;
    await waitUntil(
      () => !nativeDetails.open,
      'a vetoed direct native toggle left the private details element open'
    );
    await afterMicrotask();

    expect(el.open).to.equal(false);
    expect(gate.getAttribute('hidden')).to.equal('until-found');
    expect(summaryOf(el).getAttribute('aria-expanded')).to.equal('false');
  });

  it('uses initial and hashchange fragment targets in default content without double-running after beforematch', async () => {
    const originalUrl = window.location.href;
    const targetId = `details-fragment-${Math.random().toString(36).slice(2)}`;
    try {
      window.history.replaceState(window.history.state, '', `#${targetId}`);
      const el = (await fixture(html`
        <lr-details summary="Projects">
          <p id=${targetId}>Fragment target</p>
        </lr-details>
      `)) as LyraDetails;
      await waitUntil(
        () => el.open,
        'initial fragment navigation did not reveal a default-slot descendant'
      );
      await el.hide();
      let toggles = 0;
      el.addEventListener('lr-toggle', () => {
        toggles += 1;
      });

      window.location.hash = 'different-details-fragment';
      window.location.hash = targetId;
      await waitUntil(
        () => el.open,
        'hashchange navigation did not reveal a default-slot descendant'
      );
      contentGateOf(el).dispatchEvent(new Event('beforematch'));
      await afterMicrotask();

      expect(toggles).to.equal(1);
      expect(el.open).to.equal(true);
    } finally {
      window.history.replaceState(window.history.state, '', originalUrl);
    }
  });
});

// -- size --------------------------------------------------------------------

describe("size", () => {
  const summaryOf = (el: LyraDetails): CSSStyleDeclaration =>
    getComputedStyle(
      el.shadowRoot!.querySelector('[part="summary"]') as HTMLElement
    );
  const contentOf = (el: LyraDetails): CSSStyleDeclaration =>
    getComputedStyle(
      el.shadowRoot!.querySelector('[part="content"]') as HTMLElement
    );

  const render = async (size?: string): Promise<LyraDetails> =>
    (await fixture(
      size === undefined
        ? html`<lr-details summary="More">Content</lr-details>`
        : html`<lr-details summary="More" size=${size}>Content</lr-details>`
    )) as LyraDetails;

  it('defaults to "m", and the unset default renders identically to the explicit tier', async () => {
    const unset = await render();
    const explicit = await render("m");
    expect(unset.size).to.equal("m");
    expect(unset.getAttribute("size")).to.equal("m");
    expect(summaryOf(unset).paddingBlockStart).to.equal(
      summaryOf(explicit).paddingBlockStart
    );
    expect(summaryOf(unset).fontSize).to.equal(summaryOf(explicit).fontSize);
  });

  it("grows the rendered summary rhythm and font size monotonically across the ladder", async () => {
    const measured: { padding: number; font: number; content: number }[] = [];
    for (const size of ["2xs", "xs", "s", "m", "l", "xl"] as const) {
      const el = await render(size);
      measured.push({
        padding: Number.parseFloat(summaryOf(el).paddingBlockStart),
        font: Number.parseFloat(summaryOf(el).fontSize),
        content: Number.parseFloat(contentOf(el).paddingBlockEnd),
      });
    }
    for (let i = 1; i < measured.length; i++) {
      expect(measured[i]!.padding, `summary padding tier ${i}`).to.be.at.least(
        measured[i - 1]!.padding
      );
      expect(measured[i]!.font, `summary font tier ${i}`).to.be.at.least(
        measured[i - 1]!.font
      );
      expect(measured[i]!.content, `content padding tier ${i}`).to.be.at.least(
        measured[i - 1]!.content
      );
    }
    expect(measured.at(-1)!.padding, "xl padding beats 2xs").to.be.greaterThan(
      measured[0]!.padding
    );
    expect(measured.at(-1)!.font, "xl font beats 2xs").to.be.greaterThan(
      measured[0]!.font
    );
  });

  it("accepts the Web Awesome size spellings as exact synonyms of the step names", async () => {
    for (const [step, alias] of [
      ["s", "small"],
      ["m", "medium"],
      ["l", "large"],
    ] as const) {
      const stepped = summaryOf(await render(step));
      const aliased = summaryOf(await render(alias));
      expect(aliased.paddingBlockStart, `${alias} padding`).to.equal(
        stepped.paddingBlockStart
      );
      expect(aliased.fontSize, `${alias} font`).to.equal(stepped.fontSize);
    }
  });

  it("stays accessible and keyboard-operable at the smallest tier", async () => {
    const el = await render("2xs");
    await expect(el).to.be.accessible();
    const summary = el.shadowRoot!.querySelector(
      '[part="summary"]'
    ) as HTMLElement;
    summary.click();
    await el.updateComplete;
    expect(el.open).to.be.true;
  });
});

describe("Web Awesome disclosure surface", () => {
  it("defaults and reflects appearance/icon placement while preserving the Lyra size default", async () => {
    const el = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    expect(el.appearance).to.equal("outlined");
    expect(el.getAttribute("appearance")).to.equal("outlined");
    expect(el.iconPlacement).to.equal("end");
    expect(el.getAttribute("icon-placement")).to.equal("end");
    expect(el.size).to.equal("m");
  });

  it("groups same-name details in one root and leaves other names alone", async () => {
    const wrapper = await fixture(html`<div>
      <lr-details name="faq" summary="One" open>One</lr-details>
      <lr-details name="faq" summary="Two">Two</lr-details>
      <lr-details name="other" summary="Other" open>Other</lr-details>
    </div>`);
    const [one, two, other] = [
      ...wrapper.querySelectorAll("lr-details"),
    ] as [LyraDetails, LyraDetails, LyraDetails];

    await two.show();

    expect(one.open).to.be.false;
    expect(two.open).to.be.true;
    expect(other.open).to.be.true;
    expect(nativeDetailsOf(two).name).to.equal("faq");
  });

  it("reconciles a live name change with changed-disclosure-wins semantics", async () => {
    const wrapper = await fixture(html`<div>
      <lr-details
        id="rename-first"
        name="faq"
        summary="One"
        open
        style="--hide-duration: 1ms"
        >One</lr-details
      >
      <lr-details id="rename-winner" name="other" summary="Two" open
        >Two</lr-details
      >
    </div>`);
    const first = wrapper.querySelector<LyraDetails>("#rename-first")!;
    const winner = wrapper.querySelector<LyraDetails>("#rename-winner")!;
    const peerToggle = oneEvent(first, "lr-toggle") as Promise<
      CustomEvent<{ expanded: boolean; source: string }>
    >;

    winner.name = "faq";
    await winner.updateComplete;

    expect(first.open).to.be.false;
    expect(winner.open).to.be.true;
    expect(winner.name).to.equal("faq");
    expect((await peerToggle).detail).to.deep.equal({
      expanded: false,
      source: "peer",
    });
  });

  it("rejects a live name change when a conflicting peer vetoes its close", async () => {
    const wrapper = await fixture(html`<div>
      <lr-details name="locked" summary="Locked" open>Locked</lr-details>
      <lr-details name="other" summary="Candidate" open>Candidate</lr-details>
    </div>`);
    const [locked, candidate] = [
      ...wrapper.querySelectorAll("lr-details"),
    ] as [LyraDetails, LyraDetails];
    locked.addEventListener("lr-hide", (event) => event.preventDefault());

    candidate.name = "locked";
    await candidate.updateComplete;

    expect(locked.open).to.be.true;
    expect(candidate.open).to.be.true;
    expect(candidate.name).to.equal("other");
    expect(candidate.getAttribute("name")).to.equal("other");
  });

  it("reconciles open named disclosures after moving into another shadow root", async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <div id="details-root"></div>
      <lr-details id="details-moving" name="faq" summary="Moving" open
        >Moving</lr-details
      >
    </div>`);
    const host = wrapper.querySelector<HTMLElement>("#details-root")!;
    const shadow = host.attachShadow({ mode: "open" });
    const incumbent = document.createElement("lr-details") as LyraDetails;
    incumbent.name = "faq";
    incumbent.summary = "Incumbent";
    incumbent.open = true;
    incumbent.style.setProperty("--hide-duration", "1ms");
    shadow.append(incumbent);
    await incumbent.updateComplete;
    const moving = wrapper.querySelector<LyraDetails>("#details-moving")!;

    shadow.append(moving);
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    await Promise.all([incumbent.updateComplete, moving.updateComplete]);

    expect(incumbent.open).to.be.false;
    expect(moving.open).to.be.true;
  });

  it("keeps a named group single-open when an existing peer vetoes its hide", async () => {
    const wrapper = await fixture(html`<div>
      <lr-details name="faq" summary="One" open>One</lr-details>
      <lr-details name="faq" summary="Two">Two</lr-details>
    </div>`);
    const [one, two] = [
      ...wrapper.querySelectorAll("lr-details"),
    ] as [LyraDetails, LyraDetails];
    one.addEventListener("lr-hide", (event) => event.preventDefault());

    await two.show();

    expect(one.open).to.be.true;
    expect(two.open).to.be.false;
  });

  it("returns promises from show()/hide() that settle after the matching after-event", async () => {
    const el = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    const events: string[] = [];
    el.addEventListener("lr-after-show", () => events.push("show"));
    el.addEventListener("lr-after-hide", () => events.push("hide"));

    const showing = el.show();
    expect(showing).to.be.instanceOf(Promise);
    await showing;
    expect(events).to.deep.equal(["show"]);

    const hiding = el.hide();
    expect(hiding).to.be.instanceOf(Promise);
    await hiding;
    expect(events).to.deep.equal(["show", "hide"]);
  });

  it("exposes header/icon parts and switches between custom expand/collapse icon slots", async () => {
    const el = (await fixture(html`<lr-details summary="More">
      <span slot="expand-icon">plus</span>
      <span slot="collapse-icon">minus</span>
      Content
    </lr-details>`)) as LyraDetails;
    expect(el.shadowRoot!.querySelector('[part="header"]')).to.exist;
    const icon = el.shadowRoot!.querySelector('[part~="icon"]') as HTMLElement;
    expect(icon != null).to.equal(true);
    expect(icon.part.contains("summary-icon")).to.be.true;
    expect(el.shadowRoot!.querySelector('slot[name="expand-icon"]')).to.exist;

    await el.show();
    expect(el.shadowRoot!.querySelector('slot[name="collapse-icon"]')).to.exist;
  });

  it("publishes the animating custom state only while a transition is settling", async () => {
    const el = (await fixture(html`<lr-details
      summary="Animation state"
      style="--show-duration: 40ms"
      >Content</lr-details
    >`)) as LyraDetails;

    const showing = el.show();
    await el.updateComplete;
    expect(el.matches(":state(animating)")).to.be.true;
    await showing;
    expect(el.matches(":state(animating)")).to.be.false;
  });

  it("places the icon at logical start and consumes the upstream --spacing hook", async () => {
    const el = (await fixture(html`<lr-details
      summary="More"
      icon-placement="start"
      style="--spacing: 13px"
      >Content</lr-details
    >`)) as LyraDetails;
    const header = el.shadowRoot!.querySelector(
      '[part="header"]'
    ) as HTMLElement;
    const icon = el.shadowRoot!.querySelector('[part~="icon"]') as HTMLElement;
    const summary = el.shadowRoot!.querySelector(
      '[part="summary"]'
    ) as HTMLElement;
    const nativeDetails = nativeDetailsOf(el);
    expect(nativeDetails.parentElement === header).to.equal(true);
    expect(
      summary.firstElementChild ===
        el.shadowRoot!.querySelector(".summary-content")
    ).to.equal(true);
    expect(getComputedStyle(icon).order).to.equal("-1");
    expect(getComputedStyle(summary).paddingInlineStart).to.equal("13px");
  });

  it('tunes summary and content padding independently via the new per-edge hooks, unset by default', async () => {
    const baseline = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    const baselineSummary = getComputedStyle(summaryOf(baseline));
    const baselineContent = getComputedStyle(
      baseline.shadowRoot!.querySelector('[part="content"]') as HTMLElement
    );

    const summaryBlockOnly = (await fixture(html`<lr-details
      summary="More"
      style="--lr-details-summary-padding-block: 30px;"
      >Content</lr-details
    >`)) as LyraDetails;
    const tunedSummary = getComputedStyle(summaryOf(summaryBlockOnly));
    const untouchedContent = getComputedStyle(
      summaryBlockOnly.shadowRoot!.querySelector(
        '[part="content"]'
      ) as HTMLElement
    );
    expect(tunedSummary.paddingBlockStart).to.equal('30px');
    expect(tunedSummary.paddingInlineStart).to.equal(
      baselineSummary.paddingInlineStart
    );
    expect(untouchedContent.paddingBlockEnd).to.equal(
      baselineContent.paddingBlockEnd
    );
    expect(untouchedContent.paddingInlineStart).to.equal(
      baselineContent.paddingInlineStart
    );

    const contentInlineOnly = (await fixture(html`<lr-details
      summary="More"
      style="--lr-details-content-padding-inline: 40px;"
      >Content</lr-details
    >`)) as LyraDetails;
    const untouchedSummary = getComputedStyle(summaryOf(contentInlineOnly));
    const tunedContent = getComputedStyle(
      contentInlineOnly.shadowRoot!.querySelector(
        '[part="content"]'
      ) as HTMLElement
    );
    expect(tunedContent.paddingInlineStart).to.equal('40px');
    expect(tunedContent.paddingBlockEnd).to.equal(
      baselineContent.paddingBlockEnd
    );
    expect(untouchedSummary.paddingBlockStart).to.equal(
      baselineSummary.paddingBlockStart
    );
    expect(untouchedSummary.paddingInlineStart).to.equal(
      baselineSummary.paddingInlineStart
    );
  });

  it('still resolves every summary/content padding edge from --lr-details-spacing when the new per-edge hooks are unset', async () => {
    const el = (await fixture(html`<lr-details
      summary="More"
      style="--lr-details-spacing: 18px;"
      >Content</lr-details
    >`)) as LyraDetails;
    const summary = getComputedStyle(summaryOf(el));
    const content = getComputedStyle(
      el.shadowRoot!.querySelector('[part="content"]') as HTMLElement
    );
    expect(summary.paddingBlockStart).to.equal('18px');
    expect(summary.paddingInlineStart).to.equal('18px');
    expect(content.paddingBlockEnd).to.equal('18px');
    expect(content.paddingInlineStart).to.equal('18px');
  });

  it('keeps the upstream --spacing hook authoritative over the new per-edge hooks', async () => {
    const el = (await fixture(html`<lr-details
      summary="More"
      style="--spacing: 13px; --lr-details-summary-padding-block: 30px; --lr-details-content-padding-inline: 40px;"
      >Content</lr-details
    >`)) as LyraDetails;
    const summary = getComputedStyle(summaryOf(el));
    const content = getComputedStyle(
      el.shadowRoot!.querySelector('[part="content"]') as HTMLElement
    );
    expect(summary.paddingBlockStart).to.equal('13px');
    expect(summary.paddingInlineStart).to.equal('13px');
    expect(content.paddingBlockEnd).to.equal('13px');
    expect(content.paddingInlineStart).to.equal('13px');
  });

  it("does not toggle when a slotted summary link is activated", async () => {
    const el = (await fixture(html`<lr-details>
      <a slot="summary" href="#details-link-target">Read more</a>
      Content
    </lr-details>`)) as LyraDetails;
    const link = el.querySelector("a")!;
    link.addEventListener("click", (event) => event.preventDefault());
    link.click();
    await el.updateComplete;
    expect(el.open).to.be.false;
  });

  it("is accessible with custom icons, a sibling header action, grouping, and a populated open panel", async () => {
    const el = (await fixture(html`<lr-details name="faq" summary="Answer" open>
      <span slot="expand-icon" aria-hidden="true">+</span>
      <span slot="collapse-icon" aria-hidden="true">−</span>
      <button slot="header-actions" type="button">Copy answer</button>
      <p>The answer.</p>
    </lr-details>`)) as LyraDetails;
    expect(
      el.shadowRoot!.querySelector('[part="summary"]')?.textContent?.includes('Copy answer') ?? true
    ).to.equal(false);
    await expect(el).to.be.accessible();
  });
});

describe("fill chain (block-size)", () => {
  for (const nested of [false, true]) {
    for (const direction of ['ltr', 'rtl']) {
      it(`keeps ${nested ? 'nested' : 'ordinary'} disclosures intrinsically sized in an auto grid row in ${direction}`, async () => {
        const content = () => nested
          ? html`<lr-details summary="Inner" open><div style="block-size: 100px"></div></lr-details>`
          : html`<div style="block-size: 100px"></div>`;
        const wrapper = await fixture<HTMLElement>(html`
          <div dir=${direction} style="inline-size: 400px">
            <div class="grid" style="display: grid">
              <div class="row">
                <div style="block-size: 40px"></div>
                <lr-details class="subject" summary="More" open>${content()}</lr-details>
                <div class="after" style="block-size: 40px"></div>
              </div>
            </div>
            <lr-details class="reference" summary="More" open>${content()}</lr-details>
          </div>
        `);
        const subject = wrapper.querySelector<LyraDetails>('.subject')!;
        const reference = wrapper.querySelector<LyraDetails>('.reference')!;
        await Promise.all([...wrapper.querySelectorAll<LyraDetails>('lr-details')].map(el => el.updateComplete));
        const panel = subject.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
        const referencePanel = reference.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
        expect(subject.getBoundingClientRect().height, 'auto grid row does not stretch its block descendant').to.be.closeTo(reference.getBoundingClientRect().height, 1);
        expect(panel.getBoundingClientRect().height, 'content retains its intrinsic size').to.be.closeTo(referencePanel.getBoundingClientRect().height, 1);
        expect(panel.scrollHeight, 'intrinsic content needs no internal scrollbar').to.be.at.most(panel.clientHeight + 1);
        expect(wrapper.querySelector('.after')!.getBoundingClientRect().bottom, 'following sibling stays within the row').to.be.closeTo(wrapper.querySelector('.row')!.getBoundingClientRect().bottom, 1);
      });
    }
  }

  it('fills a percentage-bounded ancestor without applying its percentage twice', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="block-size: 480px; inline-size: 320px">
        <div class="allocation" style="block-size: 50%">
          <lr-details summary="More" open><div style="block-size: 400px"></div></lr-details>
        </div>
      </div>
    `);
    const el = wrapper.querySelector<LyraDetails>('lr-details')!;
    await el.updateComplete;
    const allocation = wrapper.querySelector<HTMLElement>('.allocation')!;
    const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
    expect(el.getBoundingClientRect().height).to.be.closeTo(allocation.getBoundingClientRect().height, 1);
    expect(content.scrollHeight).to.be.greaterThan(content.clientHeight);
    expect(content.getBoundingClientRect().bottom).to.be.at.most(allocation.getBoundingClientRect().bottom + 1);
  });

  for (const layout of ['grid', 'flex']) {
    it(`fills a bounded ${layout} allocation alongside a sibling`, async () => {
      const allocationStyle = layout === 'grid'
        ? 'display:grid;grid-template-rows:minmax(0,1fr) 40px'
        : 'display:flex;flex-direction:column';
      const wrapper = await fixture<HTMLElement>(html`
        <div style=${`block-size: 240px; inline-size: 320px;${allocationStyle}`}>
          <div class="allocation" style="min-block-size: 0; flex: 1 1 0">
            <lr-details summary="More" open><div style="block-size: 400px"></div></lr-details>
          </div>
          <div style="block-size: 40px;flex:0 0 40px"></div>
        </div>
      `);
      const el = wrapper.querySelector<LyraDetails>('lr-details')!;
      await el.updateComplete;
      const allocation = wrapper.querySelector<HTMLElement>('.allocation')!;
      const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
      expect(el.getBoundingClientRect().height).to.be.closeTo(200, 1);
      expect(content.scrollHeight).to.be.greaterThan(content.clientHeight);
      expect(content.getBoundingClientRect().bottom).to.be.at.most(allocation.getBoundingClientRect().bottom + 1);
    });
  }

  it('keeps short content natural inside an ordinary bounded block ancestor', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 320px">
        <div style="block-size: 240px"><lr-details class="subject" summary="More" open>Panel content</lr-details></div>
        <lr-details class="reference" summary="More" open>Panel content</lr-details>
      </div>
    `);
    const subject = wrapper.querySelector<LyraDetails>('.subject')!;
    const reference = wrapper.querySelector<LyraDetails>('.reference')!;
    await Promise.all([subject.updateComplete, reference.updateComplete]);
    expect(subject.getBoundingClientRect().height).to.be.closeTo(reference.getBoundingClientRect().height, 1);
  });

  for (const allocation of ['pixels', 'grid', 'flex']) {
    it(`fills an explicit ${allocation} host allocation even with short content`, async () => {
      const wrapperStyle = allocation === 'grid'
        ? 'display:grid;grid-template-rows:minmax(0,1fr) 40px;block-size:240px'
        : allocation === 'flex' ? 'display:flex;flex-direction:column;block-size:240px' : '';
      const hostStyle = allocation === 'pixels' ? 'block-size:200px' : 'flex:1 1 0';
      const wrapper = await fixture<HTMLElement>(html`
        <div style=${`inline-size:320px;${wrapperStyle}`}>
          <lr-details style=${hostStyle} summary="More" open>Panel content</lr-details>
          <div style="block-size:40px;flex:0 0 40px"></div>
        </div>
      `);
      const el = wrapper.querySelector<LyraDetails>('lr-details')!;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      expect(el.getBoundingClientRect().height).to.be.closeTo(200, 1);
      expect(base.getBoundingClientRect().height).to.be.closeTo(200, 1);
    });
  }

  it("fills an explicitly percentage-sized host through the base and content-gate chain", async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="block-size: 240px; inline-size: 320px">
        <lr-details style="block-size: 100%" summary="More" open>Panel content</lr-details>
      </div>
    `);
    const el = wrapper.querySelector("lr-details") as LyraDetails;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
    const gate = contentGateOf(el);
    const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
    const expected = wrapper.getBoundingClientRect().height;

    expect(el.getBoundingClientRect().height, "host").to.be.closeTo(expected, 1);
    expect(base.getBoundingClientRect().height, "base").to.be.closeTo(expected, 1);
    expect(
      header.getBoundingClientRect().height + gate.getBoundingClientRect().height,
      "header + content gate stay within the host instead of overflowing it"
    ).to.be.closeTo(expected, 2);
    expect(
      content.getBoundingClientRect().height,
      "content fills the gate it sits inside"
    ).to.be.closeTo(gate.getBoundingClientRect().height, 1);
  });

  it("lets long panel content scroll inside the content gate instead of overflowing a bounded host", async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="block-size: 160px; inline-size: 320px">
        <lr-details summary="More" open
          >${Array.from({ length: 40 }, (_, i) => html`<p>Line ${i}</p>`)}</lr-details
        >
      </div>
    `);
    const el = wrapper.querySelector("lr-details") as LyraDetails;
    await el.updateComplete;
    const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
    expect(
      content.scrollHeight,
      "content overflows its own bounded box"
    ).to.be.greaterThan(content.clientHeight);
    expect(
      content.getBoundingClientRect().bottom,
      "content stays within the bounded host instead of pushing past it"
    ).to.be.at.most(wrapper.getBoundingClientRect().bottom + 1);
  });

  it("leaves an ordinary auto-height host content-sized, so the fill chain is a no-op by default", async () => {
    const el = (await fixture(
      html`<lr-details summary="More" open>Short content</lr-details>`
    )) as LyraDetails;
    await el.updateComplete;
    const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
    expect(
      content.getBoundingClientRect().height,
      "still the intrinsic content height, not stretched to the viewport"
    ).to.be.lessThan(100);
  });

  it("still animates open and closed with the fill chain in place", async () => {
    const el = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    const gate = contentGateOf(el);
    expect(gate.getAttribute("hidden")).to.equal("until-found");

    const openEvents: string[] = [];
    for (const name of ["lr-show", "lr-toggle", "lr-after-show"]) {
      el.addEventListener(name, () => openEvents.push(name));
    }
    await el.show();
    expect(openEvents).to.deep.equal(["lr-show", "lr-toggle", "lr-after-show"]);
    expect(el.open).to.equal(true);
    expect(gate.hasAttribute("hidden")).to.equal(false);

    const closeEvents: string[] = [];
    for (const name of ["lr-hide", "lr-toggle", "lr-after-hide"]) {
      el.addEventListener(name, () => closeEvents.push(name));
    }
    await el.hide();
    expect(closeEvents).to.deep.equal(["lr-hide", "lr-toggle", "lr-after-hide"]);
    expect(el.open).to.equal(false);
    expect(gate.getAttribute("hidden")).to.equal("until-found");
  });
});

// The summary is a borderless disclosure button, so the outlined frame is its only visible
// boundary (WCAG 2.2 SC 1.4.11): it stays on the control tier even with the decorative input set.
for (const appearance of ['outlined', 'filled-outlined'] as const) {
  it(`keeps the ${appearance} frame on the --lr-color-border control tier, not the subtle tier`, async () => {
    const el = await fixture<LyraDetails>(html`
      <lr-details data-lr-theme-scope
        summary="Shipping"
        appearance=${appearance}
        style="--lr-theme-color-surface-border: rgb(10, 20, 30); --lr-theme-color-surface-border-subtle: rgb(7, 8, 9)"
        >Body</lr-details
      >
    `);
    const frame = el.shadowRoot!.querySelector<HTMLElement>("[part~='base']")!;
    expect(getComputedStyle(frame).borderTopColor).to.equal('rgb(10, 20, 30)');
  });
}

describe('empty header-actions wrapper', () => {
  it('takes no layout space so the summary spans the whole header', async () => {
    const el = await fixture<LyraDetails>(
      html`<lr-details summary="More" style="inline-size: 400px">Body</lr-details>`,
    );
    const actions = el.shadowRoot!.querySelector<HTMLElement>('[part~="header-actions"]')!;
    const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
    const summary = el.shadowRoot!.querySelector<HTMLElement>('[part="summary"]')!;
    expect(getComputedStyle(actions).display).to.equal('none');
    expect(summary.getBoundingClientRect().width).to.be.closeTo(
      header.getBoundingClientRect().width,
      1,
    );
  });
});

describe('details focus repair and summary transition', () => {
  it('moves focus to the summary when closing hides the focused content', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details summary="Advanced" open><button id="apply">Apply</button></lr-details>`);
    el.querySelector<HTMLButtonElement>('#apply')!.focus();
    await el.hide();
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('summary');
  });

  it('eases the summary fill on hover and press like its siblings', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details summary="Advanced">Body</lr-details>`);
    const style = getComputedStyle(summaryOf(el));
    expect(style.transitionProperty).to.contain('background-color');
    expect(Number.parseFloat(style.transitionDuration)).to.be.greaterThan(0);
  });
});

it('includes summary padding in the minimum hit area and grows for taller content', async () => {
  const el = await fixture<LyraDetails>(html`
    <lr-details
      style="--lr-form-control-height: 28px; --lr-details-summary-padding-block: 4px"
    >
      <span slot="summary" style="display: block; block-size: 16px">Sources</span>
      Source list
    </lr-details>
  `);
  const summary = summaryOf(el);
  expect(summary.getBoundingClientRect().height).to.equal(28);
  el.querySelector<HTMLElement>('[slot="summary"]')!.style.blockSize = '40px';
  expect(summary.getBoundingClientRect().height).to.equal(48);
});

it('rounds all summary corners in both disclosure states and supports an independent radius', async () => {
  const el = await fixture<LyraDetails>(html`
    <lr-details appearance="plain" style="--lr-details-radius: 7px" summary="Sources">
      Source list
    </lr-details>
  `);
  const summary = summaryOf(el);
  expect(getComputedStyle(summary).borderRadius).to.equal('7px');
  el.open = true;
  await el.updateComplete;
  expect(getComputedStyle(summary).borderRadius).to.equal('7px');
  el.style.setProperty('--lr-details-summary-radius', '16px');
  expect(getComputedStyle(summary).borderRadius).to.equal('16px');
});

it('applies summary type and height tokens, clamps the height at the pointer-target minimum and keeps defaults unset', async () => {
  const wrap = await fixture<HTMLElement>(html`
    <div>
      <lr-details summary="Plain">Body</lr-details>
      <lr-details
        summary="Tuned"
        style="--lr-details-summary-font-weight: 400; --lr-details-summary-color: rgb(1, 2, 3); --lr-details-summary-font-size: 11px; --lr-details-summary-min-block-size: 50px"
      >Body</lr-details>
      <lr-accordion>
        <lr-accordion-item
          label="Item"
          style="--lr-accordion-item-summary-font-weight: 400; --lr-accordion-item-summary-color: rgb(4, 5, 6); --lr-accordion-item-summary-font-size: 12px; --lr-accordion-item-summary-min-block-size: 4px"
        >Body</lr-accordion-item>
      </lr-accordion>
    </div>
  `);
  const [plain, tuned] = [...wrap.querySelectorAll('lr-details')] as [LyraDetails, LyraDetails];
  const item = wrap.querySelector('lr-accordion-item') as LyraAccordionItem;
  await Promise.all([plain.updateComplete, tuned.updateComplete, item.updateComplete]);
  const plainStyle = getComputedStyle(summaryOf(plain));
  const tunedStyle = getComputedStyle(summaryOf(tuned));
  expect(plainStyle.fontWeight).to.equal('600');
  expect(plainStyle.fontSize).to.equal(getComputedStyle(plain.shadowRoot!.querySelector('details')!).fontSize);
  expect(parseFloat(plainStyle.minBlockSize)).to.be.at.least(24);
  expect([tunedStyle.fontWeight, tunedStyle.color, tunedStyle.fontSize, tunedStyle.minBlockSize]).to.deep.equal(
    ['400', 'rgb(1, 2, 3)', '11px', '50px'],
  );
  tuned.style.setProperty('--lr-details-summary-min-block-size', '4px');
  expect(getComputedStyle(summaryOf(tuned)).minBlockSize).to.equal('24px');
  const button = getComputedStyle(item.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!);
  expect([button.fontWeight, button.color, button.fontSize, button.minBlockSize]).to.deep.equal(
    ['400', 'rgb(4, 5, 6)', '12px', '24px'],
  );
});

describe("scrollable content", () => {
  it("gives prose in a size-limited open details a named tab stop only while it overflows", async () => {
    const wrap = await fixture<HTMLElement>(html`
      <div style="display:flex; flex-direction:column; block-size:8rem">
        <lr-details open summary="Notes"><p style="margin:0; block-size:1rem">short</p></lr-details>
      </div>
    `);
    const el = wrap.querySelector("lr-details") as LyraDetails;
    await el.updateComplete;
    const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
    expect(content.hasAttribute("tabindex")).to.equal(false);
    el.querySelector("p")!.style.blockSize = "30rem";
    await waitUntil(() => content.getAttribute("tabindex") === "0", "overflowing content takes a tab stop");
    expect([content.getAttribute("role"), content.getAttribute("aria-label")]).to.deep.equal(["region", "Notes"]);
    await expect(el).to.be.accessible();
  });
});

it('coalesces requests made from its own lifecycle listeners and respects a live disabled state', async () => {
  const panel = await fixture<LyraDetails>(html`<lr-details summary="Details">Content</lr-details>`);
  let nested: Promise<void> | undefined;
  let requests = 0;
  panel.addEventListener('lr-show', () => {
    requests += 1;
    if (requests === 1) nested = panel.show();
  });
  const opening = panel.show();
  expect(nested === opening).to.equal(true);
  await opening;
  expect(requests).to.equal(1);
  expect(panel.open).to.equal(true);

  panel.addEventListener('lr-hide', event => {
    nested = panel.hide();
    event.preventDefault();
  }, { once: true });
  const closing = panel.hide();
  expect(nested === closing).to.equal(true);
  await closing;
  expect(panel.open).to.equal(true);

  await panel.hide();
  panel.addEventListener('lr-show', () => { panel.disabled = true; }, { once: true });
  await panel.show();
  expect(panel.open).to.equal(false);
});
