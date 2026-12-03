import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-switch.js';

const meta: Meta = {
  title: 'Switch',
  component: 'lr-switch',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A boolean toggle-switch form control — the switch-semantics counterpart to a checkbox (`role="switch"` + `aria-checked` instead of `role="checkbox"`, no indeterminate state). Form-associated via `ElementInternals`; participates in native `<form>` submission, validation, and reset.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`<lr-switch>Enable notifications</lr-switch>`,
};

export const Checked: Story = {
  render: () => html`<lr-switch checked>Enable notifications</lr-switch>`,
};

export const IndependentStateTheme: Story = {
  name: 'Independent checked and pointer theme',
  render: () => html`
    <div
      style="display:grid; gap:var(--lr-space-m); --lr-switch-gap: var(--lr-space-l); --lr-switch-checked-label-font-weight: var(--lr-font-weight-semibold); --lr-switch-track-fill: var(--lr-color-border-strong); --lr-switch-checked-track-fill: var(--lr-color-success); --lr-switch-thumb-fill: var(--lr-color-on-success); --lr-switch-track-hover-fill: var(--lr-color-warning); --lr-switch-track-active-fill: var(--lr-color-danger);"
    >
      <lr-switch checked>Hover and press me (checked)</lr-switch>
      <lr-switch>Hover and press me (unchecked)</lr-switch>
    </div>
  `,
};

export const SupportingTextAliases: Story = {
  name: 'WA hint and Shoelace help text',
  render: () => html`
    <div style="display:grid; gap:var(--lr-space-m);">
      <lr-switch hint="Applies to this browser">Desktop notifications</lr-switch>
      <lr-switch checked>
        Weekly digest
        <span slot="help-text">Shoelace-compatible supporting-text slot</span>
      </lr-switch>
    </div>
  `,
};

export const Disabled: Story = {
  render: () => html`
    <div style="display:flex; flex-direction:column; gap:0.75rem;">
      <lr-switch disabled>Off, disabled</lr-switch>
      <lr-switch disabled checked>On, disabled</lr-switch>
    </div>
  `,
};

export const NarrowLongContent: Story = {
  name: 'Narrow long content LTR/RTL (320px)',
  render: () => {
    const label = 'InternationalizedSwitchLabelWithoutAnyNaturalBreakOpportunity';
    return html`
      <div style="display: grid; gap: var(--lr-space-m)">
        ${(['ltr', 'rtl'] as const).map(
          (direction) => html`
            <div dir=${direction} style="inline-size: 320px; max-inline-size: 100%">
              <lr-switch hint=${label}>${label}</lr-switch>
            </div>
          `,
        )}
      </div>
    `;
  },
};

export const NoLabelSlot: Story = {
  name: 'No label slot (aria-label only)',
  render: () => html`<lr-switch aria-label="Enable notifications"></lr-switch>`,
};

export const Required: Story = {
  render: () => html`
    <form
      @submit=${(e: Event) => {
        e.preventDefault();
        alert('Form submitted');
      }}
      style="display:flex; flex-direction:column; gap:0.75rem; align-items:flex-start;"
    >
      <lr-switch name="terms" required>I agree to the terms</lr-switch>
      <button type="submit">Submit</button>
    </form>
  `,
};

export const InvalidChrome: Story = {
  name: 'Invalid after interaction',
  parameters: {
    docs: {
      description: {
        story:
          'A required switch outlines its track (`--lr-switch-invalid-border-color`) and exposes `aria-invalid` once the user has toggled it off again or left it unset; `error-text` makes it invalid immediately.',
      },
    },
  },
  render: () => html`
    <div style="display:grid; gap:0.75rem;">
      <lr-switch required checked>Toggle me off</lr-switch>
      <lr-switch error-text="Required by policy">Managed by your administrator</lr-switch>
    </div>
  `,
};

export const Interactive: Story = {
  render: () => html`
    <lr-switch
      @lr-change=${(e: CustomEvent<{ checked: boolean }>) => {
        const out = document.getElementById('switch-log');
        if (out) out.textContent = `checked: ${e.detail.checked}`;
      }}
      >Dark mode</lr-switch
    >
    <p id="switch-log" style="font-family: monospace; margin-top: 0.5rem;">checked: false</p>
  `,
};

export const NativeFormEvents: Story = {
  name: 'Native input/change events',
  parameters: {
    docs: {
      description: {
        story:
          'A user toggle fires the native `input` and `change` pair before the `lr-change` alias, so a form library or a `<form>`-level listener bound to the native names sees the switch the same way it sees a native checkbox.',
      },
    },
  },
  render: () => html`
    <form
      @input=${() => {
        const out = document.getElementById('switch-native-log');
        if (out) out.textContent = `${out.textContent} input`;
      }}
      @change=${() => {
        const out = document.getElementById('switch-native-log');
        if (out) out.textContent = `${out.textContent} change`;
      }}
      style="display:flex; flex-direction:column; gap:0.75rem; align-items:flex-start;"
    >
      <lr-switch name="notifications">Enable notifications</lr-switch>
    </form>
    <p id="switch-native-log" style="font-family: monospace; margin-top: 0.5rem;">form saw:</p>
  `,
};

export const SharedTouchTarget: StoryObj = {
  render: () => html`
    <div style="--lr-icon-button-size-scope: 2.75rem">
      <lr-switch>Enable notifications</lr-switch>
    </div>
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
      <lr-switch size="2xs">Size 2xs</lr-switch>
      <lr-switch size="xs">Size xs</lr-switch>
      <lr-switch size="s">Size s</lr-switch>
      <lr-switch size="m">Size m</lr-switch>
      <lr-switch size="l">Size l</lr-switch>
      <lr-switch size="xl">Size xl</lr-switch>
    </div>
  `,
};

export const ExternalDescription: StoryObj = {
  render: () => html`
    <p id="switch-guidance">Notifications arrive only while this switch is on.</p>
    <lr-switch hint="You can change this later." aria-describedby="switch-guidance">Notifications</lr-switch>
  `,
};

export const RemovableGuidance: StoryObj = {
  render: () => html`
    <div>
      <lr-switch hint="Optional guidance" help-text="Compatibility guidance" error-text="Review this choice">Notifications</lr-switch>
      <button @click=${(event: Event) => {
        const control = (event.currentTarget as HTMLElement).parentElement!.querySelector('lr-switch')!;
        for (const attribute of ['hint', 'help-text', 'error-text']) control.removeAttribute(attribute);
      }}>Remove guidance</button>
    </div>
  `,
};

export const StatefulTrackBorder: Story = {
  name: 'Checked-state track border',
  parameters: {
    docs: {
      description: {
        story:
          '`--lr-switch-track-border` gives the track a rim and `--lr-switch-checked-track-border` varies that rim while checked, so a bordered track can differ by state without reaching for `lr-switch:state(checked)::part(track)`. The checked hook falls back to the resting one, which itself falls back to no border, so setting only the resting hook keeps one border in both states. Keep both widths equal unless a size change between states is intended: the track is `box-sizing: content-box`, so a border grows its outer footprint.',
      },
    },
  },
  render: () => html`
    <div style="display:grid; gap:var(--lr-space-m); justify-items:start;">
      <lr-switch
        style="--lr-switch-track-border: var(--lr-border-width-medium) solid var(--lr-color-border-strong); --lr-switch-checked-track-border: var(--lr-border-width-medium) solid var(--lr-color-success);"
        >Off: neutral rim</lr-switch
      >
      <lr-switch
        checked
        style="--lr-switch-track-border: var(--lr-border-width-medium) solid var(--lr-color-border-strong); --lr-switch-checked-track-border: var(--lr-border-width-medium) solid var(--lr-color-success);"
        >On: success rim</lr-switch
      >
    </div>
  `,
};

export const VetoedToggle: Story = {
  name: 'Refusing a toggle before it happens',
  parameters: {
    docs: {
      description: {
        story:
          '`lr-switch-toggle-request` is cancelable and fires *before* `checked` moves, carrying the state the switch would take. Calling `preventDefault()` leaves the switch exactly where it is — it never slides and snaps back — and no `input`/`change`/`lr-change` follows. This switch refuses to turn off.',
      },
    },
  },
  render: () => html`
    <lr-switch
      checked
      @lr-switch-toggle-request=${(event: CustomEvent<{ checked: boolean }>) => {
        if (!event.detail.checked) event.preventDefault();
      }}
      hint="Try turning it off — the request is refused, so nothing moves."
      >Required safety check</lr-switch
    >
  `,
};
