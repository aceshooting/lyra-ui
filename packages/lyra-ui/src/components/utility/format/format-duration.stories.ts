import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-format-duration.js';

const meta: Meta = { title: 'Utilities/Format duration', component: 'lr-format-duration', tags: ['autodocs'] };
export default meta;
export const Default: StoryObj = { render: () => html`<lr-format-duration value="1047600"></lr-format-duration>` };
export const LongFrench: StoryObj = {
  render: () => html`<lr-format-duration locale="fr" display="long" value="3661"></lr-format-duration>`,
};


export const CompactMinutes: StoryObj = {
  render: () => html`<lr-format-duration value="1098120" display="narrow"
    smallest-unit="minute" max-units="2"></lr-format-duration>`,
};

export const ShiftElapsedTime: StoryObj = {
  render: () => html`<lr-format-duration locale="fr" value="91929" display="long"
    largest-unit="hour" smallest-unit="minute"></lr-format-duration>`,
};
