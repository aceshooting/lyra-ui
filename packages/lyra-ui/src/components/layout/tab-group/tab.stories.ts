import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-tab-group.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';

const meta: Meta = {
  title: 'Tabs/Tab',
  component: 'lr-tab',
  tags: ['autodocs'],
};
export default meta;

export const Default: StoryObj = {
  render: () => html`
    <lr-tab-group>
      <lr-tab panel="general" active>General</lr-tab>
      <lr-tab panel="advanced">Advanced</lr-tab>
      <lr-tab-panel name="general" active>General settings.</lr-tab-panel>
      <lr-tab-panel name="advanced">Advanced settings.</lr-tab-panel>
    </lr-tab-group>
  `,
};

export const LinkTabs: StoryObj = {
  render: () => html`
    <lr-tab-group activation="manual" active="overview">
      <lr-tab panel="overview" href="#overview">Overview</lr-tab>
      <lr-tab panel="settings" href="#settings">Settings</lr-tab>
      <lr-tab-panel name="overview">Overview</lr-tab-panel>
      <lr-tab-panel name="settings">Settings</lr-tab-panel>
    </lr-tab-group>
  `,
};
