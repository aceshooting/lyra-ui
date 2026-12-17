import { expectLabelInName, reviewComponentLabels } from '../../../../test/reviewed-labels.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-conversation-item.js';
import type { LyraConversationItem } from '../../lr-conversation-item.js';
import { alignmentKeyword } from '../../../../test/computed-alignment.js';
import { renameCorrelation, fixtureItem } from '../../../../test/conversation-item-fixtures.js';

void renameCorrelation;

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
