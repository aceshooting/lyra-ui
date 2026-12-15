import { focusAfterPointer } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";
import "../../lr-chat-message.js";
import "../../lr-markdown-core.js";
import type { LyraChatMessage } from "../../lr-chat-message.js";
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from "../../../internal/announcer.js";
import { setReducedMotion } from "../../../../test/wtr-media.js";
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';

let earlierAnnouncements = new Set<Element>();
beforeEach(() => {
  earlierAnnouncements = new Set(document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}] > *`));
});

/** The latest announcement made during the current test, optionally of one politeness. */
function liveRegionText(politeness?: "polite" | "assertive"): string {
  const selector = politeness ? `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="${politeness}"] > *` : `[${ANNOUNCEMENT_SINK_ATTRIBUTE}] > *`;
  const fresh = [...document.querySelectorAll(selector)].filter((node) => !earlierAnnouncements.has(node));
  return fresh.at(-1)?.textContent ?? "";
}

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('ar-EG', ['promptStudioRoleAssistant']);
it('defaults to messageRole="assistant" and status="sent" without taking over the native role property', async () => {
  const el = (await fixture(
    html`<lr-chat-message>hi</lr-chat-message>`
  )) as LyraChatMessage;
  expect(el.messageRole).to.equal("assistant");
  expect(el.status).to.equal("sent");
  expect(el.getAttribute("message-role")).to.equal("assistant");
  expect(el.getAttribute("status")).to.equal("sent");
  expect(el.hasAttribute("role")).to.be.false;
});

it('inherits a 20px consumer font into the collapse control and its glyph', async () => {
  const el = (await fixture(html`
    <lr-chat-message collapsible style="font-size:20px">Message</lr-chat-message>
  `)) as LyraChatMessage;
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="collapse-button"]')!;
  const glyph = button.querySelector<SVGElement>('svg')!;

  expect(getComputedStyle(button).fontSize).to.equal('20px');
  expect(getComputedStyle(glyph).width).to.equal('20px');
  expect(getComputedStyle(glyph).height).to.equal('20px');
});

it("normalizes an out-of-set status attribute to sent instead of throwing during render", async () => {
  const el = (await fixture(
    html`<lr-chat-message status="delivered">hi</lr-chat-message>`
  )) as LyraChatMessage;

  expect(el.status).to.equal("sent");
  expect(el.getAttribute("status")).to.equal("sent");
  expect(el.shadowRoot!.querySelectorAll('[part~="bubble"]')).to.have.lengthOf(1);
});

it("normalizes an out-of-set post-mount status transition without wedging later updates", async () => {
  const el = (await fixture(
    html`<lr-chat-message status="sent">hi</lr-chat-message>`
  )) as LyraChatMessage;

  el.setAttribute("status", "queued");
  await el.updateComplete;

  expect(el.status).to.equal("sent");
  expect(el.getAttribute("status")).to.equal("sent");
  expect(el.shadowRoot!.querySelectorAll('[part~="bubble"]')).to.have.lengthOf(1);
});

it("reflects an explicit message-role attribute back to messageRole", async () => {
  const el = (await fixture(
    html`<lr-chat-message message-role="user">hi</lr-chat-message>`
  )) as LyraChatMessage;
  expect(el.messageRole).to.equal("user");
  expect(el.getAttribute("message-role")).to.equal("user");
});

it("keeps native host role semantics independent from messageRole", async () => {
  const el = (await fixture(
    html`<lr-chat-message role="region" message-role="user"
      >hi</lr-chat-message
    >`
  )) as LyraChatMessage;
  expect(el.role).to.equal("region");
  expect(el.messageRole).to.equal("user");
});

it('names the role-owning article with localized author identity and honors a host aria-label override', async () => {
  const el = (await fixture(html`
    <lr-chat-message
      message-role="system"
      .strings=${{ promptStudioRoleSystem: 'Système' }}
      >hi</lr-chat-message
    >
  `)) as LyraChatMessage;
  const bubble = el.shadowRoot!.querySelector('[part="bubble"]') as HTMLElement;
  expect(bubble.getAttribute('role')).to.equal('article');
  expect(bubble.getAttribute('aria-label')).to.equal('Système');
  expect(bubble.querySelector('.sr-only') === null).to.equal(true);

  el.setAttribute('aria-label', 'Release assistant');
  await el.updateComplete;
  expect(bubble.getAttribute('aria-label')).to.equal('Release assistant');

  el.setAttribute('aria-label', '   ');
  await el.updateComplete;
  expect(bubble.getAttribute('aria-label')).to.equal('Système');

  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(bubble.getAttribute('aria-label')).to.equal('');
});

it("normalizes a Date, an ISO string, and an invalid string for timestamp", async () => {
  const el = (await fixture(
    html`<lr-chat-message>hi</lr-chat-message>`
  )) as LyraChatMessage;
  expect(el.shadowRoot!.querySelector('[part="timestamp"]') == null).to.be.true;

  const date = new Date("2024-03-01T10:30:00Z");
  el.timestamp = date;
  await el.updateComplete;
  let time = el.shadowRoot!.querySelector('[part="timestamp"]') as HTMLElement;
  expect(time != null).to.equal(true);
  expect(time.getAttribute("datetime")).to.equal(date.toISOString());

  el.timestamp = "2024-03-01T10:30:00Z";
  await el.updateComplete;
  time = el.shadowRoot!.querySelector('[part="timestamp"]') as HTMLElement;
  expect(time.getAttribute("datetime")).to.equal(date.toISOString());

  el.timestamp = "not a date";
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="timestamp"]') == null,
    "invalid input renders nothing, like unset"
  ).to.be.true;
});

it("uses the default hour:minute formatter, overridable via formatTimestamp", async () => {
  const date = new Date("2024-03-01T10:30:00Z");
  const el = (await fixture(
    html`<lr-chat-message .timestamp=${date}>hi</lr-chat-message>`
  )) as LyraChatMessage;
  const time = el.shadowRoot!.querySelector(
    '[part="timestamp"]'
  ) as HTMLElement;
  expect(time.textContent!.trim().length).to.be.greaterThan(0);

  el.formatTimestamp = (d) => `custom:${d.getUTCFullYear()}`;
  await el.updateComplete;
  expect(
    (el.shadowRoot!.querySelector('[part="timestamp"]') as HTMLElement)
      .textContent
  ).to.equal("custom:2024");
});

it("formats the default timestamp with the effective locale", async () => {
  const date = new Date("2024-03-01T10:30:00Z");
  const el = (await fixture(
    html`<lr-chat-message locale="ar-EG" .timestamp=${date}
      >hi</lr-chat-message
    >`
  )) as LyraChatMessage;
  const expected = new Intl.DateTimeFormat("ar-EG", {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);

  expect(
    (el.shadowRoot!.querySelector('[part="timestamp"]') as HTMLElement)
      .textContent
  ).to.equal(expected);
});

it("does not render the collapse button unless collapsible, and hides the body only while collapsed", async () => {
  const el = (await fixture(
    html`<lr-chat-message>hi</lr-chat-message>`
  )) as LyraChatMessage;
  expect(el.shadowRoot!.querySelector('[part="collapse-button"]') == null).to.be
    .true;
  expect(
    (el.shadowRoot!.querySelector('[part="body"]') as HTMLElement).hasAttribute(
      "hidden"
    )
  ).to.be.false;

  el.collapsible = true;
  el.collapsed = true;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="collapse-button"]')).to.exist;
  expect(
    (el.shadowRoot!.querySelector('[part="body"]') as HTMLElement).hasAttribute(
      "hidden"
    )
  ).to.be.true;
});

it("emits a cancelable collapse request followed by lr-toggle only after commit", async () => {
  const el = (await fixture(
    html`<lr-chat-message collapsible>hi</lr-chat-message>`
  )) as LyraChatMessage;
  let detail: unknown;
  el.addEventListener("lr-toggle", (e) => (detail = (e as CustomEvent).detail));

  const button = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLButtonElement;
  button.click();
  await el.updateComplete;

  expect(el.collapsed).to.be.true;
  expect(detail).to.deep.equal({ expanded: false });
  expect(button.getAttribute('aria-expanded')).to.equal('false');
  expect(button.getAttribute('aria-label')).to.equal('Toggle message');
  expect(button.hasAttribute('aria-pressed')).to.equal(false);

  button.click();
  await el.updateComplete;
  expect(el.collapsed).to.be.false;
  expect(detail).to.deep.equal({ expanded: true });
  expect(button.getAttribute('aria-expanded')).to.equal('true');
  expect(button.getAttribute('aria-label')).to.equal('Toggle message');
});

it("honors preventDefault on lr-toggle-request without mutating collapse state", async () => {
  const el = (await fixture(
    html`<lr-chat-message collapsible>hi</lr-chat-message>`
  )) as LyraChatMessage;
  let committed = false;
  el.addEventListener("lr-toggle-request", (event) => event.preventDefault());
  el.addEventListener("lr-toggle", () => (committed = true));
  (
    el.shadowRoot!.querySelector(
      '[part="collapse-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;
  expect(el.collapsed).to.equal(false);
  expect(committed).to.equal(false);
});

it('only renders the built-in retry button when status="failed", and it emits lr-message-retry', async () => {
  const el = (await fixture(
    html`<lr-chat-message status="sent">hi</lr-chat-message>`
  )) as LyraChatMessage;
  expect(el.shadowRoot!.querySelector('[part="retry-button"]') == null).to.be
    .true;

  el.status = "failed";
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector(
    '[part="retry-button"]'
  ) as HTMLButtonElement;
  expect(button != null).to.equal(true);

  let fired = false;
  el.addEventListener("lr-message-retry", () => (fired = true));
  button.click();
  expect(fired).to.be.true;
});

it("includes the optional stable message id in lr-message-retry detail", async () => {
  const el = (await fixture(
    html`<lr-chat-message message-id="message-42" status="failed"
      >hi</lr-chat-message
    >`
  )) as LyraChatMessage;
  const event = oneEvent(el, "lr-message-retry");
  el.shadowRoot!.querySelector<HTMLButtonElement>(
    '[part="retry-button"]'
  )!.click();
  expect((await event).detail).to.deep.equal({ messageId: "message-42" });
});

it("keeps focus inside the message when a lr-message-retry listener flips status away from failed", async () => {
  const el = (await fixture(
    html`<lr-chat-message status="failed">hi</lr-chat-message>`
  )) as LyraChatMessage;
  el.addEventListener("lr-message-retry", () => {
    el.status = "sent";
  });

  const button = el.shadowRoot!.querySelector(
    '[part="retry-button"]'
  ) as HTMLButtonElement;
  button.focus();
  button.click();
  await el.updateComplete;

  expect(
    el.shadowRoot!.querySelector('[part="retry-button"]') == null,
    "the retry button is gone once status flips"
  ).to.be.true;
  expect(
    el.shadowRoot!.activeElement !== null,
    "focus must not have silently reverted to <body>"
  ).to.equal(true);
  expect(
    el.shadowRoot!.activeElement ===
      el.shadowRoot!.querySelector('[part="bubble"]')
  ).to.equal(true);
});

it("does not steal focus from retry when the host leaves the failed state unchanged", async () => {
  const el = (await fixture(
    html`<lr-chat-message status="failed">hi</lr-chat-message>`
  )) as LyraChatMessage;
  const button = el.shadowRoot!.querySelector(
    '[part="retry-button"]'
  ) as HTMLButtonElement;
  button.focus();
  button.click();
  await el.updateComplete;
  expect(
    (el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute("part")
  ).to.equal("retry-button");
});

it("shows visible status text (not color alone) for sending/streaming/failed, and none for sent", async () => {
  const el = (await fixture(
    html`<lr-chat-message status="sending">hi</lr-chat-message>`
  )) as LyraChatMessage;
  expect(
    (el.shadowRoot!.querySelector('[part="status-text"]') as HTMLElement)
      .textContent
  ).to.equal("Sending…");

  el.status = "streaming";
  await el.updateComplete;
  expect(
    (el.shadowRoot!.querySelector('[part="status-text"]') as HTMLElement)
      .textContent
  ).to.equal("Responding…");

  el.status = "failed";
  await el.updateComplete;
  expect(
    (el.shadowRoot!.querySelector('[part="status-text"]') as HTMLElement)
      .textContent
  ).to.equal("Failed to send");

  el.status = "sent";
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="status-text"]') == null).to.be
    .true;
});

it("ignores an out-of-set status attribute instead of throwing during render", async () => {
  const el = (await fixture(
    html`<lr-chat-message status="delivered">hi</lr-chat-message>`
  )) as LyraChatMessage;
  expect(el.shadowRoot!.querySelector('[part~="bubble"]')).to.not.be.null;
  expect(el.status).to.equal("sent");
});

it("degrades an out-of-set post-mount status transition to sent instead of freezing on stale DOM", async () => {
  const el = (await fixture(
    html`<lr-chat-message status="sent">hi</lr-chat-message>`
  )) as LyraChatMessage;
  el.setAttribute("status", "queued");
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part~="bubble"]')).to.not.be.null;
  expect(el.status).to.equal("sent");
});

it("does not announce whatever status a message happens to mount with", async () => {
  await fixture(html`<lr-chat-message status="failed">hi</lr-chat-message>`);
  expect(liveRegionText()).to.equal("");
});

it("does not announce a status transition that happened while detached", async () => {
  const wrapper = (await fixture(
    html`<div><lr-chat-message status="sent">hi</lr-chat-message></div>`
  )) as HTMLElement;
  const el = wrapper.querySelector("lr-chat-message") as LyraChatMessage;
  wrapper.removeChild(el);
  el.status = "failed";
  wrapper.appendChild(el);
  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(liveRegionText()).to.equal("");

  el.status = "streaming";
  await el.updateComplete;
  el.status = "sent";
  await el.updateComplete;
  expect(
    liveRegionText(),
    "a transition after reconnect must not remain suppressed"
  ).to.equal("Message complete.");
});

it('announces a transition to status="failed" assertively via the internal live-region', async () => {
  const el = (await fixture(
    html`<lr-chat-message status="streaming">hi</lr-chat-message>`
  )) as LyraChatMessage;
  el.status = "failed";
  await el.updateComplete;

  expect(liveRegionText("assertive")).to.equal("Message failed to send.");
  expect(el.shadowRoot!.querySelector("lr-live-region") === null, "no per-message region element").to.be.true;
});

it('announces a streaming -> sent transition politely, but not other transitions into "sent"', async () => {
  const el = (await fixture(
    html`<lr-chat-message status="streaming">hi</lr-chat-message>`
  )) as LyraChatMessage;

  el.status = "sending";
  await el.updateComplete;
  expect(
    liveRegionText(),
    "streaming -> sending is not an announced transition"
  ).to.equal("");

  el.status = "sent";
  await el.updateComplete;
  expect(
    liveRegionText(),
    "sending -> sent (not streaming -> sent) is not announced"
  ).to.equal("");
});

it("announces streaming -> sent directly", async () => {
  const el = (await fixture(
    html`<lr-chat-message status="streaming">hi</lr-chat-message>`
  )) as LyraChatMessage;
  el.status = "sent";
  await el.updateComplete;

  expect(liveRegionText("polite")).to.equal("Message complete.");
});

it("still announces streaming -> sent when both are set within the same task, with no render in between", async () => {
  const el = (await fixture(
    html`<lr-chat-message status="sending">hi</lr-chat-message>`
  )) as LyraChatMessage;

  // No `await` between these two assignments -- both land in the same
  // update batch, so Lit's own coalesced `changedProperties` would only
  // ever remember "sending" (the value before the first of the two sets)
  // as `status`'s old value, losing the "streaming" transition entirely.
  el.status = "streaming";
  el.status = "sent";
  await el.updateComplete;

  expect(liveRegionText()).to.equal("Message complete.");
});

it("hides the header/footer/avatar/badges/attachments/actions wrappers until something is slotted", async () => {
  const el = (await fixture(
    html`<lr-chat-message>hi</lr-chat-message>`
  )) as LyraChatMessage;
  expect(
    (
      el.shadowRoot!.querySelector('[part="header"]') as HTMLElement
    ).hasAttribute("hidden")
  ).to.be.true;
  expect(
    (
      el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement
    ).hasAttribute("hidden")
  ).to.be.true;
  expect(
    (
      el.shadowRoot!.querySelector('[part="avatar"]') as HTMLElement
    ).hasAttribute("hidden")
  ).to.be.true;
  expect(
    (
      el.shadowRoot!.querySelector('[part="attachments"]') as HTMLElement
    ).hasAttribute("hidden")
  ).to.be.true;
});

it("shows the header once an avatar is slotted, detected on first paint (not just via slotchange)", async () => {
  const el = (await fixture(
    html`<lr-chat-message><span slot="avatar">A</span>hi</lr-chat-message>`
  )) as LyraChatMessage;
  expect(
    (
      el.shadowRoot!.querySelector('[part="header"]') as HTMLElement
    ).hasAttribute("hidden")
  ).to.be.false;
  expect(
    (
      el.shadowRoot!.querySelector('[part="avatar"]') as HTMLElement
    ).hasAttribute("hidden")
  ).to.be.false;
});

it("hides the badges wrapper by default", async () => {
  const el = (await fixture(
    html`<lr-chat-message>hi</lr-chat-message>`
  )) as LyraChatMessage;
  expect(
    (
      el.shadowRoot!.querySelector('[part="badges"]') as HTMLElement
    ).hasAttribute("hidden")
  ).to.be.true;
});

it("shows the header and badges once a badge is slotted, detected on first paint (not just via slotchange)", async () => {
  const el = (await fixture(
    html`<lr-chat-message
      ><span slot="badges">gpt-5.4</span>hi</lr-chat-message
    >`
  )) as LyraChatMessage;
  expect(
    (
      el.shadowRoot!.querySelector('[part="header"]') as HTMLElement
    ).hasAttribute("hidden")
  ).to.be.false;
  expect(
    (
      el.shadowRoot!.querySelector('[part="badges"]') as HTMLElement
    ).hasAttribute("hidden")
  ).to.be.false;
});

it("shows/hides the badges wrapper as badges content is added/removed via slotchange", async () => {
  const el = (await fixture(
    html`<lr-chat-message>hi</lr-chat-message>`
  )) as LyraChatMessage;
  const badgesWrapper = el.shadowRoot!.querySelector(
    '[part="badges"]'
  ) as HTMLElement;
  const badgesSlot = el.shadowRoot!.querySelector(
    'slot[name="badges"]'
  ) as HTMLSlotElement;
  expect(badgesWrapper.hasAttribute("hidden")).to.be.true;

  const badge = document.createElement("span");
  badge.slot = "badges";
  el.appendChild(badge);
  badgesSlot.dispatchEvent(new Event("slotchange"));
  // Presence reconciles after the event, so wait for the corrective update.
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;

  expect(badgesWrapper.hasAttribute("hidden")).to.be.false;
  // The header itself must also now be visible, purely because of the badges content.
  expect(
    (
      el.shadowRoot!.querySelector('[part="header"]') as HTMLElement
    ).hasAttribute("hidden")
  ).to.be.false;
});

it("shows/hides the footer actions wrapper as actions content is added/removed via slotchange", async () => {
  const el = (await fixture(
    html`<lr-chat-message>hi</lr-chat-message>`
  )) as LyraChatMessage;
  const actionsWrapper = el.shadowRoot!.querySelector(
    '[part="actions"]'
  ) as HTMLElement;
  const actionsSlot = el.shadowRoot!.querySelector(
    'slot[name="actions"]'
  ) as HTMLSlotElement;
  expect(actionsWrapper.hasAttribute("hidden")).to.be.true;

  const button = document.createElement("button");
  button.slot = "actions";
  el.appendChild(button);
  actionsSlot.dispatchEvent(new Event("slotchange"));
  // Presence reconciles after the event, so wait for the corrective update.
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;

  expect(actionsWrapper.hasAttribute("hidden")).to.be.false;
  // The footer itself must also now be visible, purely because of the actions content.
  expect(
    (
      el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement
    ).hasAttribute("hidden")
  ).to.be.false;
});

it("renders actions inside the footer, inside the bubble, by default", async () => {
  const el = (await fixture(
    html`<lr-chat-message
      ><button slot="actions">Copy</button>hi</lr-chat-message
    >`
  )) as LyraChatMessage;
  expect(el.actionsPlacement).to.equal("inside");
  const bubble = el.shadowRoot!.querySelector('[part="bubble"]') as HTMLElement;
  const actions = el.shadowRoot!.querySelector(
    '[part="actions"]'
  ) as HTMLElement;
  expect(bubble.contains(actions)).to.be.true;
  expect(actions.closest('[part="footer"]')).to.exist;
});

it('renders actions as a sibling after the bubble when actions-placement="outside"', async () => {
  const el = (await fixture(
    html`<lr-chat-message actions-placement="outside"
      ><button slot="actions">Copy</button>hi</lr-chat-message
    >`
  )) as LyraChatMessage;
  expect(el.actionsPlacement).to.equal("outside");
  const bubble = el.shadowRoot!.querySelector('[part="bubble"]') as HTMLElement;
  const actions = el.shadowRoot!.querySelector(
    '[part="actions"]'
  ) as HTMLElement;
  expect(bubble.contains(actions)).to.be.false;
  expect(
    actions.previousElementSibling === bubble ||
      bubble.nextElementSibling === actions
  ).to.be.true;
});

it("keeps the footer hidden for outside actions when there is no status/timestamp", async () => {
  const el = (await fixture(
    html`<lr-chat-message actions-placement="outside"
      ><button slot="actions">Copy</button>hi</lr-chat-message
    >`
  )) as LyraChatMessage;
  const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
  expect(footer.hasAttribute("hidden")).to.be.true;
  const actions = el.shadowRoot!.querySelector(
    '[part="actions"]'
  ) as HTMLElement;
  expect(actions.hasAttribute("hidden")).to.be.false;
});

it("aligns a user turn's actions to the inline end, matching its own end-aligned bubble", async () => {
  const el = (await fixture(
    html`<lr-chat-message message-role="user"
      ><button slot="actions">Copy</button>hi</lr-chat-message
    >`
  )) as LyraChatMessage;
  const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
  const actions = el.shadowRoot!.querySelector(
    '[part="actions"]'
  ) as HTMLElement;
  const footerRect = footer.getBoundingClientRect();
  const actionsRect = actions.getBoundingClientRect();
  expect(actionsRect.right).to.be.closeTo(footerRect.right, 1);
});

it("aligns an assistant turn's actions to the inline start, matching its own start-aligned bubble", async () => {
  const el = (await fixture(
    html`<lr-chat-message message-role="assistant"
      ><button slot="actions">Copy</button>hi</lr-chat-message
    >`
  )) as LyraChatMessage;
  const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
  const actions = el.shadowRoot!.querySelector(
    '[part="actions"]'
  ) as HTMLElement;
  const footerRect = footer.getBoundingClientRect();
  const actionsRect = actions.getBoundingClientRect();
  expect(actionsRect.left).to.be.closeTo(footerRect.left, 1);
});

it("aligns a system turn's actions to the inline start, matching its own start-aligned bubble", async () => {
  const el = (await fixture(
    html`<lr-chat-message message-role="system"
      ><button slot="actions">Copy</button>hi</lr-chat-message
    >`
  )) as LyraChatMessage;
  const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
  const actions = el.shadowRoot!.querySelector(
    '[part="actions"]'
  ) as HTMLElement;
  const footerRect = footer.getBoundingClientRect();
  const actionsRect = actions.getBoundingClientRect();
  expect(actionsRect.left).to.be.closeTo(footerRect.left, 1);
});

it('aligns a user turn\'s outside actions content to the inline end, matching its own end-aligned bubble', async () => {
  // Regression test: [part='actions'] becomes a full-width block-level flex row when
  // actions-placement="outside" (it is no longer a flex item of [part='footer'], so its own box
  // always spans the message's full width regardless of role). The role-conditional auto margins
  // that align it correctly in the default footer position have no effect there -- there is never
  // spare space to distribute onto a box that already fills its container. The slotted content
  // itself must be pushed to the inline end via justify-content instead.
  const el = (await fixture(
    html`<lr-chat-message message-role="user" actions-placement="outside"
      ><button slot="actions">Copy</button>hi</lr-chat-message
    >`
  )) as LyraChatMessage;
  const bubble = el.shadowRoot!.querySelector('[part="bubble"]') as HTMLElement;
  const button = el.querySelector('button[slot="actions"]') as HTMLElement;
  const bubbleRect = bubble.getBoundingClientRect();
  const buttonRect = button.getBoundingClientRect();
  expect(buttonRect.right).to.be.closeTo(bubbleRect.right, 1);
});

it('aligns an assistant turn\'s outside actions content to the inline start, matching its own start-aligned bubble', async () => {
  const el = (await fixture(
    html`<lr-chat-message message-role="assistant" actions-placement="outside"
      ><button slot="actions">Copy</button>hi</lr-chat-message
    >`
  )) as LyraChatMessage;
  const bubble = el.shadowRoot!.querySelector('[part="bubble"]') as HTMLElement;
  const button = el.querySelector('button[slot="actions"]') as HTMLElement;
  const bubbleRect = bubble.getBoundingClientRect();
  const buttonRect = button.getBoundingClientRect();
  expect(buttonRect.left).to.be.closeTo(bubbleRect.left, 1);
});

it('aligns a system turn\'s outside actions content to the inline start, matching its own start-aligned bubble', async () => {
  const el = (await fixture(
    html`<lr-chat-message message-role="system" actions-placement="outside"
      ><button slot="actions">Copy</button>hi</lr-chat-message
    >`
  )) as LyraChatMessage;
  const bubble = el.shadowRoot!.querySelector('[part="bubble"]') as HTMLElement;
  const button = el.querySelector('button[slot="actions"]') as HTMLElement;
  const bubbleRect = bubble.getBoundingClientRect();
  const buttonRect = button.getBoundingClientRect();
  expect(buttonRect.left).to.be.closeTo(bubbleRect.left, 1);
});

it("shows attachments once slotted", async () => {
  const el = (await fixture(
    html`<lr-chat-message
      ><span slot="attachments">file.png</span>hi</lr-chat-message
    >`
  )) as LyraChatMessage;
  expect(
    (
      el.shadowRoot!.querySelector('[part="attachments"]') as HTMLElement
    ).hasAttribute("hidden")
  ).to.be.false;
});

it("localizes the visible status text via this.localize(), not a hardcoded English map", async () => {
  const el = (await fixture(
    html`<lr-chat-message
      .strings=${{
        chatSending: "Envoi…",
        chatResponding: "Réponse…",
        chatFailedToSend: "Échec de l'envoi",
      }}
      >hi</lr-chat-message
    >`
  )) as LyraChatMessage;
  el.status = "sending";
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="status-text"]')!.textContent
  ).to.equal("Envoi…");
  el.status = "streaming";
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="status-text"]')!.textContent
  ).to.equal("Réponse…");
  el.status = "failed";
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="status-text"]')!.textContent
  ).to.equal("Échec de l'envoi");
});

it("defaults to English status text when no strings override is set", async () => {
  const el = (await fixture(
    html`<lr-chat-message>hi</lr-chat-message>`
  )) as LyraChatMessage;
  el.status = "sending";
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="status-text"]')!.textContent
  ).to.equal("Sending…");
});

it("allows the ambient motion token to retime the streaming indicator", async () => {
  const el = (await fixture(html`
    <lr-chat-message
      status="streaming"
      style="--lr-transition-ambient: 3s linear"
      >hi</lr-chat-message
    >
  `)) as LyraChatMessage;
  const indicator = el.shadowRoot!.querySelector('[part="status-indicator"]')!;

  expect(getComputedStyle(indicator).animationDuration).to.equal("3s");
  expect(getComputedStyle(indicator).animationTimingFunction).to.equal(
    "linear"
  );
});

it("flattens the streaming indicator animation for reduced motion", async () => {
  await setReducedMotion("no-preference");
  try {
    const el = (await fixture(html`
      <lr-chat-message status="streaming">hi</lr-chat-message>
    `)) as LyraChatMessage;
    const indicator = el.shadowRoot!.querySelector(
      '[part="status-indicator"]'
    )!;

    expect(getComputedStyle(indicator).animationName).to.equal("lr-chat-message-pulse");
    await setReducedMotion("reduce");
    await waitUntil(() => {
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
      const computed = getComputedStyle(indicator);
      const durationMs = Number.parseFloat(computed.animationDuration) *
        (computed.animationDuration.endsWith('ms') ? 1 : 1000);
      return durationMs <= 0.001 && computed.animationIterationCount === '1';
    });
    const reduced = getComputedStyle(indicator);
    expect(Number.parseFloat(reduced.animationDuration) *
      (reduced.animationDuration.endsWith('ms') ? 1 : 1000)).to.be.at.most(0.001);
    expect(reduced.animationIterationCount).to.equal('1');
  } finally {
    await setReducedMotion("no-preference");
  }
});

it("actually wraps a footer crowded with status text, timestamp, retry button, and actions onto multiple lines", async () => {
  // This renders a crowded footer (failed status -> indicator + status text + retry button, a
  // timestamp, and an actions slot) inside a narrow host and asserts both the real computed
  // flex-wrap value and that content visibly wraps onto more than one row.
  const el = (await fixture(html`
    <lr-chat-message
      style="display: block; inline-size: 160px"
      status="failed"
      .timestamp=${'2024-01-01T12:00:00Z'}
    >
      Message body
      <button slot="actions">Copy</button>
      <button slot="actions">Retry all</button>
    </lr-chat-message>
  `)) as LyraChatMessage;
  await el.updateComplete;

  const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
  expect(getComputedStyle(footer).flexWrap).to.equal("wrap");

  const children = Array.from(footer.children) as HTMLElement[];
  const tops = new Set(children.map((child) => child.offsetTop));
  expect(
    tops.size,
    "a crowded footer this narrow must actually wrap onto more than one row, not just parse flex-wrap: wrap"
  ).to.be.greaterThan(1);
});

it("inherits component theme hooks from an ancestor and lets direct-host values override them", async () => {
  const wrapper = (await fixture(html`
    <div
      style="--lr-chat-message-bubble-bg: rgb(1, 2, 3); --lr-chat-message-bubble-color: rgb(4, 5, 6)"
    >
      <lr-chat-message>hi</lr-chat-message>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector("lr-chat-message") as LyraChatMessage;
  const bubble = el.shadowRoot!.querySelector('[part="bubble"]') as HTMLElement;
  expect(getComputedStyle(bubble).backgroundColor).to.equal("rgb(1, 2, 3)");
  expect(getComputedStyle(bubble).color).to.equal("rgb(4, 5, 6)");

  el.style.setProperty("--lr-chat-message-bubble-bg", "rgb(7, 8, 9)");
  expect(getComputedStyle(bubble).backgroundColor).to.equal("rgb(7, 8, 9)");
});

it("defaults the generic bubble fill/text to --lr-color-surface/--lr-color-text, unchanged now that they route through cssprops", async () => {
  const el = (await fixture(
    html`<lr-chat-message>hi</lr-chat-message>`
  )) as LyraChatMessage;
  const bubble = el.shadowRoot!.querySelector('[part="bubble"]') as HTMLElement;
  const probe = document.createElement("div");
  probe.style.cssText =
    "background: var(--lr-color-surface); color: var(--lr-color-text);";
  el.shadowRoot!.appendChild(probe);

  expect(getComputedStyle(bubble).backgroundColor).to.equal(
    getComputedStyle(probe).backgroundColor
  );
  expect(getComputedStyle(bubble).color).to.equal(
    getComputedStyle(probe).color
  );
});

it("defaults the user-role bubble fill/text to --lr-color-brand-quiet/--lr-color-text, unchanged now that they route through cssprops", async () => {
  const el = (await fixture(
    html`<lr-chat-message message-role="user">hi</lr-chat-message>`
  )) as LyraChatMessage;
  const bubble = el.shadowRoot!.querySelector('[part="bubble"]') as HTMLElement;
  const probe = document.createElement("div");
  probe.style.cssText =
    "background: var(--lr-color-brand-quiet); color: var(--lr-color-text);";
  el.shadowRoot!.appendChild(probe);

  expect(getComputedStyle(bubble).backgroundColor).to.equal(
    getComputedStyle(probe).backgroundColor
  );
  expect(getComputedStyle(bubble).color).to.equal(
    getComputedStyle(probe).color
  );
});

it("retints the generic bubble fill/text via --lr-chat-message-bubble-bg/-color", async () => {
  const el = (await fixture(html`
    <lr-chat-message
      style="--lr-chat-message-bubble-bg: rgb(1, 2, 3); --lr-chat-message-bubble-color: rgb(4, 5, 6);"
      >hi</lr-chat-message
    >
  `)) as LyraChatMessage;
  const bubble = el.shadowRoot!.querySelector('[part="bubble"]') as HTMLElement;

  expect(getComputedStyle(bubble).backgroundColor).to.equal("rgb(1, 2, 3)");
  expect(getComputedStyle(bubble).color).to.equal("rgb(4, 5, 6)");
});

it("retints streaming, failed, system, footer, and indicator states through component hooks", async () => {
  const el = (await fixture(html`
    <lr-chat-message
      message-role="system"
      status="failed"
      style="
        --lr-chat-message-system-color: rgb(1, 2, 3);
        --lr-chat-message-failed-border-color: rgb(4, 5, 6);
        --lr-chat-message-failed-bg: rgb(7, 8, 9);
        --lr-chat-message-failed-footer-color: rgb(10, 11, 12);
        --lr-chat-message-failed-indicator-color: rgb(13, 14, 15);
        --lr-chat-message-failed-status-color: rgb(16, 17, 18);
        --lr-chat-message-failed-color: rgb(25, 26, 27);
      "
      >hi</lr-chat-message
    >
  `)) as LyraChatMessage;
  const bubble = el.shadowRoot!.querySelector('[part="bubble"]') as HTMLElement;
  const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
  const indicator = el.shadowRoot!.querySelector(
    '[part="status-indicator"]'
  ) as HTMLElement;
  const status = el.shadowRoot!.querySelector(
    '[part="status-text"]'
  ) as HTMLElement;
  expect(getComputedStyle(bubble).color, "the failed text color wins over the role color").to.equal("rgb(25, 26, 27)");
  expect(getComputedStyle(bubble).borderColor).to.equal("rgb(4, 5, 6)");
  expect(getComputedStyle(bubble).backgroundColor).to.equal("rgb(7, 8, 9)");
  expect(getComputedStyle(footer).color).to.equal("rgb(10, 11, 12)");
  expect(getComputedStyle(indicator).backgroundColor).to.equal(
    "rgb(13, 14, 15)"
  );
  expect(getComputedStyle(status).color).to.equal("rgb(16, 17, 18)");

  el.status = "streaming";
  await el.updateComplete;
  el.style.setProperty(
    "--lr-chat-message-streaming-border-color",
    "rgb(19, 20, 21)"
  );
  el.style.setProperty(
    "--lr-chat-message-streaming-indicator-color",
    "rgb(22, 23, 24)"
  );
  expect(getComputedStyle(bubble).borderColor).to.equal("rgb(19, 20, 21)");
  expect(getComputedStyle(bubble).color, "the system color returns once not failed").to.equal("rgb(1, 2, 3)");
  expect(getComputedStyle(indicator).backgroundColor).to.equal(
    "rgb(22, 23, 24)"
  );
});

it("retints the user-role bubble fill/text via --lr-chat-message-user-bubble-bg/-color, independent of the generic pair", async () => {
  const el = (await fixture(html`
    <lr-chat-message
      message-role="user"
      style="
        --lr-chat-message-user-bubble-bg: rgb(7, 8, 9);
        --lr-chat-message-user-bubble-color: rgb(10, 11, 12);
        --lr-chat-message-bubble-bg: rgb(1, 2, 3);
        --lr-chat-message-bubble-color: rgb(4, 5, 6);
      "
      >hi</lr-chat-message
    >
  `)) as LyraChatMessage;
  const bubble = el.shadowRoot!.querySelector('[part="bubble"]') as HTMLElement;

  expect(getComputedStyle(bubble).backgroundColor).to.equal("rgb(7, 8, 9)");
  expect(getComputedStyle(bubble).color).to.equal("rgb(10, 11, 12)");
});

it("localizes the live-region status-change announcements via this.localize()", async () => {
  const el = (await fixture(
    html`<lr-chat-message
      .strings=${{
        chatFailedAnnounce: "Échec.",
        chatCompleteAnnounce: "Terminé.",
      }}
      >hi</lr-chat-message
    >`
  )) as LyraChatMessage;
  el.status = "streaming";
  await el.updateComplete;
  el.status = "sent";
  await el.updateComplete;
  expect(liveRegionText()).to.equal("Terminé.");
  el.status = "failed";
  await el.updateComplete;
  expect(liveRegionText()).to.equal("Échec.");
});

it("is accessible in the default, empty state", async () => {
  const el = (await fixture(
    html`<lr-chat-message>A plain message.</lr-chat-message>`
  )) as LyraChatMessage;
  await expect(el).to.be.accessible();
});

it('is accessible fully populated: avatar, badges, attachments, actions, timestamp, and status="failed"', async () => {
  const el = (await fixture(html`
    <lr-chat-message
      message-role="user"
      status="failed"
      .timestamp=${new Date()}
      collapsible
    >
      <span slot="avatar">A</span>
      <span slot="badges">gpt-5.4</span>
      Something went wrong.
      <span slot="attachments">file.png</span>
      <button slot="actions">Copy</button>
    </lr-chat-message>
  `)) as LyraChatMessage;
  await expect(el).to.be.accessible();
});

it("is accessible with outside actions populated", async () => {
  const el = (await fixture(
    html`<lr-chat-message actions-placement="outside"
      ><button slot="actions">Copy</button>hi</lr-chat-message
    >`
  )) as LyraChatMessage;
  await expect(el).to.be.accessible();
});

describe("attachments-placement", () => {
  it('defaults to "after" -- attachments render after the body in DOM order', async () => {
    const el = (await fixture(html`
      <lr-chat-message
        ><span slot="attachments">file.png</span>Hello</lr-chat-message
      >
    `)) as LyraChatMessage;
    const bubble = el.shadowRoot!.querySelector('[part="bubble"]')!;
    const parts = Array.from(bubble.children).map((c) =>
      c.getAttribute("part")
    );
    expect(parts.indexOf("body")).to.be.lessThan(parts.indexOf("attachments"));
  });

  it('renders attachments before the body when attachments-placement="before"', async () => {
    const el = (await fixture(html`
      <lr-chat-message attachments-placement="before"
        ><span slot="attachments">file.png</span>Hello</lr-chat-message
      >
    `)) as LyraChatMessage;
    const bubble = el.shadowRoot!.querySelector('[part="bubble"]')!;
    const parts = Array.from(bubble.children).map((c) =>
      c.getAttribute("part")
    );
    expect(parts.indexOf("attachments")).to.be.lessThan(parts.indexOf("body"));
  });

  it("reflects attachments-placement onto the property", async () => {
    const el = (await fixture(
      html`<lr-chat-message attachments-placement="before"></lr-chat-message>`
    )) as LyraChatMessage;
    expect(el.attachmentsPlacement).to.equal("before");
  });
});

describe("failure slot", () => {
  it("renders exactly the consumer failure presentation -- not the built-in one -- once populated", async () => {
    const el = (await fixture(html`
      <lr-chat-message status="failed">
        <lr-markdown-core>Message body</lr-markdown-core>
        <div slot="failure" role="alert">
          Send failed
          <button type="button">Retry</button>
        </div>
      </lr-chat-message>
    `)) as LyraChatMessage;

    // Built-in failed UI is suppressed -- there is exactly one failure presentation, the consumer's.
    expect(
      el.shadowRoot!.querySelector('[part="status-text"]') == null,
      "built-in status text is suppressed"
    ).to.be.true;
    expect(
      el.shadowRoot!.querySelector('[part="status-indicator"]') == null,
      "built-in status dot is suppressed"
    ).to.be.true;
    expect(
      el.shadowRoot!.querySelector('[part="retry-button"]') == null,
      "built-in retry button is suppressed"
    ).to.be.true;

    const slot = el.shadowRoot!.querySelector(
      'slot[name="failure"]'
    ) as HTMLSlotElement;
    const assigned = slot.assignedElements({ flatten: true });
    expect(assigned).to.have.lengthOf(1);
    expect(assigned[0]!.getAttribute("role")).to.equal("alert");
    expect(assigned[0]!.textContent).to.contain("Send failed");
    expect(assigned[0]!.querySelector("button") != null).to.equal(true);
  });

  it("lets the consumer failure content lay out exactly as authored, without any ::part(failure) override", async () => {
    const el = (await fixture(html`
      <lr-chat-message status="failed">
        <div slot="failure" role="alert" style="display: flex; gap: 4px;">
          Send failed
          <button type="button">Retry</button>
        </div>
      </lr-chat-message>
    `)) as LyraChatMessage;

    const failureContent = el.querySelector('[slot="failure"]') as HTMLElement;
    expect(getComputedStyle(failureContent).display).to.equal("flex");
    // [part="failure"] itself contributes no box (display: contents), so it never constrains or
    // wraps the consumer's own element -- no ::part(failure) reach-through is needed to get there.
    const slotPart = el.shadowRoot!.querySelector(
      '[part="failure"]'
    ) as HTMLElement;
    expect(getComputedStyle(slotPart).display).to.equal("contents");
  });

  it('is not present in the DOM at all unless status="failed", regardless of pre-existing slot="failure" content', async () => {
    const el = (await fixture(html`
      <lr-chat-message
        ><div slot="failure" role="alert">Send failed</div>
        hi</lr-chat-message
      >
    `)) as LyraChatMessage;
    expect(el.shadowRoot!.querySelector('slot[name="failure"]') === null).to.be
      .true;
    // The status is "sent" -- the content sits inert in the light DOM, unslotted, exactly like any
    // other slot="..." content this component doesn't currently have a matching <slot> for.
    expect(
      (
        el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement
      ).hasAttribute("hidden")
    ).to.be.true;

    el.status = "sent";
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('slot[name="failure"]') == null).to.be
      .true;
  });

  it('detects pre-existing failure-slot content on first paint when mounting directly into status="failed", not just via slotchange', async () => {
    const el = (await fixture(html`
      <lr-chat-message status="failed"
        ><div slot="failure" role="alert">Send failed</div>
        hi</lr-chat-message
      >
    `)) as LyraChatMessage;
    expect(el.shadowRoot!.querySelector('[part="status-text"]') == null).to.be
      .true;
    expect(el.shadowRoot!.querySelector('[part="retry-button"]') == null).to.be
      .true;
    const slot = el.shadowRoot!.querySelector(
      'slot[name="failure"]'
    ) as HTMLSlotElement;
    expect(slot.assignedElements({ flatten: true })).to.have.lengthOf(1);
  });

  it('detects pre-existing failure-slot content when entering "failed" after mount (not just via slotchange)', async () => {
    const el = (await fixture(html`
      <lr-chat-message
        ><div slot="failure" role="alert">Send failed</div>
        hi</lr-chat-message
      >
    `)) as LyraChatMessage;

    el.status = "failed";
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="status-text"]') == null).to.be
      .true;
    expect(el.shadowRoot!.querySelector('[part="retry-button"]') == null).to.be
      .true;
    const slot = el.shadowRoot!.querySelector(
      'slot[name="failure"]'
    ) as HTMLSlotElement;
    expect(slot.assignedElements({ flatten: true })).to.have.lengthOf(1);
  });

  it("restores the built-in failed UI via slotchange once failure-slot content is removed", async () => {
    const el = (await fixture(html`
      <lr-chat-message status="failed"
        ><div slot="failure" role="alert">Send failed</div>
        hi</lr-chat-message
      >
    `)) as LyraChatMessage;
    expect(el.shadowRoot!.querySelector('[part="status-text"]') == null).to.be
      .true;

    const failureContent = el.querySelector('[slot="failure"]')!;
    el.removeChild(failureContent);
    const slot = el.shadowRoot!.querySelector(
      'slot[name="failure"]'
    ) as HTMLSlotElement;
    slot.dispatchEvent(new Event("slotchange"));
    // Presence reconciles after the event, so wait for the corrective update.
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;

    expect(
      (el.shadowRoot!.querySelector('[part="status-text"]') as HTMLElement)
        .textContent
    ).to.equal("Failed to send");
    expect(el.shadowRoot!.querySelector('[part="retry-button"]')).to.exist;
  });

  it("suppresses the built-in chatFailedAnnounce live-region announcement once the failure slot is used", async () => {
    const el = (await fixture(
      html`<lr-chat-message status="streaming">hi</lr-chat-message>`
    )) as LyraChatMessage;
    const failureContent = document.createElement("div");
    failureContent.slot = "failure";
    failureContent.setAttribute("role", "alert");
    failureContent.textContent = "Send failed";
    el.appendChild(failureContent);

    el.status = "failed";
    await el.updateComplete;

    expect(
      liveRegionText(),
      "the host owns announcing its own alert content"
    ).to.equal("");
  });

  it("fires lr-message-retry when a custom failure-slot control dispatches it, same event contract as the built-in retry button", async () => {
    const el = (await fixture(html`
      <lr-chat-message status="failed">
        <div slot="failure" role="alert">
          Send failed
          <button type="button" id="custom-retry">Retry</button>
        </div>
      </lr-chat-message>
    `)) as LyraChatMessage;
    let fired = false;
    el.addEventListener("lr-message-retry", () => (fired = true));
    const button = el.querySelector("#custom-retry") as HTMLButtonElement;
    button.addEventListener("click", () => {
      button.dispatchEvent(
        new CustomEvent("lr-message-retry", { bubbles: true, composed: true })
      );
    });
    button.click();
    expect(fired).to.be.true;
  });

  it("keeps focus inside the message (never document.body) when a custom failure-slot control clears the failed state", async () => {
    const el = (await fixture(html`
      <lr-chat-message status="failed">
        <div slot="failure" role="alert">
          Send failed
          <button type="button" id="custom-retry">Retry</button>
        </div>
      </lr-chat-message>
    `)) as LyraChatMessage;
    const button = el.querySelector("#custom-retry") as HTMLButtonElement;
    // The documented, expected response to a retry action.
    button.addEventListener("click", () => {
      el.status = "sent";
    });

    button.focus();
    expect(document.activeElement === button).to.equal(true);
    button.click();
    await el.updateComplete;

    expect(
      el.shadowRoot!.querySelector('slot[name="failure"]') == null,
      "the failure slot is gone once status flips"
    ).to.be.true;
    expect(
      document.activeElement !== document.body,
      "focus must not have silently reverted to <body>"
    ).to.equal(true);
    expect(
      el.shadowRoot!.activeElement ===
        el.shadowRoot!.querySelector('[part="bubble"]')
    ).to.equal(true);
  });

  for (const scope of ['light DOM', 'consumer shadow root'] as const) {
    for (const child of ['plain button', 'shadow-hosting control'] as const) {
      it(`keeps focus on the bubble when a ${child} in ${scope} clears the failed state`, async () => {
        const host = (await fixture(html`<div></div>`)) as HTMLElement;
        const parent: ParentNode =
          scope === 'light DOM' ? host : host.attachShadow({ mode: 'open' });
        const el = document.createElement('lr-chat-message') as LyraChatMessage;
        el.status = 'failed';
        let failure: HTMLElement;
        let focusTarget: HTMLElement;
        if (child === 'plain button') {
          failure = document.createElement('button');
          failure.textContent = 'Retry';
          focusTarget = failure;
        } else {
          failure = document.createElement('div');
          const inner = failure.attachShadow({ mode: 'open' });
          focusTarget = document.createElement('button');
          focusTarget.textContent = 'Retry';
          inner.appendChild(focusTarget);
        }
        failure.slot = 'failure';
        el.appendChild(failure);
        parent.appendChild(el);
        await el.updateComplete;
        failure.addEventListener('click', () => {
          el.status = 'sent';
        });

        await focusAfterPointer(focusTarget);
        expect(
          (focusTarget.getRootNode() as ShadowRoot | Document).activeElement === focusTarget
        ).to.equal(true);
        focusTarget.click();
        await el.updateComplete;

        expect(el.shadowRoot!.querySelector('slot[name="failure"]') == null).to.equal(true);
        expect(
          el.shadowRoot!.activeElement ===
            el.shadowRoot!.querySelector('[part="bubble"]')
        ).to.equal(true);
      });
    }
  }

  it('degrades safely when the owner activeElement getter throws or returns a partial value during failure removal', async () => {
    const activeElementReads: readonly [string, () => unknown][] = [
      ['throws', () => {
        throw new TypeError('active element unavailable');
      }],
      ['returns a partial value', () => ({})],
    ];

    for (const [description, readActiveElement] of activeElementReads) {
      const el = (await fixture(html`
        <lr-chat-message status="failed">
          <div slot="failure" role="alert">
            Send failed
            <button type="button" id="custom-retry">Retry</button>
          </div>
        </lr-chat-message>
      `)) as LyraChatMessage;
      const button = el.querySelector<HTMLButtonElement>('#custom-retry')!;
      button.focus();
      const descriptor = Object.getOwnPropertyDescriptor(document, 'activeElement');
      Object.defineProperty(document, 'activeElement', {
        configurable: true,
        get: readActiveElement,
      });

      let updateRejected = false;
      try {
        el.status = 'sent';
        await el.updateComplete;
      } catch {
        updateRejected = true;
      } finally {
        if (descriptor) {
          Object.defineProperty(document, 'activeElement', descriptor);
        } else {
          delete (document as unknown as { activeElement?: unknown }).activeElement;
        }
      }

      expect(updateRejected, `a ${description} getter must not reject the update`).to.equal(false);
      expect(el.shadowRoot!.querySelector('slot[name="failure"]') === null).to.equal(true);
      expect(() => button.blur()).to.not.throw();
      expect(() => el.remove()).to.not.throw();
      expect(el.isConnected).to.equal(false);
    }
  });

  it("rescues focus through the adopted owner document when iframe failure content is removed", async () => {
    const el = (await fixture(html`
      <lr-chat-message status="failed">
        <div slot="failure" role="alert">
          Send failed
          <button type="button" id="custom-retry">Retry</button>
        </div>
      </lr-chat-message>
    `)) as LyraChatMessage;
    el.remove();
    const iframe = (await fixture(
      html`<iframe></iframe>`
    )) as HTMLIFrameElement;
    const frameDocument = iframe.contentDocument!;

    try {
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      const button = el.querySelector("#custom-retry") as HTMLButtonElement;
      button.focus();
      expect(frameDocument.activeElement?.id).to.equal("custom-retry");
      expect(
        document.activeElement === iframe,
        "the parent document sees only the iframe boundary"
      ).to.be.true;

      el.status = "sent";
      await el.updateComplete;

      expect(el.shadowRoot!.querySelector('slot[name="failure"]') === null).to
        .be.true;
      expect(
        frameDocument.activeElement?.localName,
        "focus must stay inside the adopted message"
      ).to.equal("lr-chat-message");
      expect(
        (el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute(
          "part"
        )
      ).to.equal("bubble");
    } finally {
      el.remove();
      iframe.remove();
    }
  });

  it("leaves the default (no failure slot) status text, retry button, and live-region announcement byte-identical", async () => {
    const el = (await fixture(
      html`<lr-chat-message status="streaming">hi</lr-chat-message>`
    )) as LyraChatMessage;
    el.status = "failed";
    await el.updateComplete;

    expect(
      (el.shadowRoot!.querySelector('[part="status-text"]') as HTMLElement)
        .textContent
    ).to.equal("Failed to send");
    expect(el.shadowRoot!.querySelector('[part="status-indicator"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="retry-button"]')).to.exist;
    expect(liveRegionText("assertive")).to.equal("Message failed to send.");
  });

  it("leaves outside-actions behavior unaffected when the failure slot is also in use", async () => {
    const el = (await fixture(html`
      <lr-chat-message status="failed" actions-placement="outside">
        <div slot="failure" role="alert">Send failed</div>
        <button slot="actions">Copy</button>
      </lr-chat-message>
    `)) as LyraChatMessage;
    const bubble = el.shadowRoot!.querySelector(
      '[part="bubble"]'
    ) as HTMLElement;
    const actions = el.shadowRoot!.querySelector(
      '[part="actions"]'
    ) as HTMLElement;
    expect(bubble.contains(actions)).to.be.false;
    expect(
      actions.previousElementSibling === bubble ||
        bubble.nextElementSibling === actions
    ).to.be.true;
  });

  it("is accessible with a custom failure-slot alert banner", async () => {
    const el = (await fixture(html`
      <lr-chat-message status="failed">
        Message body
        <div slot="failure" role="alert">
          Send failed
          <button type="button">Retry</button>
        </div>
      </lr-chat-message>
    `)) as LyraChatMessage;
    await expect(el).to.be.accessible();
  });
});

// The named hooks are the stable geometry inputs. Rendered checks cover inheritance, defaults,
// direct overrides, and independence from the bubble's unrelated status paint.
describe("bubble geometry cssprops", () => {
  it("lets an ancestor set the bubble geometry, since the props are never :host-declared", async () => {
    const host = (await fixture(html`
      <div
        style="--lr-chat-message-bubble-padding: 3px; --lr-chat-message-bubble-radius: 11px;"
      >
        <lr-chat-message>hi</lr-chat-message>
      </div>
    `)) as HTMLElement;
    const bubble = host
      .querySelector("lr-chat-message")!
      .shadowRoot!.querySelector('[part="bubble"]') as HTMLElement;
    expect(getComputedStyle(bubble).paddingTop).to.equal("3px");
    expect(getComputedStyle(bubble).borderTopLeftRadius).to.equal("11px");
  });

  it('uses inherited role geometry and falls back to shared geometry for each unset hook', async () => {
    const wrapper = await fixture(html`
      <div style="
        --lr-chat-message-bubble-padding: 7px 9px;
        --lr-chat-message-bubble-radius: 13px;
        --lr-chat-message-user-bubble-padding: 3px 11px;
        --lr-chat-message-user-bubble-radius: 22px;
        --lr-chat-message-assistant-bubble-padding: 0;
        --lr-chat-message-system-bubble-radius: 4px;
      ">
        <lr-chat-message message-role="user" status="failed">User</lr-chat-message>
        <lr-chat-message message-role="assistant">Assistant</lr-chat-message>
        <lr-chat-message message-role="system">System</lr-chat-message>
      </div>
    `);
    const geometry = (index: number) => {
      const bubble = messageAt(wrapper, index).shadowRoot!.querySelector('[part="bubble"]')!;
      const style = getComputedStyle(bubble);
      return [style.paddingBlockStart, style.paddingInlineStart, style.borderStartStartRadius];
    };
    expect(geometry(0)).to.deep.equal(['3px', '11px', '22px']);
    expect(geometry(1)).to.deep.equal(['0px', '0px', '13px']);
    expect(geometry(2)).to.deep.equal(['7px', '9px', '4px']);
  });

  it("defaults the bubble padding/radius to --lr-space-m/--lr-radius, byte-identical to before", async () => {
    const el = (await fixture(
      html`<lr-chat-message>hi</lr-chat-message>`
    )) as LyraChatMessage;
    const bubble = el.shadowRoot!.querySelector(
      '[part="bubble"]'
    ) as HTMLElement;
    const probe = document.createElement("div");
    probe.style.cssText =
      "padding: var(--lr-space-m); border-radius: var(--lr-radius);";
    el.shadowRoot!.appendChild(probe);

    expect(getComputedStyle(bubble).paddingTop).to.equal(
      getComputedStyle(probe).paddingTop
    );
    expect(getComputedStyle(bubble).paddingInlineStart).to.equal(
      getComputedStyle(probe).paddingInlineStart
    );
    expect(getComputedStyle(bubble).borderTopLeftRadius).to.equal(
      getComputedStyle(probe).borderTopLeftRadius
    );
  });

  it("reshapes the bubble via both props", async () => {
    const el = (await fixture(html`
      <lr-chat-message
        style="--lr-chat-message-bubble-padding: 7px 9px; --lr-chat-message-bubble-radius: 13px;"
        >hi</lr-chat-message
      >
    `)) as LyraChatMessage;
    const bubble = el.shadowRoot!.querySelector(
      '[part="bubble"]'
    ) as HTMLElement;

    expect(getComputedStyle(bubble).paddingTop).to.equal("7px");
    expect(getComputedStyle(bubble).paddingLeft).to.equal("9px");
    expect(getComputedStyle(bubble).borderTopLeftRadius).to.equal("13px");
  });

  // Geometry and status paint are independent contracts: changing the named padding/radius hooks
  // must leave the unrelated failed/streaming colors and borders intact.
  it("keeps the failed-status danger tint applying with both geometry props set", async () => {
    const el = (await fixture(html`
      <lr-chat-message
        status="failed"
        style="--lr-chat-message-bubble-padding: 7px 9px; --lr-chat-message-bubble-radius: 13px;"
        >hi</lr-chat-message
      >
    `)) as LyraChatMessage;
    const bubble = el.shadowRoot!.querySelector(
      '[part="bubble"]'
    ) as HTMLElement;
    const probe = document.createElement("div");
    probe.style.cssText =
      "background: var(--lr-color-danger-quiet); color: var(--lr-color-danger);";
    el.shadowRoot!.appendChild(probe);

    expect(getComputedStyle(bubble).backgroundColor).to.equal(
      getComputedStyle(probe).backgroundColor
    );
    expect(getComputedStyle(bubble).borderTopColor).to.equal(
      getComputedStyle(probe).color
    );
    expect(getComputedStyle(bubble).paddingTop).to.equal("7px");
    expect(getComputedStyle(bubble).borderTopLeftRadius).to.equal("13px");
  });

  it("keeps the streaming-status brand border applying with both geometry props set", async () => {
    const el = (await fixture(html`
      <lr-chat-message
        status="streaming"
        style="--lr-chat-message-bubble-padding: 7px 9px; --lr-chat-message-bubble-radius: 13px;"
        >hi</lr-chat-message
      >
    `)) as LyraChatMessage;
    const bubble = el.shadowRoot!.querySelector(
      '[part="bubble"]'
    ) as HTMLElement;
    const probe = document.createElement("div");
    probe.style.cssText = "color: var(--lr-color-brand);";
    el.shadowRoot!.appendChild(probe);

    expect(getComputedStyle(bubble).borderTopColor).to.equal(
      getComputedStyle(probe).color
    );
    expect(getComputedStyle(bubble).borderTopLeftRadius).to.equal("13px");
  });

  it("leaves the other rounded parts on --lr-radius -- the radius prop is bubble-only", async () => {
    const el = (await fixture(html`
      <lr-chat-message
        collapsible
        status="failed"
        style="--lr-chat-message-bubble-radius: 13px;"
        >hi</lr-chat-message
      >
    `)) as LyraChatMessage;
    const probe = document.createElement("div");
    probe.style.cssText = "border-radius: var(--lr-radius);";
    el.shadowRoot!.appendChild(probe);
    const shared = getComputedStyle(probe).borderTopLeftRadius;

    for (const part of ["collapse-button", "retry-button"]) {
      const node = el.shadowRoot!.querySelector(
        `[part="${part}"]`
      ) as HTMLElement;
      expect(
        node != null,
        `[part="${part}"] must be rendered for this assertion to mean anything`
      ).to.equal(true);
      expect(getComputedStyle(node).borderTopLeftRadius, part).to.equal(shared);
    }
  });

  it("is accessible with the bubble geometry props set on a failed message", async () => {
    const el = (await fixture(html`
      <lr-chat-message
        status="failed"
        style="--lr-chat-message-bubble-padding: 7px 9px; --lr-chat-message-bubble-radius: 13px;"
        >hi</lr-chat-message
      >
    `)) as LyraChatMessage;
    await expect(el).to.be.accessible();
  });
});

describe("RTL", () => {
  it('mirrors the collapsed-state collapse-button chevron under dir="rtl"', async () => {
    const wrapper = await fixture(html`
      <div dir="rtl">
        <lr-chat-message collapsible collapsed>hi</lr-chat-message>
      </div>
    `);
    const el = wrapper.querySelector("lr-chat-message") as LyraChatMessage;
    const chevron = el.shadowRoot!.querySelector(
      '[part="collapse-button"] .chevron'
    ) as HTMLElement;
    expect(getComputedStyle(chevron).transform).to.equal("matrix(-1, 0, 0, 1, 0, 0)");
  });

  it('does not mirror the expanded-state (already-rotated) chevron under dir="rtl"', async () => {
    const wrapper = await fixture(html`
      <div dir="rtl">
        <lr-chat-message collapsible>hi</lr-chat-message>
      </div>
    `);
    const el = wrapper.querySelector("lr-chat-message") as LyraChatMessage;
    const chevron = el.shadowRoot!.querySelector(
      '[part="collapse-button"] .chevron'
    ) as HTMLElement;
    // rotate(90deg): cos(90)=0, sin(90)=1 -> matrix(0, 1, -1, 0, 0, 0)
    expect(getComputedStyle(chevron).transform).to.equal("matrix(0, 1, -1, 0, 0, 0)");
  });

  it('keeps the header a row and the bubble mirrored to the inline-end under dir="rtl"', async () => {
    const wrapper = await fixture(html`
      <div dir="rtl" style="inline-size: 320px;">
        <lr-chat-message message-role="user" collapsible>hi</lr-chat-message>
      </div>
    `);
    const el = wrapper.querySelector("lr-chat-message") as LyraChatMessage;
    const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    expect(header.matches(":dir(rtl)")).to.be.true;
    expect(getComputedStyle(header).flexDirection).to.equal("row");
  });
});

it("paints the collapse button hover from the shared icon-button surface, not a brand tint", async () => {
  const el = (await fixture(
    html`<lr-chat-message collapsible>hi</lr-chat-message>`
  )) as LyraChatMessage;
  const button = el.shadowRoot!.querySelector('[part="collapse-button"]') as HTMLElement;
  const probe = document.createElement("div");
  probe.style.cssText = "background: var(--lr-color-surface-raised); color: var(--lr-color-text);";
  el.shadowRoot!.append(probe);
  const expected = [getComputedStyle(probe).backgroundColor, getComputedStyle(probe).color];
  probe.remove();
  try {
    await hoverUntilMatched(button, "collapse button hover");
    await waitUntil(() => getComputedStyle(button).backgroundColor === expected[0], "hover fill");
    expect(getComputedStyle(button).color).to.equal(expected[1]);
  } finally {
    await resetMouse();
  }
});

/** The `index`th message inside `root`, in document order; fails loudly on a missing one. */
function messageAt(root: Element, index: number): LyraChatMessage {
  const found = root.querySelectorAll<LyraChatMessage>("lr-chat-message")[index];
  if (!found) throw new Error(`missing lr-chat-message #${index}`);
  return found;
}

describe("bubble border hooks", () => {
  const bubbleOf = (el: Element) => el.shadowRoot!.querySelector('[part="bubble"]') as HTMLElement;

  it("defaults to a thin subtle border for assistant and a transparent one for user", async () => {
    const wrapper = await fixture(html`<div>
      <lr-chat-message message-role="assistant">a</lr-chat-message>
      <lr-chat-message message-role="user">u</lr-chat-message>
    </div>`);
    const assistant = messageAt(wrapper, 0), user = messageAt(wrapper, 1);
    const probe = document.createElement("div");
    probe.style.cssText = "border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);";
    assistant.shadowRoot!.append(probe);
    expect(getComputedStyle(bubbleOf(assistant)).borderTopWidth).to.equal(getComputedStyle(probe).borderTopWidth);
    expect(getComputedStyle(bubbleOf(assistant)).borderTopColor).to.equal(getComputedStyle(probe).borderTopColor);
    probe.remove();
    expect(getComputedStyle(bubbleOf(user)).borderTopColor).to.equal("rgba(0, 0, 0, 0)");
  });

  it("recolors the border per role and drops it for every role via the width hook, inherited from an ancestor", async () => {
    const wrapper = await fixture(html`<div
      style="--lr-chat-message-bubble-border-color: rgb(1, 2, 3); --lr-chat-message-user-bubble-border-color: rgb(4, 5, 6);"
    >
      <lr-chat-message message-role="assistant">a</lr-chat-message>
      <lr-chat-message message-role="system">s</lr-chat-message>
      <lr-chat-message message-role="user">u</lr-chat-message>
    </div>`);
    const assistant = messageAt(wrapper, 0), system = messageAt(wrapper, 1), user = messageAt(wrapper, 2);
    expect(getComputedStyle(bubbleOf(assistant)).borderTopColor).to.equal("rgb(1, 2, 3)");
    expect(getComputedStyle(bubbleOf(system)).borderTopColor).to.equal("rgb(1, 2, 3)");
    expect(getComputedStyle(bubbleOf(user)).borderTopColor).to.equal("rgb(4, 5, 6)");

    (wrapper as HTMLElement).style.setProperty("--lr-chat-message-bubble-border-width", "0px");
    for (const el of [assistant, system, user]) {
      expect(getComputedStyle(bubbleOf(el)).borderTopWidth).to.equal("0px");
    }
    (wrapper as HTMLElement).style.setProperty("--lr-chat-message-bubble-border-width", "3px");
    expect(getComputedStyle(bubbleOf(user)).borderTopWidth).to.equal("3px");
  });

  it("keeps the failed and streaming border colors over a recolored resting border", async () => {
    const wrapper = await fixture(html`<div
      style="--lr-chat-message-bubble-border-color: rgb(1, 2, 3); --lr-chat-message-user-bubble-border-color: rgb(4, 5, 6); --lr-chat-message-failed-border-color: rgb(200, 0, 0); --lr-chat-message-streaming-border-color: rgb(0, 0, 200);"
    >
      <lr-chat-message message-role="user" status="failed">u</lr-chat-message>
      <lr-chat-message message-role="assistant" status="streaming">a</lr-chat-message>
    </div>`);
    const failed = messageAt(wrapper, 0), streaming = messageAt(wrapper, 1);
    expect(getComputedStyle(bubbleOf(failed)).borderTopColor).to.equal("rgb(200, 0, 0)");
    expect(getComputedStyle(bubbleOf(streaming)).borderTopColor).to.equal("rgb(0, 0, 200)");
  });
});

describe("avatar-placement", () => {
  const partOf = (el: Element, name: string) => el.shadowRoot!.querySelector(`[part="${name}"]`) as HTMLElement;

  it('defaults to "top": the avatar sits in the header row above the body', async () => {
    const el = (await fixture(html`<lr-chat-message
      ><span slot="avatar">A</span>Reply text</lr-chat-message
    >`)) as LyraChatMessage;
    expect(el.avatarPlacement).to.equal("top");
    const avatar = partOf(el, "avatar");
    expect(avatar.parentElement === partOf(el, "header")).to.be.true;
    expect(partOf(el, "header").hidden).to.be.false;
    expect(avatar.getBoundingClientRect().bottom).to.be.at.most(partOf(el, "body").getBoundingClientRect().top + 1);
  });

  it('lays the avatar beside the body at the inline start with avatar-placement="start"', async () => {
    const el = (await fixture(html`<lr-chat-message message-role="assistant" avatar-placement="start"
      ><span slot="avatar" style="display:inline-block;inline-size:24px;block-size:24px">A</span>Reply text</lr-chat-message
    >`)) as LyraChatMessage;
    expect(el.avatarPlacement).to.equal("start");
    const avatar = partOf(el, "avatar");
    const body = partOf(el, "body");
    expect(avatar.parentElement === partOf(el, "bubble")).to.be.true;
    expect(partOf(el, "header").hidden, "an avatar-only header collapses away").to.be.true;
    const a = avatar.getBoundingClientRect();
    const b = body.getBoundingClientRect();
    expect(a.right).to.be.at.most(b.left + 1);
    expect(a.top).to.be.closeTo(b.top, 1);
  });

  it('places the avatar at the inline end with "end", mirrored under dir="rtl" for "start"', async () => {
    const wrapper = await fixture(html`<div>
      <lr-chat-message message-role="user" avatar-placement="end"
        ><span slot="avatar">U</span>Hi</lr-chat-message
      >
      <div dir="rtl">
        <lr-chat-message avatar-placement="start"><span slot="avatar">A</span>Hi</lr-chat-message>
      </div>
    </div>`);
    const end = messageAt(wrapper, 0), rtlStart = messageAt(wrapper, 1);
    expect(partOf(end, "avatar").getBoundingClientRect().left).to.be.at.least(partOf(end, "body").getBoundingClientRect().right - 1);
    expect(partOf(rtlStart, "avatar").getBoundingClientRect().left).to.be.at.least(
      partOf(rtlStart, "body").getBoundingClientRect().right - 1,
    );
  });

  for (const placement of ['start', 'end'] as const) {
    it(`centres badges beside an avatar at the inline ${placement} in both directions`, async () => {
      const wrapper = await fixture(html`
        <div>
          <lr-chat-message .avatarPlacement=${placement}>
            <span slot="avatar" style="display:block;inline-size:32px;block-size:36px">A</span>
            <span slot="badges">Model</span>
            Reply
          </lr-chat-message>
        </div>
      `);
      const el = messageAt(wrapper, 0);
      for (const direction of ['ltr', 'rtl']) {
        wrapper.setAttribute('dir', direction);
        const avatar = partOf(el, 'avatar').getBoundingClientRect();
        const badges = partOf(el, 'badges').getBoundingClientRect();
        const body = partOf(el, 'body').getBoundingClientRect();
        expect(badges.top + badges.height / 2).to.be.closeTo(avatar.top + avatar.height / 2, 1);
        expect(body.top).to.be.greaterThan(avatar.bottom);
        expect(body.left).to.be.closeTo(badges.left, 1);
        const avatarIsLeft = (placement === 'start') === (direction === 'ltr');
        expect(avatarIsLeft ? avatar.right < badges.left : avatar.left > badges.right).to.equal(true);
      }
    });
  }

  it("keeps badges and the collapse toggle in the header while the avatar sits beside", async () => {
    const el = (await fixture(html`<lr-chat-message avatar-placement="start" collapsible
      ><span slot="avatar">A</span><span slot="badges">model</span>Reply</lr-chat-message
    >`)) as LyraChatMessage;
    const header = partOf(el, "header");
    expect(header.hidden).to.be.false;
    expect(header.querySelector('[part="badges"]') !== null).to.be.true;
    expect(header.querySelector('[part="collapse-button"]') !== null).to.be.true;
    expect(header.querySelector('[part="avatar"]') === null).to.be.true;
    expect(partOf(el, "avatar").getBoundingClientRect().right).to.be.at.most(header.getBoundingClientRect().left + 1);
  });

  it("moves the avatar back into the header when switched to top, keeping the slotted node", async () => {
    const el = (await fixture(html`<lr-chat-message avatar-placement="start"
      ><span slot="avatar" id="av">A</span>Reply</lr-chat-message
    >`)) as LyraChatMessage;
    el.avatarPlacement = "top";
    await el.updateComplete;
    expect(el.getAttribute("avatar-placement")).to.equal("top");
    expect(partOf(el, "avatar").parentElement === partOf(el, "header")).to.be.true;
    expect(partOf(el, "header").hidden).to.be.false;
    const slot = partOf(el, "avatar").querySelector("slot")!;
    expect(slot.assignedElements().map((n) => n.id)).to.deep.equal(["av"]);
  });

  it("treats an unknown value as the default top placement", async () => {
    const el = (await fixture(html`<lr-chat-message avatar-placement="bogus"
      ><span slot="avatar">A</span>Reply</lr-chat-message
    >`)) as LyraChatMessage;
    expect(partOf(el, "avatar").parentElement === partOf(el, "header")).to.be.true;
  });

  it("is accessible as a borderless, fill-less assistant message with a side avatar", async () => {
    const el = await fixture(html`<lr-chat-message
      avatar-placement="start"
      style="--lr-chat-message-bubble-border-width: 0; --lr-chat-message-bubble-bg: transparent;"
      ><span slot="avatar" aria-hidden="true">A</span>Plain reply text</lr-chat-message
    >`);
    await expect(el).to.be.accessible();
  });
});

describe("--lr-chat-message-width", () => {
  const bubbleOf = (el: Element) => el.shadowRoot!.querySelector('[part="bubble"]') as HTMLElement;

  it("leaves the bubble at its max inline size by default (unset regression)", async () => {
    const wrapper = await fixture(html`<div style="inline-size:600px;display:flex;flex-direction:column">
      <lr-chat-message message-role="user">Hi</lr-chat-message>
    </div>`);
    const bubble = bubbleOf(wrapper.querySelector("lr-chat-message")!);
    expect(bubble.getBoundingClientRect().width).to.be.closeTo(480, 1);
  });

  it("shrinks a user bubble to its content and keeps it at the inline end with fit-content", async () => {
    const wrapper = await fixture(html`<div
      style="inline-size:600px;display:flex;flex-direction:column;--lr-chat-message-width:fit-content"
    >
      <lr-chat-message message-role="user">Hi</lr-chat-message>
      <lr-chat-message message-role="assistant">Hi</lr-chat-message>
      <lr-chat-message message-role="user">${"word ".repeat(200)}</lr-chat-message>
    </div>`);
    const user = messageAt(wrapper, 0), assistant = messageAt(wrapper, 1), long = messageAt(wrapper, 2);
    const container = (wrapper as HTMLElement).getBoundingClientRect();
    const u = bubbleOf(user).getBoundingClientRect();
    expect(u.width).to.be.lessThan(150);
    expect(u.right).to.be.closeTo(container.right, 1);
    const a = bubbleOf(assistant).getBoundingClientRect();
    expect(a.width).to.be.lessThan(150);
    expect(a.left).to.be.closeTo(container.left, 1);
    expect(bubbleOf(long).getBoundingClientRect().width, "still capped by max-width").to.be.closeTo(480, 1);
  });

  it('keeps a fit-content user bubble at the inline end under dir="rtl"', async () => {
    const wrapper = await fixture(html`<div dir="rtl" style="inline-size:600px;--lr-chat-message-width:fit-content">
      <lr-chat-message message-role="user">Hi</lr-chat-message>
    </div>`);
    const u = bubbleOf(wrapper.querySelector("lr-chat-message")!).getBoundingClientRect();
    expect(u.width).to.be.lessThan(150);
    expect(u.left).to.be.closeTo((wrapper as HTMLElement).getBoundingClientRect().left, 1);
  });
});

describe("announce-status", () => {
  it("defaults to true and reflects; announce-status=\"false\" markup turns it off", async () => {
    const wrapper = await fixture(html`<div>
      <lr-chat-message>a</lr-chat-message>
      <lr-chat-message announce-status="false">b</lr-chat-message>
    </div>`);
    const on = messageAt(wrapper, 0), off = messageAt(wrapper, 1);
    expect(on.announceStatus).to.be.true;
    expect(off.announceStatus).to.be.false;
  });

  it("suppresses the streaming-complete and failed announcements but keeps the visible status", async () => {
    const el = (await fixture(html`<lr-chat-message status="streaming" announce-status="false"
      >hi</lr-chat-message
    >`)) as LyraChatMessage;
    el.status = "sent";
    await el.updateComplete;
    expect(liveRegionText(), "no completion announcement").to.equal("");

    el.status = "failed";
    await el.updateComplete;
    expect(liveRegionText(), "no failure announcement").to.equal("");
    expect(el.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal("Failed to send");
  });

  it("resumes announcing once re-enabled through the property", async () => {
    const el = (await fixture(html`<lr-chat-message status="streaming" announce-status="false"
      >hi</lr-chat-message
    >`)) as LyraChatMessage;
    el.announceStatus = true;
    el.status = "sent";
    await el.updateComplete;
    expect(liveRegionText("polite")).to.equal("Message complete.");
  });
});

describe("--lr-chat-message-failed-color", () => {
  const bubbleOf = (el: Element) => el.shadowRoot!.querySelector('[part="bubble"]') as HTMLElement;

  it("paints failed bubble text in the readable default, not the role color", async () => {
    const el = (await fixture(html`<lr-chat-message
      message-role="user"
      status="failed"
      style="--lr-chat-message-user-bubble-color: rgb(255, 255, 255);"
      >Message text</lr-chat-message
    >`)) as LyraChatMessage;
    const probe = document.createElement("div");
    probe.style.cssText = "color: var(--lr-color-text);";
    el.shadowRoot!.append(probe);
    expect(getComputedStyle(bubbleOf(el)).color).to.equal(getComputedStyle(probe).color);
    probe.remove();
    await expect(el).to.be.accessible();
  });

  it("honors the failed-color hook and leaves the resting role color alone once the failure clears", async () => {
    const el = (await fixture(html`<lr-chat-message
      message-role="user"
      status="failed"
      style="--lr-chat-message-user-bubble-color: rgb(255, 255, 255); --lr-chat-message-failed-color: rgb(10, 20, 30);"
      >Message text</lr-chat-message
    >`)) as LyraChatMessage;
    expect(getComputedStyle(bubbleOf(el)).color).to.equal("rgb(10, 20, 30)");
    el.status = "sent";
    await el.updateComplete;
    expect(getComputedStyle(bubbleOf(el)).color).to.equal("rgb(255, 255, 255)");
  });
});

it('names the retry action for the message author while preserving its visible label', async () => {
  const el = await fixture<LyraChatMessage>(html`
    <lr-chat-message status="failed" message-id="draft-7"></lr-chat-message>
  `);
  const retry = el.shadowRoot!.querySelector('[part="retry-button"]')!;
  expect(retry.textContent?.trim()).to.equal('Retry');
  expect(retry.getAttribute('aria-label')).to.equal('Retry: Assistant');
  el.messageId = '';
  await el.updateComplete;
  expect(retry.getAttribute('aria-label')).to.equal('Retry: Assistant');
});

it('applies the shared icon action border to its buttons', async () => {
  const el = await fixture<LyraChatMessage>(html`
    <lr-chat-message collapsible style="--lr-icon-button-size: 43px; --lr-icon-button-border: 3px dashed rgb(12, 34, 56)"></lr-chat-message>
  `);
  for (const part of ['collapse-button']) {
    const button = el.shadowRoot!.querySelector(`[part="${part}"]`)!;
    const style = getComputedStyle(button);
    expect([style.minInlineSize, style.minBlockSize]).to.deep.equal(['43px', '43px']);
    expect([style.borderTopWidth, style.borderTopStyle, style.borderTopColor]).to.deep.equal(['3px', 'dashed', 'rgb(12, 34, 56)']);
  }
});

it('uses the component hover token on its action surface', async () => {
  const el = await fixture(html`<lr-chat-message status="failed" style="--lr-chat-message-retry-hover-bg: rgb(11, 22, 33); --lr-chat-message-retry-color: rgb(1, 2, 3); --lr-chat-message-retry-border-color: rgb(4, 5, 6)"></lr-chat-message>`);
  const target = el.shadowRoot!.querySelector('[part="retry-button"]')!;
  try {
    await hoverUntilMatched(target, 'action surface hover');
    await waitUntil(() => getComputedStyle(target).backgroundColor === 'rgb(11, 22, 33)');
    expect([getComputedStyle(target).color, getComputedStyle(target).borderTopColor]).to.deep.equal(['rgb(1, 2, 3)', 'rgb(4, 5, 6)']);
  } finally {
    await resetMouse();
  }
});

it('preserves whole-word intrinsic width in a shrink-to-fit message', async () => {
  const el = await fixture(html`<lr-chat-message>Conversation</lr-chat-message>`);
  const content = el.shadowRoot!.querySelector<HTMLElement>('[part="bubble"]')!;
  const probe = document.createElement('span');
  probe.textContent = 'Conversation';
  probe.style.cssText = 'display:block; inline-size:min-content; padding:0';
  content.append(probe);
  const intrinsicWidth = probe.getBoundingClientRect().width;
  probe.style.whiteSpace = 'nowrap';
  expect(intrinsicWidth).to.be.at.least(probe.getBoundingClientRect().width - 1);
});

it("names the retry button by the author, never the opaque message id", async () => {
  const el = (await fixture(
    html`<lr-chat-message message-role="assistant" status="failed" message-id="msg_8f3a91"></lr-chat-message>`
  )) as HTMLElement;
  const label = el.shadowRoot!.querySelector('[part="retry-button"]')!.getAttribute("aria-label")!;
  expect(label).to.not.contain("msg_8f3a91");
  expect(label.startsWith("Retry")).to.equal(true);
});

it("floors the retry button at the icon-button hit area", async () => {
  const el = await fixture<LyraChatMessage>(
    html`<lr-chat-message status="failed" style="--lr-icon-button-size: 44px"></lr-chat-message>`
  );
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="retry-button"]')!;
  const box = button.getBoundingClientRect();
  expect(box.height).to.be.at.least(44);
  expect(box.width).to.be.at.least(44);
});

it("falls back to the default time when formatTimestamp throws", async () => {
  const date = new Date("2024-03-01T10:30:00Z");
  const el = (await fixture(
    html`<lr-chat-message .timestamp=${date}>hi</lr-chat-message>`
  )) as LyraChatMessage;
  const expected = el.shadowRoot!.querySelector('[part="timestamp"]')!.textContent;
  el.formatTimestamp = () => { throw new Error("formatter failed"); };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="timestamp"]')!.textContent).to.equal(expected);
  expect(expected!.trim().length).to.be.greaterThan(0);
});

it("rescues focus from the failure slot across a multi-step same-tick status transition", async () => {
  const el = await fixture<LyraChatMessage>(html`
    <lr-chat-message status="failed">
      Body
      <div slot="failure"><button id="custom-retry" type="button">Try again</button></div>
    </lr-chat-message>
  `);
  const customRetry = el.querySelector<HTMLButtonElement>("#custom-retry")!;
  customRetry.focus();
  expect(document.activeElement === customRetry).to.equal(true);

  el.status = "sending";
  el.status = "streaming";
  await el.updateComplete;
  const bubble = el.shadowRoot!.querySelector<HTMLElement>('[part="bubble"]')!;
  expect(el.shadowRoot!.activeElement === bubble).to.equal(true);
});

it("rescues focus from the built-in retry button when status leaves failed asynchronously or a failure slot is added", async () => {
  const el = await fixture<LyraChatMessage>(html`<lr-chat-message status="failed">Body</lr-chat-message>`);
  const retry = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="retry-button"]')!;
  retry.focus();
  expect(el.shadowRoot!.activeElement === retry).to.equal(true);

  el.status = "sending";
  await el.updateComplete;
  const bubble = el.shadowRoot!.querySelector<HTMLElement>('[part="bubble"]')!;
  expect(el.shadowRoot!.activeElement === bubble).to.equal(true);

  el.status = "failed";
  await el.updateComplete;
  const retryAgain = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="retry-button"]')!;
  retryAgain.focus();
  expect(el.shadowRoot!.activeElement === retryAgain).to.equal(true);

  const customFailure = document.createElement("div");
  customFailure.slot = "failure";
  customFailure.textContent = "Custom error";
  el.append(customFailure);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="retry-button"]') === null);
  expect(el.shadowRoot!.activeElement === bubble).to.equal(true);
});

it("keeps built-in failed UI visible while slot presence is unresolved", async () => {
  const el = await fixture<LyraChatMessage>(html`<lr-chat-message status="failed">Body</lr-chat-message>`);
  const slots = (el as unknown as { slots: { has(name?: string): boolean; hasResolved(name?: string): boolean } }).slots;
  const originalHas = slots.has.bind(slots);
  slots.has = (name?: string) => (name === "failure" ? true : originalHas(name));
  try {
    el.requestUpdate();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="retry-button"]') !== null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="status-text"]') !== null).to.equal(true);
  } finally {
    slots.has = originalHas;
  }
});

it('rescues focus from retry-button on same-tick failure-slot append and property update', async () => {
  const el = await fixture<LyraChatMessage>(html`<lr-chat-message status="failed">Body</lr-chat-message>`);
  const retry = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="retry-button"]')!;
  const bubble = el.shadowRoot!.querySelector<HTMLElement>('[part="bubble"]')!;
  retry.focus();
  expect(el.shadowRoot!.activeElement === retry).to.equal(true);

  const customFailure = document.createElement('div');
  customFailure.slot = 'failure';
  customFailure.textContent = 'Custom error';
  el.append(customFailure);
  el.messageId = 'msg-updated';
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('[part="retry-button"]') === null).to.equal(true);
  expect(el.shadowRoot!.activeElement === bubble).to.equal(true);
});

it('rescues focus from a same-tick appended failure-slot control when status leaves failed', async () => {
  const el = await fixture<LyraChatMessage>(html`<lr-chat-message status="failed">Body</lr-chat-message>`);
  const bubble = el.shadowRoot!.querySelector<HTMLElement>('[part="bubble"]')!;

  const customFailure = document.createElement('div');
  customFailure.slot = 'failure';
  const customRetry = document.createElement('button');
  customRetry.type = 'button';
  customRetry.textContent = 'Retry';
  customFailure.append(customRetry);
  el.append(customFailure);
  customRetry.focus();
  expect(document.activeElement === customRetry).to.equal(true);

  el.status = 'sent';
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('slot[name="failure"]') === null).to.equal(true);
  expect(el.shadowRoot!.activeElement === bubble).to.equal(true);
});

it('renders no break-shaped template whitespace under inherited white-space: pre-wrap', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre-wrap"
    ><lr-chat-message status="failed" collapsible .timestamp=${new Date('2024-03-01T10:30:00Z')}
      ><span slot="avatar">A</span><span slot="badges">model</span>Message body<span slot="attachments">file.png</span><button slot="actions" type="button">Copy</button></lr-chat-message
  ></div>`);
  const el = wrapper.querySelector<LyraChatMessage>('lr-chat-message')!;
  await el.updateComplete;
  expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
});
