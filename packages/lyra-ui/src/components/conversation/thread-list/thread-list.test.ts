import { expectLabelInName, reviewComponentLabels } from '../../../../test/reviewed-labels.js';
import { accessibleName } from '../../../../test/accessible-name.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";
import { nothing } from "lit";
import { sendKeys } from "@web/test-runner-commands";
import { hoverUntilMatched, resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";
import { focusByKeyboard } from "../../../../test/wtr-focus.js";
import { readScrollbarColor, readScrollbarWidth } from "../../../../test/scrollbar-reporting.js";
import "../../lr-thread-list.js";
import "../../lr-chip.js";
import "../../lr-menu.js";
import "../../lr-menu-item.js";
import "../../lr-dropdown.js";
import type { LyraThreadList } from "../../lr-thread-list.js";
import type { ThreadListSource } from './thread-list.class.js';
import type { LyraConversationItem } from "../conversation-item/conversation-item.class.js";
import type { LyraVirtualList } from "../../layout/virtual-list/virtual-list.class.js";
import type { LyraDropdown } from "../../overlays/overlay/dropdown.class.js";

type ChatThreadLike = { id: string };
type RenderedThreadListItem =
  | { kind: "group"; id: string; label: string }
  | { kind: "thread"; thread: ChatThreadLike };

function renderedItems(el: LyraThreadList): RenderedThreadListItem[] {
  const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
  return (list as unknown as { items: RenderedThreadListItem[] }).items;
}

function renderedThreadIds(el: LyraThreadList): string[] {
  return renderedItems(el).flatMap((item) =>
    item.kind === "thread" ? [item.thread.id] : []
  );
}

function renderedGroupLabels(el: LyraThreadList): string[] {
  return renderedItems(el).flatMap((item) =>
    item.kind === "group" ? [item.label] : []
  );
}

async function suppressExpectedDataSlotWarning(
  callback: () => Promise<void>
): Promise<void> {
  const expected =
    '<lr-thread-list>: both `threads` and slotted content were supplied; `threads` data mode wins and the default slot is ignored.';
  const originalWarn = console.warn;
  console.warn = (...args: unknown[]) => {
    if (args.length !== 1 || args[0] !== expected) originalWarn(...args);
  };
  try {
    await callback();
  } finally {
    console.warn = originalWarn;
  }
}

// In data mode, rendered rows live inside `lr-virtual-list`'s own shadow root (a separate shadow
// tree nested one level below `lr-thread-list`'s), since `renderItem`'s returned content is
// rendered by `lr-virtual-list` into its own render root -- `querySelector(All)` never crosses a
// shadow boundary, so reaching a row requires walking through `lr-virtual-list`'s shadow root
// explicitly rather than querying straight from the host's own `shadowRoot`.
function dataRows(el: LyraThreadList): LyraConversationItem[] {
  const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
  return [
    ...list.shadowRoot!.querySelectorAll<LyraConversationItem>(
      "lr-conversation-item"
    ),
  ];
}

function dataRow(el: LyraThreadList, id: string): LyraConversationItem {
  return dataRows(el).find((r) => r.conversationId === id)!;
}

function deepElementFromPoint(root: Document | ShadowRoot, x: number, y: number): Element[] {
  const path: Element[] = [];
  let current = root.elementFromPoint(x, y);
  while (current && !path.includes(current)) {
    path.push(current);
    const shadowRoot = current.shadowRoot;
    if (!shadowRoot) break;
    const nested = shadowRoot.elementFromPoint(x, y);
    if (!nested || nested === current) break;
    current = nested;
  }
  return path;
}

// Every timestamp below is computed relative to the actual test-run time (never a hardcoded date) --
// bucketFor()'s day-boundary math keys off the local calendar day, so a fixed-date fixture would
// silently drift into the wrong bucket (or fail outright) on any day other than the one it was
// written on.
const DAY_MS = 86_400_000;
const now = new Date();
const threads = [
  {
    id: "p1",
    title: "Pinned thread",
    pinned: true,
    timestamp: new Date(now.getTime() - 40 * DAY_MS),
  },
  { id: "t1", title: "Today thread", timestamp: now, excerpt: "hello there" },
  {
    id: "y1",
    title: "Yesterday thread",
    timestamp: new Date(now.getTime() - DAY_MS),
  },
  {
    id: "a1",
    title: "Archived thread",
    archived: true,
    timestamp: new Date(now.getTime() - 200 * DAY_MS),
  },
];

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('tr-u-nu-arab', [
  'threadListLabel',
  'searchThreads',
  'rename',
  'clear',
]);
it("defaults to slotted mode and emits only a host-owned lr-query-change for search", async () => {
  const el = (await fixture(
    html`<lr-thread-list searchable
      ><lr-conversation-item label="Manual row"></lr-conversation-item
    ></lr-thread-list>`
  )) as LyraThreadList;
  expect(el.threads).to.deep.equal([]);
  expect(
    el.shadowRoot!.querySelector('[part="list"]')!.getAttribute("role")
  ).to.equal("list");
  expect(el.querySelector("lr-conversation-item")).to.exist;

  const filterEvents: Event[] = [];
  const nativeInputs: Event[] = [];
  el.addEventListener("lr-filter-change", (event) => filterEvents.push(event));
  el.addEventListener("input", (event) => nativeInputs.push(event));
  const queryPromise = oneEvent(el, "lr-query-change");
  const input = el.shadowRoot!.querySelector(
    '[part="search-input"]'
  ) as HTMLInputElement;
  input.value = "Manual";
  input.dispatchEvent(
    new InputEvent("input", { bubbles: true, composed: true })
  );
  expect((await queryPromise).detail).to.deep.equal({ text: "Manual" });
  expect(filterEvents).to.have.length(0);
  expect(nativeInputs).to.have.length(0);
});

it('names a data row from its title, excerpt, meta and pinned status', async () => {
  const el = await fixture<LyraThreadList>(html`<lr-thread-list
    .threads=${[{ id: 'a', title: 'Launch notes', excerpt: 'Ship it', pinned: true }]}
    .renderMeta=${() => html`3 unread`}></lr-thread-list>`);
  await waitUntil(() => dataRows(el).length === 1 && Boolean(dataRows(el)[0]!.shadowRoot?.querySelector('[part="select-button"]')));
  await expect(el).to.be.accessible();
  const button = dataRows(el)[0]!.shadowRoot!.querySelector('[part="select-button"]')!;
  expect(button.hasAttribute('aria-label')).to.equal(false);
  expect(accessibleName(button).replace(/\s+/g, ' ').trim()).to.equal('Launch notes Ship it Pinned 3 unread');
});

it("ignores invalid-only thread records when choosing slotted mode", async () => {
  const originalWarn = console.warn;
  const warnings: string[] = [];
  console.warn = (...args: unknown[]) => warnings.push(String(args[0]));
  try {
    const el = (await fixture(html`
      <lr-thread-list
        .threads=${[
          { id: "", title: "Missing identity" },
          { id: "   ", title: "Blank identity" },
        ]}
      >
        <lr-conversation-item label="Manual row"></lr-conversation-item>
      </lr-thread-list>
    `)) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();

    expect(el.shadowRoot!.querySelector("lr-virtual-list") == null).to.equal(
      true
    );
    expect(
      el.shadowRoot!.querySelector('[part="list"]')?.getAttribute("role")
    ).to.equal("list");
    expect(
      el.querySelector("lr-conversation-item")?.getAttribute("role")
    ).to.equal("listitem");
    expect(warnings).to.deep.equal([]);
  } finally {
    console.warn = originalWarn;
  }
});

it('projects thread fields from own data descriptors while render callbacks retain the opaque source identity', async () => {
  const target = {
    id: 'safe',
    title: 'Safe thread',
    excerpt: 'Projected once',
    timestamp: new Date(),
    pinned: false,
    archived: false,
    callerOnly: { opaque: true },
  };
  let descriptorReads = 0;
  const source = new Proxy(target, {
    get(): never {
      throw new Error('thread fields must not be read from the source after projection');
    },
    getOwnPropertyDescriptor(value, key): PropertyDescriptor | undefined {
      descriptorReads += 1;
      return Reflect.getOwnPropertyDescriptor(value, key);
    },
  });
  const unsafe = Object.defineProperty({}, 'id', {
    enumerable: true,
    get(): never {
      throw new Error('unsafe thread accessor');
    },
  });
  const el = (await fixture(
    html`<lr-thread-list grouping="none" style="block-size:400px"></lr-thread-list>`,
  )) as LyraThreadList;
  let callbackSource: unknown;
  el.renderActions = (thread) => {
    callbackSource = thread;
    return html``;
  };
  el.threads = [unsafe, source] as unknown as typeof el.threads;
  await el.updateComplete;
  await nextFrame();

  expect(renderedThreadIds(el)).to.deep.equal(['safe']);
  expect(descriptorReads, 'the closed display schema is inspected once').to.equal(6);
  expect(callbackSource).to.equal(source);

  target.title = 'Mutated after assignment';
  el.activeConversationId = 'safe';
  await el.updateComplete;
  await nextFrame();
  expect(dataRow(el, 'safe').label).to.equal('Safe thread');
});

it('omits a revoked thread proxy while retaining a later valid row and its source identity', async () => {
  const { proxy: revoked, revoke } = Proxy.revocable(
    { id: 'revoked', title: 'Revoked thread' },
    {},
  );
  revoke();
  const source = { id: 'safe', title: 'Safe thread' };
  const el = (await fixture(
    html`<lr-thread-list grouping="none" style="block-size:400px"></lr-thread-list>`,
  )) as LyraThreadList;
  let callbackSource: unknown;
  el.renderActions = (thread) => {
    callbackSource = thread;
    return html``;
  };
  el.threads = [revoked, source] as unknown as typeof el.threads;
  await el.updateComplete;
  await nextFrame();

  expect(renderedThreadIds(el)).to.deep.equal(['safe']);
  expect(callbackSource).to.equal(source);
});

it('uses a branded timestamp Date slot without invoking an overridden method', async () => {
  const guarded = new Date();
  Object.defineProperty(guarded, 'getTime', {
    configurable: true,
    get(): never {
      throw new Error('thread timestamps must use the native Date slot');
    },
  });
  const el = (await fixture(
    html`<lr-thread-list style="block-size:400px"></lr-thread-list>`,
  )) as LyraThreadList;
  el.threads = [{ id: 'today', title: 'Branded timestamp', timestamp: guarded }];
  await el.updateComplete;
  await nextFrame();

  expect(renderedGroupLabels(el)).to.include('Today');
  expect(renderedThreadIds(el)).to.deep.equal(['today']);
});

it('emits one fixed development-only data-and-slot diagnostic without changing the visible data-mode fallback', async () => {
  const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
  const previousWarnings = runtime.litIssuedWarnings;
  const previousWarn = console.warn;
  const messages: string[] = [];
  runtime.litIssuedWarnings = new Set();
  console.warn = (...args: unknown[]) => messages.push(args.map(String).join(' '));
  try {
    const first = (await fixture(html`
      <lr-thread-list
        style="block-size:400px"
        .strings=${{ threadGroupPrevious30Days: 'Localized fallback group' }}
        .threads=${[{ id: 'safe', title: 'Visible row' }]}
      >
        <lr-conversation-item label="private slotted title"></lr-conversation-item>
      </lr-thread-list>
    `)) as LyraThreadList;
    await first.updateComplete;
    await nextFrame();
    const second = (await fixture(html`
      <lr-thread-list style="block-size:400px" .threads=${[{ id: 'again', title: 'Second row' }]}>
        <lr-conversation-item label="another private title"></lr-conversation-item>
      </lr-thread-list>
    `)) as LyraThreadList;
    await second.updateComplete;
    await nextFrame();

    expect(first.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(true);
    expect(renderedThreadIds(first)).to.deep.equal(['safe']);
    expect(renderedGroupLabels(first)).to.include('Localized fallback group');
    expect(messages).to.have.lengthOf(1);
    expect(messages[0]).to.contain('both `threads` and slotted content');
    expect(messages[0]).to.not.contain('private slotted title');
    expect(messages[0]).to.not.contain('another private title');

    messages.length = 0;
    delete runtime.litIssuedWarnings;
    const production = (await fixture(html`
      <lr-thread-list style="block-size:400px" .threads=${[{ id: 'prod', title: 'Localized visible row' }]}>
        <lr-conversation-item label="production-only private title"></lr-conversation-item>
      </lr-thread-list>
    `)) as LyraThreadList;
    await production.updateComplete;
    await nextFrame();
    expect(renderedThreadIds(production)).to.deep.equal(['prod']);
    expect(messages).to.deep.equal([]);
  } finally {
    if (previousWarnings === undefined) delete runtime.litIssuedWarnings;
    else runtime.litIssuedWarnings = previousWarnings;
    console.warn = previousWarn;
  }
});

it("leaves row navigation untouched for a foreign-realm group-toggle descendant", async () => {
  const el = (await fixture(
    html`<lr-thread-list></lr-thread-list>`
  )) as LyraThreadList;
  const iframe = document.createElement("iframe");
  document.body.append(iframe);
  try {
    const toggle = iframe.contentDocument!.createElement("button");
    toggle.setAttribute("part", "group-toggle");
    const icon = iframe.contentDocument!.createElement("span");
    toggle.append(icon);
    expect(
      icon instanceof Element,
      "fixture really crosses constructor realms"
    ).to.equal(false);

    const access = el as unknown as {
      focusTaskGeneration: number;
      onListKeyDown(event: KeyboardEvent): void;
    };
    const before = access.focusTaskGeneration;
    access.onListKeyDown({
      key: "ArrowDown",
      composedPath: () => [icon, toggle],
      preventDefault: () => undefined,
    } as unknown as KeyboardEvent);
    expect(access.focusTaskGeneration).to.equal(before);
  } finally {
    iframe.remove();
  }
});

it("applies the host accessible name to the element that owns the list role", async () => {
  const el = (await fixture(html`
    <lr-thread-list aria-label="Saved chats">
      <lr-conversation-item label="Manual row"></lr-conversation-item>
    </lr-thread-list>
  `)) as LyraThreadList;
  const list = el.shadowRoot!.querySelector('[part="list"]')!;
  expect(list.getAttribute("aria-label")).to.equal("Saved chats");

  el.setAttribute("aria-label", "");
  await el.updateComplete;
  expect(list.getAttribute("aria-label")).to.equal("");

  el.removeAttribute("aria-label");
  await el.updateComplete;
  expect(list.getAttribute("aria-label")).to.equal("Conversations");
});

it("distinguishes an omitted label property from an explicit empty override", async () => {
  const omitted = (await fixture(html`
    <lr-thread-list>
      <lr-conversation-item label="Manual row"></lr-conversation-item>
    </lr-thread-list>
  `)) as LyraThreadList;
  expect(
    omitted.shadowRoot!.querySelector('[part="list"]')!.getAttribute("aria-label")
  ).to.equal("Conversations");

  const explicitEmpty = (await fixture(html`
    <lr-thread-list label="">
      <lr-conversation-item label="Manual row"></lr-conversation-item>
    </lr-thread-list>
  `)) as LyraThreadList;
  expect(
    explicitEmpty.shadowRoot!.querySelector('[part="list"]')!.getAttribute("aria-label")
  ).to.equal("");

  const explicitOverride = (await fixture(html`
    <lr-thread-list label="Custom list name">
      <lr-conversation-item label="Manual row"></lr-conversation-item>
    </lr-thread-list>
  `)) as LyraThreadList;
  expect(
    explicitOverride.shadowRoot!.querySelector('[part="list"]')!.getAttribute("aria-label")
  ).to.equal("Custom list name");
});

it("contains a slotted row lr-select at the slot boundary without blocking child listeners", async () => {
  const outer = (await fixture(html`
    <div>
      <lr-thread-list>
        <lr-conversation-item
          conversation-id="manual-a"
          label="Manual row"
        ></lr-conversation-item>
      </lr-thread-list>
    </div>
  `)) as HTMLDivElement;
  const el = outer.querySelector("lr-thread-list") as LyraThreadList;
  const row = el.querySelector("lr-conversation-item") as LyraConversationItem;
  const childEvents: Event[] = [];
  const listEvents: Event[] = [];
  const outerEvents: Event[] = [];
  row.addEventListener("lr-select", (event) => childEvents.push(event));
  el.addEventListener("lr-select", (event) => listEvents.push(event));
  outer.addEventListener("lr-select", (event) => outerEvents.push(event));

  (
    row.shadowRoot!.querySelector('[part="select-button"]') as HTMLElement
  ).click();
  expect(childEvents).to.have.length(1);
  expect(listEvents).to.have.length(0);
  expect(outerEvents).to.have.length(0);
});

it("restores injected slotted roles outside slotted mode and reapplies them on return/reconnect", async () => {
  const el = (await fixture(html`
    <lr-thread-list>
      <lr-conversation-item label="Manual row"></lr-conversation-item>
    </lr-thread-list>
  `)) as LyraThreadList;
  const row = el.querySelector("lr-conversation-item")!;
  expect(row.getAttribute("role")).to.equal("listitem");

  await suppressExpectedDataSlotWarning(async () => {
    el.threads = [{ id: "data", title: "Data row" }];
    await el.updateComplete;
    expect(row.hasAttribute("role")).to.be.false;

    el.threads = [];
    await el.updateComplete;
  });
  expect(row.getAttribute("role")).to.equal("listitem");

  el.remove();
  expect(row.hasAttribute("role")).to.be.false;
  document.body.append(el);
  try {
    await el.updateComplete;
    expect(row.getAttribute("role")).to.equal("listitem");
  } finally {
    el.remove();
  }
});

it("preserves an author-supplied slotted role across mode changes and reconnects", async () => {
  const el = (await fixture(html`
    <lr-thread-list>
      <lr-conversation-item
        role="option"
        label="Manual row"
      ></lr-conversation-item>
    </lr-thread-list>
  `)) as LyraThreadList;
  const row = el.querySelector("lr-conversation-item")!;
  expect(row.getAttribute("role")).to.equal("option");

  await suppressExpectedDataSlotWarning(async () => {
    el.threads = [{ id: "data", title: "Data row" }];
    await el.updateComplete;
    expect(row.getAttribute("role")).to.equal("option");

    el.threads = [];
    await el.updateComplete;
  });
  expect(row.getAttribute("role")).to.equal("option");

  el.remove();
  document.body.append(el);
  try {
    await el.updateComplete;
    expect(row.getAttribute("role")).to.equal("option");
  } finally {
    el.remove();
  }
});

it("restores a removed slotted child and marks its replacement as a list item", async () => {
  const el = (await fixture(html`
    <lr-thread-list>
      <lr-conversation-item label="First row"></lr-conversation-item>
    </lr-thread-list>
  `)) as LyraThreadList;
  const first = el.querySelector("lr-conversation-item")!;
  expect(first.getAttribute("role")).to.equal("listitem");

  const replacement = document.createElement("lr-conversation-item");
  replacement.setAttribute("title", "Replacement row");
  first.replaceWith(replacement);
  await nextFrame();

  expect(first.hasAttribute("role")).to.be.false;
  expect(replacement.getAttribute("role")).to.equal("listitem");
});

describe("data mode", () => {
  it("renders one lr-conversation-item per non-archived thread by default, grouped by date", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    expect(renderedThreadIds(el).length).to.equal(3); // archived excluded by default
    expect(renderedGroupLabels(el)).to.deep.equal([
      "Pinned",
      "Today",
      "Yesterday",
    ]);
  });

  it("falls back safely for an invalid timestamp and formats an older month without a callback", async () => {
    const older = new Date(now.getFullYear(), now.getMonth() - 3, 12);
    const el = (await fixture(html`
      <lr-thread-list
        .threads=${[
          { id: "invalid-date", title: "Invalid date", timestamp: new Date(Number.NaN) },
          { id: "older", title: "Older thread", timestamp: older },
        ]}
      ></lr-thread-list>
    `)) as LyraThreadList;
    await el.updateComplete;

    const effectiveLocale = (el as unknown as { effectiveLocale: string }).effectiveLocale;
    const expectedMonth = new Intl.DateTimeFormat(effectiveLocale, {
      month: "long",
      year: "numeric",
    }).format(new Date(older.getFullYear(), older.getMonth(), 1));
    expect(renderedGroupLabels(el)).to.deep.equal([
      "Previous 30 days",
      expectedMonth,
    ]);
    expect(renderedThreadIds(el)).to.deep.equal(["invalid-date", "older"]);
  });

  it("treats a timestamp that is neither text, a number, nor an object as absent", async () => {
    const el = (await fixture(html`
      <lr-thread-list
        .threads=${[
          { id: "boolean-date", title: "Boolean date", timestamp: true },
          { id: "symbol-date", title: "Symbol date", timestamp: Symbol("when") },
          { id: "null-date", title: "Null date", timestamp: null },
        ] as unknown as LyraThreadList['threads']}
      ></lr-thread-list>
    `)) as LyraThreadList;
    await el.updateComplete;

    expect(renderedGroupLabels(el)).to.deep.equal(["Previous 30 days"]);
    expect(renderedThreadIds(el)).to.deep.equal(["boolean-date", "symbol-date", "null-date"]);
  });

  it("falls back safely when a timestamp-like object's getTime throws", async () => {
    const el = (await fixture(html`
      <lr-thread-list
        .threads=${[
          {
            id: "throwing-date",
            title: "Throwing date",
            timestamp: {
              getTime: () => {
                throw new Error("unreadable date");
              },
            } as unknown as Date,
          },
        ]}
      ></lr-thread-list>
    `)) as LyraThreadList;
    await el.updateComplete;

    expect(renderedGroupLabels(el)).to.deep.equal(["Previous 30 days"]);
    expect(renderedThreadIds(el)).to.deep.equal(["throwing-date"]);
  });

  it("contains long data rows inside an exact 320px RTL flex allocation", async () => {
    const long = "ConversationIdentifierWithoutNaturalBreaks".repeat(12);
    const container = (await fixture(html`
      <div dir="rtl" style="display:flex;inline-size:320px;block-size:260px">
        <lr-thread-list
          searchable
          with-archived
          active-conversation-id="rtl-active"
          .threads=${[
            {
              id: "rtl-active",
              title: long,
              excerpt: long,
              pinned: true,
              timestamp: now,
            },
            {
              id: "rtl-archived",
              title: long,
              excerpt: long,
              archived: true,
              timestamp: now,
            },
          ]}
          .rowActions=${["pin", "archive", "delete"]}
        ></lr-thread-list>
      </div>
    `)) as HTMLDivElement;
    const el = container.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    await nextFrame();
    await waitUntil(
      () => dataRows(el).length > 0,
      "the constrained RTL virtual rows were not mounted",
      {
        timeout: 3000,
      }
    );

    expect(Math.round(container.getBoundingClientRect().width)).to.equal(320);
    expect(container.scrollWidth).to.be.at.most(container.clientWidth + 1);
    for (const row of dataRows(el)) {
      const wrapper = row.parentElement as HTMLElement;
      expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth + 1);
    }
  });

  it("includes archived threads in a trailing Archived group when withArchived is set", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
        with-archived
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    expect(renderedGroupLabels(el)).to.deep.equal([
      "Pinned",
      "Today",
      "Yesterday",
      "Archived",
    ]);
  });

  it("uses the same controlled collapse model for built-in date groups", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
      ></lr-thread-list>`
    )) as LyraThreadList;
    el.collapsedGroupIds = ["today"];
    await el.updateComplete;
    await nextFrame();

    expect(renderedGroupLabels(el)).to.include("Today");
    expect(renderedThreadIds(el)).to.not.include("t1");
    const todayToggle = [
      ...el
        .shadowRoot!.querySelector("lr-virtual-list")!
        .shadowRoot!.querySelectorAll<HTMLElement>('[part~="group-toggle"]'),
    ].find((button) => button.textContent?.includes("Today"))!;
    expect(todayToggle.getAttribute("aria-expanded")).to.equal("false");
  });

  it("renders the group-toggle hover treatment matching its focus-visible affordance", async () => {
    const el = await fixture<LyraThreadList>(html`
      <lr-thread-list style="block-size:400px" .threads=${threads}></lr-thread-list>
    `);
    await el.updateComplete;
    await nextFrame();
    const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
    list.setAttribute('data-lr-theme-scope', '');
    list.style.setProperty('--lr-color-surface-raised', 'rgb(1, 2, 3)');
    await waitUntil(() => list.shadowRoot!.querySelector('[part~="group-toggle"]') != null);
    const toggle = list.shadowRoot!.querySelector<HTMLElement>('[part~="group-toggle"]')!;
    toggle.scrollIntoView({ block: "center" });
    const rect = toggle.getBoundingClientRect();
    try {
      await sendMouse({
        type: "move",
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      await waitUntil(
        () => getComputedStyle(toggle).backgroundColor === "rgb(1, 2, 3)",
        "the group-toggle hover background never appeared",
      );
    } finally {
      await resetMouse();
    }
  });

  it('grouping="none" renders every visible thread in host order with no group headers', async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
        grouping="none"
        with-archived
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    expect(renderedGroupLabels(el)).to.deep.equal([]);
    expect(renderedThreadIds(el)).to.deep.equal(["p1", "t1", "y1", "a1"]);
  });

  it('requires non-empty, nonblank unique identities and keeps the first duplicate thread', async () => {
    const el = (await fixture(html`
      <lr-thread-list
        grouping="none"
        .threads=${[
          null,
          7,
          { id: 'same', title: 'First' },
          { id: 'same', title: 'Second' },
          { id: '', title: 'Missing identity' },
          { id: '   ', title: 'Blank identity' },
        ] as unknown as Array<{ id: string; title: string }>}
      ></lr-thread-list>
    `)) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    expect(renderedThreadIds(el)).to.deep.equal(['same']);
    expect(dataRow(el, 'same').label).to.equal('First');
  });

  it('omits custom groups with malformed or blank identities before rendering and events', async () => {
    const groupedThreads = [
      { id: 'missing', title: 'Missing group', group: '' },
      { id: 'blank', title: 'Blank group', group: '   ' },
      { id: 'valid', title: 'Valid group', group: 'project' },
    ];
    const el = (await fixture(html`<lr-thread-list style="block-size:400px"></lr-thread-list>`)) as LyraThreadList;
    el.threads = groupedThreads;
    el.grouping = 'custom';
    el.groupBy = (thread) => groupedThreads.find((candidate) => candidate.id === thread.id)!.group;
    await el.updateComplete;
    await nextFrame();

    expect(renderedGroupLabels(el)).to.deep.equal(['project']);
    expect(renderedThreadIds(el)).to.deep.equal(['valid']);
    const toggle = el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!.querySelector<HTMLButtonElement>(
      'button[part~="group-toggle"]',
    )!;
    const pending = oneEvent(el, 'lr-group-toggle');
    toggle.click();
    expect((await pending).detail).to.deep.equal({ groupId: 'project', expanded: false });
  });

  it('falls back to first-seen custom group order when a groupOrder comparator throws', async () => {
    const projectThreads = [
      { id: 'a1', title: 'Alpha one', project: 'alpha' },
      { id: 'b1', title: 'Beta one', project: 'beta' },
    ];
    const el = (await fixture(html`<lr-thread-list style="block-size:400px"></lr-thread-list>`)) as LyraThreadList;
    el.threads = projectThreads;
    el.grouping = 'custom';
    el.groupBy = (thread) => (thread as (typeof projectThreads)[number]).project;
    el.groupOrder = () => {
      throw new Error('boom');
    };
    await el.updateComplete;
    await nextFrame();

    expect(renderedGroupLabels(el)).to.deep.equal(['alpha', 'beta']);
    expect(renderedThreadIds(el)).to.deep.equal(['a1', 'b1']);
    expect(dataRows(el).map((row) => row.conversationId)).to.deep.equal(['a1', 'b1']);
  });

  it("uses one string group-label contract and renders rich adornments outside the toggle", async () => {
    const projectThreads = [
      { id: "a1", title: "Alpha one", project: "alpha" },
      { id: "b1", title: "Beta one", project: "beta" },
      { id: "a2", title: "Alpha two", project: "alpha" },
    ];
    const el = (await fixture(
      html`<lr-thread-list style="block-size:400px"></lr-thread-list>`
    )) as LyraThreadList;
    el.threads = projectThreads;
    el.grouping = "custom";
    el.groupBy = (thread) =>
      (thread as (typeof projectThreads)[number]).project;
    el.groupOrder = ["beta", "alpha"];
    el.getGroupLabel = ({ id, threads: groupedThreads }) =>
      `${id}:${groupedThreads.length}`;
    el.renderGroupAdornment = ({ id }) => html`<a href="#${id}">Open ${id}</a>`;
    await el.updateComplete;
    await nextFrame();

    const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
    const groupLabels = [
      ...list.shadowRoot!.querySelectorAll('span[part~="group-label"]'),
    ].map((group) => group.textContent?.trim());
    expect(groupLabels).to.deep.equal(["beta:1", "alpha:2"]);
    expect(dataRows(el).map((row) => row.conversationId)).to.deep.equal([
      "b1",
      "a1",
      "a2",
    ]);
    const toggles = [
      ...list.shadowRoot!.querySelectorAll<HTMLButtonElement>(
        'button[part~="group-toggle"]'
      ),
    ];
    // Named by the visible group label alone; aria-expanded carries the state.
    expect(
      toggles.map((toggle) => toggle.getAttribute("aria-label"))
    ).to.deep.equal([null, null]);
    expect(
      toggles.map((toggle) =>
        toggle.querySelector('[part~="group-label"]')?.textContent?.trim()
      )
    ).to.deep.equal(["beta:1", "alpha:2"]);
    const adornments = [
      ...list.shadowRoot!.querySelectorAll<HTMLElement>(
        '[part~="group-adornment"]'
      ),
    ];
    expect(
      adornments.map((adornment) => adornment.textContent?.trim())
    ).to.deep.equal(["Open beta", "Open alpha"]);
    expect(toggles.every((toggle) => toggle.querySelector("a") === null)).to.be
      .true;
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
      'The conversation title labels the action; preview text and timestamp describe the conversation.',
    ));
  });

  it("self-manages group collapse via the lr-group-toggle-request/lr-group-toggle pair by default, removing collapsed rows from virtual-list measurement", async () => {
    const projectThreads = [
      { id: "a1", title: "Alpha one", project: "alpha" },
      { id: "b1", title: "Beta one", project: "beta" },
    ];
    const el = (await fixture(
      html`<lr-thread-list style="block-size:400px"></lr-thread-list>`
    )) as LyraThreadList;
    el.threads = projectThreads;
    el.grouping = "custom";
    el.groupBy = (thread) =>
      (thread as (typeof projectThreads)[number]).project;
    el.collapsedGroupIds = ["alpha"];
    await el.updateComplete;
    await nextFrame();

    const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
    const alphaToggle = () =>
      [
        ...list.shadowRoot!.querySelectorAll<HTMLButtonElement>(
          '[part~="group-toggle"]'
        ),
      ].find((button) => button.textContent?.includes("alpha"))!;
    expect(alphaToggle().getAttribute("aria-expanded")).to.equal("false");
    expect(alphaToggle().hasAttribute("aria-label")).to.equal(false);
    expect(alphaToggle().tabIndex).to.equal(0);
    expect(dataRows(el).map((row) => row.conversationId)).to.deep.equal(["b1"]);
    const measuredItems = (list as unknown as { items: unknown[] }).items;
    expect(measuredItems.length).to.equal(3); // two group headers plus the one expanded row

    const requestPromise = oneEvent(el, "lr-group-toggle-request");
    const togglePromise = oneEvent(el, "lr-group-toggle");
    alphaToggle().click();
    expect((await requestPromise).detail).to.deep.equal({
      groupId: "alpha",
      expanded: true,
    });
    expect((await togglePromise).detail).to.deep.equal({
      groupId: "alpha",
      expanded: true,
    });
    // Self-managed: nothing prevented the request, so this component wrote collapsedGroupIds
    // itself -- no host listener required, unlike this property's fully-controlled-only past.
    expect(el.collapsedGroupIds).to.deep.equal([]);
    await el.updateComplete;
    await nextFrame();
    expect(alphaToggle().getAttribute("aria-expanded")).to.equal("true");
    expect(alphaToggle().hasAttribute("aria-label")).to.equal(false);
    expect(dataRows(el).map((row) => row.conversationId)).to.deep.equal([
      "a1",
      "b1",
    ]);

    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
      'The conversation title labels the action; preview text and timestamp describe the conversation.',
    ));
  });

  it("lets a consumer veto the built-in write via a cancelable lr-group-toggle-request and stay fully controlled", async () => {
    const projectThreads = [
      { id: "a1", title: "Alpha one", project: "alpha" },
      { id: "b1", title: "Beta one", project: "beta" },
    ];
    const el = (await fixture(
      html`<lr-thread-list style="block-size:400px"></lr-thread-list>`
    )) as LyraThreadList;
    el.threads = projectThreads;
    el.grouping = "custom";
    el.groupBy = (thread) =>
      (thread as (typeof projectThreads)[number]).project;
    el.collapsedGroupIds = ["alpha"];
    el.addEventListener("lr-group-toggle-request", (event) => {
      event.preventDefault();
    });
    const commitEvents: CustomEvent[] = [];
    el.addEventListener("lr-group-toggle", (event) =>
      commitEvents.push(event as CustomEvent)
    );
    await el.updateComplete;
    await nextFrame();

    const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
    const alphaToggle = () =>
      [
        ...list.shadowRoot!.querySelectorAll<HTMLButtonElement>(
          '[part~="group-toggle"]'
        ),
      ].find((button) => button.textContent?.includes("alpha"))!;

    const requestPromise = oneEvent(el, "lr-group-toggle-request");
    alphaToggle().click();
    expect((await requestPromise).detail).to.deep.equal({
      groupId: "alpha",
      expanded: true,
    });
    await el.updateComplete;
    expect(
      commitEvents,
      "a vetoed request must not also emit the committed lr-group-toggle"
    ).to.have.length(0);
    expect(el.collapsedGroupIds).to.deep.equal(["alpha"]);
    expect(alphaToggle().getAttribute("aria-expanded")).to.equal("false");
    expect(dataRows(el).map((row) => row.conversationId)).to.deep.equal([
      "b1",
    ]);

    // The host remains free to update collapsedGroupIds itself -- exactly how this property
    // worked before self-management existed.
    el.collapsedGroupIds = [];
    await el.updateComplete;
    await nextFrame();
    expect(dataRows(el).map((row) => row.conversationId)).to.deep.equal([
      "a1",
      "b1",
    ]);
  });

  it("marks the row matching activeConversationId as active", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
        active-conversation-id="t1"
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const activeRow = dataRow(el, "t1");
    expect(activeRow.active).to.be.true;
    expect(
      activeRow.shadowRoot!.querySelectorAll('[part="active-indicator"]').length
    ).to.equal(1);
  });

  it("keeps an off-window thread active when its id collides with a group key", async () => {
    const collidingThreads = Array.from({ length: 30 }, (_, index) => ({
      id: index === 29 ? "group:today" : `ordinary-${index}`,
      title: `Thread ${index}`,
      group: "today",
    }));
    const el = (await fixture(html`
      <lr-thread-list
        style="block-size:200px"
        grouping="custom"
        .threads=${collidingThreads}
        .groupBy=${(thread: { group: string }) => thread.group}
      ></lr-thread-list>
    `)) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    await nextFrame();

    el.activeConversationId = "group:today";
    await el.updateComplete;
    await nextFrame();
    await nextFrame();

    const list = el.shadowRoot!.querySelector(
      "lr-virtual-list"
    ) as LyraVirtualList;
    expect(list.activeItemId).to.equal('thread:group:today');
    const targetIndex = (
      list.items as Array<{ kind: string; thread?: { id: string } }>
    ).findIndex(
      (item) => item.kind === "thread" && item.thread?.id === "group:today"
    );
    expect(targetIndex).to.be.greaterThan(0);
    expect(list.keyFunction?.(list.items[targetIndex], targetIndex)).to.equal(
      "thread:group:today"
    );
    await waitUntil(
      () => dataRows(el).some((row) => row.conversationId === "group:today"),
      "the namespaced active thread was not mounted",
      { timeout: 3000 }
    );
    const target = dataRows(el).find(
      (row) => row.conversationId === "group:today"
    );
    expect(
      target !== undefined,
      "the active thread is mounted instead of the colliding header"
    ).to.equal(true);
    expect(target?.active).to.equal(true);
    expect(
      viewportEl(el).scrollTop,
      "the off-window thread was scrolled into view"
    ).to.be.greaterThan(0);
  });

  it("re-emits correlated lr-select/lr-thread-rename events without leaking child events", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const row = dataRow(el, "t1");

    const selectEvents: CustomEvent[] = [];
    el.addEventListener("lr-select", (e) =>
      selectEvents.push(e as CustomEvent)
    );
    row.dispatchEvent(
      new CustomEvent("lr-select", { bubbles: true, composed: true })
    );
    await el.updateComplete;
    expect(
      selectEvents.length,
      "exactly one lr-select must reach the list, not the re-emit plus a leaked original"
    ).to.equal(1);
    expect(selectEvents[0]!.detail).to.deep.equal({ conversationId: "t1" });

    const rawRenames: CustomEvent[] = [];
    el.addEventListener("lr-rename", (event) =>
      rawRenames.push(event as CustomEvent)
    );
    const renamePromise = oneEvent(el, "lr-thread-rename");
    row.dispatchEvent(
      new CustomEvent("lr-rename", {
        detail: { conversationId: "t1", label: "New label" },
        bubbles: true,
        composed: true,
      })
    );
    expect((await renamePromise).detail).to.deep.equal({
      conversationId: "t1",
      label: "New label",
    });
    expect(rawRenames).to.have.length(0);
  });

  describe("empty slot", () => {
    it("never renders slotted empty content while threads are populated (zero footprint, not merely styled away)", async () => {
      const el = (await fixture(
        html`<lr-thread-list style="block-size:400px" .threads=${threads}>
          <div slot="empty" id="custom-empty">No conversations.</div>
        </lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      await nextFrame();
      const custom = el.querySelector("#custom-empty")!;
      const box = custom.getBoundingClientRect();
      expect(box.width).to.equal(0);
      expect(box.height).to.equal(0);
      expect(dataRows(el).length).to.be.greaterThan(0);
    });

    it("renders slotted empty content (not the built-in state) once threads is empty", async () => {
      const el = (await fixture(
        html`<lr-thread-list>
          <div slot="empty" id="custom-empty">No conversations.</div>
        </lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      const custom = el.querySelector("#custom-empty")!;
      expect(custom.getBoundingClientRect().height).to.be.greaterThan(0);
      expect(el.shadowRoot!.querySelector('[part="empty"]') == null).to.be.true;
    });

    it("still renders the built-in empty state when nothing is slotted", async () => {
      const el = (await fixture(
        html`<lr-thread-list></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="empty"]')).to.exist;
    });

    it("keeps hasEmptySlot accurate for content slotted after connect even while threads stay populated", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      const custom = document.createElement("div");
      custom.setAttribute("slot", "empty");
      custom.id = "late-empty";
      custom.textContent = "No conversations.";
      el.append(custom);
      await el.updateComplete;
      // Still populated -- must stay invisible, but the slot must have registered the addition.
      expect(custom.getBoundingClientRect().height).to.equal(0);
      el.threads = [];
      await el.updateComplete;
      // Now empty -- the late-added slotted content must be picked up, not the built-in state.
      expect(custom.getBoundingClientRect().height).to.be.greaterThan(0);
      expect(el.shadowRoot!.querySelector('[part="empty"]') == null).to.be.true;
    });
  });

  it("forwards without-rename onto every data-mode row, live", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    let row = dataRow(el, "t1");
    expect(row.withoutRename).to.be.false;

    el.withoutRename = true;
    await el.updateComplete;
    await nextFrame();
    row = dataRow(el, "t1");
    expect(row.withoutRename).to.be.true;
  });

  it("renders row actions with controlled pin/archive/delete events carrying the requested state", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
        .rowActions=${["pin", "archive", "delete"]}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const row = dataRow(el, "t1");
    const actionsSlot = row.querySelector('[slot="actions"]')!;
    const buttons = [...actionsSlot.querySelectorAll("button")];
    expect(buttons.length).to.equal(3);

    const pinPromise = oneEvent(el, "lr-thread-pin");
      buttons[0]!.click();
    expect((await pinPromise).detail).to.deep.equal({
      conversationId: "t1",
      pinned: true,
    });

    const archivePromise = oneEvent(el, "lr-thread-archive");
      buttons[1]!.click();
    expect((await archivePromise).detail).to.deep.equal({
      conversationId: "t1",
      archived: true,
    });

    const deletePromise = oneEvent(el, "lr-thread-delete");
      buttons[2]!.click();
    expect((await deletePromise).detail).to.deep.equal({
      conversationId: "t1",
    });
  });

  it("gives every row-action button the shared minimum hit area", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
        .rowActions=${["pin", "archive", "delete"]}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const row = dataRow(el, "t1");
    const actionsSlot = row.querySelector('[slot="actions"]')!;
    const buttons = [...actionsSlot.querySelectorAll("button")];
    expect(buttons.length).to.equal(3);
    for (const button of buttons) {
      expect(getComputedStyle(button).minInlineSize).to.equal("36px");
      expect(getComputedStyle(button).minBlockSize).to.equal("36px");
    }
  });

  it('keeps group-toggle and row-action hover and active color hooks independent', async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="
          block-size:400px;
          --lr-thread-list-group-toggle-hover-bg: rgb(1, 2, 3);
          --lr-thread-list-group-toggle-hover-color: rgb(4, 5, 6);
          --lr-thread-list-group-toggle-active-bg: rgb(7, 8, 9);
          --lr-thread-list-group-toggle-active-color: rgb(10, 11, 12);
          --lr-thread-list-row-action-hover-bg: rgb(13, 14, 15);
          --lr-thread-list-row-action-hover-color: rgb(16, 17, 18);
          --lr-thread-list-row-action-active-bg: rgb(19, 20, 21);
          --lr-thread-list-row-action-active-color: rgb(22, 23, 24);
        "
        .threads=${threads}
        .rowActions=${['pin']}
      ></lr-thread-list>`,
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
    const groupToggle = list.shadowRoot!.querySelector<HTMLElement>('[part~="group-toggle"]')!;
    const rowAction = dataRow(el, 't1').querySelector<HTMLElement>('[part~="row-action"]')!;
    const targets: Array<{
      target: HTMLElement;
      hoverBackground: string;
      hoverColor: string;
      activeBackground: string;
      activeColor: string;
    }> = [
      {
        target: groupToggle,
        hoverBackground: 'rgb(1, 2, 3)',
        hoverColor: 'rgb(4, 5, 6)',
        activeBackground: 'rgb(7, 8, 9)',
        activeColor: 'rgb(10, 11, 12)',
      },
      {
        target: rowAction,
        hoverBackground: 'rgb(13, 14, 15)',
        hoverColor: 'rgb(16, 17, 18)',
        activeBackground: 'rgb(19, 20, 21)',
        activeColor: 'rgb(22, 23, 24)',
      },
    ];

    for (const target of targets) {
      try {
        await hoverUntilMatched(
          target.target,
          `${target.target.getAttribute('part')} did not receive its hover pointer`,
        );
        await waitUntil(
          () => {
            const computed = getComputedStyle(target.target);
            return computed.backgroundColor === target.hoverBackground && computed.color === target.hoverColor;
          },
          `${target.target.getAttribute('part')} did not apply its hover hooks`,
        );
        await sendMouse({ type: 'down' });
        await waitUntil(
          () => {
            const computed = getComputedStyle(target.target);
            return computed.backgroundColor === target.activeBackground && computed.color === target.activeColor;
          },
          `${target.target.getAttribute('part')} did not apply its active hooks`,
        );
      } finally {
        await sendMouse({ type: 'up' });
        await resetMouse();
      }
    }
  });

  it('inherits the row-action font from its live row while its action glyph stays one em', async () => {
    const el = (await fixture(
      html`<lr-thread-list data-lr-theme-scope
        style="block-size:400px;--lr-theme-font-size-md-sm:20px"
        .threads=${threads}
        .rowActions=${['pin']}
      ></lr-thread-list>`,
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const rowAction = dataRow(el, 't1').querySelector<HTMLElement>('[part~="row-action"]')!;
    const glyph = rowAction.querySelector<HTMLElement>('svg')!;

    expect(getComputedStyle(rowAction).fontSize).to.equal('20px');
    expect(glyph.getAttribute('width')).to.equal('1em');
    expect(glyph.getAttribute('height')).to.equal('1em');
    expect(getComputedStyle(glyph).fontSize).to.equal('20px');
  });

  it("shows a small pin glyph in the meta slot for a pinned row", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const row = dataRow(el, "p1");
    expect(row.querySelector('[slot="meta"]')).to.exist;
    const unpinnedRow = dataRow(el, "t1");
    expect(unpinnedRow.querySelector('[slot="meta"]') == null).to.be.true;
  });

  describe("renderActions", () => {
    it("leaves rowActions output byte-for-byte unchanged when unset (regression guard)", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${threads}
          .rowActions=${["pin", "archive", "delete"]}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      await nextFrame();
      const row = dataRow(el, "t1");
      const actionsSlot = row.querySelector('[slot="actions"]')!;
      // Exactly the three built-in buttons and nothing else -- no extra wrapper/callback content
      // leaks in merely because the `renderActions` machinery now exists in the render path.
      expect(actionsSlot.children.length).to.equal(3);
      expect([...actionsSlot.children].every((c) => c.tagName === "BUTTON")).to
        .be.true;
    });

    it("renders the callback's content in each row's actions slot, appended after rowActions, and its events reach the host", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${threads}
          .rowActions=${["pin"]}
        ></lr-thread-list>`
      )) as LyraThreadList;
      el.renderActions = (thread) =>
        html`<button
          type="button"
          class="custom-action"
          data-thread-id=${thread.id}
          @click=${() =>
            el.dispatchEvent(
              new CustomEvent("custom-rename", { detail: { id: thread.id } })
            )}
        >
          Rename
        </button>`;
      await el.updateComplete;
      await nextFrame();
      const row = dataRow(el, "t1");
      const actionsSlot = row.querySelector('[slot="actions"]')!;
      const children = [...actionsSlot.children];
      // Built-in pin button first, custom content appended after it -- the documented precedence.
      expect(children.length).to.equal(2);
      expect(children[0]!.getAttribute('aria-label')).to.equal('Pin conversation: Today thread');
        expect(children[1]!.classList.contains("custom-action")).to.be.true;

      const customPromise = oneEvent(el, "custom-rename");
        (children[1]! as HTMLButtonElement).click();
      expect((await customPromise).detail).to.deep.equal({ id: "t1" });
    });

    it("does not fire lr-select when a custom action is activated", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      el.renderActions = (thread) =>
        html`<button
          type="button"
          class="custom-action"
          data-thread-id=${thread.id}
        >
          Rename
        </button>`;
      await el.updateComplete;
      await nextFrame();
      const row = dataRow(el, "t1");
      const customButton = row.querySelector(
        ".custom-action"
      ) as HTMLButtonElement;

      let selectFired = false;
      el.addEventListener("lr-select", () => {
        selectFired = true;
      });
      customButton.click();
      await nextFrame();
      expect(selectFired).to.be.false;
    });

    it("isolates a renderActions lr-dropdown/lr-menu's own lr-select from row selection on a real menu-item choice", async () => {
      const menuSelections: string[] = [];
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      el.renderActions = (thread) => html`
        <lr-dropdown id="menu-${thread.id}" placement="bottom-end">
          <button slot="trigger" type="button" aria-label="Conversation actions">
            ⋮
          </button>
          <lr-menu
            label="Conversation actions"
            @lr-select=${(e: CustomEvent<{ item: { value?: string } }>) => {
              // The consumer's own action handling for the menu choice -- attached directly to
              // the <lr-menu> this callback renders, exactly like a real integration would.
              menuSelections.push(e.detail.item.value ?? "");
            }}
          >
            <lr-menu-item value="delete" variant="danger">Delete</lr-menu-item>
          </lr-menu>
        </lr-dropdown>
      `;
      await el.updateComplete;
      await nextFrame();

      const row = dataRow(el, "t1");
      const dropdown = row.querySelector("lr-dropdown") as LyraDropdown;
      await dropdown.show();
      await dropdown.updateComplete;
      await nextFrame();
      const deleteItem = dropdown.querySelector(
        'lr-menu-item[value="delete"]'
      ) as HTMLElement;

      let selectFired = false;
      el.addEventListener("lr-select", () => {
        selectFired = true;
      });

      // A real interaction -- not a synthetic `lr-select` dispatch -- runs the menu item's own
      // click handling, which is what actually fires <lr-menu>'s own `lr-select` in real usage.
      deleteItem.click();
      await nextFrame();

      expect(
        selectFired,
        "choosing a renderActions menu action must not also select/open the conversation"
      ).to.equal(false);
      expect(
        menuSelections,
        "the consumer's own lr-select handling on the rendered <lr-menu> must still run"
      ).to.deep.equal(["delete"]);
    });

    it("still fires lr-select with the correct detail from a real click on the row itself (unaffected by the renderActions isolation above)", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      await nextFrame();
      const row = dataRow(el, "t1");

      const selectPromise = oneEvent(el, "lr-select");
      row.click();
      expect((await selectPromise).detail).to.deep.equal({
        conversationId: "t1",
      });
    });

    it("paints a real open menu in an earlier virtual row above the later rows it overlaps", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          grouping="none"
          style="block-size:240px"
          .threads=${threads.filter((thread) => !thread.archived)}
          .renderActions=${(thread: { id: string }) => html`
            <lr-dropdown
              id="menu-${thread.id}"
              placement="bottom-end"
            >
              <button
                slot="trigger"
                type="button"
                aria-label="Conversation actions"
              >
                ⋮
              </button>
              <lr-menu label="Conversation actions">
                <lr-menu-item id="item-${thread.id}" value="rename"
                  >Rename</lr-menu-item
                >
                <lr-menu-item value="delete" variant="danger">Delete</lr-menu-item>
              </lr-menu>
            </lr-dropdown>
          `}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      await nextFrame();

      const list = el.shadowRoot!.querySelector(
        "lr-virtual-list"
      ) as LyraVirtualList;
      const rowBoxes = [
        ...list.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]'),
      ];
        const firstMenu = dataRows(el)[0]!.querySelector<LyraDropdown>("lr-dropdown")!;
      const firstRowBox = rowBoxes.find((row) =>
        row.querySelector("#menu-p1")
      )!;
      expect(getComputedStyle(firstRowBox).zIndex).to.equal("auto");

      await firstMenu.show();
      await firstMenu.updateComplete;
      await nextFrame();
      expect(firstMenu.open).to.equal(true);
      expect(getComputedStyle(firstRowBox).zIndex).to.equal("1");

      const popupRect = firstMenu
        .shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!
        .getBoundingClientRect();
      const overlappingLaterRow = rowBoxes
        .filter((row) => row !== firstRowBox)
        .find((row) => {
          const rect = row.getBoundingClientRect();
          return (
            Math.min(popupRect.right, rect.right) >
              Math.max(popupRect.left, rect.left) &&
            Math.min(popupRect.bottom, rect.bottom) >
              Math.max(popupRect.top, rect.top)
          );
        });
      expect(overlappingLaterRow !== undefined).to.equal(true);

      const laterRect = overlappingLaterRow!.getBoundingClientRect();
      const x =
        (Math.max(popupRect.left, laterRect.left) +
          Math.min(popupRect.right, laterRect.right)) /
        2;
      const y =
        (Math.max(popupRect.top, laterRect.top) +
          Math.min(popupRect.bottom, laterRect.bottom)) /
        2;
      const topmost = list.shadowRoot!.elementFromPoint(x, y);
      expect(
        topmost === firstMenu ||
          (topmost !== null && firstMenu.contains(topmost))
      ).to.equal(true);
    });

    it('keeps both renderActions menu items visible beyond a short virtual viewport', async () => {
      const wrapper = await fixture<HTMLElement>(html`
        <div style="block-size:112px; inline-size:280px; display:flex; flex-direction:column; --lr-positioning-strategy:fixed">
          <nav style="block-size:80px; flex:none">Navigation above the thread list</nav>
          <lr-thread-list
            grouping="none"
            style="flex:1; min-block-size:0"
            .threads=${threads.filter((thread) => !thread.archived)}
            .renderActions=${(thread: { id: string }) => html`
              <lr-dropdown placement="bottom-end" style="--lr-transition-fast:0ms">
                <button slot="trigger" type="button" aria-label="Actions for ${thread.id}">⋮</button>
                <lr-menu label="Conversation actions">
                  <lr-menu-item value="rename">Rename</lr-menu-item>
                  <lr-menu-item value="delete">Delete</lr-menu-item>
                </lr-menu>
              </lr-dropdown>
            `}
          ></lr-thread-list>
        </div>
      `);
      const el = wrapper.querySelector('lr-thread-list') as LyraThreadList;
      await el.updateComplete;
      await nextFrame();

      const viewport = viewportEl(el);
      const viewportRect = viewport.getBoundingClientRect();
      expect(viewportRect.height).to.be.closeTo(32, 2);
      const row = dataRow(el, 'p1');
      const dropdown = row.querySelector('lr-dropdown') as LyraDropdown;
      const popup = dropdown.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
      const items = [...dropdown.querySelectorAll('lr-menu-item')];
      const trigger = dropdown.querySelector<HTMLElement>('[slot="trigger"]')!;
      expect(items).to.have.length(2);
      const triggerRect = trigger.getBoundingClientRect();
      expect(Math.min(triggerRect.bottom, viewportRect.bottom)).to.be.greaterThan(
        Math.max(triggerRect.top, viewportRect.top),
        'the partially clipped row action trigger still intersects the short viewport',
      );

      await dropdown.show();
      await waitUntil(() => popup.style.left !== '' && popup.getBoundingClientRect().height > 0);
      expect(popup.matches(':popover-open'), 'the inherited fixed strategy enters the top layer').to.be.true;
      expect(popup.getBoundingClientRect().height).to.be.greaterThan(48);

      const deleteRect = items[1]!.getBoundingClientRect();
      const hitX = deleteRect.left + deleteRect.width / 2;
      const hitY = deleteRect.top + deleteRect.height / 2;
      expect(hitY).to.be.greaterThan(viewportRect.bottom, 'Delete is painted below the short virtual viewport');
      expect(hitY).to.be.lessThan(window.innerHeight);
      const hitPath = deepElementFromPoint(document, hitX, hitY);
      expect(hitPath).to.include(items[1], 'Delete remains hit-testable outside the clipped list viewport');
      await dropdown.hide({ focusTrigger: false });
    });

    it("is re-invoked per row with the current thread on every render (not memoized)", async () => {
      const received: string[] = [];
      const localThreads = [
        { id: "t1", title: "Today thread", timestamp: now },
      ];
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${localThreads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      el.renderActions = (thread) => {
        received.push(thread.title);
        return html`<span class="custom-action">x</span>`;
      };
      await el.updateComplete;
      await nextFrame();
      // Virtual-list's own render passes (e.g. a measurement pass) can invoke `renderItem` more
      // than once even with no prop change -- the point under test isn't the exact call count, it's
      // that every invocation received the *current* thread, and that a later `threads` replacement
      // is reflected on the very next invocation rather than a stale/memoized value.
      expect(received.every((title) => title === "Today thread")).to.be.true;

      el.threads = [{ id: "t1", title: "Renamed thread", timestamp: now }];
      await el.updateComplete;
      await nextFrame();
      expect(received[received.length - 1]).to.equal("Renamed thread");
    });

    it("composes with wrapRow -- the custom actions still render inside the wrapped row", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      el.renderActions = (thread) =>
        html`<button
          type="button"
          class="custom-action"
          data-thread-id=${thread.id}
        >
          Rename
        </button>`;
      el.wrapRow = (thread, row) =>
        html`<div class="row-wrapper" data-thread-id=${thread.id}>${row}</div>`;
      await el.updateComplete;
      await nextFrame();
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      const wrapper = list.shadowRoot!.querySelector(
        '.row-wrapper[data-thread-id="t1"]'
      )!;
      expect(wrapper.querySelector(".custom-action")).to.exist;
    });
  });

  // A renderActions menu opens into the browser top layer. Chromium and WebKit then stop matching
  // `:hover` and `:focus-within` on the row while the pointer or focus is inside that popup, so a
  // row that reveals its menu trigger on hover/focus used to hide the trigger of the menu the user
  // was in -- and a `display`-based reveal also hid the menu itself, because a positioned popup is
  // concealed once its trigger stops being measurable. `row-item-base-menu-open` is the row state
  // that stays set for as long as the menu is open, however it was opened.
  describe("row menu-open state", () => {
    const menuThreads = [
      { id: "m1", title: "First thread", timestamp: now },
      { id: "m2", title: "Second thread", timestamp: now },
      { id: "m3", title: "Third thread", timestamp: now },
    ];

    async function menuRowFixture(reveal: "opacity" | "display") {
      const wrapper = await fixture<HTMLElement>(html`
        <div
          class="menu-open-${reveal}"
          style="block-size:400px; inline-size:320px; display:flex; flex-direction:column"
        >
          <style>
            /* The row's hover tint transitions; read it settled. */
            .menu-open-opacity lr-thread-list::part(row-item-base),
            .menu-open-display lr-thread-list::part(row-item-base) {
              transition: none;
            }
            .menu-open-opacity lr-thread-list::part(row-item-base):hover,
            .menu-open-opacity lr-thread-list::part(row-item-base):focus-within,
            .menu-open-opacity lr-thread-list::part(row-item-base-menu-open) {
              --test-row-actions-opacity: 1;
            }
            .menu-open-opacity lr-thread-list::part(row-actions) {
              opacity: var(--test-row-actions-opacity, 0);
            }
            .menu-open-display lr-thread-list::part(row-item-base):hover,
            .menu-open-display lr-thread-list::part(row-item-base):focus-within,
            .menu-open-display lr-thread-list::part(row-item-base-menu-open) {
              --test-row-actions-display: inline-flex;
            }
            .menu-open-display lr-thread-list::part(row-actions) {
              display: var(--test-row-actions-display, none);
            }
          </style>
          <lr-thread-list
            grouping="none"
            style="flex:1; min-block-size:0"
            .threads=${menuThreads}
            .renderActions=${(thread: { id: string }) => html`
              <lr-dropdown placement="bottom-end" style="--lr-transition-fast:0ms">
                <button slot="trigger" type="button" aria-label="Actions for ${thread.id}">⋮</button>
                <lr-menu label="Conversation actions">
                  <lr-menu-item value="rename">Rename</lr-menu-item>
                  <lr-menu-item value="archive">Archive</lr-menu-item>
                  <lr-menu-item value="delete">Delete</lr-menu-item>
                </lr-menu>
              </lr-dropdown>
            `}
          ></lr-thread-list>
        </div>
      `);
      const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
      await el.updateComplete;
      await nextFrame();
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      const item = dataRow(el, "m1");
      const base = item.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      const actions = item.querySelector<HTMLElement>('[part~="row-actions"]')!;
      const dropdown = item.querySelector("lr-dropdown") as LyraDropdown;
      const trigger = dropdown.querySelector<HTMLElement>('[slot="trigger"]')!;
      const popup = dropdown.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
      const menuItems = [...dropdown.querySelectorAll<HTMLElement>("lr-menu-item")];
      return { el, list, item, base, actions, dropdown, trigger, popup, menuItems };
    }

    const hasMenuOpenPart = (base: HTMLElement): boolean =>
      base.part.contains("base-menu-open");

    /** Moves the real pointer onto `target` and waits until the browser reports it hovered,
     *  without the reset-to-origin `hoverUntilMatched()` performs between attempts. */
    async function movePointerOnto(target: Element, message: string): Promise<void> {
      for (let attempt = 0; attempt < 4 && !target.matches(":hover"); attempt += 1) {
        const rect = target.getBoundingClientRect();
        await sendMouse({
          type: "move",
          position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
        });
        await waitUntil(() => target.matches(":hover"), message, { timeout: 1000 }).catch(
          () => undefined
        );
      }
      expect(target.matches(":hover"), message).to.equal(true);
    }

    afterEach(async () => {
      await resetMouse();
    });

    it("keeps a hover-revealed trigger visible and the row hover-tinted while the pointer is inside its open top-layer menu", async () => {
      const { item, base, actions, dropdown, trigger, popup, menuItems } =
        await menuRowFixture("opacity");
      const restingBackground = getComputedStyle(base).backgroundColor;
      expect(getComputedStyle(actions).opacity).to.equal("0");
      expect(hasMenuOpenPart(base)).to.equal(false);

      await hoverUntilMatched(trigger, "the pointer reached the row's menu trigger");
      await waitUntil(
        () => getComputedStyle(actions).opacity === "1",
        "hovering the row reveals its menu trigger"
      );
      await waitUntil(
        () => getComputedStyle(base).backgroundColor !== restingBackground,
        "hovering the row paints its hover tint"
      );
      const hoverBackground = getComputedStyle(base).backgroundColor;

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
        "the row menu opened"
      );

      const deleteItem = menuItems[2]!;
      const rowRect = item.getBoundingClientRect();
      const deleteRect = deleteItem.getBoundingClientRect();
      expect(deleteRect.top, "Delete sits below the row's own hover box").to.be.greaterThan(
        rowRect.bottom
      );
      await movePointerOnto(deleteItem, "the pointer reached the open menu's Delete item");

      await waitUntil(
        () => getComputedStyle(actions).opacity === "1",
        "the trigger of the open menu stays revealed while the pointer is inside the menu"
      );
      await waitUntil(
        () => getComputedStyle(base).backgroundColor === hoverBackground,
        "the row keeps its hover tint while the pointer is inside its menu"
      );
      expect(
        hasMenuOpenPart(base),
        "the row carries base-menu-open (row-item-base-menu-open) while its menu is open"
      ).to.equal(true);
      expect(dropdown.open, "moving into the menu does not close it").to.equal(true);

      await dropdown.hide({ focusTrigger: false });
      await waitUntil(() => !hasMenuOpenPart(base), "closing the menu clears the row state");
      await waitUntil(
        () => getComputedStyle(base).backgroundColor === restingBackground,
        "the hover tint goes once the menu closes with the pointer outside the row"
      );
      // Once the state clears, the reveal follows the row's own pseudo-classes again. Where focus
      // lands after a pointer-driven close is engine-specific (WebKit keeps it in the row).
      expect(getComputedStyle(actions).opacity).to.equal(
        base.matches(":hover, :focus-within") ? "1" : "0"
      );
    });

    it("keeps a display-revealed trigger laid out so its open menu stays visible once the pointer leaves the row", async () => {
      const { item, base, actions, dropdown, trigger, popup, menuItems } =
        await menuRowFixture("display");
      expect(getComputedStyle(actions).display).to.equal("none");

      await hoverUntilMatched(item, "the pointer reached the row");
      await waitUntil(
        () => getComputedStyle(actions).display !== "none",
        "hovering the row lays out its menu trigger"
      );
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
        "the row menu opened"
      );

      const deleteItem = menuItems[2]!;
      expect(deleteItem.getBoundingClientRect().top).to.be.greaterThan(
        item.getBoundingClientRect().bottom
      );
      await movePointerOnto(
        deleteItem,
        "the open menu stays visible and hit-testable once the pointer leaves the row for it"
      );
      expect(getComputedStyle(popup).visibility).to.equal("visible");
      expect(getComputedStyle(actions).display).to.not.equal("none");
      expect(hasMenuOpenPart(base)).to.equal(true);
      expect(dropdown.open).to.equal(true);
      await dropdown.hide({ focusTrigger: false });
    });

    it("keeps a focus-revealed trigger visible while keyboard focus is inside the open menu, and arrow keys stay in that menu", async () => {
      const { list, base, actions, dropdown, trigger, menuItems } =
        await menuRowFixture("opacity");
      const focused = (target: Element): boolean => list.shadowRoot!.activeElement === target;

      await focusByKeyboard(trigger);
      await waitUntil(
        () => getComputedStyle(actions).opacity === "1",
        "keyboard focus on the trigger reveals it"
      );
      await sendKeys({ press: "Enter" });
      await waitUntil(
        () => dropdown.open && focused(menuItems[0]!),
        "Enter opens the row menu and focuses its first item"
      );
      await waitUntil(
        () => getComputedStyle(actions).opacity === "1",
        "the trigger stays revealed while focus is inside its open menu"
      );
      expect(
        hasMenuOpenPart(base),
        "the row carries base-menu-open while keyboard focus is inside its menu"
      ).to.equal(true);

      await sendKeys({ press: "ArrowDown" });
      await waitUntil(
        () => focused(menuItems[1]!),
        "ArrowDown moves to the next menu item instead of the next conversation row"
      );
      expect(dropdown.open).to.equal(true);
      expect(hasMenuOpenPart(base)).to.equal(true);

      await sendKeys({ press: "Escape" });
      await waitUntil(() => !dropdown.open, "Escape closes the menu");
      await waitUntil(() => focused(trigger), "Escape returns focus to the trigger");
      await waitUntil(() => !hasMenuOpenPart(base), "closing the menu clears the row state");
      expect(getComputedStyle(actions).opacity).to.equal("1");
    });
  });

  describe("wrapRow", () => {
    it("renders the built-in row unwrapped when unset (default)", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      await nextFrame();
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      // Boolean comparison, not a direct DOM-element assertion -- see this repo's own documented
      // chai/loupe DOM-node-serialization hang pitfall in AGENTS.md's testing conventions.
      expect(list.shadowRoot!.querySelector(".row-wrapper") === null).to.be
        .true;
      expect(dataRow(el, "t1").label).to.equal("Today thread");
    });

    it("lets wrapRow wrap the built-in row with host-supplied content that has no home in its own slots (e.g. a leading purpose icon)", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      el.wrapRow = (thread, row) =>
        html`<div class="row-wrapper" data-thread-id=${thread.id}>
          <span class="purpose-icon">*</span>${row}
        </div>`;
      await el.updateComplete;
      await nextFrame();
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      const wrapper = list.shadowRoot!.querySelector(
        '.row-wrapper[data-thread-id="t1"]'
      );
      expect(wrapper !== null).to.be.true;
      expect(wrapper!.querySelector(".purpose-icon")!.textContent).to.equal(
        "*"
      );
      // The wrapped lr-conversation-item is still the real, functional row -- not a static copy.
      const wrappedRow = wrapper!.querySelector(
        "lr-conversation-item"
      ) as LyraConversationItem;
      expect(wrappedRow.label).to.equal("Today thread");
    });

    it("still fires lr-select from a wrapped row", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      el.wrapRow = (_thread, row) =>
        html`<div class="row-wrapper">${row}</div>`;
      await el.updateComplete;
      await nextFrame();
      const row = dataRow(el, "t1");
      const selectPromise = oneEvent(el, "lr-select");
      row.dispatchEvent(
        new CustomEvent("lr-select", { bubbles: true, composed: true })
      );
      expect((await selectPromise).detail).to.deep.equal({
        conversationId: "t1",
      });
    });
  });

  describe("search", () => {
    it("filters synchronously and fires lr-filter-change with the match count", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          searchable
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      const input = el.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;

      const eventPromise = oneEvent(el, "lr-filter-change");
      input.value = "today";
      input.dispatchEvent(new Event("input"));
      const ev = await eventPromise;
      expect(ev.detail).to.deep.equal({ text: "today", matchCount: 1 });
    });

    it("drops records without a string title before filtering", async () => {
      const el = (await fixture(html`
        <lr-thread-list
          style="block-size:400px"
          searchable
          grouping="none"
          .threads=${[
            { id: "missing" },
            { id: "null", title: null },
            { id: "valid", title: "Valid match" },
          ] as unknown as Array<{ id: string; title: string }>}
        ></lr-thread-list>
      `)) as LyraThreadList;
      const input = el.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;
      input.value = "valid";
      input.dispatchEvent(new Event("input"));
      await el.updateComplete;

      expect(renderedThreadIds(el)).to.deep.equal(["valid"]);
    });

    it("matches against excerpt too, case-insensitively", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          searchable
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      const input = el.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;
      input.value = "HELLO";
      input.dispatchEvent(new Event("input"));
      await el.updateComplete;
      expect(renderedThreadIds(el)).to.deep.equal(["t1"]);
    });

    it("case-folds search with the effective locale and locale-formats announced match counts", async () => {
      const el = (await fixture(html`
        <lr-thread-list
          lang="tr-u-nu-arab"
          style="block-size:400px"
          searchable
          grouping="none"
          .threads=${[
            { id: "one", title: "ISPARTA" },
            { id: "two", title: "IĞDIR" },
          ]}
          .strings=${{ threadListMatchAnnounce: "MATCHES {count}", noMatches: 'Empty results' }}
        ></lr-thread-list>
      `)) as LyraThreadList;
      const liveRegion = el.shadowRoot!.querySelector("lr-live-region")!;
      liveRegion.throttleMs = 0;
      await liveRegion.updateComplete;
      const input = el.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;
      input.value = "ı";
      input.dispatchEvent(new Event("input"));
      await el.updateComplete;
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      expect(renderedThreadIds(el)).to.deep.equal(["one", "two"]);
      const region = liveRegion.shadowRoot!.querySelector('[part="region"]')!;
      expect(region.textContent).to.equal(
        `MATCHES ${new Intl.NumberFormat("tr-u-nu-arab").format(2)}`
      );
      el.addEventListener('lr-filter-change', () => { el.threads = []; }, { once: true });
      input.value = 'i';
      input.dispatchEvent(new Event('input'));
      await waitUntil(() => region.textContent === `MATCHES ${new Intl.NumberFormat("tr-u-nu-arab").format(0)}`,
        'announced the replacement data count');
    });

    it("does not announce a match count when the search field is cleared back to empty", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          searchable
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      const liveRegion = el.shadowRoot!.querySelector(
        "lr-live-region"
      ) as HTMLElement & { announce: (message: string) => void };
      const calls: string[] = [];
      const originalAnnounce = liveRegion.announce.bind(liveRegion);
      liveRegion.announce = (message: string) => {
        calls.push(message);
        originalAnnounce(message);
      };
      const input = el.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;

      input.value = "today";
      input.dispatchEvent(new Event("input"));
      await el.updateComplete;
      expect(calls).to.have.lengthOf(1);

      input.value = "";
      input.dispatchEvent(new Event("input"));
      await el.updateComplete;
      expect(calls, "clearing the query back to empty must not announce").to
        .have.lengthOf(1);
    });

    it("supports a custom filter override", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          searchable
          .threads=${threads}
          .filter=${(t: { id: string }, q: string) => t.id.includes(q)}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      const input = el.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;
      input.value = "p1";
      input.dispatchEvent(new Event("input"));
      await el.updateComplete;
      expect(renderedThreadIds(el)).to.deep.equal(["p1"]);
    });

    it("shows threadListEmpty with no query and noMatches once a query has zero results", async () => {
      const el = (await fixture(
        html`<lr-thread-list searchable .threads=${[]}></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      expect(
        el.shadowRoot!.querySelector('[part="empty"]')!.textContent?.trim()
      ).to.equal("No conversations yet");

      const withThreads = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          searchable
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await withThreads.updateComplete;
      const input = withThreads.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;
      input.value = "zzz-no-match";
      input.dispatchEvent(new Event("input"));
      await withThreads.updateComplete;
      expect(
        withThreads
          .shadowRoot!.querySelector('[part="empty"]')!
          .textContent?.trim()
      ).to.equal("No matches");
    });

    it("ArrowDown from the search field moves focus into the first row", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          searchable
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      await nextFrame();
      const input = el.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;
      input.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowDown",
          bubbles: true,
          composed: true,
        })
      );
      await el.updateComplete;
        const firstRow = dataRows(el)[0]!;
      expect(firstRow.shadowRoot!.activeElement != null).to.equal(true);
    });

    it("ignores a modified or composing ArrowDown in the search field", async () => {
      const el = (await fixture(
        html`<lr-thread-list style="block-size:400px" searchable .threads=${threads}></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      await nextFrame();
      const input = el.shadowRoot!.querySelector('[part="search-input"]') as HTMLInputElement;
      for (const init of [{ altKey: true }, { ctrlKey: true }, { isComposing: true }]) {
        const event = new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, composed: true, cancelable: true, ...init });
        input.dispatchEvent(event);
        expect(event.defaultPrevented).to.equal(false);
      }
      expect(el.shadowRoot!.activeElement === input || el.shadowRoot!.activeElement == null).to.equal(true);
    });

    it("scrolls back to and focuses the first row when ArrowDown starts from a virtualized search result window", async () => {
      const wrapper = await fixture(html`
        <div>
          <style>
            lr-thread-list::part(row) {
              block-size: 48px;
              overflow: hidden;
            }
          </style>
          <lr-thread-list
            style="block-size:200px"
            grouping="none"
            searchable
            .threads=${manyThreads.slice(0, 20)}
          ></lr-thread-list>
        </div>
      `);
      const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
      await el.updateComplete;
      await nextFrame();

      const list = el.shadowRoot!.querySelector("lr-virtual-list") as LyraVirtualList;
      list.scrollToIndex(10, { align: "start", behavior: "auto" });
      await nextFrame();
      await list.updateComplete;
      expect(dataRows(el).some((row) => row.conversationId === "m0")).to.equal(false);
      expect(viewportEl(el).scrollTop).to.be.greaterThan(0);

      const input = el.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;
      await focusByKeyboard(input);
      input.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowDown",
          bubbles: true,
          composed: true,
        })
      );

      await waitUntil(
        () =>
          dataRows(el).some(
            (row) =>
              row.conversationId === "m0" &&
              row.shadowRoot!.activeElement?.getAttribute("part") ===
                "select-button"
          ),
        "ArrowDown from search did not scroll to and focus the first thread",
        { timeout: 3000 }
      );
      expect(viewportEl(el).scrollTop).to.equal(0);
    });

    it("colors the search-input's placeholder text instead of leaving the UA default", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          searchable
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      const input = el.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;
      const placeholderStyle = getComputedStyle(input, "::placeholder");

      // Resolve the --lr-color-text-quiet token the same way the stylesheet does, via a probe
      // element in the same shadow tree, rather than hardcoding an expected color string.
      const probe = document.createElement("span");
      probe.setAttribute("style", "color: var(--lr-color-text-quiet)");
      el.shadowRoot!.appendChild(probe);
      const expectedColor = getComputedStyle(probe).color;
      probe.remove();

      expect(placeholderStyle.color).to.equal(expectedColor);
    });

    it("bridges native focus/blur on the search input to the host, since neither crosses the shadow boundary on its own", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          searchable
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      const input = el.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;

      const focusPromise = oneEvent(el, "focus");
      input.dispatchEvent(new FocusEvent("focus"));
      await focusPromise;

      const blurPromise = oneEvent(el, "blur");
      input.dispatchEvent(new FocusEvent("blur"));
      await blurPromise;
    });

    describe("clear button", () => {
      it("does not render while the search field is empty", async () => {
        const el = (await fixture(
          html`<lr-thread-list
            style="block-size:400px"
            searchable
            .threads=${threads}
          ></lr-thread-list>`
        )) as LyraThreadList;
        await el.updateComplete;
        expect(
          el.shadowRoot!.querySelector('[part="clear-button"]') === null
        ).to.be.true;
      });

      it("renders a keyboard-reachable button with a localized accessible name once the field has a value", async () => {
        const el = (await fixture(
          html`<lr-thread-list
            style="block-size:400px"
            searchable
            .threads=${threads}
          ></lr-thread-list>`
        )) as LyraThreadList;
        await el.updateComplete;
        const input = el.shadowRoot!.querySelector(
          '[part="search-input"]'
        ) as HTMLInputElement;
        input.value = "today";
        input.dispatchEvent(new Event("input"));
        await el.updateComplete;

        const clearButton = el.shadowRoot!.querySelector<HTMLButtonElement>(
          '[part="clear-button"]'
        );
        expect(clearButton).to.not.equal(null);
        expect(clearButton!.tagName).to.equal("BUTTON");
        expect(clearButton!.getAttribute("aria-label")).to.equal("Clear");
        expect(clearButton!.tabIndex).to.equal(0);
        await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
        await expectLabelInName(el, reviewComponentLabels(
          el, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
          'The conversation title labels the action; preview text and timestamp describe the conversation.',
        ));
      });

      it("respects a .strings override for its accessible name, proving it is not a hardcoded fallback", async () => {
        const el = (await fixture(
          html`<lr-thread-list
            style="block-size:400px"
            searchable
            .threads=${threads}
            .strings=${{ clear: "Effacer" }}
          ></lr-thread-list>`
        )) as LyraThreadList;
        await el.updateComplete;
        const input = el.shadowRoot!.querySelector(
          '[part="search-input"]'
        ) as HTMLInputElement;
        input.value = "today";
        input.dispatchEvent(new Event("input"));
        await el.updateComplete;
        expect(
          el.shadowRoot!
            .querySelector('[part="clear-button"]')!
            .getAttribute("aria-label")
        ).to.equal("Effacer");
      });

      it("clears the field, fires lr-filter-change with the full match count, hides itself again, and keeps focus on the input", async () => {
        const el = (await fixture(
          html`<lr-thread-list
            style="block-size:400px"
            searchable
            .threads=${threads}
          ></lr-thread-list>`
        )) as LyraThreadList;
        await el.updateComplete;
        const input = el.shadowRoot!.querySelector(
          '[part="search-input"]'
        ) as HTMLInputElement;
        input.value = "today";
        input.dispatchEvent(new Event("input"));
        await el.updateComplete;

        const filterPromise = oneEvent(el, "lr-filter-change");
        const clearButton = el.shadowRoot!.querySelector<HTMLButtonElement>(
          '[part="clear-button"]'
        )!;
        clearButton.click();
        expect((await filterPromise).detail).to.deep.equal({
          text: "",
          matchCount: 3, // the three non-archived fixture threads; withArchived defaults to false
        });
        await el.updateComplete;

        expect(input.value).to.equal("");
        expect(
          el.shadowRoot!.querySelector('[part="clear-button"]') === null
        ).to.be.true;
        expect(
          el.shadowRoot!.activeElement === input,
          "focus should remain on the input"
        ).to.be.true;
      });

      it("emits lr-query-change instead, in slotted mode", async () => {
        const el = (await fixture(
          html`<lr-thread-list searchable>
            <lr-conversation-item
              label="Slotted"
              conversation-id="slotted"
            ></lr-conversation-item>
          </lr-thread-list>`
        )) as LyraThreadList;
        await el.updateComplete;
        const input = el.shadowRoot!.querySelector(
          '[part="search-input"]'
        ) as HTMLInputElement;
        input.value = "hello";
        input.dispatchEvent(new Event("input"));
        await el.updateComplete;

        const queryPromise = oneEvent(el, "lr-query-change");
        el.shadowRoot!
          .querySelector<HTMLButtonElement>('[part="clear-button"]')!
          .click();
        expect((await queryPromise).detail).to.deep.equal({ text: "" });
      });
    });
  });

  it("ArrowDown/ArrowUp rove focus across rendered rows", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
        grouping="none"
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const rows = dataRows(el);
      const firstOption = rows[0]!.shadowRoot!.querySelector(
      '[part="select-button"]'
    ) as HTMLElement;
    firstOption.focus();

    el.shadowRoot!.querySelector('[part="list"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        composed: true,
      })
    );
    await nextFrame();
      const secondOption = rows[1]!.shadowRoot!.querySelector(
      '[part="select-button"]'
    );
    expect(document.activeElement != null).to.equal(true); // focus moved somewhere inside the shadow tree
      expect(rows[1]!.shadowRoot!.activeElement === secondOption).to.equal(true);
  });

  it("ArrowUp roves focus to the previous rendered row", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
        grouping="none"
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const rows = dataRows(el);
      const secondOption = rows[1]!.shadowRoot!.querySelector(
      '[part="select-button"]'
    ) as HTMLElement;
    secondOption.focus();

    el.shadowRoot!.querySelector('[part="list"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowUp",
        bubbles: true,
        composed: true,
      })
    );
    await nextFrame();
      const firstOption = rows[0]!.shadowRoot!.querySelector(
      '[part="select-button"]'
    );
      expect(rows[0]!.shadowRoot!.activeElement === firstOption).to.equal(true);
  });

  it("ArrowUp with no row focused jumps to the last rendered row", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
        grouping="none"
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const rows = dataRows(el);

    el.shadowRoot!.querySelector('[part="list"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowUp",
        bubbles: true,
        composed: true,
      })
    );
    await nextFrame();
      const lastRow = rows[rows.length - 1]!;
    const lastOption = lastRow.shadowRoot!.querySelector(
      '[part="select-button"]'
    );
    expect(lastRow.shadowRoot!.activeElement === lastOption).to.equal(true);
  });

  it("skips a row whose wrapRow ancestor is inert instead of stranding arrow focus", async () => {
    const el = (await fixture(html`
      <lr-thread-list
        style="block-size:400px"
        grouping="none"
        .threads=${[
          { id: "first", title: "First" },
          { id: "inert-middle", title: "Unavailable" },
          { id: "third", title: "Third" },
        ]}
        .wrapRow=${(thread: { id: string }, row: unknown) =>
          thread.id === "inert-middle" ? html`<div inert>${row}</div>` : row}
      ></lr-thread-list>
    `)) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    dataRow(el, "first")
      .shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!
      .focus();

    el.shadowRoot!.querySelector('[part="list"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        composed: true,
      })
    );
    await nextFrame();

    const focusedId =
      dataRows(el).find(
        (row) =>
          row.shadowRoot!.activeElement?.getAttribute("part") ===
          "select-button"
      )?.conversationId ?? "none";
    expect(focusedId).to.equal("third");
  });

  it("does not reinterpret row-navigation keys originating on a group toggle", async () => {
    const el = (await fixture(html`
      <lr-thread-list
        style="block-size:400px"
        grouping="custom"
        .threads=${[
          { id: "a", title: "Alpha", group: "first" },
          { id: "b", title: "Beta", group: "second" },
        ]}
        .groupBy=${(thread: { group: string }) => thread.group}
      ></lr-thread-list>
    `)) as LyraThreadList;
    await nextFrame();
    const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
    const toggles = [
      ...list.shadowRoot!.querySelectorAll<HTMLButtonElement>(
        '[part~="group-toggle"]'
      ),
    ];
    toggles[1]!.focus();
    toggles[1]!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        composed: true,
      })
    );
    expect(list.shadowRoot!.activeElement?.textContent?.trim()).to.contain(
      "second"
    );
  });

  it("prefers threads (data mode) when both threads and slotted content are supplied", async () => {
    const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
    const previousWarnings = runtime.litIssuedWarnings;
    const originalWarn = console.warn;
    const calls: unknown[][] = [];
    delete runtime.litIssuedWarnings;
    console.warn = (...args: unknown[]) => calls.push(args);
    try {
      const el = (await fixture(
        html`<lr-thread-list style="block-size:400px" .threads=${threads}
          ><lr-conversation-item label="ignored"></lr-conversation-item
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(true);
      expect(calls).to.deep.equal([]);
    } finally {
      if (previousWarnings === undefined) delete runtime.litIssuedWarnings;
      else runtime.litIssuedWarnings = previousWarnings;
      console.warn = originalWarn;
    }
  });
});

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

// 60 rows: comfortably more than any viewport under test can show at once, so the internal
// virtual list always has something to scroll regardless of which container height is applied.
const manyThreads = Array.from({ length: 60 }, (_, i) => ({
  id: `m${i}`,
  title: `Thread ${i}`,
  timestamp: now,
}));

/** The internal `lr-virtual-list`'s real scroll container -- the box whose height decides how much
 *  of the list is visible at once. */
function viewportEl(el: LyraThreadList): HTMLElement {
  const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
  return list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
}

/** `--lr-virtual-list-height`'s shipped default (`var(--lr-size-24rem)`) in px, resolved against
 *  the document's real root font size rather than hardcoding 384. */
function defaultViewportPx(): number {
  return 24 * parseFloat(getComputedStyle(document.documentElement).fontSize);
}

describe("internal virtual-list sizing", () => {
  // Regression guard, written before the sizing fix: an auto-height container gives the host no
  // resolvable height, so anything percentage-based (`--lr-virtual-list-height: 100%`) either
  // collapses the viewport to 0 or lets it grow to the full un-virtualized content height. The
  // shipped 24rem default has to survive there byte-for-byte.
  it("keeps the shipped 24rem viewport default in an auto-height container", async () => {
    const wrapper = await fixture(html`
      <div style="display:flex; flex-direction:column;">
        <lr-thread-list
          grouping="none"
          .threads=${manyThreads}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    expect(viewportEl(el).getBoundingClientRect().height).to.be.closeTo(
      defaultViewportPx(),
      1
    );
  });

  it("keeps a non-zero viewport in an auto-height container with zero rows", async () => {
    const wrapper = await fixture(html`
      <div style="display:flex; flex-direction:column;">
        <lr-thread-list
          grouping="none"
          .threads=${[{ id: "only", title: "Only", timestamp: now }]}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    expect(viewportEl(el).getBoundingClientRect().height).to.be.closeTo(
      defaultViewportPx(),
      1
    );
  });

  it("scrolls over the full height of a bounded flex pane with no consumer CSS", async () => {
    const wrapper = await fixture(html`
      <div style="block-size:700px; display:flex; flex-direction:column;">
        <lr-thread-list
          grouping="none"
          .threads=${manyThreads}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const viewport = viewportEl(el);
    expect(viewport.getBoundingClientRect().height).to.be.closeTo(700, 1);
    expect(viewport.scrollHeight).to.be.greaterThan(viewport.clientHeight);
  });

  it("shrinks below the 24rem default when the bounded pane is shorter than it", async () => {
    const wrapper = await fixture(html`
      <div style="block-size:200px; display:flex; flex-direction:column;">
        <lr-thread-list
          grouping="none"
          .threads=${manyThreads}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    expect(viewportEl(el).getBoundingClientRect().height).to.be.closeTo(200, 1);
  });

  it("leaves room for the search field when searchable", async () => {
    const wrapper = await fixture(html`
      <div style="block-size:700px; display:flex; flex-direction:column;">
        <lr-thread-list
          searchable
          grouping="none"
          .threads=${manyThreads}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const searchHeight = (
      el.shadowRoot!.querySelector('[part="search"]') as HTMLElement
    ).getBoundingClientRect().height;
    expect(searchHeight).to.be.greaterThan(0);
    expect(viewportEl(el).getBoundingClientRect().height).to.be.closeTo(
      700 - searchHeight,
      1
    );
  });
});

describe("wrapRow row-wrapper part", () => {
  /** Every rendered `[part="row"]` box height in document order -- the boxes `lr-virtual-list`
   *  itself measures with its `ResizeObserver` to build the windowing offsets. */
  function rowBoxHeights(el: LyraThreadList): number[] {
    const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
    return [...list.shadowRoot!.querySelectorAll('[part="row"]')].map((row) =>
      Number(row.getBoundingClientRect().height.toFixed(2))
    );
  }

  async function mount(
    wrapRow?: LyraThreadList["wrapRow"]
  ): Promise<LyraThreadList> {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        grouping="none"
        .threads=${manyThreads.slice(0, 12)}
      ></lr-thread-list>`
    )) as LyraThreadList;
    if (wrapRow) el.wrapRow = wrapRow;
    await el.updateComplete;
    await nextFrame();
    return el;
  }

  // Written first: the library-added wrapper was originally omitted precisely because a new
  // element inside `[part="row"]` risks becoming a competing layout box and changing what the
  // virtual list measures. A plain, unstyled block wrapper contributes exactly its child's height,
  // so every measured row box must stay identical to the no-`wrapRow` baseline.
  it("does not change measured row heights versus a no-wrapRow baseline", async () => {
    const baseline = rowBoxHeights(await mount());
    const wrapped = rowBoxHeights(await mount((_thread, row) => row));
    expect(baseline.length).to.be.greaterThan(0);
    expect(wrapped).to.deep.equal(baseline);
  });

  it('wraps wrapRow output in part="row-wrapper", reachable through the exportparts alias', async () => {
    const wrapper = await fixture(html`
      <div>
        <style>
          lr-thread-list::part(row-wrapper) {
            background-color: rgb(9, 8, 7);
          }
        </style>
        <lr-thread-list
          style="block-size:400px"
          grouping="none"
          .threads=${manyThreads.slice(0, 3)}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    el.wrapRow = (thread, row) =>
      html`<span data-thread-id=${thread.id}>${row}</span>`;
    await el.updateComplete;
    await nextFrame();
    const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
    const wrappers = [
      ...list.shadowRoot!.querySelectorAll<HTMLElement>(
        '[part~="row-wrapper"]'
      ),
    ];
    expect(wrappers.length).to.equal(3);
      expect(wrappers[0]!.querySelector("span[data-thread-id]") === null).to.be
        .false;
      expect(getComputedStyle(wrappers[0]!).backgroundColor).to.equal(
      "rgb(9, 8, 7)"
    );
    expect(list.getAttribute("exportparts")).to.contain(
      "row-wrapper:row-wrapper"
    );
  });

  it("adds no wrapper at all when wrapRow is unset", async () => {
    const el = await mount();
    const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
    expect(list.shadowRoot!.querySelector('[part~="row-wrapper"]') === null).to
      .be.true;
  });

  it("never wraps group headers -- the part is row-only", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
      ></lr-thread-list>`
    )) as LyraThreadList;
    el.wrapRow = (_thread, row) => row;
    await el.updateComplete;
    await nextFrame();
    const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
    const headers = [
      ...list.shadowRoot!.querySelectorAll('[part~="group-header"]'),
    ];
    expect(headers.length).to.be.greaterThan(0);
    expect(
      headers.every(
        (header) => header.closest('[part~="row-wrapper"]') === null
      )
    ).to.be.true;
  });

  it('still resolves rows and their [part="select-button"] through the extra wrapper level', async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        searchable
        grouping="none"
        .threads=${manyThreads.slice(0, 6)}
      ></lr-thread-list>`
    )) as LyraThreadList;
    el.wrapRow = (_thread, row) => html`<span>${row}</span>`;
    await el.updateComplete;
    await nextFrame();
    const rows = dataRows(el);
    expect(rows.length).to.be.greaterThan(1);

    const input = el.shadowRoot!.querySelector(
      '[part="search-input"]'
    ) as HTMLInputElement;
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        composed: true,
      })
    );
    await el.updateComplete;
    expect(
        rows[0]!.shadowRoot!.activeElement ===
          rows[0]!.shadowRoot!.querySelector('[part="select-button"]')
    ).to.equal(true);

    el.shadowRoot!.querySelector('[part="list"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        composed: true,
      })
    );
    await nextFrame();
    expect(
        rows[1]!.shadowRoot!.activeElement ===
          rows[1]!.shadowRoot!.querySelector('[part="select-button"]')
    ).to.equal(true);
  });

  it("is accessible with wrapped rows", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        searchable
        grouping="none"
        .threads=${manyThreads.slice(0, 6)}
        .rowActions=${["pin", "archive", "delete"]}
      ></lr-thread-list>`
    )) as LyraThreadList;
    el.wrapRow = (thread, row) =>
      html`<span data-thread-id=${thread.id}>${row}</span>`;
    await el.updateComplete;
    await nextFrame();
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
      'The conversation title labels the action; preview text and timestamp describe the conversation.',
    ));
  });
});

// In data mode this component builds the `<lr-conversation-item>` rows itself, two shadow roots
// deep (thread-list -> lr-virtual-list -> lr-conversation-item), so none of the item's own eleven
// parts were reachable from outside -- unlike slotted mode, where the consumer owns the element and
// can style all of them. Row density in particular lives entirely in unreachable declarations
// (`:host { font-size }` and `[part="base"] { padding }`), which forced consumers onto
// `::part(row) { --lr-theme-*: … }`: a whole-subtree retheme that also shrinks everything nested in
// the row, `renderActions` popups included.
describe("data-mode row part forwarding", () => {
  const injected: HTMLStyleElement[] = [];

  function injectStyle(cssText: string): void {
    const style = document.createElement("style");
    style.textContent = cssText;
    document.head.append(style);
    injected.push(style);
  }

  afterEach(() => {
    for (const style of injected.splice(0)) style.remove();
  });

  const probeThreads = [
    { id: "t1", title: "Today thread", excerpt: "hello there", timestamp: now },
  ];

  async function mountRow(): Promise<{
    el: LyraThreadList;
    row: LyraConversationItem;
  }> {
    const el = (await fixture(
      html`<lr-thread-list
        grouping="none"
        .threads=${probeThreads}
        .renderStart=${() => html`<span>L</span>`}
        .renderMeta=${() => html`<span>M</span>`}
        .renderActions=${() =>
          html`<span
            class="probe"
            style="padding-block: var(--lr-space-s); font-size: var(--lr-font-size-md-sm)"
            >⋯</span
          >`}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const row = dataRow(el, "t1");
    await row.updateComplete;
    return { el, row };
  }

  function partEl(row: LyraConversationItem, name: string): HTMLElement {
    return row.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
  }

  it("forwards every lr-conversation-item part out under the row-item-* namespace", async () => {
    // `row-item-*`, not `row-*`: the existing `row-start`/`row-content`/`row-meta`/`row-actions`/
    // `row-wrapper` parts wrap *callback output* this component renders, which is a different thing
    // from the item's own internals -- four of the eleven names would otherwise collide outright.
    const names = [
      "base",
      "select-button",
      "start",
      "content",
      "label",
      "excerpt",
      "meta",
      "timestamp",
      "rename-button",
      "actions",
    ];
    injectStyle(
      names
        .map(
          (name, i) =>
            `lr-thread-list::part(row-item-${name}) { padding-block-start: ${
              i + 1
            }px; }`
        )
        .join("\n")
    );
    const { row } = await mountRow();
    for (const [i, name] of names.entries()) {
      expect(
        getComputedStyle(partEl(row, name)).paddingBlockStart,
        `row-item-${name}`
      ).to.equal(`${i + 1}px`);
    }
  });

  it("forwards the rename input part, which only exists while a row is being renamed", async () => {
    injectStyle(
      "lr-thread-list::part(row-item-label-input) { padding-block-start: 7px; }"
    );
    const { row } = await mountRow();
    partEl(row, "rename-button").click();
    await row.updateComplete;
    expect(
      getComputedStyle(partEl(row, "label-input")).paddingBlockStart
    ).to.equal("7px");
  });

  it("lets a consumer set row density through ::part() without touching --lr-theme-*", async () => {
    const before = await mountRow();
    const baselineProbe = getComputedStyle(
      before.row.querySelector<HTMLElement>(".probe")!
    );
    const baselineProbePadding = baselineProbe.paddingBlockStart;
    const baselineProbeFontSize = baselineProbe.fontSize;
    expect(baselineProbePadding).to.not.equal("2px");

    injectStyle(`
      lr-thread-list::part(row-item-base) { padding-block: 2px; }
      lr-thread-list::part(row-item-label) { font-size: 12px; }
    `);
    const { row } = await mountRow();

    expect(getComputedStyle(partEl(row, "base")).paddingBlockStart).to.equal(
      "2px"
    );
    expect(getComputedStyle(partEl(row, "label")).fontSize).to.equal("12px");
    // The exact collateral damage the --lr-theme-* workaround caused: a control rendered by
    // `renderActions` must keep its own spacing and type scale.
    const probe = getComputedStyle(row.querySelector<HTMLElement>(".probe")!);
    expect(probe.paddingBlockStart).to.equal(baselineProbePadding);
    expect(probe.fontSize).to.equal(baselineProbeFontSize);
  });

  it("does not leak a --lr-theme-* input set through ::part(row) into renderActions content", async () => {
    // A layer input only takes effect on a theme scope; a part rule is not one, so the old
    // part-scoped way of setting density no longer reaches the content a consumer renders.
    injectStyle("lr-thread-list::part(row) { --lr-theme-space-s: 2px; }");
    const { row } = await mountRow();

    expect(
      getComputedStyle(row.querySelector<HTMLElement>(".probe")!)
        .paddingBlockStart
    ).to.not.equal("2px");
  });

  it("is accessible with a part-styled dense row and a renderActions control", async () => {
    injectStyle(`
      lr-thread-list::part(row-item-base) { padding-block: 2px; }
      lr-thread-list::part(row-item-label) { font-size: 12px; }
    `);
    const { el } = await mountRow();
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
      'The conversation title labels the action; preview text and timestamp describe the conversation.',
    ));
  });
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

describe("keyboard navigation past the rendered window", () => {
  async function mountKeyboardWindow(): Promise<LyraThreadList> {
    const wrapper = await fixture(html`
      <div>
        <style>
          lr-thread-list::part(row) {
            block-size: 48px;
            overflow: hidden;
          }
        </style>
        <lr-thread-list
          style="block-size:200px"
          grouping="none"
          searchable
          .threads=${manyThreads.slice(0, 20)}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    await nextFrame();
    await el.updateComplete;
    return el;
  }

  function startPastRenderedEdge(el: LyraThreadList): string {
    const rendered = dataRows(el);
    const last = rendered[rendered.length - 1]!;
    (
      last.shadowRoot!.querySelector('[part="select-button"]') as HTMLElement
    ).focus();
    el.shadowRoot!.querySelector('[part="list"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        composed: true,
      })
    );
    return rendered[0]!.conversationId;
  }

  it("moves Home and End to the complete model boundaries from a middle virtual window", async () => {
    const el = await mountKeyboardWindow();
    const list = el.shadowRoot!.querySelector(
      "lr-virtual-list"
    ) as LyraVirtualList;
    const listRegion = el.shadowRoot!.querySelector('[part="list"]')!;

    const focusMiddleWindow = async (): Promise<void> => {
      list.scrollToIndex(10, { align: "start", behavior: "auto" });
      await nextFrame();
      await list.updateComplete;
      const middle = dataRows(el).find(
        (row) => row.conversationId !== "m0" && row.conversationId !== "m19"
      )!;
      middle
        .shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!
        .focus();
    };

    await focusMiddleWindow();
    listRegion.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Home",
        bubbles: true,
        composed: true,
      })
    );
    await waitUntil(
      () =>
        dataRows(el).some(
          (row) =>
            row.conversationId === "m0" &&
            row.shadowRoot!.activeElement?.getAttribute("part") ===
              "select-button"
        ),
      "Home did not focus the first full-model thread",
      { timeout: 3000 }
    );

    await focusMiddleWindow();
    listRegion.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "End",
        bubbles: true,
        composed: true,
      })
    );
    await waitUntil(
      () =>
        dataRows(el).some(
          (row) =>
            row.conversationId === "m19" &&
            row.shadowRoot!.activeElement?.getAttribute("part") ===
              "select-button"
        ),
      "End did not focus the last full-model thread",
      { timeout: 3000 }
    );
  });

  it("skips collapsed groups and unavailable endpoint rows for full-model Home and End", async () => {
    const groupedThreads = [
      {
        id: "hidden-first",
        title: "Collapsed first",
        group: "collapsed-first",
      },
      ...Array.from({ length: 20 }, (_, index) => ({
        id: `visible-${index}`,
        title: `Visible ${index}`,
        group: "visible",
      })),
      { id: "hidden-last", title: "Collapsed last", group: "collapsed-last" },
    ];
    const el = (await fixture(html`
      <lr-thread-list
        style="block-size:200px"
        grouping="custom"
        .threads=${groupedThreads}
        .groupBy=${(thread: { group: string }) => thread.group}
        .groupOrder=${["collapsed-first", "visible", "collapsed-last"]}
        .collapsedGroupIds=${["collapsed-first", "collapsed-last"]}
        .wrapRow=${(thread: { id: string }, row: unknown) =>
          thread.id === "visible-0" || thread.id === "visible-19"
            ? html`<div inert>${row}</div>`
            : row}
      ></lr-thread-list>
    `)) as LyraThreadList;
    const list = el.shadowRoot!.querySelector(
      "lr-virtual-list"
    ) as LyraVirtualList;
    const listRegion = el.shadowRoot!.querySelector('[part="list"]')!;
    list.scrollToIndex(12, { align: "start", behavior: "auto" });
    await nextFrame();
    await list.updateComplete;
    dataRows(el)[0]!
      .shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!
      .focus();

    listRegion.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Home",
        bubbles: true,
        composed: true,
      })
    );
    await waitUntil(
      () =>
        dataRows(el).some(
          (row) =>
            row.conversationId === "visible-1" &&
            row.shadowRoot!.activeElement?.getAttribute("part") ===
              "select-button"
        ),
      "Home did not skip the collapsed group and inert first visible row",
      { timeout: 3000 }
    );

    list.scrollToIndex(12, { align: "start", behavior: "auto" });
    await nextFrame();
    await list.updateComplete;
    dataRows(el)[0]!
      .shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!
      .focus();
    listRegion.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "End",
        bubbles: true,
        composed: true,
      })
    );
    await waitUntil(
      () =>
        dataRows(el).some(
          (row) =>
            row.conversationId === "visible-18" &&
            row.shadowRoot!.activeElement?.getAttribute("part") ===
              "select-button"
        ),
      "End did not skip the collapsed group and inert last visible row",
      { timeout: 3000 }
    );
  });

  it("mounts and focuses the next row without dispatching a synthetic scroll event", async () => {
    // Pinning each row box to exactly the internal list's own unmeasured-row estimate keeps this
    // fixture's offsets stable as new rows mount: measurement then never moves an earlier row, so
    // the list's scroll-anchoring correction never runs and Chromium's ResizeObserver loop guard
    // stays out of it. What this test is about -- which rows exist, where focus lands, and what
    // events reach the scroll container -- is unaffected.
    const wrapper = await fixture(html`
      <div>
        <style>
          lr-thread-list::part(row) {
            block-size: 48px;
            overflow: hidden;
          }
        </style>
        <lr-thread-list
          style="block-size:200px"
          grouping="none"
          .threads=${manyThreads.slice(0, 20)}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    await nextFrame();
    await el.updateComplete;

    const viewport = viewportEl(el);
    const list = el.shadowRoot!.querySelector(
      "lr-virtual-list"
    ) as LyraVirtualList;
    const scrollEvents: boolean[] = [];
    viewport.addEventListener("scroll", (e) => scrollEvents.push(e.isTrusted));

    const rowsBefore = dataRows(el);
    expect(rowsBefore.length).to.be.greaterThan(1);
    expect(
      rowsBefore.length,
      "the window is smaller than the full list"
    ).to.be.lessThan(20);
      const lastId = rowsBefore[rowsBefore.length - 1]!.conversationId;
    const expectedNextId =
      manyThreads[manyThreads.findIndex((thread) => thread.id === lastId) + 1]!
        .id;
    (
        rowsBefore[rowsBefore.length - 1]!.shadowRoot!.querySelector(
        '[part="select-button"]'
      ) as HTMLElement
    ).focus();

    el.shadowRoot!.querySelector('[part="list"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        composed: true,
      })
    );
    await waitUntil(
      () =>
        dataRows(el).some(
          (row) =>
            row.conversationId === expectedNextId &&
            row.shadowRoot?.activeElement?.getAttribute("part") ===
              "select-button"
        ),
      "focus did not reach the adjacent row beyond the rendered window",
      { timeout: 3000 }
    );
    await list.updateComplete;
    await nextFrame();
    await el.updateComplete;

    const rowsAfter = dataRows(el);
      const newLast = rowsAfter[rowsAfter.length - 1]!;
    const focusedRowId =
      rowsAfter.find(
        (row) =>
          row.shadowRoot?.activeElement?.getAttribute("part") ===
          "select-button"
      )?.conversationId ?? "no focused row";
    expect(
      newLast.conversationId,
      "a further row mounted past the previous window edge"
    ).to.not.equal(lastId);
    expect(viewport.scrollTop, "the list actually scrolled").to.be.greaterThan(
      0
    );
    expect(
      focusedRowId,
      "focus reaches the next row beyond the old window edge"
    ).to.equal(expectedNextId);

    expect(scrollEvents.length, "the scroll really happened").to.be.greaterThan(
      0
    );
    expect(
      scrollEvents.every((trusted) => trusted),
      "no synthetic scroll event is dispatched at the child"
    ).to.be.true;
  });

  it("continues past an inert row mounted beyond the prior virtual window edge", async () => {
    const el = await mountKeyboardWindow();
    const rendered = dataRows(el);
    const last = rendered[rendered.length - 1]!;
    const lastIndex = manyThreads.findIndex(
      (thread) => thread.id === last.conversationId
    );
    const inertId = manyThreads[lastIndex + 1]!.id;
    const expectedId = manyThreads[lastIndex + 2]!.id;
    el.wrapRow = (thread, row) =>
      thread.id === inertId ? html`<div inert>${row}</div>` : row;
    await el.updateComplete;
    const currentLast = dataRows(el).find(
      (row) => row.conversationId === last.conversationId
    )!;
    await currentLast.updateComplete;
    currentLast
      .shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!
      .focus();

    el.shadowRoot!.querySelector('[part="list"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        composed: true,
      })
    );
    await waitUntil(
      () =>
        dataRows(el).some(
          (row) =>
            row.conversationId === expectedId &&
            row.shadowRoot!.activeElement?.getAttribute("part") ===
              "select-button"
        ),
      "focus did not continue past the inert virtual row",
      { timeout: 3000 }
    );

    const focusedId =
      dataRows(el).find(
        (row) =>
          row.shadowRoot!.activeElement?.getAttribute("part") ===
          "select-button"
      )?.conversationId ?? "none";
    expect(focusedId).to.equal(expectedId);
  });

  it("does nothing at the very end of the list", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        grouping="none"
        .threads=${manyThreads.slice(0, 3)}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const rows = dataRows(el);
    (
        rows[rows.length - 1]!.shadowRoot!.querySelector(
        '[part="select-button"]'
      ) as HTMLElement
    ).focus();

    el.shadowRoot!.querySelector('[part="list"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        composed: true,
      })
    );
    await nextFrame();
    await nextFrame();
    expect(viewportEl(el).scrollTop).to.equal(0);
      const last = rows[rows.length - 1]!;
    expect(
      last.shadowRoot!.activeElement ===
        last.shadowRoot!.querySelector('[part="select-button"]')
    ).to.be.true;
  });

  it("does not let an older two-frame task override newer keyboard navigation", async () => {
    const el = await mountKeyboardWindow();
    const firstId = startPastRenderedEdge(el);
    el.shadowRoot!.querySelector('[part="list"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Home",
        bubbles: true,
        composed: true,
      })
    );

    await nextFrame();
    await nextFrame();
    const focusedId =
      dataRows(el).find(
        (row) =>
          row.shadowRoot!.activeElement?.getAttribute("part") ===
          "select-button"
      )?.conversationId ?? "none";
    expect(focusedId).to.equal(firstId);
  });

  it("does not steal focus back from a search that supersedes edge navigation", async () => {
    const el = await mountKeyboardWindow();
    startPastRenderedEdge(el);
    const search = el.shadowRoot!.querySelector(
      '[part="search-input"]'
    ) as HTMLInputElement;
    search.focus();
    search.value = "thread";
    search.dispatchEvent(new Event("input", { bubbles: true }));

    await el.updateComplete;
    await nextFrame();
    await nextFrame();
    expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
      "search-input"
    );
  });

  it("cancels an edge-focus task across a disconnect and reconnect", async () => {
    const el = await mountKeyboardWindow();
    startPastRenderedEdge(el);
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);

    await nextFrame();
    await nextFrame();
    const focusedId =
      dataRows(el).find(
        (row) =>
          row.shadowRoot!.activeElement?.getAttribute("part") ===
          "select-button"
      )?.conversationId ?? "none";
    expect(focusedId).to.equal("none");
  });
});

describe("itemElement", () => {
  it("resolves the rendered row for a visible thread id after updateComplete, and null for an unknown id", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        grouping="none"
        .threads=${threads}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();

    const row = el.itemElement("t1");
    expect(row !== null, "a rendered row resolves").to.equal(true);
    expect(row?.conversationId).to.equal("t1");
    expect(
      el.itemElement("does-not-exist") === null,
      "an unknown conversation id resolves to null"
    ).to.equal(true);
  });

  it("returns null for a thread filtered out by withArchived, and resolves it once shown", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        grouping="none"
        .threads=${threads}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    expect(
      el.itemElement("a1") === null,
      "archived and withArchived defaults to false"
    ).to.equal(true);

    el.withArchived = true;
    await el.updateComplete;
    await nextFrame();
    expect(el.itemElement("a1") !== null, "now shown").to.equal(true);
  });

  it("returns null once a thread is removed from `threads`", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        grouping="none"
        .threads=${threads}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    expect(el.itemElement("t1") !== null).to.equal(true);

    el.threads = threads.filter((thread) => thread.id !== "t1");
    await el.updateComplete;
    await nextFrame();
    expect(
      el.itemElement("t1") === null,
      "the removed thread no longer resolves"
    ).to.equal(true);
  });

  it("returns null for a thread windowed out of the virtualized viewport, resolving once scrolled into view", async () => {
    const wrapper = await fixture(html`
      <div>
        <style>
          lr-thread-list::part(row) {
            block-size: 48px;
            overflow: hidden;
          }
        </style>
        <lr-thread-list
          style="block-size:200px"
          grouping="none"
          .threads=${manyThreads.slice(0, 20)}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    await nextFrame();
    await el.updateComplete;

    expect(
      el.itemElement("m0") !== null,
      "the first thread is within the initial small viewport"
    ).to.equal(true);
    expect(
      el.itemElement("m19") === null,
      "the last thread starts outside the small viewport"
    ).to.equal(true);

    const list = el.shadowRoot!.querySelector(
      "lr-virtual-list"
    ) as LyraVirtualList;
    list.scrollToIndex(19, { align: "start", behavior: "auto" });
    await nextFrame();
    await list.updateComplete;

    await waitUntil(
      () => el.itemElement("m19") !== null,
      "the scrolled-to thread did not resolve once rendered",
      { timeout: 3000 }
    );
  });

  it("resolves a light-DOM row by conversation-id in slotted mode, and null for content not slotted or already removed", async () => {
    const el = (await fixture(html`
      <lr-thread-list>
        <lr-conversation-item conversation-id="s1" label="One"></lr-conversation-item>
        <lr-conversation-item conversation-id="s2" label="Two"></lr-conversation-item>
      </lr-thread-list>
    `)) as LyraThreadList;
    await el.updateComplete;

    expect(el.itemElement("s1")?.label).to.equal("One");
    expect(el.itemElement("missing") === null, "a missing slotted id resolves to null").to.equal(
      true
    );

    el.querySelector('[conversation-id="s2"]')!.remove();
    await el.updateComplete;
    expect(
      el.itemElement("s2") === null,
      "a removed slotted row no longer resolves"
    ).to.equal(true);
  });
});

describe("sticky group headers", () => {
  // Two well-populated date groups, so there is something to scroll through *inside* a group and a
  // real boundary to cross -- a single group can never show the swap.
  const groupedThreads = [
    ...Array.from({ length: 25 }, (_, i) => ({
      id: `today-${i}`,
      title: `Today thread ${i}`,
      timestamp: now,
    })),
    ...Array.from({ length: 25 }, (_, i) => ({
      id: `yday-${i}`,
      title: `Yesterday thread ${i}`,
      timestamp: new Date(now.getTime() - DAY_MS),
    })),
  ];

  function virtualList(el: LyraThreadList): LyraVirtualList {
    return el.shadowRoot!.querySelector("lr-virtual-list") as LyraVirtualList;
  }

  function band(el: LyraThreadList): HTMLElement | null {
    return virtualList(el).shadowRoot!.querySelector<HTMLElement>(
      '[part~="sticky-group"]'
    );
  }

  async function mount(sticky: boolean): Promise<LyraThreadList> {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:300px"
        ?sticky-groups=${sticky}
        .threads=${groupedThreads}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    await nextFrame();
    await el.updateComplete;
    return el;
  }

  async function scrollTo(el: LyraThreadList, top: number): Promise<void> {
    const viewport = viewportEl(el);
    viewport.scrollTop = top;
    viewport.dispatchEvent(new Event("scroll"));
    await nextFrame();
    await el.updateComplete;
    await nextFrame();
    await virtualList(el).updateComplete;
  }

  /** The index of a group header item inside the virtual list's own item array. */
  function groupIndex(el: LyraThreadList, id: string): number {
    return renderedItems(el).findIndex(
      (item) => item.kind === "group" && item.id === id
    );
  }

  it("pins the current group header and swaps it at the next group", async () => {
    const el = await mount(true);
    const list = virtualList(el);
    const viewport = viewportEl(el);

    const pinned = band(el);
    expect(pinned === null, "a band is rendered for the first group").to.be
      .false;
    expect(pinned!.textContent).to.contain("Today");
    expect(pinned!.getBoundingClientRect().top).to.be.closeTo(
      viewport.getBoundingClientRect().top,
      1
    );

    // Deep inside the Today group -- still pinned to the top of the viewport.
    await scrollTo(el, list.offsetForIndex(10));
    expect(band(el)!.textContent).to.contain("Today");
    expect(band(el)!.getBoundingClientRect().top).to.be.closeTo(
      viewport.getBoundingClientRect().top,
      1
    );

    // Past the Yesterday header row.
    const yesterdayIndex = groupIndex(el, "yesterday");
    expect(yesterdayIndex).to.be.greaterThan(0);
    await scrollTo(el, list.offsetForIndex(yesterdayIndex + 4));
    expect(band(el)!.textContent).to.contain("Yesterday");
  });

  it('keeps the pinned copy purely presentational and the real row as the only toggle', async () => {
    const el = await mount(true);
    const pinned = band(el)!;
    expect(
      pinned.querySelector('[part~="group-toggle"]') === null,
      'the inert visual copy does not contain a misleading button'
    ).to.equal(true);
    expect(
      getComputedStyle(pinned).pointerEvents,
      'the copy preserves virtual-list pointer transparency'
    ).to.equal('none');
  });

  it("keeps the real row as the only exposed heading, and adds no tab stop", async () => {
    const el = await mount(true);
    const root = virtualList(el).shadowRoot!;

    const realHeaders = [
      ...root.querySelectorAll('[part~="group-header"][role="heading"]'),
    ];
    expect(
      realHeaders.length,
      "the real group header row owns the heading"
    ).to.equal(1);
      expect(realHeaders[0]!.getAttribute("aria-level")).to.equal("2");

    const copy = band(el)!;
    expect(copy.getAttribute("aria-hidden")).to.equal("true");
    expect(
      copy.querySelector('[role="heading"]') === null,
      "the copy is not a second heading"
    ).to.be.true;
    expect(
      copy.querySelector('[part~="group-toggle"]') === null,
      'the copy contains no second toggle at all'
    ).to.equal(true);

    // Every remaining Tab stop is a real row's, not the copy's.
    const tabbable = [
      ...root.querySelectorAll<HTMLElement>("button, [tabindex]"),
    ].filter((node) => node.tabIndex >= 0);
    expect(
      tabbable.every((node) => node.closest('[part~="sticky-group"]') === null)
    ).to.be.true;
  });

  it("renders exactly as before when sticky-groups is unset", async () => {
    const plain = await mount(false);
    const list = virtualList(plain);
    expect(band(plain) === null, "no band element at all").to.be.true;
    expect(
      list.renderStickyGroup === undefined,
      "no sticky callback is handed to the list"
    ).to.be.true;
    expect(
      list.groups === undefined,
      "no position anchors are handed to the list"
    ).to.be.true;
    expect(plain.stickyGroups).to.be.false;
    expect(plain.hasAttribute("sticky-groups")).to.be.false;
    // The anchor-only entries must never render a second, empty group marker either.
    expect(list.shadowRoot!.querySelectorAll('[part="group"]').length).to.equal(
      0
    );

    const sticky = await mount(true);
    expect(sticky.hasAttribute("sticky-groups"), "the attribute reflects").to.be
      .true;
    expect(
      virtualList(sticky).shadowRoot!.querySelectorAll('[part="group"]').length,
      "still no markers"
    ).to.equal(0);
  });

  it("exports the band as the group-sticky part", async () => {
    const wrapper = await fixture(html`
      <div>
        <style>
          lr-thread-list::part(group-sticky) {
            outline: 3px solid rgb(1, 2, 3);
          }
        </style>
        <lr-thread-list
          style="block-size:300px"
          sticky-groups
          .threads=${groupedThreads}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    await nextFrame();
    await el.updateComplete;
    expect(virtualList(el).getAttribute("exportparts")).to.contain(
      "sticky-group:group-sticky"
    );
    expect(getComputedStyle(band(el)!).outlineColor).to.equal("rgb(1, 2, 3)");
  });

  it("is accessible with a pinned group header", async () => {
    const el = await mount(true);
    expect(band(el) === null, "the band is present for the axe run").to.be
      .false;
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
      'The conversation title labels the action; preview text and timestamp describe the conversation.',
    ));
  });
});

describe("retired compact input and unset density", () => {
  it("keeps internal rows at their default size when size is unset", async () => {
    const el = (await fixture(
      html`<lr-thread-list style="block-size:400px" .threads=${threads}></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    expect(el.size).to.equal("m");
    expect(dataRows(el).every((row) => row.getAttribute("size") === "m")).to.equal(true);

    el.setAttribute("compact", "");
    Reflect.set(el, "compact", true);
    await el.updateComplete;
    await nextFrame();
    expect(dataRows(el).every((row) => row.getAttribute("size") === "m")).to.equal(true);
  });
});

describe("error state", () => {
  it("replaces the virtual list with the built-in failed-load state while keeping search mounted", async () => {
    const el = (await fixture(
      html`<lr-thread-list searchable error .threads=${threads}></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="search"]')).to.exist;
    expect(el.shadowRoot!.querySelector("lr-virtual-list") === null).to.equal(true);
    const failed = el.shadowRoot!.querySelector('lr-empty[part="error"]');
    expect(failed != null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="retry-button"]')).to.exist;
  });

  it("lets `error` take precedence over the built-in empty state", async () => {
    const el = (await fixture(
      html`<lr-thread-list error .threads=${[]}></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('lr-empty[part="error"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="empty"]') === null).to.equal(true);
  });

  it("forwards errorHeading/errorDescription verbatim", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        error
        error-heading="Could not load conversations"
        error-description="Check your connection and retry."
        .threads=${threads}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;

    const failed = el.shadowRoot!.querySelector('lr-empty[part="error"]')!;
    expect(failed.getAttribute("heading")).to.equal("Could not load conversations");
    expect(failed.getAttribute("description")).to.equal("Check your connection and retry.");
  });

  it("emits a cancelable lr-retry-request and only clears `error` when the default action runs", async () => {
    const el = (await fixture(
      html`<lr-thread-list error .threads=${threads}></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    const retryButton = el.shadowRoot!.querySelector<HTMLButtonElement>(
      '[part="retry-button"]'
    )!;

    let received: CustomEvent | undefined;
    const vetoListener = (event: Event): void => {
      received = event as CustomEvent;
      event.preventDefault();
    };
    el.addEventListener("lr-retry-request", vetoListener);
    retryButton.click();
    expect(received?.cancelable).to.equal(true);
    expect(received?.defaultPrevented).to.equal(true);
    expect(el.error, "a vetoed retry must not clear error").to.equal(true);
    el.removeEventListener("lr-retry-request", vetoListener);

    retryButton.click();
    expect(el.error, "the default action clears error").to.equal(false);
  });

  it("lets the error slot override the built-in failed-load content", async () => {
    const el = (await fixture(
      html`<lr-thread-list error .threads=${threads}
        ><div slot="error">Custom failure UI</div></lr-thread-list
      >`
    )) as LyraThreadList;
    await el.updateComplete;

    const slot = el.shadowRoot!.querySelector(
      'slot[name="error"]'
    ) as HTMLSlotElement;
    expect(slot != null).to.equal(true);
    expect(slot.assignedElements().map((n) => n.textContent)).to.deep.equal([
      "Custom failure UI",
    ]);
    const builtIn = el.shadowRoot!.querySelector('[part~="error"]') as HTMLElement;
    expect(builtIn.getClientRects().length).to.equal(0);
  });

  it("forwards the error lr-empty's inner parts through error-prefixed exportparts", async () => {
    const el = (await fixture(
      html`<lr-thread-list error .threads=${threads}></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;

    const exported = el.shadowRoot!.querySelector('[part~="error"]')!.getAttribute("exportparts") ?? "";
    expect(exported).to.contain("base:error-base");
    expect(exported).to.contain("icon:error-icon");
    expect(exported).to.contain("heading:error-heading");
    expect(exported).to.contain("description:error-description");
    expect(exported).to.contain("actions:error-actions");
  });

  it("is accessible in the error state", async () => {
    const el = (await fixture(
      html`<lr-thread-list error .threads=${threads}></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
      'The conversation title labels the action; preview text and timestamp describe the conversation.',
    ));
  });
});

describe("row-action overlays escape the virtual viewport", () => {
  const rowThreads = Array.from({ length: 5 }, (_, i) => ({
    id: `r${i}`,
    title: `Row thread ${i}`,
    timestamp: new Date(now.getTime() - i * 60_000),
  }));

  function renderRowActions(options: { strategy?: string; hideDuration?: string } = {}) {
    return (thread: { id: string }) => html`
      <lr-dropdown data-lr-theme-scope
        placement="bottom-end"
        positioning-strategy=${options.strategy ?? nothing}
        style="--lr-transition-fast:0ms; --hide-duration:${options.hideDuration ?? "0ms"}"
      >
        <button slot="trigger" type="button" aria-label="Actions for ${thread.id}">⋮</button>
        <lr-menu label="Conversation actions">
          <lr-menu-item value="rename">Rename</lr-menu-item>
          <lr-menu-item value="pin">Pin</lr-menu-item>
          <lr-menu-item value="delete">Delete</lr-menu-item>
        </lr-menu>
      </lr-dropdown>
    `;
  }

  async function mountList(
    options: { hostStyle?: string; dir?: string; strategy?: string; hideDuration?: string; data?: typeof rowThreads } = {}
  ) {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir=${options.dir ?? "ltr"} style="block-size:100px; inline-size:320px; display:flex; flex-direction:column">
        <lr-thread-list
          grouping="none"
          style="flex:1; min-block-size:0; ${options.hostStyle ?? ""}"
          .threads=${options.data ?? rowThreads}
          .renderActions=${renderRowActions(options)}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    return { wrapper, el };
  }

  function rowMenu(el: LyraThreadList, id: string) {
    const row = dataRow(el, id);
    const dropdown = row.querySelector("lr-dropdown") as LyraDropdown;
    const popup = dropdown.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
    const trigger = dropdown.querySelector<HTMLElement>('[slot="trigger"]')!;
    const items = [...dropdown.querySelectorAll<HTMLElement>("lr-menu-item")];
    const menu = dropdown.querySelector("lr-menu")!;
    return { row, dropdown, popup, trigger, items, menu };
  }

  async function openRowMenu(el: LyraThreadList, id: string) {
    const parts = rowMenu(el, id);
    await parts.dropdown.show();
    await waitUntil(
      () => parts.popup.style.left !== "" && parts.popup.getBoundingClientRect().height > 0,
      "the row menu is placed"
    );
    await nextFrame();
    return parts;
  }

  function hits(item: HTMLElement): boolean {
    const rect = item.getBoundingClientRect();
    return deepElementFromPoint(document, rect.left + rect.width / 2, rect.top + rect.height / 2).includes(item);
  }

  async function referenceMenuWidth(): Promise<number> {
    const reference = await fixture<LyraDropdown>(html`
      <lr-dropdown data-lr-theme-scope style="--lr-transition-fast:0ms">
        <button slot="trigger" type="button">Reference</button>
        <lr-menu label="Conversation actions">
          <lr-menu-item value="rename">Rename</lr-menu-item>
          <lr-menu-item value="pin">Pin</lr-menu-item>
          <lr-menu-item value="delete">Delete</lr-menu-item>
        </lr-menu>
      </lr-dropdown>
    `);
    const popup = reference.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
    await reference.show();
    await waitUntil(() => popup.style.left !== "");
    const width = popup.getBoundingClientRect().width;
    await reference.hide({ focusTrigger: false });
    reference.remove();
    return width;
  }

  async function expectEscaped(
    el: LyraThreadList,
    id: string,
    rtl: boolean,
    expectBelow: boolean,
    unpromotedWidth: number
  ) {
    const { popup, trigger, items, menu } = await openRowMenu(el, id);
    const viewportRect = viewportEl(el).getBoundingClientRect();
    expect(popup.matches(":popover-open"), "the trapped row menu is promoted").to.equal(true);
    const available = parseFloat(popup.style.getPropertyValue("--lr-positioner-available-block-size"));
    expect(available, "the available block size is the viewport's, not the list's").to.be.greaterThan(100);
    const menuList = menu.shadowRoot!.querySelector<HTMLElement>('[role="menu"]') ?? menu;
    expect(menuList.scrollHeight, "the menu does not scroll").to.be.at.most(menuList.clientHeight + 1);
    expect(popup.scrollHeight).to.be.at.most(popup.clientHeight + 1);
    for (const item of items) expect(hits(item), `${item.textContent} is hit-testable`).to.equal(true);
    const lastRect = items[items.length - 1]!.getBoundingClientRect();
    if (expectBelow) {
      expect(lastRect.top + lastRect.height / 2, "an item lies below the list viewport").to.be.greaterThan(viewportRect.bottom);
    }
    const popupRect = popup.getBoundingClientRect();
    const triggerRect = trigger.getBoundingClientRect();
    if (rtl) expect(popupRect.left, "inline-end edges align (RTL)").to.be.closeTo(triggerRect.left, 1.5);
    else expect(popupRect.right, "inline-end edges align").to.be.closeTo(triggerRect.right, 1.5);
    expect(popupRect.left, "the written left is honoured").to.be.closeTo(parseFloat(popup.style.left), 0.5);
    expect(popupRect.width, "no stretch from the UA popover rules").to.be.closeTo(unpromotedWidth, 0.5);
    return { popup, trigger, items, popupRect, triggerRect };
  }

  afterEach(() => {
    document.documentElement.removeAttribute("dir");
  });

  it("opens row 1's menu at full size below its trigger with no cascade (the report)", async () => {
    const width = await referenceMenuWidth();
    const { el } = await mountList();
    const { popupRect, triggerRect, popup } = await expectEscaped(el, "r0", false, true, width);
    expect(popupRect.top, "row 1 opens below its trigger").to.be.at.least(triggerRect.bottom - 1);
    await rowMenu(el, "r0").dropdown.hide({ focusTrigger: false });
    await waitUntil(() => !popup.hasAttribute("popover"));
  });

  it("opens with --lr-positioning-strategy: fixed on the host", async () => {
    const width = await referenceMenuWidth();
    const { el } = await mountList({ hostStyle: "--lr-positioning-strategy: fixed" });
    await expectEscaped(el, "r0", false, true, width);
    await rowMenu(el, "r0").dropdown.hide({ focusTrigger: false });
  });

  it("opens under a right-to-left fixture", async () => {
    const width = await referenceMenuWidth();
    const { el } = await mountList({ hostStyle: "--lr-positioning-strategy: fixed", dir: "rtl" });
    await expectEscaped(el, "r0", true, true, width);
    await rowMenu(el, "r0").dropdown.hide({ focusTrigger: false });
  });

  it("opens under a right-to-left root without the UA inset discarding left", async () => {
    const width = await referenceMenuWidth();
    document.documentElement.dir = "rtl";
    try {
      const { el } = await mountList({ hostStyle: "--lr-positioning-strategy: fixed", dir: "rtl" });
      await expectEscaped(el, "r0", true, true, width);
      await rowMenu(el, "r0").dropdown.hide({ focusTrigger: false });
    } finally {
      document.documentElement.removeAttribute("dir");
    }
  });

  it("opens row 2's menu at full size", async () => {
    const width = await referenceMenuWidth();
    const { el } = await mountList({ hostStyle: "--lr-positioning-strategy: fixed" });
    await expectEscaped(el, "r1", false, false, width);
    await rowMenu(el, "r1").dropdown.hide({ focusTrigger: false });
  });

  it("keeps an explicit positioning-strategy=absolute inside the row", async () => {
    const { el } = await mountList({ strategy: "absolute" });
    const { popup, dropdown } = await openRowMenu(el, "r0");
    expect(popup.style.position).to.equal("absolute");
    expect(popup.matches(":popover-open"), "an explicit value wins").to.equal(false);
    await dropdown.hide({ focusTrigger: false });
  });

  it("stays promoted through the exit transition and releases once settled, returning focus", async () => {
    const { el } = await mountList({ hideDuration: "150ms" });
    const { popup, dropdown, trigger } = await openRowMenu(el, "r0");
    expect(popup.matches(":popover-open")).to.equal(true);
    const hideStarted = oneEvent(dropdown, "lr-hide");
    const afterHide = oneEvent(dropdown, "lr-after-hide");
    const hiding = dropdown.hide();
    await hideStarted;
    expect(popup.matches(":popover-open"), "still in the top layer mid-exit").to.equal(true);
    await afterHide;
    await hiding;
    await waitUntil(() => !popup.hasAttribute("popover"), "settling releases the promotion");
    expect(popup.hasAttribute("data-lr-top-layer")).to.equal(false);
    expect(popup.matches(":popover-open")).to.equal(false);
    await waitUntil(() => trigger.matches(":focus"), "focus returns to the trigger");
  });

  it("passes axe with a promoted row menu open", async () => {
    const { el } = await mountList();
    const { dropdown } = await openRowMenu(el, "r0");
    const row = dataRow(el, "r0");
    const timestamp = row.shadowRoot!.querySelector<HTMLElement>('[part="timestamp"]')!;
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
      'The conversation title labels the action; preview text and timestamp describe the conversation.',
    ));
    row.setAttribute('data-lr-theme-scope', '');
    row.style.setProperty("--lr-color-text", "rgb(0, 0, 0)");
    expect(getComputedStyle(timestamp).color).to.equal("rgb(0, 0, 0)");
    await dropdown.hide({ focusTrigger: false });
  });

  it("re-promotes and re-aligns a menu whose row moves in a re-sort", async () => {
    const { el } = await mountList();
    const { popup, dropdown } = await openRowMenu(el, "r0");
    expect(popup.matches(":popover-open")).to.equal(true);
    // Moved to second place in both input order and recency, whichever the list sorts by.
    el.threads = [
      { ...rowThreads[1]!, timestamp: new Date(now.getTime() + 60_000) },
      { ...rowThreads[0]!, timestamp: now },
      ...rowThreads.slice(2),
    ];
    await el.updateComplete;
    await waitUntil(() => renderedThreadIds(el)[1] === "r0", "r0 moves to the second row");
    const moved = rowMenu(el, "r0");
    expect(moved.dropdown === dropdown, "the keyed row keeps its dropdown").to.equal(true);
    await waitUntil(() => popup.matches(":popover-open"), "the moved menu is promoted again");
    await waitUntil(
      () => Math.abs(popup.getBoundingClientRect().right - moved.trigger.getBoundingClientRect().right) < 1.5,
      "the menu follows the moved trigger"
    );
    await dropdown.hide({ focusTrigger: false });
  });

  it("opens a row menu's submenu outside the list, above its parent, and closes it first on Escape", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="block-size:40px; inline-size:220px; display:flex; flex-direction:column">
        <lr-thread-list
          grouping="none"
          style="flex:1; min-block-size:0"
          .threads=${rowThreads}
          .renderActions=${(thread: { id: string }) => html`
            <lr-dropdown placement="bottom-end" style="--lr-transition-fast:0ms">
              <button slot="trigger" type="button" aria-label="Actions for ${thread.id}">⋮</button>
              <lr-menu label="Conversation actions">
                <lr-menu-item value="rename">Rename</lr-menu-item>
                <lr-menu-item value="move" class="move">
                  Move to
                  <lr-menu slot="submenu">
                    <lr-menu-item value="work">Work</lr-menu-item>
                    <lr-menu-item value="home">Home</lr-menu-item>
                  </lr-menu>
                </lr-menu-item>
              </lr-menu>
            </lr-dropdown>
          `}
        ></lr-thread-list>
      </div>
    `);
    const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const { dropdown, popup } = await openRowMenu(el, "r0");
    expect(popup.matches(":popover-open")).to.equal(true);
    const move = dropdown.querySelector(".move") as HTMLElement & {
      openSubmenu(focus?: string): void;
      submenuOpen: boolean;
    };
    move.openSubmenu("first");
    await waitUntil(() => move.submenuOpen, "the submenu opens");
    const subItems = [...move.querySelectorAll<HTMLElement>('lr-menu[slot="submenu"] lr-menu-item')];
    const viewportRect = viewportEl(el).getBoundingClientRect();
    const outside = subItems.some((item) => {
      const rect = item.getBoundingClientRect();
      return rect.top + rect.height / 2 > viewportRect.bottom || rect.left + rect.width / 2 > viewportRect.right;
    });
    expect(outside, "the submenu lies outside the list viewport").to.equal(true);
    const surface = (move.querySelector('lr-menu[slot="submenu"]') as HTMLElement).shadowRoot!.querySelector<HTMLElement>(".submenu-surface")!;
    expect(surface.scrollHeight, "the submenu is not squeezed to the list's box").to.be.at.most(surface.clientHeight + 1);
    await waitUntil(() => subItems[0]!.matches(":focus") || subItems[0]!.matches(":focus-within"), "focus enters the submenu");
    await sendKeys({ press: "Escape" });
    await waitUntil(() => !move.submenuOpen, "Escape closes the submenu");
    expect(dropdown.open, "the parent menu stays open").to.equal(true);
    await sendKeys({ press: "Escape" });
    await waitUntil(() => !dropdown.open, "a second Escape closes the menu");
  });

  it("falls back to an untransformed row where the native Popover API is absent", async () => {
    const original = CSS.supports;
    CSS.supports = function (this: typeof CSS, ...args: unknown[]) {
      if (args.length === 1 && args[0] === "selector(:popover-open)") return false;
      return (original as (...a: unknown[]) => boolean).apply(this, args);
    } as typeof CSS.supports;
    try {
      const wrapper = await fixture<HTMLElement>(html`
        <div>
          <div style="block-size:100px; inline-size:320px; display:flex; flex-direction:column">
            <lr-thread-list
              grouping="none"
              style="flex:1; min-block-size:0"
              .threads=${rowThreads}
              .renderActions=${renderRowActions()}
            ></lr-thread-list>
          </div>
          <div id="later" style="position:relative; z-index:2; block-size:160px; background:white">Later content</div>
        </div>
      `);
      const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
      await el.updateComplete;
      el.threads = [...rowThreads];
      const base = viewportEl(el);
      await waitUntil(() => base.hasAttribute("data-lr-no-top-layer"), "the fallback marker is rendered");
      const { row, popup, items, dropdown } = rowMenu(el, "r0");
      const rowElement = row.closest('[part="row"]') as HTMLElement;
      const topBefore = rowElement.getBoundingClientRect().top;
      await openRowMenu(el, "r0");
      expect(popup.matches(":popover-open"), "no promotion without the native API").to.equal(false);
      expect(popup.hasAttribute("popover")).to.equal(false);
      expect(getComputedStyle(rowElement).transform).to.equal("none");
      expect(rowElement.getBoundingClientRect().top).to.be.closeTo(topBefore, 0.5);
      const later = wrapper.querySelector("#later")!.getBoundingClientRect();
      const last = items[items.length - 1]!.getBoundingClientRect();
      expect(last.top + last.height / 2).to.be.greaterThan(base.getBoundingClientRect().bottom);
      expect(last.top, "the menu overlaps the later sibling").to.be.lessThan(later.bottom);
      for (const item of items) expect(hits(item), `${item.textContent} paints above later content`).to.equal(true);
      await dropdown.hide({ focusTrigger: false });
      await waitUntil(() => getComputedStyle(rowElement).transform !== "none", "the row transform returns after close");
    } finally {
      CSS.supports = original;
    }
  });

  it("hides a promoted menu while its trigger is scrolled out of view", async () => {
    const width = await referenceMenuWidth();
    const { el } = await mountList();
    const { popup, trigger, items } = await expectEscaped(el, "r0", false, true, width);
    const base = viewportEl(el);
    const itemRect = items[0]!.getBoundingClientRect();
    const scrollBy = trigger.getBoundingClientRect().bottom - base.getBoundingClientRect().top + 2;
    base.scrollTop = scrollBy;
    await waitUntil(() => getComputedStyle(popup).visibility === "hidden", "the detached menu hides");
    expect(dataRow(el, "r0"), "the row is still rendered").to.exist;
    const hit = deepElementFromPoint(document, itemRect.left + itemRect.width / 2, itemRect.top + itemRect.height / 2);
    expect(hit.includes(items[0]!)).to.equal(false);
    base.scrollTop = 0;
    await waitUntil(() => getComputedStyle(popup).visibility === "visible", "the menu returns with its trigger");
    await waitUntil(
      () => Math.abs(popup.getBoundingClientRect().right - trigger.getBoundingClientRect().right) < 1.5
    );
    items[0]!.focus();
    base.scrollTop = scrollBy;
    await waitUntil(() => getComputedStyle(popup).visibility === "hidden");
    await waitUntil(() => !items.some((item) => item.matches(":focus")), "focus never stays on a hidden item");
    base.scrollTop = 0;
    await rowMenu(el, "r0").dropdown.hide({ focusTrigger: false });
  });

  it("does not hide a public place() popup when its anchor scrolls away", async () => {
    const { place } = await import("../../../internal/positioner.js");
    const wrap = await fixture<HTMLElement>(html`
      <div style="block-size:60px; overflow:auto; transform:translateY(0)">
        <button id="anchor" style="block-size:24px">a</button>
        <div style="block-size:200px"></div>
        <div id="popup">p</div>
      </div>
    `);
    const popup = wrap.querySelector<HTMLElement>("#popup")!;
    const stop = place(wrap.querySelector<HTMLElement>("#anchor")!, popup);
    await waitUntil(() => popup.style.left !== "");
    wrap.scrollTop = 100;
    await nextFrame();
    await nextFrame();
    expect(popup.style.getPropertyValue("visibility")).to.equal("");
    stop();
  });

  it("opens a context menu inside a virtual row at full size in LTR and RTL", async () => {
    await import("../../lr-context-menu.js");
    for (const dir of ["ltr", "rtl"]) {
      const wrapper = await fixture<HTMLElement>(html`
        <div dir=${dir} style="block-size:100px; inline-size:320px; display:flex; flex-direction:column">
          <lr-thread-list
            grouping="none"
            style="flex:1; min-block-size:0"
            .threads=${rowThreads}
            .renderActions=${(thread: { id: string }) => html`
              <lr-context-menu label="Row menu">
                <button slot="trigger" type="button" aria-label="Context for ${thread.id}">⋯</button>
                <lr-menu-item value="rename">Rename</lr-menu-item>
                <lr-menu-item value="delete">Delete</lr-menu-item>
              </lr-context-menu>
            `}
          ></lr-thread-list>
        </div>
      `);
      const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
      await el.updateComplete;
      await nextFrame();
      const contextMenu = dataRow(el, "r0").querySelector("lr-context-menu") as HTMLElement & {
        showAt(point: { x: number; y: number; contextElement?: Element }): void;
        open: boolean;
      };
      const trigger = contextMenu.querySelector<HTMLElement>('[slot="trigger"]')!;
      const shell = contextMenu.shadowRoot!.querySelector("lr-dropdown") as LyraDropdown;
      const popup = shell.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
      const triggerRect = trigger.getBoundingClientRect();
      contextMenu.showAt({ x: triggerRect.left + 2, y: triggerRect.bottom - 2, contextElement: trigger });
      await waitUntil(() => popup.style.left !== "" && popup.matches(":popover-open"), `promoted (${dir})`);
      const items = [...contextMenu.querySelectorAll<HTMLElement>("lr-menu-item")];
      await waitUntil(() => items.every((item) => item.getBoundingClientRect().height > 0));
      for (const item of items) expect(hits(item), `${item.textContent} is hit-testable (${dir})`).to.equal(true);
      const popupRect = popup.getBoundingClientRect();
      expect(popupRect.left).to.be.closeTo(parseFloat(popup.style.left), 0.5);
      await shell.hide({ focusTrigger: false });
      wrapper.remove();
    }
  });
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

describe("sticky group header paint", () => {
  it("defaults to an opaque surface and honors the public token", async () => {
    const el = (await fixture(
      html`<lr-thread-list style="block-size:300px; --lr-thread-list-group-header-bg: rgb(1, 2, 3)" .threads=${threads}></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const list = el.shadowRoot!.querySelector("lr-virtual-list") as HTMLElement;
    await waitUntil(() => list.shadowRoot!.querySelector('[part~="group-header"]') != null, "no group header rendered");
    const header = list.shadowRoot!.querySelector('[part~="group-header"]')!;
    expect(getComputedStyle(header).backgroundColor).to.equal("rgb(1, 2, 3)");
  });
});

describe("lr-thread-list search folding and filter containment", () => {
  const search = async (el: LyraThreadList, value: string) => {
    const input = el.shadowRoot!.querySelector('[part="search-input"]') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event("input"));
    await el.updateComplete;
  };

  it("finds an accented title with an unaccented query", async () => {
    const el = (await fixture(
      html`<lr-thread-list style="block-size:400px" searchable
        .threads=${[{ id: "c1", title: "Café plans" }, { id: "c2", title: "Other" }]}></lr-thread-list>`,
    )) as LyraThreadList;
    await search(el, "cafe");
    expect(renderedThreadIds(el)).to.deep.equal(["c1"]);
  });

  it("treats a throwing custom filter as no match instead of breaking the render", async () => {
    const el = (await fixture(
      html`<lr-thread-list style="block-size:400px" searchable
        .threads=${[{ id: "a", title: "A" }, { id: "b", title: "B" }]}
        .filter=${(t: { id: string }) => {
          if (t.id === "a") throw new Error("boom");
          return true;
        }}></lr-thread-list>`,
    )) as LyraThreadList;
    await search(el, "x");
    expect(renderedThreadIds(el)).to.deep.equal(["b"]);
  });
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
});

it('retunes the viewport scrollbar from the theme-level scrollbar hooks, defaulting to auto', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <lr-thread-list .threads=${[{ id: 'a', title: 'Launch notes' }]}></lr-thread-list>
  </div>`);
  const el = wrapper.querySelector('lr-thread-list') as LyraThreadList;
  await waitUntil(() => dataRows(el).length === 1);
  const list = el.shadowRoot!.querySelector('lr-virtual-list') as LyraVirtualList;
  const viewport = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(readScrollbarWidth(viewport, '[part="base"]')).to.equal('auto');
  expect(getComputedStyle(viewport).scrollbarGutter).to.equal('auto');
  expect(readScrollbarColor(viewport) ?? 'auto').to.equal('auto');
  wrapper.style.setProperty('--lr-theme-scrollbar-width', 'thin');
  wrapper.style.setProperty('--lr-theme-scrollbar-gutter', 'stable');
  wrapper.style.setProperty('--lr-theme-scrollbar-color', 'rgb(255, 0, 0) rgb(0, 0, 255)');
  expect(readScrollbarWidth(viewport, '[part="base"]')).to.equal('thin');
  expect(getComputedStyle(viewport).scrollbarGutter).to.equal('stable');
  const color = readScrollbarColor(viewport);
  if (color === null) expect(CSS.supports('scrollbar-color', 'red blue')).to.equal(false);
  else expect(color).to.equal('rgb(255, 0, 0) rgb(0, 0, 255)');
});

it('omits empty metadata and leading content while keeping populated adornments and pinned status', async () => {
  const list = await fixture<LyraThreadList>(html`
    <lr-thread-list grouping="none" style="block-size: 30rem"
      .threads=${[
        { id: 'template', title: 'Empty template' },
        { id: 'interpolation', title: 'Empty interpolation' },
        { id: 'text', title: 'Empty text' },
        { id: 'list', title: 'Empty tag list' },
        { id: 'pinned', title: 'Pinned', pinned: true },
        { id: 'populated', title: 'Tagged thread' },
      ]}
      .renderStart=${({ id }: { id: string }) =>
        id === 'populated' ? html`<span>R</span>` : html``}
      .renderMeta=${({ id }: { id: string }) => {
        switch (id) {
          case 'template': return html``;
          case 'interpolation': return html` ${nothing} `;
          case 'text': return '';
          case 'list': return html`${([] as string[]).map((tag) => html`<span>${tag}</span>`)}`;
          case 'populated': return html`<strong>Research</strong>`;
          default: return nothing;
        }
      }}
    ></lr-thread-list>
  `);
  await waitUntil(() => dataRows(list).length === 6);
  const rows = new Map(dataRows(list).map((row) => [row.label, row]));
  for (const label of ['Empty template', 'Empty interpolation', 'Empty text', 'Empty tag list']) {
    const row = rows.get(label)!;
    await row.updateComplete;
    expect(row.querySelectorAll('[slot="start"]')).to.have.length(0);
    expect(row.shadowRoot!.querySelector<HTMLElement>('[part="start"]')?.hidden).to.equal(true);
    expect(row.querySelectorAll('[slot="meta"]')).to.have.length(0);
    expect(row.shadowRoot!.querySelector<HTMLElement>('[part="meta"]')?.hidden).to.equal(true);
  }
  expect(rows.get('Pinned')!.querySelector('[slot="meta"] [role="img"]')?.getAttribute('aria-label')).to.equal('Pinned');
  expect(rows.get('Tagged thread')!.querySelector('[slot="start"] span')?.textContent).to.equal('R');
  expect(rows.get('Tagged thread')!.querySelector('[slot="meta"] strong')?.textContent).to.equal('Research');
});

it('renders non-template renderer results from JavaScript callers as row start and meta content', async () => {
  const badge = () => Object.assign(document.createElement('b'), { textContent: 'Node badge' });
  const list = await fixture<LyraThreadList>(html`
    <lr-thread-list grouping="none"
      .threads=${[{ id: 'node', title: 'Node meta' }, { id: 'zero', title: 'Zero meta' }]}
      .renderStart=${(() => badge()) as unknown as LyraThreadList['renderStart']}
      .renderMeta=${(({ id }: { id: string }) => (id === 'zero' ? 0 : badge())) as unknown as LyraThreadList['renderMeta']}
    ></lr-thread-list>
  `);
  await waitUntil(() => dataRows(list).length === 2);
  const rows = new Map(dataRows(list).map((row) => [row.label, row]));
  await rows.get('Zero meta')!.updateComplete;
  expect(rows.get('Node meta')!.querySelector('[slot="start"] b')?.textContent).to.equal('Node badge');
  expect(rows.get('Node meta')!.querySelector('[slot="meta"] b')?.textContent).to.equal('Node badge');
  // A falsy but renderable value is content, not an empty result.
  expect(rows.get('Zero meta')!.querySelector('[slot="meta"]')?.textContent).to.equal('0');
});

it('collapses the metadata line after a renderer changes or is removed from an existing row', async () => {
  const list = await fixture<LyraThreadList>(html`<lr-thread-list
    .threads=${[{ id: 'one', title: 'Planning' }]}></lr-thread-list>`);
  await waitUntil(() => dataRows(list).length === 1);
  const row = dataRow(list, 'one');
  await row.updateComplete;
  const meta = row.shadowRoot!.querySelector<HTMLElement>('[part="meta"]')!;
  const content = row.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
  const height = () => content.getBoundingClientRect().height;
  const originalHeight = height();
  expect(getComputedStyle(meta).display).to.equal('none');
  const filled = () => html`<span>Reviewed<br>Yesterday</span>`;
  for (const empty of [() => html`${[[], [nothing, ' ']]}`, undefined]) {
    list.renderMeta = filled;
    await waitUntil(() => height() > originalHeight);
    expect(row.querySelector('[slot="meta"]')?.textContent).to.contain('Reviewed');
    list.renderMeta = empty;
    await waitUntil(() => getComputedStyle(meta).display === 'none');
    expect(row.querySelectorAll('[slot="meta"]').length).to.equal(0);
    expect(height()).to.equal(originalHeight);
  }
});

it('projects host aria-describedby onto [part="list"][role="list"] in slotted mode and transfers it across mode switches', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <p id="slotted-hint">Thread sidebar help</p>
    <lr-thread-list aria-describedby="slotted-hint">
      <lr-conversation-item conversation-id="s1" label="Slotted"></lr-conversation-item>
    </lr-thread-list>
  </div>`);
  const host = wrapper.querySelector<LyraThreadList>('lr-thread-list')!;
  await host.updateComplete;
  const idsOf = (target: (HTMLElement & { ariaDescribedByElements?: readonly Element[] | null }) | null): string[] => {
    if (!target) return [];
    return Reflect.has(target, 'ariaDescribedByElements')
      ? Array.from(target.ariaDescribedByElements ?? []).map((node) => node.id)
      : target.getAttribute('aria-describedby')?.match(/\S+/g) ?? [];
  };
  const baseEl = () => host.shadowRoot!.querySelector<HTMLElement & { ariaDescribedByElements?: readonly Element[] | null }>('[part="base"]');
  const listEl = () => host.shadowRoot!.querySelector<HTMLElement & { ariaDescribedByElements?: readonly Element[] | null }>('[part="list"]');

  await waitUntil(() => listEl()?.getAttribute('role') === 'list' && idsOf(listEl()).includes('slotted-hint'),
    'slotted mode projects host aria-describedby onto [part="list"][role="list"]');
  expect(idsOf(baseEl())).to.not.include('slotted-hint');

  const slotted = host.querySelector('lr-conversation-item')!;
  slotted.remove();
  await host.updateComplete;
  await waitUntil(() => baseEl()?.getAttribute('role') === 'region' && idsOf(baseEl()).includes('slotted-hint'),
    'switching to data mode transfers aria-describedby onto [part="base"][role="region"]');
  expect(idsOf(listEl())).to.not.include('slotted-hint');

  host.append(slotted);
  await host.updateComplete;
  await waitUntil(() => listEl()?.getAttribute('role') === 'list' && idsOf(listEl()).includes('slotted-hint'),
    'switching back to slotted mode transfers aria-describedby onto [part="list"][role="list"]');
  expect(idsOf(baseEl())).to.not.include('slotted-hint');

  host.removeAttribute('aria-describedby');
  await waitUntil(() => !idsOf(listEl()).includes('slotted-hint'), 'removing host aria-describedby clears the list');
});

it('keeps Home, End, and ArrowDown inside a renderActions input and ignores repeated ArrowDown during inline rename', async () => {
  const el = await fixture<LyraThreadList>(html`
    <lr-thread-list
      grouping="none"
      style="block-size:300px"
      .threads=${[{ id: 'a', title: 'Alpha' }, { id: 'b', title: 'Beta' }]}
      .renderActions=${() => html`<input type="text" value="note" />`}
    ></lr-thread-list>
  `);
  await waitUntil(() => el.itemElement('a') !== null && el.itemElement('b') !== null);
  const virtual = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
  const actionInput = el.itemElement('a')!.querySelector<HTMLInputElement>('input')!;
  await focusByKeyboard(actionInput);
  actionInput.setSelectionRange(2, 2);
  const preventedKeys: string[] = [];
  el.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) preventedKeys.push(event.key);
  });

  for (const key of ['Home', 'End', 'ArrowDown'] as const) {
    await sendKeys({ press: key });
    expect(virtual.shadowRoot!.activeElement === actionInput, `${key} keeps focus in action input`).to.equal(true);
    expect(el.itemElement('a')!.shadowRoot!.activeElement === null, `${key} does not move focus to row a`).to.equal(true);
    expect(el.itemElement('b')!.shadowRoot!.activeElement === null, `${key} does not move focus to row b`).to.equal(true);
  }
  expect(preventedKeys).to.deep.equal([]);

  const renames: unknown[] = [];
  el.addEventListener('lr-thread-rename', (event) => renames.push(event.detail));
  const rowA = el.itemElement('a')!;
  rowA.shadowRoot!.querySelector<HTMLButtonElement>('[part="rename-button"]')!.click();
  await waitUntil(() => rowA.shadowRoot!.querySelector<HTMLInputElement>('[part="label-input"]') !== null);
  const renameInput = rowA.shadowRoot!.querySelector<HTMLInputElement>('[part="label-input"]')!;
  await waitUntil(() => rowA.shadowRoot!.activeElement === renameInput);
  renameInput.value = 'Draft title';
  renameInput.dispatchEvent(new Event('input', { bubbles: true }));

  const repeatedDown = new KeyboardEvent('keydown', {
    key: 'ArrowDown',
    repeat: true,
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  renameInput.dispatchEvent(repeatedDown);
  await Promise.resolve();
  await rowA.updateComplete;
  expect(repeatedDown.defaultPrevented).to.equal(false);
  expect(rowA.shadowRoot!.activeElement === renameInput).to.equal(true);
  expect(rowA.shadowRoot!.querySelector('[part="label-input"]') !== null).to.equal(true);
  expect(el.itemElement('b')!.shadowRoot!.activeElement === null).to.equal(true);
  expect(renames).to.deep.equal([]);
});

it('ignores descendant lr-rename events and malformed rename payloads without throwing or emitting lr-thread-rename', async () => {
  const el = await fixture<LyraThreadList>(html`
    <lr-thread-list
      grouping="none"
      .threads=${[{ id: 'a', title: 'Alpha' }]}
      .renderActions=${() => html`<button type="button" class="custom-action">Action</button>`}
    ></lr-thread-list>
  `);
  await waitUntil(() => el.itemElement('a') !== null);
  const row = el.itemElement('a')!;
  const descendant = row.querySelector<HTMLButtonElement>('.custom-action')!;
  const renames: Array<{ conversationId: string; label: string }> = [];
  const leaked: Event[] = [];
  el.addEventListener('lr-thread-rename', (event) => renames.push(event.detail));
  el.addEventListener('lr-rename', (event) => leaked.push(event));

  descendant.dispatchEvent(new CustomEvent('lr-rename', { detail: { label: 'x' }, bubbles: true, composed: true }));
  descendant.dispatchEvent(new CustomEvent('lr-rename', { detail: null, bubbles: true, composed: true }));
  row.dispatchEvent(new CustomEvent('lr-rename', { detail: null, bubbles: true, composed: true }));
  row.dispatchEvent(new CustomEvent('lr-rename', { detail: { label: 42 }, bubbles: true, composed: true }));
  expect(renames).to.deep.equal([]);
  expect(leaked.length).to.equal(0);

  row.dispatchEvent(new CustomEvent('lr-rename', {
    detail: { conversationId: 'a', label: 'Renamed' },
    bubbles: true,
    composed: true,
  }));
  expect(renames).to.deep.equal([{ conversationId: 'a', label: 'Renamed' }]);
});

it('toggles aria-busy on [part="list"] during provider requests and lets error suppress loading announcements until cleared', async () => {
  let calls = 0;
  let resolveQuery!: (result: { total: number; rows: Array<{ key: string; order: number; value: { id: string; title: string } }> }) => void;
  let rejectQuery!: (error: unknown) => void;
  const provider: ThreadListSource = {
    revision: 1,
    query: () => {
      calls++;
      return new Promise((resolve, reject) => {
        resolveQuery = resolve;
        rejectQuery = reject;
      });
    },
    lookup: async () => [],
    locate: async () => null,
  };

  const el = await fixture<LyraThreadList>(html`<lr-thread-list grouping="none"></lr-thread-list>`);
  await el.updateComplete;
  const listBusy = () => el.shadowRoot!.querySelector('[part="list"]')?.getAttribute('aria-busy');
  expect(listBusy()).to.equal('false');

  el.dataSource = provider;
  await waitUntil(() => calls === 1 && listBusy() === 'true', 'pending provider request marks list busy');
  await waitUntil(() => sinkTexts('polite').includes('Loading…'), 'pending provider request announces loading');

  resolveQuery({ total: 1, rows: [{ key: 'p0', order: 0, value: { id: 'p0', title: 'Loaded' } }] });
  await waitUntil(() => listBusy() === 'false' && el.itemElement('p0') !== null, 'resolved provider clears aria-busy');

  const loadingCountBeforeError = sinkTexts('polite').filter((text) => text === 'Loading…').length;
  el.error = true;
  el.dataSource = provider;
  await waitUntil(() => calls === 2);
  await el.updateComplete;
  expect(listBusy()).to.equal('false');
  expect(el.shadowRoot!.querySelector('[part="source-status"]') === null).to.equal(true);
  expect(sinkTexts('polite').filter((text) => text === 'Loading…').length).to.equal(loadingCountBeforeError);

  el.error = false;
  await el.updateComplete;
  expect(listBusy()).to.equal('true');
  expect(sinkTexts('polite').filter((text) => text === 'Loading…').length).to.equal(loadingCountBeforeError + 1);

  rejectQuery(new Error('network failure'));
  await waitUntil(() => el.shadowRoot!.querySelector('[part="retry-button"]') !== null);
  expect(listBusy()).to.equal('false');
  await waitUntil(() => sinkTexts('polite').includes('Could not load data'), 'failed load announces error');

  const failCountBeforeError = sinkTexts('polite').filter((text) => text === 'Could not load data').length;
  el.error = true;
  el.dataSource = provider;
  await waitUntil(() => calls === 3);
  const suppressedError = new Error('suppressed failure');
  rejectQuery(suppressedError);
  await waitUntil(
    () => (el as unknown as { sourcePages: { state: { error: unknown } } }).sourcePages.state.error === suppressedError,
    'rejected provider query settled',
  );
  await el.updateComplete;
  expect(sinkTexts('polite').filter((text) => text === 'Could not load data').length).to.equal(failCountBeforeError);
});

it('delivers pending source-page-change notifications after a move or adoption, and drops them when source mode ends', async () => {
  const provider: ThreadListSource = {
    revision: 1,
    query: async ({ page, pageSize }) => ({
      total: 10,
      rows: Array.from({ length: pageSize }, (_, offset) => ({
        key: `t${page * pageSize + offset}`,
        order: page * pageSize + offset,
        value: { id: `t${page * pageSize + offset}`, title: `Thread ${page * pageSize + offset}` },
      })),
      groups: [],
    }),
    lookup: async () => [],
    locate: async () => null,
  };

  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-thread-list grouping="none" .sourcePageSize=${2} .sourcePage=${2} .dataSource=${provider}></lr-thread-list>
  </div>`);
  const el = wrapper.querySelector<LyraThreadList>('lr-thread-list')!;
  await waitUntil(() => el.itemElement('t4') !== null);
  const pageChanges: number[] = [];
  el.addEventListener('lr-source-page-change', (event) => pageChanges.push(event.detail.page));
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  // (a) A same-task move keeps the query-reset notification.
  el.withArchived = true;
  el.remove();
  wrapper.append(el);
  await waitUntil(() => el.itemElement('t0') !== null);
  await el.updateComplete;
  expect(pageChanges).to.deep.equal([0]);

  // (b) An update while detached never emits; reconnecting delivers it once.
  pageChanges.length = 0;
  el.sourcePage = 2;
  await waitUntil(() => el.itemElement('t4') !== null);
  el.withArchived = false;
  el.remove();
  await el.updateComplete;
  await settle();
  expect(pageChanges).to.deep.equal([]);
  wrapper.append(el);
  await waitUntil(() => el.itemElement('t0') !== null);
  await el.updateComplete;
  expect(pageChanges).to.deep.equal([0]);

  // (c) Adoption into another document delivers it once after reconnecting there.
  pageChanges.length = 0;
  el.sourcePage = 2;
  await waitUntil(() => el.itemElement('t4') !== null);
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const frameDoc = frame.contentDocument!;
    el.withArchived = true;
    const adopted = frameDoc.adoptNode(el);
    await el.updateComplete;
    await settle();
    expect(pageChanges).to.deep.equal([]);
    frameDoc.body.append(adopted);
    await waitUntil(() => el.itemElement('t0') !== null);
    await el.updateComplete;
    expect(pageChanges).to.deep.equal([0]);
    adopted.remove();
    wrapper.append(el);
    await el.updateComplete;
  } finally {
    frame.remove();
  }

  // Leaving source mode drops a pending notification.
  pageChanges.length = 0;
  el.sourcePage = 2;
  await waitUntil(() => el.itemElement('t4') !== null);
  el.withArchived = false;
  el.dataSource = undefined;
  el.dataSource = provider;
  await waitUntil(() => el.itemElement('t0') !== null);
  await el.updateComplete;
  expect(pageChanges).to.deep.equal([]);
});

it('aborts group-toggle commit when lr-group-toggle-request disconnects, reattaches, or adopts the list', async () => {
  for (const mode of ['disconnect', 'reattach', 'adopt'] as const) {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-thread-list
        style="block-size:200px"
        grouping="custom"
        .groupBy=${() => 'team'}
        .threads=${[{ id: 'a', title: 'Alpha' }]}
      ></lr-thread-list>
    </div>`);
    const el = wrapper.querySelector<LyraThreadList>('lr-thread-list')!;
    await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[part="group-toggle"]') != null);
    const toggle = el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!.querySelector<HTMLButtonElement>('[part="group-toggle"]')!;
    let commits = 0;
    el.addEventListener('lr-group-toggle', () => { commits++; });
    const frame = mode === 'adopt' ? document.createElement('iframe') : null;
    if (frame) document.body.append(frame);
    try {
      el.addEventListener('lr-group-toggle-request', () => {
        if (mode === 'disconnect') {
          el.remove();
        } else if (mode === 'reattach') {
          el.remove();
          wrapper.append(el);
        } else {
          const frameDoc = frame!.contentDocument!;
          frameDoc.body.append(frameDoc.adoptNode(el));
        }
      }, { once: true });
      toggle.click();
      expect(el.collapsedGroupIds, mode).to.deep.equal([]);
      expect(commits, mode).to.equal(0);
    } finally {
      if (frame) {
        el.remove();
        frame.remove();
      }
    }
  }
});

it('paints a hovered and active group toggle with system highlight colors under forced colors', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-thread-list
      style="block-size:200px"
      grouping="custom"
      .groupBy=${() => 'work'}
      .threads=${[{ id: 'a', title: 'Alpha' }]}
    ></lr-thread-list>
    <div style="background-color: Highlight; color: HighlightText"></div>
  </div>`);
  const el = wrapper.querySelector<LyraThreadList>('lr-thread-list')!;
  await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[part="group-toggle"]') != null);
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  let pressed = false;
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const probeStyle = getComputedStyle(wrapper.lastElementChild!);
    const highlight = probeStyle.backgroundColor;
    const highlightText = probeStyle.color;
    const toggle = el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!.querySelector<HTMLElement>('[part="group-toggle"]')!;
    await hoverUntilMatched(toggle, 'pointer reaches group toggle');
    await waitUntil(
      () => getComputedStyle(toggle).backgroundColor === highlight && getComputedStyle(toggle).color === highlightText,
      'hovered group toggle paints system highlight colors',
    );
    await sendMouse({ type: 'down' });
    pressed = true;
    await waitUntil(
      () => getComputedStyle(toggle).backgroundColor === highlight && getComputedStyle(toggle).color === highlightText,
      'active group toggle paints system highlight colors',
    );
  } finally {
    if (pressed) await sendMouse({ type: 'up' });
    await resetMouse();
    await setForcedColors('none');
  }
});

it('does not commit a group toggle whose group the request listener removed', async () => {
  const changes: Record<string, (el: LyraThreadList) => void> = {
    'cleared threads': (el) => { el.threads = []; },
    'grouping none': (el) => { el.grouping = 'none'; },
    'other groupBy': (el) => { el.groupBy = () => 'elsewhere'; },
    'same group': (el) => { el.threads = [{ id: 'b', title: 'Beta' }]; },
  };
  for (const [name, change] of Object.entries(changes)) {
    const el = await fixture<LyraThreadList>(html`
      <lr-thread-list style="block-size:200px" grouping="custom" .groupBy=${() => 'team'}
        .threads=${[{ id: 'a', title: 'Alpha' }]}></lr-thread-list>
    `);
    const toggle = (): HTMLButtonElement | null | undefined =>
      el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector<HTMLButtonElement>('[part="group-toggle"]');
    await waitUntil(() => toggle() != null);
    const commits: string[] = [];
    el.addEventListener('lr-group-toggle', (event) => commits.push(event.detail.groupId));
    el.addEventListener('lr-group-toggle-request', () => change(el), { once: true });
    toggle()!.click();
    const kept = name === 'same group';
    expect(commits, name).to.have.length(kept ? 1 : 0);
    expect(el.collapsedGroupIds, name).to.have.length(kept ? 1 : 0);
  }
});
