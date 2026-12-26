import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-barcode-scanner.js';
import type { LyraBarcodeScannerDecoder } from '../../lr-barcode-scanner.js';

const demoDecoder: LyraBarcodeScannerDecoder = () => [
  { value: 'LYRA-2026-0042', format: 'code_128' },
];

const meta: Meta = {
  title: 'Media & Files/Barcode Scanner',
  component: 'lr-barcode-scanner',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Peer-free live camera and image-file barcode scanner supporting native BarcodeDetector, a pluggable async decoder callback, camera switching, torch control, cooldown deduplication, and image upload fallback.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`
    <div style="max-inline-size: 30rem;">
      <lr-barcode-scanner formats="qr_code,ean_13,code_128" .decoder=${demoDecoder}></lr-barcode-scanner>
    </div>
  `,
};

export const CompactAndCustomOverlay: Story = {
  name: 'Compact size with custom overlay',
  render: () => html`
    <div style="max-inline-size: 24rem;">
      <lr-barcode-scanner size="s" facing="user" .decoder=${demoDecoder}>
        <span slot="overlay" style="color: var(--lr-color-on-strong-overlay); font-size: var(--lr-font-size-xs);">
          Align barcode inside frame
        </span>
      </lr-barcode-scanner>
    </div>
  `,
};

export const MinimalChrome: Story = {
  name: 'Without reticle, switch, or file fallback',
  render: () => html`
    <div style="max-inline-size: 28rem;">
      <lr-barcode-scanner
        without-reticle
        without-camera-switch
        without-file-fallback
        without-torch
        .decoder=${demoDecoder}
      ></lr-barcode-scanner>
    </div>
  `,
};

export const NarrowContainer: Story = {
  name: 'Narrow (320px) container',
  render: () => html`
    <div style="inline-size: 320px; max-inline-size: 100%; border: var(--lr-border-width-thin) dashed var(--lr-color-border); padding: var(--lr-space-s);">
      <lr-barcode-scanner .decoder=${demoDecoder}></lr-barcode-scanner>
    </div>
  `,
};
