import { expectLabelInName, reviewComponentLabels } from '../../../../test/reviewed-labels.js';
import { accessibleName } from '../../../../test/accessible-name.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import '../../lr-conversation-item.js';
import type { LyraConversationItem } from '../../lr-conversation-item.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { renameCorrelation, selectButtonEl, fixtureItem } from '../../../../test/conversation-item-fixtures.js';

void renameCorrelation;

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
