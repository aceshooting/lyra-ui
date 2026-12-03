import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-model-select.js';
import type { LyraCatalog, LyraModelCatalogEntry, LyraModelSelect } from '../../lr-model-select.js';

const meta: Meta = {
  title: 'ModelSelect',
  component: 'lr-model-select',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Removing label, hint, or error-text clears that optional copy in both catalog and free-text modes. Removed string properties retain null readback, and later assignments restore their content. Catalog ids must be unique and nonempty; malformed rows and later duplicates are omitted first-wins. The catalog is a bounded clone-owned frozen snapshot; create and reassign a new array after changes.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

const OLLAMA_CATALOG = ['llama3.1', 'llama3.1:70b', 'mistral', 'qwen2.5-coder'] as const satisfies LyraCatalog;
const LONG_PROVIDER = `provider-${'unbroken-model-provider-name-'.repeat(12)}`;

const OPENAI_CATALOG = [
  { id: 'gpt-4.1', label: 'GPT-4.1' },
  { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini' },
  { id: 'o3', label: 'o3' },
] as const satisfies LyraCatalog<LyraModelCatalogEntry>;
const ICON_CATALOG = [
  { id: 'gpt-4.1', label: 'GPT-4.1', icon: '✦' },
  { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini', icon: '◈' },
  { id: 'o3', label: 'o3', icon: '◆' },
] as const satisfies LyraCatalog<LyraModelCatalogEntry>;

/** A fixed catalog with `allow-custom` unset renders a plain closed dropdown, like `<lr-select>`. */
export const ClosedDropdown: Story = {
  render: () => html`
    <lr-model-select
      provider="ollama"
      placeholder="Pick a model…"
      .catalog=${OLLAMA_CATALOG}
    ></lr-model-select>
  `,
};

/** Object-shaped catalog rows carry a separate id/label pair (e.g. an API model id vs. its display name). */
export const ObjectCatalog: Story = {
  render: () => html`
    <lr-model-select
      provider="openai"
      placeholder="Pick a model…"
      .catalog=${OPENAI_CATALOG}
    ></lr-model-select>
  `,
};

/** Object rows may include literal decorative icons without changing their accessible label. */
export const ObjectCatalogIcons: Story = {
  render: () => html`
    <lr-model-select
      provider="openai"
      placeholder="Pick a model…"
      .catalog=${ICON_CATALOG}
      .open=${true}
    ></lr-model-select>
  `,
};

/** A catalog row can be marked `disabled`, rendering it as a genuinely non-actionable option: no
 *  selection by click or keyboard, and arrow-key/Home/End navigation steps past it instead of
 *  landing on it. */
export const DisabledOption: Story = {
  render: () => html`
    <lr-model-select
      provider="openai"
      placeholder="Pick a model…"
      .catalog=${[
        { id: 'gpt-4.1', label: 'GPT-4.1' },
        { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini' },
        { id: 'gpt-3.5-legacy', label: 'GPT-3.5 (retired)', disabled: true },
      ]}
      .open=${true}
    ></lr-model-select>
  `,
};

/** No `catalog` at all falls back to plain free-text entry — any typed value commits on Enter. */
export const FreeTextNoCatalog: Story = {
  render: () => html`<lr-model-select provider="custom" placeholder="Type any model id…"></lr-model-select>`,
};

/** Rich visible labels use the standard `label` slot in both rendering modes. */
export const SlottedLabel: Story = {
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-m); max-inline-size: var(--lr-size-24rem)">
      <lr-model-select required .catalog=${OPENAI_CATALOG}>
        <span slot="label">Deployment model <small>(required)</small></span>
      </lr-model-select>
      <lr-model-select allow-custom placeholder="Type a model id…">
        <span slot="label">Custom inference model</span>
      </lr-model-select>
    </div>
  `,
};

/**
 * `allow-custom` keeps the catalog's suggestions but switches the control to
 * the text-input shape so a value outside the list can still be typed and committed.
 * Listen to `lr-input` and read `detail.query` to preview the draft before committing it.
 */
export const AllowCustomWithCatalog: Story = {
  render: () => html`
    <lr-model-select
      provider="ollama"
      allow-custom
      placeholder="Pick a model or type your own…"
      .catalog=${OLLAMA_CATALOG}
    ></lr-model-select>
  `,
};

/**
 * Free-text mode exposes the native selection facade. The buttons select the current model id or
 * replace that selection without emitting user-input events; the committed form value stays in sync.
 */
export const SelectionEditingFacade: Story = {
  render: () => {
    const pickerFor = (event: Event) =>
      (event.currentTarget as HTMLElement).closest('[data-selection-demo]')?.querySelector<LyraModelSelect>('lr-model-select');
    return html`
      <div data-selection-demo style="display: grid; gap: var(--lr-space-s); max-inline-size: var(--lr-size-24rem)">
        <lr-model-select name="model" value="mistral" allow-custom></lr-model-select>
        <div style="display: flex; flex-wrap: wrap; gap: var(--lr-space-xs)">
          <button type="button" @click=${(event: Event) => pickerFor(event)?.select()}>Select text</button>
          <button
            type="button"
            @click=${(event: Event) => {
              const picker = pickerFor(event);
              if (!picker?.input) return;
              picker.setRangeText('custom-model', 0, picker.input.value.length, 'select');
            }}
          >Replace selection</button>
        </div>
      </div>
    `;
  },
};

/**
 * `value` set to something absent from the current `catalog` (e.g. restored
 * from a saved conversation whose provider catalog has since changed) still
 * renders — as a dashed, italic "not in catalog" row appended to the list —
 * instead of silently vanishing.
 */
export const StaleValue: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 1rem; max-width: 20rem">
      <lr-model-select
        provider="ollama"
        placeholder="Pick a model…"
        value="llama2-uncensored"
        .catalog=${OLLAMA_CATALOG}
      ></lr-model-select>
      <lr-model-select
        provider="ollama"
        allow-custom
        placeholder="Pick a model or type your own…"
        value="llama2-uncensored"
        .catalog=${OLLAMA_CATALOG}
      ></lr-model-select>
    </div>
  `,
};

/** Long provider labels stay within the field's allocation and truncate in both modes and directions. */
export const NarrowLongProviders: Story = {
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-m); inline-size: var(--lr-size-20rem); max-inline-size: 100%">
      <div dir="ltr" style="display: grid; gap: var(--lr-space-xs)">
        <lr-model-select provider=${LONG_PROVIDER} .catalog=${OLLAMA_CATALOG}></lr-model-select>
        <lr-model-select provider=${LONG_PROVIDER} allow-custom .catalog=${OLLAMA_CATALOG}></lr-model-select>
      </div>
      <div dir="rtl" style="display: grid; gap: var(--lr-space-xs)">
        <lr-model-select provider=${LONG_PROVIDER} .catalog=${OLLAMA_CATALOG}></lr-model-select>
        <lr-model-select provider=${LONG_PROVIDER} allow-custom .catalog=${OLLAMA_CATALOG}></lr-model-select>
      </div>
    </div>
  `,
};

/** Component-scoped geometry and state hooks retheme only these model-select surfaces. */
export const ThemeableGeometryAndStates: Story = {
  render: () => html`
    <div
      style="
        display: grid;
        gap: var(--lr-space-m);
        max-inline-size: var(--lr-size-24rem);
        --lr-model-select-gap: var(--lr-space-s);
        --lr-model-select-radius: var(--lr-radius-pill);
        --lr-select-listbox-padding: var(--lr-space-s);
        --lr-select-option-padding: var(--lr-space-xs) var(--lr-space-m);
        --lr-select-option-min-block-size: var(--lr-form-control-height-l);
        --lr-select-option-radius: var(--lr-radius);
        --lr-model-select-trigger-hover-bg: var(--lr-color-brand-quiet);
        --lr-model-select-trigger-active-bg: var(--lr-color-brand-border-normal);
        --lr-model-select-trigger-border-color: var(--lr-color-warning);
        --lr-model-select-open-border-color: var(--lr-color-success);
        --lr-model-select-option-synthetic-border-style: dotted;
        --lr-model-select-option-synthetic-border-color: var(--lr-color-warning);
      "
    >
      <lr-model-select
        provider="ollama"
        value="retired-model"
        .catalog=${OLLAMA_CATALOG}
        .open=${true}
      ></lr-model-select>
      <lr-model-select provider="ollama" allow-custom size="xl" .catalog=${OLLAMA_CATALOG}></lr-model-select>
    </div>
  `,
};

export const WidthAndHeightHooks: Story = {
  name: 'Width cap and exact trigger height',
  parameters: {
    docs: {
      description: {
        story:
          'The shipped 24rem host ceiling is now the `--lr-model-select-max-inline-size` default: set `none` for a full-width row, or a length to retune it. `--lr-model-select-trigger-height` pins an exact trigger height (it floors *and* caps, unlike the `-trigger-min-height` floor) so the picker can pixel-match the control beside it.',
      },
    },
  },
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-m); max-inline-size: var(--lr-size-38rem);">
      <lr-model-select
        label="Default 24rem ceiling"
        provider="ollama"
        .catalog=${OLLAMA_CATALOG}
      ></lr-model-select>
      <lr-model-select
        style="--lr-model-select-max-inline-size: none"
        label="Fills the row"
        provider="ollama"
        .catalog=${OLLAMA_CATALOG}
      ></lr-model-select>
      <div style="display: flex; gap: var(--lr-space-s); align-items: start;">
        <lr-model-select
          style="--lr-model-select-max-inline-size: none; --lr-model-select-trigger-height: 3rem"
          label="Pinned to 3rem"
          provider="ollama"
          .catalog=${OLLAMA_CATALOG}
        ></lr-model-select>
        <lr-model-select
          style="--lr-model-select-max-inline-size: none; --lr-model-select-trigger-height: 3rem"
          allow-custom
          label="Same height, free text"
          .catalog=${OLLAMA_CATALOG}
        ></lr-model-select>
      </div>
    </div>
  `,
};

export const Disabled: Story = {
  render: () => html`
    <lr-model-select disabled placeholder="Can't touch this" .catalog=${OLLAMA_CATALOG}></lr-model-select>
  `,
};

/** `readonly` keeps the control focusable and its catalog browseable, while user edits and option
 * commits stay locked. Application code can still update the selected value. */
export const Readonly: Story = {
  render: () => html`
    <div style="display:grid;gap:var(--lr-space-m);max-inline-size:var(--lr-size-24rem)">
      <lr-model-select readonly value="mistral" .catalog=${OLLAMA_CATALOG}></lr-model-select>
      <lr-model-select readonly allow-custom value="mistral" .catalog=${OLLAMA_CATALOG}></lr-model-select>
    </div>
  `,
};

/** `required` blocks a containing form from submitting while empty. */
export const RequiredInForm: Story = {
  render: () => html`
    <form style="display: flex; flex-direction: column; gap: 1rem; max-width: 20rem">
      <lr-model-select name="model" required .catalog=${OLLAMA_CATALOG} placeholder="Pick a model…">
      </lr-model-select>
      <button type="submit">Submit</button>
    </form>
  `,
};

export const FormLifecycle: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`defaultValue` supplies the reset value while live `value` stays dirty. The buttons also demonstrate `customError`, `getForm()`, and `lr-invalid`.',
      },
    },
  },
  render: () => {
    const pickerFor = (event: Event) =>
      (event.currentTarget as HTMLElement)
        .closest('form')
        ?.querySelector('lr-model-select') as LyraModelSelect | null;
    const outputFor = (event: Event) =>
      (event.currentTarget as HTMLElement).closest('form')?.querySelector('output');
    const choose = (event: Event) => {
      const picker = pickerFor(event);
      const output = outputFor(event);
      if (!picker || !output) return;
      picker.value = 'o3';
      output.textContent = `Live value: ${picker.value}; reset default: ${picker.defaultValue}`;
    };
    const reject = (event: Event) => {
      const picker = pickerFor(event);
      if (!picker) return;
      picker.customError = 'This model is unavailable for the current account.';
      picker.reportValidity();
    };
    const clear = (event: Event) => {
      const picker = pickerFor(event);
      const output = outputFor(event);
      if (!picker || !output) return;
      picker.customError = null;
      output.textContent = `Owner resolved: ${picker.getForm() === picker.closest('form')}`;
    };
    const reset = (event: Event) => {
      const picker = pickerFor(event);
      const output = outputFor(event);
      picker?.closest('form')?.reset();
      if (picker && output) output.textContent = `Reset value: ${picker.value}`;
    };
    const reportInvalid = (event: Event) => {
      const output = (event.currentTarget as HTMLElement).closest('form')?.querySelector('output');
      if (output) output.textContent = 'lr-invalid: model selection rejected.';
    };

    return html`
      <form style="display:grid;gap:0.75rem;max-width:24rem" @submit=${(event: Event) => event.preventDefault()}>
        <lr-model-select
          name="model"
          required
          .defaultValue=${'gpt-4.1'}
          .catalog=${OPENAI_CATALOG}
          @lr-invalid=${reportInvalid}
        ></lr-model-select>
        <div style="display:flex;flex-wrap:wrap;gap:0.5rem">
          <button type="button" @click=${choose}>Choose o3 in code</button>
          <button type="button" @click=${reset}>Reset</button>
          <button type="button" @click=${reject}>Set server error</button>
          <button type="button" @click=${clear}>Clear error</button>
        </div>
        <output aria-live="polite"></output>
      </form>
    `;
  },
};

export const InputLimit: Story = {
  render: () => html`<lr-model-select label="Bounded catalog" .catalog=${Array.from({length:1025}, (_, i) => ({id:`row-${i}`,label:`Row ${i}`}))}></lr-model-select>`,
};

export const DraftQuery: Story = {
  render: () => html`<div><lr-model-select allow-custom label="Model" .catalog=${OPENAI_CATALOG}
    @lr-input=${(event: CustomEvent<{ value: string; query?: string }>) => {
      const field = event.currentTarget as HTMLElement;
      const output = field.parentElement!.querySelector('output')!;
      output.value = event.detail.query ?? event.detail.value;
    }}></lr-model-select><output aria-label="Model draft"></output></div>`,
};

/** `lr-change-request` lets a host confirm a pick before it lands; cancelling keeps the current model
 *  and the open list. The popup reports `lr-show`/`lr-hide` and their settled `lr-after-*` events. */
export const ConfirmBeforeSwitching: Story = {
  render: () => html`
    <lr-model-select
      provider="openai"
      value="gpt-4.1"
      .catalog=${OPENAI_CATALOG}
      @lr-change-request=${(event: CustomEvent<{ value: string }>) => {
        if (!window.confirm(`Switching to ${event.detail.value} starts a new context. Continue?`)) event.preventDefault();
      }}
    ></lr-model-select>
  `,
};

/** Inside a sticky, `z-index`ed toolbar, `top-layer` keeps the open listbox above a sibling stacked higher. */
export const TopLayerInStickyToolbar: Story = {
  render: () => html`
    <div style="position: sticky; top: 0; z-index: 2; padding: 0.5rem; background: var(--lr-color-surface);">
      <lr-model-select top-layer label="Model" .catalog=${OLLAMA_CATALOG}></lr-model-select>
    </div>
    <div style="position: relative; z-index: 3; block-size: 8rem; background: var(--lr-color-surface-raised, var(--lr-color-surface));"></div>
  `,
};

/** `label-placement="start"` sets the label in an inline-start column, with the hint under the
 *  field; below `--lr-form-control-label-collapse-inline-size` it returns above the field. */
export const LabelPlacementStart: StoryObj = {
  render: () => html`
    <div style="display:grid;gap:var(--lr-space-m);max-inline-size:var(--lr-size-36rem)">
      <lr-model-select label="Model" label-placement="start" hint="Used for new threads" .catalog=${OLLAMA_CATALOG}></lr-model-select>
    </div>
  `,
};

export const SearchableCatalog: Story = {
  render: () => html`<lr-model-select label="Model" searchable .catalog=${OPENAI_CATALOG}></lr-model-select>`,
};
