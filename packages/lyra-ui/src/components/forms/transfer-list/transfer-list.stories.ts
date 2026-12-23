import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { LyraTransferItem } from './transfer-list.class.js';
import '../../lr-transfer-list.js';

const ROLE_ITEMS: readonly LyraTransferItem[] = [
  { value: 'viewer', label: 'Viewer', description: 'Read-only access to dashboards', group: 'Core' },
  { value: 'editor', label: 'Editor', description: 'Create and update content', group: 'Core' },
  { value: 'reviewer', label: 'Reviewer', description: 'Approve pull requests and drafts', group: 'Core' },
  { value: 'billing', label: 'Billing Manager', description: 'Manage invoices and plans', group: 'Administration' },
  { value: 'audit', label: 'Auditor', description: 'Inspect security and audit logs', group: 'Administration' },
  { value: 'admin', label: 'Administrator', description: 'Full organization permissions', group: 'Administration' },
  { value: 'legacy', label: 'Legacy Token', description: 'Deprecated role', group: 'Administration', disabled: true },
];

const LARGE_ITEMS: readonly LyraTransferItem[] = Array.from({ length: 1_000 }, (_, idx) => ({
  value: `col-${idx + 1}`,
  label: `Column ${idx + 1}`,
  group: idx < 500 ? 'Metrics' : 'Dimensions',
}));

const meta: Meta = {
  title: 'Forms & Inputs/Transfer List',
  component: 'lr-transfer-list',
  tags: ['autodocs'],
};

export default meta;

export const Default: StoryObj = {
  render: () => html`
    <lr-transfer-list
      name="roles"
      label="Assigned roles"
      hint="Choose roles for this team member."
      available-label="Available roles"
      selected-label="Assigned roles"
      .items=${ROLE_ITEMS}
      .value=${['viewer', 'editor']}
    ></lr-transfer-list>
  `,
};

export const SearchableWithReorder: StoryObj = {
  render: () => html`
    <lr-transfer-list
      name="permissions"
      label="Priority permissions"
      searchable
      allow-reorder
      required
      .items=${ROLE_ITEMS}
      .value=${['editor', 'reviewer', 'audit']}
    ></lr-transfer-list>
  `,
};

export const WindowedThousandItems: StoryObj = {
  render: () => html`
    <lr-transfer-list
      name="columns"
      label="Export columns (1,000 items)"
      hint="Panes with more than 100 items automatically enable fixed-height windowed rendering."
      searchable
      .items=${LARGE_ITEMS}
      .value=${['col-1', 'col-2', 'col-3']}
    ></lr-transfer-list>
  `,
};

export const NarrowAndRtl: StoryObj = {
  render: () => html`
    <div style="display:grid;gap:1.5rem">
      <div style="inline-size:320px">
        <lr-transfer-list
          label="Compact 320px viewport"
          searchable
          .items=${ROLE_ITEMS}
          .value=${['viewer']}
        ></lr-transfer-list>
      </div>
      <div dir="rtl">
        <lr-transfer-list
          label="RTL transfer list"
          searchable
          .items=${ROLE_ITEMS}
          .value=${['editor']}
        ></lr-transfer-list>
      </div>
    </div>
  `,
};
