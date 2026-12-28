import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-bar-list.js';

const meta: Meta = {
  title: 'Data Display/Bar List',
  component: 'lr-bar-list',
  tags: ['autodocs'],
};

export default meta;

const PAGES = [
  { label: '/pricing', value: 2_140 },
  { label: '/home', value: 8_920 },
  { label: '/docs/getting-started', value: 4_310 },
  { label: '/blog/release-notes', value: 1_280 },
  { label: '/careers', value: 390 },
];

export const Default: StoryObj = {
  render: () => html`<lr-bar-list label="Top pages" .items=${PAGES} style="max-inline-size: 28rem"></lr-bar-list>`,
};

/** Variants color individual rows; `max` fixes the scale instead of the largest value. */
export const VariantsAndMax: StoryObj = {
  render: () => html`<lr-bar-list
    label="Error budget consumed"
    max="100"
    .items=${[
      { label: 'Checkout API', value: 92, variant: 'danger' },
      { label: 'Search', value: 64, variant: 'warning' },
      { label: 'Profile service', value: 18, variant: 'success' },
    ]}
    .valueFormatter=${(value: number) => `${value}%`}
    style="max-inline-size: 28rem"
  ></lr-bar-list>`,
};

/** `sort="none"` keeps the caller's order. */
export const CallerOrder: StoryObj = {
  render: () => html`<lr-bar-list label="Top pages" sort="none" .items=${PAGES} style="max-inline-size: 28rem"></lr-bar-list>`,
};

/** At 320px a long label is still truncated; below 20rem, as in the second list, it wraps. */
export const Narrow320: StoryObj = {
  render: () => html`${['320px', '17rem'].map((size) => html`<lr-bar-list
    label=${`Referring sites at ${size}`}
    style=${`inline-size: ${size}; max-inline-size: 100%; margin-block-end: var(--lr-space-l)`}
    .items=${[
      { label: 'An extremely long referring domain name that has to wrap', value: 5_400 },
      { label: 'news.example.org', value: 1_200 },
    ]}
  ></lr-bar-list>`)}`,
};

export const RightToLeft: StoryObj = {
  render: () => html`<div dir="rtl" lang="ar" style="max-inline-size: 28rem">
    <lr-bar-list label="Top pages" .items=${PAGES}></lr-bar-list>
  </div>`,
};

/** Toggle selection or open the independent notes beneath each category. */
export const SelectableWithMarkers: StoryObj = {
  render: () => html`<lr-bar-list label="Completed surveys" selectable selected-key="postal"
    .items=${[
      { key: 'online', label: 'Online', value: 42, color: 'teal', markerValue: 7,
        secondary: 'Seven provisional responses', hint: 'Provisional responses await confirmation.' },
      { key: 'postal', label: 'Postal', value: 24, color: 'rebeccapurple', markerValue: 2,
        secondary: 'Two provisional responses' },
    ]}><em slot="secondary-postal">Two responses await confirmation.</em></lr-bar-list>`,
};

/** `label-wrap` wraps long labels instead of truncating them. */
export const WrappedLabels: StoryObj = {
  render: () => html`<div style="inline-size: 18rem"><lr-bar-list label="Queries" label-wrap
    .items=${[{ label: 'Average end-to-end latency of the checkout request path in production', value: 82 }, { label: 'Errors', value: 12 }]}></lr-bar-list></div>`,
};

/** Label links can be activated independently of the row selection. */
export const RichLabelsAndHintTooltips: StoryObj = {
  render: () => html`<lr-bar-list label="Survey responses" selectable hint-mode="tooltip"
    .items=${[
      { key: 'online', label: 'Online', value: 42, hint: 'Responses submitted through the website.' },
      { key: 'postal', label: 'Postal', value: 24 },
    ]}><a slot="label-postal" href="#postal-responses">Postal responses</a></lr-bar-list>`,
};
