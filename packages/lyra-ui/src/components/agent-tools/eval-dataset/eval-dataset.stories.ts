import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '../../lr-eval-dataset.js';
import type { EvalExample } from './eval-dataset.class.js';

const meta: Meta = {
  title: 'EvalDataset',
  component: 'lr-eval-dataset',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Dataset management for an evaluation suite: a filterable/taggable list of eval examples, plus add/remove/import/export affordances. Fully controlled -- every action fires a request event and the host performs the actual mutation.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

const examples: EvalExample[] = [
  { id: '1', input: 'What is the capital of France?', expectedOutput: 'Paris', tags: ['geography', 'easy'] },
  {
    id: '2',
    input: 'Summarize the quarterly earnings report in two sentences.',
    expectedOutput: 'Revenue grew 12% year over year, driven by strong demand in the enterprise segment.',
    tags: ['summarization'],
  },
  {
    id: '3',
    input: 'Translate "good morning" to Spanish.',
    expectedOutput: 'Buenos días',
    tags: ['translation', 'écriture', 'easy'],
  },
  {
    id: '4',
    input: 'Is the following claim supported by the source document: "The bridge was built in 1932"?',
    expectedOutput: 'Yes',
    tags: ['grounding', 'hard'],
  },
];

const logEvent = (name: string) => (e: Event) => console.log(name, (e as CustomEvent).detail);

export const Default: Story = {
  render: () => html`
    <div style="inline-size: 40rem; max-inline-size: 100%;">
      <lr-eval-dataset
        searchable
        .examples=${examples}
        @lr-example-select=${logEvent('lr-example-select')}
        @lr-example-add-request=${logEvent('lr-example-add-request')}
        @lr-example-remove-request=${logEvent('lr-example-remove-request')}
        @lr-import-request=${logEvent('lr-import-request')}
        @lr-export-request=${logEvent('lr-export-request')}
        @lr-sort=${logEvent('lr-sort')}
      ></lr-eval-dataset>
    </div>
  `,
};

export const Empty: Story = {
  render: () => html`
    <div style="inline-size: 40rem; max-inline-size: 100%;">
      <lr-eval-dataset searchable .examples=${[]}></lr-eval-dataset>
    </div>
  `,
};

export const Disabled: Story = {
  render: () => html`
    <div style="inline-size: 40rem; max-inline-size: 100%;">
      <lr-eval-dataset disabled searchable .examples=${examples}></lr-eval-dataset>
    </div>
  `,
};

export const SingleExportFormat: Story = {
  render: () => html`
    <div style="inline-size: 40rem; max-inline-size: 100%;">
      <lr-eval-dataset .examples=${examples} .exportFormats=${['csv']}></lr-eval-dataset>
    </div>
  `,
};

export const SearchEditingAssistance: Story = {
  render: () => html`
    <div style="inline-size: 40rem; max-inline-size: 100%;">
      <lr-eval-dataset
        searchable
        autocomplete="off"
        spellcheck="false"
        autocapitalize="none"
        autocorrect="off"
        inputmode="search"
        enterkeyhint="search"
        .examples=${examples}
      ></lr-eval-dataset>
    </div>
  `,
};

export const Narrow320px: Story = {
  render: () => html`
    <div style="max-inline-size: 320px; border: 1px dashed var(--lr-color-border); padding: 0.5rem;">
      <lr-eval-dataset searchable .examples=${examples}></lr-eval-dataset>
    </div>
  `,
};

export const RTL: Story = {
  render: () => html`
    <div dir="rtl" style="inline-size: 40rem; max-inline-size: 100%;">
      <lr-eval-dataset searchable .examples=${examples}></lr-eval-dataset>
    </div>
  `,
};

/** Distinct tag facets stop at 500, keeping selected tags visible; the notice counts omitted tags. */
export const BoundedTagFacets: Story = {
  render: () => html`<lr-eval-dataset
    .examples=${Array.from({ length: 600 }, (_, index) => ({ id: `example-${index}`, input: `Example ${index}`, tags: [`tag-${String(index).padStart(3, '0')}`] }))}
  ></lr-eval-dataset>`,
};

const millionExampleSource: import('./eval-dataset.class.js').EvalDatasetSource = {
  revision: 1,
  async query({ pageNumber, pageSize, query, signal }) {
    await new Promise(resolve => setTimeout(resolve, 40));
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const term = query.search.trim(); const index = /^\d+$/.test(term) ? Number(term) : -1;
    const total = term ? (index >= 0 && index < 1_000_000 ? 1 : 0) : 1_000_000;
    const rows = Array.from({ length: Math.min(pageSize, Math.max(0, total - (pageNumber - 1) * pageSize)) }, (_, offset) => {
      const order = term ? index : query.sortDir === 'desc' ? 999_999 - (pageNumber - 1) * pageSize - offset : (pageNumber - 1) * pageSize + offset;
      return { key: `example-${order}`, order, value: { id: `example-${order}`, input: `Example ${order}`, expectedOutput: `Answer ${order}`, tags: ['generated'] } };
    });
    return { total, rows, tags: { total: 1, values: [{ key: 'generated', label: 'Generated examples', count: 1_000_000 }], unavailableSelected: [] } };
  },
  async lookup(keys) { return keys.map(key => { const order = Number(key.slice(8)); return { key, order, value: { id: key, input: `Example ${order}` } }; }); },
  async locate(key, query) { const order = Number(key.slice(8)); return query.search.trim() ? (String(order) === query.search.trim() ? 0 : null) : query.sortDir === 'desc' ? 999_999 - order : order; },
};
export const MillionSource: Story = {
  render: () => html`<p>Browse one million generated examples. Search by an exact example number, from 0 to 999999.</p><lr-eval-dataset searchable .dataSource=${millionExampleSource}></lr-eval-dataset>`,
};
