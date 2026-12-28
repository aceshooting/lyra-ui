import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '../../lr-browser-frame.js';
import type { BrowserPing } from './browser-frame.class.js';

const meta: Meta = {
  title: 'Browser Frame',
  component: 'lr-browser-frame',
};
export default meta;
type Story = StoryObj;

// Built in, so that the documentation loads nothing from another site.
const PAGE_PICTURE =
  'data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%22800%22%20height=%22450%22%20viewBox=%220%200%2090%2060%22%20preserveAspectRatio=%22xMidYMid%20slice%22%3E%3Cpath%20fill=%22%23e2e8f0%22%20d=%22M0%200h90v60H0z%22/%3E%3Cpath%20fill=%22%23475569%22%20d=%22M8%208h30v5H8z%22/%3E%3Cpath%20fill=%22%2394a3b8%22%20d=%22M8%2018h74v3H8zm0%207h60v3H8z%22/%3E%3Cpath%20fill=%22%232563eb%22%20d=%22M8%2034h22v18H8z%22/%3E%3Cpath%20fill=%22%230d9488%22%20d=%22M34%2034h22v18H34z%22/%3E%3Cpath%20fill=%22%2394a3b8%22%20d=%22M60%2034h22v18H60z%22/%3E%3C/svg%3E';

const pings: BrowserPing[] = [
  { id: 'p1', x: 30, y: 40, kind: 'click' },
  { id: 'p2', x: 60, y: 20, kind: 'type' },
];

export const Streaming: Story = {
  render: () => html`
    <lr-browser-frame
      style="max-width:36rem"
      url="https://example.com/dashboard"
      phase="streaming"
      frame-src=${PAGE_PICTURE}
      .pings=${pings}
    ></lr-browser-frame>
  `,
};

export const Connecting: Story = {
  render: () => html`<lr-browser-frame style="max-width:36rem" phase="connecting"></lr-browser-frame>`,
};

export const BoundedActionMarkers: Story = {
  render: () => html`<lr-browser-frame phase="streaming" .pings=${Array.from({ length: 501 }, (_, index) => ({
    id: `action-${index}`, x: index % 100, y: (index * 7) % 100, kind: 'move',
  }))}></lr-browser-frame>`,
};

export const Stalled: Story = {
  render: () => html`
    <lr-browser-frame
      style="max-width:36rem"
      url="https://example.com/dashboard"
      phase="stalled"
    ></lr-browser-frame>
  `,
};

export const UserControlled: Story = {
  render: () => html`
    <lr-browser-frame
      style="max-width:36rem"
      url="https://example.com"
      phase="streaming"
      controller="user"
    ></lr-browser-frame>
  `,
};

export const NoControls: Story = {
  render: () => html`
    <lr-browser-frame
      style="max-width:36rem"
      url="https://example.com"
      phase="streaming"
      without-controls
    ></lr-browser-frame>
  `,
};

export const Narrow320: Story = {
  render: () => html`
    <div style="max-width:320px">
      <lr-browser-frame
        url="https://example.com/dashboard"
        phase="streaming"
        frame-src=${PAGE_PICTURE}
        .pings=${pings}
      ></lr-browser-frame>
    </div>
  `,
};
