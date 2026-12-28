import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";

import "../../lr-card.js";
import "../../lr-button.js";
import type { LyraCard } from "../../lr-card.js";
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { base } from '../../../../test/card-fixtures.js';

function key(el: HTMLElement, k: string): KeyboardEvent {
  const ev = new KeyboardEvent("keydown", {
    key: k,
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  el.dispatchEvent(ev);
  return ev;
}

describe("lr-card", () => {

  describe("activation without href", () => {
    // The constraint that rules out `role="button"` on `[part='base']`: a card routinely contains
    // slotted buttons/links, and axe-core's `nested-interactive` rule forbids a focusable
    // descendant of a `role="button"` ancestor. Written first, deliberately.
    it("an actionable card containing a slotted lr-button is still accessible", async () => {
      const el = (await fixture(html`
        <lr-card actionable>
          <span slot="header">Rooftop install No. 4021</span>
          <lr-button slot="actions">Edit</lr-button>
          Body content
          <span slot="footer"><a href="/details">Details</a></span>
        </lr-card>
      `)) as LyraCard;
      await expect(el).to.be.accessible();
    });

    it("renders a named native sibling button and emits lr-card-activate on whole-card click", async () => {
      const el = (await fixture(
        html`<lr-card actionable>body</lr-card>`
      )) as LyraCard;
      const activation = el.shadowRoot!.querySelector(
        '[part="activation-button"]'
      ) as HTMLButtonElement;
      expect(activation.tagName).to.equal("BUTTON");
      expect(activation.getAttribute("aria-label")).to.equal("body");
      expect(activation.getAttribute("tabindex")).to.equal("0");
      expect(getComputedStyle(activation).minInlineSize).to.equal("36px");
      expect(getComputedStyle(activation).minBlockSize).to.equal("36px");
      expect(base(el).hasAttribute("tabindex")).to.be.false;
      expect(base(el).hasAttribute("role")).to.be.false;

      const fired = oneEvent(el, "lr-card-activate");
      base(el).click();
      await fired;
    });

    it("derives its fallback name from aria-labelledby and image alternatives", async () => {
      const el = (await fixture(html`
        <lr-card actionable>
          <span aria-labelledby="card-semantic-name">Visible fallback</span>
          <span id="card-semantic-name" hidden><img alt="Quarterly chart" /></span>
        </lr-card>
      `)) as LyraCard;
      const activation = el.shadowRoot!.querySelector(
        '[part="activation-button"]'
      ) as HTMLButtonElement;

      expect(activation.getAttribute("aria-label")).to.equal("Quarterly chart");
      el.querySelector("img")!.alt = "Annual chart";
      await waitUntil(
        () => activation.getAttribute("aria-label") === "Annual chart",
        "the slotted alt observer renames the activation button"
      );
      await el.updateComplete;
      expect(activation.getAttribute("aria-label")).to.equal("Annual chart");
    });

    it("falls back to a non-empty accessible name when the card content has no derivable text", async () => {
      const el = (await fixture(html`
        <lr-card actionable>
          <img slot="image" alt="" />
        </lr-card>
      `)) as LyraCard;
      const activation = el.shadowRoot!.querySelector(
        '[part="activation-button"]'
      ) as HTMLButtonElement;
      expect(activation.getAttribute("aria-label")).to.not.equal("");
      expect(activation.hasAttribute("aria-label")).to.be.true;
      await expect(el).to.be.accessible();
    });

    it("uses the native activation button for keyboard-equivalent activation", async () => {
      const el = (await fixture(
        html`<lr-card actionable>body</lr-card>`
      )) as LyraCard;
      const activation = el.shadowRoot!.querySelector(
        '[part="activation-button"]'
      ) as HTMLButtonElement;
      const fired = oneEvent(el, "lr-card-activate");
      activation.click();
      await fired;
    });

    it("forwards host click() to the native activation button exactly once", async () => {
      const el = (await fixture(
        html`<lr-card actionable>body</lr-card>`
      )) as LyraCard;
      let activations = 0;
      el.addEventListener("lr-card-activate", () => (activations += 1));

      el.click();

      expect(activations).to.equal(1);
    });

    it("forwards host click() to the linked anchor without emitting lr-card-activate", async () => {
      const el = (await fixture(
        html`<lr-card href="/reports">body</lr-card>`
      )) as LyraCard;
      const anchor = el.shadowRoot!.querySelector<HTMLAnchorElement>('a[part="base"]')!;
      let linkActivations = 0;
      let cardActivations = 0;
      anchor.addEventListener("click", (event) => {
        event.preventDefault();
        linkActivations += 1;
      });
      el.addEventListener("lr-card-activate", () => (cardActivations += 1));

      el.click();

      expect(linkActivations).to.equal(1);
      expect(cardActivations).to.equal(0);
    });

    it("keeps host click() inert for a passive card", async () => {
      const el = (await fixture(html`<lr-card>body</lr-card>`)) as LyraCard;
      const root = base(el);
      let rootClicks = 0;
      root.addEventListener("click", () => (rootClicks += 1));

      el.click();

      expect(rootClicks).to.equal(0);
    });

    it("forwards the host aria-label to the native activation owner and keeps it live", async () => {
      const el = (await fixture(
        html`<lr-card actionable aria-label="Open project">body</lr-card>`
      )) as LyraCard;
      const activation = el.shadowRoot!.querySelector(
        '[part="activation-button"]'
      ) as HTMLButtonElement;
      expect(activation.getAttribute("aria-label")).to.equal("Open project");

      el.setAttribute("aria-label", "Open archived project");
      await el.updateComplete;
      expect(activation.getAttribute("aria-label")).to.equal(
        "Open archived project"
      );
    });

    it("retains an explicit empty accessible label before falling back to card content", async () => {
      const el = (await fixture(
        html`<lr-card actionable aria-label="">Monthly report</lr-card>`
      )) as LyraCard;
      const activation = el.shadowRoot!.querySelector(
        '[part="activation-button"]'
      ) as HTMLButtonElement;

      expect(activation.getAttribute("aria-label")).to.equal("");

      el.removeAttribute("aria-label");
      await el.updateComplete;
      expect(activation.getAttribute("aria-label")).to.equal("Monthly report");

      el.accessibleLabel = "";
      await el.updateComplete;
      expect(activation.getAttribute("aria-label")).to.equal("");
    });

    it("refreshes its content-derived activation name after detached text changes", async () => {
      const el = (await fixture(
        html`<lr-card actionable>Original project</lr-card>`
      )) as LyraCard;
      const parent = el.parentElement!;
      el.remove();
      el.textContent = "Renamed while detached";
      parent.append(el);
      await el.updateComplete;

      const activation = el.shadowRoot!.querySelector(
        '[part="activation-button"]'
      ) as HTMLButtonElement;
      expect(activation.getAttribute("aria-label")).to.equal(
        "Renamed while detached"
      );
    });

    it("does not emit when the click originates in a slotted interactive control", async () => {
      const el = (await fixture(html`
        <lr-card actionable>
          <lr-button slot="actions">Edit</lr-button>
          <a href="#x" id="deep-link">Deep link</a>
          <span id="plain">Plain text</span>
        </lr-card>
      `)) as LyraCard;
      let count = 0;
      el.addEventListener("lr-card-activate", () => (count += 1));

      (el.querySelector("lr-button") as HTMLElement).click();
      (el.querySelector("#deep-link") as HTMLElement).click();
      await el.updateComplete;
      expect(count).to.equal(0);

      // A click on non-interactive slotted content still activates the card.
      (el.querySelector("#plain") as HTMLElement).dispatchEvent(
        new MouseEvent("click", { bubbles: true, composed: true })
      );
      await el.updateComplete;
      expect(count).to.equal(1);
    });

    it("uses the adopted owner observer and recognizes a destination-realm nested control", async () => {
      const el = (await fixture(html`<lr-card actionable>body</lr-card>`)) as LyraCard;
      await el.updateComplete;
      el.remove();
      const iframe = document.createElement("iframe");
      document.body.append(iframe);
      const frameDocument = iframe.contentDocument;
      const frameWindow = iframe.contentWindow;
      if (!frameDocument || !frameWindow) {
        iframe.remove();
        throw new Error("The iframe realm was unavailable.");
      }
      const originalMutationObserver = frameWindow.MutationObserver;
      let observations = 0;
      let disconnects = 0;
      class OwnerMutationObserver implements MutationObserver {
        private observesCard = false;
        constructor(_callback: MutationCallback) {}
        observe(target: Node): void {
          if (target === el) {
            this.observesCard = true;
            observations += 1;
          }
        }
        takeRecords(): MutationRecord[] { return []; }
        disconnect(): void { if (this.observesCard) disconnects += 1; }
      }
      frameWindow.MutationObserver = OwnerMutationObserver;

      try {
        frameDocument.body.append(frameDocument.adoptNode(el));
        await el.updateComplete;
        expect(observations, "the destination window observes the card content").to.be.greaterThan(0);
        const button = frameDocument.createElement("button");
        button.textContent = "Edit";
        el.append(button);
        let activations = 0;
        el.addEventListener("lr-card-activate", () => { activations += 1; });
        button.dispatchEvent(new frameWindow.MouseEvent("click", { bubbles: true, composed: true }));
        expect(activations, "the foreign-realm nested button keeps its own click").to.equal(0);

        document.adoptNode(el);
        expect(disconnects, "adoption disconnects the old content observer").to.be.greaterThan(0);
      } finally {
        frameWindow.MutationObserver = originalMutationObserver;
        if (el.ownerDocument !== document) document.adoptNode(el);
        el.remove();
        iframe.remove();
      }
    });

    it("leaves the href path untouched: no tabindex of its own and no lr-card-activate", async () => {
      const el = (await fixture(
        html`<lr-card actionable href="/x">body</lr-card>`
      )) as LyraCard;
      const anchor = base(el);
      expect(anchor.tagName.toLowerCase()).to.equal("a");
      // The <a href> is already natively focusable and natively activated by Enter -- adding a
      // tabindex or a synthetic activation event would double-fire the navigation.
      expect(anchor.hasAttribute("tabindex")).to.be.false;
      expect(el.shadowRoot!.querySelector('[part="activation-button"]') === null).to.be.true;

      let fired = false;
      el.addEventListener("lr-card-activate", () => (fired = true));
      key(anchor, "Enter");
      key(anchor, " ");
      await el.updateComplete;
      expect(fired).to.be.false;
    });

    it("without actionable, renders passive output and never emits", async () => {
      const el = (await fixture(html`<lr-card>body</lr-card>`)) as LyraCard;
      expect(base(el).hasAttribute("tabindex")).to.be.false;
      expect(base(el).hasAttribute("role")).to.be.false;
      expect(el.shadowRoot!.querySelector('[part="activation-button"]') === null).to.be.true;

      let fired = false;
      el.addEventListener("lr-card-activate", () => (fired = true));
      base(el).click();
      key(base(el), "Enter");
      key(base(el), " ");
      await el.updateComplete;
      expect(fired).to.be.false;
    });
  });});

describe('content-derived activation name work', () => {
  async function withContentWorkCounters(
    run: (counts: { reads: number; observations: number; disconnects: number }) => Promise<void>,
  ): Promise<void> {
    const originalStyle = window.getComputedStyle;
    const OriginalObserver = window.MutationObserver;
    const counts = { reads: 0, observations: 0, disconnects: 0 };
    window.getComputedStyle = function (element, pseudo) {
      if (element.hasAttribute('data-card-name-probe')) counts.reads += 1;
      return originalStyle.call(this, element, pseudo);
    };
    window.MutationObserver = class extends OriginalObserver {
      private observesCard = false;
      override observe(target: Node, options?: MutationObserverInit): void {
        if (target instanceof Element && target.matches('lr-card[data-card-work-probe]')) {
          counts.observations += 1;
          this.observesCard = true;
        }
        super.observe(target, options);
      }
      override disconnect(): void {
        if (this.observesCard) counts.disconnects += 1;
        super.disconnect();
      }
    };
    try {
      await run(counts);
    } finally {
      window.getComputedStyle = originalStyle;
      window.MutationObserver = OriginalObserver;
    }
  }

  async function settleContent(card: LyraCard): Promise<void> {
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    await card.updateComplete;
  }

  function name(card: LyraCard): string | null {
    return card.shadowRoot!.querySelector('[part="activation-button"]')?.getAttribute('aria-label') ?? null;
  }

  it('does not project or observe passive, linked, or explicitly named card content', async () => {
    await withContentWorkCounters(async counts => {
      const host = await fixture<HTMLElement>(html`
        <div>
          <lr-card data-card-work-probe><span data-card-name-probe>Passive</span></lr-card>
          <lr-card data-card-work-probe actionable href="/report"><span data-card-name-probe>Linked</span></lr-card>
          <lr-card data-card-work-probe actionable aria-label="Explicit"><span data-card-name-probe>Named</span></lr-card>
          <lr-card data-card-work-probe actionable aria-label=""><span data-card-name-probe>Empty label</span></lr-card>
          <lr-card data-card-work-probe actionable .accessibleLabel=${'Property label'}><span data-card-name-probe>Property</span></lr-card>
        </div>
      `);
      const cards = [...host.querySelectorAll<LyraCard>('lr-card')];
      await Promise.all(cards.map(card => card.updateComplete));
      expect(counts.reads, 'unused fallback projections at mount').to.equal(0);
      expect(counts.observations, 'unused fallback observers at mount').to.equal(0);
      for (const card of cards) card.querySelector('[data-card-name-probe]')!.textContent = 'Changed';
      await Promise.all(cards.map(settleContent));
      expect(counts.reads, 'unused fallback projections after mutation').to.equal(0);
      expect(counts.observations).to.equal(0);
      expect(name(cards[2]!)).to.equal('Explicit');
      expect(name(cards[3]!)).to.equal('');
      expect(name(cards[4]!)).to.equal('Property label');
      expect(cards[1]!.shadowRoot!.querySelector('a')!.getAttribute('aria-labelledby')).to.equal('linked-content');
    });
  });

  it('starts and stops fallback work as action, safe links, and explicit labels change', async () => {
    await withContentWorkCounters(async counts => {
      const card = await fixture<LyraCard>(html`<lr-card data-card-work-probe><span data-card-name-probe>Initial</span></lr-card>`);
      const text = card.querySelector('[data-card-name-probe]')!;
      expect(counts.reads).to.equal(0);
      card.actionable = true;
      await card.updateComplete;
      expect(name(card)).to.equal('Initial');
      expect(counts.reads).to.be.greaterThan(0);
      expect(counts.observations).to.be.greaterThan(0);
      card.setAttribute('aria-label', 'Explicit');
      await card.updateComplete;
      expect(counts.disconnects).to.be.greaterThan(0);
      let reads = counts.reads;
      text.textContent = 'While labelled';
      await settleContent(card);
      expect(counts.reads).to.equal(reads);
      card.removeAttribute('aria-label');
      await card.updateComplete;
      expect(name(card)).to.equal('While labelled');
      card.accessibleLabel = '';
      await card.updateComplete;
      reads = counts.reads;
      text.textContent = 'While empty labelled';
      await settleContent(card);
      expect(name(card)).to.equal('');
      expect(counts.reads).to.equal(reads);
      Reflect.set(card, 'accessibleLabel', undefined);
      await card.updateComplete;
      expect(name(card)).to.equal('While empty labelled');
      text.textContent = 'Undefined label fallback';
      await settleContent(card);
      expect(name(card)).to.equal('Undefined label fallback');
      card.href = '/report';
      await card.updateComplete;
      reads = counts.reads;
      text.textContent = 'While linked';
      await settleContent(card);
      expect(counts.reads).to.equal(reads);
      card.href = 'javascript:alert(1)';
      await card.updateComplete;
      expect(name(card)).to.equal('While linked');
      card.disabled = true;
      text.textContent = 'Disabled action';
      await settleContent(card);
      expect(name(card)).to.equal('Disabled action');
      card.actionable = false;
      await card.updateComplete;
      reads = counts.reads;
      text.textContent = 'Passive again';
      await settleContent(card);
      expect(counts.reads).to.equal(reads);
      card.actionable = true;
      await card.updateComplete;
      expect(name(card)).to.equal('Passive again');
    });
  });

  it('recomputes current visibility, inert content, and shadow text when fallback becomes needed', async () => {
    const card = await fixture<LyraCard>(html`
      <lr-card aria-label="Explicit">
        <span hidden>Hidden</span><span inert>Inert</span>
        <span style="visibility:hidden">Invisible<span style="visibility:visible">Visible</span></span>
        <span id="card-shadow-name"></span>
      </lr-card>
    `);
    const shadow = card.querySelector('#card-shadow-name')!.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<span>Shadow</span>';
    card.actionable = true;
    card.removeAttribute('aria-label');
    await card.updateComplete;
    expect(name(card)).to.equal('Visible Shadow');
    shadow.querySelector('span')!.textContent = 'Updated shadow';
    await settleContent(card);
    expect(name(card)).to.equal('Visible Updated shadow');
    card.querySelector('[inert]')!.removeAttribute('inert');
    await settleContent(card);
    expect(name(card)).to.equal('Inert Visible Updated shadow');
  });

  it('tracks late shadow upgrades only while the unnamed action needs content', async () => {
    const card = await fixture<LyraCard>(html`<lr-card actionable><card-name-late-upgrade></card-name-late-upgrade></lr-card>`);
    expect(name(card)).to.equal('Open');
    customElements.define('card-name-late-upgrade', class extends HTMLElement {
      constructor() {
        super();
        this.attachShadow({ mode: 'open' }).innerHTML = '<span>Upgraded name</span>';
      }
    });
    await waitUntil(() => name(card) === 'Upgraded name');
    const content = card.firstElementChild!.shadowRoot!.querySelector('span')!;
    card.accessibleLabel = 'Explicit';
    await card.updateComplete;
    content.textContent = 'Upgrade while named';
    await settleContent(card);
    expect(name(card)).to.equal('Explicit');
    card.accessibleLabel = null;
    await card.updateComplete;
    expect(name(card)).to.equal('Upgrade while named');
    content.textContent = 'Live upgraded name';
    await waitUntil(() => name(card) === 'Live upgraded name');
  });

  it('uses current names with native keyboard and pointer activation after a mode transition', async () => {
    const card = await fixture<LyraCard>(html`<lr-card><span>Current action</span></lr-card>`);
    card.actionable = true;
    await card.updateComplete;
    const button = card.shadowRoot!.querySelector<HTMLButtonElement>('[part="activation-button"]')!;
    expect(name(card)).to.equal('Current action');
    let activations = 0;
    card.addEventListener('lr-card-activate', () => { activations += 1; });
    await focusByKeyboard(button);
    await sendKeys({ press: 'Enter' });
    await sendKeys({ press: 'Space' });
    expect(activations).to.equal(2);
    const rect = card.querySelector('span')!.getBoundingClientRect();
    try {
      await sendMouse({ type: 'click', position: [Math.round(rect.x + rect.width / 2), Math.round(rect.y + rect.height / 2)] });
      await waitUntil(() => activations === 3);
    } finally {
      await resetMouse();
    }
    await expect(card).to.be.accessible();
  });

  it('keeps adopted passive cards idle and observes the destination realm when action naming starts', async () => {
    const card = await fixture<LyraCard>(html`<lr-card><span data-card-name-probe>Original</span></lr-card>`);
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Card destination"></iframe>`);
    const owner = frame.contentDocument!;
    const realm = frame.contentWindow!;
    const originalStyle = realm.getComputedStyle;
    let reads = 0;
    realm.getComputedStyle = function (element, pseudo) {
      if (element.hasAttribute('data-card-name-probe')) reads += 1;
      return originalStyle.call(this, element, pseudo);
    };
    try {
      owner.body.append(owner.adoptNode(card));
      await card.updateComplete;
      expect(reads).to.equal(0);
      card.querySelector('span')!.textContent = 'Destination action';
      card.actionable = true;
      await card.updateComplete;
      expect(name(card)).to.equal('Destination action');
      expect(reads).to.be.greaterThan(0);
      card.querySelector('span')!.textContent = 'Destination update';
      await waitUntil(() => name(card) === 'Destination update');
      card.accessibleLabel = 'Explicit';
      await card.updateComplete;
      const previousReads = reads;
      card.querySelector('span')!.textContent = 'Unused destination update';
      await settleContent(card);
      expect(reads).to.equal(previousReads);
      expect(name(card)).to.equal('Explicit');
    } finally {
      realm.getComputedStyle = originalStyle;
      document.adoptNode(card);
      card.remove();
    }
  });

  it('keeps passive reconnects idle and refreshes fallback after detached mode changes', async () => {
    await withContentWorkCounters(async counts => {
      const card = await fixture<LyraCard>(html`<lr-card data-card-work-probe><span data-card-name-probe>Original</span></lr-card>`);
      const parent = card.parentNode!;
      card.remove();
      card.querySelector('span')!.textContent = 'Detached passive';
      parent.appendChild(card);
      await card.updateComplete;
      expect(counts.reads).to.equal(0);
      expect(counts.observations).to.equal(0);
      card.remove();
      card.actionable = true;
      card.querySelector('span')!.textContent = 'Detached action';
      parent.appendChild(card);
      await card.updateComplete;
      expect(name(card)).to.equal('Detached action');
      card.remove();
      card.actionable = false;
      parent.appendChild(card);
      await card.updateComplete;
      const reads = counts.reads;
      card.querySelector('span')!.textContent = 'Passive restored';
      await settleContent(card);
      expect(counts.reads).to.equal(reads);
    });
  });
});

it('activates only the inner one of two nested cards', async () => {
  const outer = await fixture<LyraCard>(html`<lr-card actionable>Outer
    <lr-card actionable><span>Inner</span></lr-card><button part="activation-button">Own</button></lr-card>`);
  const inner = outer.querySelector('lr-card')!;
  await inner.updateComplete;
  const activated: string[] = [];
  outer.addEventListener('lr-card-activate', event => activated.push(event.target === inner ? 'inner' : 'outer'));
  for (const [press, expected] of [
    [() => inner.click(), ['inner']],
    [() => inner.querySelector('span')!.click(), ['inner']],
    [() => outer.querySelector('button')!.click(), []],
    [() => outer.click(), ['outer']],
  ] as const) {
    activated.length = 0;
    press();
    expect(activated).to.deep.equal(expected);
  }
});
