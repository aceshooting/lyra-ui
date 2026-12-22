import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { LitElement, type PropertyValues } from 'lit';
import '../../lr-details.js';
import '../../lr-accordion.js';
import '../../lr-accordion-item.js';
import type { LyraDetails } from '../../lr-details.js';
import type { LyraAccordion } from '../../lr-accordion.js';
import type { LyraAccordionItem } from '../../lr-accordion-item.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-checkbox.js';
import '../../lr-badge.js';
import type { LyraCheckbox } from '../../lr-checkbox.js';

function nativeDetailsOf(el: LyraDetails): HTMLDetailsElement {
  return el.shadowRoot!.querySelector<HTMLDetailsElement>('details:not([part])')!;
}

function summaryOf(el: LyraDetails): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="summary"]')!;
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

it('exposes header, summary, and content-start tokens and wraps unbroken summary text with overflow-wrap: anywhere', async () => {
  const panel = await fixture<LyraDetails>(html`
    <lr-details
      open
      summary="AnExtremelyLongUnbrokenSummaryIdentifierThatMustWrapInsideNarrowDisclosures"
      style="
        inline-size: 160px;
        --lr-details-header-bg: rgb(11, 22, 33);
        --lr-details-header-border: 1px solid rgb(44, 55, 66);
        --lr-details-summary-bg: rgb(77, 88, 99);
        --lr-details-summary-font-family: monospace;
        --lr-details-content-padding-block-start: 14px;
      "
    >Content</lr-details>
  `);
  await panel.updateComplete;
  const header = panel.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
  const summary = summaryOf(panel);
  const content = panel.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
  expect(getComputedStyle(header).backgroundColor).to.equal('rgb(11, 22, 33)');
  expect(getComputedStyle(header).borderTopColor).to.equal('rgb(44, 55, 66)');
  expect(getComputedStyle(summary).backgroundColor).to.equal('rgb(77, 88, 99)');
  expect(getComputedStyle(summary).fontFamily).to.include('monospace');
  expect(getComputedStyle(summary).overflowWrap).to.equal('anywhere');
  expect(getComputedStyle(content).paddingBlockStart).to.equal('14px');
  expect(summary.scrollWidth).to.be.at.most(summary.clientWidth + 1);
});
