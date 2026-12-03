import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-duration-input.js';

const meta: Meta = { title: 'Duration Input', component: 'lr-duration-input', tags: ['autodocs'] };
export default meta;
type Story = StoryObj;

export const Minutes: Story = {
  render: () => html`<lr-duration-input name="effort" label="Task effort" value="475"
    min="0" step="5" hint="Enter hours and minutes." required></lr-duration-input>`,
};

export const Seconds: Story = {
  render: () => html`<lr-duration-input label="Elapsed time" unit="seconds" format="hh:mm:ss"
    value="104405" locale="ar"></lr-duration-input>`,
};
