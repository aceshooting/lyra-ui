import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { createRef, ref } from 'lit/directives/ref.js';
import '../../lr-button.js';
import '../../lr-virtual-list.js';
import type { LyraVirtualList } from '../../lr-virtual-list.js';
import type { LyraVirtualListIndexedSource } from '../../lr-virtual-list.js';
import { storyColor } from '../../../../../../.storybook/theme-contract.js';

interface DemoMessage {
  id: string;
  author: string;
  text: string;
}

function buildMessages(count: number): DemoMessage[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `msg-${i}`,
    author: i % 2 === 0 ? 'Alex' : 'Assistant',
    text:
      i % 7 === 0
        ? `Message ${i} -- this one runs quite a bit longer than the others, wrapping across several lines so the auto row-height measurement path actually has varying heights to reconcile instead of every row being identical.`
        : `Message ${i}`,
  }));
}

const messages = buildMessages(2000);

const indexedMessages: LyraVirtualListIndexedSource<DemoMessage> = {
  count: 100_000,
  itemAt(index) {
    return {
      id: `indexed-${index}`,
      author: index % 2 === 0 ? 'Alex' : 'Assistant',
      text: `Synthetic message ${index + 1}`,
    };
  },
  keyAt(index) {
    return `indexed-${index}`;
  },
  indexOfKey(key) {
    if (typeof key !== 'string') return -1;
    const match = /^indexed-(\d+)$/.exec(key);
    return match ? Number(match[1]) : -1;
  },
};

const narrowMessages: DemoMessage[] = [
  {
    id: 'narrow-long',
    author: 'Alex',
    text: `This deliberately unbroken value wraps in an ordinary auto-height row: ${'x'.repeat(160)}`,
  },
  {
    id: 'narrow-following',
    author: 'Assistant',
    text: 'The measured first row leaves this following item at its correct offset.',
  },
];

const renderMessage: LyraVirtualList<DemoMessage>['renderItem'] = (m, index) => {
  return html`
    <div style="display:flex; gap:0.5rem; padding:0.5rem 0.75rem; border-block-end:1px solid var(--lr-color-border);">
      <strong style="flex:0 0 auto; min-inline-size:5rem;">${m.author}</strong>
      <span>#${index} — ${m.text}</span>
    </div>
  `;
};

const keyFunction: LyraVirtualList<DemoMessage>['keyFunction'] = item => item.id;

const meta: Meta = {
  title: 'VirtualList',
  component: 'lr-virtual-list',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A windowed/virtualized list host -- only the rows within the viewport (plus `overscan` padding) are ever real DOM, regardless of how large `items` is. Array-valued items/source sequences are copied, bounded, and frozen while retaining generic row identity; reassign a new array after sequence changes.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`
    <lr-virtual-list
      style="max-width: 32rem; --lr-virtual-list-height: 20rem;"
      .items=${messages}
      .renderItem=${renderMessage}
      .keyFunction=${keyFunction}
    ></lr-virtual-list>
  `,
};

/** Open a conversation at a saved row as soon as the list is attached. */
export const OpenAtRow: Story = {
  render: () => html`
    <lr-virtual-list
      style="max-width: 32rem; --lr-virtual-list-height: 20rem;"
      .items=${messages}
      .renderItem=${renderMessage}
      .keyFunction=${keyFunction}
      ${ref((element?: Element) => {
        const list = element as LyraVirtualList | undefined;
        if (list && !list.hasUpdated) list.scrollToIndex(950, { align: 'start', behavior: 'instant' });
      })}
    ></lr-virtual-list>
  `,
};

export const FixedRowHeight: Story = {
  render: () => html`
    <lr-virtual-list
      style="max-width: 32rem; --lr-virtual-list-height: 20rem;"
      row-height="56"
      .items=${messages}
      .renderItem=${renderMessage}
      .keyFunction=${keyFunction}
    ></lr-virtual-list>
  `,
};

/** A count/index source renders 100,000 synthetic rows without first allocating 100,000 items. */
export const ResponsiveGallery: Story = {
  render: () => html`
    <lr-virtual-list columns="auto" min-cell-width="140" cell-gap="12" cell-aspect-ratio="1.5" row-projection="light"
      .source=${indexedMessages}
      .renderItem=${(_item: unknown, index: number) => html`
        <div style="display:grid;place-items:center;block-size:100%;background:var(--lr-color-surface-raised);border:var(--lr-border-width-thin) solid var(--lr-color-border);box-sizing:border-box">
          Tile ${index + 1}
        </div>`}>
    </lr-virtual-list>`,
};

export const IndexedSource: Story = {
  render: () => html`
    <lr-virtual-list
      style="max-width: 32rem; --lr-virtual-list-height: 20rem;"
      row-height="56"
      active-item-id="indexed-90000"
      .source=${indexedMessages}
      .renderItem=${renderMessage}
    ></lr-virtual-list>
  `,
};

export const WideOverscan: Story = {
  render: () => html`
    <lr-virtual-list
      style="max-width: 32rem; --lr-virtual-list-height: 20rem;"
      overscan="20"
      .items=${messages}
      .renderItem=${renderMessage}
      .keyFunction=${keyFunction}
    ></lr-virtual-list>
  `,
};

export const Empty: Story = {
  render: () => html`
    <lr-virtual-list
      style="max-width: 32rem; --lr-virtual-list-height: 20rem;"
      .items=${[]}
      .renderItem=${renderMessage}
      .keyFunction=${keyFunction}
    ></lr-virtual-list>
  `,
};

/** The hover preview's width, style, color, and inward offset can be themed separately without
 *  changing the focus ring or adding a pressed state to the scrollport. */
export const ThemedHoverOutline: Story = {
  name: 'Themed hover outline (cssprops)',
  parameters: {
    docs: {
      description: {
        story:
          'Hover the scroll region to see `--lr-virtual-list-hover-outline-width`, `--lr-virtual-list-hover-outline-style`, `--lr-virtual-list-hover-outline-color`, and `--lr-virtual-list-hover-outline-offset` inherited from its ancestor. Pressing the scrollport intentionally keeps the same hover preview: it is a scroll region, not an action.',
      },
    },
  },
  render: () => html`
    <div
      style="max-inline-size: 32rem; --lr-virtual-list-hover-outline-width: var(--lr-border-width-thick); --lr-virtual-list-hover-outline-style: dashed; --lr-virtual-list-hover-outline-color: ${storyColor(
        'warning',
      )}; --lr-virtual-list-hover-outline-offset: calc(-1 * var(--lr-border-width-thick));"
    >
      <lr-virtual-list
        aria-label="Themed hover outline"
        style="--lr-virtual-list-height: 12rem;"
        .items=${messages.slice(0, 24)}
        .renderItem=${renderMessage}
        .keyFunction=${keyFunction}
      ></lr-virtual-list>
    </div>
  `,
};

/** The opt-in theme-level scrollbar hooks retheme this viewport, plus every other internal scroll
 *  container in the library, from one declaration on an ancestor. */
export const ThemedScrollbar: Story = {
  name: 'Themed scrollbar (theme-level cssprops)',
  parameters: {
    docs: {
      description: {
        story:
          'Setting `--lr-theme-scrollbar-width` and `--lr-theme-scrollbar-gutter` on an ancestor retunes this viewport -- and, set on `:root`, every other internal scroll container in the library (`lr-table`, `lr-scroller`, `lr-carousel`, `lr-time-input`, `lr-emoji-picker`, `lr-code-block`, `lr-code-editor`) at once.',
      },
    },
  },
  render: () => html`
    <div style="max-inline-size: 32rem; --lr-theme-scrollbar-width: thin; --lr-theme-scrollbar-gutter: stable;">
      <lr-virtual-list
        aria-label="Themed scrollbar"
        style="--lr-virtual-list-height: 12rem;"
        .items=${messages.slice(0, 24)}
        .renderItem=${renderMessage}
        .keyFunction=${keyFunction}
      ></lr-virtual-list>
    </div>
  `,
};

/**
 * At a 320px allocation, ordinary long row content wraps and the default auto-height measurement
 * follows the resulting height in both text directions. Consumer content that intentionally sets
 * `white-space: nowrap` instead retains a horizontal scrollport on the list.
 */
export const NarrowLongRows: Story = {
  render: () => html`
    <div style="display:grid; gap:var(--lr-space-l);">
      <section>
        <h3>LTR</h3>
        <lr-virtual-list
          aria-label="Narrow long rows, left-to-right"
          style="inline-size:320px; max-inline-size:100%; --lr-virtual-list-height:12rem;"
          .items=${narrowMessages}
          .renderItem=${renderMessage}
          .keyFunction=${keyFunction}
        ></lr-virtual-list>
      </section>
      <section dir="rtl">
        <h3>RTL</h3>
        <lr-virtual-list
          aria-label="Narrow long rows, right-to-left"
          style="inline-size:320px; max-inline-size:100%; --lr-virtual-list-height:12rem;"
          .items=${narrowMessages}
          .renderItem=${renderMessage}
          .keyFunction=${keyFunction}
        ></lr-virtual-list>
      </section>
    </div>
  `,
};

/** A consumer can keep intentionally unbroken content on one horizontal scrollport. */
export const NarrowNoWrapOptOut: Story = {
  render: () => html`
    <lr-virtual-list
      aria-label="Narrow no-wrap row"
      style="inline-size:320px; max-inline-size:100%; --lr-virtual-list-height:8rem;"
      .items=${[narrowMessages[0]]}
      .renderItem=${(item: unknown) => html`
        <span style="white-space:nowrap">${(item as DemoMessage).text}</span>
      `}
      .keyFunction=${keyFunction}
    ></lr-virtual-list>
  `,
};

/** `active-item-id` smoothly scrolls the matching row into view -- click a button to jump. */
export const ScrollToActive: Story = {
  render: () => {
    const setActive = (id: string) => {
      const list = document.getElementById('active-demo-list') as LyraVirtualList;
      list.activeItemId = id;
    };
    return html`
      <div style="display:flex; flex-direction:column; gap:0.5rem; max-width:32rem;">
        <div style="display:flex; gap:0.5rem;">
          <button @click=${() => setActive('msg-5')}>Jump to #5</button>
          <button @click=${() => setActive('msg-950')}>Jump to #950</button>
          <button @click=${() => setActive('msg-1999')}>Jump to #1999</button>
        </div>
        <lr-virtual-list
          id="active-demo-list"
          style="--lr-virtual-list-height: 20rem;"
          .items=${messages}
          .renderItem=${renderMessage}
          .keyFunction=${keyFunction}
        ></lr-virtual-list>
      </div>
    `;
  },
};

/** Real group markers are measured entries, so even a wrapping label reserves space before its row. */
export const MeasuredGroupMarkers: Story = {
  render: () => {
    const rows = messages.slice(0, 36);
    return html`
      <lr-virtual-list
        aria-label="Messages with measured group markers"
        style="inline-size:320px; max-inline-size:100%; --lr-virtual-list-height:20rem;"
        row-height="56"
        .items=${rows}
        .groups=${[
          { key: 'recent', label: 'Recent messages', startIndex: 0 },
          {
            key: 'earlier',
            label: 'Earlier messages with a deliberately long marker that wraps at this allocation',
            startIndex: 18,
          },
        ]}
        .renderItem=${renderMessage}
        .keyFunction=${keyFunction}
      ></lr-virtual-list>
    `;
  },
};

/**
 * `renderStickyGroup` pins a copy of the current group's header to the top of the viewport, and
 * pushes it off as the next group arrives. The real header here is an ordinary row (that is why the
 * `groups` entries carry `label: ''` -- they are position anchors only, so no second marker
 * renders), and the pinned copy is `aria-hidden`, `inert`, and pointer-transparent. Interactive
 * actions belong to the real row so they retain one semantic and keyboard owner.
 */
export const StickyGroups: Story = {
  render: () => {
    const groupSize = 25;
    const rows = messages.slice(0, 200).map((m, i) => ({ ...m, group: `Batch ${Math.floor(i / groupSize) + 1}` }));
    type Row = (typeof rows)[number];
    const groupStarts = rows
      .map((row, index) => ({ row, index }))
      .filter(({ index }) => index % groupSize === 0)
      .map(({ row, index }) => ({ key: row.group, label: '', startIndex: index }));

    const header = (label: string) => html`
      <div
        style="padding:0.375rem 0.75rem; background:var(--lr-virtual-list-sticky-group-bg); color:var(--lr-color-text-quiet); font-weight:600;"
      >
        ${label}
      </div>
    `;

    return html`
      <style>
        #sticky-demo-list::part(sticky-group) {
          box-shadow: var(--lr-shadow);
        }
      </style>
      <lr-virtual-list
        id="sticky-demo-list"
        style="max-width:32rem; --lr-virtual-list-height:20rem; --lr-virtual-list-sticky-group-bg:var(--lr-color-surface-raised)"
        .items=${rows}
        .groups=${groupStarts}
        .renderItem=${(item: Row, index: number) =>
          index % groupSize === 0 ? header(item.group) : renderMessage(item, index)}
        .keyFunction=${keyFunction}
        .renderStickyGroup=${(group: { key: string | number }) => header(String(group.key))}
      ></lr-virtual-list>
    `;
  },
};

/** Demonstrates `has-more`/`loading` gating `lr-load-more` -- scroll near the bottom to trigger a simulated fetch. */
export const LoadMore: Story = {
  render: () => {
    let page = buildMessages(40);
    const onLoadMore = (e: Event) => {
      const list = e.target as LyraVirtualList;
      queueMicrotask(() => {
        if (!list.isConnected) return;
        list.loading = true;
        list.items = page;
      });
      setTimeout(() => {
        page = [
          ...page,
          ...buildMessages(20).map((m, i) => ({ ...m, id: `page2-${i}`, text: `Loaded more: ${m.text}` })),
        ];
        list.items = page;
        list.loading = false;
        if (page.length >= 100) list.hasMore = false;
      }, 600);
    };
    return html`
      <lr-virtual-list
        style="max-width: 32rem; --lr-virtual-list-height: 20rem;"
        .items=${page}
        .renderItem=${renderMessage}
        .keyFunction=${keyFunction}
        has-more
        @lr-load-more=${onLoadMore}
      ></lr-virtual-list>
    `;
  },
};

/**
 * `scrollElement` hands the scrollport to an ancestor that already scrolls, for a list embedded in
 * a longer page rather than sized as its own panel. The list's own viewport stops scrolling and
 * grows to its full virtual extent, so this box's single scrollbar moves the lead-in copy *and*
 * re-windows the 2000-row list. There is no ancestor auto-detection -- the scroller is the element
 * you name and nothing else, so an unrelated `overflow` rule on some wrapper can never silently
 * take the job over.
 */
export const ExternalScrollElement: Story = {
  render: () => {
    // The scroller's own ref commits before its children's, so the list's ref callback below is the
    // first moment both elements exist -- wiring it the other way round reads an empty ref.
    const scrollerRef = createRef<HTMLElement>();
    return html`
      <div
        style="max-width: 32rem; block-size: 20rem; overflow: auto; border: var(--lr-border-width-thin) solid var(--lr-color-border); border-radius: var(--lr-radius);"
        ${ref(scrollerRef)}
      >
        <p style="margin: 0; padding: var(--lr-space-m); color: var(--lr-color-text-quiet);">
          Ordinary page content above the list. Scroll this box: the paragraph
          leaves, and the list keeps windowing against the very same scrollbar
          instead of introducing a second, nested one.
        </p>
        <lr-virtual-list
          ${ref((element?: Element) => {
            const list = element as LyraVirtualList | undefined;
            if (list) list.scrollElement = scrollerRef.value;
          })}
          .items=${messages}
          .renderItem=${renderMessage}
          .keyFunction=${keyFunction}
        ></lr-virtual-list>
      </div>
    `;
  },
};

/**
 * `row-projection="light"` renders the windowed rows into the host's own light DOM, so the
 * document stylesheet below reaches row content directly — no custom properties threaded through
 * the shadow boundary, no per-row custom element. The component still owns windowing, measurement
 * and the ARIA contract: positioning lives on the shadow-side `[part="row"]` wrapper, which the
 * document cannot select.
 *
 * The same rules would style these rows unvirtualized, which is the whole point. Note that they are
 * written as descendant selectors — a child combinator would not survive, because each projected
 * row sits inside one component-owned `[data-lr-virtual-list-row]` wrapper.
 */
export const LightDomProjection: Story = {
  render: () => html`
    <style>
      .projected-demo .projected-title {
        font-weight: var(--lr-font-weight-semibold);
        color: var(--lr-color-brand);
      }
      .projected-demo .projected-meta {
        color: var(--lr-color-text-quiet);
        font-size: var(--lr-font-size-sm);
      }
    </style>
    <div class="projected-demo" style="max-width: 32rem;">
      <lr-virtual-list
        row-projection="light"
        style="--lr-virtual-list-height: 20rem;"
        .items=${messages}
        .renderItem=${(item: DemoMessage) => html`
          <div class="projected-title">${item.author}</div>
          <div class="projected-meta">${item.text}</div>
        `}
        .keyFunction=${keyFunction}
      ></lr-virtual-list>
    </div>
  `,
};

/** With `keep-position` the rows in view stay in place when older rows are loaded in front of them. */
export const KeepPosition: Story = {
  render: () => {
    let older = 0;
    const load = (event: Event): void => {
      const list = (event.target as HTMLElement).parentElement!.querySelector('lr-virtual-list')!;
      const added = Array.from({ length: 5 }, () => ({ id: `older-${++older}`, author: 'Earlier', text: `Older message ${older}` }));
      list.items = [...added.reverse(), ...list.items];
    };
    return html`
      <div style="max-width: 32rem;">
        <lr-button @click=${load}>Load older messages</lr-button>
        <lr-virtual-list
          keep-position
          style="--lr-virtual-list-height: 20rem;"
          .items=${messages}
          .renderItem=${renderMessage}
          .keyFunction=${keyFunction}
        ></lr-virtual-list>
      </div>
    `;
  },
};

/** Scroll travel is scaled while visible rows retain their normal height. */
export const MillionRowSource: Story = {
  parameters: { docs: { description: { story: 'One million addressable rows with a bounded visible window. Call requestUpdate() after mutating the indexed count or callback closures to refresh key lookup and geometry.' } } },
  render: () => html`
    <lr-virtual-list
      style="max-width:32rem;--lr-virtual-list-height:20rem"
      row-height="56"
      active-item-id="indexed-999999"
      .source=${{ ...indexedMessages, count: 1_000_000 }}
      .renderItem=${renderMessage}
    ></lr-virtual-list>
  `,
};
