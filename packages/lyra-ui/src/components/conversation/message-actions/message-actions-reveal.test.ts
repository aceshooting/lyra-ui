import { setReducedMotion } from '../../../../test/wtr-media.js';
import { aTimeout, fixture, expect, html, waitUntil } from "@open-wc/testing";
import "../../lr-message-actions.js";
import "../../lr-branch-picker.js";
import type { LyraMessageActions } from "../../lr-message-actions.js";
import type { LyraMessageFeedback } from '../../lr-message-feedback.js';

it("reveal-on-interaction binds to the closest lr-chat-message ancestor", async () => {
  const host = document.createElement("div");
  host.innerHTML =
    "<lr-chat-message><lr-message-actions reveal-on-interaction></lr-message-actions></lr-chat-message>";
  document.body.appendChild(host);
  try {
    const message = host.querySelector("lr-chat-message")!;
    const actions = host.querySelector(
      "lr-message-actions"
    ) as LyraMessageActions;
    await actions.updateComplete;
    expect(actions.hasAttribute("data-revealed")).to.be.false;
    expect(getComputedStyle(actions).opacity).to.equal("0");
    message.dispatchEvent(
      new PointerEvent("pointerenter", { bubbles: true, composed: true })
    );
    await actions.updateComplete;
    expect(actions.hasAttribute("data-revealed")).to.be.true;
    // The opacity change is driven by a CSS transition (--lr-transition-fast); reading
    // getComputedStyle() immediately after the triggering DOM mutation observes a mid-transition
    // value rather than the settled end value (the same class of race app-rail.test.ts documents
    // for its own transitioned transform), so wait past the transition duration first.
    await waitUntil(() => getComputedStyle(actions).opacity === "1", "the toolbar never finished fading in", { timeout: 3000 });
    expect(getComputedStyle(actions).opacity).to.equal("1");
    message.dispatchEvent(
      new PointerEvent("pointerleave", { bubbles: true, composed: true })
    );
    await actions.updateComplete;
    expect(actions.hasAttribute("data-revealed")).to.be.false;
    await waitUntil(() => getComputedStyle(actions).opacity === "0", "the toolbar never finished fading out", { timeout: 3000 });
    expect(getComputedStyle(actions).opacity).to.equal("0");
  } finally {
    host.remove();
  }
});

// A slotted menu opened from a message in a virtualized transcript sits in the browser top layer,
// where Chromium and WebKit stop matching `:focus-within` on the toolbar while focus is inside the
// menu. `reveal-on-interaction` must not hide the trigger of a menu that is still open.
describe("reveal-on-interaction with a slotted menu", () => {
  afterEach(async () => {
    const { resetMouse } = await import("../../../../test/wtr-mouse.js");
    await resetMouse();
  });

  it("stays revealed while a menu opened from the toolbar is open, even after the pointer leaves the message", async () => {
    const { hoverUntilMatched, sendMouse } = await import("../../../../test/wtr-mouse.js");
    await import("../../lr-virtual-list.js");
    await import("../../lr-dropdown.js");
    await import("../../lr-menu.js");
    await import("../../lr-menu-item.js");
    const list = (await fixture(html`
      <lr-virtual-list style="--lr-virtual-list-height:300px; inline-size:420px"></lr-virtual-list>
    `)) as HTMLElement & {
      items: unknown[];
      renderItem: (item: unknown) => unknown;
      updateComplete: Promise<unknown>;
    };
    list.renderItem = (item: unknown) => html`
      <div class="message" data-id=${String(item)} style="padding:8px">
        Message ${String(item)}
        <lr-message-actions reveal-on-interaction>
          <lr-dropdown data-lr-theme-scope placement="bottom-start" style="--lr-transition-fast:0ms">
            <button slot="trigger" type="button" aria-label="More for ${String(item)}">⋮</button>
            <lr-menu label="More">
              <lr-menu-item value="share">Share</lr-menu-item>
              <lr-menu-item value="report">Report</lr-menu-item>
            </lr-menu>
          </lr-dropdown>
        </lr-message-actions>
      </div>`;
    list.items = ["a", "b"];
    await list.updateComplete;
    await waitUntil(() => list.shadowRoot!.querySelector('.message[data-id="a"] lr-message-actions'));
    const message = list.shadowRoot!.querySelector<HTMLElement>('.message[data-id="a"]')!;
    const actions = message.querySelector("lr-message-actions") as LyraMessageActions;
    await actions.updateComplete;
    const dropdown = actions.querySelector("lr-dropdown") as HTMLElement & {
      open: boolean;
      hide(options?: { focusTrigger?: boolean }): Promise<void>;
    };
    const trigger = dropdown.querySelector<HTMLElement>('[slot="trigger"]')!;
    const popup = dropdown.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;

    await hoverUntilMatched(message, "the pointer reached the message");
    await waitUntil(() => actions.hasAttribute("data-revealed"), "hovering the message reveals the toolbar");
    const triggerRect = trigger.getBoundingClientRect();
    await sendMouse({
      type: "click",
      position: [
        Math.round(triggerRect.left + triggerRect.width / 2),
        Math.round(triggerRect.top + triggerRect.height / 2),
      ],
    });
    await waitUntil(
      () => dropdown.open && popup.style.left !== "" && popup.getBoundingClientRect().height > 0,
      "the menu opened"
    );
    await sendMouse({ type: "move", position: [700, 580] });
    await waitUntil(() => !message.matches(":hover"), "the pointer left the message");
    // wait-reason: asserts the menu stays open after the pointer leaves; absence window
    await aTimeout(50);
    expect(dropdown.open, "moving the pointer away does not close the menu").to.equal(true);
    expect(
      actions.hasAttribute("data-revealed"),
      "the toolbar stays revealed while its menu is open"
    ).to.equal(true);

    await dropdown.hide({ focusTrigger: false });
    await waitUntil(
      () => actions.hasAttribute("data-revealed") === actions.matches(":focus-within"),
      "closing the menu hands the reveal back to hover and focus"
    );
  });
});

it("binds reveal-on-interaction to the host when the toolbar is a direct child of a shadow root", async () => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  try {
    const root = host.attachShadow({ mode: "open" });
    const actions = document.createElement("lr-message-actions") as LyraMessageActions;
    actions.revealOnInteraction = true;
    root.appendChild(actions);
    await actions.updateComplete;
    expect(actions.hasAttribute("data-revealed")).to.be.false;
    host.dispatchEvent(new PointerEvent("pointerenter"));
    await waitUntil(() => actions.hasAttribute("data-revealed"), "hovering the shadow host reveals the toolbar");
  } finally {
    host.remove();
  }
});

it('reveals immediately when reveal-on-interaction turns on while focus is already inside', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <lr-message-actions .controls=${['regenerate', 'edit']}></lr-message-actions>
    </div>
  `);
  const el = wrapper.querySelector('lr-message-actions') as LyraMessageActions;
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part~="regenerate-button"]')!;
  button.focus();
  el.revealOnInteraction = true;
  await el.updateComplete;
  expect(el.hasAttribute('data-revealed')).to.equal(true);
});

it('unbinds hover-target listeners on document adoption and guards missing closest()', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  try {
    const el = document.createElement('lr-message-actions') as LyraMessageActions;
    el.revealOnInteraction = true;
    host.append(el);
    await el.updateComplete;
    const other = document.implementation.createHTMLDocument('adopted');
    other.adoptNode(el);
    host.dispatchEvent(new PointerEvent('pointerenter'));
    expect(el.hasAttribute('data-revealed')).to.equal(false);

    // Server-rendering environments omit Element.prototype.closest.
    const probe = document.createElement('lr-message-actions') as LyraMessageActions;
    host.append(probe);
    await probe.updateComplete;
    Object.defineProperty(probe, 'closest', { configurable: true, value: undefined });
    expect(() => (probe as unknown as { bindHoverTarget(): void }).bindHoverTarget()).to.not.throw();
    expect((probe as unknown as { hoverTarget: HTMLElement | null }).hoverTarget === null).to.equal(true);
  } finally {
    host.remove();
  }
});

describe('reveal-on-interaction with an open feedback form', () => {
  const detail = { commentable: true };
  const openForm = async (feedback: LyraMessageFeedback): Promise<void> => {
    feedback.shadowRoot!.querySelector<HTMLElement>('[part="down-button"]')!.click();
    await feedback.updateComplete;
  };

  for (const slotted of [false, true]) {
    it(`stays revealed until the ${slotted ? 'slotted' : 'built-in'} form closes`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div>
        <lr-message-actions reveal-on-interaction .controls=${slotted ? [] : ['feedback']} .feedbackDetail=${detail}>${
          slotted ? html`<lr-message-feedback .detail=${detail}></lr-message-feedback>` : ''
        }</lr-message-actions></div>`);
      const el = wrapper.querySelector<LyraMessageActions>('lr-message-actions')!;
      await el.updateComplete;
      const feedback = (slotted ? el : el.shadowRoot!).querySelector<LyraMessageFeedback>('lr-message-feedback')!;
      await feedback.updateComplete;
      wrapper.dispatchEvent(new PointerEvent('pointerenter'));
      await openForm(feedback);
      (document.activeElement as HTMLElement | null)?.blur();
      wrapper.dispatchEvent(new PointerEvent('pointerleave'));
      expect(el.hasAttribute('data-revealed')).to.equal(true);
      el.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
      expect(el.hasAttribute('data-revealed')).to.equal(true);

      feedback.detail = {};
      await feedback.updateComplete;
      expect(el.hasAttribute('data-revealed')).to.equal(false);
    });
  }

  it('reveals when the option turns on over an open form, and lets go when the control is removed', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-message-actions .controls=${['feedback', 'copy']} .feedbackDetail=${detail}></lr-message-actions></div>`);
    const el = wrapper.querySelector<LyraMessageActions>('lr-message-actions')!;
    await el.updateComplete;
    await openForm(el.shadowRoot!.querySelector<LyraMessageFeedback>('lr-message-feedback')!);
    el.revealOnInteraction = true;
    await el.updateComplete;
    expect(el.hasAttribute('data-revealed')).to.equal(true);
    el.controls = ['copy'];
    await el.updateComplete;
    expect(el.hasAttribute('data-revealed')).to.equal(false);
  });
});

it('has no reveal transition with reduced motion', async () => {
  await setReducedMotion('reduce');
  try {
    const wrapper = document.createElement('div');
    wrapper.innerHTML = '<lr-message-actions reveal-on-interaction></lr-message-actions>';
    document.body.append(wrapper);
    const duration = getComputedStyle(wrapper.firstElementChild!).transitionDuration;
    wrapper.remove();
    expect(duration.split(',').every((value) => Number.parseFloat(value) === 0)).to.equal(true);
  } finally {
    await setReducedMotion('no-preference');
  }
});
