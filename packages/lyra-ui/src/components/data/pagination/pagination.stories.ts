import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html, type TemplateResult } from 'lit';
import type { LyraPagination } from '../../lr-pagination.js';

const meta: Meta = {
  title: 'Pagination',
  component: 'lr-pagination',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Omit the page/previous/next/first/last label overrides to use localized control names. Any supplied text, including the built-in English wording, is used instead; an empty or blank one counts as unset.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

function controlledPagination(total = 237) {
  return html`<lr-pagination
    total=${total}
    @lr-page-change=${(event: CustomEvent<{ page: number; pageSize: number }>) => {
      (event.currentTarget as LyraPagination).page = event.detail.page;
    }}
  ></lr-pagination>`;
}

function controlled(template: (apply: (event: Event) => void) => TemplateResult): TemplateResult {
  return template((event: Event) => {
    const detail = (event as CustomEvent<{ page: number }>).detail;
    (event.currentTarget as LyraPagination).page = detail.page;
  });
}

function focusSiblingPagination(event: Event): void {
  (event.currentTarget as HTMLElement).parentElement
    ?.querySelector<LyraPagination>('lr-pagination')
    ?.focus();
}

export const Default: Story = {
  render: () => controlledPagination(),
};

/** The default `standard` layout: every page is its own control, with elided runs collapsed into an
 *  interactive jump so the control keeps a constant width as the reader pages through. */
export const Elided: Story = {
  render: () =>
    controlled(
      (apply) => html`<lr-pagination
        total="4000"
        page-size="20"
        page="87"
        with-edges
        with-summary
        @lr-page-change=${apply}
      ></lr-pagination>`
    ),
};

/** `sibling-count` widens the window around the current page; `boundary-count` pins more pages at
 *  each end. */
export const WindowSize: Story = {
  name: 'Window size (sibling-count / boundary-count)',
  render: () => html`
    <div style="display: grid; gap: 1rem; justify-items: start;">
      ${controlled(
        (apply) => html`<lr-pagination
          total="400"
          page-size="20"
          page="10"
          sibling-count="0"
          boundary-count="1"
          @lr-page-change=${apply}
        ></lr-pagination>`
      )}
      ${controlled(
        (apply) => html`<lr-pagination
          total="400"
          page-size="20"
          page="10"
          sibling-count="3"
          boundary-count="2"
          @lr-page-change=${apply}
        ></lr-pagination>`
      )}
    </div>
  `,
};

/** Every resting look. The applied page stays a solid brand chip in all of them. */
export const Appearance: Story = {
  render: () => html`
    <div style="display: grid; gap: 1rem; justify-items: start;">
      ${['accent', 'filled', 'outlined', 'filled-outlined', 'plain'].map((appearance) =>
        controlled(
          (apply) => html`<lr-pagination
            total="200"
            page-size="20"
            page="4"
            appearance=${appearance}
            @lr-page-change=${apply}
          ></lr-pagination>`
        )
      )}
    </div>
  `,
};

/** `size` runs the library-wide six-step ladder. Web Awesome's and Shoelace's
 *  `small`/`medium`/`large` are accepted as exact synonyms of `s`/`m`/`l`, so a migrated pager
 *  needs no attribute rewrite. Every control keeps the shared hit-area floor at the smallest tiers
 *  (`--lr-icon-button-size`: 2.25rem, or 2.75rem on touch screens) -- only the type scale tightens. */
export const Sizes: Story = {
  render: () => html`
    <div style="display: grid; gap: 0.75rem; justify-items: start;">
      ${(['2xs', 'xs', 's', 'm', 'l', 'xl'] as const).map(
        (size) => html`<lr-pagination size=${size} total="200" page-size="20" page="3"></lr-pagination>`
      )}
      ${(['small', 'medium', 'large'] as const).map(
        (size) => html`<lr-pagination size=${size} total="200" page-size="20" page="3"></lr-pagination>`
      )}
    </div>
  `,
};

/** With `href-template`, page, ellipsis, previous/next, and first/last controls render as real
 *  links, so the whole pager works before hydration and is crawlable. The current and unavailable
 *  controls deliberately have no `href`. */
export const Links: Story = {
  render: () => html`
    <lr-pagination total="200" page-size="20" page="3" with-edges href-template="#page/{page}"></lr-pagination>
  `,
};

/** `format="compact"` swaps only the numbered list for the editable page-jump field. This example
 *  also enables link mode: previous/next and first/last remain real anchors while the field keeps
 *  the controlled request-event contract. */
export const Compact: Story = {
  render: () => html`<lr-pagination
    format="compact"
    total="237"
    page-size="20"
    page="4"
    with-summary
    with-edges
    href-template="#page/{page}"
  ></lr-pagination>`,
};

/** The compact page input and its page count keep a small gap, retunable through
 *  `--lr-pagination-page-field-gap`. */
export const CompactPageFieldGap: Story = {
  render: () => html`<div style="display:grid;gap:var(--lr-space-m)">
    <lr-pagination format="compact" total="95" page-size="10"></lr-pagination>
    <lr-pagination format="compact" total="95" page-size="10" style="--lr-pagination-page-field-gap: var(--lr-space-s)"></lr-pagination>
  </div>`,
};

/** `total="-1"` enters indeterminate mode for a server API that never returns a total -- previous
 *  and next only, with a page-number field and no `/ totalPages` readout. `hasNext` (defaulting to
 *  `true`) is the one extra signal that mode needs; previous stays disabled at page 1 exactly as in
 *  the known-total path. This example flips `hasNext` off past page 5 to simulate an API that has
 *  reported no further page. */
export const IndeterminateTotal: Story = {
  name: 'Indeterminate total (total="-1")',
  render: () => {
    const apply = (event: Event): void => {
      const el = event.currentTarget as LyraPagination;
      const page = (event as CustomEvent<{ page: number }>).detail.page;
      el.page = page;
      el.hasNext = page < 5;
    };
    return html`<lr-pagination total="-1" page="1" has-next @lr-page-change=${apply}></lr-pagination>`;
  },
};

/** Cursor-based data: `max-page` limits the page field to the pages already loaded while the next
 *  button can still go one further. `without-jump` leaves only the previous and next buttons. */
export const CursorPages: Story = {
  render: () => {
    const apply = (event: Event): void => {
      const el = event.currentTarget as LyraPagination;
      const page = (event as CustomEvent<{ page: number }>).detail.page;
      el.page = page;
      el.maxPage = Math.max(el.maxPage ?? 1, page);
      el.hasNext = page < 8;
    };
    return html`<div style="display:grid;gap:var(--lr-space-m)">
      <lr-pagination total="-1" page="3" max-page="3" @lr-page-change=${apply}></lr-pagination>
      <lr-pagination total="-1" page="3" without-jump @lr-page-change=${apply}></lr-pagination>
    </div>`;
  },
};

/** `pageSizeOptions` (a JS property) opts in to a page-size selector, in every format and in
 *  indeterminate mode. A change emits the cancelable `lr-before-page-size-change`, then
 *  `lr-page-size-change` with `{ page, pageSize }`, where `page` keeps the current first item in
 *  view. The component stays controlled: the listener applies both values. */
export const PageSizeSelector: Story = {
  render: () => {
    const apply = (event: Event): void => {
      const el = event.currentTarget as LyraPagination;
      const { page, pageSize } = (event as CustomEvent<{ page: number; pageSize: number }>).detail;
      el.pageSize = pageSize;
      el.page = page;
    };
    return html`<div style="display:grid;gap:var(--lr-space-m)">
      <lr-pagination
        total="237"
        page-size="20"
        page="3"
        with-summary
        .pageSizeOptions=${[10, 20, 50, 100]}
        @lr-page-change=${apply}
        @lr-page-size-change=${apply}
      ></lr-pagination>
      <lr-pagination
        format="compact"
        total="237"
        page-size="20"
        page-size-label="Results per page"
        .pageSizeOptions=${[10, 20, 50]}
        @lr-page-change=${apply}
        @lr-page-size-change=${apply}
      ></lr-pagination>
    </div>`;
  },
};

export const CancelableRequest: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`lr-before-page-change` carries `{ page, pageSize }` and can veto a request before the ordinary controlled `lr-page-change` intent fires. This example refuses even-numbered pages.',
      },
    },
  },
  render: () => html`
    <div>
      <lr-pagination
        total="237"
        @lr-before-page-change=${(event: CustomEvent<{ page: number; pageSize: number }>) => {
          if (event.detail.page % 2 === 0) event.preventDefault();
        }}
        @lr-page-change=${(event: CustomEvent<{ page: number; pageSize: number }>) => {
          (event.currentTarget as LyraPagination).page = event.detail.page;
        }}
      ></lr-pagination>
      <p>Even page requests are vetoed; odd pages remain controlled by the listener.</p>
    </div>
  `,
};

/** Every icon points right; the component turns those of the backward buttons, and swaps them under RTL. */
export const CustomNavigationIcons: Story = {
  render: () => html`
    <lr-pagination total="237" page="4" with-edges>
      <span slot="first-icon" aria-hidden="true">⇥</span>
      <span slot="previous-icon" aria-hidden="true">→</span>
      <span slot="next-icon" aria-hidden="true">→</span>
      <span slot="last-icon" aria-hidden="true">⇥</span>
    </lr-pagination>
  `,
};

export const VisibilityFlags: Story = {
  render: () => html`
    <div style="display:grid; gap:var(--lr-space-m); justify-items:start;">
      <lr-pagination total="237" page="4" without-nav with-edges></lr-pagination>
      <lr-pagination total="5" without-single-page></lr-pagination>
      <p>The second pager renders nothing because its default page size yields one page.</p>
    </div>
  `,
};

export const ProgrammaticFocus: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`focus()`, `blur()`, and `click()` resolve the current format at call time: standard targets the applied page control, while compact targets the page-jump input. `totalPages` is the sole public derived-total getter.',
      },
    },
  },
  render: () => html`
    <div style="display: grid; gap: 1rem; justify-items: start;">
      <section style="display: grid; gap: 0.5rem; justify-items: start;">
        ${controlled(
          (apply) => html`<lr-pagination
            total="237"
            page-size="20"
            page="4"
            @lr-page-change=${apply}
          ></lr-pagination>`
        )}
        <button type="button" @click=${focusSiblingPagination}>Focus the applied page</button>
      </section>
      <section style="display: grid; gap: 0.5rem; justify-items: start;">
        ${controlled(
          (apply) => html`<lr-pagination
            format="compact"
            total="237"
            page-size="20"
            page="4"
            @lr-page-change=${apply}
          ></lr-pagination>`
        )}
        <button type="button" @click=${focusSiblingPagination}>Focus the page field</button>
      </section>
    </div>
  `,
};

export const NarrowAllocation: Story = {
  render: () => html`<div style="inline-size: 18rem">
    <lr-pagination
      with-summary
      total="237"
      page-size="20"
      previous-label="Zur vorherigen Ergebnisseite wechseln"
      next-label="Zur nächsten Ergebnisseite wechseln"
      .strings=${{
        paginationSummary: '{start}–{end} von insgesamt {total} {itemLabel}',
      }}
      @lr-page-change=${(event: CustomEvent<{ page: number }>) => {
        (event.currentTarget as LyraPagination).page = event.detail.page;
      }}
    ></lr-pagination>
  </div>`,
};

export const EndAlignedPagination: Story = {
  render: () => html`<div style="display: grid">
    <lr-pagination
      style="justify-self: end"
      total="237"
      page-size="10"
      page="3"
      with-summary
      @lr-page-change=${(event: CustomEvent<{ page: number }>) => {
        (event.currentTarget as LyraPagination).page = event.detail.page;
      }}
    ></lr-pagination>
  </div>`,
};

export const Empty: Story = {
  render: () => html`<lr-pagination></lr-pagination>`,
};

export const Loading: Story = {
  render: () => html` <lr-pagination total="237" page-size="20" page="4" loading></lr-pagination> `,
};

/** The public `disabled` property also publishes `:state(disabled)` for host-level theming. The
 * separate loading and empty-data conditions disable the controls without claiming that state. */
export const Disabled: Story = {
  render: () => html` <lr-pagination total="237" page-size="20" page="4" disabled></lr-pagination> `,
};

export const ControlPadding: Story = {
  name: 'Control padding (--lr-pagination-control-padding)',
  parameters: {
    docs: {
      description: {
        story:
          'The nav buttons and page input share `--lr-pagination-control-padding` for their inner inset. The control footprint stays fixed by `--lr-pagination-control-size`, so raising the padding tightens the icon/digit rather than growing the button.',
      },
    },
  },
  render: () => html`
    <lr-pagination
      format="compact"
      total="237"
      page-size="20"
      page="4"
      style="--lr-pagination-control-padding: 0.5rem"
    ></lr-pagination>
  `,
};

export const RetunedLayoutGaps: Story = {
  name: 'Retuned layout gaps',
  parameters: {
    docs: {
      description: {
        story:
          'The summary-to-controls, control-group, and numbered-page gaps are independently inheritable. The same hooks apply when controls wrap in a narrow allocation.',
      },
    },
  },
  render: () => html`
    <div
      style="
        inline-size: 320px;
        max-inline-size: 100%;
        --lr-pagination-base-gap: var(--lr-space-2xl);
        --lr-pagination-controls-gap: var(--lr-space-l);
        --lr-pagination-pages-gap: var(--lr-space-s);
      "
    >
      <lr-pagination total="237" page-size="20" page="4" with-summary></lr-pagination>
    </div>
  `,
};

export const RetintedControlStates: Story = {
  name: 'Retinted control states',
  parameters: {
    docs: {
      description: {
        story:
          'Resting, current, hover, and pressed longhands inherit independent pagination hooks. Hover and press ordinary and current page controls to inspect each state.',
      },
    },
  },
  render: () => html`
    <div
      style="
        --lr-pagination-control-bg: var(--lr-color-surface-raised);
        --lr-pagination-control-border-color: var(--lr-color-success);
        --lr-pagination-control-color: var(--lr-color-success);
        --lr-pagination-current-bg: var(--lr-color-success);
        --lr-pagination-current-border-color: var(--lr-color-success);
        --lr-pagination-current-color: var(--lr-color-on-success);
        --lr-pagination-hover-bg: var(--lr-color-success-quiet);
        --lr-pagination-hover-border-color: var(--lr-color-success);
        --lr-pagination-active-bg: var(--lr-color-warning-quiet);
        --lr-pagination-active-border-color: var(--lr-color-warning);
        --lr-pagination-current-hover-bg: var(--lr-color-warning);
        --lr-pagination-current-hover-border-color: var(--lr-color-warning);
        --lr-pagination-current-active-bg: var(--lr-color-danger);
        --lr-pagination-current-active-border-color: var(--lr-color-danger);
      "
    >
      <lr-pagination total="237" page-size="20" page="4" with-summary></lr-pagination>
    </div>
  `,
};

/** Offset/limit back ends: bind `offset` and read `detail.offset`; nothing converts page numbers. */
export const OffsetDriven: Story = {
  render: () => html`<lr-pagination
    total="240"
    page-size="20"
    offset="40"
    with-summary
    @lr-page-change=${(event: CustomEvent<{ offset: number }>) => {
      (event.currentTarget as LyraPagination).offset = event.detail.offset;
    }}
  ></lr-pagination>`,
};
