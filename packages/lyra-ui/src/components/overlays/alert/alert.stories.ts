import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { LyraAlert } from '../../lr-alert.js';
import '../../lr-alert.js';
import '../../lr-button.js';

const meta: Meta = {
  title: 'Feedback/Alert',
  component: 'lr-alert',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A closed-by-default inline alert whose host serializes `role="alert"` for SSR/no-JS output; an explicitly authored alternate role remains authoritative. Unsupported `variant` values normalize to `brand`, while unsupported `countdown` values normalize to omission.',
      },
      source: {
        type: 'code',
      },
    },
  },
};

export default meta;

export const ClosedByDefault: StoryObj = {
  name: 'Closed by default',
  render: () => html`
    <button
      type="button"
      @click=${(event: Event) => {
        const alert = (event.currentTarget as HTMLElement).nextElementSibling as LyraAlert;
        void alert.show();
      }}
    >
      Show alert
    </button>
    <lr-alert closable>
      <span slot="icon" aria-hidden="true">ⓘ</span>
      This alert starts closed until its button calls <code>show()</code>.
    </lr-alert>
  `,
};

export const Variants: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          'The icon slot is visible presentation content whose flattened subtree is inert and aria-hidden. The localized native close button remains the independent action.',
      },
    },
  },
  render: () => html`
    <div style="display:grid; gap:var(--lr-space-s);">
      ${(['primary', 'success', 'neutral', 'warning', 'danger'] as const).map(
        (variant) => html`
          <lr-alert open closable variant=${variant}>
            <span slot="icon" aria-hidden="true">●</span>
            <strong>${variant}</strong> — the alert remains an assertive message surface.
          </lr-alert>
        `,
      )}
    </div>
  `,
};

export const Countdown: StoryObj = {
  render: () => html`
    <lr-alert open closable variant="warning" duration="10000" countdown="rtl">
      <span slot="icon" aria-hidden="true">!</span>
      This countdown pauses while the tab is hidden and picks up where it left off when you return.
    </lr-alert>
  `,
};

export const Toast: StoryObj = {
  render: () => {
    // Keep the reference: a toasted alert leaves its place in the page.
    let alert: LyraAlert | undefined;
    return html`
    <button
      type="button"
      @click=${(event: Event) => {
        alert ??= (event.currentTarget as HTMLElement).nextElementSibling as LyraAlert;
        void alert.toast();
      }}
    >
      Show toast
    </button>
    <lr-alert closable duration="5000" variant="success">
      <span slot="icon" aria-hidden="true">✓</span>
      Changes saved.
    </lr-alert>
  `;
  },
};

export const NarrowLongContent: StoryObj = {
  render: () => html`
    <div style="inline-size:20rem; max-inline-size:100%;">
      <lr-alert open closable variant="danger">
        <span slot="icon" aria-hidden="true">!</span>
        This_is_a_deliberately_long_unbroken_alert_message_that_must_wrap_inside_a_320px_allocation.
      </lr-alert>
    </div>
  `,
};

export const SizeTiers: StoryObj = {
  name: 'Size tiers',
  render: () => html`
    <div style="display:grid; gap:0.75rem;">
      <lr-alert open>No size: the pre-ladder panel, unchanged.</lr-alert>
      ${(['2xs', 'xs', 's', 'm', 'l', 'xl'] as const).map(
        (size) => html`
          <lr-alert open closable size=${size} variant="success">
            <span slot="icon" aria-hidden="true">✓</span>
            size="${size}"
          </lr-alert>
        `,
      )}
      <lr-alert open size="large" variant="warning">
        The Web Awesome and Shoelace spellings work too: size="large".
      </lr-alert>
    </div>
  `,
};

/** The `actions` slot: at the inline end when wide, wrapping below the message when narrow. */
export const ActionsSlot: StoryObj = {
  render: () => html`
    <div style="display:flex; flex-direction:column; gap:var(--lr-space-m);">
      <lr-alert open closable variant="danger">Unable to load results.<lr-button slot="actions" size="s">Retry</lr-button></lr-alert>
      <lr-alert open variant="warning" style="max-inline-size:18rem">Unable to load results on a narrow surface.<lr-button slot="actions" size="s">Retry</lr-button><lr-button slot="actions" size="s" variant="neutral">Clear</lr-button></lr-alert>
    </div>
  `,
};

export const Appearances: StoryObj = {
  render: () => html`
    <div style="display:grid;gap:var(--lr-space-s)">
      ${(['accent', 'filled', 'outlined', 'filled-outlined', 'plain'] as const).map(appearance => html`
        <lr-alert open closable variant="success" appearance=${appearance} duration="60000" countdown="ltr">
          <span slot="icon" aria-hidden="true">&#10003;</span>Saved changes (${appearance})
        </lr-alert>
      `)}
    </div>
  `,
};
