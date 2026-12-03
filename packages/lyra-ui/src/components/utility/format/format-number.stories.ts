import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-format-number.js';

const meta: Meta = { title: 'Utilities/Format number', component: 'lr-format-number', tags: ['autodocs'] };
export default meta;
export const Default: StoryObj = { render: () => html`<lr-format-number value="12345.67"></lr-format-number>` };
export const CurrencyAndPercent: StoryObj = {
  render: () => html`
    <p><lr-format-number value="12345.67" type="currency" currency="EUR" currency-display="code"></lr-format-number></p>
    <p><lr-format-number value="0.375" type="percent" maximum-fraction-digits="1"></lr-format-number></p>
  `,
};
export const EngineeringUnits: StoryObj = {
  render: () => html`<lr-format-number locale="fr" scale="si" unit="Wh" value="1500000"></lr-format-number>`,
};
export const ExactMinorUnits: StoryObj = {
  render: () => html`<lr-format-number locale="ro" type="currency" currency="RON" value="900719925474099301" minor-units="2"></lr-format-number>`,
};
