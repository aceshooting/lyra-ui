import { expectLabelInName, reviewComponentLabels } from '../../../../test/reviewed-labels.js';
import { accessibleName } from '../../../../test/accessible-name.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from "../../../../test/wtr-mouse.js";
import "../../lr-conversation-item.js";
import type {
  LyraConversationItem,
  LyraConversationItemEventMap,
} from "../../lr-conversation-item.js";
import { alignmentKeyword } from "../../../../test/computed-alignment.js";
import { setForcedColors } from '../../../../test/wtr-media.js';

type RenameEvent = LyraConversationItemEventMap["lr-rename"];
const renameCorrelation = (event: RenameEvent): string =>
  `${event.detail.conversationId}:${event.detail.label}`;
void renameCorrelation;

// The selectable region -- `role="button"`, click/keydown handlers, and
// (while not renaming) aria-current/aria-label -- lives on `[part="select-button"]`,
// not `[part="base"]` (a plain layout wrapper). See the class doc's
// nested-interactive note for why the rename button and `actions` slot are
// siblings of this element rather than descendants of it.
function selectButtonEl(el: LyraConversationItem): HTMLElement {
  return el.shadowRoot!.querySelector('[part="select-button"]') as HTMLElement;
}

async function fixtureItem(
  item: import("lit").TemplateResult
): Promise<LyraConversationItem> {
  return (await fixture(item)) as LyraConversationItem;
}

it('defaults to label="", excerpt="", active=false, withoutRename=false', async () => {
  const el = (await fixture(
    html`<lr-conversation-item></lr-conversation-item>`
  )) as LyraConversationItem;
  expect(el.label).to.equal("");
  expect(el.excerpt).to.equal("");
  expect(el.active).to.be.false;
  expect(el.withoutRename).to.be.false;
  expect(el.hasAttribute("active")).to.be.false;
  expect(el.hasAttribute("without-rename")).to.be.false;
});

it('renders a standalone role="button" and a tabindex of 0', async () => {
  const el = (await fixture(
    html`<lr-conversation-item label="A"></lr-conversation-item>`
  )) as LyraConversationItem;
  const b = selectButtonEl(el);
  expect(b.getAttribute("role")).to.equal("button");
  expect(b.getAttribute("tabindex")).to.equal("0");
});

it('inherits a 20px consumer font into the rename control and its glyph', async () => {
  const el = (await fixture(
    html`<lr-conversation-item label="Draft" style="font-size:20px"></lr-conversation-item>`,
  )) as LyraConversationItem;
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="rename-button"]')!;
  const glyph = button.querySelector<SVGElement>('svg')!;

  expect(getComputedStyle(button).fontSize).to.equal('20px');
  expect(getComputedStyle(glyph).width).to.equal('20px');
  expect(getComputedStyle(glyph).height).to.equal('20px');
});

it('falls back to "Untitled conversation" when label is empty', async () => {
  const el = (await fixture(
    html`<lr-conversation-item></lr-conversation-item>`
  )) as LyraConversationItem;
  expect(el.shadowRoot!.querySelector('[part="label"]')!.textContent).to.equal(
    "Untitled conversation"
  );
  await expect(el).to.be.accessible();
  expect(accessibleName(selectButtonEl(el))).to.equal("Untitled conversation");
});

it("localizes the untitled-conversation fallback via this.localize() when .strings overrides untitledConversation", async () => {
  const el = (await fixture(html`
    <lr-conversation-item
      .strings=${{ untitledConversation: "Conversation sans titre" }}
    ></lr-conversation-item>
  `)) as LyraConversationItem;
  expect(el.shadowRoot!.querySelector('[part="label"]')!.textContent).to.equal(
    "Conversation sans titre"
  );
  await expect(el).to.be.accessible();
  expect(accessibleName(selectButtonEl(el))).to.equal("Conversation sans titre");
});

it("renders label as visible content while preserving native host title semantics", async () => {
  const el = (await fixture(
    html`<lr-conversation-item
      label="Migrating the table component"
      title="Open the conversation menu for more actions"
    ></lr-conversation-item>`
  )) as LyraConversationItem;
  const labelPart = el.shadowRoot!.querySelector(
    '[part="label"]'
  ) as HTMLElement;
  expect(labelPart.textContent).to.equal("Migrating the table component");
  expect(labelPart.hasAttribute("title")).to.be.false;
  expect(el.title).to.equal("Open the conversation menu for more actions");
});

it('names the row from its title, excerpt, meta and timestamp when no host name is authored', async () => {
  const el = await fixture<LyraConversationItem>(html`<lr-conversation-item label="Quarterly plan"
    excerpt="Draft the summary" .timestamp=${new Date(2001, 0, 2)} .formatTimestamp=${() => 'Jan 2'}
    ><span slot="meta">3 unread</span></lr-conversation-item>`);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="meta"]:not([hidden])') !== null);
  await expect(el).to.be.accessible();
  expect(accessibleName(selectButtonEl(el)).replace(/\s+/g, ' ').trim()).to.equal('Quarterly plan Draft the summary 3 unread Jan 2');
});

it('forwards a host aria-label onto the inner role="button" element instead of the derived label', async () => {
  const el = (await fixture(
    html`<lr-conversation-item
      label="Internal name"
      aria-label="Custom label"
    ></lr-conversation-item>`
  )) as LyraConversationItem;
  expect(selectButtonEl(el).getAttribute("aria-label")).to.equal(
    "Custom label"
  );

  el.setAttribute("aria-label", "");
  await el.updateComplete;
  expect(selectButtonEl(el).getAttribute("aria-label")).to.equal("");

  el.removeAttribute("aria-label");
  await el.updateComplete;
  expect(selectButtonEl(el).hasAttribute("aria-label")).to.equal(false);
  await expect(el).to.be.accessible();
  expect(accessibleName(selectButtonEl(el))).to.equal("Internal name");
});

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

it("isolates caller text and formatted timestamps from an inherited RTL direction", async () => {
  const wrapper = await fixture(html`
    <div dir="rtl">
      <lr-conversation-item
        label="Deploy pipeline investigation"
        excerpt="Can you check the token refresh?"
        .timestamp=${new Date("2026-01-01T11:00:00Z")}
      ></lr-conversation-item>
    </div>
  `);
  const el = wrapper.querySelector(
    "lr-conversation-item"
  ) as LyraConversationItem;
  await el.updateComplete;

  expect(
    el.shadowRoot!.querySelector('[part="label"]')!.getAttribute("dir")
  ).to.equal("auto");
  expect(
    el.shadowRoot!.querySelector('[part="excerpt"]')!.getAttribute("dir")
  ).to.equal("auto");
  expect(
    el.shadowRoot!.querySelector('[part="timestamp"]')!.getAttribute("dir")
  ).to.equal("auto");

  // The `dir="auto"` attribute alone doesn't prove the browser actually
  // resolved it correctly -- assert the *effective* computed direction, not
  // just that the attribute is present.
  expect(
    getComputedStyle(el.shadowRoot!.querySelector('[part="label"]')!)
      .direction
  ).to.equal("ltr");
  expect(
    getComputedStyle(el.shadowRoot!.querySelector('[part="excerpt"]')!)
      .direction
  ).to.equal("ltr");
});

it("resolves the excerpt's computed direction from its own content even though a same-named, always-present <slot> element precedes the fallback-property text node in the shadow template", async () => {
  // Regression test: `[part="excerpt"]`'s template used to render
  // `<slot name="excerpt"></slot>` *before* the `${this.excerpt}` fallback
  // text. With no assigned nodes, that empty <slot> is a no-op for layout
  // and content -- but Chromium's dir="auto" first-strong-character scan
  // stops at that leading (empty) <slot> element instead of continuing on to
  // the plain-English fallback text node that follows it, so it fell back to
  // the ambient (host) direction. Under an RTL host this silently flipped
  // `text-overflow: ellipsis` truncation to the wrong end of the string --
  // exactly the "excerpt shows different trailing text under rtl" bug this
  // guards. The fix reorders the template so the fallback text node comes
  // first. Covered with plain English text (should stay ltr under an rtl
  // host) and genuinely Arabic text (should still auto-detect rtl) so the
  // fix doesn't just force ltr unconditionally.
  const wrapper = await fixture(html`
    <div dir="rtl">
      <lr-conversation-item
        label="Refactor the auth module"
        excerpt="Can you check why the token refresh is failing intermittently"
      ></lr-conversation-item>
    </div>
  `);
  const el = wrapper.querySelector(
    "lr-conversation-item"
  ) as LyraConversationItem;
  await el.updateComplete;
  expect(
    getComputedStyle(el.shadowRoot!.querySelector('[part="excerpt"]')!)
      .direction
  ).to.equal("ltr");

  const rtlWrapper = await fixture(html`
    <div dir="rtl">
      <lr-conversation-item
        label="Refactor the auth module"
        excerpt="هل يمكنك التحقق من ذلك"
      ></lr-conversation-item>
    </div>
  `);
  const rtlEl = rtlWrapper.querySelector(
    "lr-conversation-item"
  ) as LyraConversationItem;
  await rtlEl.updateComplete;
  expect(
    getComputedStyle(rtlEl.shadowRoot!.querySelector('[part="excerpt"]')!)
      .direction
  ).to.equal("rtl");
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

it("is accessible in the default (empty) state", async () => {
  const el = await fixtureItem(
    html`<lr-conversation-item></lr-conversation-item>`
  );
  await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  await expectLabelInName(el, reviewComponentLabels(
    el, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
    'The conversation title labels the action; preview text and timestamp describe the conversation.',
  ));
});

it("is accessible in a populated, active state with an excerpt, timestamp, and actions slot", async () => {
  const el = await fixtureItem(html`
    <lr-conversation-item
      label="Migrating the table component"
      excerpt="Sure — I can open a PR for that."
      .timestamp=${new Date()}
      active
    >
      <button slot="actions" aria-label="Delete conversation">✕</button>
    </lr-conversation-item>
  `);
  await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  await expectLabelInName(el, reviewComponentLabels(
    el, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
    'The conversation title labels the action; preview text and timestamp describe the conversation.',
  ));
});

it("is accessible while renaming", async () => {
  const el = await fixtureItem(
    html`<lr-conversation-item label="Old name"></lr-conversation-item>`
  );
  (
    el.shadowRoot!.querySelector('[part="rename-button"]') as HTMLButtonElement
  ).click();
  await el.updateComplete;
  await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  await expectLabelInName(el, reviewComponentLabels(
    el, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
    'The conversation title labels the action; preview text and timestamp describe the conversation.',
  ));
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

describe("dense size tier", () => {
  const rowChrome = (el: LyraConversationItem) => {
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const content = el.shadowRoot!.querySelector(
      '[part="content"]'
    ) as HTMLElement;
    const b = getComputedStyle(base);
    const c = getComputedStyle(content);
    return {
      paddingTop: b.paddingTop,
      paddingBottom: b.paddingBottom,
      paddingLeft: b.paddingLeft,
      paddingRight: b.paddingRight,
      rowGap: b.rowGap,
      columnGap: b.columnGap,
      contentRowGap: c.rowGap,
    };
  };

  const partStyle = (
    el: LyraConversationItem,
    part: string
  ): CSSStyleDeclaration =>
    getComputedStyle(
      el.shadowRoot!.querySelector(`[part="${part}"]`) as HTMLElement
    );

  it('defaults to size="m", rendering identically to size="m" restated', async () => {
    const implicit = await fixtureItem(
      html`<lr-conversation-item
        label="Session"
        excerpt="Last message"
        .timestamp=${new Date()}
      ></lr-conversation-item>`
    );
    const explicit = await fixtureItem(
      html`<lr-conversation-item
        label="Session"
        excerpt="Last message"
        .timestamp=${new Date()}
        size="m"
      ></lr-conversation-item>`
    );

    expect(implicit.size).to.equal("m");
    expect(implicit.getAttribute("size")).to.equal("m");
    expect(rowChrome(explicit)).to.deep.equal(rowChrome(implicit));

    const chrome = rowChrome(implicit);
    expect(chrome.paddingTop).to.equal("8px"); // --lr-space-s
    expect(chrome.paddingLeft).to.equal("12px"); // --lr-space-m
    expect(chrome.columnGap).to.equal("4px"); // --lr-space-xs
    expect(chrome.contentRowGap).to.equal("2px"); // --lr-size-0-125rem
  });

  it('reflects size="s" and tightens the base padding/gap and the content gap', async () => {
    const el = await fixtureItem(
      html`<lr-conversation-item
        size="s"
        label="Session"
        excerpt="Last message"
        .timestamp=${new Date()}
      ></lr-conversation-item>`
    );
    expect(el.getAttribute("size")).to.equal("s");
    const chrome = rowChrome(el);
    expect(chrome.paddingTop).to.equal("4px"); // --lr-space-xs
    expect(chrome.paddingBottom).to.equal("4px");
    expect(chrome.paddingLeft).to.equal("8px"); // --lr-space-s
    expect(chrome.paddingRight).to.equal("8px");
    expect(chrome.columnGap).to.equal("2px"); // --lr-space-2xs
    expect(chrome.rowGap).to.equal("2px");
    expect(chrome.contentRowGap).to.equal("0px");
  });

  it("lets a consumer retune the dense values through --lr-conversation-item-compact-*", async () => {
    const el = await fixtureItem(
      html`<lr-conversation-item
        size="s"
        label="Session"
        excerpt="Last message"
      ></lr-conversation-item>`
    );
    el.style.setProperty("--lr-conversation-item-compact-padding", "3px 9px");
    el.style.setProperty("--lr-conversation-item-compact-gap", "5px");
    await el.updateComplete;
    const chrome = rowChrome(el);
    expect(chrome.paddingTop).to.equal("3px");
    expect(chrome.paddingLeft).to.equal("9px");
    expect(chrome.columnGap).to.equal("5px");
  });

  it("keeps the rename button at the shared --lr-icon-button-size floor at the dense size", async () => {
    const comfortable = await fixtureItem(
      html`<lr-conversation-item label="Session"></lr-conversation-item>`
    );
    const el = await fixtureItem(
      html`<lr-conversation-item
        size="s"
        label="Session"
      ></lr-conversation-item>`
    );
    const floor = getComputedStyle(el)
      .getPropertyValue("--lr-icon-button-size")
      .trim();
    expect(floor).to.equal("2.25rem");

    const compactButton = partStyle(el, "rename-button");
    const comfortableButton = partStyle(comfortable, "rename-button");
    expect(compactButton.minInlineSize).to.equal("36px");
    expect(compactButton.minBlockSize).to.equal("36px");
    // Density must never silently opt a row out of the shared icon target-size floor.
    expect(compactButton.minInlineSize).to.equal(
      comfortableButton.minInlineSize
    );
    expect(compactButton.minBlockSize).to.equal(comfortableButton.minBlockSize);
  });

  it("keeps the active background and the promoted excerpt/timestamp color when the dense size and active are combined", async () => {
    const ts = new Date();
    const activeOnly = await fixtureItem(
      html`<lr-conversation-item
        label="Session"
        excerpt="Last message"
        .timestamp=${ts}
        active
      ></lr-conversation-item>`
    );
    const compactOnly = await fixtureItem(
      html`<lr-conversation-item
        label="Session"
        excerpt="Last message"
        .timestamp=${ts}
        size="s"
      ></lr-conversation-item>`
    );
    const both = await fixtureItem(
      html`<lr-conversation-item
        label="Session"
        excerpt="Last message"
        .timestamp=${ts}
        size="s"
        active
      ></lr-conversation-item>`
    );

    // The dense-size `[part='base']` rule and `:host([active]) [part='base']` have equal specificity,
    // so this asserts the source order that lets `active` keep its statement-of-appearance.
    const bothBg = partStyle(both, "base").backgroundColor;
    expect(bothBg).to.equal(partStyle(activeOnly, "base").backgroundColor);
    expect(bothBg).to.not.equal(partStyle(compactOnly, "base").backgroundColor);

    // The active contrast fix (excerpt/timestamp promoted to full-strength text) still applies.
    const labelColor = partStyle(both, "label").color;
    expect(partStyle(both, "excerpt").color).to.equal(labelColor);
    expect(partStyle(both, "timestamp").color).to.equal(labelColor);
    expect(partStyle(compactOnly, "excerpt").color).to.not.equal(labelColor);

    // ...and the dense size still tightened the box.
    expect(rowChrome(both).paddingTop).to.equal("4px");
  });

  it("is accessible in a populated dense state", async () => {
    const el = await fixtureItem(html`
      <lr-conversation-item
        size="s"
        label="Session"
        excerpt="Last message"
        .timestamp=${new Date()}
        active
      >
        <button slot="actions" type="button" aria-label="Delete conversation">
          x
        </button>
      </lr-conversation-item>
    `);
    expect(el.shadowRoot!.querySelectorAll('[part="excerpt"]').length).to.equal(
      1
    );
    expect(
      el.shadowRoot!.querySelectorAll('[part="timestamp"]').length
    ).to.equal(1);
    expect(
      el.shadowRoot!.querySelectorAll('[part="rename-button"]').length
    ).to.equal(1);
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
      'The conversation title labels the action; preview text and timestamp describe the conversation.',
    ));
  });
});

it("click() activates the row, and targets the rename input while renaming", async () => {
  const el = (await fixture(
    html`<lr-conversation-item label="Thread"></lr-conversation-item>`
  )) as LyraConversationItem;
  await el.updateComplete;
  let selected = 0;
  el.addEventListener("lr-select", () => selected++);
  el.click();
  await el.updateComplete;
  expect(
    selected,
    "host click() forwards to the internal selection row"
  ).to.equal(1);

  (el as unknown as { renaming: boolean }).renaming = true;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector("input");
  expect(input != null, "renaming swaps in a text input").to.equal(true);
  el.click();
  await el.updateComplete;
  expect(
    selected,
    "while renaming, click() must not re-select the row"
  ).to.equal(1);
});

// Regression: `:host([active]) [part='base']` and `:host(:active) [part='base']` are both (0,3,0)
// and both declare `background`, and the [active] rule is written last on purpose (so an
// active-and-hovered row keeps its stronger tint). That ordering silently swallowed the press as
// well as the hover, leaving the open session the one row in the list that acknowledged nothing
// when it was clicked. Overriding --lr-conversation-item-active-bg to a flat literal makes the
// masking provable through getComputedStyle rather than by coincidence of two token values.
it("darkens the ACTIVE row while it is held, instead of freezing on the active tint", async () => {
  const wrapper = (await fixture(html`
    <div style="--lr-conversation-item-active-bg: rgb(9, 9, 9)">
      <lr-conversation-item active label="Open session"></lr-conversation-item>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector(
    "lr-conversation-item"
  ) as LyraConversationItem;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const button = el.shadowRoot!.querySelector(
    '[part="select-button"]'
  ) as HTMLElement;
  expect(
    getComputedStyle(base).backgroundColor,
    "sanity: the active paint hook must apply while resting"
  ).to.equal("rgb(9, 9, 9)");

  el.scrollIntoView({ block: "center", inline: "center" });
  const rect = button.getBoundingClientRect();
  try {
    await sendMouse({
      type: "move",
      position: [
        Math.round(rect.left + rect.width / 2),
        Math.round(rect.top + rect.height / 2),
      ],
    });
    await waitUntil(
      () => el.matches(":hover"),
      "the active row never reported itself hovered"
    );
    // Hover deliberately loses to the active tint -- that is what the rule ordering is for.
    expect(getComputedStyle(base).backgroundColor).to.equal("rgb(9, 9, 9)");

    await sendMouse({ type: "down" });
    await waitUntil(
      () => getComputedStyle(base).backgroundColor !== "rgb(9, 9, 9)",
      "the held active row kept its resting tint -- the press produced no feedback at all"
    );
  } finally {
    await sendMouse({ type: "up" });
    await resetMouse();
  }
});

// The contrast case, so the fix cannot be "everything is pressed-coloured now": an inactive row's
// press still mixes from transparent, not from the active fill.
it("keeps an INACTIVE row's own press feedback distinct from the active row's", async () => {
  const wrapper = (await fixture(html`
    <div style="--lr-conversation-item-active-bg: rgb(9, 9, 9)">
      <lr-conversation-item active label="Open"></lr-conversation-item>
      <lr-conversation-item label="Other"></lr-conversation-item>
    </div>
  `)) as HTMLElement;
  const rows = Array.from(
    wrapper.querySelectorAll("lr-conversation-item")
  ) as LyraConversationItem[];
  const activeRow = rows[0]!;
  const plainRow = rows[1]!;
  await activeRow.updateComplete;
  await plainRow.updateComplete;
  const heldBackground = async (
    row: LyraConversationItem
  ): Promise<string> => {
    const base = row.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const button = row.shadowRoot!.querySelector(
      '[part="select-button"]'
    ) as HTMLElement;
    row.scrollIntoView({ block: "center", inline: "center" });
    const rect = button.getBoundingClientRect();
    const resting = getComputedStyle(base).backgroundColor;
    try {
      await sendMouse({
        type: "move",
        position: [
          Math.round(rect.left + rect.width / 2),
          Math.round(rect.top + rect.height / 2),
        ],
      });
      await sendMouse({ type: "down" });
      await waitUntil(
        () => getComputedStyle(base).backgroundColor !== resting,
        "the held row never changed background"
      );
      return getComputedStyle(base).backgroundColor;
    } finally {
      await sendMouse({ type: "up" });
      await resetMouse();
    }
  };
  const heldActive = await heldBackground(activeRow);
  const heldPlain = await heldBackground(plainRow);
  expect(heldActive).to.not.equal(heldPlain);
});

describe("align", () => {
  const alignItemsOf = (el: LyraConversationItem, part: string): string =>
    getComputedStyle(
      el.shadowRoot!.querySelector(`[part="${part}"]`) as HTMLElement
    ).alignItems;

  it("defaults [part=base] and [part=select-button] to flex-start, unchanged from today", async () => {
    const el = await fixtureItem(
      html`<lr-conversation-item
        label="Session"
        excerpt="Last message"
      ></lr-conversation-item>`
    );
    expect(alignmentKeyword(alignItemsOf(el, "base"))).to.equal("flex-start");
    expect(alignmentKeyword(alignItemsOf(el, "select-button"))).to.equal("flex-start");
  });

  it("lets a consumer opt into center alignment via --lr-conversation-item-align", async () => {
    const el = await fixtureItem(
      html`<lr-conversation-item
        label="Session"
        style="--lr-conversation-item-align: center"
      ></lr-conversation-item>`
    );
    expect(alignItemsOf(el, "base")).to.equal("center");
    expect(alignItemsOf(el, "select-button")).to.equal("center");
  });

  it("reverts to flex-start when --lr-conversation-item-align is unset again", async () => {
    const el = await fixtureItem(
      html`<lr-conversation-item
        label="Session"
        style="--lr-conversation-item-align: center"
      ></lr-conversation-item>`
    );
    el.style.removeProperty("--lr-conversation-item-align");
    await el.updateComplete;
    expect(alignmentKeyword(alignItemsOf(el, "base"))).to.equal("flex-start");
  });
});

// A menu opened from the actions slot sits in the browser top layer, where Chromium and WebKit
// stop matching `:hover`/`:focus-within` on the row while the pointer or focus is inside the menu.
// The menu-open state is what a hover/focus-revealed trigger and the row's own tint key on instead.
describe("menu-open state", () => {
  const supportsCustomStateSelector = (): boolean => {
    try {
      return CSS.supports("selector(:state(menu-open))");
    } catch {
      return false;
    }
  };
  const baseEl = (el: LyraConversationItem): HTMLElement =>
    el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const menuOpen = (el: LyraConversationItem): boolean =>
    baseEl(el).part.contains("base-menu-open");

  before(async () => {
    await import("../../lr-dropdown.js");
    await import("../../lr-context-menu.js");
    await import("../../lr-menu.js");
    await import("../../lr-menu-item.js");
  });

  async function itemWithDropdown(extra = ""): Promise<{
    el: LyraConversationItem;
    dropdown: HTMLElement & { open: boolean; show(): Promise<void>; hide(options?: { focusTrigger?: boolean }): Promise<void> };
  }> {
    const el = await fixtureItem(html`<lr-conversation-item label="Session" ?active=${extra === "active"}>
      <lr-dropdown data-lr-theme-scope slot="actions" style="--lr-transition-fast:0ms">
        <button slot="trigger" type="button" aria-label="Session actions">⋮</button>
        <lr-menu label="Session actions">
          <lr-menu-item value="rename">Rename</lr-menu-item>
          <lr-menu-item value="delete">Delete</lr-menu-item>
        </lr-menu>
      </lr-dropdown>
    </lr-conversation-item>`);
    const dropdown = el.querySelector("lr-dropdown") as unknown as HTMLElement & {
      open: boolean;
      show(): Promise<void>;
      hide(options?: { focusTrigger?: boolean }): Promise<void>;
    };
    return { el, dropdown };
  }

  it("is unset by default, and is set with its part token and custom state only while an actions-slot dropdown is open", async () => {
    const { el, dropdown } = await itemWithDropdown();
    const base = baseEl(el);
    // Transitions off: read the settled tint.
    base.style.transition = "none";
    const resting = getComputedStyle(base).backgroundColor;
    expect(base.getAttribute("part")).to.equal("base");
    if (supportsCustomStateSelector()) expect(el.matches(":state(menu-open)")).to.equal(false);

    await dropdown.show();
    await waitUntil(() => menuOpen(el), "opening the actions menu sets base-menu-open");
    if (supportsCustomStateSelector()) expect(el.matches(":state(menu-open)")).to.equal(true);
    expect(el.matches(":hover"), "the pointer is not over the row").to.equal(false);
    expect(
      getComputedStyle(base).backgroundColor,
      "the row keeps its hover tint while its menu is open"
    ).to.not.equal(resting);

    await dropdown.hide({ focusTrigger: false });
    await waitUntil(() => !menuOpen(el), "closing the actions menu clears base-menu-open");
    expect(base.getAttribute("part")).to.equal("base");
    if (supportsCustomStateSelector()) expect(el.matches(":state(menu-open)")).to.equal(false);
    expect(getComputedStyle(base).backgroundColor).to.equal(resting);
  });

  it("keeps the active row's own tint while its menu is open", async () => {
    const { el, dropdown } = await itemWithDropdown("active");
    const base = baseEl(el);
    base.style.transition = "none";
    const activeBackground = getComputedStyle(base).backgroundColor;
    await dropdown.show();
    await waitUntil(() => menuOpen(el));
    expect(getComputedStyle(base).backgroundColor).to.equal(activeBackground);
    await dropdown.hide({ focusTrigger: false });
  });

  it("stays unset when the menu's lr-show is vetoed", async () => {
    const { el, dropdown } = await itemWithDropdown();
    el.addEventListener("lr-show", (event) => event.preventDefault(), { once: true });
    await dropdown.show();
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    expect(dropdown.open).to.equal(false);
    expect(menuOpen(el)).to.equal(false);
  });

  it("tracks an lr-context-menu opened from the actions slot", async () => {
    const el = await fixtureItem(html`<lr-conversation-item label="Session">
      <lr-context-menu slot="actions" label="Session actions">
        <button slot="trigger" type="button" aria-label="Session actions">⋯</button>
        <lr-menu-item value="rename">Rename</lr-menu-item>
      </lr-context-menu>
    </lr-conversation-item>`);
    const contextMenu = el.querySelector("lr-context-menu") as unknown as HTMLElement & {
      open: boolean;
      showAt(point: { x: number; y: number; contextElement?: Element }): void;
      hide(options?: { focusTrigger?: boolean }): Promise<void>;
    };
    const trigger = contextMenu.querySelector<HTMLElement>('[slot="trigger"]')!;
    const rect = trigger.getBoundingClientRect();
    contextMenu.showAt({ x: rect.left + 2, y: rect.bottom - 2, contextElement: trigger });
    await waitUntil(() => contextMenu.open && menuOpen(el), "the open context menu sets base-menu-open");
    await contextMenu.hide({ focusTrigger: false });
    await waitUntil(() => !menuOpen(el), "closing it clears base-menu-open");
  });

  it("ignores an overlay in another slot of the same row", async () => {
    // The overlay's lifecycle events reach the row's own listener here, so only the actions-slot
    // filter keeps this out of the menu-open state.
    const el = await fixtureItem(html`<lr-conversation-item label="Session">
      <lr-dropdown data-lr-theme-scope slot="meta" style="--lr-transition-fast:0ms">
        <button slot="trigger" type="button">Elsewhere</button>
        <lr-menu label="Elsewhere">
          <lr-menu-item value="x">X</lr-menu-item>
        </lr-menu>
      </lr-dropdown>
    </lr-conversation-item>`);
    const dropdown = el.querySelector("lr-dropdown") as unknown as HTMLElement & {
      open: boolean;
      show(): Promise<void>;
      hide(options?: { focusTrigger?: boolean }): Promise<void>;
    };
    let reachedRow = 0;
    el.addEventListener("lr-after-show", () => reachedRow++);
    await dropdown.show();
    await waitUntil(() => dropdown.open && reachedRow > 0, "the meta-slot dropdown opened");
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    await el.updateComplete;
    expect(menuOpen(el), "a meta-slot overlay does not set base-menu-open").to.equal(false);
    expect(baseEl(el).getAttribute("part")).to.equal("base");
    if (supportsCustomStateSelector()) {
      expect(el.matches(":state(menu-open)"), "nor the menu-open state").to.equal(false);
    }
    await dropdown.hide({ focusTrigger: false });
  });

  it("clears on disconnect and restores on reconnect while the menu stays open", async () => {
    const { el, dropdown } = await itemWithDropdown();
    await dropdown.show();
    await waitUntil(() => menuOpen(el));
    const parent = el.parentNode!;
    el.remove();
    await el.updateComplete;
    expect(menuOpen(el), "a detached row drops its transient menu-open state").to.equal(false);
    parent.appendChild(el);
    await waitUntil(
      () => !dropdown.open || menuOpen(el),
      "a row reconnected with its menu still open is menu-open again"
    );
    if (dropdown.open) await dropdown.hide({ focusTrigger: false });
    await waitUntil(() => !menuOpen(el));
  });

  it("is accessible while its actions menu is open", async () => {
    const { el, dropdown } = await itemWithDropdown();
    await dropdown.show();
    await waitUntil(() => menuOpen(el));
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
      'The conversation title labels the action; preview text and timestamp describe the conversation.',
    ));
    await dropdown.hide({ focusTrigger: false });
  });
});

it("resolves a host aria-describedby onto its button owner", async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <p id="host-hint">Help text</p>
    <lr-conversation-item aria-describedby="host-hint" label="A"></lr-conversation-item>
  </div>`);
  const host = wrapper.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>("lr-conversation-item")!;
  await host.updateComplete;
  const owner = () => host.shadowRoot!.querySelector<HTMLElement & { ariaDescribedByElements?: readonly Element[] | null }>('[part~="select-button"][role="button"]')!;
  const ids = (): string[] =>
    Reflect.has(owner(), "ariaDescribedByElements")
      ? Array.from(owner().ariaDescribedByElements ?? []).map((node) => node.id)
      : owner().getAttribute("aria-describedby")?.match(/\S+/g) ?? [];
  await waitUntil(() => ids().includes("host-hint"), "the host description reaches the role owner");
  host.removeAttribute("aria-describedby");
  await waitUntil(() => !ids().includes("host-hint"), "removing it clears the owner");
});

it("survives adoption into another document before its first render", async () => {
  const errors: unknown[] = [];
  const onError = (event: ErrorEvent) => { errors.push(event.error); event.preventDefault(); };
  window.addEventListener("error", onError);
  try {
    const item = document.createElement("lr-conversation-item") as LyraConversationItem;
    item.label = "Moved";
    const other = document.implementation.createHTMLDocument("other");
    expect(() => other.adoptNode(item)).to.not.throw();
    const frame = document.createElement("iframe");
    document.body.append(frame);
    try {
      const inFrame = document.createElement("lr-conversation-item") as LyraConversationItem;
      inFrame.setAttribute("aria-describedby", "missing");
      frame.contentDocument!.body.append(inFrame);
      await inFrame.updateComplete;
      expect(inFrame.shadowRoot!.querySelector('[part="select-button"]')).to.exist;
      document.body.append(item);
      await item.updateComplete;
      expect(selectButtonEl(item).textContent).to.include("Moved");
    } finally {
      frame.remove();
      item.remove();
    }
  } finally {
    window.removeEventListener("error", onError);
  }
  expect(errors.map(String)).to.deep.equal([]);
});

describe('review remediation', () => {
  it('drops a rename draft when the row is handed another conversation', async () => {
    const el = (await fixture(html`<lr-conversation-item conversation-id="a" label="Alpha"></lr-conversation-item>`)) as LyraConversationItem;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="rename-button"]')!.click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="label-input"]') != null).to.equal(true);
    el.conversationId = 'b';
    el.label = 'Beta';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="label-input"]') == null).to.equal(true);
  });

  it('does not select on a modified Enter/Space or a held key', async () => {
    const el = (await fixture(html`<lr-conversation-item conversation-id="a" label="Alpha"></lr-conversation-item>`)) as LyraConversationItem;
    let selects = 0;
    el.addEventListener('lr-select', () => selects++);
    const button = el.shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!;
    const press = (init: KeyboardEventInit): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init });
      button.dispatchEvent(event);
      return event;
    };
    expect(press({ ctrlKey: true }).defaultPrevented).to.equal(false);
    expect(press({ metaKey: true }).defaultPrevented).to.equal(false);
    expect(press({ repeat: true }).defaultPrevented).to.equal(false);
    expect(selects).to.equal(0);
    expect(press({}).defaultPrevented).to.equal(true);
    expect(selects).to.equal(1);
  });
});

it('leaves modified and composing rename keystrokes to the editor', async () => {
  const el = await fixture<LyraConversationItem>(html`<lr-conversation-item label="Original"></lr-conversation-item>`);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="rename-button"]')!.click();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="label-input"]')!;
  for (const [key, modifier] of [
    ['Enter', { ctrlKey: true }],
    ['Escape', { altKey: true }],
    ['Enter', { metaKey: true }],
    ['Enter', { isComposing: true }],
    ['Escape', { repeat: true }],
  ] as const) {
    const event = new KeyboardEvent('keydown', { key, ...modifier, bubbles: true, cancelable: true });
    input.dispatchEvent(event);
    await el.updateComplete;
    expect(event.defaultPrevented).to.equal(false);
    expect(!!el.shadowRoot!.querySelector('[part="label-input"]')).to.equal(true);
  }
});

it('uses the visible custom content as the native row name unless a host name is supplied', async () => {
  const el = await fixture<LyraConversationItem>(html`
    <lr-conversation-item label="Internal title">
      <span slot="content">Visible conversation</span>
    </lr-conversation-item>
  `);
  await waitUntil(() => !selectButtonEl(el).hasAttribute('aria-label'));
  const slot = selectButtonEl(el).querySelector<HTMLSlotElement>('slot[name="content"]')!;
  expect(slot.assignedElements().map((node) => node.textContent)).to.deep.equal(['Visible conversation']);
  el.setAttribute('aria-label', 'Custom conversation');
  await el.updateComplete;
  expect(selectButtonEl(el).getAttribute('aria-label')).to.equal('Custom conversation');
  el.setAttribute('aria-label', '   ');
  await el.updateComplete;
  expect(selectButtonEl(el).hasAttribute('aria-label')).to.equal(false);
});

it('restores the native autocorrect default when an explicit on hint is removed', async () => {
  const el = await fixture<LyraConversationItem>(html`
    <lr-conversation-item label="Draft" autocorrect="on"></lr-conversation-item>
  `);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="rename-button"]')!.click();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="label-input"]')!;
  expect(input.getAttribute('autocorrect')).to.equal('on');
  el.removeAttribute('autocorrect');
  await el.updateComplete;
  expect(input.hasAttribute('autocorrect')).to.equal(false);
});

it('applies the shared icon action border to its buttons', async () => {
  const el = await fixture<LyraConversationItem>(html`
    <lr-conversation-item  style="--lr-icon-button-size: 43px; --lr-icon-button-border: 3px dashed rgb(12, 34, 56)"></lr-conversation-item>
  `);
  for (const part of ['rename-button']) {
    const button = el.shadowRoot!.querySelector(`[part="${part}"]`)!;
    const style = getComputedStyle(button);
    expect([style.minInlineSize, style.minBlockSize]).to.deep.equal(['43px', '43px']);
    expect([style.borderTopWidth, style.borderTopStyle, style.borderTopColor]).to.deep.equal(['3px', 'dashed', 'rgb(12, 34, 56)']);
  }
});

it('disables selecting and renaming the row, including an edit already in progress', async () => {
  const el = await fixture<LyraConversationItem>(html`<lr-conversation-item label="Original"></lr-conversation-item>`);
  const row = el.shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!;
  const rename = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="rename-button"]')!;
  const events: string[] = [];
  for (const event of ['lr-select', 'lr-rename']) el.addEventListener(event, () => { events.push(event); });
  rename().click();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('input')!;
  input.value = 'Edited';
  input.dispatchEvent(new Event('input'));
  el.disabled = true;
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  await el.updateComplete;
  expect(row.getAttribute('aria-disabled')).to.equal('true');
  expect(row.tabIndex).to.equal(-1);
  expect(rename().disabled).to.equal(true);
  row.click();
  row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  rename().dispatchEvent(new MouseEvent('click'));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('input') === null).to.equal(true);
  el.disabled = false;
  await el.updateComplete;
  row.click();
  expect(events).to.deep.equal(['lr-select']);
  rename().click();
  await el.updateComplete;
  el.disabled = true;
  await el.updateComplete;
  expect(rename().disabled).to.equal(true);
});

it('uses the component hover token on its action surface', async () => {
  const el = await fixture(html`<lr-conversation-item  style="--lr-conversation-item-hover-bg: rgb(11, 22, 33)"></lr-conversation-item>`);
  const target = el.shadowRoot!.querySelector('[part~="base"]')!;
  try {
    await hoverUntilMatched(target, 'action surface hover');
    await waitUntil(() => getComputedStyle(target).backgroundColor === 'rgb(11, 22, 33)');
  } finally {
    await resetMouse();
  }
});

it('paints the pressed row from the component pressed token', async () => {
  const el = await fixture(html`<lr-conversation-item data-lr-theme-scope label="Row" style="--lr-conversation-item-pressed-bg: rgb(44, 55, 66); --lr-transition-fast: 0s"></lr-conversation-item>`);
  const target = el.shadowRoot!.querySelector('[part~="base"]')!;
  try {
    await hoverUntilMatched(target, 'row hover');
    await sendMouse({ type: 'down' });
    await waitUntil(() => getComputedStyle(target).backgroundColor === 'rgb(44, 55, 66)', 'the pressed row never took the pressed token');
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});

it('marks the open row and its indicator under forced colors', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-conversation-item active label="Open"></lr-conversation-item>
    <lr-conversation-item label="Other"></lr-conversation-item>
  </div>`);
  const [open, other] = [...wrapper.querySelectorAll('lr-conversation-item')].map(
    (item) => item.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!,
  );
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    await waitUntil(() => getComputedStyle(open!).backgroundColor !== getComputedStyle(other!).backgroundColor,
      'the open row eases into a system fill');
    expect(getComputedStyle(open!).outlineStyle).to.equal('solid');
    const bar = (open!.getRootNode() as ShadowRoot).querySelector<HTMLElement>('[part="active-indicator"]');
    expect(bar !== null, 'the open row renders its indicator').to.equal(true);
    await waitUntil(() => getComputedStyle(bar!).backgroundColor !== getComputedStyle(open!).backgroundColor,
      'the indicator contrasts with the open row');
  } finally {
    await setForcedColors('none');
  }
});

it('forwards host focus() and blur() to the selectable row, including before the first render', async () => {
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-conversation-item') as LyraConversationItem;
  el.label = 'Trip plan';
  host.append(el);
  el.focus();
  await el.updateComplete;
  await Promise.resolve();
  const row = el.shadowRoot!.querySelector('[part="select-button"]');
  expect(el.shadowRoot!.activeElement === row, 'row focused').to.be.true;
  el.blur();
  expect(el.shadowRoot!.activeElement === null, 'blurred').to.be.true;
});

it('falls back to the default timestamp when formatTimestamp throws, is non-callable, or returns nullish', async () => {
  const ts = new Date('2024-03-01T10:30:00Z');
  const el = await fixtureItem(html`<lr-conversation-item label="Thread" .timestamp=${ts}></lr-conversation-item>`);
  const expected = el.shadowRoot!.querySelector('[part="timestamp"]')!.textContent;
  expect((expected ?? '').trim().length).to.be.greaterThan(0);

  el.formatTimestamp = () => { throw new Error('boom'); };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="timestamp"]')!.textContent).to.equal(expected);

  el.formatTimestamp = () => undefined as unknown as string;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="timestamp"]')!.textContent).to.equal(expected);

  el.formatTimestamp = 'bad' as unknown as (date: Date) => string;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="timestamp"]')!.textContent).to.equal(expected);
});

it('does not emit lr-rename if withoutRename flips true synchronously before a rename commits', async () => {
  const el = await fixtureItem(html`<lr-conversation-item conversation-id="c1" label="Old"></lr-conversation-item>`);
  const renamed: unknown[] = [];
  el.addEventListener('lr-rename', (e) => renamed.push(e.detail));

  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="rename-button"]')!.click();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="label-input"]')!;
  input.value = 'New';
  input.dispatchEvent(new Event('input', { bubbles: true }));

  el.withoutRename = true;
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await el.updateComplete;
  expect(renamed).to.deep.equal([]);
});

it('suppresses active-row press and secondary-text hover feedback when disabled', async () => {
  const el = await fixtureItem(html`
    <lr-conversation-item
      active
      disabled
      label="Disabled active"
      excerpt="Snippet"
      .timestamp=${new Date()}
      style="--lr-conversation-item-active-bg: rgb(15, 25, 35)"
    ></lr-conversation-item>
  `);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  const excerpt = el.shadowRoot!.querySelector<HTMLElement>('[part="excerpt"]')!;
  const timestamp = el.shadowRoot!.querySelector<HTMLElement>('[part="timestamp"]')!;
  const restingBg = getComputedStyle(base).backgroundColor;

  const plainDisabled = await fixtureItem(html`
    <lr-conversation-item
      disabled
      label="Disabled plain"
      excerpt="Snippet"
      .timestamp=${new Date()}
    ></lr-conversation-item>
  `);
  const plainExcerpt = plainDisabled.shadowRoot!.querySelector<HTMLElement>('[part="excerpt"]')!;
  const plainTimestamp = plainDisabled.shadowRoot!.querySelector<HTMLElement>('[part="timestamp"]')!;
  const restingExcerptColor = getComputedStyle(plainExcerpt).color;
  const restingTimestampColor = getComputedStyle(plainTimestamp).color;

  try {
    await hoverUntilMatched(base, 'disabled active row hover');
    await sendMouse({ type: 'down' });
    await settlePointer();
    expect(getComputedStyle(base).backgroundColor).to.equal(restingBg);
    await sendMouse({ type: 'up' });

    await hoverUntilMatched(plainDisabled, 'disabled plain row hover');
    await settlePointer();
    expect(getComputedStyle(plainExcerpt).color).to.equal(restingExcerptColor);
    expect(getComputedStyle(plainTimestamp).color).to.equal(restingTimestampColor);
    expect(getComputedStyle(excerpt).color).to.not.equal('');
    expect(getComputedStyle(timestamp).color).to.not.equal('');
  } finally {
    await resetMouse();
  }
});

it('honors --lr-conversation-item-align: center on the timestamp', async () => {
  const el = await fixtureItem(html`
    <lr-conversation-item
      label="Single line"
      .timestamp=${new Date()}
      style="--lr-conversation-item-align: center"
    >
      <span slot="start" style="display:block; block-size: 40px; inline-size: 20px"></span>
    </lr-conversation-item>
  `);
  const rowRect = el.shadowRoot!.querySelector('[part="select-button"]')!.getBoundingClientRect();
  const timeRect = el.shadowRoot!.querySelector('[part="timestamp"]')!.getBoundingClientRect();
  expect(timeRect.top + timeRect.height / 2).to.be.closeTo(rowRect.top + rowRect.height / 2, 2);
});

it('blocks click(), focus(), and pointer focus when disabled, and blurs the row when disabled while focused', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <button id="other" type="button">Other</button>
      <lr-conversation-item disabled conversation-id="c1" label="Locked"></lr-conversation-item>
    </div>
  `);
  const other = wrapper.querySelector<HTMLButtonElement>('#other')!;
  const el = wrapper.querySelector<LyraConversationItem>('lr-conversation-item')!;
  const row = selectButtonEl(el);
  let selects = 0;
  el.addEventListener('lr-select', () => { selects += 1; });

  expect(row.hasAttribute('tabindex')).to.equal(false);
  expect(row.tabIndex).to.equal(-1);
  expect(row.getAttribute('aria-disabled')).to.equal('true');

  other.focus();
  el.focus();
  row.focus();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  expect(document.activeElement === other).to.equal(true);

  const nativeClicks: string[] = [];
  const onHostClick = (): void => { nativeClicks.push('host'); };
  const onAncestorClick = (): void => { nativeClicks.push('ancestor'); };
  el.addEventListener('click', onHostClick);
  wrapper.addEventListener('click', onAncestorClick);
  el.click();
  expect(selects).to.equal(0);
  expect(nativeClicks, 'a disabled host dispatches no native click').to.deep.equal([]);
  el.disabled = false;
  await el.updateComplete;
  el.click();
  expect(nativeClicks, 'the same listeners see an enabled click').to.deep.equal(['host', 'ancestor']);
  expect(selects).to.equal(1);
  el.removeEventListener('click', onHostClick);
  wrapper.removeEventListener('click', onAncestorClick);
  el.disabled = true;
  await el.updateComplete;
  selects = 0;

  try {
    await hoverUntilMatched(row, 'disabled row hover');
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'up' });
    await settlePointer();
    expect(selects).to.equal(0);
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  } finally {
    await resetMouse();
  }

  // Pre-first-render focus() must not schedule deferred focus while disabled.
  const preRender = document.createElement('lr-conversation-item') as LyraConversationItem;
  preRender.disabled = true;
  preRender.label = 'Pre-render disabled';
  wrapper.append(preRender);
  preRender.focus();
  await preRender.updateComplete;
  await Promise.resolve();
  expect(preRender.shadowRoot!.activeElement === null).to.equal(true);
  preRender.remove();

  // Disabling a currently focused row blurs it immediately.
  el.disabled = false;
  await el.updateComplete;
  el.focus();
  expect(el.shadowRoot!.activeElement === row).to.equal(true);
  el.disabled = true;
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  expect(row.hasAttribute('tabindex')).to.equal(false);
  expect(row.tabIndex).to.equal(-1);

  // Disabling inside an lr-rename listener prevents restoreOptionFocus() from focusing the disabled row.
  el.disabled = false;
  await el.updateComplete;
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="rename-button"]')!.click();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="label-input"]')!;
  input.value = 'Renamed';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  el.addEventListener('lr-rename', () => { el.disabled = true; }, { once: true });
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await el.updateComplete;
  await Promise.resolve();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  await expect(el).to.be.accessible();
});

it('stops repeated navigation and editing keys from propagating out of the rename input', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <lr-conversation-item label="Draft"></lr-conversation-item>
    </div>
  `);
  const el = wrapper.querySelector<LyraConversationItem>('lr-conversation-item')!;
  const leaked: string[] = [];
  wrapper.addEventListener('keydown', (event) => {
    leaked.push(event.key);
  });

  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="rename-button"]')!.click();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="label-input"]')!;
  input.focus();

  for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', 'Escape']) {
    const event = new KeyboardEvent('keydown', {
      key,
      repeat: true,
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    input.dispatchEvent(event);
    expect(event.defaultPrevented, `repeated ${key} should not prevent default`).to.equal(false);
  }
  await el.updateComplete;
  expect(leaked).to.deep.equal([]);
  expect(el.shadowRoot!.querySelector('[part="label-input"]') !== null).to.equal(true);
});
