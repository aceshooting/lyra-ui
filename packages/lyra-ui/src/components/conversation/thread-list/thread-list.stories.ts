import { html, nothing, type TemplateResult } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '../../lr-thread-list.js';
import type { LyraChatThread, LyraThreadList } from './thread-list.class.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import '../../lr-dropdown.js';
import '../../lr-badge.js';
import type { MenuItemSelectDetail } from '../../lr-menu.js';

const meta: Meta = {
  title: 'ThreadList',
  component: 'lr-thread-list',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A conversation row with slot="" belongs to the default slot exactly like a row with no slot attribute, including after reconnect. Named slots retain their distinct roles. The conversation sidebar: a grouped, searchable list of chat sessions with unique nonempty, nonblank first-wins IDs, pin/archive/delete/rename affordances, and lr-virtual-list virtualization. Invalid-only data does not suppress valid slotted rows, and custom grouping omits rows whose callback does not return a nonblank group ID.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

const now = new Date();
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

const threads: LyraChatThread[] = [
  { id: '1', title: 'Deploy pipeline investigation', pinned: true, timestamp: hoursAgo(2) },
  {
    id: '2',
    title: 'Refactor the auth module',
    excerpt: 'Can you check why the token refresh…',
    timestamp: hoursAgo(1),
  },
  { id: '3', title: 'Weekly summary draft', timestamp: hoursAgo(20) },
  { id: '4', title: 'Onboarding doc review', timestamp: daysAgo(3) },
  { id: '5', title: 'Old Q1 planning thread', timestamp: daysAgo(45) },
  { id: '6', title: 'Archived spike', archived: true, timestamp: daysAgo(10) },
];
const narrowUnbrokenThreadText = 'ConversationIdentifierWithoutNaturalBreaks'.repeat(6);
const narrowRtlThreads: LyraChatThread[] = [
  {
    id: 'rtl-active',
    title: narrowUnbrokenThreadText,
    excerpt: narrowUnbrokenThreadText,
    pinned: true,
    timestamp: hoursAgo(1),
  },
  {
    id: 'rtl-archived',
    title: narrowUnbrokenThreadText,
    excerpt: narrowUnbrokenThreadText,
    archived: true,
    timestamp: daysAgo(1),
  },
];
const boundaryThreads: LyraChatThread[] = Array.from({ length: 40 }, (_, index) => ({
  id: `boundary-${index}`,
  title: `Virtualized conversation ${index + 1}`,
  timestamp: hoursAgo(index),
}));
const collidingIdentityThreads: Array<LyraChatThread & { group: string }> = Array.from({ length: 30 }, (_, index) => ({
  id: index === 29 ? 'group:today' : `ordinary-${index}`,
  title: `Grouped conversation ${index + 1}`,
  group: 'today',
}));

export const Default: Story = {
  render: () =>
    html`<div style="block-size:400px;inline-size:320px;border:1px solid var(--lr-color-border);">
      <lr-thread-list
        searchable
        active-conversation-id="2"
        .threads=${threads}
        .rowActions=${['pin', 'archive', 'delete']}
      ></lr-thread-list>
    </div>`,
};

/** `renderActions` renders, in place of the built-in pin/archive/delete icon buttons, a fully custom
 *  per-row menu -- the shape a consumer with its own richer row-action surface (an `<lr-dropdown>`
 *  containing `<lr-menu>`
 *  Rename/Delete, a rename dialog, delete-confirmation state, etc.) needs instead of `rowActions`'
 *  closed `pin | archive | delete` set. `rowActions` is left unset here, so nothing built-in
 *  precedes the menu in the `actions` slot -- setting both would append this menu after the
 *  built-in buttons instead. */
export const CustomRowActions: Story = {
  render: () =>
    html`<div style="block-size:400px;inline-size:320px;border:1px solid var(--lr-color-border);">
      <lr-thread-list
        searchable
        active-conversation-id="2"
        .threads=${threads}
        .renderActions=${(thread: LyraChatThread) => html`
          <lr-dropdown placement="bottom-end">
            <button
              slot="trigger"
              aria-label="Conversation actions"
              style="border:none;background:none;cursor:pointer;font-size:1.25rem;line-height:1;padding:0.25rem;"
            >
              ⋮
            </button>
            <lr-menu
              label="Conversation actions"
              @lr-select=${(e: CustomEvent<MenuItemSelectDetail>) =>
                console.log(e.detail.item.value, thread.id)}
            >
              <lr-menu-item value="rename">Rename</lr-menu-item>
              <lr-menu-item value="delete" variant="danger">Delete</lr-menu-item>
            </lr-menu>
          </lr-dropdown>
        `}
      ></lr-thread-list>
    </div>`,
};

/** A short list: the row-action menu of any row opens at full size outside the 100px list, below
 *  or above its trigger, instead of being squeezed and clipped by the virtual viewport. Rows default
 *  their overlays to the `fixed` strategy, so no consumer CSS is needed. */
export const ShortListRowActions: Story = {
  render: () =>
    html`<div style="block-size:100px;inline-size:320px;display:flex;flex-direction:column;border:1px solid var(--lr-color-border);">
      <lr-thread-list
        grouping="none"
        style="flex:1;min-block-size:0"
        .threads=${threads}
        .renderActions=${() => html`
          <lr-dropdown placement="bottom-end">
            <button
              slot="trigger"
              aria-label="Conversation actions"
              style="border:none;background:none;cursor:pointer;font-size:1.25rem;line-height:1;padding:0.25rem;"
            >
              ⋮
            </button>
            <lr-menu label="Conversation actions">
              <lr-menu-item value="rename">Rename</lr-menu-item>
              <lr-menu-item value="archive">Archive</lr-menu-item>
              <lr-menu-item value="delete" variant="danger">Delete</lr-menu-item>
            </lr-menu>
          </lr-dropdown>
        `}
      ></lr-thread-list>
    </div>`,
};

/** A row-menu trigger revealed on row hover or focus. The open menu sits in the browser top layer,
 *  where Chromium and WebKit stop matching `:hover`/`:focus-within` on the row, so the reveal also
 *  keys on `row-item-base-menu-open` -- carried through an inherited custom property, since
 *  `::part()` cannot be followed by a descendant. The trigger stays visible and the row keeps its
 *  hover tint until the menu closes, wherever the pointer or focus goes meanwhile. */
export const HoverRevealedRowMenu: Story = {
  render: () =>
    html`<style>
        .hover-revealed-row-menu lr-thread-list::part(row-item-base):hover,
        .hover-revealed-row-menu lr-thread-list::part(row-item-base):focus-within,
        .hover-revealed-row-menu lr-thread-list::part(row-item-base-menu-open) {
          --story-row-actions-opacity: 1;
        }
        .hover-revealed-row-menu lr-thread-list::part(row-actions) {
          opacity: var(--story-row-actions-opacity, 0);
        }
      </style>
      <div
        class="hover-revealed-row-menu"
        style="block-size:400px;inline-size:320px;border:1px solid var(--lr-color-border);"
      >
        <lr-thread-list
          active-conversation-id="2"
          .threads=${threads}
          .renderActions=${(thread: LyraChatThread) => html`
            <lr-dropdown placement="bottom-end">
              <button
                slot="trigger"
                aria-label=${`Actions for ${thread.title}`}
                style="border:none;background:none;cursor:pointer;font-size:1.25rem;line-height:1;padding:0.25rem;"
              >
                ⋮
              </button>
              <lr-menu label="Conversation actions">
                <lr-menu-item value="rename">Rename</lr-menu-item>
                <lr-menu-item value="archive">Archive</lr-menu-item>
                <lr-menu-item value="delete" variant="danger">Delete</lr-menu-item>
              </lr-menu>
            </lr-dropdown>
          `}
        ></lr-thread-list>
      </div>`,
};

export const WithArchivedShown: Story = {
  render: () =>
    html`<div style="block-size:400px;inline-size:320px;border:1px solid var(--lr-color-border);">
      <lr-thread-list with-archived .threads=${threads}></lr-thread-list>
    </div>`,
};

export const BackgroundStatus: Story = {
  render: () => html`
    <div style="block-size:400px;inline-size:320px;border:1px solid var(--lr-color-border);">
      <lr-thread-list
        searchable
        style="--lr-thread-list-search-border-block-end: none"
        .threads=${[
          { ...threads[1]!, status: 'running', elapsed: 252_000 },
          { ...threads[2]!, status: 'waiting' },
          { ...threads[3]!, status: 'error' },
          threads[4]!,
        ] satisfies LyraChatThread[]}
      ></lr-thread-list>
    </div>
  `,
};

export const FlatUngrouped: Story = {
  render: () =>
    html`<div style="block-size:400px;inline-size:320px;border:1px solid var(--lr-color-border);">
      <lr-thread-list grouping="none" .threads=${threads}></lr-thread-list>
    </div>`,
};

/** A host may make a rendered row temporarily unavailable through `wrapRow`. Keyboard navigation
 * skips that inert row and continues to the following conversation, including when the target has
 * to be mounted beyond the current virtual window. */
export const UnavailableWrappedRow: Story = {
  render: () => html`
    <div style="block-size:240px;inline-size:320px;border:1px solid var(--lr-color-border);">
      <lr-thread-list
        grouping="none"
        .threads=${threads}
        .wrapRow=${(thread: LyraChatThread, row: TemplateResult) =>
          thread.id === '2' ? html`<div inert style="opacity:var(--lr-opacity-disabled);">${row}</div>` : row}
      ></lr-thread-list>
    </div>
  `,
};

/**
 * Scroll to the middle, focus a conversation, then press Home or End. The target is resolved from
 * all 40 threads rather than the mounted window, so the true boundary row is mounted and focused.
 */
export const VirtualKeyboardBoundaries: Story = {
  render: () => html`
    <div style="block-size:240px;inline-size:320px;border:1px solid var(--lr-color-border);">
      <lr-thread-list grouping="none" .threads=${boundaryThreads}></lr-thread-list>
    </div>
  `,
};

/**
 * Activate the last row: its public id intentionally equals the old internal key for the `today`
 * header. Separate internal namespaces mount and activate the thread rather than selecting the
 * header at the top of the virtual model.
 */
export const CollidingActiveIdentity: Story = {
  render: () => html`
    <div data-colliding-identity style="display:grid;gap:var(--lr-space-s);inline-size:320px;max-inline-size:100%;">
      <button
        type="button"
        @click=${(event: Event) => {
          const list = (event.currentTarget as HTMLElement)
            .closest('[data-colliding-identity]')
            ?.querySelector<LyraThreadList>('lr-thread-list');
          if (list) list.activeConversationId = 'group:today';
        }}
      >
        Activate the colliding last thread
      </button>
      <div style="block-size:240px;border:1px solid var(--lr-color-border);">
        <lr-thread-list
          grouping="custom"
          .threads=${collidingIdentityThreads}
          .groupBy=${(thread: LyraChatThread & { group: string }) => thread.group}
        ></lr-thread-list>
      </div>
    </div>
  `,
};

export const SlottedMode: Story = {
  render: () => html`
    <div style="block-size:200px;inline-size:320px;border:1px solid var(--lr-color-border);">
      <lr-thread-list>
        <lr-conversation-item label="Manually composed row 1"></lr-conversation-item>
        <lr-conversation-item label="Manually composed row 2"></lr-conversation-item>
      </lr-thread-list>
    </div>
  `,
};

export const Empty: Story = {
  render: () =>
    html`<div style="block-size:200px;inline-size:320px;border:1px solid var(--lr-color-border);">
      <lr-thread-list searchable .threads=${[]}></lr-thread-list>
    </div>`,
};

export const LoadFailed: Story = {
  name: 'Load failed (error)',
  render: () =>
    html`<div style="block-size:280px;inline-size:320px;border:1px solid var(--lr-color-border);">
      <lr-thread-list
        searchable
        error
        error-description="Check your connection and retry."
        .threads=${threads}
      ></lr-thread-list>
    </div>`,
};

/** Exact 320px RTL stress allocation: searchable data mode, active/pinned and archived rows, and
 * all built-in row actions keep long unbroken content inside the sidebar rather than widening it. */
export const Narrow320px: Story = {
  name: 'Narrow RTL (320px, long content)',
  render: () =>
    html`<div
      dir="rtl"
      style="display:flex;inline-size:320px;max-inline-size:100%;block-size:300px;outline:1px dashed var(--lr-color-border);"
    >
      <lr-thread-list
        searchable
        with-archived
        active-conversation-id="rtl-active"
        .threads=${narrowRtlThreads}
        .rowActions=${['pin', 'archive', 'delete']}
      ></lr-thread-list>
    </div>`,
};

export const RenderHooks: Story = {
  render: () => html`
    <style>
      .hook-parts::part(viewport) {
        scrollbar-color: var(--lr-color-brand) var(--lr-color-surface);
        scrollbar-gutter: stable;
      }
      .hook-parts::part(row-start),
      .hook-parts::part(row-meta) {
        display: inline-flex;
        gap: var(--lr-space-xs);
        --lr-theme-color-brand-fill-loud: var(--lr-color-success);
      }
      .hook-parts::part(row-content) {
        display: grid;
        gap: var(--lr-space-2xs);
      }
      .hook-lists {
        display: flex;
        flex-wrap: wrap;
        gap: var(--lr-space-l);
      }
      .hook-lists > div {
        block-size: 400px;
        inline-size: 360px;
        border: 1px solid var(--lr-color-border);
      }
    </style>
    <div class="hook-lists">
      <div><lr-thread-list
        class="hook-parts"
        .threads=${threads}
        .renderStart=${(thread: LyraChatThread) =>
          html`<lr-badge variant=${thread.pinned ? 'brand' : 'neutral'}>AI</lr-badge>`}
        .renderMeta=${(thread: LyraChatThread) => html`<span>${thread.archived ? 'Archived' : 'Knowledge base'}</span>`}
        .getGroupLabel=${({ id }: { id: string }) => `Group: ${id}`}
      ></lr-thread-list></div>
      <div><lr-thread-list
        class="hook-parts"
        .threads=${threads}
        .renderRowContent=${(thread: LyraChatThread) => html`
          <strong>${thread.title}${thread.pinned ? ' (pinned)' : ''}</strong>
          <small>${thread.excerpt ?? 'No preview available'}</small>
        `}
      ></lr-thread-list></div>
    </div>
  `,
};

/** `renderExcerpt` renders into the row item's own `excerpt` slot -- which wins over the
 *  plain-string `excerpt` property -- so rich content like a search-match highlight can be shown
 *  without giving up the built-in title layout and inline-rename affordance the way
 *  `renderRowContent` would require. The first list uses the shipped highlight defaults; the
 *  second retunes all four component-scoped highlight properties. */
export const HighlightedExcerpt: Story = {
  render: () => {
    const renderExcerpt = (thread: LyraChatThread) => {
      const excerpt = thread.excerpt ?? '';
      const query = 'token';
      const index = excerpt.toLowerCase().indexOf(query);
      if (index === -1) return html`${excerpt}`;
      return html`${excerpt.slice(0, index)}<mark>${excerpt.slice(index, index + query.length)}</mark>${excerpt.slice(
        index + query.length
      )}`;
    };
    return html`
      <div
        style="
          display:grid;
          grid-template-columns:repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
          gap:var(--lr-space-m);
        "
      >
        <div style="block-size:400px;border:1px solid var(--lr-color-border);">
          <lr-thread-list .threads=${threads} .renderExcerpt=${renderExcerpt}></lr-thread-list>
        </div>
        <div style="block-size:400px;border:1px solid var(--lr-color-border);">
          <lr-thread-list
            style="
              --lr-thread-list-excerpt-highlight-bg:var(--lr-color-brand-quiet);
              --lr-thread-list-excerpt-highlight-color:var(--lr-color-text);
              --lr-thread-list-excerpt-highlight-radius:var(--lr-radius-pill);
              --lr-thread-list-excerpt-highlight-padding:0 var(--lr-space-2xs);
            "
            .threads=${threads}
            .renderExcerpt=${renderExcerpt}
          ></lr-thread-list>
        </div>
      </div>
    `;
  },
};

/** Row density from the outside, with no token override. In data mode this component builds each
 *  `<lr-conversation-item>` itself two shadow roots down, and forwards the item's own parts out
 *  under the `row-item-*` namespace (`row-*` is the separate wrapper surface around this
 *  component's render-callback output). Setting `::part(row-item-base)`/`::part(row-item-label)`
 *  reaches exactly the two declarations that set row height -- and, unlike the
 *  `::part(row) { --lr-theme-space-s: … }` retheme it replaces, it does *not* leak into the
 *  `renderActions` menu, whose items stay at full size and above the touch-target floor. Opening
 *  the first row's menu also shows the row-stacking fix: a focused row paints over the rows below
 *  it, so the popup is readable rather than covered by rows 2 and 3. */
export const DenseRows: Story = {
  render: () => html`
    <style>
      .dense-rows::part(row-item-base) {
        padding-block: var(--lr-space-2xs);
        padding-inline: var(--lr-space-s);
      }
      .dense-rows::part(row-item-label) {
        font-size: var(--lr-font-size-sm);
      }
      .dense-rows::part(row-item-timestamp) {
        font-size: var(--lr-font-size-2xs);
      }
    </style>
    <div style="block-size:400px;inline-size:320px;border:1px solid var(--lr-color-border);">
      <lr-thread-list
        class="dense-rows"
        active-conversation-id="2"
        .threads=${threads}
        .renderActions=${(thread: LyraChatThread) => html`
          <lr-dropdown placement="bottom-end">
            <button
              slot="trigger"
              aria-label="Conversation actions"
              style="border:none;background:none;cursor:pointer;font-size:1.25rem;line-height:1;padding:0.25rem;"
            >
              ⋮
            </button>
            <lr-menu
              label="Conversation actions"
              @lr-select=${(e: CustomEvent<MenuItemSelectDetail>) =>
                console.log(e.detail.item.value, thread.id)}
            >
              <lr-menu-item value="rename">Rename</lr-menu-item>
              <lr-menu-item value="delete" variant="danger">Delete</lr-menu-item>
            </lr-menu>
          </lr-dropdown>
        `}
      ></lr-thread-list>
    </div>
  `,
};

/** Shared size controls the search field and data-mode rows. Slotted rows keep their own size. */
export const CompactRows: Story = {
  name: 'Shared search and row density',
  render: () => html`
    <div style="display:flex;gap:1rem;">
      <div style="block-size:400px;inline-size:320px;border:1px solid var(--lr-color-border);">
        <lr-thread-list active-conversation-id="2" .threads=${threads}></lr-thread-list>
      </div>
      <div style="block-size:400px;inline-size:320px;border:1px solid var(--lr-color-border);">
        <lr-thread-list searchable size="s" active-conversation-id="2" .threads=${threads}></lr-thread-list>
      </div>
    </div>
  `,
};

interface ProjectThread extends LyraChatThread {
  project: string;
}

const projectThreads: ProjectThread[] = [
  { id: 'p-1', title: 'Authentication follow-up', project: 'Platform' },
  { id: 'p-2', title: 'Release checklist', project: 'Viewer' },
  { id: 'p-3', title: 'Keyboard audit', project: 'Viewer' },
];

export const ControlledProjectGroups: Story = {
  render: () => html`
    <div style="block-size:400px;inline-size:360px;border:1px solid var(--lr-color-border);">
      <lr-thread-list
        grouping="custom"
        .threads=${projectThreads}
        .groupBy=${(thread: LyraChatThread) => (thread as ProjectThread).project}
        .groupOrder=${['Viewer', 'Platform']}
        .getGroupLabel=${({ id, threads }: { id: string; threads: readonly LyraChatThread[] }) =>
          `${id} (${threads.length})`}
        .renderGroupAdornment=${({ id }: { id: string }) => html`<a href="#group-${id}">Open</a>`}
        .collapsedGroupIds=${['Platform']}
        @lr-group-toggle=${(event: CustomEvent) => console.log('controlled group intent', event.detail)}
      ></lr-thread-list>
    </div>
  `,
};

/** `wrapRow` composes host-owned content around the whole built-in row -- here a trailing tag strip
 *  that has no home in `lr-conversation-item`'s own title/excerpt/meta/actions surface. Its return
 *  value is placed inside a library-owned `part="row-wrapper"`, so the wrapped row can be laid out
 *  from outside (`::part(row-wrapper)`) without threading a class through the callback. The wrapper
 *  is an unstyled block box, so adding it leaves the virtual list's measured row heights unchanged;
 *  the part is row-only -- group headers never pass through `wrapRow`. */
export const WrappedRows: Story = {
  render: () => html`
    <style>
      .wrapped-rows::part(row-wrapper) {
        display: flex;
        flex-direction: column;
        gap: var(--lr-space-2xs);
        padding-block-end: var(--lr-space-xs);
        border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border);
      }
    </style>
    <div style="block-size:400px;inline-size:360px;border:1px solid var(--lr-color-border);">
      <lr-thread-list
        class="wrapped-rows"
        .threads=${threads}
        .wrapRow=${(thread: LyraChatThread, row: unknown) => html`
          ${row}
          <span style="display:flex;gap:var(--lr-space-2xs);padding-inline:var(--lr-space-m);">
            <lr-badge variant=${thread.pinned ? 'brand' : 'neutral'}>${thread.pinned ? 'Pinned' : 'Chat'}</lr-badge>
            ${thread.archived ? html`<lr-badge variant="neutral">Archived</lr-badge>` : null}
          </span>
        `}
      ></lr-thread-list>
    </div>
  `,
};

/** No consumer CSS: the internal `lr-virtual-list` fills whatever height this component was given,
 *  rather than scrolling inside `--lr-virtual-list-height`'s 24rem default. In an auto-height
 *  container (no `block-size` on the pane) the list still falls back to that 24rem default. */
export const FillsItsContainer: Story = {
  render: () => html`
    <div style="display:flex;gap:var(--lr-space-l);align-items:flex-start;">
      <div style="block-size:600px;inline-size:320px;border:1px solid var(--lr-color-border);">
        <lr-thread-list searchable .threads=${threads}></lr-thread-list>
      </div>
      <div style="inline-size:320px;border:1px solid var(--lr-color-border);">
        <lr-thread-list searchable .threads=${threads}></lr-thread-list>
      </div>
    </div>
  `,
};

/** `sticky-groups` pins the current date group's header to the top of the scroll viewport while its
 *  rows are in view, and pushes it off as the next group's header arrives. The pinned copy is a
 *  pointer-transparent visual label; the real header row keeps the heading semantics, tab order,
 *  and collapse action. Style the pinned band itself through `::part(group-sticky)`. */
export const StickyGroups: Story = {
  render: () => {
    const many: LyraChatThread[] = [
      ...Array.from({ length: 12 }, (_, i) => ({
        id: `today-${i}`,
        title: `Today conversation ${i + 1}`,
        excerpt: 'Scroll down to watch the group header pin and hand over.',
        timestamp: hoursAgo(i + 1),
      })),
      ...Array.from({ length: 12 }, (_, i) => ({
        id: `yesterday-${i}`,
        title: `Yesterday conversation ${i + 1}`,
        timestamp: daysAgo(1),
      })),
      ...Array.from({ length: 12 }, (_, i) => ({
        id: `older-${i}`,
        title: `Earlier conversation ${i + 1}`,
        timestamp: daysAgo(12 + i),
      })),
    ];
    return html`
      <style>
        .sticky-demo::part(group-sticky) {
          box-shadow: var(--lr-shadow);
        }
      </style>
      <div style="block-size:400px;inline-size:320px;border:1px solid var(--lr-color-border);">
        <lr-thread-list class="sticky-demo" sticky-groups .threads=${many}></lr-thread-list>
      </div>
    `;
  },
};

/** Group-toggle and row-action hover/pressed colors remain independently themeable while action
 * glyphs inherit the row's text sizing. */
export const InteractionStateHooks: Story = {
  render: () => html`
    <div
      style="
        block-size: 400px;
        inline-size: 320px;
        border: var(--lr-border-width-thin) solid var(--lr-color-border);
        --lr-thread-list-group-toggle-hover-bg: var(--lr-color-warning-quiet);
        --lr-thread-list-group-toggle-hover-color: var(--lr-color-warning);
        --lr-thread-list-group-toggle-active-bg: var(--lr-color-warning);
        --lr-thread-list-group-toggle-active-color: var(--lr-color-on-warning);
        --lr-thread-list-row-action-hover-bg: var(--lr-color-success-quiet);
        --lr-thread-list-row-action-hover-color: var(--lr-color-success);
        --lr-thread-list-row-action-active-bg: var(--lr-color-success);
        --lr-thread-list-row-action-active-color: var(--lr-color-on-success);
      "
    >
      <lr-thread-list
        .threads=${threads}
        .rowActions=${['pin', 'archive', 'delete']}
      ></lr-thread-list>
    </div>
  `,
};

/** `size` puts the built-in search field on the library's one control ladder, so the sidebar's own
 *  filter box matches an adjacent themed search field of the same tier instead of the single fixed
 *  geometry it shipped with. Both spellings of every tier are accepted. */
export const SearchSizeTiers: Story = {
  render: () => html`
    <div style="display:flex;gap:var(--lr-space-m);align-items:flex-start;">
      ${(['s', 'm', 'l', undefined] as const).map(
        (size) => html`
          <div
            style="block-size:280px;inline-size:220px;border:var(--lr-border-width-thin) solid var(--lr-color-border);"
          >
            <lr-thread-list
              searchable
              size=${size ?? nothing}
              .threads=${threads}
            ></lr-thread-list>
          </div>
        `
      )}
    </div>
  `,
};

/** Every search-field geometry hook, moved at once. The tier sizes the field; these move the row
 *  gutter, the gap, and the clear button's box, which the tier deliberately leaves alone. */
export const SearchGeometryHooks: Story = {
  render: () => html`
    <div
      style="
        block-size: 280px;
        inline-size: 320px;
        border: var(--lr-border-width-thin) solid var(--lr-color-border);
        --lr-thread-list-search-padding: var(--lr-space-l);
        --lr-thread-list-search-gap: var(--lr-space-m);
        --lr-thread-list-search-radius: var(--lr-radius-pill);
        --lr-thread-list-search-clear-size: var(--lr-size-2rem);
      "
    >
      <lr-thread-list searchable .threads=${threads}></lr-thread-list>
    </div>
  `,
};

/** All admitted threads remain reachable after structural headings are added. */
export const GroupedAdmissionBoundary: Story = {
  parameters: { docs: { description: { story: 'Ten thousand admitted threads each have a structural heading. Headings do not consume the thread admission budget; activate the final thread to reveal the end of the indexed model.' } } },
  render: () => html`
    <div data-grouped-admission style="display:grid;gap:var(--lr-space-s);inline-size:320px;max-inline-size:100%;">
      <button type="button" @click=${(event: Event) => {
        const list = (event.currentTarget as HTMLElement).closest('[data-grouped-admission]')?.querySelector<LyraThreadList>('lr-thread-list');
        if (list) list.activeConversationId = 'thread-9999';
      }}>Reveal the final thread</button>
      <div style="block-size:240px;border:1px solid var(--lr-color-border);">
        <lr-thread-list grouping="custom" sticky-groups
          .groupBy=${(thread: LyraChatThread) => thread.id}
          .threads=${Array.from({ length: 10000 }, (_, index) => ({ id: `thread-${index}`, title: `Thread ${index + 1}` }))}
        ></lr-thread-list>
      </div>
    </div>
  `,
};

export const InputLimit: StoryObj = {
  render: () => html`<lr-thread-list style="height:240px" .threads=${Array.from({ length: 10001 }, (_, index) => ({ id: `thread${index}`, title: `Thread ${index}` }))}></lr-thread-list>`,
};

const millionThreadSource: import('./thread-list.class.js').ThreadListSource = {
  revision: 1,
  async query({ pageNumber, pageSize, query, signal }) {
    await new Promise(resolve => setTimeout(resolve, 40));
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const term = query.search.trim();
    const index = /^\d+$/.test(term) ? Number(term) : -1;
    const total = term ? (Number.isSafeInteger(index) && index >= 0 && index < 1_000_000 ? 1 : 0) : 1_000_000;
    const rows = Array.from({ length: Math.min(pageSize, Math.max(0, total - (pageNumber - 1) * pageSize)) }, (_, offset) => {
      const order = term ? index : (pageNumber - 1) * pageSize + offset;
      return { key: `thread-${order}`, order, value: { id: `thread-${order}`, title: `Thread ${order}`, timestamp: now } };
    });
    return { total, rows, groups: query.grouping === 'none' || !rows.length ? [] : [{ key: 'today', label: 'Generated threads', startIndex: 0, itemCount: total }] };
  },
  async lookup(keys) {
    return keys.flatMap(key => {
      const order = /^thread-\d+$/.test(key) ? Number(key.slice(7)) : -1;
      return Number.isSafeInteger(order) && order >= 0 && order < 1_000_000
        ? [{ key, order, value: { id: key, title: `Thread ${order}`, timestamp: now } }] : [];
    });
  },
  async locate(key, query) {
    const order = /^thread-\d+$/.test(key) ? Number(key.slice(7)) : -1;
    if (!Number.isSafeInteger(order) || order < 0 || order >= 1_000_000) return null;
    return query.search.trim() ? (String(order) === query.search.trim() ? 0 : null) : order;
  },
};

/** Pages count matching records before collapse; headers remain available on collapsed pages.
 *  `lr-source-page-change` reports every page the list moves to, so a host can persist it. */
export const MillionSource: Story = {
  render: () => html`<p>Browse one million generated threads. Search by an exact thread number from 0 to 999999.</p><lr-thread-list searchable sticky-groups .dataSource=${millionThreadSource}
    @lr-source-page-change=${(event: CustomEvent<{ pageNumber: number }>) => console.log('source page', event.detail.pageNumber)}></lr-thread-list>`,
};

/** A compact history rail: smaller group headers through tokens, with the pin glyph and group
 *  chevron omitted. Pinned rows keep a hidden "Pinned" label and groups keep `aria-expanded`. */
export const DenseRail: Story = {
  render: () => html`<lr-thread-list
    size="s"
    without-pin-icon
    without-group-icon
    style="block-size: 20rem; max-inline-size: 18rem; --lr-thread-list-group-header-padding: var(--lr-space-2xs) var(--lr-space-xs); --lr-thread-list-group-toggle-font-size: var(--lr-font-size-xs); --lr-thread-list-group-toggle-min-block-size: var(--lr-size-1-5rem);"
    .threads=${threads}
  ></lr-thread-list>`,
};

/** The search field takes its fill, border and text colour from `--lr-thread-list-search-*`. */
export const ThemedSearchField: Story = {
  name: 'Themed search field',
  render: () => html`
    <div
      style="
        block-size:400px;inline-size:320px;border:1px solid var(--lr-color-border);
        --lr-thread-list-search-bg: var(--lr-color-brand-quiet);
        --lr-thread-list-search-border-color: var(--lr-color-brand);
        --lr-thread-list-search-color: var(--lr-color-brand);
      "
    >
      <lr-thread-list searchable active-conversation-id="2" .threads=${threads}></lr-thread-list>
    </div>
  `,
};

export const DraggableRows: Story = {
  render: () => html`
    <div style="display:grid;gap:var(--lr-space-m);inline-size:320px;">
      <div style="block-size:240px;">
        <lr-thread-list rows-draggable .threads=${threads.slice(0, 3)}></lr-thread-list>
      </div>
      <div
        @dragover=${(event: DragEvent) => {
          if (event.dataTransfer?.types.includes('application/x-lyra-thread-id')) event.preventDefault();
        }}
        @drop=${(event: DragEvent) => {
          const id = event.dataTransfer?.getData('application/x-lyra-thread-id');
          if (!id) return;
          event.preventDefault();
          const target = event.currentTarget as HTMLElement;
          target.querySelector('output')!.textContent = id;
        }}
      >Drop a thread here. Thread ID: <output>None</output></div>
    </div>
  `,
};

export const OptionalRowMetadata: Story = {
  render: () => html`
    <lr-thread-list grouping="none"
      .threads=${[
        { id: 'research', title: 'Research notes' },
        { id: 'planning', title: 'Project planning' },
      ]}
      .renderMeta=${(thread: LyraChatThread) =>
        thread.id === 'research' ? html`<strong>Research</strong>` : html``}
    ></lr-thread-list>
  `,
};
