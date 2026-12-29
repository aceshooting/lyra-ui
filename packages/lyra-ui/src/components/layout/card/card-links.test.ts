import { fixture, expect, html, waitUntil } from "@open-wc/testing";
import { sendKeys } from '@web/test-runner-commands';
import "../../lr-card.js";
import "../../lr-button.js";
import "../../lr-stat.js";
import type { LyraCard } from "../../lr-card.js";
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { roundedCenterOf } from '../../../../test/geometry.js';
import { base } from '../../../../test/card-fixtures.js';

describe("lr-card", () => {

  it("keeps a linked card's slotted controls independently operable", async () => {
    const el = (await fixture(html`
      <lr-card href="#card-details">
        <button id="linked-card-action" slot="footer-actions" type="button">Download</button>
        <lr-button id="linked-card-lyra-action" slot="actions">Open</lr-button>
      </lr-card>
    `)) as LyraCard;
    const anchor = el.shadowRoot!.querySelector<HTMLAnchorElement>('a[part="base"]')!;
    const action = el.querySelector<HTMLButtonElement>("#linked-card-action")!;
    const lyraAction = el.querySelector<HTMLElement>("#linked-card-lyra-action")!;
    let anchorClicks = 0;
    let actionClicks = 0;
    let lyraActionClicks = 0;
    anchor.addEventListener("click", (event) => {
      anchorClicks += 1;
      event.preventDefault();
    });
    action.addEventListener("click", () => (actionClicks += 1));
    lyraAction.addEventListener("click", () => (lyraActionClicks += 1));

    expect(
      action.assignedSlot?.closest('a[part~="base"]')?.localName ?? null
    ).to.equal(null);
    expect(
      lyraAction.assignedSlot?.closest('a[part~="base"]')?.localName ?? null
    ).to.equal(null);
    action.scrollIntoView();
    const actionRect = action.getBoundingClientRect();
    try {
      await sendMouse({
        type: "move",
        position: [
          Math.round(actionRect.left + actionRect.width / 2),
          Math.round(actionRect.top + actionRect.height / 2),
        ],
      });
      await sendMouse({ type: "down" });
      await sendMouse({ type: "up" });
    } finally {
      await resetMouse();
    }
    lyraAction.click();

    expect(actionClicks).to.equal(1);
    expect(lyraActionClicks).to.equal(1);
    expect(anchorClicks).to.equal(0);
    await expect(el).to.be.accessible();
  });

  it("keeps rich slotted content as a linked card's accessible name", async () => {
    const el = (await fixture(html`
      <lr-card href="#monthly-report">
        <img alt="Monthly report" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" />
      </lr-card>
    `)) as LyraCard;
    const anchor = el.shadowRoot!.querySelector<HTMLAnchorElement>('a[part="base"]')!;
    const content = el.shadowRoot!.querySelector<HTMLElement>(".linked-content")!;

    expect(anchor.getAttribute("aria-labelledby")).to.equal(content.id);
    expect(content.id).to.equal("linked-content");
    await expect(el).to.be.accessible();
  });

  it("gives a linked card's explicit host label precedence over linked content", async () => {
    const el = (await fixture(html`
      <lr-card href="#monthly-report" aria-label="Open monthly report">Monthly report</lr-card>
    `)) as LyraCard;
    const anchor = el.shadowRoot!.querySelector<HTMLAnchorElement>('a[part="base"]')!;

    expect(anchor.getAttribute("aria-label")).to.equal("Open monthly report");
    expect(anchor.hasAttribute("aria-labelledby")).to.be.false;

    el.setAttribute("aria-label", "");
    await el.updateComplete;
    expect(anchor.getAttribute("aria-label")).to.equal("");
    expect(anchor.hasAttribute("aria-labelledby")).to.be.false;

    el.removeAttribute("aria-label");
    await el.updateComplete;
    expect(anchor.hasAttribute("aria-label")).to.be.false;
    expect(anchor.getAttribute("aria-labelledby")).to.equal("linked-content");
  });

  it("follows a linked card for noninteractive slotted content", async () => {
    const el = (await fixture(html`
      <lr-card href="#card-details"><span id="linked-card-content">Open details</span></lr-card>
    `)) as LyraCard;
    const anchor = el.shadowRoot!.querySelector<HTMLAnchorElement>('a[part="base"]')!;
    let anchorClicks = 0;
    anchor.addEventListener("click", (event) => {
      anchorClicks += 1;
      event.preventDefault();
    });

    const content = el.querySelector<HTMLElement>("#linked-card-content")!;
    content.scrollIntoView();
    const contentRect = content.getBoundingClientRect();
    try {
      await sendMouse({
        type: "move",
        position: [
          Math.round(contentRect.left + contentRect.width / 2),
          Math.round(contentRect.top + contentRect.height / 2),
        ],
      });
      await sendMouse({ type: "down" });
      await sendMouse({ type: "up" });
    } finally {
      await resetMouse();
    }

    expect(anchorClicks).to.equal(1);
  });

  it("replaces a proxied content click with exactly one outward native anchor click", async () => {
    const el = (await fixture(html`
      <lr-card href="#card-details"><span id="content">Open details</span></lr-card>
    `)) as LyraCard;
    const anchor = el.shadowRoot!.querySelector<HTMLAnchorElement>('a[part="base"]')!;
    const content = el.querySelector<HTMLElement>("#content")!;
    let outwardClicks = 0;
    let anchorClicks = 0;
    el.addEventListener("click", () => (outwardClicks += 1));
    anchor.addEventListener("click", (event) => {
      anchorClicks += 1;
      event.preventDefault();
    });

    content.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
    expect(anchorClicks).to.equal(1);
    expect(outwardClicks).to.equal(1);

    content.addEventListener("click", (event) => event.preventDefault(), { once: true });
    content.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true, cancelable: true }));
    expect(anchorClicks).to.equal(1);
    expect(outwardClicks).to.equal(2);
  });

  it('delivers a trusted middle click on slotted text to the stretched link', async () => {
    const card = await fixture<LyraCard>(html`<lr-card href="#details"><span>Details</span></lr-card>`);
    const anchor = card.shadowRoot!.querySelector('a')!;
    const content = card.querySelector('span')!;
    const rect = content.getBoundingClientRect();
    let trusted = false;
    anchor.addEventListener('auxclick', event => {
      event.preventDefault();
      trusted = event.isTrusted && event.button === 1;
    }, { once: true });
    try {
      await sendMouse({ type: 'click', button: 'middle', position: [Math.round(rect.x + rect.width / 2), Math.round(rect.y + rect.height / 2)] });
      await waitUntil(() => trusted);
    } finally {
      await resetMouse();
    }
  });

  it('leaves a trusted middle press on a nested link with its own destination', async () => {
    const card = await fixture<LyraCard>(html`
      <lr-card href="#details"><a href="#download">Download</a></lr-card>
    `);
    const cardLink = card.shadowRoot!.querySelector('a')!;
    const download = card.querySelector('a')!;
    let capturedByCard = false;
    let downloads = 0;
    let cardActivations = 0;
    card.addEventListener('pointerdown', event => { capturedByCard = cardLink.hasPointerCapture(event.pointerId); });
    cardLink.addEventListener('auxclick', event => { cardActivations++; event.preventDefault(); });
    download.addEventListener('auxclick', event => {
      if (event.isTrusted && event.button === 1) downloads++;
      event.preventDefault();
    });
    const rect = download.getBoundingClientRect();
    try {
      await sendMouse({ type: 'click', button: 'middle', position: [Math.round(rect.x + rect.width / 2), Math.round(rect.y + rect.height / 2)] });
      await waitUntil(() => downloads === 1);
      expect(capturedByCard).to.equal(false);
      expect(cardActivations).to.equal(0);
    } finally { await resetMouse(); }
  });

  it('leaves a middle click with the inner linked card and ignores its content when disabled', async () => {
    const outer = await fixture<LyraCard>(html`
      <lr-card href="#outer"><lr-card href="#inner"><span>Inner</span></lr-card></lr-card>
    `);
    const inner = outer.querySelector('lr-card')!;
    await inner.updateComplete;
    const content = inner.querySelector('span')!;
    const clicks: string[] = [];
    for (const card of [outer, inner]) {
      const link = card.shadowRoot!.querySelector('a')!;
      for (const type of ['auxclick', 'click']) {
        link.addEventListener(type, event => {
          event.preventDefault();
          clicks.push(link.hash);
        });
      }
    }
    try {
      await sendMouse({ type: 'click', button: 'middle', position: roundedCenterOf(content) });
      await waitUntil(() => clicks.length > 0);
      expect(clicks).to.deep.equal(['#inner']);
      inner.disabled = true;
      await inner.updateComplete;
      content.click();
      expect(clicks).to.deep.equal(['#inner']);
    } finally { await resetMouse(); }
  });

  it('honors a canceled pointer press on linked text before taking pointer capture', async () => {
    const card = await fixture<LyraCard>(html`<lr-card href="#details"><span>Details</span></lr-card>`);
    const content = card.querySelector('span')!;
    const link = card.shadowRoot!.querySelector('a')!;
    let pointerId: number | undefined;
    content.addEventListener('pointerdown', event => { event.preventDefault(); pointerId = event.pointerId; });
    card.addEventListener('auxclick', event => event.preventDefault(), { capture: true });
    const rect = content.getBoundingClientRect();
    try {
      await sendMouse({ type: 'move', position: [Math.round(rect.x + rect.width / 2), Math.round(rect.y + rect.height / 2)] });
      await sendMouse({ type: 'down', button: 'middle' });
      await waitUntil(() => pointerId !== undefined);
      expect(link.hasPointerCapture(pointerId!)).to.equal(false);
    } finally { await resetMouse(); }
  });

  it('preserves modifier keys and the middle button when forwarding content activation', async () => {
    const card = await fixture<LyraCard>(html`<lr-card href="#details"><span>Details</span></lr-card>`);
    const anchor = card.shadowRoot!.querySelector('a')!;
    const content = card.querySelector('span')!;
    for (const [type, button] of [['click', 0], ['auxclick', 1]] as const) {
      let outward = 0;
      let observed: MouseEvent | undefined;
      anchor.addEventListener(type, event => { observed = event; event.preventDefault(); }, { once: true });
      card.addEventListener(type, () => { outward++; }, { once: true });
      const accepted = content.dispatchEvent(new MouseEvent(type, {
        bubbles: true, composed: true, cancelable: true, button, ctrlKey: true, metaKey: true, altKey: true, shiftKey: true,
      }));
      expect(accepted).to.equal(false);
      expect(outward).to.equal(1);
      expect(observed).to.include({ button, ctrlKey: true, metaKey: true, altKey: true, shiftKey: true });
    }
  });

  it("merges author rel tokens with the target security floor and strips opener", async () => {
    const el = (await fixture(html`
      <lr-card href="/report" target="_blank" rel="nofollow sponsored opener">Report</lr-card>
    `)) as LyraCard;
    const anchor = el.shadowRoot!.querySelector<HTMLAnchorElement>('a[part="base"]')!;
    expect(new Set(anchor.rel.split(/\s+/))).to.deep.equal(
      new Set(["nofollow", "sponsored", "noopener", "noreferrer"])
    );

    el.target = undefined;
    await el.updateComplete;
    expect(anchor.rel).to.equal("nofollow sponsored");
  });

  it("gives every linked card action presentation without a redundant actionable flag", async () => {
    const el = (await fixture(html`<lr-card href="/report">Report</lr-card>`)) as LyraCard;
    const anchor = el.shadowRoot!.querySelector<HTMLAnchorElement>('a[part="base"]')!;
    expect(anchor.dataset['actionable']).to.equal("true");
    expect(getComputedStyle(anchor).cursor).to.equal("pointer");
  });});

describe("linked card border-radius stays in sync with its visible content clip", () => {
  it("keeps a non-linked card's [part=base] following a direct ::part(base) override (unset-regression: only the linked-mode overlay is pinned)", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div class="plain-radius-probe">
        <style>
          .plain-radius-probe lr-card::part(base) {
            border-radius: 22px;
          }
        </style>
        <lr-card>plain body</lr-card>
      </div>
    `);
    const el = wrapper.querySelector<LyraCard>("lr-card")!;
    await el.updateComplete;
    expect(getComputedStyle(base(el)).borderRadius).to.equal("22px");
  });

  it("keeps a linked card's invisible overlay and visible content clip radius identical through the --border-radius hook", async () => {
    const el = (await fixture(
      html`<lr-card href="/x" style="--border-radius: 17px">body</lr-card>`
    )) as LyraCard;
    const anchor = el.shadowRoot!.querySelector<HTMLElement>('a[part="base"]')!;
    const content = el.shadowRoot!.querySelector<HTMLElement>(".linked-content")!;
    expect(getComputedStyle(anchor).borderRadius).to.equal("17px");
    expect(getComputedStyle(content).borderRadius).to.equal("17px");
  });

  it("never lets a direct ::part(base) override reshape only the invisible overlay (defect: used to mismatch the visible content clip)", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div class="linked-radius-probe">
        <style>
          .linked-radius-probe lr-card::part(base) {
            border-radius: 31px;
          }
        </style>
        <lr-card href="/x">body</lr-card>
      </div>
    `);
    const el = wrapper.querySelector<LyraCard>("lr-card")!;
    await el.updateComplete;
    const anchor = el.shadowRoot!.querySelector<HTMLElement>('a[part="base"]')!;
    const content = el.shadowRoot!.querySelector<HTMLElement>(".linked-content")!;
    const anchorRadius = getComputedStyle(anchor).borderRadius;
    // The overlay's own radius never drifts from the visible clip's -- a ::part(base) rule alone
    // can no longer reshape one without the other, so there is no radius it can set that produces
    // mismatched corners.
    expect(anchorRadius).to.not.equal("31px");
    expect(getComputedStyle(content).borderRadius).to.equal(anchorRadius);
  });
});


it('releases a captured middle press dragged outside the linked card without following the link', async () => {
  const card = await fixture<LyraCard>(html`<lr-card href="#details" style="display:block;width:200px"><span>Details</span></lr-card>`);
  const link = card.shadowRoot!.querySelector('a')!;
  const text = card.querySelector('span')!.getBoundingClientRect();
  const inside: [number, number] = [Math.round(text.x + text.width / 2), Math.round(text.y + text.height / 2)];
  const outside: [number, number] = [Math.ceil(card.getBoundingClientRect().right + 10), inside[1]];
  let pointer = -1;
  let navigations = 0;
  card.addEventListener('pointerdown', event => { pointer = event.pointerId; });
  link.addEventListener('auxclick', event => { if (!event.defaultPrevented) navigations++; event.preventDefault(); });
  try {
    await sendMouse({ type: 'move', position: inside });
    await sendMouse({ type: 'down', button: 'middle' });
    expect(link.hasPointerCapture(pointer)).to.equal(true);
    await sendMouse({ type: 'move', position: outside });
    expect(link.hasPointerCapture(pointer)).to.equal(false);
    await sendMouse({ type: 'up', button: 'middle' });
    expect(navigations).to.equal(0);
  } finally { await resetMouse(); }
});

it('leaves presses on a nested linked stat, and on a disabled card in a linked stat, alone', async () => {
  const outer = await fixture<LyraCard>(html`<lr-card href="#card"><lr-stat href="#stat" label="Users" value="42"><span slot="sub">Details</span></lr-stat></lr-card>`);
  const stat = outer.querySelector('lr-stat')!;
  await stat.updateComplete;
  const clicks: string[] = [];
  const watch = (host: Element) => {
    const link = host.shadowRoot!.querySelector('a')!;
    for (const type of ['auxclick', 'click']) link.addEventListener(type, event => { event.preventDefault(); clicks.push(link.hash); });
  };
  watch(outer);
  watch(stat);
  const content = stat.querySelector('span')!;
  let captured: boolean | undefined;
  outer.addEventListener('pointerdown', event => {
    captured = outer.shadowRoot!.querySelector('a')!.hasPointerCapture(event.pointerId);
  });
  try {
    await sendKeys({ down: 'Shift' });
    await sendMouse({ type: 'click', position: roundedCenterOf(content) });
    await waitUntil(() => clicks.length > 0);
    expect(clicks).to.deep.equal(['#stat']);
    expect(captured).to.equal(false);
    await sendKeys({ up: 'Shift' });
    await sendMouse({ type: 'click', button: 'middle', position: roundedCenterOf(content) });
    expect(clicks).to.not.include('#card');
  } finally {
    await sendKeys({ up: 'Shift' });
    await resetMouse();
  }

  const linked = await fixture<HTMLElement>(html`<lr-stat href="#stat" label="Users" value="42"><lr-card slot="sub" href="#inner" disabled><span>Details</span></lr-card></lr-stat>`);
  await linked.querySelector('lr-card')!.updateComplete;
  clicks.length = 0;
  watch(linked);
  linked.querySelector('span')!.click();
  expect(clicks).to.deep.equal([]);
});
