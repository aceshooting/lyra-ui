import { expectLabelInName } from '../../../../test/reviewed-labels.js';
import { twoFrames as nextFrames } from '../../../../test/frames.js';
import { fixture, expect, nextFrame, html } from '@open-wc/testing';
import '../../lr-tab-group.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';
import type { LyraTabGroup } from '../../lr-tab-group.js';
import type { LyraTab } from '../../lr-tab.js';
import type { LyraTabPanel } from '../../lr-tab-panel.js';
import { basic, tabButtons, elementModel } from '../../../../test/tab-group-fixtures.js';

function panels(el: LyraTabGroup): HTMLElement[] {
  return [
    ...el.shadowRoot!.querySelectorAll('[part="panel"]'),
  ] as HTMLElement[];
}

it("leaves selection and panels alone when an ancestor inerts the whole group", async () => {
  const wrapper = (await fixture(html`
    <div>
      <lr-tab-group>
        <lr-tab panel="input">Input</lr-tab>
        <lr-tab panel="preview">Preview</lr-tab>
        <lr-tab-panel name="input">Raw input</lr-tab-panel>
        <lr-tab-panel name="preview">Rendered preview</lr-tab-panel>
      </lr-tab-group>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector("lr-tab-group") as LyraTabGroup;
  await el.updateComplete;
  expect(el.active).to.equal("input");

  // A modal inerting the page behind it must not blank every panel: uniform inertness needs no
  // per-tab handling, since focus cannot be inside the group at all.
  wrapper.inert = true;
  await nextFrame();
  await el.updateComplete;

  expect(el.active).to.equal("input");
  expect(tabButtons(el)[0]!.inert).to.be.false;
  expect(panels(el)[0]!.hasAttribute("hidden")).to.be.false;
});

it("rehomes focus when the focused active tab becomes disabled", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  tabButtons(el)[0]!.focus();
  el.querySelector('lr-tab[panel="input"]')!.setAttribute("disabled", "");

  await nextFrame();
  await el.updateComplete;

  const focused = el.shadowRoot!.activeElement as HTMLElement | null;
  expect(el.active).to.equal("preview");
  expect(focused?.dataset["slot"]).to.equal("preview");
  expect(focused?.tabIndex).to.equal(0);
});

it("keeps real keyboard focus on the active tab when a tab BEFORE it is removed", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  tabButtons(el)[1]!.click();
  await el.updateComplete;
  tabButtons(el)[1]!.focus();
  expect(el.active).to.equal("preview");
  expect(el.shadowRoot!.activeElement === tabButtons(el)[1]).to.equal(true);

  el.querySelector('lr-tab[panel="input"]')!.remove();
  await nextFrame();
  await el.updateComplete;

  const focused = el.shadowRoot!.activeElement as HTMLButtonElement | null;
  expect(el.active).to.equal("preview");
  expect(focused?.dataset["slot"]).to.equal("preview");
  expect(focused?.getAttribute("aria-selected")).to.equal("true");
});

it('forwards a host aria-label to the role="tablist" element by presence', async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  const tablist = el.shadowRoot!.querySelector('[role="tablist"]')!;
  expect(tablist.hasAttribute("aria-label")).to.be.false;

  el.setAttribute("aria-label", "Editor views");
  await el.updateComplete;
  expect(el.accessibleLabel).to.equal("Editor views");
  expect(tablist.getAttribute("aria-label")).to.equal("Editor views");

  el.setAttribute("aria-label", "");
  await el.updateComplete;
  expect(tablist.hasAttribute("aria-label")).to.equal(true);
  expect(tablist.getAttribute("aria-label")).to.equal("");

  el.removeAttribute("aria-label");
  await el.updateComplete;
  expect(tablist.hasAttribute("aria-label")).to.equal(false);

  el.accessibleLabel = "";
  await el.updateComplete;
  expect(tablist.hasAttribute("aria-label")).to.equal(true);
  expect(tablist.getAttribute("aria-label")).to.equal("");

  el.accessibleLabel = null;
  await el.updateComplete;
  expect(tablist.hasAttribute("aria-label")).to.equal(false);
});

it("does not steal focus by reassigning it when the invalid-active correction happens with focus elsewhere", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  const outside = document.createElement("button");
  document.body.appendChild(outside);
  outside.focus();

  el.querySelector('lr-tab[panel="input"]')!.remove();

  await nextFrame();
  await el.updateComplete;

  expect(el.active).to.equal("preview");
  expect(document.activeElement === outside).to.equal(true);
  outside.remove();
});

it("builds one tab per <lr-tab> and activates the first enabled one", async () => {
  const el = (await fixture(elementModel())) as LyraTabGroup;
  await el.updateComplete;
  const buttons = tabButtons(el);
  expect(buttons).to.have.lengthOf(3);
  expect(el.active).to.equal("general");
  expect(buttons[0]!.getAttribute("aria-selected")).to.equal("true");
  expect(buttons[2]!.getAttribute("aria-disabled")).to.equal("true");
  await expect(el).to.be.accessible();
});

it("keeps the first element-model tab when duplicate panel names would share one panel", async () => {
  const el = (await fixture(html`
    <lr-tab-group aria-label="Workspace tabs">
      <lr-tab panel="general" active>General</lr-tab>
      <lr-tab panel="general">Duplicate general</lr-tab>
      <lr-tab-panel name="general">General body</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  await el.updateComplete;

  expect(tabButtons(el)).to.have.lengthOf(1);
  expect(panels(el)).to.have.lengthOf(1);
  expect(tabButtons(el)[0]!.dataset["slot"]).to.equal("general");
  expect(tabButtons(el)[0]!.getAttribute("aria-label")).to.equal("General");
  expect(el.active).to.equal("general");
});

it("keeps a populated disabled active closable <lr-tab> accessible on its own tag", async () => {
  const tab = (await fixture(
    html`<lr-tab panel="general" active disabled closable>General</lr-tab>`
  )) as LyraTab;
  await tab.updateComplete;
  expect(
    tab
      .shadowRoot!.querySelector('[part~="close-button"]')
      ?.getAttribute("aria-hidden")
  ).to.equal("true");
  await expect(tab).to.be.accessible();
});

it("keeps active and hidden <lr-tab-panel> instances accessible on their own tags", async () => {
  const active = (await fixture(
    html`<lr-tab-panel name="general" active
      ><button type="button">Save</button></lr-tab-panel
    >`
  )) as LyraTabPanel;
  const hidden = (await fixture(
    html`<lr-tab-panel name="advanced" hidden>Advanced settings</lr-tab-panel>`
  )) as LyraTabPanel;
  await Promise.all([active.updateComplete, hidden.updateComplete]);
  await expect(active).to.be.accessible();
  expect(hidden.hidden).to.equal(true);
  expect(
    hidden.shadowRoot!.querySelector('[part~="base"]')?.localName
  ).to.equal("div");
  await expect(hidden).to.be.accessible();
});

it("projects each <lr-tab>'s content into its own button, so the accessible name is that content", async () => {
  const el = (await fixture(elementModel())) as LyraTabGroup;
  await el.updateComplete;
  const slot = tabButtons(el)[0]!.querySelector("slot") as HTMLSlotElement;
  const assigned = slot.assignedElements({ flatten: true });
  expect(assigned).to.have.lengthOf(1);
  expect(assigned[0]!.localName).to.equal("lr-tab");
  expect(assigned[0]!.textContent!.trim()).to.equal("General");
});

it("keeps rich <lr-tab> content inert while the outer tab retains its flattened accessible name", async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <button id="outside" type="button">Outside</button>
      <lr-tab-group aria-label="Workspace tabs">
        <lr-tab panel="general">
          <span id="tab-content"
            ><a id="tab-link" href="#details"
              >Rich <strong>tab</strong></a
            ></span
          >
          <span>Workspace</span>
        </lr-tab>
        <lr-tab panel="advanced">Advanced</lr-tab>
        <lr-tab-panel name="general">General body</lr-tab-panel>
        <lr-tab-panel name="advanced">Advanced body</lr-tab-panel>
      </lr-tab-group>
    </div>
  `);
  const el = wrapper.querySelector<LyraTabGroup>("lr-tab-group")!;
  const outside = wrapper.querySelector<HTMLButtonElement>("#outside")!;
  const content = wrapper.querySelector<HTMLElement>("#tab-content")!;
  const link = wrapper.querySelector<HTMLAnchorElement>("#tab-link")!;
  await el.updateComplete;

  expect(content.inert).to.equal(true);
  expect(tabButtons(el)[0]!.getAttribute("aria-label")).to.equal(
    "Rich tab Workspace"
  );
  outside.focus();
  link.focus();
  expect(wrapper.ownerDocument.activeElement?.id).to.equal("outside");
  await expect(el).to.be.accessible();

  link.firstChild!.textContent = "Updated ";
  await nextFrame();
  await el.updateComplete;
  expect(tabButtons(el)[0]!.getAttribute("aria-label")).to.equal(
    "Updated tab Workspace"
  );

  content.inert = false;
  await nextFrame();
  expect(content.inert).to.equal(true);

  content.slot = "released";
  await nextFrame();
  await el.updateComplete;
  expect(content.hasAttribute("inert")).to.equal(false);
  expect(tabButtons(el)[0]!.getAttribute("aria-label")).to.equal("Workspace");

  content.removeAttribute("slot");
  await nextFrame();
  await el.updateComplete;
  expect(content.inert).to.equal(true);
  expect(tabButtons(el)[0]!.getAttribute("aria-label")).to.equal(
    "Updated tab Workspace"
  );

  el.querySelector("lr-tab")!.remove();
  await nextFrame();
  await el.updateComplete;
  expect(content.hasAttribute("inert")).to.equal(false);
});

it("derives a rich tab name from accessible default-slot content and observes visibility changes", async () => {
  const el = (await fixture(html`
    <lr-tab-group aria-label="Workspace tabs">
      <lr-tab panel="general">
        <span id="visible-label"
          ><span id="visible-word">Visible</span>
          <strong id="visible-suffix" aria-hidden="true">tab</strong></span
        >
        <span aria-hidden="true">Ignored aria-hidden</span>
        <span id="hidden-label" hidden>Ignored hidden</span>
        <span id="styled-hidden-label" style="display: none"
          >Ignored CSS hidden</span
        >
        <span inert>Ignored author inert</span>
        <span id="alternate-label" aria-hidden="true">Alternate label</span>
      </lr-tab>
      <lr-tab-panel name="general">General body</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  const alternate = el.querySelector<HTMLElement>("#alternate-label")!;
  const visible = el.querySelector<HTMLElement>("#visible-label")!;
  const visibleSuffix = el.querySelector<HTMLElement>("#visible-suffix")!;
  const hidden = el.querySelector<HTMLElement>("#hidden-label")!;
  const styledHidden = el.querySelector<HTMLElement>("#styled-hidden-label")!;
  await el.updateComplete;

  expect(tabButtons(el)[0]!.getAttribute("aria-label")).to.equal("Visible");
  await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  const axe = (window as Window & { axe?: typeof import('axe-core') }).axe!;
  const audit = await axe.run(el, { runOnly: ['label-content-name-mismatch'], elementRef: true });
  // This hostile author fixture intentionally shows prose excluded from its computed name.
  expect(audit.violations.map((violation) => violation.id)).to.deep.equal(['label-content-name-mismatch']);
  const mismatches = audit.violations.flatMap((violation) => violation.nodes);
  expect(mismatches.length).to.equal(1);
  expect(mismatches[0]!.element === tabButtons(el)[0]).to.equal(true);

  alternate.removeAttribute("aria-hidden");
  await nextFrame();
  await el.updateComplete;
  expect(tabButtons(el)[0]!.getAttribute("aria-label")).to.equal(
    "Visible Alternate label"
  );

  visibleSuffix.removeAttribute("aria-hidden");
  await nextFrame();
  await el.updateComplete;
  expect(tabButtons(el)[0]!.getAttribute("aria-label")).to.equal(
    "Visible tab Alternate label"
  );

  visible.hidden = true;
  hidden.hidden = false;
  await nextFrame();
  await el.updateComplete;
  expect(tabButtons(el)[0]!.getAttribute("aria-label")).to.equal(
    "Ignored hidden Alternate label"
  );

  styledHidden.style.display = "";
  await nextFrame();
  await el.updateComplete;
  expect(tabButtons(el)[0]!.getAttribute("aria-label")).to.equal(
    "Ignored hidden Ignored CSS hidden Alternate label"
  );
});

it("derives a rich tab name from aria-labelledby and image alternatives", async () => {
  const el = (await fixture(html`
    <lr-tab-group aria-label="Workspace tabs">
      <lr-tab panel="general">
        <span aria-labelledby="tab-semantic-name">Visible fallback</span>
        <span id="tab-semantic-name" hidden
          ><img alt="Settings diagram"
        /></span>
      </lr-tab>
      <lr-tab-panel name="general">General body</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  await el.updateComplete;

  expect(tabButtons(el)[0]!.getAttribute("aria-label")).to.equal(
    "Settings diagram"
  );
  el.querySelector("img")!.alt = "Updated settings diagram";
  await nextFrame();
  await el.updateComplete;
  expect(tabButtons(el)[0]!.getAttribute("aria-label")).to.equal(
    "Updated settings diagram"
  );
});

it("omits a rich label branch skipped by content-visibility:auto", async () => {
  const el = (await fixture(html`
    <lr-tab-group aria-label="Workspace tabs">
      <lr-tab panel="general">
        <span>Visible label</span>
        <div
          style="content-visibility: auto; contain-intrinsic-size: 100px; position: absolute; inset-block-start: 10000px"
        >
          <span>Deferred label</span>
        </div>
      </lr-tab>
      <lr-tab-panel name="general">General body</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  const tab = el.querySelector<HTMLElement>("lr-tab")!;
  const ownerWindow = el.ownerDocument.defaultView!;
  await el.updateComplete;
  await new Promise<void>((resolve) =>
    ownerWindow.requestAnimationFrame(() =>
      ownerWindow.requestAnimationFrame(() => resolve())
    )
  );

  tab.classList.add("refresh-accessible-label");
  await nextFrame();
  await el.updateComplete;

  expect(tabButtons(el)[0]!.getAttribute("aria-label")).to.equal(
    "Visible label"
  );
  await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  await expectLabelInName(el, [{ target: tabButtons(el)[0]!, label: [tab.querySelector('span')!], reason: 'The deferred content-visibility branch is not rendered as part of the tab label.' }]);
});

it("keeps a rich tab label when the browser does not expose checkVisibility", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(
    Element.prototype,
    "checkVisibility"
  );
  Object.defineProperty(Element.prototype, "checkVisibility", {
    configurable: true,
    value: undefined,
  });

  try {
    const el = (await fixture(html`
      <lr-tab-group aria-label="Workspace tabs">
        <lr-tab panel="general"><span>Fallback label</span></lr-tab>
        <lr-tab-panel name="general">General body</lr-tab-panel>
      </lr-tab-group>
    `)) as LyraTabGroup;
    await el.updateComplete;

    expect(tabButtons(el)[0]!.getAttribute("aria-label")).to.equal(
      "Fallback label"
    );
  } finally {
    if (descriptor) {
      Object.defineProperty(Element.prototype, "checkVisibility", descriptor);
    } else {
      Reflect.deleteProperty(Element.prototype, "checkVisibility");
    }
  }
});

it("omits closed <details> text from a rich tab name and restores it when opened", async () => {
  const el = (await fixture(html`
    <lr-tab-group aria-label="Workspace tabs">
      <lr-tab panel="general"
        ><details id="tab-details">
          <summary>Summary</summary>
          Hidden details
        </details></lr-tab
      >
      <lr-tab-panel name="general">General body</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  const details = el.querySelector<HTMLDetailsElement>("#tab-details")!;
  await el.updateComplete;

  expect(tabButtons(el)[0]!.getAttribute("aria-label")).to.equal("Summary");
  await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  await expectLabelInName(el, [{ target: tabButtons(el)[0]!, label: [details.querySelector('summary')!], reason: 'Closed details expose only the summary as the visible tab label.' }]);

  details.open = true;
  await nextFrame();
  await el.updateComplete;
  expect(tabButtons(el)[0]!.getAttribute("aria-label")).to.equal(
    "Summary Hidden details"
  );
});

it("assigns each <lr-tab-panel> the slot that lands it in the matching tabpanel", async () => {
  const el = (await fixture(elementModel())) as LyraTabGroup;
  await el.updateComplete;
  const panel = el.querySelector(
    'lr-tab-panel[name="advanced"]'
  ) as HTMLElement;
  expect(panel.getAttribute("slot")).to.equal("advanced");
  const wrapper = panels(el)[1]!;
  const assigned = (
    wrapper.querySelector("slot") as HTMLSlotElement
  ).assignedElements({ flatten: true });
  expect(assigned.map((node) => node.localName)).to.deep.equal([
    "lr-tab-panel",
  ]);
});

it("only the active panel is visible", async () => {
  const el = (await fixture(elementModel())) as LyraTabGroup;
  await el.updateComplete;
  const [first, second] = panels(el);
  expect(first!.hasAttribute("hidden")).to.equal(false);
  expect(second!.hasAttribute("hidden")).to.equal(true);
});

it("switches panels on click and emits lr-tab-hide before lr-tab-show", async () => {
  const el = (await fixture(elementModel())) as LyraTabGroup;
  await el.updateComplete;
  const order: string[] = [];
  el.addEventListener("lr-tab-hide", (e) =>
    order.push(`hide:${(e as CustomEvent).detail.name}`)
  );
  el.addEventListener("lr-tab-show", (e) =>
    order.push(`show:${(e as CustomEvent).detail.name}`)
  );
  tabButtons(el)[1]!.click();
  await el.updateComplete;
  expect(el.active).to.equal("advanced");
  expect(order).to.deep.equal(["hide:general", "show:advanced"]);
});

it("never activates a disabled <lr-tab>", async () => {
  const el = (await fixture(elementModel())) as LyraTabGroup;
  await el.updateComplete;
  tabButtons(el)[2]!.click();
  await el.updateComplete;
  expect(el.active).to.equal("general");
});

it("gives an <lr-tab> with no panel attribute a stable synthetic name rather than dropping it", async () => {
  const el = (await fixture(html`
    <lr-tab-group>
      <lr-tab>Solo</lr-tab>
      <lr-tab panel="second">Second</lr-tab>
      <lr-tab-panel name="second">Second body</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  await el.updateComplete;
  expect(tabButtons(el)).to.have.lengthOf(2);
  const firstName = el.active;
  el.requestUpdate();
  await el.updateComplete;
  expect(el.active).to.equal(firstName);
});

it('mirrors selection back onto an active unpaneled <lr-tab> with a synthetic panel key', async () => {
  const el = (await fixture(html`
    <lr-tab-group>
      <lr-tab active>Overview</lr-tab>
      <lr-tab panel="details">Details</lr-tab>
      <lr-tab-panel name="details">Details body</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  await el.updateComplete;
  const [overview, details] = [...el.querySelectorAll<LyraTab>('lr-tab')];

  expect(tabButtons(el)[0]!.getAttribute('aria-selected')).to.equal('true');
  expect(overview!.active).to.equal(true);
  tabButtons(el)[1]!.click();
  await el.updateComplete;
  expect(overview!.active).to.equal(false);
  expect(details!.active).to.equal(true);
});

it('omits an empty unpaneled descriptor instead of exposing its synthetic key as a tab name', async () => {
  const el = (await fixture(html`
    <lr-tab-group aria-label="Views">
      <lr-tab><span aria-hidden="true">Decorative only</span></lr-tab>
      <lr-tab panel="details">Details</lr-tab>
      <lr-tab-panel name="details">Details body</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  await el.updateComplete;

  expect(tabButtons(el)).to.have.lengthOf(1);
  expect(tabButtons(el)[0]!.getAttribute('aria-label')).to.equal('Details');
  expect(el.active).to.equal('details');

  el.querySelector('lr-tab')!.textContent = 'Decorative only';
  await nextFrame();
  await el.updateComplete;
  expect(tabButtons(el).map((button) => button.getAttribute('aria-label'))).to.deep.equal([
    'Decorative only',
    'Details',
  ]);
});

it('preserves an authored panel name as the fallback for an empty paired descriptor', async () => {
  const el = (await fixture(html`
    <lr-tab-group aria-label="Views">
      <lr-tab panel="details"></lr-tab>
      <lr-tab-panel name="details">Details body</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  await el.updateComplete;

  expect(tabButtons(el)).to.have.lengthOf(1);
  expect(tabButtons(el)[0]!.getAttribute('aria-label')).to.equal('details');
  expect(el.active).to.equal('details');
});

it('keeps synthetic names distinct from every authored tab and panel name', async () => {
  const el = (await fixture(html`
    <lr-tab-group aria-label="Views">
      <lr-tab>Unpaneled</lr-tab>
      <lr-tab panel="lr-tab-0">Authored</lr-tab>
      <lr-tab-panel name="lr-tab-0">Authored body</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  await el.updateComplete;

  expect(tabButtons(el)).to.have.lengthOf(2);
  expect(tabButtons(el).map((button) => button.getAttribute('aria-label'))).to.deep.equal([
    'Unpaneled',
    'Authored',
  ]);
  expect(tabButtons(el).map((button) => button.dataset['slot'])).to.have.members([
    'lr-tab-0',
    'lr-tab-0-1',
  ]);
});

it("adopts a tab added after first render", async () => {
  const el = (await fixture(elementModel())) as LyraTabGroup;
  await el.updateComplete;
  const tab = document.createElement("lr-tab");
  tab.setAttribute("panel", "extra");
  tab.textContent = "Extra";
  const panel = document.createElement("lr-tab-panel");
  panel.setAttribute("name", "extra");
  panel.textContent = "Extra body";
  el.append(tab, panel);
  await nextFrames();
  await el.updateComplete;
  expect(tabButtons(el)).to.have.lengthOf(4);
});

it("resyncs post-mount element-model identity mutations through properties and attributes", async () => {
  const el = (await fixture(elementModel())) as LyraTabGroup;
  const tabs = [...el.querySelectorAll<LyraTab>("lr-tab")];
  const tabPanels = [...el.querySelectorAll<LyraTabPanel>("lr-tab-panel")];
  const events: string[] = [];
  el.addEventListener("lr-tab-hide", (event) =>
    events.push(`hide:${(event as CustomEvent<{ name: string }>).detail.name}`)
  );
  el.addEventListener("lr-tab-show", (event) =>
    events.push(`show:${(event as CustomEvent<{ name: string }>).detail.name}`)
  );

  // The active pair uses the public property path; the inactive pair takes the
  // plain-markup attribute path. Both must update the group's identity model.
  tabs[0]!.panel = "overview";
  tabPanels[0]!.name = "overview";
  tabs[1]!.setAttribute("panel", "workspace");
  tabPanels[1]!.setAttribute("name", "workspace");
  await Promise.all([
    tabs[0]!.updateComplete,
    tabs[1]!.updateComplete,
    tabPanels[0]!.updateComplete,
    tabPanels[1]!.updateComplete,
  ]);
  await nextFrame();
  await el.updateComplete;

  const buttons = tabButtons(el);
  const wrappers = panels(el);
  expect(el.active).to.equal("overview");
  expect(buttons.map((button) => button.dataset["slot"])).to.deep.equal([
    "overview",
    "workspace",
    "danger",
  ]);
  expect(tabs.map((tab) => tab.getAttribute("slot"))).to.deep.equal([
    "overview-tab",
    "workspace-tab",
    "danger-tab",
  ]);
  expect(tabPanels.map((panel) => panel.getAttribute("slot"))).to.deep.equal([
    "overview",
    "workspace",
    "danger",
  ]);
  expect(
    buttons.map((button) => button.getAttribute("aria-controls"))
  ).to.deep.equal(wrappers.map((wrapper) => wrapper.id));
  expect(
    wrappers.map((wrapper) => wrapper.getAttribute("aria-labelledby"))
  ).to.deep.equal(buttons.map((button) => button.id));
  expect(
    wrappers.map((wrapper) =>
      (wrapper.querySelector("slot") as HTMLSlotElement)
        .assignedElements({ flatten: true })
        .map((element) => element.getAttribute("name"))
    )
  ).to.deep.equal([["overview"], ["workspace"], ["danger"]]);
  expect(events).to.deep.equal([]);

  el.show("workspace");
  await el.updateComplete;
  expect(el.active).to.equal("workspace");
  expect(events).to.deep.equal(["hide:overview", "show:workspace"]);
  expect(
    buttons.map((button) => button.getAttribute("aria-selected"))
  ).to.deep.equal(["false", "true", "false"]);
  expect(wrappers.map((wrapper) => wrapper.hidden)).to.deep.equal([
    true,
    false,
    true,
  ]);
  expect(tabs.map((tab) => tab.active)).to.deep.equal([false, true, false]);
  expect(tabPanels.map((panel) => panel.active)).to.deep.equal([
    false,
    true,
    false,
  ]);
});

it("restores each descriptor and panel's latest author-owned slot when it is released", async () => {
  const el = await fixture<LyraTabGroup>(html`
    <lr-tab-group>
      <lr-tab panel="general" slot="authored-tab">General</lr-tab>
      <lr-tab-panel name="general" slot="authored-panel"
        >General body</lr-tab-panel
      >
    </lr-tab-group>
  `);
  const tab = el.querySelector<LyraTab>("lr-tab")!;
  const panel = el.querySelector<LyraTabPanel>("lr-tab-panel")!;
  expect(tab.slot).to.equal("general-tab");
  expect(panel.slot).to.equal("general");

  tab.slot = "latest-tab";
  panel.slot = "latest-panel";
  await nextFrame();
  await el.updateComplete;
  expect(tab.slot).to.equal("general-tab");
  expect(panel.slot).to.equal("general");

  tab.remove();
  panel.remove();
  await nextFrame();
  await el.updateComplete;
  expect(tab.slot).to.equal("latest-tab");
  expect(panel.slot).to.equal("latest-panel");
});

it("restores author slot state on disconnect and safely reprojects it after reconnect", async () => {
  const host = await fixture<HTMLElement>(html`
    <div>
      <lr-tab-group>
        <lr-tab panel="general" slot="tab-author">General</lr-tab>
        <lr-tab-panel name="general" slot="panel-author"
          >General body</lr-tab-panel
        >
      </lr-tab-group>
    </div>
  `);
  const el = host.querySelector<LyraTabGroup>("lr-tab-group")!;
  const tab = el.querySelector<LyraTab>("lr-tab")!;
  const panel = el.querySelector<LyraTabPanel>("lr-tab-panel")!;

  el.remove();
  expect(tab.slot).to.equal("tab-author");
  expect(panel.slot).to.equal("panel-author");

  host.append(el);
  await nextFrame();
  await el.updateComplete;
  expect(tab.slot).to.equal("general-tab");
  expect(panel.slot).to.equal("general");

  el.remove();
  expect(tab.slot).to.equal("tab-author");
  expect(panel.slot).to.equal("panel-author");
});

it("preserves author slot ownership across reparenting into another tab group", async () => {
  const host = await fixture<HTMLElement>(html`
    <div>
      <lr-tab-group id="first">
        <lr-tab panel="general" slot="tab-author">General</lr-tab>
        <lr-tab-panel name="general" slot="panel-author"
          >General body</lr-tab-panel
        >
      </lr-tab-group>
      <lr-tab-group id="second"></lr-tab-group>
    </div>
  `);
  const first = host.querySelector<LyraTabGroup>("#first")!;
  const second = host.querySelector<LyraTabGroup>("#second")!;
  const tab = first.querySelector<LyraTab>("lr-tab")!;
  const panel = first.querySelector<LyraTabPanel>("lr-tab-panel")!;
  second.append(tab, panel);
  await nextFrame();
  await Promise.all([first.updateComplete, second.updateComplete]);
  expect(tab.slot).to.equal("general-tab");
  expect(panel.slot).to.equal("general");

  tab.remove();
  panel.remove();
  await nextFrame();
  await second.updateComplete;
  expect(tab.slot).to.equal("tab-author");
  expect(panel.slot).to.equal("panel-author");
});

// --- placement --------------------------------------------------------------------------------

it("defaults to a horizontal strip and reports it through aria-orientation", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  await el.updateComplete;
  expect(el.placement).to.equal("top");
  const tablist = el.shadowRoot!.querySelector(
    '[part~="tablist"]'
  ) as HTMLElement;
  expect(tablist.getAttribute("aria-orientation")).to.equal("horizontal");
});

it("turns the tablist vertical for a start/end placement", async () => {
  const el = (await fixture(html`
    <lr-tab-group placement="start">
      <lr-tab panel="a">A</lr-tab>
      <lr-tab panel="b">B</lr-tab>
      <lr-tab-panel name="a">A body</lr-tab-panel>
      <lr-tab-panel name="b">B body</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  await el.updateComplete;
  const tablist = el.shadowRoot!.querySelector(
    '[part~="tablist"]'
  ) as HTMLElement;
  expect(tablist.getAttribute("aria-orientation")).to.equal("vertical");
  // Rendered result, not stylesheet text.
  expect(getComputedStyle(tablist).flexDirection).to.equal("column");
});
