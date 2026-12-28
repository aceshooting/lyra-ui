import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-voice-picker.js';
import type { LyraCatalog, LyraVoiceCatalogEntry, LyraVoicePicker, LyraVoicePickerEventMap } from './voice-picker.class.js';

const meta: Meta = {
  title: 'Voice Picker',
  component: 'lr-voice-picker',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Removing label, hint, or error-text clears that optional copy in both catalog and free-text modes. Removed string properties retain null readback, and later assignments restore their content. Catalog ids must be unique and nonempty; malformed rows and later duplicates are omitted first-wins before selection and preview. Assignments become bounded clone-owned frozen snapshots; create and reassign a new array after row changes.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

const catalog = [
  {
    id: 'aria',
    label: 'Aria',
    language: 'en-US',
    description: 'Warm, narrative',
    previewUrl: 'https://example.com/aria.mp3',
  },
  { id: 'sage', label: 'Sage', language: 'en-GB', description: 'Calm, measured' },
  {
    id: 'nova',
    label: 'Nova',
    language: 'fr-FR',
    description: 'Bright, energetic',
    previewUrl: 'https://example.com/nova.mp3',
  },
] as const satisfies LyraCatalog<LyraVoiceCatalogEntry>;
const narrowUnbrokenVoiceText = 'VoiceIdentifierWithoutNaturalBreaks'.repeat(8);
const narrowRtlCatalog = [
  {
    id: narrowUnbrokenVoiceText,
    label: narrowUnbrokenVoiceText,
    language: narrowUnbrokenVoiceText,
    description: narrowUnbrokenVoiceText,
  },
] as const satisfies LyraCatalog<LyraVoiceCatalogEntry>;

/** A fixed catalog with `allow-custom` unset renders a plain closed dropdown, plus a standalone
 *  preview toggle beside the trigger for voices that carry a `previewUrl`. */
export const Default: Story = {
  render: () => html`<lr-voice-picker provider="elevenlabs" label="Voice" .catalog=${catalog}></lr-voice-picker>`,
};

/** A catalog row can be marked `disabled`, rendering it non-actionable: no selection by click or
 *  keyboard, and arrow-key/Home/End navigation steps past it instead of landing on it. Its own
 *  preview icon stays independently clickable, since previewing a voice is a separate affordance
 *  from selecting it. Open the list, Tab to the preview button and use ArrowUp or ArrowDown
 *  to browse samples, including Legacy voice. */
export const DisabledOption: Story = {
  render: () => html`
    <lr-voice-picker
      provider="elevenlabs"
      label="Voice"
      .catalog=${[...catalog.slice(0, 2), { id: 'legacy', label: 'Legacy voice (retired)', disabled: true, previewUrl: 'https://example.com/legacy.mp3' }]}
    ></lr-voice-picker>
  `,
};

/** A catalog row can carry an optional literal `icon` (for example, an emoji), rendered
 *  decoratively before the label, matching `lr-model-select`'s identical
 *  `LyraModelCatalogEntry.icon` field. */
export const CatalogWithIcons: Story = {
  name: 'Catalog with icons',
  render: () => html`
    <lr-voice-picker
      provider="elevenlabs"
      label="Voice"
      .catalog=${[
        { ...catalog[0]!, icon: '🎙️' },
        { ...catalog[1]!, icon: '🗣️' },
        catalog[2]!,
      ]}
    ></lr-voice-picker>
  `,
};

/** `allow-custom` keeps the catalog's suggestions but switches to the free-text combobox shape so a
 * voice id outside the list can still be typed and committed. Listen to `lr-input` and read
 * `detail.query` to preview the draft before committing it. */
export const AllowCustom: Story = {
  render: () => html`
    <div>
      <lr-voice-picker provider="elevenlabs" label="Voice" .catalog=${catalog} allow-custom
        @lr-input=${(event: LyraVoicePickerEventMap['lr-input']) => {
          const picker = event.currentTarget as LyraVoicePicker;
          const output = picker.nextElementSibling as HTMLOutputElement;
          output.value = event.detail.query ?? event.detail.value;
        }}
      ></lr-voice-picker>
      <output aria-label="Voice draft"></output>
    </div>
  `,
};

/** `readonly` keeps both catalog modes focusable and browseable. Typing and commits are locked,
 * while the standalone preview action and application-driven value updates remain available. */
export const Readonly: Story = {
  render: () => html`
    <div style="display:grid;gap:var(--lr-space-m);max-inline-size:var(--lr-size-24rem)">
      <lr-voice-picker readonly label="Voice" value="aria" .catalog=${catalog}></lr-voice-picker>
      <lr-voice-picker readonly allow-custom label="Voice" value="aria" .catalog=${catalog}></lr-voice-picker>
    </div>
  `,
};

/** Free-text mode exposes the native selection facade while keeping the committed voice id in sync. */
export const SelectionEditingFacade: Story = {
  render: () => {
    const pickerFor = (event: Event) =>
      (event.currentTarget as HTMLElement).closest('[data-selection-demo]')?.querySelector<LyraVoicePicker>('lr-voice-picker');
    return html`
      <div data-selection-demo style="display: grid; gap: var(--lr-space-s); max-inline-size: var(--lr-size-24rem)">
        <lr-voice-picker name="voice" value="aria" allow-custom .catalog=${catalog}></lr-voice-picker>
        <div style="display: flex; flex-wrap: wrap; gap: var(--lr-space-xs)">
          <button type="button" @click=${(event: Event) => pickerFor(event)?.select()}>Select text</button>
          <button
            type="button"
            @click=${(event: Event) => {
              const picker = pickerFor(event);
              if (!picker?.input) return;
              picker.setRangeText('custom-voice', 0, picker.input.value.length, 'select');
            }}
          >Replace selection</button>
        </div>
      </div>
    `;
  },
};

/** No `catalog` at all falls back to plain free-text entry — any typed voice id commits on Enter. */
export const FreeTextNoCatalog: Story = {
  render: () => html`<lr-voice-picker label="Voice" placeholder="Type a voice id…"></lr-voice-picker>`,
};

/** Custom label markup occupies the same native label and standard form-control frame in either
 *  picker mode; the property remains available for plain text. */
export const SlottedLabel: Story = {
  render: () => html`
    <lr-voice-picker .catalog=${catalog}>
      <span slot="label">Narration <small>(required for spoken replies)</small></span>
    </lr-voice-picker>
  `,
};

/** `without-preview` omits both the standalone preview toggle and the
 *  per-row preview icons entirely. */
export const NoPreview: Story = {
  render: () => html`<lr-voice-picker label="Voice" .catalog=${catalog} without-preview></lr-voice-picker>`,
};

/** All six shared size tiers. Compact fields keep the preview action at `--lr-icon-button-size`; large tiers
 *  grow that action with the field. */
export const Sizes: Story = {
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-m); max-inline-size: var(--lr-size-24rem);">
      ${(['2xs', 'xs', 's', 'm', 'l', 'xl'] as const).map(
        (size) => html`
          <lr-voice-picker
            size=${size}
            label=${`Voice (${size})`}
            value="aria"
            .catalog=${catalog}
          ></lr-voice-picker>
        `
      )}
    </div>
  `,
};

/** Exact 320px RTL allocation with long unbroken caller content in both the catalog dropdown and
 * free-text combobox modes. */
export const Narrow320: Story = {
  name: 'Narrow RTL (320px, both modes)',
  render: () => html`
    <div
      dir="rtl"
      style="display:grid;gap:var(--lr-space-s);inline-size:320px;max-inline-size:100%;outline:1px dashed var(--lr-color-border);"
    >
      <lr-voice-picker
        provider=${narrowUnbrokenVoiceText}
        label=${narrowUnbrokenVoiceText}
        hint=${narrowUnbrokenVoiceText}
        error-text=${narrowUnbrokenVoiceText}
        value=${narrowUnbrokenVoiceText}
        .catalog=${narrowRtlCatalog}
      ></lr-voice-picker>
      <lr-voice-picker
        allow-custom
        provider=${narrowUnbrokenVoiceText}
        label=${narrowUnbrokenVoiceText}
        hint=${narrowUnbrokenVoiceText}
        error-text=${narrowUnbrokenVoiceText}
        value=${narrowUnbrokenVoiceText}
        .catalog=${narrowRtlCatalog}
      ></lr-voice-picker>
    </div>
  `,
};

/** Component-scoped geometry/state hooks inherit from the wrapper and independently retheme the
 *  control rhythm, corners, open trigger, and synthetic stale-value row. */
export const ThemeableStateHooks: Story = {
  render: () => html`
    <div
      style="
        display: grid;
        max-inline-size: var(--lr-size-24rem);
        --lr-voice-picker-gap: var(--lr-space-s);
        --lr-voice-picker-radius: var(--lr-radius-pill);
        --lr-voice-picker-trigger-hover-bg: var(--lr-color-brand-quiet);
        --lr-voice-picker-trigger-active-bg: var(--lr-color-brand-border-normal);
        --lr-voice-picker-trigger-border-color: var(--lr-color-warning);
        --lr-voice-picker-open-border-color: var(--lr-color-success);
        --lr-voice-picker-option-synthetic-border-style: dotted;
        --lr-voice-picker-option-synthetic-border-color: var(--lr-color-warning);
        --lr-voice-picker-option-synthetic-font-style: normal;
      "
    >
      <lr-voice-picker
        provider="elevenlabs"
        value="retired-voice"
        .catalog=${catalog}
        .open=${true}
      ></lr-voice-picker>
    </div>
  `,
};

/** The shipped 24rem host ceiling is now the `--lr-voice-picker-max-inline-size` default: set
 *  `none` for a full-width row, or a length to retune it. `--lr-voice-picker-trigger-height` pins
 *  an exact height (it floors *and* caps, unlike the new `-trigger-min-height` floor) so the picker
 *  can pixel-match the control beside it. */
export const WidthAndHeightHooks: Story = {
  name: 'Width cap and exact trigger height',
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-m); max-inline-size: var(--lr-size-38rem);">
      <lr-voice-picker provider="elevenlabs" label="Default 24rem ceiling" .catalog=${catalog}></lr-voice-picker>
      <lr-voice-picker
        style="--lr-voice-picker-max-inline-size: none"
        provider="elevenlabs"
        label="Fills the row"
        .catalog=${catalog}
      ></lr-voice-picker>
      <div style="display: flex; gap: var(--lr-space-s); align-items: start;">
        <lr-voice-picker
          style="--lr-voice-picker-max-inline-size: none; --lr-voice-picker-trigger-height: 3rem"
          label="Pinned to 3rem"
          .catalog=${catalog}
        ></lr-voice-picker>
        <lr-voice-picker
          style="--lr-voice-picker-max-inline-size: none; --lr-voice-picker-trigger-height: 3rem"
          allow-custom
          label="Same height, free text"
          .catalog=${catalog}
        ></lr-voice-picker>
      </div>
      <lr-voice-picker
        style="--lr-voice-picker-max-inline-size: none; --lr-voice-picker-trigger-min-height: 3.5rem"
        label="Floor only -- the preview action follows it"
        .catalog=${catalog}
      ></lr-voice-picker>
      <lr-voice-picker
        style="--lr-voice-picker-trigger-padding: var(--lr-space-s) var(--lr-space-m); --lr-voice-picker-font-size: var(--lr-font-size-lg); --lr-voice-picker-expand-size: var(--lr-size-1rem)"
        label="Retuned text and chevron"
        .catalog=${catalog}
      ></lr-voice-picker>
    </div>
  `,
};

export const FormLifecycle: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`defaultValue` supplies the reset voice while live `value` remains dirty. The buttons also demonstrate `customError`, `getForm()`, and `lr-invalid`.',
      },
    },
  },
  render: () => {
    const pickerFor = (event: Event) =>
      (event.currentTarget as HTMLElement)
        .closest('form')
        ?.querySelector('lr-voice-picker') as LyraVoicePicker | null;
    const outputFor = (event: Event) =>
      (event.currentTarget as HTMLElement).closest('form')?.querySelector('output');
    const choose = (event: Event) => {
      const picker = pickerFor(event);
      const output = outputFor(event);
      if (!picker || !output) return;
      picker.value = 'nova';
      output.textContent = `Live value: ${picker.value}; reset default: ${picker.defaultValue}`;
    };
    const reject = (event: Event) => {
      const picker = pickerFor(event);
      if (!picker) return;
      picker.customError = 'This voice is unavailable for the current account.';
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
      if (output) output.textContent = 'lr-invalid: voice selection rejected.';
    };

    return html`
      <form style="display:grid;gap:0.75rem;max-width:24rem" @submit=${(event: Event) => event.preventDefault()}>
        <lr-voice-picker
          name="voice"
          label="Voice"
          required
          .defaultValue=${'aria'}
          .catalog=${catalog}
          @lr-invalid=${reportInvalid}
        ></lr-voice-picker>
        <div style="display:flex;flex-wrap:wrap;gap:0.5rem">
          <button type="button" @click=${choose}>Choose Nova in code</button>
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
  render: () => html`<lr-voice-picker label="Bounded catalog" .catalog=${Array.from({length:1025}, (_, i) => ({id:`row-${i}`,label:`Row ${i}`}))}></lr-voice-picker>`,
};

/** `lr-change-request` lets a host confirm a voice change before it lands; cancelling keeps the
 *  current voice and the open list. */
export const ConfirmBeforeSwitching: Story = {
  render: () => html`<lr-voice-picker
    label="Voice"
    value="aria"
    .catalog=${catalog}
    @lr-change-request=${(event: LyraVoicePickerEventMap['lr-change-request']) => {
      if (!window.confirm(`Use ${event.detail.value} for every reply?`)) event.preventDefault();
    }}
  ></lr-voice-picker>`,
};

/** `label-placement="start"` sets the label in an inline-start column, with the hint under the
 *  field; below `--lr-form-control-label-collapse-inline-size` it returns above the field. */
export const LabelPlacementStart: StoryObj = {
  render: () => html`
    <div style="display:grid;gap:var(--lr-space-m);max-inline-size:var(--lr-size-36rem)">
      <lr-voice-picker label="Voice" label-placement="start" hint="Read-aloud voice" .catalog=${catalog}></lr-voice-picker>
    </div>
  `,
};
