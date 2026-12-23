import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-barcode.js';

const meta: Meta = {
  title: 'Barcode',
  component: 'lr-barcode',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Zero-dependency pure-SVG 1D barcode generator supporting Code 128, EAN-13, EAN-8, UPC-A, Code 39, ITF-14, and Codabar. Renders synchronously in browsers and SSR Declarative Shadow DOM.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  name: 'Code 128 (default)',
  render: () => html`<lr-barcode value="LYRA-2026-0042"></lr-barcode>`,
};

export const AllFormats: Story = {
  name: 'All 7 symbologies',
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-l); justify-items: start;">
      <lr-barcode format="code128" value="LYRA-123456" label="Code 128 sample"></lr-barcode>
      <lr-barcode format="ean13" value="4006381333931" label="EAN-13 sample"></lr-barcode>
      <lr-barcode format="ean8" value="96385074" label="EAN-8 sample"></lr-barcode>
      <lr-barcode format="upca" value="036000291452" label="UPC-A sample"></lr-barcode>
      <lr-barcode format="code39" value="CODE-39" check-digit label="Code 39 with mod-43 check digit"></lr-barcode>
      <lr-barcode format="itf14" value="00012345600012" bearer-bars label="ITF-14 with bearer bars"></lr-barcode>
      <lr-barcode format="codabar" value="A12345B" label="Codabar sample"></lr-barcode>
    </div>
  `,
};

export const CustomSizingAndColors: Story = {
  name: 'Custom sizing and colors',
  render: () => html`
    <div style="display: flex; flex-wrap: wrap; gap: var(--lr-space-l); align-items: flex-start;">
      <lr-barcode
        format="code128"
        value="INV-88420"
        width="3"
        height="100"
        margin="12"
        style="--lr-barcode-fill: var(--lr-color-brand); --lr-barcode-bg: var(--lr-color-brand-quiet);"
      ></lr-barcode>
      <lr-barcode
        format="ean13"
        value="978020137962"
        display-value="false"
        height="64"
      ></lr-barcode>
    </div>
  `,
};

export const EmptyAndErrorStates: Story = {
  name: 'Empty and invalid error states',
  render: () => html`
    <div style="display: flex; gap: var(--lr-space-l); align-items: center;">
      <lr-barcode></lr-barcode>
      <lr-barcode format="ean13" value="4006381333939"></lr-barcode>
    </div>
  `,
};

export const NarrowContainer: Story = {
  name: 'Narrow (320px) container',
  render: () => html`
    <div style="inline-size: 320px; max-inline-size: 100%; border: var(--lr-border-width-thin) dashed var(--lr-color-border); padding: var(--lr-space-s);">
      <lr-barcode format="code128" value="WAREHOUSE-SHIPMENT-000123456789"></lr-barcode>
    </div>
  `,
};
