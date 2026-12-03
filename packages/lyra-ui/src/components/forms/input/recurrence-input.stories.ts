import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-recurrence-input.js';

const meta: Meta = { title: 'Input/Recurrence input', component: 'lr-recurrence-input', tags: ['autodocs'] };
export default meta;
export const Default: StoryObj = {
  render: () => html`<lr-recurrence-input label="Schedule" name="schedule" value="0 9 * * MON-FRI"
    time-zone="Europe/Paris" with-presets></lr-recurrence-input>`,
};
