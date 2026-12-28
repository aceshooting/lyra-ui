import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { html } from "lit";
import type {
  ComboboxFilterDetail,
  ComboboxSource,
  ComboboxSourceRow,
  LyraCombobox,
  LyraComboboxValidator,
  OptionFilter,
} from "../../lr-combobox.js";
import type { LyraAppearance } from "../../../internal/variants.js";
import "../../lr-color-picker.js";

const meta: Meta = {
  title: "Combobox",
  component: "lr-combobox",
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "The internal input relays one owner-realm native focus/blur pair from the host. Omit emptyText/loadingText/overflowText to localize status copy; supplied strings (including empty strings) win verbatim, with {n} still interpolated in overflowText.",
      },
    },
  },
};
export default meta;
type Story = StoryObj;

export const ControlledSelection: Story = {
  render: () => html`
    <lr-combobox label="Delivery" default-value="standard" help-text="Express delivery is unavailable."
      @lr-change-request=${(event: CustomEvent<{ value: string }>) => {
        if (event.detail.value === 'express') event.preventDefault();
      }}>
      <lr-option value="standard">Standard</lr-option>
      <lr-option value="express">Express (unavailable)</lr-option>
    </lr-combobox>`,
};

export const Default: Story = {
  render: () => html`
    <lr-combobox
      label="Fruit"
      default-value="a"
      placeholder="Pick one…"
      clearable
      style="max-width: 20rem"
    >
      <lr-option value="a">Apple</lr-option>
      <lr-option value="b">Banana</lr-option>
      <lr-option value="c">Cherry</lr-option>
      <lr-option value="d">Date</lr-option>
    </lr-combobox>
  `,
};

export const ControlledSelectedRows: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`selectedRows` accepts detached read snapshots or equivalent current-source rows, canonicalizes them by `value`, and updates the controlled selection without firing user-change events.',
      },
    },
  },
  render: () => {
    const selected: readonly ComboboxSourceRow[] = [
      { value: 'b', label: 'Caller-owned label is canonicalized' },
      { value: 'c', label: 'Caller-owned label is canonicalized' },
    ];
    return html`
      <lr-combobox
        multiple
        label="Controlled fruit"
        style="max-width: 20rem"
        .selectedRows=${selected}
      >
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
        <lr-option value="c">Cherry</lr-option>
      </lr-combobox>
    `;
  },
};

export const SpellcheckDefaultRestoration: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The filter starts with an explicit spellcheck override. Removing that attribute restores the component default (`false`) rather than the native HTML default (`true`).',
      },
    },
  },
  render: () => html`
    <div style="display:grid;gap:var(--lr-space-s);max-inline-size:20rem">
      <lr-combobox spellcheck="true" label="Exact identifier">
        <lr-option value="release-v1">release-v1</lr-option>
      </lr-combobox>
      <button
        type="button"
        @click=${(event: Event) =>
          (event.currentTarget as HTMLElement)
            .previousElementSibling?.removeAttribute('spellcheck')}
      >Restore spellcheck default</button>
    </div>
  `,
};

export const VetoedClosePreservesFilter: Story = {
  name: "Cancelable close preserves live filter state",
  render: () => {
    let vetoNextClose = true;
    return html`
      <div
        style="display: grid; gap: var(--lr-space-s); max-inline-size: var(--lr-size-22rem)"
      >
        <p style="margin: 0">
          Type a filter, then close twice. The first ordinary close is vetoed and
          keeps the query and active row.
        </p>
        <lr-combobox
          open
          label="Fruit"
          @lr-hide=${(event: Event) => {
            if (!vetoNextClose) return;
            vetoNextClose = false;
            event.preventDefault();
          }}
        >
          <lr-option value="a">Apple</lr-option>
          <lr-option value="b">Banana</lr-option>
          <lr-option value="c">Cherry</lr-option>
        </lr-combobox>
      </div>
    `;
  },
};

export const DynamicOptionAvailability: Story = {
  render: () => html`
    <div style="display:grid; gap:var(--lr-space-s); max-inline-size:22rem;">
      <p style="margin:0;">
        Open the list, press End, then R to remove the active final option or D
        to disable it.
      </p>
      <lr-combobox
        label="Fruit"
        placeholder="Pick one…"
        @keydown=${(event: KeyboardEvent) => {
          const combobox = event.currentTarget as LyraCombobox;
          if (event.key.toLocaleLowerCase() === "r") {
            combobox.querySelector("lr-option:last-of-type")?.remove();
          }
          if (event.key.toLocaleLowerCase() === "d") {
            const input = combobox.shadowRoot?.querySelector(
              '[part="combobox-input"]'
            );
            const activeId = input?.getAttribute("aria-activedescendant");
            const value = activeId
              ? combobox.shadowRoot
                  ?.getElementById(activeId)
                  ?.getAttribute("data-value")
              : null;
            const option = value
              ? combobox.querySelector(
                  `lr-option[value="${CSS.escape(value)}"]`
                )
              : null;
            if (option)
              (option as HTMLElement & { disabled: boolean }).disabled = true;
          }
        }}
      >
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
        <lr-option value="c">Cherry</lr-option>
      </lr-combobox>
    </div>
  `,
};

export const Multiple: Story = {
  render: () => html`
    <lr-combobox label="Fruit" multiple clearable style="max-width: 20rem">
      <lr-option value="a">Apple</lr-option>
      <lr-option value="b">Banana</lr-option>
      <lr-option value="c">Cherry</lr-option>
      <lr-option value="d">Date</lr-option>
    </lr-combobox>
  `,
};

export const CreateAndCustomValues: Story = {
  render: () => html`
    <div style="display:grid; gap:var(--lr-space-m); max-inline-size:22rem;">
      <lr-combobox
        label="Tags"
        hint="Type a new tag and choose the localized create row."
        multiple
        allow-create
        with-clear
        appearance="filled-outlined"
      >
        <lr-option value="stable">Stable</lr-option>
        <lr-option value="preview">Preview</lr-option>
      </lr-combobox>
      <lr-combobox
        label="Custom single value"
        hint="Enter commits text without appending an option."
        allow-custom-value
        placement="top"
      >
        <lr-option value="known">Known value</lr-option>
      </lr-combobox>
    </div>
  `,
};

/** 320px allocation with selected unbroken content and long option metadata. */
export const Narrow: Story = {
  name: "Narrow (320px)",
  render: () => html`
    <div style="inline-size: 320px; max-inline-size: 100%;">
      <lr-combobox
        multiple
        label="Long generated deployment identifiers"
        hint="Selected tags remain inside this narrow panel."
      >
        <lr-option
          value="deployment-with-an-intentionally-unbroken-generated-identifier-that-must-not-widen-the-panel"
          selected
          sub="Production environment with long metadata"
          >deployment-with-an-intentionally-unbroken-generated-identifier-that-must-not-widen-the-panel</lr-option
        >
        <lr-option value="secondary" sub="Backup environment"
          >Secondary deployment</lr-option
        >
      </lr-combobox>
    </div>
  `,
};

/** `appearance` retunes the trigger surface; `pill` rounds its corners. */
export const Appearances: Story = {
  render: () => {
    const appearances: LyraAppearance[] = [
      "accent",
      "filled",
      "outlined",
      "filled-outlined",
      "plain",
    ];
    return html`
      <div style="display: flex; flex-direction: column; gap: 1rem; max-width: 20rem">
        ${appearances.map(
          (appearance) => html`
            <lr-combobox appearance=${appearance} placeholder=${appearance}>
              <lr-option value="a">Apple</lr-option>
              <lr-option value="b">Banana</lr-option>
            </lr-combobox>
          `,
        )}
        <lr-combobox pill placeholder="pill">
          <lr-option value="a">Apple</lr-option>
        </lr-combobox>
      </div>
    `;
  },
};

export const Sizes: Story = {
  render: () => html`
    <div style="display: grid; gap: 1rem; max-width: 24rem">
      <lr-combobox size="2xs" label="2xs" placeholder="Choose a value…">
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>
      <lr-combobox size="xs" label="Extra small" placeholder="Choose a value…">
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>
      <lr-combobox size="s" label="Small" placeholder="Choose a value…">
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>
      <lr-combobox size="m" label="Medium" placeholder="Choose a value…">
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>
      <lr-combobox size="l" label="Large" placeholder="Choose a value…">
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>
      <lr-combobox size="xl" label="Extra large" placeholder="Choose a value…">
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>
    </div>
  `,
};

/**
 * `size` also accepts the Web Awesome / Shoelace spellings — `small`, `medium` and `large` render
 * exactly as `s`, `m` and `l` — and `pill` rounds the trigger row to a full pill.
 */
export const PopupOptionGeometry: Story = {
  render: () => html`
    <lr-combobox open label="Search fruit"
      style="--lr-select-listbox-padding: var(--lr-space-s); --lr-select-option-padding: var(--lr-space-xs) var(--lr-space-m); --lr-select-option-min-block-size: var(--lr-form-control-height-l); --lr-select-option-radius: var(--lr-radius-pill)">
      <lr-option value="apple">Apple</lr-option>
      <lr-option value="lemon">Lemon</lr-option>
    </lr-combobox>
  `,
};

export const AliasSizesAndPill: Story = {
  render: () => html`
    <div
      style="display: flex; flex-direction: column; gap: 1rem; max-width: 20rem"
    >
      <lr-combobox
        size="small"
        label='size="small"'
        placeholder="Choose a value…"
      >
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>
      <lr-combobox
        size="medium"
        label='size="medium"'
        placeholder="Choose a value…"
      >
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>
      <lr-combobox
        size="large"
        label='size="large"'
        placeholder="Choose a value…"
      >
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>
      <lr-combobox pill label="pill" placeholder="Choose a value…">
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>
    </div>
  `,
};

/**
 * Rows come from `<lr-option>` children plus `group` (section headers),
 * `sub` (a secondary line), and `dot-color` (a leading status dot) — useful
 * for richer pickers like a device or status list.
 */
export const RichRows: Story = {
  render: () => html`
    <lr-combobox
      label="Inverter"
      placeholder="Pick one…"
      style="max-width: 22rem"
    >
      <lr-option
        value="inv-1"
        group="Building A"
        sub="Running"
        dot-color="var(--lr-color-success)"
      >
        Inverter 1
      </lr-option>
      <lr-option
        value="inv-2"
        group="Building A"
        sub="Idle"
        dot-color="var(--lr-color-text-quiet)"
      >
        Inverter 2
      </lr-option>
      <lr-option
        value="inv-3"
        group="Building B"
        sub="Fault"
        dot-color="var(--lr-color-danger)"
      >
        Inverter 3
      </lr-option>
    </lr-combobox>
  `,
};

/**
 * `source` replaces the light-DOM `<lr-option>` list with an async
 * `(query, { signal, limit }) => Promise<{ rows, total? }>` lookup, debounced ~200ms after
 * each keystroke. `stale-results="loading"` hides the previous query's suggestions as soon as
 * typing changes the query and shows the loading row throughout the debounce and request.
 * Provider-side `total` keeps truncation visible in the overflow row.
 */
export const AsyncSource: Story = {
  render: () => {
    const all = [
      "Apple",
      "Banana",
      "Cherry",
      "Date",
      "Elderberry",
      "Fig",
      "Grape",
    ];
    const source: ComboboxSource = async (query, { limit }) => {
      await new Promise((r) => setTimeout(r, 400));
      const matches = all.filter((label) =>
        label.toLowerCase().includes(query.toLowerCase())
      );
      return {
        rows: matches
          .slice(0, limit)
          .map((label) => ({ value: label.toLowerCase(), label })),
        total: matches.length,
      };
    };
    return html`
      <lr-combobox
        label="Fruit (async)"
        stale-results="loading"
        placeholder="Type to search…"
        clearable
        style="max-width: 22rem"
        .source=${source}
      ></lr-combobox>
    `;
  },
};

export const MinimumQueryLength: Story = {
  name: 'Search after three characters',
  render: () => {
    const fruits = ['Apple', 'Apricot', 'Banana', 'Cherry', 'Grape', 'Grapefruit'];
    const source: ComboboxSource = async (query, { limit }) => {
      const matches = fruits.filter(label => label.toLowerCase().includes(query.trim().toLowerCase()));
      return {
        rows: matches.slice(0, limit).map(label => ({ value: label.toLowerCase(), label })),
        total: matches.length,
      };
    };
    return html`<lr-combobox label="Fruit search" hint="Type at least three characters for suggestions."
      min-query-length="3" clearable style="max-inline-size:22rem"
      .source=${source}></lr-combobox>`;
  },
};

export const RichAsyncRows: Story = {
  parameters: {
    docs: {
      description: {
        story:
          "Async-row icons are visual metadata: their rendered subtree stays visible but is inert and aria-hidden. Put independent actions outside the icon field.",
      },
    },
  },
  render: () => {
    const source: ComboboxSource = async (query) => {
      const rows = [
        {
          value: "case-42",
          label: "Alpine Energy v Commission",
          sub: "Judgment · 14 July 2026",
          icon: html`<span>§</span>`,
          badge: 12,
          accessibleLabel:
            "Alpine Energy versus Commission, judgment, 12 citations",
          data: { kind: "judgment", citationCount: 12 },
        },
        {
          value: "case-77",
          label: "Northwind v Council",
          sub: "Opinion · 8 May 2026",
          icon: html`<span>◇</span>`,
          badge: "Draft",
          accessibleLabel: "Northwind versus Council, draft opinion",
          data: { kind: "opinion", citationCount: 0 },
        },
      ];
      return rows.filter((row) =>
        row.label.toLowerCase().includes(query.toLowerCase())
      );
    };

    const reportSelection = (event: Event) => {
      const combobox = event.currentTarget as LyraCombobox;
      const output = combobox.parentElement?.querySelector("output");
      const row = combobox.selectedRows[0];
      const data = row?.data as { kind?: string } | undefined;
      if (output)
        output.textContent = row
          ? `${row.label} — payload kind: ${data?.kind ?? "unknown"}`
          : "No selection";
    };

    return html`
      <div>
        <style>
          .rich-results::part(option-icon) {
            color: var(--lr-color-brand);
          }
          .rich-results::part(option-badge) {
            font-weight: var(--lr-font-weight-semibold);
          }
        </style>
        <lr-combobox
          class="rich-results"
          label="Case"
          placeholder="Search cases…"
          style="max-width: 28rem"
          .source=${source}
          @change=${reportSelection}
        ></lr-combobox>
        <output aria-live="polite"
          >Select a result to inspect its retained data payload.</output
        >
      </div>
    `;
  },
};

/**
 * `<lr-option data>` is the light-DOM counterpart of an async row's own `data` field: an opaque
 * per-option payload, never rendered, reached by reference (never deep-cloned) through
 * `selectedRows` and the `lr-input`/`lr-change` event details.
 */
export const OptionDataPayload: Story = {
  render: () => {
    const reportSelection = (event: Event) => {
      const combobox = event.currentTarget as LyraCombobox;
      const output = combobox.parentElement?.querySelector("output");
      const row = combobox.selectedRows[0];
      const data = row?.data as { region?: string } | undefined;
      if (output)
        output.textContent = row
          ? `${row.label} — retained region: ${data?.region ?? "unknown"}`
          : "No selection";
    };

    return html`
      <div>
        <lr-combobox
          label="Warehouse"
          style="max-width: 28rem"
          @change=${reportSelection}
        >
          <lr-option value="wh-1" .data=${{ region: "north" }}
            >Warehouse 1</lr-option
          >
          <lr-option value="wh-2" .data=${{ region: "south" }}
            >Warehouse 2</lr-option
          >
        </lr-combobox>
        <output aria-live="polite"
          >Select a warehouse to inspect its retained data payload.</output
        >
      </div>
    `;
  },
};

/**
 * `filter` overrides the default label/searchText matcher entirely, e.g. to
 * match only from the start of the label instead of anywhere within it.
 */
export const CustomFilter: Story = {
  render: () => {
    const startsWith: OptionFilter = (option, query) =>
      option.label.toLowerCase().startsWith(query.toLowerCase());
    return html`
      <lr-combobox
        label="Fruit (starts with…)"
        placeholder="Try “an”…"
        style="max-width: 22rem"
        .filter=${startsWith}
      >
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
        <lr-option value="c">Cherry</lr-option>
        <lr-option value="d">Date</lr-option>
      </lr-combobox>
    `;
  },
};

/**
 * `lr-filter` reports the live, in-progress filter text (`detail.query`) on every user keystroke —
 * the thing `value` deliberately is *not*, since `value` is the committed selection. Use it to
 * drive search-as-you-type side effects outside the listbox, such as this "No matches for “…”"
 * empty state, instead of reading the shadow input.
 *
 * It fires for user input only — typing, and the clear button when it blanks a non-empty query.
 * Picking a row, `form.reset()`, dismissing the listbox and programmatic `value` writes all blank
 * the filter silently. With `clearable`, the button appears for filter text alone (no selection
 * needed), and a query-only clear emits `lr-filter` without a spurious `change`/`lr-clear`.
 */
export const LiveFilterText: Story = {
  render: () => {
    const fruits = ["Apple", "Banana", "Cherry", "Date"];

    const onFilter = (event: Event) => {
      const combobox = event.currentTarget as LyraCombobox;
      const { query: rawQuery } = (event as CustomEvent<ComboboxFilterDetail>).detail;
      const status = combobox.parentElement?.querySelector("output");
      if (!status) return;
      const query = rawQuery.trim();
      if (!query) {
        status.textContent =
          "Type to filter — the live text arrives on every keystroke.";
        return;
      }
      const matches = fruits.filter((fruit) =>
        fruit.toLowerCase().includes(query.toLowerCase())
      );
      status.textContent = matches.length
        ? `${matches.length} match(es) for “${query}”`
        : `No matches for “${query}”`;
    };

    return html`
      <div style="max-width: 22rem">
        <lr-combobox
          label="Fruit"
          placeholder="Type to search…"
          clearable
          @lr-filter=${onFilter}
        >
          ${fruits.map(
            (fruit) =>
              html`<lr-option value=${fruit.toLowerCase()}>${fruit}</lr-option>`
          )}
        </lr-combobox>
        <output aria-live="polite"
          >Type to filter — the live text arrives on every keystroke.</output
        >
      </div>
    `;
  },
};

export const States: Story = {
  render: () => html`
    <div
      style="display: flex; flex-direction: column; gap: 1.5rem; max-width: 22rem"
    >
      <lr-combobox label="Disabled" disabled placeholder="Can't touch this">
        <lr-option value="a">Apple</lr-option>
      </lr-combobox>
      <lr-combobox label="Required" required .value=${''} placeholder="Choose a fruit" hint="Pick your favorite">
        <lr-option value="a">Apple</lr-option>
      </lr-combobox>
      <lr-combobox label="Invalid" required error-text="Selection required">
        <lr-option value="a">Apple</lr-option>
      </lr-combobox>
    </div>
  `,
};

const seatAvailabilityValidator: LyraComboboxValidator = {
  observedAttributes: ["data-sold-out"],
  checkValidity: (input) => {
    const soldOut =
      (input as unknown as HTMLElement).getAttribute("data-sold-out") ===
      "true";
    return {
      isValid: !soldOut,
      message: "That performance just sold out — pick another.",
      invalidKeys: ["customError"],
    };
  },
};

export const CustomValidators: Story = {
  parameters: {
    docs: {
      description: {
        story:
          "The `validators` property runs after the intrinsic `required` constraint and accepts " +
          "Lyra function and `validate(value, input)` forms plus Web Awesome-compatible " +
          "`{ observedAttributes?, checkValidity(), message? }` objects. Changing a listed host " +
          "attribute re-runs validity with no explicit `checkValidity()` call.",
      },
    },
  },
  render: () => {
    const toggleSoldOut = (event: Event) => {
      const container = (event.currentTarget as HTMLElement).parentElement;
      const combobox = container?.querySelector("lr-combobox");
      if (!combobox) return;
      const soldOut = combobox.getAttribute("data-sold-out") === "true";
      combobox.setAttribute("data-sold-out", soldOut ? "false" : "true");
      const output = container?.querySelector("output");
      if (output) output.textContent = combobox.validationMessage || "Valid";
    };
    return html`
      <div style="display: grid; gap: var(--lr-space-s); max-width: 22rem">
        <lr-combobox
          label="Performance"
          data-sold-out="true"
          .validators=${[seatAvailabilityValidator]}
        >
          <lr-option value="fri">Friday</lr-option>
          <lr-option value="sat">Saturday</lr-option>
        </lr-combobox>
        <button type="button" @click=${toggleSoldOut}>Toggle sold out</button>
        <output aria-live="polite"
          >That performance just sold out — pick another.</output
        >
      </div>
    `;
  },
};

export const ExactToolbarHeight: Story = {
  name: "Exact toolbar height",
  parameters: {
    docs: {
      description: {
        story:
          "Each sized control exposes an exact-height custom property (`--lr-combobox-trigger-height`, " +
          "`--lr-select-trigger-height`, `--lr-input-control-height`). Left unset they only floor the " +
          "control; set to the same length they pixel-match in one toolbar row without a `::part()` rule. " +
          "Leave the combobox one unset in `multiple` mode, where a wrapping tag row needs to grow.",
      },
    },
  },
  render: () => html`
    <div
      style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap"
    >
      <lr-input
        aria-label="Search"
        placeholder="Search…"
        style="--lr-input-control-height: 2.25rem"
      ></lr-input>
      <lr-select
        aria-label="Status"
        placeholder="Status"
        style="--lr-select-trigger-height: 2.25rem"
      >
        <lr-option value="open">Open</lr-option>
        <lr-option value="closed">Closed</lr-option>
      </lr-select>
      <lr-combobox
        aria-label="Owner"
        placeholder="Owner"
        style="--lr-combobox-trigger-height: 2.25rem"
      >
        <lr-option value="ada">Ada</lr-option>
        <lr-option value="grace">Grace</lr-option>
      </lr-combobox>
    </div>
  `,
};

export const Adornments: Story = {
  parameters: {
    docs: {
      description: {
        story:
          "The `start` and `end` slots place decorative chrome inside the trigger row. `end` renders " +
          "before the expand chevron, so consumer content is never outboard of it. Slotted adornments " +
          "are never collected as options.",
      },
    },
  },
  render: () => html`
    <lr-combobox
      label="Owner"
      placeholder="Search people…"
      clearable
      style="max-width: 22rem"
    >
      <span slot="start" aria-hidden="true">⌕</span>
      <kbd slot="end">⌘K</kbd>
      <lr-option value="ada">Ada Lovelace</lr-option>
      <lr-option value="grace">Grace Hopper</lr-option>
      <lr-option value="alan">Alan Turing</lr-option>
    </lr-combobox>
  `,
};

export const ManagedOverlayStack: Story = {
  name: "Managed nonmodal overlay stack",
  parameters: {
    docs: {
      description: {
        story:
          "The color picker opens first and the combobox second. Their shared stack puts the newer listbox above the picker; one Escape or outside pointer dismisses only that top layer and hands focus to the survivor.",
      },
    },
  },
  render: () => html`
    <div
      style="display:flex;align-items:start;gap:calc(var(--lr-space-l) + var(--lr-space-s));min-block-size:var(--lr-size-24rem)"
    >
      <lr-color-picker label="Accent" open></lr-color-picker>
      <lr-combobox label="Owner" placeholder="Search people…" open>
        <lr-option value="ada">Ada Lovelace</lr-option>
        <lr-option value="grace">Grace Hopper</lr-option>
        <lr-option value="alan">Alan Turing</lr-option>
      </lr-combobox>
    </div>
  `,
};

/**
 * `<lr-option>`'s documented `start`/`end` (and `prefix`/`suffix`) adornment slots now render inside
 * the popup rows, so a country, currency, language or user picker can carry the small image it
 * always wanted. The nodes are cloned into each row, inert and `aria-hidden`, so they never join the
 * option's accessible name and the author's own markup is left untouched. `visible-options` bounds
 * the popup's height while keeping every row reachable by scrolling.
 */
export const OptionAdornments: Story = {
  render: () => html`
    <lr-combobox label="Country" placeholder="Search countries…" visible-options="4" open>
      <lr-option value="fr"><span slot="start">🇫🇷</span>France</lr-option>
      <lr-option value="mt"><span slot="start">🇲🇹</span>Malta</lr-option>
      <lr-option value="pt"><span slot="start">🇵🇹</span>Portugal</lr-option>
      <lr-option value="es"><span slot="start">🇪🇸</span>Spain</lr-option>
      <lr-option value="se"><span slot="start">🇸🇪</span>Sweden</lr-option>
      <lr-option value="ch"><span slot="start">🇨🇭</span>Switzerland<span slot="end">CHF</span></lr-option>
    </lr-combobox>
  `,
};

export const MountedOptionSelection: Story = {
  parameters: { docs: { description: { story: 'Mounted selected writes update the live value and submission in the next microtask, which the output awaits; reset restores Alpha. Switching to single selection exposes one selected row while keeping the multiple selection history. Composition keys remain with the filter. Source adornment edits and inert options update the popup presentation.' } } },
  render: () => {
    const control = (event: Event) => (event.currentTarget as HTMLElement).closest('form')!.querySelector('lr-combobox') as LyraCombobox;
    return html`
      <form>
        <p id="mounted-combobox-guidance">Choose the available entries; Gamma is unavailable.</p>
        <lr-combobox name="choice" label="Entries" hint="Type to filter" aria-describedby="mounted-combobox-guidance" multiple>
          <lr-option value="a" selected>Alpha</lr-option>
          <lr-option value="b"><span slot="start">B</span>Beta</lr-option>
          <lr-option value="c" inert>Gamma</lr-option>
        </lr-combobox>
        <button type="button" @click=${async (event: Event) => {
          const el = control(event);
          const option = el.querySelectorAll('lr-option')[1]!;
          option.selected = !option.selected;
          await Promise.resolve();
          const form = el.closest('form')!;
          form.querySelector('output')!.textContent = `Submitted: ${new FormData(form).getAll('choice').join(', ')}`;
        }}>Toggle Beta selection</button>
        <button type="button" @click=${(event: Event) => {
          const el = control(event);
          el.multiple = !el.multiple;
        }}>Toggle multiple</button>
        <button type="button" @click=${(event: Event) => {
          const badge = control(event).querySelector('[slot="start"]')!;
          badge.textContent = badge.textContent === 'B' ? 'Updated B' : 'B';
        }}>Update Beta adornment</button>
        <button type="reset">Reset selection</button>
        <output></output>
      </form>
    `;
  },
};

export const OutOfListValue: Story = {
  parameters: { docs: { description: { story: 'A nonempty committed value that matches no option or async row shows a dashed "not in catalog" badge. An unmatched empty value leaves the placeholder visible. `with-unknown-option` additionally appends it to the end of the listbox as a synthetic, re-selectable row, so it stays reachable once the listbox is open. `getUnknownLabel` renders that value’s label wherever it appears. Open the listbox to see the row — `--lr-combobox-option-badge-bg` retints its "not in catalog" badge.' } } },
  render: () => html`
    <lr-combobox label="Model" value="gpt-legacy-2023" with-unknown-option
      style="--lr-combobox-option-badge-bg: var(--lr-color-warning-quiet);"
      .getUnknownLabel=${(value: string) => `Saved model (${value})`}>
      <lr-option value="fast">Fast</lr-option>
      <lr-option value="balanced">Balanced</lr-option>
    </lr-combobox>
  `,
};

export const OutOfListValueDuringAsyncLoad: Story = {
  parameters: { docs: { description: { story: 'A value seeded before its async `source` catalogue has ever answered shows the localized `loadingText` placeholder in place of the raw value -- neither the real label nor an "unmatched" badge is knowable yet. Once the fetch settles, the trigger shows the resolved label (as here, after about a second and a half) or, had the row not been in the response, the raw value with the "not in catalog" badge.' } } },
  render: () => {
    const source: ComboboxSource = async (query) => {
      await new Promise((r) => setTimeout(r, 1500));
      const rows = [{ value: 'gpt-legacy-2023', label: 'GPT Legacy (2023)' }];
      return rows.filter(
        (row) =>
          row.label.toLowerCase().includes(query.toLowerCase()) ||
          row.value === query,
      );
    };
    return html`
      <lr-combobox
        label="Model"
        value="gpt-legacy-2023"
        .source=${source}
      ></lr-combobox>
    `;
  },
};

export const SourceFailureAndRefresh: Story = {
  parameters: { docs: { description: { story: 'A rejected `source` renders the library’s shared failed-load state inside the listbox — the same `<lr-empty>` shape `<lr-table>` uses — with a `retry-button`, instead of a silently empty list. It also emits a non-cancelable `lr-source-error` carrying the raw rejection plus the query that call was made with, while the rendered copy stays localized and never leaks the raw error. Retry goes through the cancelable `lr-retry-request` and then calls the public `refresh()`, which re-runs the current query without changing the source’s identity; called while the listbox is closed it queues for the next open.' } } },
  render: () => {
    let failNext = true;
    return html`
      <lr-combobox
        label="Remote options"
        source-delay="0"
        .source=${async (query: string) => {
          if (failNext) {
            failNext = false;
            throw new Error('the provider is unavailable');
          }
          return [
            { value: 'alpha', label: `Alpha ${query}`.trim() },
            { value: 'beta', label: `Beta ${query}`.trim() },
          ];
        }}
      ></lr-combobox>
    `;
  },
};

export const TopLayer: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'A header with its own `z-index` is a stacking context: an overlay inside it paints beneath a sibling surface stacked higher, whatever `z-index` the overlay itself sets. `top-layer` opts the listbox into the browser top layer, above that sibling, without moving any DOM node. Open the unset control on the left to compare with the one on the right.',
      },
    },
  },
  render: () => html`
    <div style="block-size: 16rem">
      <div
        style="position: relative; z-index: 1000; display: flex; gap: var(--lr-space-l); padding: var(--lr-space-s) var(--lr-space-m); background: var(--lr-color-surface-raised)"
      >
        <lr-combobox label="Unset">
          <lr-option value="a">Apple</lr-option>
          <lr-option value="b">Banana</lr-option>
        </lr-combobox>
        <lr-combobox label="top-layer" top-layer>
          <lr-option value="a">Apple</lr-option>
          <lr-option value="b">Banana</lr-option>
        </lr-combobox>
      </div>
      <div
        style="position: relative; z-index: 1100; block-size: 12rem; padding: var(--lr-space-m); background: var(--lr-color-surface)"
      >
        Sibling surface (z-index: 1100)
      </div>
    </div>
  `,
};

export const CommitText: Story = {
  render: () => html`
    <lr-combobox label="Description" commit="text" style="max-inline-size:var(--lr-size-24rem)">
      <lr-option value="art-1">Steel bracket</lr-option>
      <lr-option value="art-2">Steel bolt</lr-option>
      <lr-option value="art-3">Brass hinge</lr-option>
    </lr-combobox>
  `,
};

export const DataSourceOptionsEvents: Story = {
  name: 'dataSource with options events and reload()',
  parameters: {
    docs: {
      description: {
        story:
          'dataSource receives one { query, signal } request and may return option objects, option elements or option markup. lr-options-request announces each call with its query and AbortSignal, lr-options-error reports a rejection, and reload() asks the provider again for the current query.',
      },
    },
  },
  render: () => html`
    <lr-combobox
      label="City"
      .dataSource=${async ({ query }: { query: string }) =>
        ['Lisbon', 'Lyon', 'Lima'].filter(city => city.toLowerCase().includes(query.toLowerCase())).map(city => ({ value: city, label: city }))}
      @lr-options-request=${(event: CustomEvent<{ query: string }>) => console.log('lr-options-request', event.detail.query)}
      @lr-options-error=${(event: CustomEvent<{ error: unknown }>) => console.log('lr-options-error', event.detail.error)}
    ></lr-combobox>
    <button type="button" @click=${(event: Event) => (event.currentTarget as HTMLElement).previousElementSibling && (((event.currentTarget as HTMLElement).previousElementSibling) as unknown as { reload(): void }).reload()}>Reload</button>
  `,
};

const HTML_CITIES = [
  { value: 'lisbon', label: 'Lisbon, Portugal', html: '<b>Lisbon</b> <small>Portugal</small>' },
  { value: 'lyon', label: 'Lyon, France', html: '<b>Lyon</b> <small>France</small>' },
  { value: 'lima', label: 'Lima, Peru', html: '<b>Lima</b> <small>Peru</small><img src="x" onerror="alert(1)">' },
];

export const DataSourceOptionHtml: Story = {
  name: 'dataSource rows with sanitized html',
  parameters: {
    docs: {
      description: {
        story:
          'A returned option may carry html. It renders only after the optional dompurify peer sanitizes it (the onerror handler and image request in the Lima row are removed); while the peer loads, or if it is missing, each row shows its plain label and a localized note explains why. The label stays the accessible name, filter text and committed text.',
      },
    },
  },
  render: () => html`
    <lr-combobox
      label="City"
      .dataSource=${({ query }: { query: string }) =>
        HTML_CITIES.filter(city => city.label.toLowerCase().includes(query.toLowerCase()))}
    ></lr-combobox>
  `,
};

const SERVER_CITIES = ['Lisbon', 'Lyon', 'Lima', 'Ljubljana', 'Luxembourg'];

export const ServerModeAndStatusSlots: Story = {
  name: 'server mode with status slots',
  parameters: {
    docs: {
      description: {
        story:
          'With server set, the combobox does not filter: each lr-options-request carries the query and an AbortSignal, the host replaces the lr-option children and clears loading. The empty, no-results and loading slots replace the listbox status rows.',
      },
    },
  },
  render: () => html`
    <lr-combobox
      label="City"
      server
      @lr-options-request=${(event: CustomEvent<{ query: string; signal: AbortSignal }>) => {
        const host = event.currentTarget as HTMLElement & { loading: boolean };
        const { query, signal } = event.detail;
        setTimeout(() => {
          if (signal.aborted) return;
          const matches = SERVER_CITIES.filter(city => city.toLowerCase().includes(query.toLowerCase()));
          host.replaceChildren(
            ...matches.map(city => {
              const option = document.createElement('lr-option');
              option.setAttribute('value', city);
              option.textContent = city;
              return option;
            }),
            ...['empty', 'no-results', 'loading'].map(name => {
              const status = document.createElement('span');
              status.slot = name;
              status.textContent = name === 'empty' ? 'Start typing a city' : name === 'no-results' ? 'No city matches' : 'Searching cities';
              return status;
            })
          );
          host.loading = false;
        }, 400);
      }}
    >
      <span slot="loading">Searching cities</span>
    </lr-combobox>
  `,
};

export const SearchAndJump: Story = {
  render: () => html`
    <lr-combobox label="Jump to section" placeholder="Find a section" clear-on-select
      @lr-select=${(event: CustomEvent<{ row: ComboboxSourceRow }>) => {
        const output = (event.currentTarget as HTMLElement).nextElementSibling;
        if (output) output.textContent = event.detail.row.label;
      }}>
      <lr-option value="overview">Overview</lr-option>
      <lr-option value="history">History</lr-option>
    </lr-combobox>
    <output></output>
  `,
};
