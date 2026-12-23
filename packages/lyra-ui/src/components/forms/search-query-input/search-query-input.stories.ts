import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { LyraSearchFacet } from './search-query-parser.js';
import '../../lr-search-query-input.js';

const DEMO_FACETS: readonly LyraSearchFacet[] = [
  {
    key: 'status',
    label: 'Status',
    description: 'Filter by workflow status',
    operators: [':', '!='],
    options: [
      { value: 'open', label: 'Open', description: 'Active items' },
      { value: 'in-progress', label: 'In Progress', description: 'Currently worked on' },
      { value: 'closed', label: 'Closed', description: 'Completed items' },
    ],
  },
  {
    key: 'level',
    label: 'Log level',
    description: 'Filter by severity',
    negated: true,
    options: [
      { value: 'debug', label: 'Debug' },
      { value: 'info', label: 'Info' },
      { value: 'warn', label: 'Warning' },
      { value: 'error', label: 'Error' },
    ],
  },
  {
    key: 'latency',
    label: 'Latency (ms)',
    description: 'Request duration threshold',
    operators: [':', '>', '>=', '<', '<=', '!='],
    options: [
      { value: '100', label: '100 ms' },
      { value: '250', label: '250 ms' },
      { value: '1000', label: '1 s' },
    ],
  },
  {
    key: 'author',
    label: 'Author',
    description: 'Filter by contributor name',
    options: [
      { value: 'Ada Lovelace', label: 'Ada Lovelace' },
      { value: 'Grace Hopper', label: 'Grace Hopper' },
    ],
  },
];

const meta: Meta = {
  title: 'Forms & Inputs/Search Query Input',
  component: 'lr-search-query-input',
  tags: ['autodocs'],
};

export default meta;

export const Default: StoryObj = {
  render: () => html`
    <lr-search-query-input
      label="Filter logs"
      hint="Type a facet like status:open, -level:debug, or latency:>=250"
      placeholder="Search logs and facets…"
      with-clear
      .facets=${DEMO_FACETS}
      value='status:open -level:debug latency:>=250 author:"Ada Lovelace" timeout'
    ></lr-search-query-input>
  `,
};

export const SizesAndPill: StoryObj = {
  render: () => html`
    <div style="display: grid; gap: 0.75rem;">
      <lr-search-query-input
        label="Small pill"
        size="s"
        pill
        with-clear
        .facets=${DEMO_FACETS}
        value="status:open"
      ></lr-search-query-input>
      <lr-search-query-input
        label="Medium outlined"
        size="m"
        with-clear
        .facets=${DEMO_FACETS}
        value="level:error"
      ></lr-search-query-input>
      <lr-search-query-input
        label="Large filled"
        size="l"
        appearance="filled"
        with-clear
        .facets=${DEMO_FACETS}
        value="latency:>=250"
      ></lr-search-query-input>
    </div>
  `,
};

export const FormValidation: StoryObj = {
  render: () => html`
    <lr-search-query-input
      name="query"
      label="Required query"
      required
      error-text="Enter at least one filter or search term."
      .facets=${DEMO_FACETS}
    ></lr-search-query-input>
  `,
};

export const DisabledAndReadonly: StoryObj = {
  render: () => html`
    <div style="display: grid; gap: 0.75rem;">
      <lr-search-query-input
        label="Readonly query"
        readonly
        with-clear
        .facets=${DEMO_FACETS}
        value="status:open -level:debug"
      ></lr-search-query-input>
      <lr-search-query-input
        label="Disabled query"
        disabled
        with-clear
        .facets=${DEMO_FACETS}
        value="status:closed"
      ></lr-search-query-input>
    </div>
  `,
};

export const NarrowAndRtl: StoryObj = {
  render: () => html`
    <div style="display: grid; gap: 1rem;">
      <div style="inline-size: 320px;">
        <lr-search-query-input
          label="Narrow 320px panel"
          with-clear
          .facets=${DEMO_FACETS}
          value='status:open -level:debug author:"Ada Lovelace"'
        ></lr-search-query-input>
      </div>
      <div dir="rtl" style="inline-size: 360px;">
        <lr-search-query-input
          label="بحث متقدم"
          with-clear
          .facets=${DEMO_FACETS}
          value="status:open latency:>=250"
        ></lr-search-query-input>
      </div>
    </div>
  `,
};
