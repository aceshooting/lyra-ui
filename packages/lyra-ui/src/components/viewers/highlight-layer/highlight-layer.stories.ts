import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '../../lr-highlight-layer.js';
import type { HighlightLayerItem } from './highlight-layer.class.js';

const meta: Meta = {
  title: 'DocumentViewer/HighlightLayer',
  component: 'lr-highlight-layer',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Paints highlight rectangles over positioned content; item IDs are trimmed, nonempty, and first-wins, `activeHighlightId` controls the active item, activation emits `{ highlightId }`, and noninteractive mode is an aria-hidden pure-paint overlay.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

const ITEMS: HighlightLayerItem[] = [
  { id: 'zone-a', rects: [{ x: 12, y: 30, width: 30, height: 14 }], label: 'Zone A', tone: 'warning' },
  { id: 'zone-b', rects: [{ x: 12, y: 55, width: 60, height: 10 }], tone: 'accent' },
];

export const OverImage: Story = {
  render: () => html`
    <figure style="position:relative; width:320px; margin:0;">
      <div style="width:320px; height:200px; background:var(--lr-color-surface-raised);"></div>
      <lr-highlight-layer .items=${ITEMS} active-highlight-id="zone-b"></lr-highlight-layer>
    </figure>
  `,
};

export const NonInteractive: Story = {
  render: () => html`
    <figure style="position:relative; width:320px; margin:0;">
      <div style="width:320px; height:200px; background:var(--lr-color-surface-raised);"></div>
      <lr-highlight-layer .items=${ITEMS} without-interaction></lr-highlight-layer>
    </figure>
  `,
};

export const Narrow320: Story = {
  render: () => html`
    <figure style="position:relative; inline-size:100%; max-inline-size:320px; margin:0;">
      <div style="inline-size:100%; block-size:160px; background:var(--lr-color-surface-raised);"></div>
      <lr-highlight-layer .items=${ITEMS}></lr-highlight-layer>
    </figure>
  `,
};

export const OverText: Story = {
  render: () => html`
    <div style="position:relative; width:320px; color:var(--lr-color-text); background:var(--lr-color-surface);">
      <div style="line-height:1.5rem;">Order summary</div>
      <div style="line-height:1.5rem;">Reference 4376</div>
      <div style="line-height:1.5rem;">Total €128.40</div>
      <lr-highlight-layer
        style="--lr-highlight-layer-outline-width:1px; --lr-highlight-layer-active-outline-width:2px;"
        .items=${[{ id: 'total', rects: [{ x: 0, y: 67, width: 32, height: 33 }], label: 'Total', tone: 'success' }]}
        active-highlight-id="total"
      ></lr-highlight-layer>
    </div>
  `,
};

/** `itemsTruncated` tells the page that a limit left out highlights or rectangles. */
export const TooManyRectangles: Story = {
  render: () => html`
    <figure style="position:relative; width:320px; margin:0;">
      <div style="width:320px; height:200px; background:var(--lr-color-surface-raised);"></div>
      <lr-highlight-layer without-interaction></lr-highlight-layer>
    </figure>
    <p role="status"></p>
  `,
  play: ({ canvasElement }) => {
    const layer = canvasElement.querySelector('lr-highlight-layer')!;
    layer.items = [{
      id: 'matches',
      rects: Array.from({ length: 1_200 }, (_, index) => ({ x: (index % 40) * 2.5, y: Math.floor(index / 40) * 3.3, width: 2, height: 2 })),
    }];
    canvasElement.querySelector('p')!.textContent = layer.itemsTruncated ? 'Not all highlights are shown.' : '';
  },
};
