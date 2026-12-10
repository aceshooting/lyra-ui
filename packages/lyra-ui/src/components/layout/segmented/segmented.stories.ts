import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-segmented.js';
import { storyColor } from '../../../../../../.storybook/theme-contract.js';

const meta: Meta = {
  title: 'Segmented',
  component: 'lr-segmented',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A single-select button row with the WAI-ARIA APG `radiogroup` contract built in: `role="radiogroup"`/`role="radio"`, roving tabindex, automatic activation (click or arrow-key move both select immediately, like a native radio group), cyclic Arrow/Home/End navigation among non-disabled items.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`
    <lr-segmented
      .items=${[
        { value: 'day', label: 'Day' },
        { value: 'week', label: 'Week' },
        { value: 'month', label: 'Month' },
      ]}
      value="week"
    ></lr-segmented>
  `,
};

export const VisibleFieldLabel: Story = {
  name: 'Visible field label and hint',
  render: () => html`
    <lr-segmented label="Time range" label-display="visible" label-placement="start" full-width
      style="--lr-segmented-color: var(--lr-color-text)" hint="Choose one range."
      value="week" .items=${[
        { value: 'day', label: 'Day' },
        { value: 'week', label: 'Week' },
        { value: 'month', label: 'Month' },
      ]}></lr-segmented>
  `,
};

export const SlottedFieldLabel: Story = {
  name: 'Slotted field label and hint',
  render: () => html`
    <div dir="rtl" style="inline-size: 320px; max-inline-size: 100%;">
      <lr-segmented label-display="visible" value="week" .items=${[
        { value: 'day', label: 'يوم' },
        { value: 'week', label: 'أسبوع' },
        { value: 'month', label: 'شهر' },
      ]}>
        <span slot="label">اختر طريقة عرض التقويم ومجاله الزمني</span>
        <span slot="hint">يمكن تغيير الاختيار باستخدام مفاتيح الأسهم.</span>
      </lr-segmented>
    </div>
  `,
};

export const FourItems: Story = {
  name: 'Four items',
  render: () => html`
    <lr-segmented
      .items=${[
        { value: 'list', label: 'List' },
        { value: 'board', label: 'Board' },
        { value: 'calendar', label: 'Calendar' },
        { value: 'timeline', label: 'Timeline' },
      ]}
      value="board"
    ></lr-segmented>
  `,
};

export const WithDisabledItem: Story = {
  name: 'With a disabled item',
  render: () => html`
    <lr-segmented
      .items=${[
        { value: 'day', label: 'Day' },
        { value: 'week', label: 'Week', disabled: true },
        { value: 'month', label: 'Month' },
      ]}
      value="day"
    ></lr-segmented>
  `,
};

export const Disabled: Story = {
  render: () => html`
    <lr-segmented
      disabled
      .items=${[
        { value: 'day', label: 'Day' },
        { value: 'week', label: 'Week' },
        { value: 'month', label: 'Month' },
      ]}
      value="week"
    ></lr-segmented>
  `,
};

export const WithIcons: Story = {
  name: 'With leading icons',
  render: () => html`
    <lr-segmented
      label="Layout"
      .items=${[
        { value: 'list', label: 'List', icon: html`<span aria-hidden="true">☰</span>` },
        { value: 'board', label: 'Board', icon: html`<span aria-hidden="true">▦</span>` },
        { value: 'calendar', label: 'Calendar', icon: html`<span aria-hidden="true">▣</span>` },
      ]}
      value="board"
    ></lr-segmented>
  `,
};

export const AccessibleName: Story = {
  name: 'Accessible name (label fallback)',
  parameters: {
    docs: {
      description: {
        story:
          'The `label` property sets `aria-label` on the `role="radiogroup"` root when the host has no `aria-label`. It renders no visible text of its own -- use it when the control has no adjacent heading or wrapping `<label>` to derive an accessible name from.',
      },
    },
  },
  render: () => html`
    <lr-segmented
      label="View"
      .items=${[
        { value: 'day', label: 'Day' },
        { value: 'week', label: 'Week' },
        { value: 'month', label: 'Month' },
      ]}
      value="week"
    ></lr-segmented>
  `,
};

export const AccessibleNameOverride: Story = {
  name: 'Accessible name (host override)',
  parameters: {
    docs: {
      description: {
        story:
          'A host `aria-label` takes precedence over `label` on the internal `role="radiogroup"`, including when the authored value is an empty string.',
      },
    },
  },
  render: () => html`
    <lr-segmented
      label="View fallback"
      aria-label="Choose a conversation view"
      .items=${[
        { value: 'day', label: 'Day' },
        { value: 'week', label: 'Week' },
        { value: 'month', label: 'Month' },
      ]}
      value="week"
    ></lr-segmented>
  `,
};

/** Narrow-allocation evidence: a five-item row (and long, translated-style labels) reflowing
 *  inside a 320px panel/dialog/split-pane rather than overflowing it. */
export const NarrowLongContent: Story = {
  name: 'Narrow (320px) with scrollable long content',
  render: () => html`
    <div style="inline-size: 320px; max-inline-size: 100%;">
      <lr-segmented
        label="Filter"
        .items=${[
          { value: 'all', label: 'Alle Elemente' },
          { value: 'active', label: 'Aktive Elemente' },
          { value: 'pending', label: 'Ausstehende Elemente' },
          { value: 'archived', label: 'Archivierte Elemente' },
          { value: 'deleted', label: 'Gelöschte Elemente' },
        ]}
        value="active"
      ></lr-segmented>
    </div>
  `,
};

export const ScrollableOverflow: Story = {
  name: 'Scrollable overflow with edge fades',
  render: () => html`
    <div style="inline-size: 375px; max-inline-size: 100%;">
      <lr-segmented
        label="Filters"
        .items=${[
          { value: 'all', label: 'All conversations' },
          { value: 'active', label: 'Active conversations' },
          { value: 'waiting', label: 'Waiting for review' },
          { value: 'archived', label: 'Archived conversations' },
          { value: 'assigned', label: 'Assigned to me' },
          { value: 'mentions', label: 'Mentions and replies' },
        ]}
        value="active"
      ></lr-segmented>
    </div>
  `,
};

const CATEGORIES = [
  { value: 'all', label: 'All conversations' },
  { value: 'active', label: 'Active conversations' },
  { value: 'waiting', label: 'Waiting for review' },
  { value: 'archived', label: 'Archived conversations' },
  { value: 'assigned', label: 'Assigned to me' },
  { value: 'mentions', label: 'Mentions and replies' },
];

export const WrapAndGridLayouts: Story = {
  name: 'Wrap and grid layouts',
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-m); inline-size: 375px; max-inline-size: 100%;">
      <lr-segmented layout="wrap" label="Filters" .items=${CATEGORIES} value="active"></lr-segmented>
      <lr-segmented
        layout="grid"
        style="--lr-segmented-columns: 2"
        label="Filters"
        .items=${CATEGORIES}
        value="waiting"
      ></lr-segmented>
    </div>
  `,
};

export const WholeWordLabels: Story = {
  name: 'Whole-word labels (label-break="word")',
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-m); inline-size: 240px; max-inline-size: 100%;">
      <lr-segmented
        layout="grid"
        label-break="word"
        style="--lr-segmented-columns: 3"
        label="Billing period"
        .items=${[
          { value: 'weekly', label: 'Weekly' },
          { value: 'monthly', label: 'Monthly' },
          { value: 'yearly', label: 'Yearly and then some' },
        ]}
        value="weekly"
      ></lr-segmented>
    </div>
  `,
};

export const RightToLeft: Story = {
  name: 'Right-to-left',
  render: () => html`
    <lr-segmented
      dir="rtl"
      .items=${[
        { value: 'day', label: 'يوم' },
        { value: 'week', label: 'أسبوع' },
        { value: 'month', label: 'شهر' },
      ]}
      value="week"
    ></lr-segmented>
  `,
};

export const Events: Story = {
  render: () => html`
    <div>
      <lr-segmented
        .items=${[
          { value: 'day', label: 'Day' },
          { value: 'week', label: 'Week' },
          { value: 'month', label: 'Month' },
        ]}
        value="day"
        @lr-change=${(e: CustomEvent<{ value: string }>) => {
          const out = document.getElementById('segmented-log');
          if (out) out.textContent = `lr-change: ${JSON.stringify(e.detail)}`;
        }}
      ></lr-segmented>
      <p id="segmented-log" style="font-family: monospace; margin-top: 0.5rem;">No event fired yet.</p>
    </div>
  `,
};

/** `lr-change` reports a *changed* selection; `lr-activate` reports every activation of a
 *  non-disabled segment, including re-picking the one that is already selected. Click the checked
 *  segment, or press Home while it is focused, to see the activation line appear on its own. */
export const ActivationVersusChange: Story = {
  name: 'Activation vs. change',
  parameters: {
    docs: {
      description: {
        story:
          'Re-picking the current value is deliberately silent on `lr-change` and reported by `lr-activate`, so a host can re-run a fetch, re-open a panel or re-submit on a repeat pick without inventing a click listener that keyboard activation would never reach.',
      },
    },
  },
  render: () => {
    const log = (line: string): void => {
      const out = document.getElementById('segmented-activation-log');
      if (!out) return;
      out.textContent = `${line}\n${out.textContent ?? ''}`.split('\n').slice(0, 6).join('\n');
    };
    return html`
      <div>
        <lr-segmented
          .items=${[
            { value: 'day', label: 'Day' },
            { value: 'week', label: 'Week' },
            { value: 'month', label: 'Month' },
          ]}
          value="week"
          @lr-change=${(e: CustomEvent<{ value: string }>) =>
            log(`lr-change: ${JSON.stringify(e.detail)}`)}
          @lr-activate=${(e: CustomEvent<{ value: string }>) =>
            log(`lr-activate: ${JSON.stringify(e.detail)}`)}
        ></lr-segmented>
        <pre id="segmented-activation-log" style="font-family: monospace; margin-top: 0.5rem;">No event fired yet.</pre>
      </div>
    `;
  },
};

/** The checked pill's background, text color, weight and shadow are individually themeable, as are
 *  the hover and pressed treatments of an *unchecked* segment. This keeps selection, hover, and
 *  press paint independently configurable from an ancestor. */
export const ThemedSelection: Story = {
  name: 'Themed selection (cssprops)',
  parameters: {
    docs: {
      description: {
        story:
          'Set `--lr-segmented-selected-bg`, `--lr-segmented-selected-color`, `--lr-segmented-selected-font-weight`, `--lr-segmented-selected-shadow`, `--lr-segmented-hover-color`, `--lr-segmented-active-bg`, and `--lr-segmented-active-color` on the element or any ancestor. The pressed text normally follows `--lr-segmented-hover-color`; this story makes it distinct so press either unchecked pill to compare.',
      },
    },
  },
  render: () => html`
    <div
      style="--lr-segmented-selected-bg: ${storyColor('brand')}; --lr-segmented-selected-color: ${storyColor(
        'onBrand',
      )}; --lr-segmented-selected-shadow: none; --lr-segmented-selected-font-weight: 700; --lr-segmented-hover-color: ${storyColor(
        'brand',
      )}; --lr-segmented-active-bg: ${storyColor('warningQuiet')}; --lr-segmented-active-color: ${
        storyColor('warning')
      };"
    >
      <lr-segmented
        label="View"
        .items=${[
          { value: 'day', label: 'Day' },
          { value: 'week', label: 'Week' },
          { value: 'month', label: 'Month' },
        ]}
        value="week"
      ></lr-segmented>
    </div>
  `,
};

/** `--lr-segmented-track-height` pins the track to an exact height at any `size`, for a row that has
 *  to line up with a hard-sized toolbar control. Left unset (the default) each tier keeps its own
 *  `--lr-segmented-track-min-height` floor and grows with its content. */
export const ExactTrackHeight: Story = {
  name: 'Exact track height',
  render: () => html`
    <div style="display: flex; gap: 8px; align-items: center; --lr-segmented-track-height: 32px;">
      <lr-segmented
        size="s"
        label="View"
        .items=${[
          { value: 'day', label: 'Day' },
          { value: 'week', label: 'Week' },
          { value: 'month', label: 'Month' },
        ]}
        value="week"
      ></lr-segmented>
      <lr-segmented
        size="l"
        label="Density"
        .items=${[
          { value: 'cozy', label: 'Cozy' },
          { value: 'compact', label: 'Compact' },
        ]}
        value="cozy"
      ></lr-segmented>
    </div>
  `,
};

export const Sizes: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 8px; align-items: flex-start;">
      ${(['2xs', 'xs', 's', 'm', 'l', 'xl'] as const).map(
        (size) => html`<lr-segmented
          size=${size}
          .items=${[
            { value: 'day', label: 'Day' },
            { value: 'week', label: 'Week' },
            { value: 'month', label: 'Month' },
          ]}
          value="week"
        ></lr-segmented>`,
      )}
    </div>
  `,
};

export const CompactLabels: Story = {
  render: () => html`
    <lr-segmented
      size="s"
      label="Units"
      style="--lr-segmented-segment-padding: 0; --lr-segmented-track-min-height: var(--lr-size-1-25rem)"
      .items=${[
        { value: 'celsius', label: '°C' },
        { value: 'fahrenheit', label: '°F' },
      ]}
      value="celsius"
    ></lr-segmented>
  `,
};

/** `icon-placement="end"` renders each icon after its label; `full-width` stretches the track and
 * shares the spare width between the segments. */
export const TrailingIconsFullWidth: Story = {
  render: () => html`
    <lr-segmented
      label="Sort"
      icon-placement="end"
      full-width
      .items=${[
        { value: 'asc', label: 'Ascending', icon: html`<span aria-hidden="true">↑</span>` },
        { value: 'desc', label: 'Descending', icon: html`<span aria-hidden="true">↓</span>` },
      ]}
      value="asc"
    ></lr-segmented>
  `,
};

export const FocusSelectedSegment: Story = {
  render: () => html`<div>
    <button @click=${(event: Event) => (event.currentTarget as HTMLElement).parentElement?.querySelector('lr-segmented')?.focus()}>Focus selected range</button>
    <lr-segmented value="week" .items=${[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }]}></lr-segmented>
  </div>`,
};

/** A compact language switcher: each short visible label carries the language's own name as its
 * accessible name and tooltip, and `lang` so assistive technology pronounces it in that language. */
export const LanguageSwitcher: Story = {
  render: () => html`
    <lr-segmented
      label="Language"
      size="s"
      .items=${[
        { value: 'en', label: 'EN', ariaLabel: 'English', lang: 'en', title: 'English' },
        { value: 'fr', label: 'FR', ariaLabel: 'Français', lang: 'fr', title: 'Français' },
        { value: 'ar', label: 'ع', ariaLabel: 'العربية', lang: 'ar', title: 'العربية' },
      ]}
      value="en"
    ></lr-segmented>
  `,
};
