import { expectLabelInName, reviewComponentLabels } from '../../../../test/reviewed-labels.js';
import { accessibleName } from '../../../../test/accessible-name.js';
import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-thread-list.js';
import '../../lr-chip.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import '../../lr-dropdown.js';
import type { LyraThreadList } from '../../lr-thread-list.js';
import { renderedItems, renderedThreadIds, dataRows, dataRow, now, threads } from '../../../../test/thread-list-fixtures.js';

function renderedGroupLabels(el: LyraThreadList): string[] {
  return renderedItems(el).flatMap((item) =>
    item.kind === "group" ? [item.label] : []
  );
}

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('tr-u-nu-arab', [
  'threadListLabel',
  'searchThreads',
  'rename',
  'clear',
]);

it("is accessible in both modes", async () => {
  const dataMode = (await fixture(
    html`<lr-thread-list
      style="block-size:400px"
      searchable
      .threads=${threads}
      .rowActions=${["pin", "archive", "delete"]}
    ></lr-thread-list>`
  )) as LyraThreadList;
  await dataMode.updateComplete;
  await expect(dataMode).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  await expectLabelInName(dataMode, reviewComponentLabels(
    dataMode, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
    'The conversation title labels the action; preview text and timestamp describe the conversation.',
  ));

  const slottedMode = (await fixture(
    html`<lr-thread-list
      ><lr-conversation-item label="Row"></lr-conversation-item
    ></lr-thread-list>`
  )) as LyraThreadList;
  await expect(slottedMode).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  await expectLabelInName(slottedMode, reviewComponentLabels(
    slottedMode, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
    'The conversation title labels the action; preview text and timestamp describe the conversation.',
  ));
});

it("renders first-class start, meta, and row-content hooks inside virtualized rows", async () => {
  const el = (await fixture(
    html`<lr-thread-list
      grouping="none"
      .threads=${threads.slice(0, 1)}
      .renderStart=${() => html`<span data-testid="start">Purpose</span>`}
      .renderMeta=${() => html`<span data-testid="meta">3 sources</span>`}
      .renderRowContent=${() =>
        html`<strong data-testid="content">Custom row body</strong>`}
    ></lr-thread-list>`
  )) as LyraThreadList;
  await el.updateComplete;
  await nextFrame();
    const row = dataRows(el)[0]!;
  expect(row.querySelector('[slot="start"] [data-testid="start"]')).to.exist;
  expect(row.querySelector('[slot="meta"] [data-testid="meta"]')).to.exist;
  expect(row.querySelector('[slot="content"] [data-testid="content"]')).to
    .exist;
  expect(row.shadowRoot!.querySelector('[part="label"]') == null).to.be.true;
});

it("makes injected row-content hooks noninteractive inside the selectable region", async () => {
  const el = (await fixture(html`
    <lr-thread-list
      grouping="none"
      .threads=${threads.slice(0, 1)}
      .renderStart=${() => html`<button type="button">Nested action</button>`}
    ></lr-thread-list>
  `)) as LyraThreadList;
  await nextFrame();
  const row = dataRows(el)[0]!;
  const wrapper = row.querySelector('[slot="start"]') as HTMLElement;
  const nested = wrapper.querySelector("button")!;
  expect(wrapper.inert).to.be.true;
  nested.focus();
  expect(row.querySelector(":focus")?.localName).to.not.equal("button");
});

it("renders a renderExcerpt hook into the row item's excerpt slot, winning over the excerpt property", async () => {
  const el = (await fixture(
    html`<lr-thread-list
      grouping="none"
      .threads=${[{ id: "t1", title: "Thread 1", excerpt: "plain excerpt" }]}
      .renderExcerpt=${() =>
        html`<mark data-testid="excerpt">rich <b>match</b></mark>`}
    ></lr-thread-list>`
  )) as LyraThreadList;
  await el.updateComplete;
  await nextFrame();
    const row = dataRows(el)[0]!;
  const slotted = row.querySelector('[slot="excerpt"] [data-testid="excerpt"]');
  expect(slotted != null).to.equal(true);
  expect(slotted!.textContent).to.contain("rich");

  await row.updateComplete;
  const excerptPart = row.shadowRoot!.querySelector(
    '[part="excerpt"]'
  ) as HTMLElement;
  // Slotted content wins over the plain-string `excerpt` property per lr-conversation-item's own
  // slot doc -- the plain "plain excerpt" text must not be what's rendered.
  expect(excerptPart.textContent).to.not.contain("plain excerpt");
});

it("gives renderExcerpt marks token-driven default highlight styling", async () => {
  const el = (await fixture(
    html`<lr-thread-list
      grouping="none"
      .threads=${[{ id: "t1", title: "Thread 1", excerpt: "plain excerpt" }]}
      .renderExcerpt=${() => html`
        <span
          data-testid="highlight-reference"
          style="
            background:var(--lr-color-warning-quiet);
            color:inherit;
            border-radius:var(--lr-radius-xs);
            padding:0;
          "
        ></span>
        <mark data-testid="highlight">match</mark>
      `}
    ></lr-thread-list>`
  )) as LyraThreadList;
  await el.updateComplete;
  await nextFrame();
    const row = dataRows(el)[0]!;
  const mark = row.querySelector<HTMLElement>('[data-testid="highlight"]')!;
  const reference = row.querySelector<HTMLElement>(
    '[data-testid="highlight-reference"]'
  )!;
  const actual = getComputedStyle(mark);
  const expected = getComputedStyle(reference);

  expect(actual.backgroundColor).to.equal(expected.backgroundColor);
  expect(actual.color).to.equal(expected.color);
  expect(actual.borderRadius).to.equal(expected.borderRadius);
  expect(actual.paddingTop).to.equal(expected.paddingTop);
  expect(actual.paddingRight).to.equal(expected.paddingRight);
});

it("themes renderExcerpt marks through component-scoped custom properties", async () => {
  const el = (await fixture(
    html`<lr-thread-list
      grouping="none"
      style="
        --lr-thread-list-excerpt-highlight-bg:rgb(1, 2, 3);
        --lr-thread-list-excerpt-highlight-color:rgb(4, 5, 6);
        --lr-thread-list-excerpt-highlight-radius:7px;
        --lr-thread-list-excerpt-highlight-padding:3px 5px;
      "
      .threads=${[{ id: "t1", title: "Thread 1", excerpt: "plain excerpt" }]}
      .renderExcerpt=${() => html`<mark data-testid="highlight">match</mark>`}
    ></lr-thread-list>`
  )) as LyraThreadList;
  await el.updateComplete;
  await nextFrame();
    const mark = dataRows(el)[0]!.querySelector<HTMLElement>(
    '[data-testid="highlight"]'
  )!;
  const computed = getComputedStyle(mark);

  expect(computed.backgroundColor).to.equal("rgb(1, 2, 3)");
  expect(computed.color).to.equal("rgb(4, 5, 6)");
  expect(computed.borderRadius).to.equal("7px");
  expect(computed.paddingTop).to.equal("3px");
  expect(computed.paddingRight).to.equal("5px");
});

it("ignores retired excerpt tokens and themes rendered marks through the canonical names", async () => {
  const el = (await fixture(
    html`<div>
      <lr-thread-list
        grouping="none"
        style="
          --lr-thread-list-excerpt-highlight-background:rgb(1, 2, 3);
          --lr-thread-list-excerpt-highlight-foreground:rgb(4, 5, 6);
        "
        .threads=${[{ id: "t1", title: "Thread 1", excerpt: "plain excerpt" }]}
        .renderExcerpt=${() => html`<mark data-testid="highlight">match</mark>`}
      ></lr-thread-list>
      <lr-thread-list
        grouping="none"
        style="
          --lr-thread-list-excerpt-highlight-background:rgb(1, 2, 3);
          --lr-thread-list-excerpt-highlight-foreground:rgb(4, 5, 6);
          --lr-thread-list-excerpt-highlight-bg:rgb(7, 8, 9);
          --lr-thread-list-excerpt-highlight-color:rgb(10, 11, 12);
        "
        .threads=${[{ id: "t1", title: "Thread 1", excerpt: "plain excerpt" }]}
        .renderExcerpt=${() => html`<mark data-testid="highlight">match</mark>`}
      ></lr-thread-list>
    </div>`
  )) as HTMLElement;
  const [alias, both] = [...el.querySelectorAll("lr-thread-list")] as LyraThreadList[];
  for (const list of [alias!, both!]) {
    await list.updateComplete;
  }
  await nextFrame();
  const markOf = (list: LyraThreadList) =>
    dataRows(list)[0]!.querySelector<HTMLElement>('[data-testid="highlight"]')!;
  expect(getComputedStyle(markOf(alias!)).backgroundColor).to.not.equal("rgb(1, 2, 3)");
  expect(getComputedStyle(markOf(alias!)).color).to.not.equal("rgb(4, 5, 6)");
  expect(getComputedStyle(markOf(both!)).backgroundColor).to.equal("rgb(7, 8, 9)");
  expect(getComputedStyle(markOf(both!)).color).to.equal("rgb(10, 11, 12)");
});

it("does not apply excerpt-highlight hooks to marks outside renderExcerpt", async () => {
  const el = (await fixture(
    html`<lr-thread-list
      grouping="none"
      style="
        --lr-thread-list-excerpt-highlight-bg:rgb(1, 2, 3);
        --lr-thread-list-excerpt-highlight-radius:7px;
      "
      .threads=${[{ id: "t1", title: "Thread 1", excerpt: "plain excerpt" }]}
      .renderRowContent=${() =>
        html`<mark data-testid="content-mark">content</mark>`}
    ></lr-thread-list>`
  )) as LyraThreadList;
  await el.updateComplete;
  await nextFrame();
    const mark = dataRows(el)[0]!.querySelector<HTMLElement>(
    '[data-testid="content-mark"]'
  )!;
  const computed = getComputedStyle(mark);

  expect(computed.backgroundColor).to.not.equal("rgb(1, 2, 3)");
  expect(computed.borderRadius).to.not.equal("7px");
});

it("leaves rendering unchanged when renderExcerpt is unset", async () => {
  const el = (await fixture(
    html`<lr-thread-list
      grouping="none"
      .threads=${[{ id: "t1", title: "Thread 1", excerpt: "plain excerpt" }]}
    ></lr-thread-list>`
  )) as LyraThreadList;
  await el.updateComplete;
  await nextFrame();
    const row = dataRows(el)[0]!;
  expect(row.querySelector('[slot="excerpt"]') == null).to.be.true;
  await row.updateComplete;
  expect(
    row.shadowRoot!.querySelector('[part="excerpt"]')!.textContent
  ).to.contain("plain excerpt");
});

it("exports the real viewport and hook wrappers as externally styleable parts", async () => {
  const wrapper = await fixture(html`
    <div>
      <style>
        lr-thread-list::part(viewport) {
          scrollbar-gutter: stable;
        }
        lr-thread-list::part(row-start) {
          color: rgb(12, 34, 56);
        }
      </style>
      <lr-thread-list
        data-lr-theme-scope
        style="block-size:400px; --lr-theme-color-brand-fill-loud: rgb(21, 43, 65)"
        grouping="none"
        .threads=${threads.slice(0, 1)}
        .renderStart=${() => html`<lr-chip variant="brand">Purpose</lr-chip>`}
        .renderMeta=${() => html`<span>Meta</span>`}
        .renderRowContent=${() => html`<span>Content</span>`}
        .renderActions=${() => html`<button type="button">Action</button>`}
      ></lr-thread-list>
    </div>
  `);
  const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
  await el.updateComplete;
  await nextFrame();
  const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
  const viewport = list.shadowRoot!.querySelector(
    '[part="base"]'
  ) as HTMLElement;
  const leading = list.shadowRoot!.querySelector(
    '[part~="row-start"]'
  ) as HTMLElement;
  const chipBase = leading
    .querySelector("lr-chip")!
    .shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  expect(getComputedStyle(viewport).scrollbarGutter).to.equal("stable");
  expect(getComputedStyle(leading).color).to.equal("rgb(12, 34, 56)");
  expect(getComputedStyle(chipBase).color).to.equal("rgb(21, 43, 65)");
  expect(list.getAttribute("exportparts")).to.contain("row-meta:row-meta");
  expect(list.getAttribute("exportparts")).to.contain(
    "row-content:row-content"
  );
  expect(list.getAttribute("exportparts")).to.contain(
    "row-actions:row-actions"
  );
  expect(list.getAttribute("exportparts")).to.contain(
    "row-excerpt:row-excerpt"
  );
  expect(list.getAttribute("exportparts")).to.contain(
    "row-item-active-indicator:row-item-active-indicator"
  );
});

it("centers row-start/row-actions on a flex line instead of the default inline text baseline", async () => {
  // row-start/row-actions are plain <span>s (see thread-list.class.ts), which default to
  // display: inline -- an ordinary text baseline box that adds descender strut height above
  // and below slotted adornment content instead of vertically centering it. Regression test
  // for the reported defect: without an explicit flex layout, a renderStart/renderActions
  // control sits off-center in the row.
  const el = (await fixture(html`
    <lr-thread-list
      style="block-size:400px"
      grouping="none"
      .threads=${threads.slice(0, 1)}
      .renderStart=${() => html`<lr-chip variant="brand">Purpose</lr-chip>`}
      .renderActions=${() => html`<button type="button">Action</button>`}
    ></lr-thread-list>
  `)) as LyraThreadList;
  await el.updateComplete;
  await nextFrame();
  const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
  const start = list.shadowRoot!.querySelector(
    '[part~="row-start"]'
  ) as HTMLElement;
  const actions = list.shadowRoot!.querySelector(
    '[part~="row-actions"]'
  ) as HTMLElement;

  for (const part of [start, actions]) {
    const computed = getComputedStyle(part);
    // Both parts are themselves flex items of the row, so the specified inline-flex
    // blockifies to a computed "flex" (CSS Display: an inline-level box that is itself a
    // flex item computes to its block-level equivalent) -- either establishes the flex
    // formatting context the fix relies on.
    expect(["flex", "inline-flex"]).to.include(computed.display);
    expect(computed.alignItems).to.equal("center");
  }
});

it("provides date-group context to the unified string label callback", async () => {
  const el = (await fixture(
    html`<lr-thread-list
      .threads=${threads}
      .getGroupLabel=${({ id, date }: { id: string; date?: Date }) =>
        `custom:${id}:${date?.getFullYear() ?? ""}`}
    ></lr-thread-list>`
  )) as LyraThreadList;
  await el.updateComplete;
  await nextFrame();
  const groups = el
    .shadowRoot!.querySelector("lr-virtual-list")!
    .shadowRoot!.querySelectorAll('[part~="group-label"]');
  expect(
    [...groups].some((group) => group.textContent?.includes("custom:today"))
  ).to.be.true;
});

it("provides the first day of an older month to date-group label callbacks", async () => {
  const old = new Date(now.getFullYear(), now.getMonth() - 3, 12);
  const contexts: Array<{ id: string; date?: Date }> = [];
  const el = await fixture<LyraThreadList>(html`
    <lr-thread-list
      .threads=${[{ id: 'old', title: 'Older thread', timestamp: old }]}
      .getGroupLabel=${(context: { id: string; date?: Date }) => {
        contexts.push(context);
        return context.id;
      }}
    ></lr-thread-list>
  `);
  await el.updateComplete;
  const month = contexts.find((context) => context.id.startsWith('month:'));
  expect(month?.date?.getDate()).to.equal(1);
  expect(month?.date?.getMonth()).to.equal(old.getMonth());
});

it("resets the native search-cancel glyph on the search field", async () => {
  if (!CSS.supports("selector(input::-webkit-search-cancel-button)")) return;
  const el = (await fixture(
    html`<lr-thread-list
      style="inline-size: 320px"
      searchable
      .threads=${threads}
    ></lr-thread-list>`
  )) as LyraThreadList;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>(
    '[part="search-input"]'
  )!;
  const nativeDecoration = document.createElement("style");
  nativeDecoration.textContent = `
    [part='search-input']::-webkit-search-cancel-button {
      appearance: auto !important;
      -webkit-appearance: searchfield-cancel-button !important;
      display: block !important;
      opacity: 1 !important;
      pointer-events: auto !important;
    }
  `;
  el.shadowRoot!.append(nativeDecoration);
  input.focus();
  try {
    let cancelPosition: [number, number] | undefined;
    for (let offset = 2; offset <= 48; offset += 2) {
      input.value = "clear me";
      input.dispatchEvent(new InputEvent("input", { bubbles: true }));
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve())
      );
      // Captured fresh each iteration (not once, up front): the sibling `[part='clear-button']`
      // this component now renders once the field is non-empty shrinks the input's own box, so a
      // rect taken before that button ever mounted would place candidates past the input's real
      // right edge -- inside the *new* button's box instead of the native glyph's zone the input
      // itself paints. Re-measuring keeps every candidate inside the input, which is the surface
      // under test here.
      const rect = input.getBoundingClientRect();
      const candidate: [number, number] = [
        Math.round(rect.right - offset),
        Math.round(rect.top + rect.height / 2),
      ];
      await sendMouse({ type: "click", position: candidate });
      if (input.value === "") {
        cancelPosition = candidate;
        break;
      }
    }
    expect(
      cancelPosition !== undefined,
      "positive control exposes the native clear action"
    ).to.equal(true);

    nativeDecoration.remove();
    input.value = "keep me";
    input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
    await sendMouse({ type: "click", position: cancelPosition! });
    expect(
      input.value,
      "component styling removes the native clear action"
    ).to.equal("keep me");
  } finally {
    await resetMouse();
  }
});

it('uses size m by default and forwards explicit size tiers to data rows', async () => {
  const el = await fixture<LyraThreadList>(html`<lr-thread-list style="block-size:400px" .threads=${threads}></lr-thread-list>`);
  expect(el.size).to.equal('m');
  el.size = 'l';
  await el.updateComplete;
  await nextFrame();
  const rows = dataRows(el);
  expect(rows.length).to.be.greaterThan(0);
  expect(rows.map(row => row.size)).to.deep.equal(rows.map(() => 'l'));
});

it('keeps its projected rows on same-source rebinds and refreshes when a new collection is assigned', async () => {
  const source = [{ id: 'stable', title: 'Original' }];
  const el = await fixture<LyraThreadList>(html`<lr-thread-list grouping="none" style="block-size:400px" .threads=${source}></lr-thread-list>`);
  await nextFrame();
  const snapshot = el.threads;
  const items = renderedItems(el);
  source[0]!.title = 'Updated';
  el.threads = source;
  await el.updateComplete;
  expect(el.threads === snapshot).to.equal(true);
  expect(renderedItems(el) === items).to.equal(true);
  el.threads = [...source];
  await el.updateComplete;
  await nextFrame();
  expect(el.threads === snapshot).to.equal(false);
  expect(dataRows(el)[0]!.label).to.equal('Updated');
});

it("resolves a host aria-describedby onto its region owner", async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <p id="host-hint">Help text</p>
    <lr-thread-list aria-describedby="host-hint"></lr-thread-list>
  </div>`);
  const host = wrapper.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>("lr-thread-list")!;
  await host.updateComplete;
  const owner = () => host.shadowRoot!.querySelector<HTMLElement & { ariaDescribedByElements?: readonly Element[] | null }>('[part="base"][role="region"]')!;
  const ids = (): string[] =>
    Reflect.has(owner(), "ariaDescribedByElements")
      ? Array.from(owner().ariaDescribedByElements ?? []).map((node) => node.id)
      : owner().getAttribute("aria-describedby")?.match(/\S+/g) ?? [];
  await waitUntil(() => ids().includes("host-hint"), "the host description reaches the role owner");
  host.removeAttribute("aria-describedby");
  await waitUntil(() => !ids().includes("host-hint"), "removing it clears the owner");
});

it('identifies the thread in every localized row action name', async () => {
  const el = await fixture<LyraThreadList>(html`
    <lr-thread-list grouping="none" with-archived style="block-size:400px"
      .threads=${[
        { id: 'a', title: 'Planning' },
        { id: 'b', title: 'Review', pinned: true, archived: true },
        { id: 'untitled', title: ' ' },
      ]}
      .rowActions=${['pin', 'archive', 'delete']}
      .strings=${{ conversationActionWithTitle: '{title} / {action}', pinConversation: 'Pin it' }}
    ></lr-thread-list>
  `);
  const labels = (id: string) => Array.from(dataRow(el, id).querySelectorAll('[part="row-action"]'),
    (action) => action.getAttribute('aria-label'));
  await waitUntil(() => renderedThreadIds(el).length === 3);
  expect(labels('untitled')[0]).to.equal('untitled / Pin it');
  expect(labels('a')).to.deep.equal(['Planning / Pin it', 'Planning / Archive conversation', 'Planning / Delete conversation']);
  expect(labels('b')).to.deep.equal(['Review / Unpin conversation', 'Review / Unarchive conversation', 'Review / Delete conversation']);
});

it('skips a slotted conversation row inside a hidden wrapper during arrow navigation', async () => {
  const el = await fixture<LyraThreadList>(html`
    <lr-thread-list>
      <lr-conversation-item label="First"></lr-conversation-item>
      <div hidden><lr-conversation-item label="Hidden"></lr-conversation-item></div>
      <lr-conversation-item label="Last"></lr-conversation-item>
    </lr-thread-list>
  `);
  const rows = el.querySelectorAll('lr-conversation-item');
  const first = rows[0]!.shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!;
  await focusByKeyboard(first);
  first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
  expect(rows[2]!.shadowRoot!.activeElement?.getAttribute('part')).to.equal('select-button');
});

it('applies the shared icon action border to its buttons', async () => {
  const el = await fixture<LyraThreadList>(html`
    <lr-thread-list searchable style="--lr-icon-button-size: 43px; --lr-icon-button-border: 3px dashed rgb(12, 34, 56)"></lr-thread-list>
  `);
  const input = el.shadowRoot!.querySelector('input')!;
  input.value = 'query';
  input.dispatchEvent(new Event('input'));
  await el.updateComplete;
  for (const part of ['clear-button']) {
    const button = el.shadowRoot!.querySelector(`[part="${part}"]`)!;
    const style = getComputedStyle(button);
    expect([style.minInlineSize, style.minBlockSize]).to.deep.equal(['43px', '43px']);
    expect([style.borderTopWidth, style.borderTopStyle, style.borderTopColor]).to.deep.equal(['3px', 'dashed', 'rgb(12, 34, 56)']);
  }
});

it('contains group label and adornment failures independently for each group', async () => {
  const el = await fixture<LyraThreadList>(html`<lr-thread-list style="block-size:400px" grouping="custom"></lr-thread-list>`);
  el.threads = ['a', 'b', 'c'].map(id => ({ id, title: id }));
  el.groupBy = thread => thread.id;
  el.getGroupLabel = ({ id }) => {
    if (id === 'a') throw new Error('unavailable label');
    return id === 'b' ? '  ' : 'Third group';
  };
  el.renderGroupAdornment = ({ id }) => {
    if (id === 'b') throw new Error('unavailable adornment');
    return html`<span>${id}</span>`;
  };
  await el.updateComplete;
  await nextFrame();
  expect(renderedGroupLabels(el)).to.deep.equal(['a', 'b', 'Third group']);
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  expect([...list.shadowRoot!.querySelectorAll('[part~="group-adornment"]')].map(node => node.textContent?.trim())).to.deep.equal(['a', 'c']);
  expect(renderedThreadIds(el)).to.deep.equal(['a', 'b', 'c']);
});

it('allows the exposed group icon transform to override the expanded and RTL collapsed defaults', async () => {
  const wrapper = await fixture(html`<div><style>.themed-list::part(group-icon) { transform: scale(2); }</style>
    <lr-thread-list data-lr-theme-scope dir="rtl" style="--lr-transition-fast:0ms" grouping="custom" .groupBy=${() => 'group'} .threads=${[{ id: 'a', title: 'Item' }]}></lr-thread-list></div>`);
  const list = wrapper.querySelector('lr-thread-list')!;
  await waitUntil(() => renderedGroupLabels(list).length > 0);
  const inner = list.shadowRoot!.querySelector('lr-virtual-list')!;
  const icon = () => inner.shadowRoot!.querySelector('[part~="group-icon"]')!;
  expect(getComputedStyle(icon()).transform).to.equal('matrix(0, 1, -1, 0, 0, 0)');
  list.collapsedGroupIds = ['group'];
  await list.updateComplete;
  await inner.updateComplete;
  expect(getComputedStyle(icon()).transform).to.equal('matrix(-1, 0, 0, 1, 0, 0)');
  list.classList.add('themed-list');
  expect(getComputedStyle(icon()).transform).to.equal('matrix(2, 0, 0, 2, 0, 0)');
});

it('updates row content for row inputs and explicit refresh without rerendering it for a list label', async () => {
  let renders = 0;
  let content = 'First';
  const el = await fixture<LyraThreadList>(html`<lr-thread-list grouping="none" .threads=${[{ id: 'id', title: 'Thread' }]}
    .renderRowContent=${() => { renders++; return html`<span>${content}</span>`; }}></lr-thread-list>`);
  await waitUntil(() => el.itemElement('id')?.textContent?.includes('First') === true);
  await nextFrame();
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await list.updateComplete;
  const count = renders;
  el.label = 'History';
  await el.updateComplete;
  await list.updateComplete;
  expect(renders).to.equal(count);
  content = 'Updated';
  el.requestUpdate();
  await el.updateComplete;
  await waitUntil(() => el.itemElement('id')?.textContent?.includes('Updated') === true);
});

it('updates a mutated excerpt without scanning the other mounted rows', async () => {
  const el = await fixture<LyraThreadList>(html`<lr-thread-list grouping="none"
    .threads=${[{ id: 'a', title: 'First' }, { id: 'b', title: 'Second' }]}
    .renderExcerpt=${() => html`Rich text`}></lr-thread-list>`);
  await waitUntil(() => Boolean(el.itemElement('b')?.querySelector('[slot="excerpt"]')));
  const root = el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!;
  const select = root.querySelectorAll.bind(root);
  let scans = 0;
  root.querySelectorAll = (selector: string) => {
    if (selector.includes('row-excerpt')) scans++;
    return select(selector);
  };
  try {
    const wrapper = el.itemElement('a')!.querySelector<HTMLElement>('[part="row-excerpt"]')!;
    const text = Array.from(wrapper.childNodes).find(node => node.nodeType === Node.TEXT_NODE)! as Text;
    text.data = '';
    await waitUntil(() => wrapper.slot === '');
    const added = wrapper.appendChild(document.createElement('strong'));
    await waitUntil(() => wrapper.slot === 'excerpt');
    added.remove();
    await waitUntil(() => wrapper.slot === '');
    expect(el.itemElement('b')!.querySelector('[slot="excerpt"]')?.textContent?.trim()).to.equal('Rich text');
    const row = el.itemElement('a')!;
    wrapper.remove();
    wrapper.appendChild(document.createTextNode('Restored text'));
    row.appendChild(wrapper);
    await waitUntil(() => wrapper.slot === 'excerpt');
    expect(scans).to.equal(0);
  } finally {
    Reflect.deleteProperty(root, 'querySelectorAll');
  }
});

it('resolves whitespace names on the role owner and preserves an explicitly empty override', async () => {
  const el = await fixture<LyraThreadList>(html`<lr-thread-list aria-label="   " label="Inbox"
    .strings=${{ threadListLabel: 'Localized name' }}></lr-thread-list>`);
  const owner = () => el.shadowRoot!.querySelector('[role="region"]')!.getAttribute('aria-label');
  expect(owner()).to.equal('Inbox');
  el.removeAttribute('aria-label');
  el.label = '   ';
  await el.updateComplete;
  expect(owner()).to.equal('Localized name');
  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(owner()).to.equal('');
});

it("keeps conversation search text out of spell-check, autocorrect and autofill", async () => {
  const el = (await fixture(html`<lr-thread-list searchable></lr-thread-list>`)) as LyraThreadList;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
  expect(input.spellcheck).to.equal(false);
  expect(input.getAttribute("autocapitalize")).to.equal("off");
  expect(input.getAttribute("autocorrect")).to.equal("off");
  expect(input.autocomplete).to.equal("off");
});

describe("dense group headers and glyph opt-outs", () => {
  const dense = [
    { id: "p", title: "Launch notes", pinned: true, timestamp: now },
    { id: "t", title: "Today thread", timestamp: now },
  ];

  it("tunes group header typography through tokens and keeps the defaults unset", async () => {
    const el = await fixture<LyraThreadList>(html`<lr-thread-list style="block-size:300px" .threads=${dense}></lr-thread-list>`);
    const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
    await waitUntil(() => list.shadowRoot?.querySelector('[part="group-toggle"]') != null);
    const header = list.shadowRoot!.querySelector<HTMLElement>('[part="group-header"]')!;
    const toggle = list.shadowRoot!.querySelector<HTMLElement>('[part="group-toggle"]')!;
    el.style.fontSize = "16px";
    el.style.setProperty("--lr-color-text-quiet", "rgb(9, 9, 9)");
    const read = () => ({
      padding: getComputedStyle(header).padding,
      fontSize: getComputedStyle(toggle).fontSize,
      fontWeight: getComputedStyle(toggle).fontWeight,
      color: getComputedStyle(toggle).color,
      minBlockSize: getComputedStyle(toggle).minBlockSize,
    });
    const defaults = read();
    expect(defaults.fontSize).to.equal("16px");
    expect(defaults.color).to.equal("rgb(9, 9, 9)");
    expect(Number.parseFloat(defaults.minBlockSize)).to.be.greaterThan(20);
    el.style.setProperty("--lr-thread-list-group-header-padding", "1px 2px");
    el.style.setProperty("--lr-thread-list-group-toggle-font-size", "11px");
    el.style.setProperty("--lr-thread-list-group-toggle-font-weight", "400");
    el.style.setProperty("--lr-thread-list-group-toggle-color", "rgb(1, 2, 3)");
    el.style.setProperty("--lr-thread-list-group-toggle-min-block-size", "20px");
    // The toggle's colour transitions, so wait for it to settle before reading the whole set.
    await waitUntil(() => getComputedStyle(toggle).color === "rgb(1, 2, 3)", "toggle colour token did not apply");
    expect(read()).to.deep.equal({ padding: "1px 2px", fontSize: "11px", fontWeight: "400", color: "rgb(1, 2, 3)", minBlockSize: "20px" });
  });

  it("omits the pin glyph and group chevron on request while the pinned and expanded states remain", async () => {
    const el = await fixture<LyraThreadList>(html`<lr-thread-list style="block-size:300px" sticky-groups .threads=${dense}></lr-thread-list>`);
    const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
    const root = () => list.shadowRoot!;
    await waitUntil(() => root().querySelector('[part~="pin-icon"]') != null && root().querySelector('[part~="sticky-group"] [part~="group-icon"]') != null);
    expect(el.withoutPinIcon).to.equal(false);
    expect(el.withoutGroupIcon).to.equal(false);
    expect(root().querySelectorAll('[part~="group-icon"]').length).to.be.greaterThan(1);

    el.withoutPinIcon = true;
    el.withoutGroupIcon = true;
    await el.updateComplete;
    await list.updateComplete;
    await waitUntil(() => root().querySelector('[part~="group-icon"]') == null && root().querySelector('[part~="pin-icon"]') == null);
    expect(el.hasAttribute("without-pin-icon")).to.equal(true);
    expect(el.hasAttribute("without-group-icon")).to.equal(true);
    expect(root().querySelector('[part="group-toggle"]')!.getAttribute("aria-expanded")).to.equal("true");
    const pinnedRow = dataRows(el).find((row) => row.getAttribute("conversation-id") === "p")!;
    const button = pinnedRow.shadowRoot!.querySelector('[part="select-button"]')!;
    expect(accessibleName(button).replace(/\s+/g, " ").trim()).to.contain("Pinned");
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  });

  it('tunes group-label letter-spacing, text-transform, and excerpt line clamping via tokens without disturbing hidden excerpts', async () => {
    const longExcerpt =
      'First line of a very long conversation excerpt that wraps across multiple lines inside a narrow sidebar column so line clamping changes its rendered height cleanly.';
    const el = await fixture<LyraThreadList>(html`
      <lr-thread-list
        style="inline-size:220px;block-size:320px"
        sticky-groups
        .threads=${[
          { id: 'with-excerpt', title: 'With excerpt', excerpt: longExcerpt, timestamp: now },
          { id: 'no-excerpt', title: 'Without excerpt', timestamp: now },
        ]}
      ></lr-thread-list>
    `);
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    await waitUntil(
      () =>
        list.shadowRoot?.querySelector('[part="group-label"]') != null &&
        dataRow(el, 'with-excerpt') != null &&
        dataRow(el, 'no-excerpt') != null,
    );
    const label = list.shadowRoot!.querySelector<HTMLElement>('[part="group-label"]')!;
    const stickyLabel = list.shadowRoot!.querySelector<HTMLElement>(
      '[part~="sticky-group"] [part="group-label"]',
    )!;
    expect(getComputedStyle(label).letterSpacing).to.equal('normal');
    expect(getComputedStyle(label).textTransform).to.equal('none');

    el.style.setProperty('--lr-thread-list-group-letter-spacing', '2px');
    el.style.setProperty('--lr-thread-list-group-text-transform', 'uppercase');
    expect(getComputedStyle(label).letterSpacing).to.equal('2px');
    expect(getComputedStyle(label).textTransform).to.equal('uppercase');
    expect(getComputedStyle(stickyLabel).letterSpacing).to.equal('2px');
    expect(getComputedStyle(stickyLabel).textTransform).to.equal('uppercase');

    const withExcerptRow = dataRow(el, 'with-excerpt')!;
    const withoutExcerptRow = dataRow(el, 'no-excerpt')!;
    await withExcerptRow.updateComplete;
    await withoutExcerptRow.updateComplete;
    const excerptPart = withExcerptRow.shadowRoot!.querySelector<HTMLElement>('[part="excerpt"]')!;
    const hiddenExcerptPart = withoutExcerptRow.shadowRoot!.querySelector<HTMLElement>('[part="excerpt"]')!;
    expect(getComputedStyle(hiddenExcerptPart).display).to.equal('none');

    const singleLineHeight = excerptPart.getBoundingClientRect().height;
    expect(singleLineHeight).to.be.greaterThan(0);

    el.style.setProperty('--lr-thread-list-excerpt-lines', '3');
    await nextFrame();
    const threeLineHeight = excerptPart.getBoundingClientRect().height;
    expect(getComputedStyle(excerptPart).webkitLineClamp).to.equal('3');
    expect(threeLineHeight).to.be.greaterThan(singleLineHeight * 2);
    expect(getComputedStyle(hiddenExcerptPart).display).to.equal('none');
  });
});
