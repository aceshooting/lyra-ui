import { expectLabelInName, reviewComponentLabels } from '../../../../test/reviewed-labels.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-conversation-item.js';
import type { LyraConversationItem } from '../../lr-conversation-item.js';
import { type RenameEvent, renameCorrelation, selectButtonEl, fixtureItem } from '../../../../test/conversation-item-fixtures.js';

void renameCorrelation;

describe("excerpt", () => {
  it("is hidden when unset", async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="A"></lr-conversation-item>`
    )) as LyraConversationItem;
    expect(
      (el.shadowRoot!.querySelector('[part="excerpt"]') as HTMLElement).hidden
    ).to.be.true;
  });

  it("is rendered when set", async () => {
    const el = (await fixture(
      html`<lr-conversation-item
        label="A"
        excerpt="Sure — I can open a PR for that."
      ></lr-conversation-item>`
    )) as LyraConversationItem;
    expect(
      el.shadowRoot!.querySelector('[part="excerpt"]')!.textContent!.trim()
    ).to.equal("Sure — I can open a PR for that.");
  });
});

describe("meta slot", () => {
  it("hides the meta wrapper until something is slotted", async () => {
    const el = (await fixture(
      html`<lr-conversation-item></lr-conversation-item>`
    )) as LyraConversationItem;
    expect(
      (
        el.shadowRoot!.querySelector('[part="meta"]') as HTMLElement
      ).hasAttribute("hidden")
    ).to.be.true;
  });

  it("shows the meta wrapper once content is slotted", async () => {
    const el = (await fixture(
      html`<lr-conversation-item
        ><span slot="meta">3 requests</span></lr-conversation-item
      >`
    )) as LyraConversationItem;
    expect(
      (
        el.shadowRoot!.querySelector('[part="meta"]') as HTMLElement
      ).hasAttribute("hidden")
    ).to.be.false;
    expect(
      el.shadowRoot!
        .querySelector<HTMLSlotElement>('[part="meta"] slot')!
        .assignedElements()[0]!.textContent
    ).to.equal("3 requests");
  });
});

describe("start adornment slot", () => {
  it("projects only the canonical start slot and hides its wrapper when empty", async () => {
    const el = (await fixture(html`
      <lr-conversation-item label="Session">
        <span id="start" slot="start">Start icon</span>
      </lr-conversation-item>
    `)) as LyraConversationItem;
    const wrapper =
      el.shadowRoot!.querySelector<HTMLElement>('[part="start"]')!;
    const startSlot =
      el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="start"]')!;
    expect(wrapper.hidden).to.be.false;
    expect(startSlot.assignedElements().map((item) => item.id)).to.deep.equal([
      "start",
    ]);

    const slotChanged = oneEvent(startSlot, "slotchange");
    el.querySelector("#start")!.remove();
    await slotChanged;
    await el.updateComplete;
    expect(wrapper.hidden).to.be.true;
    expect(el.shadowRoot!.querySelector('slot[name="leading"]') === null).to.be
      .true;
  });
});

describe("excerpt slot (wins over the excerpt property)", () => {
  it('renders the excerpt property in [part="excerpt"] when no slot content is present (unchanged default)', async () => {
    const el = (await fixture(
      html`<lr-conversation-item
        excerpt="plain preview text"
      ></lr-conversation-item>`
    )) as LyraConversationItem;
    const excerptPart = el.shadowRoot!.querySelector(
      '[part="excerpt"]'
    ) as HTMLElement;
    expect(excerptPart.hasAttribute("hidden")).to.be.false;
    expect(excerptPart.textContent!.trim()).to.equal("plain preview text");
  });

  it("renders slotted content instead of the excerpt property when both are set", async () => {
    const el = (await fixture(
      html`<lr-conversation-item excerpt="plain preview text"
        ><mark slot="excerpt">highlighted</mark> hit</lr-conversation-item
      >`
    )) as LyraConversationItem;
    const excerptPart = el.shadowRoot!.querySelector(
      '[part="excerpt"]'
    ) as HTMLElement;
    expect(excerptPart.hasAttribute("hidden")).to.be.false;
    expect(excerptPart.textContent!.trim()).to.not.include(
      "plain preview text"
    );
    // The slotted <mark> is light DOM (a child of the host element), not a descendant of the
    // shadow-tree excerptPart -- slot assignment doesn't reparent it, so it must be queried from
    // `el`, not from `excerptPart`, mirroring the assignedElements()-based query the meta-slot test
    // above uses for the same reason.
    expect(el.querySelector("mark")!.textContent).to.equal("highlighted");
  });

  it('hides [part="excerpt"] entirely when neither the property nor the slot has content', async () => {
    const el = (await fixture(
      html`<lr-conversation-item></lr-conversation-item>`
    )) as LyraConversationItem;
    expect(
      (
        el.shadowRoot!.querySelector('[part="excerpt"]') as HTMLElement
      ).hasAttribute("hidden")
    ).to.be.true;
  });
});

describe("timestamp", () => {
  it('renders no [part="timestamp"] when unset', async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="A"></lr-conversation-item>`
    )) as LyraConversationItem;
    expect(el.shadowRoot!.querySelector('[part="timestamp"]') == null).to.be
      .true;
  });

  it("normalizes a Date and an ISO string to the same rendered datetime attribute", async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="A"></lr-conversation-item>`
    )) as LyraConversationItem;
    const date = new Date("2024-03-01T10:30:00Z");

    el.timestamp = date;
    await el.updateComplete;
    let time = el.shadowRoot!.querySelector(
      '[part="timestamp"]'
    ) as HTMLElement;
    expect(time.getAttribute("datetime")).to.equal(date.toISOString());

    el.timestamp = "2024-03-01T10:30:00Z";
    await el.updateComplete;
    time = el.shadowRoot!.querySelector('[part="timestamp"]') as HTMLElement;
    expect(time.getAttribute("datetime")).to.equal(date.toISOString());
  });

  it("treats an invalid timestamp string the same as unset", async () => {
    const el = (await fixture(
      html`<lr-conversation-item
        label="A"
        .timestamp=${"not a date"}
      ></lr-conversation-item>`
    )) as LyraConversationItem;
    expect(el.shadowRoot!.querySelector('[part="timestamp"]') == null).to.be
      .true;
  });

  it("uses the default absolute-time formatter, overridable via formatTimestamp", async () => {
    const date = new Date("2024-03-01T10:30:00Z");
    const el = (await fixture(
      html`<lr-conversation-item
        label="A"
        .timestamp=${date}
      ></lr-conversation-item>`
    )) as LyraConversationItem;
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
});

describe("active", () => {
  it("reflects to the active attribute and to aria-current", async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="A"></lr-conversation-item>`
    )) as LyraConversationItem;
    expect(selectButtonEl(el).getAttribute("aria-current")).to.equal("false");

    el.active = true;
    await el.updateComplete;
    expect(el.hasAttribute("active")).to.be.true;
    expect(selectButtonEl(el).getAttribute("aria-current")).to.equal("true");
  });
});

describe("active indicator", () => {
  it("does not render an indicator while inactive", async () => {
    const el = await fixtureItem(
      html`<lr-conversation-item label="A"></lr-conversation-item>`
    );
    expect(
      el.shadowRoot!.querySelectorAll('[part="active-indicator"]').length
    ).to.equal(0);
  });

  it("renders a decorative indicator with tokenized default geometry while active", async () => {
    const el = await fixtureItem(
      html`<lr-conversation-item label="A" active></lr-conversation-item>`
    );
    const indicator = el.shadowRoot!.querySelector(
      '[part="active-indicator"]'
    ) as HTMLElement;
    const computed = getComputedStyle(indicator);
    expect(indicator.getAttribute("aria-hidden")).to.equal("true");
    expect(computed.position).to.equal("absolute");
    expect(computed.inlineSize).to.equal("2px");
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(
      Math.abs(
        indicator.getBoundingClientRect().left -
          base.getBoundingClientRect().left
      )
    ).to.be.lessThan(1);
    expect(computed.backgroundColor).to.not.equal("");
  });

  it("supports color, width, and logical inline placement tokens", async () => {
    const el = await fixtureItem(html`
      <lr-conversation-item
        label="A"
        active
        style="--lr-conversation-item-active-indicator-color: rgb(1, 2, 3); --lr-conversation-item-active-indicator-width: 7px; --lr-conversation-item-active-indicator-inset-inline: auto 0;"
      ></lr-conversation-item>
    `);
    const indicator = el.shadowRoot!.querySelector(
      '[part="active-indicator"]'
    ) as HTMLElement;
    const computed = getComputedStyle(indicator);
    expect(computed.backgroundColor).to.equal("rgb(1, 2, 3)");
    expect(computed.inlineSize).to.equal("7px");
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(
      Math.abs(
        indicator.getBoundingClientRect().right -
          base.getBoundingClientRect().right
      )
    ).to.be.lessThan(1);
  });

  it('places the default indicator at logical inline-start under dir="rtl"', async () => {
    const el = await fixtureItem(
      html`<lr-conversation-item
        dir="rtl"
        label="A"
        active
      ></lr-conversation-item>`
    );
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const indicator = el.shadowRoot!.querySelector(
      '[part="active-indicator"]'
    ) as HTMLElement;
    expect(
      Math.abs(
        indicator.getBoundingClientRect().right -
          base.getBoundingClientRect().right
      )
    ).to.be.lessThan(1);
  });
});

describe("selection", () => {
  it("fires a bubbling, composed lr-select on click", async () => {
    const el = (await fixture(
      html`<lr-conversation-item
        conversation-id="conversation-a"
        label="A"
      ></lr-conversation-item>`
    )) as LyraConversationItem;
    setTimeout(() => selectButtonEl(el).click());
    const ev = await oneEvent(el, "lr-select");
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
    expect(ev.detail).to.deep.equal({ conversationId: "conversation-a" });
  });

  it("fires lr-select on Enter and on Space keydown, preventing default on Space", async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="A"></lr-conversation-item>`
    )) as LyraConversationItem;

    setTimeout(() =>
      selectButtonEl(el).dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
        })
      )
    );
    await oneEvent(el, "lr-select");

    const spaceEvent = new KeyboardEvent("keydown", {
      key: " ",
      bubbles: true,
      cancelable: true,
    });
    setTimeout(() => selectButtonEl(el).dispatchEvent(spaceEvent));
    await oneEvent(el, "lr-select");
    expect(spaceEvent.defaultPrevented).to.be.true;
  });

  it("does not fire lr-select for an unrelated key", async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="A"></lr-conversation-item>`
    )) as LyraConversationItem;
    let fired = false;
    el.addEventListener("lr-select", () => (fired = true));
    selectButtonEl(el).dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "a",
        bubbles: true,
        cancelable: true,
      })
    );
    expect(fired).to.be.false;
  });

  it("does not fire lr-select when the click originated in the actions slot", async () => {
    const el = (await fixture(html`
      <lr-conversation-item label="A">
        <button slot="actions" id="del">Delete</button>
      </lr-conversation-item>
    `)) as LyraConversationItem;
    let fired = false;
    el.addEventListener("lr-select", () => (fired = true));
    (el.querySelector("#del") as HTMLButtonElement).click();
    expect(fired).to.be.false;
  });
});

describe("inline rename", () => {
  it("keeps rename operable when custom content replaces the built-in display row", async () => {
    const el = (await fixture(html`
      <lr-conversation-item
        conversation-id="conversation-a"
        label="Original"
      >
        <span slot="content">Custom conversation layout</span>
      </lr-conversation-item>
    `)) as LyraConversationItem;
    (
      el.shadowRoot!.querySelector(
        '[part="rename-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;

    const input = el.shadowRoot!.querySelector(
      '[part="label-input"]'
    ) as HTMLInputElement;
    expect(input != null).to.equal(true);
    expect(input.value).to.equal("Original");
    expect(
      (el.shadowRoot!.querySelector('slot[name="content"]') as HTMLSlotElement)
        .hidden
    ).to.be.true;

    input.value = "Renamed";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const renamed = oneEvent(el, "lr-rename");
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    expect(((await renamed) as RenameEvent).detail).to.deep.equal({
      conversationId: "conversation-a",
      label: "Renamed",
    });
  });

  it("renders the rename button only while without-rename is unset and not already renaming", async () => {
    const renamable = (await fixture(
      html`<lr-conversation-item label="A"></lr-conversation-item>`
    )) as LyraConversationItem;
    expect(renamable.shadowRoot!.querySelector('[part="rename-button"]')).to
      .exist;

    const notEditable = (await fixture(
      html`<lr-conversation-item
        label="A"
        without-rename
      ></lr-conversation-item>`
    )) as LyraConversationItem;
    expect(
      notEditable.shadowRoot!.querySelector('[part="rename-button"]') == null
    ).to.be.true;
  });

  it("gives the rename button the shared minimum hit area", async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="A"></lr-conversation-item>`
    )) as LyraConversationItem;
    const btn = el.shadowRoot!.querySelector(
      '[part="rename-button"]'
    ) as HTMLElement;
    expect(getComputedStyle(btn).minInlineSize).to.equal("36px");
    expect(getComputedStyle(btn).minBlockSize).to.equal("36px");
  });

  it("swaps the label for a focused, pre-filled input when the rename button is activated", async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="Old name"></lr-conversation-item>`
    )) as LyraConversationItem;
    const btn = el.shadowRoot!.querySelector(
      '[part="rename-button"]'
    ) as HTMLButtonElement;
    btn.click();
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="label"]') == null).to.be.true;
    const input = el.shadowRoot!.querySelector(
      '[part="label-input"]'
    ) as HTMLInputElement;
    expect(input != null).to.equal(true);
    expect(input.value).to.equal("Old name");
    expect(el.shadowRoot!.activeElement === input).to.equal(true);
  });

  it("restores rename focus when the same editing row reconnects", async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="Old name"></lr-conversation-item>`
    )) as LyraConversationItem;
    (
      el.shadowRoot!.querySelector(
        '[part="rename-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector(
      '[part="label-input"]'
    ) as HTMLInputElement;
    input.value = "Draft survives";
    input.dispatchEvent(new Event("input"));

    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;
    await Promise.resolve();

    expect(
      el.shadowRoot!.querySelector('[part="label-input"]')?.getAttribute("part")
    ).to.equal("label-input");
    expect((el as unknown as { renaming: boolean }).renaming).to.be.true;
    expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
      "label-input"
    );
    expect(input.value).to.equal("Draft survives");
  });

  it("gives the rename input the same row-specific accessible name as the rename button", async () => {
    const el = (await fixture(
      html`<lr-conversation-item
        label="Migrating the table component"
      ></lr-conversation-item>`
    )) as LyraConversationItem;
    const btn = el.shadowRoot!.querySelector(
      '[part="rename-button"]'
    ) as HTMLButtonElement;
    expect(btn.getAttribute("aria-label")).to.equal(
      "Rename Migrating the table component"
    );
    btn.click();
    await el.updateComplete;

    const input = el.shadowRoot!.querySelector(
      '[part="label-input"]'
    ) as HTMLInputElement;
    expect(input.getAttribute("aria-label")).to.equal(
      "Rename Migrating the table component"
    );
  });

  it("does not activate rename while without-rename is set", async () => {
    const el = (await fixture(
      html`<lr-conversation-item
        label="A"
        without-rename
      ></lr-conversation-item>`
    )) as LyraConversationItem;
    expect(el.shadowRoot!.querySelector('[part="label-input"]') == null).to.be
      .true;
  });

  it("cancels an in-progress rename (discarding the draft) when without-rename is set", async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="Old name"></lr-conversation-item>`
    )) as LyraConversationItem;
    (
      el.shadowRoot!.querySelector(
        '[part="rename-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector(
      '[part="label-input"]'
    ) as HTMLInputElement;
    input.value = "Should be discarded";
    input.dispatchEvent(new Event("input"));

    let renameFired = false;
    el.addEventListener("lr-rename", () => (renameFired = true));

    el.withoutRename = true;
    await el.updateComplete;

    expect(renameFired, "setting without-rename must not commit the draft").to
      .be.false;
    expect(
      el.shadowRoot!.querySelector('[part="label-input"]') == null,
      "input must be unmounted"
    ).to.be.true;
    expect(
      el.shadowRoot!.querySelector('[part="label"]')!.textContent
    ).to.equal("Old name");
    // The now-without-rename row must also not silently expose a rename
    // button that could reopen a fresh edit.
    expect(el.shadowRoot!.querySelector('[part="rename-button"]') == null).to.be
      .true;
  });

  it("does not fire lr-select when the rename button is clicked", async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="A"></lr-conversation-item>`
    )) as LyraConversationItem;
    let fired = false;
    el.addEventListener("lr-select", () => (fired = true));
    (
      el.shadowRoot!.querySelector(
        '[part="rename-button"]'
      ) as HTMLButtonElement
    ).click();
    expect(fired).to.be.false;
  });

  it("Enter commits a correlated label request and leaves label unmutated", async () => {
    const el = (await fixture(
      html`<lr-conversation-item
        conversation-id="conversation-a"
        label="Old name"
      ></lr-conversation-item>`
    )) as LyraConversationItem;
    (
      el.shadowRoot!.querySelector(
        '[part="rename-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector(
      '[part="label-input"]'
    ) as HTMLInputElement;
    input.value = "  New name  ";
    input.dispatchEvent(new Event("input"));

    setTimeout(() =>
      input.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
        })
      )
    );
    const ev = await oneEvent(el, "lr-rename");
    expect(ev.detail).to.deep.equal({
      conversationId: "conversation-a",
      label: "New name",
    });
    expect(
      el.label,
      "controlled component -- the label prop itself is never mutated"
    ).to.equal("Old name");
    expect(
      el.shadowRoot!.querySelector('[part="label-input"]') == null,
      "editing ends on commit"
    ).to.be.true;
  });

  it("blur while editing commits, same as Enter", async () => {
    const el = (await fixture(
      html`<lr-conversation-item
        conversation-id="conversation-a"
        label="Old name"
      ></lr-conversation-item>`
    )) as LyraConversationItem;
    (
      el.shadowRoot!.querySelector(
        '[part="rename-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector(
      '[part="label-input"]'
    ) as HTMLInputElement;
    input.value = "Blurred name";
    input.dispatchEvent(new Event("input"));

    setTimeout(() => input.dispatchEvent(new FocusEvent("blur")));
    const ev = await oneEvent(el, "lr-rename");
    expect(ev.detail).to.deep.equal({
      conversationId: "conversation-a",
      label: "Blurred name",
    });
  });

  it("Escape cancels: reverts to the original label and fires nothing", async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="Old name"></lr-conversation-item>`
    )) as LyraConversationItem;
    (
      el.shadowRoot!.querySelector(
        '[part="rename-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector(
      '[part="label-input"]'
    ) as HTMLInputElement;
    input.value = "Should be discarded";
    input.dispatchEvent(new Event("input"));

    let renameFired = false;
    el.addEventListener("lr-rename", () => (renameFired = true));
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;

    expect(renameFired).to.be.false;
    expect(el.shadowRoot!.querySelector('[part="label-input"]') == null).to.be
      .true;
    expect(
      el.shadowRoot!.querySelector('[part="label"]')!.textContent
    ).to.equal("Old name");

    // Re-opening the editor afterward must reseed from the (unchanged)
    // label prop, not from the discarded draft.
    (
      el.shadowRoot!.querySelector(
        '[part="rename-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    expect(
      (el.shadowRoot!.querySelector('[part="label-input"]') as HTMLInputElement)
        .value
    ).to.equal("Old name");
  });

  it("does not fire lr-rename for an empty or whitespace-only commit (treated as cancel)", async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="Old name"></lr-conversation-item>`
    )) as LyraConversationItem;
    (
      el.shadowRoot!.querySelector(
        '[part="rename-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector(
      '[part="label-input"]'
    ) as HTMLInputElement;
    input.value = "   ";
    input.dispatchEvent(new Event("input"));

    let fired = false;
    el.addEventListener("lr-rename", () => (fired = true));
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(fired).to.be.false;
    expect(
      el.shadowRoot!.querySelector('[part="label-input"]') == null,
      "still ends the edit"
    ).to.be.true;
  });

  it("does not fire lr-rename when the committed label is unchanged", async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="Same name"></lr-conversation-item>`
    )) as LyraConversationItem;
    (
      el.shadowRoot!.querySelector(
        '[part="rename-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector(
      '[part="label-input"]'
    ) as HTMLInputElement;

    let fired = false;
    el.addEventListener("lr-rename", () => (fired = true));
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(fired).to.be.false;
  });

  it("does not let Escape also trigger a blur-driven commit", async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="Old name"></lr-conversation-item>`
    )) as LyraConversationItem;
    (
      el.shadowRoot!.querySelector(
        '[part="rename-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector(
      '[part="label-input"]'
    ) as HTMLInputElement;
    input.value = "Should not commit";
    input.dispatchEvent(new Event("input"));

    let fired = false;
    el.addEventListener("lr-rename", () => (fired = true));
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      })
    );
    input.dispatchEvent(new FocusEvent("blur"));
    await el.updateComplete;
    expect(fired).to.be.false;
  });

  it("keystrokes inside the input do not also fire lr-select", async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="Old name"></lr-conversation-item>`
    )) as LyraConversationItem;
    (
      el.shadowRoot!.querySelector(
        '[part="rename-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector(
      '[part="label-input"]'
    ) as HTMLInputElement;
    input.value = "New name";
    input.dispatchEvent(new Event("input"));

    let selectFired = false;
    el.addEventListener("lr-select", () => (selectFired = true));
    setTimeout(() =>
      input.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
        })
      )
    );
    await oneEvent(el, "lr-rename");
    expect(selectFired).to.be.false;
  });

  it("clicking inside the row while renaming does not fire lr-select", async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="Old name"></lr-conversation-item>`
    )) as LyraConversationItem;
    (
      el.shadowRoot!.querySelector(
        '[part="rename-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;

    let fired = false;
    el.addEventListener("lr-select", () => (fired = true));
    selectButtonEl(el).click();
    expect(fired).to.be.false;
  });
});

describe("spellcheck/autocapitalize/autocorrect passthrough", () => {
  it("spellcheck defaults to true on the rename input", async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="A"></lr-conversation-item>`
    )) as LyraConversationItem;
    (
      el.shadowRoot!.querySelector(
        '[part="rename-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector(
      '[part="label-input"]'
    ) as HTMLInputElement;
    expect(input.spellcheck).to.be.true;
  });

  it("forwards spellcheck=false, autocapitalize, and autocorrect onto the rename input", async () => {
    const el = (await fixture(html`
      <lr-conversation-item
        label="A"
        spellcheck="false"
        autocapitalize="off"
        autocorrect="off"
      ></lr-conversation-item>
    `)) as LyraConversationItem;
    (
      el.shadowRoot!.querySelector(
        '[part="rename-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector(
      '[part="label-input"]'
    ) as HTMLInputElement;
    expect(input.spellcheck).to.be.false;
    expect(input.getAttribute("autocapitalize")).to.equal("off");
    expect(input.getAttribute("autocorrect")).to.equal("off");
  });
});

describe("rename input blur/focus bubbling", () => {
  it("re-dispatches a bubbling, composed blur event when the rename input blurs", async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="Old name"></lr-conversation-item>`
    )) as LyraConversationItem;
    (
      el.shadowRoot!.querySelector(
        '[part="rename-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector(
      '[part="label-input"]'
    ) as HTMLInputElement;

    setTimeout(() => input.dispatchEvent(new FocusEvent("blur")));
    const ev = await oneEvent(el, "blur");
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
  });

  it("re-dispatches a bubbling, composed focus event when the rename input focuses", async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="Old name"></lr-conversation-item>`
    )) as LyraConversationItem;
    (
      el.shadowRoot!.querySelector(
        '[part="rename-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector(
      '[part="label-input"]'
    ) as HTMLInputElement;

    setTimeout(() => input.dispatchEvent(new FocusEvent("focus")));
    const ev = await oneEvent(el, "focus");
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
  });
});

describe("actions slot", () => {
  it("hides the actions part when nothing is slotted", async () => {
    const el = (await fixture(
      html`<lr-conversation-item label="A"></lr-conversation-item>`
    )) as LyraConversationItem;
    expect(
      (el.shadowRoot!.querySelector('[part="actions"]') as HTMLElement).hidden
    ).to.be.true;
  });

  it("shows the actions part once content is slotted", async () => {
    const el = (await fixture(html`
      <lr-conversation-item label="A"
        ><button slot="actions">Pin</button></lr-conversation-item
      >
    `)) as LyraConversationItem;
    expect(
      (el.shadowRoot!.querySelector('[part="actions"]') as HTMLElement).hidden
    ).to.be.false;
  });
});

describe('nested-interactive slot contract (start/content/excerpt/meta render inside role="button")', () => {
  // The class doc's four slot warnings exist specifically because [part="select-button"] carries
  // role="button" (while not renaming) and wraps all four slots -- axe-core's nested-interactive
  // rule forbids a focusable descendant of a role="button" ancestor. A consumer who ignores that
  // prose and slots a real focusable control must actually trip the violation, or the documented
  // contract is untested and could silently stop being true.
  it("a focusable element slotted into start trips axe nested-interactive", async () => {
    const el = await fixtureItem(
      html`<lr-conversation-item label="A"
        ><a slot="start" href="/session/1">Open</a></lr-conversation-item
      >`
    );
    await expect(el).to.not.be.accessible();
  });

  it("a focusable element slotted into content trips axe nested-interactive", async () => {
    const el = await fixtureItem(
      html`<lr-conversation-item label="A"
        ><button slot="content">Retry</button></lr-conversation-item
      >`
    );
    await expect(el).to.not.be.accessible();
  });

  it("a focusable element slotted into meta trips axe nested-interactive", async () => {
    const el = await fixtureItem(
      html`<lr-conversation-item label="A"
        ><a slot="meta" href="/session/1">Open</a></lr-conversation-item
      >`
    );
    await expect(el).to.not.be.accessible();
  });

  it("a focusable element slotted into excerpt trips axe nested-interactive", async () => {
    const el = await fixtureItem(
      html`<lr-conversation-item label="A"
        ><button slot="excerpt">Retry</button></lr-conversation-item
      >`
    );
    await expect(el).to.not.be.accessible();
  });
});

describe("active-state cssprop escape hatch", () => {
  // Resolves what `declaration` computes to *inside this component's shadow root*, where the
  // `--lr-*` design tokens are declared (a light-DOM probe would see none of them) -- used to
  // assert the unset defaults byte-for-byte against the tokens they fall back to.

  async function activeItem(style = ""): Promise<LyraConversationItem> {
    const wrapper = (await fixture(html`
      <div style=${style}>
        <lr-conversation-item
          label="Session"
          excerpt="Last message"
          .timestamp=${new Date()}
          active
        ></lr-conversation-item>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector(
      "lr-conversation-item"
    ) as LyraConversationItem;
    await el.updateComplete;
    return el;
  }

  it("recolors the active row background from an ancestor via --lr-conversation-item-active-bg", async () => {
    const el = await activeItem(
      "--lr-conversation-item-active-bg: rgb(0, 51, 102)"
    );
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).backgroundColor).to.equal("rgb(0, 51, 102)");
  });

  it("restores the active excerpt/timestamp text color from an ancestor via --lr-conversation-item-active-color", async () => {
    const el = await activeItem(
      "--lr-conversation-item-active-color: rgb(255, 255, 255)"
    );
    const excerpt = el.shadowRoot!.querySelector(
      '[part="excerpt"]'
    ) as HTMLElement;
    const timestamp = el.shadowRoot!.querySelector(
      '[part="timestamp"]'
    ) as HTMLElement;
    expect(getComputedStyle(excerpt).color).to.equal("rgb(255, 255, 255)");
    expect(getComputedStyle(timestamp).color).to.equal("rgb(255, 255, 255)");
  });

  it("renders both props byte-identical to the pre-hatch tokens when unset", async () => {
    const el = await activeItem();
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const excerpt = el.shadowRoot!.querySelector(
      '[part="excerpt"]'
    ) as HTMLElement;
    expect(getComputedStyle(base).backgroundColor).to.equal(
      resolvedInShadow(
        el,
        "background: var(--lr-color-brand-quiet)",
        "background-color"
      )
    );
    expect(getComputedStyle(excerpt).color).to.equal(
      resolvedInShadow(el, "color: var(--lr-color-text)", "color")
    );
  });

  // Themed with a LIGHT active background on purpose: `[part='label']` keeps `--lr-color-text`
  // unconditionally (only excerpt/timestamp are restored by --lr-conversation-item-active-color), so
  // the documented WCAG-AA dependency covers the label too -- a consumer darkening the background
  // has to darken nothing and lighten nothing, or supply its own label color. See the styles file.
  it("is accessible with the active-state props themed", async () => {
    const el = await activeItem(
      "--lr-conversation-item-active-bg: rgb(255, 243, 205); --lr-conversation-item-active-color: rgb(51, 25, 0)"
    );
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
      'The conversation title labels the action; preview text and timestamp describe the conversation.',
    ));
  });
});

for (const way of ['blur', 'Enter'] as const) {
  it(`drops a draft when the row gets another conversation right after ${way}`, async () => {
    const el = (await fixture(
      html`<lr-conversation-item conversation-id="a" label="Alpha"></lr-conversation-item>`
    )) as LyraConversationItem;
    const renames: unknown[] = [];
    el.addEventListener('lr-rename', (event) => renames.push((event as CustomEvent).detail));
    const edit = async (): Promise<HTMLInputElement> => {
      el.shadowRoot!.querySelector<HTMLElement>('[part="rename-button"]')!.click();
      await el.updateComplete;
      const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="label-input"]')!;
      input.value = 'Draft';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;
      return input;
    };
    const commit = (input: HTMLInputElement): unknown => way === 'blur'
      ? input.dispatchEvent(new FocusEvent('blur'))
      : input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));

    const input = await edit();
    if (way === 'Enter') el.conversationId = 'b';
    commit(input);
    el.conversationId = 'b';
    await el.updateComplete;
    expect(renames).to.deep.equal([]);
    expect(el.shadowRoot!.querySelector('[part="label-input"]') === null).to.equal(true);

    commit(await edit());
    await el.updateComplete;
    expect(renames).to.deep.equal([{ conversationId: 'b', label: 'Draft' }]);
  });
}
