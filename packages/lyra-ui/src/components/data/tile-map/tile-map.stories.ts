import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '../../lr-tile-map.js';

const meta: Meta = {
  title: 'Data/Tile Map',
  component: 'lr-tile-map',
  tags: ['autodocs'],
};

export default meta;

export const RegionalOrders: StoryObj = {
  render: () => html`<lr-tile-map label="Orders by country" value-label="Orders" with-data-table
    .regions=${[{ code: 'FR', value: 250 }, { code: 'LU', value: 110 }, { code: 'DE', value: 320 }]}>
  </lr-tile-map>`,
};

export const CustomRegions: StoryObj = {
  render: () => html`<lr-tile-map label="Network change" value-label="Net change"
    .tiles=${{ NW: [0, 0], NE: [1, 0], S: [1, 1] }}
    .regions=${[{ code: 'NW', label: 'Northwest', value: -6 }, { code: 'NE', label: 'Northeast', value: 0 }, { code: 'S', label: 'South', value: 5 }]}>
  </lr-tile-map>`,
};

export const NoData: StoryObj = {
  render: () => html`<lr-tile-map label="Orders by country" .regions=${[]}></lr-tile-map>`,
};
