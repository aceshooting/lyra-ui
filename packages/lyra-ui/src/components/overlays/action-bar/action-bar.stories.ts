import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-action-bar.js';
import '../../lr-button.js';

const meta: Meta = {
  title: 'Overlays & Feedback/Action Bar',
  component: 'lr-action-bar',
  tags: ['autodocs'],
  argTypes: {
    open: { control: 'boolean' },
    count: { control: { type: 'number', min: 0, step: 1 } },
    placement: { control: 'select', options: ['bottom', 'top'] },
    sticky: { control: 'boolean' },
    withoutEscapeClears: { control: 'boolean' },
    label: { control: 'text' },
  },
  args: {
    open: true,
    count: 3,
    placement: 'bottom',
    sticky: false,
    withoutEscapeClears: false,
    label: '',
  },
};

export default meta;

export const Default: StoryObj = {
  render: (args) => html`
    <div style="min-block-size: 10rem; padding: 1rem;">
      <p>Select rows in a table or grid to reveal the floating bulk-action bar.</p>
      <lr-action-bar
        ?open=${args['open']}
        .count=${Number(args['count'])}
        placement=${String(args['placement'])}
        ?sticky=${args['sticky']}
        ?without-escape-clears=${args['withoutEscapeClears']}
        label=${String(args['label'] || '')}
      >
        <lr-button size="s" variant="neutral" appearance="outlined">Archive</lr-button>
        <lr-button size="s" variant="neutral" appearance="outlined">Export</lr-button>
        <lr-button size="s" variant="danger" appearance="filled">Delete</lr-button>
      </lr-action-bar>
    </div>
  `,
};

export const StickyContainer: StoryObj = {
  render: () => html`
    <div
      style="max-block-size: 14rem; overflow: auto; border: 1px solid var(--lr-color-border); border-radius: var(--lr-radius); padding: 1rem;"
    >
      <p>Row 1 — Q4 Financial Model.xlsx</p>
      <p>Row 2 — Security Audit 2026.pdf</p>
      <p>Row 3 — Customer Migration Plan.md</p>
      <p>Row 4 — Release Checklist.md</p>
      <p>Row 5 — Incident Postmortem.md</p>
      <p>Row 6 — Architecture Notes.md</p>
      <lr-action-bar open sticky count="4">
        <lr-button size="s" variant="neutral" appearance="outlined">Tag</lr-button>
        <lr-button size="s" variant="neutral" appearance="outlined">Move</lr-button>
        <lr-button size="s" variant="danger" appearance="filled">Delete</lr-button>
      </lr-action-bar>
    </div>
  `,
};

export const TopPlacementAndCustomSlots: StoryObj = {
  render: () => html`
    <div style="min-block-size: 10rem; padding: 1rem;">
      <lr-action-bar open sticky placement="top" count="12" label="Document batch actions">
        <span slot="count">12 files selected</span>
        <lr-button size="s" variant="brand" appearance="filled">Download ZIP</lr-button>
        <lr-button size="s" variant="neutral" appearance="outlined">Share</lr-button>
        <lr-button slot="end" size="s" variant="neutral" appearance="plain">Select all</lr-button>
      </lr-action-bar>
    </div>
  `,
};

export const RtlDirection: StoryObj = {
  render: () => html`
    <div dir="rtl" style="min-block-size: 8rem; padding: 1rem;">
      <lr-action-bar open sticky count="5">
        <lr-button size="s" variant="neutral" appearance="outlined">أرشفة</lr-button>
        <lr-button size="s" variant="danger" appearance="filled">حذف</lr-button>
      </lr-action-bar>
    </div>
  `,
};
