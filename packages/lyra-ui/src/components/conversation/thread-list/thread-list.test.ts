import { accessibleName } from '../../../../test/accessible-name.js';
import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-thread-list.js';
import '../../lr-chip.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import '../../lr-dropdown.js';
import type { LyraThreadList } from '../../lr-thread-list.js';
import type { LyraConversationItem } from '../conversation-item/conversation-item.class.js';
import { renderedItems, renderedThreadIds, dataRows, dataRow } from '../../../../test/thread-list-fixtures.js';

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
  expect((await queryPromise).detail).to.deep.equal({ query: "Manual", text: "Manual" });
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
  expect(descriptorReads, 'the closed display schema is inspected once').to.equal(9);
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

it('suppresses automatic group-collapse commit when a request listener writes back collapsedGroupIds without preventDefault', async () => {
  const el = await fixture<LyraThreadList>(html`
    <lr-thread-list
      grouping="custom"
      .groupBy=${() => 'team'}
      .threads=${[{ id: 't1', title: 'Alpha' }]}
    ></lr-thread-list>
  `);
  await el.updateComplete;
  const list = el.shadowRoot!.querySelector('lr-virtual-list') as unknown as {
    updateComplete: Promise<boolean>;
    shadowRoot: ShadowRoot;
  };
  await list.updateComplete;
  const toggle = list.shadowRoot.querySelector<HTMLButtonElement>('[part="group-toggle"]')!;
  const settled: string[] = [];
  el.addEventListener('lr-group-toggle', (event) => settled.push(event.detail.groupId));
  el.addEventListener('lr-group-toggle-request', () => {
    // Reassign the current array value without calling preventDefault().
    el.collapsedGroupIds = el.collapsedGroupIds;
  });

  toggle.click();
  await el.updateComplete;
  expect(el.collapsedGroupIds).to.deep.equal([]);
  expect(settled).to.deep.equal([]);
});

it('suppresses automatic source-page commit when a request listener writes back sourcePageNumber without preventDefault', async () => {
  const el = await fixture<LyraThreadList>(html`
    <lr-thread-list
      grouping="none"
      source-page-size="1"
      .dataSource=${{
        revision: 1,
        query: async ({ pageNumber }: { pageNumber: number }) => ({
          total: 2,
          rows: [{ key: `t${pageNumber - 1}`, order: pageNumber - 1, value: { id: `t${pageNumber - 1}`, title: `Thread ${pageNumber - 1}` } }],
          groups: [],
        }),
        lookup: async (keys: readonly string[]) =>
          keys.map((key, index) => ({ key, order: index, value: { id: key, title: `Thread ${key}` } })),
        locate: async () => null,
      }}
    ></lr-thread-list>
  `);
  await waitUntil(() => el.sourceTotal === 2);
  await el.updateComplete;
  const pager = el.shadowRoot!.querySelector<HTMLElement>('[part="source-pagination"]')!;
  const settled: number[] = [];
  el.addEventListener('lr-source-page-change', (event) => settled.push(event.detail.pageNumber));
  el.addEventListener('lr-source-page-change-request', () => {
    el.sourcePageNumber = el.sourcePageNumber;
  });

  pager.dispatchEvent(new CustomEvent('lr-page-change', { bubbles: true, composed: true, detail: { page: 2 } }));
  await el.updateComplete;
  expect(el.sourcePageNumber).to.equal(1);
  expect(settled).to.deep.equal([]);
});
