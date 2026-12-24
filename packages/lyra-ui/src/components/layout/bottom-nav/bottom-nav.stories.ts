import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html, type TemplateResult } from 'lit';
import '../../lr-badge.js';
import '../../lr-bottom-nav.js';

const meta: Meta = { title: 'Layout/Bottom Nav', component: 'lr-bottom-nav', tags: ['autodocs'] };
export default meta;

const items = (): TemplateResult => html`
  <lr-app-rail-item href="#home" current><span slot="start">🏠</span>Home</lr-app-rail-item>
  <lr-app-rail-item href="#search"><span slot="start">🔍</span>Search</lr-app-rail-item>
  <lr-app-rail-item href="#inbox"
    ><span slot="start">📥</span>Inbox<lr-badge slot="meta" size="s" variant="danger"
      ><span aria-hidden="true">3</span><span class="lr-visually-hidden">3 unread messages</span></lr-badge
  ></lr-app-rail-item>
  <lr-app-rail-item href="#settings"><span slot="start">⚙️</span>Settings</lr-app-rail-item>
`;

/** In the normal flow, as the last row of an application shell at phone width. */
export const Inline: StoryObj = {
  render: () => html`<div style="inline-size:20rem;border:1px solid var(--lr-color-border)">
    <p style="min-block-size:12rem;margin:0;padding:var(--lr-space-m)">Page content</p>
    <lr-bottom-nav inline>${items()}</lr-bottom-nav>
  </div>`,
};

/** Fixed to the viewport. The content reserves the published height. */
export const Fixed: StoryObj = {
  parameters: { docs: { story: { inline: false, height: '20rem' } } },
  render: () => html`<main style="padding-block-end:var(--lr-bottom-nav-block-footprint, 0px)">
      ${Array.from({ length: 12 }, (_, index) => html`<p>Paragraph ${index + 1}</p>`)}
    </main>
    <lr-bottom-nav>${items()}</lr-bottom-nav>`,
};
