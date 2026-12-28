import { focusAfterPointer } from '../../../../test/wtr-focus.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-chat-message.js';
import '../../lr-markdown-core.js';
import type { LyraChatMessage } from '../../lr-chat-message.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';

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

describe("without-announcements", () => {
  it("is off by default and set by its attribute", async () => {
    const wrapper = await fixture(html`<div>
      <lr-chat-message>a</lr-chat-message>
      <lr-chat-message without-announcements>b</lr-chat-message>
    </div>`);
    const on = messageAt(wrapper, 0), off = messageAt(wrapper, 1);
    expect(on.withoutAnnouncements).to.be.false;
    expect(off.withoutAnnouncements).to.be.true;
  });

  it("suppresses the streaming-complete and failed announcements but keeps the visible status", async () => {
    const el = (await fixture(html`<lr-chat-message status="streaming" without-announcements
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
    const el = (await fixture(html`<lr-chat-message status="streaming" without-announcements
      >hi</lr-chat-message
    >`)) as LyraChatMessage;
    el.withoutAnnouncements = false;
    el.status = "sent";
    await el.updateComplete;
    expect(liveRegionText("polite")).to.equal("Message complete.");
  });
});

it('rescues focus from a failure form whose field is named contains', async () => {
  const el = (await fixture(html`<lr-chat-message status="failed">Hello</lr-chat-message>`)) as LyraChatMessage;
  const form = document.createElement('form');
  form.slot = 'failure';
  form.innerHTML = '<input name="contains" aria-label="Reason"><button type="button">Retry</button>';
  el.append(form);
  await el.updateComplete;
  await new Promise((resolve) => setTimeout(resolve));
  await el.updateComplete;
  await focusAfterPointer(form.querySelector('button')!);
  expect(document.activeElement === form.querySelector('button')).to.equal(true);
  el.status = 'sending';
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')?.split(' ')[0]).to.equal('bubble');
});
