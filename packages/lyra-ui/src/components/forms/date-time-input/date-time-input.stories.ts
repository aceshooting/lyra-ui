import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-date-time-input.js';

const meta: Meta = { title: 'Forms/Date time input', component: 'lr-date-time-input', tags: ['autodocs'] };
export default meta;
export const Local: StoryObj = { render: () => html`<lr-date-time-input label="Starts" value="2026-05-01T09:30"></lr-date-time-input>` };
export const ReportingZone: StoryObj = { render: () => html`<lr-date-time-input locale="fr" label="Échéance"
  time-zone="Europe/Paris" value="2026-05-01T07:30:00Z" min="2026-05-01T09:00"></lr-date-time-input>` };
