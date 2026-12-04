import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-help.js';
import '../../lr-stat.js';
import '../../lr-card.js';

const meta: Meta = {
  title: 'Overlays & Feedback/Help',
  component: 'lr-help',
  tags: ['autodocs'],
};

export default meta;

export const Default: StoryObj = {
  render: () => html`<p>
    Monthly active users
    <lr-help label="About monthly active users">Distinct accounts that signed in during the last 30 days.</lr-help>
  </p>`,
};

export const InStatAndCard: StoryObj = {
  render: () => html`<div style="display: grid; gap: var(--lr-space-m); max-inline-size: var(--lr-size-20rem)">
    <lr-stat label="Uptime" value="99.95" unit="%">
      <lr-help slot="actions" label="How uptime is measured">Share of one-minute probes that succeeded this month.</lr-help>
    </lr-stat>
    <lr-card>
      <span slot="header">Error budget</span>
      <lr-help slot="header-actions" placement="bottom">The downtime still allowed before the monthly target is missed.</lr-help>
      42 minutes remaining.
    </lr-card>
  </div>`,
};

/** Hover reveals the explanation as well as keyboard focus and click; the hover bridge keeps it
 *  open while the pointer moves onto it, and the shared group keeps only one open at a time. */
export const HoverInHeadings: StoryObj = {
  render: () => html`<div style="display: grid; gap: var(--lr-space-s)">
    <h3>
      Revenue
      <lr-help trigger="hover focus click" hover-bridge hide-delay="150" group="metric-help"
        >Invoiced amounts net of refunds, in the reporting currency.</lr-help
      >
    </h3>
    <h3>
      Churn
      <lr-help trigger="hover focus click" hover-bridge hide-delay="150" group="metric-help"
        >Share of paying accounts that cancelled during the period.</lr-help
      >
    </h3>
  </div>`,
};

/** A custom trigger glyph, as a named `icon` or slotted `icon` content, keeps the localized name;
 *  `top-layer` lifts the bubble above a sticky header's stacking context. */
export const CustomGlyphAndTopLayer: StoryObj = {
  render: () => html`<div style="position: sticky; inset-block-start: 0; z-index: 1; display: flex; gap: var(--lr-space-m); align-items: center">
    Usage
    <lr-help icon="calendar" top-layer>Counted per calendar month.</lr-help>
    Quota
    <lr-help label="About the quota" top-layer
      ><svg slot="icon" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M12 3v18M3 12h18"></path></svg
      >Resets on the first of each month.</lr-help
    >
  </div>`,
};
