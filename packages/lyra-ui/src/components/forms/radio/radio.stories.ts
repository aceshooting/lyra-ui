import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-radio.js';
import '../../lr-radio-group.js';
const meta: Meta = { title: 'Form/Radio', component: 'lr-radio', tags: ['autodocs'] };
export default meta;
export const Default: StoryObj = { render: () => html`<lr-radio value="json">JSON</lr-radio>` };

export const Group: StoryObj = { render: () => html`<lr-radio-group label="Format" name="format"><lr-radio value="json">JSON</lr-radio><lr-radio value="csv">CSV</lr-radio></lr-radio-group>` };

export const IndependentPointerTheme: StoryObj = {
  name: 'Independent hover and pressed theme',
  render: () => html`
    <lr-radio-group label="Pointer state hooks" name="radio-state-theme">
      <lr-radio
        value="custom"
        style="--lr-radio-hover-border-color: var(--lr-color-success); --lr-radio-active-border-color: var(--lr-color-danger); --lr-radio-active-ring-color: var(--lr-color-warning-quiet);"
      >Hover and press me</lr-radio>
    </lr-radio-group>
  `,
};

export const ButtonAppearance: StoryObj = {
  name: 'WA button appearance on lr-radio',
  parameters: {
    docs: {
      description: {
        story:
          '`appearance="button"` supports the same `start`/`prefix` and `end`/`suffix` adornment slots as `<lr-radio-button>`. Empty leading, label, or trailing regions collapse instead of contributing an extra content gap.',
      },
    },
  },
  render: () => html`
    <lr-radio-group label="Plan" name="plan" orientation="horizontal">
      <lr-radio appearance="button" value="free" checked>
        <span slot="start" aria-hidden="true">●</span>
        Free
      </lr-radio>
      <lr-radio appearance="button" value="pro">
        <span slot="prefix" aria-hidden="true">◆</span>
        Pro
        <span slot="suffix">Popular</span>
      </lr-radio>
      <lr-radio appearance="button" value="team">
        Team
        <span slot="end" aria-hidden="true">→</span>
      </lr-radio>
    </lr-radio-group>
  `,
};

export const EventOwnership: StoryObj = {
  name: 'Standalone and group event ownership',
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-m);">
      <section>
        <lr-radio
          value="standalone"
          @lr-change=${(event: CustomEvent<{ checked: boolean; value: string }>) => {
            const output = (event.currentTarget as HTMLElement).nextElementSibling;
            if (output) output.textContent = `Standalone: ${event.detail.value}`;
          }}
        >Standalone option</lr-radio>
        <output>Standalone: not selected</output>
      </section>
      <section>
        <lr-radio-group
          label="Owned options"
          @lr-change=${(event: CustomEvent<{ value: string }>) => {
            const output = (event.currentTarget as HTMLElement).nextElementSibling;
            if (output) output.textContent = `Group: ${event.detail.value}`;
          }}
        >
          <lr-radio value="one">One</lr-radio>
          <lr-radio value="two">Two</lr-radio>
        </lr-radio-group>
        <output>Group: not selected</output>
      </section>
    </div>
  `,
};

/** Standalone, exact-320px allocation with an adversarial unbroken label in both directions. */
export const StandaloneNarrow: StoryObj = {
  name: 'Standalone narrow LTR/RTL (320px)',
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-m)">
      ${(['ltr', 'rtl'] as const).map(
        (direction) => html`
          <div dir=${direction} style="inline-size: 320px; max-inline-size: 100%">
            <lr-radio value=${direction}
              >InternationalizedStandaloneRadioLabelWithoutAnyNaturalBreakOpportunity</lr-radio
            >
          </div>
        `,
      )}
    </div>
  `,
};

export const LabelIndent: StoryObj = {
  name: 'Aligning per-option hint text',
  render: () => html`
    <lr-radio-group label="Export format" name="format-indent" style="--lr-radio-label-indent: 2.5rem">
      <div>
        <lr-radio value="json">JSON</lr-radio>
        <p
          style="margin: 0.25rem 0 0; padding-inline-start: var(--lr-radio-label-indent); color: var(--lr-color-text-quiet); font-size: var(--lr-font-size-sm);"
        >
          Nested objects preserved; largest file size.
        </p>
      </div>
      <div>
        <lr-radio value="csv">CSV</lr-radio>
        <p
          style="margin: 0.25rem 0 0; padding-inline-start: var(--lr-radio-label-indent); color: var(--lr-color-text-quiet); font-size: var(--lr-font-size-sm);"
        >
          Flat rows only; opens directly in a spreadsheet.
        </p>
      </div>
    </lr-radio-group>
  `,
};

export const Sizes: StoryObj = {
  name: 'Size ladder',
  parameters: {
    docs: {
      description: {
        story:
          '`size` is the library\'s shared ladder, so a `size` set here matches an `<lr-input>`, `<lr-select>` or `<lr-button>` of the same `size` in the same row. Both spellings of every tier are accepted — `s`/`m`/`l` and Web Awesome\'s `small`/`medium`/`large` — so a migration is a tag rename with no attribute rewrite.',
      },
    },
  },
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-m); justify-items: start;">
      <lr-radio-group size="s" name="fmt-s" label="Size s"><lr-radio value="json">JSON</lr-radio><lr-radio value="csv">CSV</lr-radio></lr-radio-group>
      <lr-radio-group size="m" name="fmt-m" label="Size m"><lr-radio value="json">JSON</lr-radio><lr-radio value="csv">CSV</lr-radio></lr-radio-group>
      <lr-radio-group size="l" name="fmt-l" label="Size l"><lr-radio value="json">JSON</lr-radio><lr-radio value="csv">CSV</lr-radio></lr-radio-group>
    </div>
  `,
};

export const ExternalDescription: StoryObj = {
  render: () => html`
    <p id="radio-guidance">Choose this option when it matches your preference.</p>
    <lr-radio aria-describedby="radio-guidance">Preferred option</lr-radio>
  `,
};

export const LiveCheckedDefault: StoryObj = {
  render: () => html`
    <form>
      <lr-radio name="choice" value="a">Alpha</lr-radio>
      <button type="button" @click=${(event: Event) => {
        const radio = (event.currentTarget as HTMLElement).parentElement!.querySelector('lr-radio')!;
        radio.checked = false;
        radio.defaultChecked = true;
      }}>Keep unchecked until reset</button>
      <button type="reset">Restore default</button>
    </form>
  `,
};
