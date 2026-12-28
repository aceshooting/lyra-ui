import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { LyraLocalePicker } from '../../lr-locale-picker.js';
import '../../lr-locale-picker.js';
import '../../lr-icon-button.js';
import { loadLyraLocale } from '../../../locale-loader.js';
// lr-locale-picker composes lr-flag, whose country/language resolution is inert until the optional
// peer entry is registered. Without this the docs page rendered flag-less rows and (since 11.0.0)
// logged the missing-resolver warning -- flag.stories.ts already imports it for the same reason.
import '../../media/flag/flag-peer.js';

const meta: Meta = {
  title: 'Locale Picker',
  component: 'lr-locale-picker',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          "A single-select picker over the library's locale registry: a closed-list dropdown that offers every locale registered via `registerLyraLocale()` (plus `en`) by default, or an explicit `locales` catalog. Selecting a row calls `setLyraLocale()` unless the `lr-change-request` event is cancelled. Trigger focus/blur relay once each as native FocusEvents.",
      },
    },
  },
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`<lr-locale-picker label="Language"></lr-locale-picker>`,
};

export const CompactHeader: Story = {
  parameters: { docs: { description: { story: 'A square flag trigger retains the accessible current language and the full option labels. The shared small control height sets both dimensions; a country override reaches the trigger and its menu row.' } } },
  render: () => html`
    <div style="display:flex;align-items:center;justify-content:space-between;gap:var(--lr-space-m);max-inline-size:var(--lr-size-20rem);--lr-theme-form-control-height-s:2.25rem">
      <span>Workspace</span>
      <lr-locale-picker size="s" value="en" trigger-display="flag" aria-label="Language"
        .locales=${[{ tag: 'en', country: 'gb' }, { tag: 'fr' }, { tag: 'he' }]}
        @lr-change-request=${(event: Event) => event.preventDefault()}></lr-locale-picker>
    </div>
  `,
};

export const CustomCatalog: Story = {
  name: 'Custom catalog with labels',
  render: () => html`
    <lr-locale-picker
      label="Language"
      .locales=${[{ tag: 'fr' }, { tag: 'de' }, { tag: 'es', label: 'Español (coming soon)' }]}
    ></lr-locale-picker>
  `,
};

export const Searchable: Story = {
  parameters: { docs: { description: { story: 'Optional text filtering matches locale tags, native names, custom labels, English names and language names in the current UI locale. Try “german”, “allemand”, “café” or “pt-BR”. Typing only filters; choose a row to request a language change. Escape clears a query first, then closes the menu. Flags and comfortable option rows stay visible.' } } },
  render: () => html`
    <lr-locale-picker searchable locale="fr" label="Langue" trigger-display="flag" option-display="label"
      .locales=${[
        { tag: 'en', label: 'English · Workspace' },
        { tag: 'fr', label: 'Français · Café' },
        { tag: 'de' }, { tag: 'pt-BR' }, { tag: 'ja' }, { tag: 'ar' },
      ]}
      @lr-change-request=${(event: Event) => event.preventDefault()}
    ></lr-locale-picker>
  `,
};

/** `undefined` selects registry discovery; an explicit empty array is an authoritative empty
 * catalog and never silently falls back to registry rows. */
export const EmptyCatalog: Story = {
  render: () => html`
    <lr-locale-picker label="No locales available" .locales=${[]}></lr-locale-picker>
  `,
};

export const LiveCatalogShrink: Story = {
  name: 'Live catalog shrink',
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-s); max-inline-size: var(--lr-size-20rem);">
      <lr-locale-picker
        open
        label="Language"
        .locales=${['fr', 'de', 'it']}
      ></lr-locale-picker>
      <button
        type="button"
        @click=${(event: Event) => {
          const picker = (event.currentTarget as HTMLElement).parentElement?.querySelector(
            'lr-locale-picker',
          ) as LyraLocalePicker | null;
          if (picker) {
            picker.locales = ['fr'];
            picker.open = true;
          }
        }}
      >
        Replace with one locale
      </button>
    </div>
  `,
};

export const CountryOverride: Story = {
  name: 'Per-row flag override',
  render: () => html`
    <lr-locale-picker
      label="Language"
      .locales=${[
        { tag: 'ar', country: 'lb', label: 'العربية' },
        { tag: 'fr' },
        { tag: 'en' },
      ]}
    ></lr-locale-picker>
  `,
};

export const NoFlags: Story = {
  name: 'Flags off',
  render: () => html`
    <lr-locale-picker label="Language" without-flags .locales=${['fr', 'de', 'ja']}></lr-locale-picker>
  `,
};

export const OptionDisplay: Story = {
  name: 'Option rows without the tag line',
  parameters: {
    docs: {
      description: {
        story:
          '`option-display="label"` drops each row\'s raw BCP-47 tag line. Rows retain a 3rem (normally 48px) floor even with small text, compact density or a compact trigger; long native labels wrap. The tag element is omitted rather than hidden, so it is absent from the row\'s accessible name and `::part(option-tag)` matches nothing — open both lists to compare.',
      },
    },
  },
  render: () => html`
    <div style="display: flex; gap: var(--lr-space-l); align-items: start;">
      <lr-locale-picker open label="Label and tag" .locales=${['fr', 'pt-BR', 'ja']}></lr-locale-picker>
      <lr-locale-picker
        open
        option-display="label"
        size="s"
        style="font-size:var(--lr-font-size-xs)"
        label="Label only"
        .locales=${['fr', 'pt-BR', 'ja']}
      ></lr-locale-picker>
    </div>
  `,
};

export const Disabled: Story = {
  render: () => html`<lr-locale-picker disabled label="Language" .locales=${['fr', 'de']}></lr-locale-picker>`,
};

export const RequiredInForm: Story = {
  render: () => html`
    <form style="display: flex; flex-direction: column; gap: 1rem; max-width: 20rem">
      <lr-locale-picker name="locale" required label="Language" .locales=${['fr', 'de']}></lr-locale-picker>
      <button type="submit">Submit</button>
    </form>
  `,
};

export const LocalizedInvalidOpen: Story = {
  name: 'Localized required error (open)',
  render: () => html`
    <lr-locale-picker
      open
      required
      label="Langue"
      error-text="Choisissez une langue."
      .strings=${{
        localePickerLabel: 'Langue',
        localePickerRequired: 'Choisissez une langue.',
      }}
      .locales=${['fr', 'de']}
    ></lr-locale-picker>
  `,
};

/** Narrow-allocation evidence: rows reflow inside a 320px panel/dialog/split-pane rather than
 *  overflowing it. */
export const Narrow: Story = {
  name: 'Narrow (320px)',
  render: () => html`
    <div style="inline-size: 320px; max-inline-size: 100%;">
      <lr-locale-picker label="Language" .locales=${['fr', 'de', 'ja', 'es', 'pt-BR']}></lr-locale-picker>
    </div>
  `,
};

export const Sizes: Story = {
  render: () => {
    const sizes = ['2xs', 'xs', 's', 'm', 'l', 'xl', 'small', 'medium', 'large'] as const;
    return html`
      <div style="display: flex; flex-direction: column; gap: 1rem; max-width: 20rem">
        ${sizes.map(
          (size) => html`
            <lr-locale-picker size=${size} label=${`Size "${size}"`} .locales=${['fr', 'de']}></lr-locale-picker>
          `,
        )}
      </div>
    `;
  },
};

export const Appearances: Story = {
  parameters: { docs: { description: { story: 'The shared `appearance` vocabulary. `plain` paints rest, hover, press and keyboard focus like a plain `lr-icon-button`, so a flag-only trigger sits in a row of icon launchers with one resting look; unset, the trigger stays `outlined`.' } } },
  render: () => {
    const appearances = ['outlined', 'filled', 'filled-outlined', 'plain', 'accent'] as const;
    return html`
      <div style="display: grid; gap: var(--lr-space-m); max-inline-size: var(--lr-size-20rem)">
        ${appearances.map(
          (appearance) => html`
            <lr-locale-picker appearance=${appearance} label=${`Appearance "${appearance}"`} .locales=${['fr', 'de']}></lr-locale-picker>
          `,
        )}
        <div style="display: flex; align-items: center; gap: var(--lr-space-xs); --lr-icon-button-size-scope: 2.75rem; --lr-icon-size: 1.125rem; --lr-locale-picker-trigger-height: 2.75rem">
          <lr-icon-button icon="gem" aria-label="Accent"></lr-icon-button>
          <lr-icon-button icon="sun" aria-label="Color scheme"></lr-icon-button>
          <lr-icon-button icon="sliders-horizontal" aria-label="Design"></lr-icon-button>
          <lr-locale-picker appearance="plain" trigger-display="flag" option-display="label" aria-label="Language"
            .locales=${[{ tag: 'en', country: 'US' }, { tag: 'fr' }, { tag: 'de' }]}
            @lr-change-request=${(event: Event) => event.preventDefault()}></lr-locale-picker>
        </div>
      </div>
    `;
  },
};

export const RightToLeft: Story = {
  name: 'Right-to-left',
  render: () => html`<lr-locale-picker dir="rtl" label="اللغة" .locales=${['ar', 'fr', 'en']}></lr-locale-picker>`,
};

export const Events: Story = {
  render: () => html`
    <div>
      <lr-locale-picker
        label="Language"
        .locales=${['fr', 'de']}
        @lr-change=${(e: CustomEvent<{ value: string; previousValue: string }>) => {
          const out = document.getElementById('locale-picker-log');
          if (out) out.textContent = `lr-change: ${JSON.stringify(e.detail)}`;
        }}
      ></lr-locale-picker>
      <p id="locale-picker-log" style="font-family: monospace; margin-top: 0.5rem;">No event fired yet.</p>
    </div>
  `,
};

/** Ancestor theme values override the active size tier's private fallbacks. */
export const AncestorTheme: Story = {
  render: () => html`
    <div
      style="
        --lr-locale-picker-trigger-padding: var(--lr-space-m);
        --lr-locale-picker-trigger-min-height: var(--lr-size-3rem);
        --lr-locale-picker-font-size: var(--lr-font-size-lg);
        --lr-locale-picker-expand-size: var(--lr-size-1-5rem);
        --lr-locale-picker-gap: var(--lr-space-m);
        --lr-locale-picker-radius: var(--lr-radius);
        --lr-locale-picker-option-selected-font-weight: var(--lr-font-weight-normal);
      "
    >
      <lr-locale-picker size="2xs" open value="fr" label="Language" .locales=${['fr', 'de']}></lr-locale-picker>
    </div>
  `,
};

export const ExternalDescription: StoryObj = {
  parameters: { docs: { description: { story: 'External guidance is resolved onto the value control before its local hint; changing the referenced content keeps the relationship current.' } } },
  render: () => html`
    <div>
      <p id="lr-locale-picker-external-guidance">Use the details associated with your account.</p>
      <lr-locale-picker label="Language" hint="Choose the language used for the interface" aria-describedby="lr-locale-picker-external-guidance"></lr-locale-picker>
    </div>
  `,
};


export const LazyCatalogs: Story = {
  parameters: { docs: { description: { story: 'Import a catalog only after its selection request is accepted. Loading leaves the previous selection active; a failed import offers Retry. English is built in.' } } },
  render: () => html`<lr-locale-picker label="Language" value="en" without-flags
    .locales=${['en', 'fr', 'de']} .localeLoader=${loadLyraLocale}></lr-locale-picker>`,
};

export const LazyCatalogRetry: Story = {
  parameters: { docs: { description: { story: 'The first accepted language request fails to demonstrate recovery. The top-layer options stay open outside the failure guidance; click Retry or reach it with the keyboard to load the requested catalog. The previous language remains selected until loading succeeds.' } } },
  render: () => {
    let attempts = 0;
    const localeLoader = (tag: string) => {
      if (++attempts === 1) return Promise.reject(new Error('Catalog unavailable'));
      return loadLyraLocale(tag);
    };
    return html`<div style="max-inline-size:var(--lr-size-20rem)">
      <lr-locale-picker top-layer locale="en" value="en" trigger-display="flag"
        label="Interface language" hint="Choose a language, then retry the first failed request."
        .locales=${['en', 'fr']} .localeLoader=${localeLoader}></lr-locale-picker>
    </div>`;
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
        <lr-locale-picker without-flags .locales=${['en', 'fr']}></lr-locale-picker>
        <lr-locale-picker without-flags top-layer .locales=${['en', 'fr']}></lr-locale-picker>
      </div>
      <div
        style="position: relative; z-index: 1100; block-size: 12rem; padding: var(--lr-space-m); background: var(--lr-color-surface)"
      >
        Sibling surface (z-index: 1100)
      </div>
    </div>
  `,
};

export const InputLimit: Story = {
  render: () => html`<lr-locale-picker label="Bounded catalog" without-flags .locales=${Array.from({length:513}, (_, i) => ({tag:`en-x-${i}`,label:`Locale ${i}`}))}></lr-locale-picker>`,
};


export const PopupLifecycle: Story = {
  parameters: { docs: { description: { story: 'Open and close the language list with the pointer or keyboard. Lifecycle events report popup visibility even when the selected locale stays unchanged. Ordinary closes can be vetoed; disablement, disconnect, and positioning failure close with a non-cancelable notification. A fresh opening can retry positioning.' } } },
  render: () => {
    const report = (event: Event): void => {
      const output = (event.currentTarget as HTMLElement).querySelector('output');
      if (output) output.textContent = event.type;
    };
    return html`<div @lr-show=${report} @lr-after-show=${report} @lr-hide=${report} @lr-after-hide=${report}>
      <lr-locale-picker label="Language" without-flags .locales=${['en', 'fr']}></lr-locale-picker>
      <output aria-live="polite">Open the list to see its lifecycle event.</output>
    </div>`;
  },
};

/** `label-placement="start"` sets the label in an inline-start column, with the hint under the
 *  field; below `--lr-form-control-label-collapse-inline-size` it returns above the field. */
export const LabelPlacementStart: StoryObj = {
  render: () => html`
    <div style="display:grid;gap:var(--lr-space-m);max-inline-size:var(--lr-size-36rem)">
      <lr-locale-picker label="Language" label-placement="start" hint="Applies to every page" .locales=${['en', 'fr', 'de']} value="en"></lr-locale-picker>
    </div>
  `,
};
