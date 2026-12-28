import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { fixture, expect, html, waitUntil } from "@open-wc/testing";
import "../../lr-knowledge-base-admin.js";
import type { LyraKnowledgeBaseAdmin } from "./knowledge-base-admin.class.js";

describe("lr-knowledge-base-admin", () => {
  it("keeps an explicitly empty label distinct from an omitted one", async () => {
    const omitted = (await fixture(
      html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`
    )) as LyraKnowledgeBaseAdmin;
    expect(omitted.label).to.be.undefined;
    expect(
      omitted.shadowRoot!.querySelector('[part="heading"]')!.textContent
    ).to.equal("Knowledge base administration");
    expect(
      omitted.shadowRoot!.querySelector('[part="tabs"]')!.getAttribute("aria-label")
    ).to.equal("Knowledge base administration");

    const explicitEmpty = (await fixture(
      html`<lr-knowledge-base-admin label=""></lr-knowledge-base-admin>`
    )) as LyraKnowledgeBaseAdmin;
    expect(explicitEmpty.label).to.equal("");
    expect(
      explicitEmpty.shadowRoot!.querySelector('[part="heading"]')!.textContent
    ).to.equal("");
    expect(
      explicitEmpty.shadowRoot!.querySelector('[part="tabs"]')!.getAttribute("aria-label"),
      "the tablist keeps a name"
    ).to.equal("Knowledge base administration");
  });

  it("gives two instances distinct tab and panel ids", async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-knowledge-base-admin></lr-knowledge-base-admin><lr-knowledge-base-admin></lr-knowledge-base-admin></div>`);
    const ids = [...wrapper.querySelectorAll("lr-knowledge-base-admin")].flatMap((admin) =>
      [...admin.shadowRoot!.querySelectorAll("[role=tab], [role=tabpanel]")].map((node) => node.id)
    );
    expect(new Set(ids).size).to.equal(ids.length);
    expect(ids.every((id) => id.startsWith("lr-knowledge-base-admin-"))).to.equal(true);
  });

  it("lets a consumer ::part(tab) override win on the rendered selected tab", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <style>
          lr-knowledge-base-admin::part(tab) {
            color: rgb(7, 8, 9);
            border-block-end-color: rgb(10, 11, 12);
          }
        </style>
        <lr-knowledge-base-admin></lr-knowledge-base-admin>
      </div>
    `);
    const el = wrapper.querySelector("lr-knowledge-base-admin") as LyraKnowledgeBaseAdmin;
    const selected = el.shadowRoot!.querySelector<HTMLElement>(
      '[part="tab"][aria-selected="true"]'
    )!;
    expect(getComputedStyle(selected).color).to.equal("rgb(7, 8, 9)");
    expect(getComputedStyle(selected).borderBlockEndColor).to.equal(
      "rgb(10, 11, 12)"
    );
  });

  it("lets a consumer retint the selected tab via scoped cssprops (regression)", async () => {
    const el = (await fixture(
      html`<lr-knowledge-base-admin data-lr-theme-scope
        style="--lr-transition-fast: 0s; --lr-knowledge-base-admin-tab-selected-color: rgb(1, 2, 3); --lr-knowledge-base-admin-tab-selected-border-color: rgb(4, 5, 6);"
      ></lr-knowledge-base-admin>`
    )) as LyraKnowledgeBaseAdmin;
    await el.updateComplete;
    const secondTab = el.shadowRoot!.querySelectorAll(
      '[part="tab"]'
    )[1] as HTMLButtonElement;
    secondTab.click();
    await el.updateComplete;
    expect(secondTab.getAttribute("aria-selected")).to.equal("true");
    expect(getComputedStyle(secondTab).color).to.equal("rgb(1, 2, 3)");
    expect(getComputedStyle(secondTab).borderBottomColor).to.equal(
      "rgb(4, 5, 6)"
    );
  });

  it("composes source and ingestion panels and switches tabs", async () => {
    const el = (await fixture(
      html`<lr-knowledge-base-admin
        .strings=${{ knowledgeBaseAdminLabel: "KB admin" }}
      ></lr-knowledge-base-admin>`
    )) as LyraKnowledgeBaseAdmin;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector("lr-knowledge-base")).to.exist;
    (
      el.shadowRoot!.querySelectorAll('[part="tab"]')[1] as HTMLButtonElement
    ).click();
    await el.updateComplete;
    expect(el.activeTab).to.equal("ingestion");
    expect(el.shadowRoot!.querySelector("lr-ingestion-queue")).to.exist;
  });

  it('mirrors previous and next tab navigation under RTL', async () => {
    const el = await fixture<LyraKnowledgeBaseAdmin>(html`
      <lr-knowledge-base-admin dir="rtl"></lr-knowledge-base-admin>
    `);
    let tabs = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    tabs[0]!.focus();
    tabs[0]!.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'ArrowLeft',
      bubbles: true,
      cancelable: true,
    }));
    await el.updateComplete;
    expect(el.activeTab).to.equal('ingestion');

    tabs = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    tabs[1]!.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    }));
    await el.updateComplete;
    expect(el.activeTab).to.equal('sources');

    el.withoutIngestion = true;
    await el.updateComplete;
    const onlyTab = el.shadowRoot!.querySelector<HTMLButtonElement>('[role="tab"]')!;
    const wrapped = new KeyboardEvent('keydown', {
      key: 'ArrowLeft',
      bubbles: true,
      cancelable: true,
    });
    onlyTab.dispatchEvent(wrapped);
    expect(wrapped.defaultPrevented).to.equal(true);
    expect(el.activeTab).to.equal('sources');

    const unrelated = new KeyboardEvent('keydown', {
      key: 'PageDown',
      bubbles: true,
      cancelable: true,
    });
    onlyTab.dispatchEvent(unrelated);
    expect(unrelated.defaultPrevented).to.equal(false);
  });

  it('preserves external focus moved by a synchronous tab-change listener', async () => {
    const host = await fixture<HTMLDivElement>(html`
      <div><button type="button">Outside</button><lr-knowledge-base-admin></lr-knowledge-base-admin></div>
    `);
    const el = host.querySelector<LyraKnowledgeBaseAdmin>('lr-knowledge-base-admin')!;
    const outside = host.querySelector('button')!;
    await el.updateComplete;
    const sources = el.shadowRoot!.querySelector<HTMLButtonElement>('[role="tab"]')!;
    await focusByKeyboard(sources);
    el.addEventListener('lr-tab-change', () => outside.focus(), { once: true });
    sources.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await el.updateComplete;
    expect(el.activeTab).to.equal('ingestion');
    expect(document.activeElement === outside).to.equal(true);
  });

  it("suppresses lr-tab-change when the already-selected tab is activated again", async () => {
    const el = (await fixture(
      html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`
    )) as LyraKnowledgeBaseAdmin;
    let changes = 0;
    el.addEventListener("lr-tab-change", () => changes++);
    (el.shadowRoot!.querySelector('[role="tab"]') as HTMLButtonElement).click();
    await el.updateComplete;
    expect(el.activeTab).to.equal("sources");
    expect(changes).to.equal(0);
  });

  it("suppresses no-op Home/End, controlled writes, and unavailable-tab activation", async () => {
    const el = (await fixture(
      html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`
    )) as LyraKnowledgeBaseAdmin;
    const details: Array<{ value: string; activeTab: string }> = [];
    el.addEventListener("lr-tab-change", (event) => details.push(event.detail));
    let tabs = [
      ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    ];

    tabs[0]!.focus();
    tabs[0]!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Home", bubbles: true })
    );
    await el.updateComplete;
    expect(details).to.deep.equal([]);
    expect(el.shadowRoot!.activeElement?.id).to.equal(tabs[0]!.id);

    el.activeTab = "sources";
    await el.updateComplete;
    expect(details).to.deep.equal([]);

    tabs[1]!.click();
    await el.updateComplete;
    expect(details).to.deep.equal([{ value: "ingestion", activeTab: "ingestion" }]);
    details.length = 0;
    tabs = [
      ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    ];
    const formerIngestionTab = tabs[1]!;
    formerIngestionTab.focus();
    formerIngestionTab.dispatchEvent(
      new KeyboardEvent("keydown", { key: "End", bubbles: true })
    );
    await el.updateComplete;
    expect(details).to.deep.equal([]);
    expect(el.shadowRoot!.activeElement?.id).to.equal(formerIngestionTab.id);

    el.activeTab = "ingestion";
    await el.updateComplete;
    expect(details).to.deep.equal([]);

    el.withoutIngestion = true;
    await el.updateComplete;
    expect(details).to.deep.equal([{ value: "sources", activeTab: "sources" }]);
    details.length = 0;
    formerIngestionTab.click();
    await el.updateComplete;
    expect(details).to.deep.equal([]);
  });

  it("lets a host aria-label override the tablist's accessible name while the visible heading keeps showing label", async () => {
    const el = (await fixture(
      html`<lr-knowledge-base-admin
        label="Visible knowledge base"
        aria-label="Author admin region"
      ></lr-knowledge-base-admin>`
    )) as LyraKnowledgeBaseAdmin;
    const section = el.shadowRoot!.querySelector('[part="base"]')!;
    const tablist = el.shadowRoot!.querySelector('[role="tablist"]')!;
    const heading = el.shadowRoot!.querySelector('[part="heading"]')!;
    expect(el.getAttribute("aria-label")).to.equal("Author admin region");
    expect(section.getAttribute("aria-label")).to.equal(null);
    expect(tablist.getAttribute("aria-label")).to.equal("Author admin region");
    expect(heading.textContent).to.equal("Visible knowledge base");
  });

  it("tracks explicit-empty and dynamic host naming on the tablist, falling back to label only once host naming is absent", async () => {
    const el = (await fixture(
      html`<lr-knowledge-base-admin
        label="Visible knowledge base"
        aria-label="Author admin region"
      ></lr-knowledge-base-admin>`
    )) as LyraKnowledgeBaseAdmin;
    const owners = () => [
      el
        .shadowRoot!.querySelector<HTMLElement>('[part="base"]')!
        .getAttribute("aria-label"),
      el
        .shadowRoot!.querySelector<HTMLElement>('[role="tablist"]')!
        .getAttribute("aria-label"),
    ];
    expect(el.getAttribute("aria-label")).to.equal("Author admin region");
    expect(owners()).to.deep.equal([null, "Author admin region"]);

    el.setAttribute("aria-label", "");
    await el.updateComplete;
    expect(el.getAttribute("aria-label")).to.equal("");
    expect(owners()).to.deep.equal([null, ""]);

    el.setAttribute("aria-label", "Revised admin region");
    await el.updateComplete;
    expect(el.getAttribute("aria-label")).to.equal("Revised admin region");
    expect(owners()).to.deep.equal([null, "Revised admin region"]);

    el.removeAttribute("aria-label");
    await el.updateComplete;
    expect(el.getAttribute("aria-label")).to.equal(null);
    expect(owners()).to.deep.equal([null, "Visible knowledge base"]);
  });

  // 9.0.0 renamed the inner component's `lr-kb-*` events to `lr-source-*`, so forwarding is now a
  // pure re-target: the inner event is still swallowed and re-emitted from this host exactly once,
  // rather than the inner one simply being allowed to bubble through (which would report the inner
  // element as the composed-path origin, and would double up once the host re-emitted as well).
  it("forwards source actions under namespaced events, re-emitted from the admin host itself", async () => {
    const el = (await fixture(
      html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`
    )) as LyraKnowledgeBaseAdmin;
    await el.updateComplete;
    const origins: string[] = [];
    const details: unknown[] = [];
    el.addEventListener("lr-source-create", (event) => {
      origins.push((event.composedPath()[0] as Element).tagName);
    });
    el.addEventListener("lr-source-sync", (event) => {
      origins.push((event.composedPath()[0] as Element).tagName);
      details.push(event.detail);
    });
    const inner = el.shadowRoot!.querySelector("lr-knowledge-base")!;
    inner.dispatchEvent(
      new CustomEvent("lr-source-create", { bubbles: true, composed: true })
    );
    inner.dispatchEvent(
      new CustomEvent("lr-source-sync", {
        bubbles: true,
        composed: true,
        detail: { sourceId: "s1" },
      })
    );
    expect(origins).to.deep.equal([
      "LR-KNOWLEDGE-BASE-ADMIN",
      "LR-KNOWLEDGE-BASE-ADMIN",
    ]);
    expect(details).to.deep.equal([{ sourceId: "s1" }]);
  });

  it('contains and re-emits ingestion retry and cancellation actions from the admin host', async () => {
    const el = await fixture<LyraKnowledgeBaseAdmin>(html`
      <lr-knowledge-base-admin active-tab="ingestion"></lr-knowledge-base-admin>
    `);
    const queue = el.shadowRoot!.querySelector('lr-ingestion-queue')!;
    const received: Array<{ type: string; origin: string; detail: unknown }> = [];
    for (const type of ['lr-ingestion-retry', 'lr-ingestion-cancel']) {
      el.addEventListener(type, (event) => received.push({
        type,
        origin: (event.composedPath()[0] as Element).tagName,
        detail: (event as CustomEvent).detail,
      }));
    }

    queue.dispatchEvent(new CustomEvent('lr-retry', {
      bubbles: true,
      composed: true,
      detail: { itemId: 'job-1' },
    }));
    queue.dispatchEvent(new CustomEvent('lr-cancel', {
      bubbles: true,
      composed: true,
      detail: { itemId: 'job-2' },
    }));

    expect(received).to.deep.equal([
      { type: 'lr-ingestion-retry', origin: 'LR-KNOWLEDGE-BASE-ADMIN', detail: { itemId: 'job-1' } },
      { type: 'lr-ingestion-cancel', origin: 'LR-KNOWLEDGE-BASE-ADMIN', detail: { itemId: 'job-2' } },
    ]);
  });

  it("is accessible in both tabs", async () => {
    const el = (await fixture(
      html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`
    )) as LyraKnowledgeBaseAdmin;
    await expect(el).to.be.accessible();
    (
      el.shadowRoot!.querySelectorAll('[part="tab"]')[1] as HTMLButtonElement
    ).click();
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it("associates each tab with the active panel and provides a single roving tab stop", async () => {
    const el = (await fixture(
      html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`
    )) as LyraKnowledgeBaseAdmin;
    const tabs = [
      ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    ];
    const panel =
      el.shadowRoot!.querySelector<HTMLElement>('[role="tabpanel"]')!;
    expect(tabs.map((tab) => tab.tabIndex)).to.deep.equal([0, -1]);
    expect(tabs[0]!.getAttribute("aria-controls")).to.equal(panel.id);
    expect(panel.getAttribute("aria-labelledby")).to.equal(tabs[0]!.id);

    tabs[0]!.focus();
    tabs[0]!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    const nextTabs = [
      ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    ];
    expect(el.activeTab).to.equal("ingestion");
    expect(nextTabs.map((tab) => tab.tabIndex)).to.deep.equal([-1, 0]);
    expect(el.shadowRoot!.activeElement?.id).to.equal(nextTabs[1]!.id);
  });

  it("normalizes an unavailable active ingestion tab through lr-tab-change and repairs focus", async () => {
    const el = (await fixture(
      html`<lr-knowledge-base-admin
        active-tab="ingestion"
      ></lr-knowledge-base-admin>`
    )) as LyraKnowledgeBaseAdmin;
    const ingestionTab =
      el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[role="tab"]')[1]!;
    ingestionTab.focus();
    expect(el.shadowRoot!.activeElement?.id).to.equal(ingestionTab.id);

    const details: Array<{ value: string; activeTab: string }> = [];
    el.addEventListener("lr-tab-change", (event) => details.push(event.detail));
    el.withoutIngestion = true;
    await el.updateComplete;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );

    const survivingTab =
      el.shadowRoot!.querySelector<HTMLButtonElement>('[role="tab"]')!;
    expect(el.activeTab).to.equal("sources");
    expect(el.getAttribute("active-tab")).to.equal("sources");
    expect(details).to.deep.equal([{ value: "sources", activeTab: "sources" }]);
    expect(el.shadowRoot!.querySelectorAll('[role="tab"]').length).to.equal(1);
    expect(el.shadowRoot!.activeElement?.id).to.equal(survivingTab.id);
  });

  it("normalizes an invalid active tab without stranding the tablist or panels", async () => {
    const el = (await fixture(
      html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`
    )) as LyraKnowledgeBaseAdmin;
    const details: Array<{ value: string; activeTab: string }> = [];
    el.addEventListener("lr-tab-change", (event) => details.push(event.detail));

    const runtimeTab = el as unknown as { activeTab: string };
    runtimeTab.activeTab = "unknown";
    await el.updateComplete;

    const tabs = [
      ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    ];
    const panels = [
      ...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tabpanel"]'),
    ];
    expect(el.activeTab).to.equal("sources");
    expect(el.getAttribute("active-tab")).to.equal("sources");
    expect(
      tabs.map((tab) => [tab.getAttribute("aria-selected"), tab.tabIndex])
    ).to.deep.equal([
      ["true", 0],
      ["false", -1],
    ]);
    expect(panels.map((panel) => panel.hidden)).to.deep.equal([false, true]);
    expect(details).to.deep.equal([{ value: "sources", activeTab: "sources" }]);
  });
});

describe("lr-knowledge-base-admin activation event", () => {
  const admin = async (
    template = html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`
  ): Promise<LyraKnowledgeBaseAdmin> => {
    const el = (await fixture(template)) as LyraKnowledgeBaseAdmin;
    await el.updateComplete;
    return el;
  };

  const tabButtons = (el: LyraKnowledgeBaseAdmin): HTMLButtonElement[] => [
    ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
  ];

  it("fires lr-activate without lr-tab-change when the active tab is clicked again", async () => {
    const el = await admin();
    expect(el.activeTab).to.equal("sources");
    const activated: string[] = [];
    let changeCount = 0;
    el.addEventListener("lr-tab-change", () => changeCount++);
    el.addEventListener("lr-activate", (e) =>
      activated.push((e as CustomEvent<{ value: string }>).detail.value)
    );
    tabButtons(el)[0]!.click();
    await el.updateComplete;
    expect(activated).to.deep.equal(["sources"]);
    expect(el.activeTab).to.equal("sources");
    expect(changeCount, "re-picking the active tab is not a change").to.equal(0);
  });

  it("fires lr-activate without lr-tab-change when Home re-activates the already-first active tab", async () => {
    const el = await admin();
    const activated: string[] = [];
    let changeCount = 0;
    el.addEventListener("lr-tab-change", () => changeCount++);
    el.addEventListener("lr-activate", (e) =>
      activated.push((e as CustomEvent<{ value: string }>).detail.value)
    );
    const first = tabButtons(el)[0]!;
    first.focus();
    first.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Home",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(activated).to.deep.equal(["sources"]);
    expect(changeCount, "Home on the active tab moves nothing").to.equal(0);
  });

  it("emits lr-tab-change before lr-activate for a moving pick, and bubbles composed and uncancelable", async () => {
    const el = await admin();
    const order: string[] = [];
    const flags: Array<Record<string, boolean>> = [];
    el.addEventListener("lr-tab-change", () => order.push("lr-tab-change"));
    const documentListener = (e: Event): void => {
      order.push("lr-activate");
      flags.push({
        bubbles: e.bubbles,
        cancelable: e.cancelable,
        composed: e.composed,
      });
    };
    document.addEventListener("lr-activate", documentListener);
    try {
      tabButtons(el)[1]!.click();
      await el.updateComplete;
    } finally {
      document.removeEventListener("lr-activate", documentListener);
    }
    expect(el.activeTab).to.equal("ingestion");
    expect(order).to.deep.equal(["lr-tab-change", "lr-activate"]);
    expect(flags).to.deep.equal([
      { bubbles: true, cancelable: false, composed: true },
    ]);
  });

  it("stays silent for the hidden ingestion tab, its normalization and a programmatic activeTab assignment", async () => {
    const el = await admin(
      html`<lr-knowledge-base-admin active-tab="ingestion"></lr-knowledge-base-admin>`
    );
    let activateCount = 0;
    let changeCount = 0;
    el.addEventListener("lr-activate", () => activateCount++);
    el.addEventListener("lr-tab-change", () => changeCount++);

    el.withoutIngestion = true;
    await el.updateComplete;
    expect(el.activeTab, "normalization moved it back").to.equal("sources");
    expect(changeCount, "and reported that move").to.equal(1);
    expect(
      activateCount,
      "normalization is not a user activation"
    ).to.equal(0);

    el.activeTab = "sources";
    await el.updateComplete;
    expect(el.activeTab, "the assignment still lands").to.equal("sources");
    expect(
      activateCount,
      "a host writing `activeTab` is not a user activation"
    ).to.equal(0);
  });
});

describe("lr-knowledge-base-admin retired hide-ingestion alias", () => {
  const tabs = (el: LyraKnowledgeBaseAdmin): string[] =>
    [...el.shadowRoot!.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent!.trim());

  it("hides the ingestion tab through without-ingestion with canonical defaults", async () => {
    let canonical: string[] = [];
    canonical = tabs(
      await fixture<LyraKnowledgeBaseAdmin>(
        html`<lr-knowledge-base-admin without-ingestion></lr-knowledge-base-admin>`
      )
    );
    expect(canonical).to.have.length(1);
  });
});

describe("lr-knowledge-base-admin heading level", () => {
  it("keeps level 2 with the inventory one level below, takes heading-level, and drops semantics for none", async () => {
    const el = (await fixture(html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`)) as LyraKnowledgeBaseAdmin;
    const own = (): Element => el.shadowRoot!.querySelector('[part="heading"]')!;
    const child = async (): Promise<Element> => {
      const inventory = el.shadowRoot!.querySelector("lr-knowledge-base")! as HTMLElement & { updateComplete: Promise<unknown> };
      await inventory.updateComplete;
      return inventory.shadowRoot!.querySelector('[part="heading"]')!;
    };
    expect([own().getAttribute("role"), own().getAttribute("aria-level"), (await child()).getAttribute("aria-level")]).to.deep.equal(["heading", "2", "3"]);
    el.setAttribute("heading-level", "4");
    await el.updateComplete;
    expect([own().getAttribute("aria-level"), (await child()).getAttribute("aria-level")]).to.deep.equal(["4", "5"]);
    el.setAttribute("heading-level", "none");
    await el.updateComplete;
    expect([own().getAttribute("role"), (await child()).getAttribute("role")]).to.deep.equal([null, null]);
  });
});


it('keeps modified/composing keys out of tab activation and skips inert tabs', async () => {
  const el = await fixture<LyraKnowledgeBaseAdmin>(html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`);
  const tabs = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  for (const init of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { isComposing: true }]) {
    const event = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true, ...init });
    tabs[0]!.dispatchEvent(event);
    expect(event.defaultPrevented).to.equal(false);
    expect(el.activeTab).to.equal('sources');
  }
  tabs[1]!.inert = true;
  tabs[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  await el.updateComplete;
  expect(el.activeTab).to.equal('sources');
  const panel = el.shadowRoot!.getElementById(tabs[0]!.getAttribute('aria-controls')!)!;
  expect(panel.getAttribute('aria-labelledby')).to.equal(tabs[0]!.id);
  expect(tabs[0]!.getAttribute('aria-selected')).to.equal('true');
});


describe('blank label', () => {
  it('falls back to the localized default heading for a whitespace-only label and drops the heading role for an empty one', async () => {
    const base = (await fixture(html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`)) as HTMLElement;
    const spaced = (await fixture(html`<lr-knowledge-base-admin label="   " heading-level="2"></lr-knowledge-base-admin>`)) as HTMLElement;
    const part = (el: HTMLElement) => el.shadowRoot!.querySelector('[part="heading"]') as HTMLElement;
    expect(part(spaced).textContent!.trim()).to.not.equal('');
    expect(part(spaced).textContent!.trim()).to.equal(part(base).textContent!.trim());
    expect(part(spaced).getAttribute('role')).to.equal('heading');
    const empty = (await fixture(html`<lr-knowledge-base-admin label="" heading-level="2"></lr-knowledge-base-admin>`)) as HTMLElement;
    expect(part(empty).hasAttribute('role')).to.equal(false);
    expect(part(empty).hasAttribute('aria-level')).to.equal(false);
  });
});

describe('tab correction timing', () => {
  it('emits lr-tab-change only after the corrected tab is rendered', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base-admin active-tab="ingestion"></lr-knowledge-base-admin>`
    )) as LyraKnowledgeBaseAdmin;
    let tabsAtEmit = -1;
    el.addEventListener('lr-tab-change', () => {
      tabsAtEmit = el.shadowRoot!.querySelectorAll('[role="tab"]').length;
    });
    el.withoutIngestion = true;
    await el.updateComplete;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(tabsAtEmit).to.equal(1);
  });
});

describe('child event containment', () => {
  it('keeps undeclared events of the embedded knowledge base and ingestion queue inside', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`
    )) as LyraKnowledgeBaseAdmin;
    const seen: string[] = [];
    const names = ['lr-sort-request', 'lr-sort', 'lr-retry-request', 'lr-page-change'];
    for (const name of names) el.addEventListener(name, () => seen.push(name));
    const kb = el.shadowRoot!.querySelector('lr-knowledge-base')!;
    for (const name of names) {
      kb.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true }));
    }
    expect(seen).to.deep.equal([]);
  });

  it('forwards the activation of a custom ingestion action under its own name', async () => {
    const el = (await fixture(html`<lr-knowledge-base-admin
      active-tab="ingestion"
      .ingestionItems=${[{ id: 'job-1', document: { id: 'doc-1', name: 'report.pdf' }, stage: 'done', actions: [{ type: 'custom', id: 'open', label: 'Open' }] }]}
    ></lr-knowledge-base-admin>`)) as LyraKnowledgeBaseAdmin;
    const seen: unknown[] = [];
    for (const name of ['lr-item-action', 'lr-ingestion-item-action']) {
      el.addEventListener(name, (event) => seen.push([name, event.target === el, (event as CustomEvent).detail]));
    }
    const queue = el.shadowRoot!.querySelector('lr-ingestion-queue')!;
    await waitUntil(() => queue.shadowRoot?.querySelector('[part="item-action-button"]'));
    queue.shadowRoot!.querySelector<HTMLButtonElement>('[part="item-action-button"]')!.click();
    expect(seen).to.deep.equal([['lr-ingestion-item-action', true, { itemId: 'job-1', actionId: 'open' }]]);
  });
});

describe('tab width stability', () => {
  it('keeps each tab the same width whether or not it is selected', async () => {
    const el = (await fixture(html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`)) as LyraKnowledgeBaseAdmin;
    const tabs = () => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="tab"]')];
    const widths = () => tabs().map((tab) => tab.getBoundingClientRect().width);
    const before = widths();
    tabs()[1]!.click();
    await el.updateComplete;
    expect(tabs()[1]!.getAttribute('aria-selected')).to.equal('true');
    expect(widths()).to.deep.equal(before);
    expect(tabs().map((tab) => tab.textContent!.trim())).to.deep.equal(['Sources', 'Ingestion']);
    const reserve = getComputedStyle(tabs()[0]!, '::after');
    expect(reserve.fontWeight).to.equal(getComputedStyle(tabs()[1]!).fontWeight);
    expect(reserve.visibility).to.equal('hidden');
    expect(reserve.blockSize).to.equal('0px');
  });
});

describe("lr-knowledge-base-admin settings region", () => {
  it("drops the empty settings wrapper so the column ends without a trailing gap", async () => {
    const el = (await fixture(html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`)) as LyraKnowledgeBaseAdmin;
    await el.updateComplete;
    const root = el.shadowRoot!;
    const settings = root.querySelector<HTMLElement>('[part="settings"]')!;
    expect(getComputedStyle(settings).display).to.equal("none");
    const base = root.querySelector<HTMLElement>('[part="base"]')!;
    const visible = [...base.children].filter(
      (child) => child !== settings && getComputedStyle(child).display !== "none" && child.getBoundingClientRect().height > 0
    );
    const last = visible[visible.length - 1]!;
    expect(Math.round(base.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom)).to.equal(0);
  });

  it("shows the settings wrapper for slotted settings, including content added later", async () => {
    const el = (await fixture(html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`)) as LyraKnowledgeBaseAdmin;
    const settings = el.shadowRoot!.querySelector<HTMLElement>('[part="settings"]')!;
    const extra = document.createElement("div");
    extra.slot = "settings";
    extra.textContent = "Chunk size";
    el.append(extra);
    await el.updateComplete;
    await new Promise((resolve) => setTimeout(resolve));
    await el.updateComplete;
    expect(getComputedStyle(settings).display).not.to.equal("none");
    expect(settings.getBoundingClientRect().height > 0).to.equal(true);

    const seeded = (await fixture(html`<lr-knowledge-base-admin><div slot="settings">Model</div></lr-knowledge-base-admin>`)) as LyraKnowledgeBaseAdmin;
    expect(getComputedStyle(seeded.shadowRoot!.querySelector('[part="settings"]')!).display).not.to.equal("none");
  });
});

describe('composition hardening', () => {
  it('does not move tabs on an arrow key another handler already claimed', async () => {
    const el = await fixture<LyraKnowledgeBaseAdmin>(html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`);
    const tabs = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    const veto = (event: Event) => event.preventDefault();
    el.shadowRoot!.addEventListener('keydown', veto, { capture: true });
    try {
      tabs[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
    } finally { el.shadowRoot!.removeEventListener('keydown', veto, { capture: true }); }
    await el.updateComplete;
    expect(el.activeTab).to.equal('sources');
  });

  it('forwards .strings to the embedded knowledge base and ingestion queue', async () => {
    const el = await fixture<LyraKnowledgeBaseAdmin>(html`<lr-knowledge-base-admin
      .strings=${{ knowledgeBaseCreateSource: 'Ajouter une source', ingestionQueueEmpty: 'File vide' }}></lr-knowledge-base-admin>`);
    const kb = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('lr-knowledge-base')!;
    await kb.updateComplete;
    expect(kb.shadowRoot!.querySelector('[part="create-button"]')!.textContent!.trim()).to.equal('Ajouter une source');
    el.activeTab = 'ingestion';
    await el.updateComplete;
    const queue = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('lr-ingestion-queue')!;
    await queue.updateComplete;
    expect(queue.shadowRoot!.querySelector('lr-empty')!.getAttribute('heading')).to.equal('File vide');
  });

  it('keeps embedded row menu lifecycle events inside', async () => {
    const el = await fixture<LyraKnowledgeBaseAdmin>(html`<lr-knowledge-base-admin
      .sources=${[{ id: 's1', name: 'Drive', syncStatus: 'synced' }]}></lr-knowledge-base-admin>`);
    const kb = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('lr-knowledge-base')!;
    await kb.updateComplete;
    const table = kb.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('lr-table')!;
    await table.updateComplete;
    const dropdown = table.shadowRoot!.querySelector<HTMLElement & { show(): Promise<void>; hide(): Promise<void>; open: boolean }>('lr-dropdown')!;
    const seen: string[] = [];
    const names = ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide'];
    for (const name of names) el.addEventListener(name, () => seen.push(name));
    await dropdown.show();
    await dropdown.hide();
    expect(seen).to.deep.equal([]);
  });
});

it('keeps a valid tab that is assigned right after an invalid one', async () => {
  const el = await fixture<LyraKnowledgeBaseAdmin>(html`<lr-knowledge-base-admin></lr-knowledge-base-admin>`);
  const corrections: unknown[] = [];
  el.addEventListener('lr-tab-change', (event) => corrections.push(event.detail));
  el.activeTab = 'missing' as 'sources';
  el.activeTab = 'ingestion';
  await el.updateComplete;
  expect([el.activeTab, corrections.length]).to.deep.equal(['ingestion', 0]);
});
