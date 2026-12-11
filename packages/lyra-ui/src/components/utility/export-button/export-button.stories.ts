import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { LyraCsvColumn } from '../../../lyra.js';
import type { LyraExportFormatDescriptor, LyraExportButton } from '../../lr-export-button.js';

const rows = [
  { id: 'a', name: 'Alpha', score: 92 },
  { id: 'b', name: 'Beta', score: 81 },
  { id: 'c', name: 'Gamma', score: 76 },
];

const columns: LyraCsvColumn[] = [
  { key: 'id', label: 'ID' },
  { key: 'name', label: 'Name' },
  { key: 'score', label: 'Score' },
];

const meta: Meta = {
  title: 'ExportButton',
  component: 'lr-export-button',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Format options use unique nonempty formatId values; malformed and later duplicate options are omitted first-wins.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

export const SingleFormat: Story = {
  render: () => html`
    <lr-export-button filename="demo" .rows=${rows} .columns=${columns}></lr-export-button>
  `,
};

/** Semicolon-separated CSV for spreadsheet apps in comma-decimal locales; `delimiter="auto"` derives it from the locale. */
export const SemicolonDelimiter: Story = {
  render: () => html`
    <lr-export-button filename="demo" delimiter=";" bom .rows=${rows} .columns=${columns}></lr-export-button>
  `,
};

/** Decimal-comma CSV for a French spreadsheet: `delimiter="auto"` picks `;` and, with `decimal` unset, writes `92,5`. */
export const LocaleDecimalComma: Story = {
  render: () => html`
    <lr-export-button
      filename="demo"
      lang="fr-FR"
      delimiter="auto"
      bom
      .rows=${rows.map((row) => ({ ...row, score: row.score + 0.5 }))}
      .columns=${columns}
    ></lr-export-button>
  `,
};

/** Empty caller-owned visible copy keeps the localized default as the native button's name. */
export const EmptyVisibleLabel: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The trigger remains visibly empty while its native button uses the localized export label as an accessible fallback.',
      },
    },
  },
  render: () => html`
    <lr-export-button
      label=""
      .strings=${{ exportButtonLabel: 'Download data' }}
      .rows=${rows}
      .columns=${columns}
    ></lr-export-button>
  `,
};

/** `getRows` is read when a download is actually built, so the file always carries the rows that
 *  exist at that moment rather than a copy assigned earlier. */
export const LazyRowSource: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The callback runs only after a non-prevented lr-export-request, so the export carries a fresh timestamp every time the button is used -- the same seam a consumer uses to export an <lr-table>\'s current viewRows without copying them into this element.',
      },
    },
  },
  render: () => html`
    <lr-export-button
      filename="lazy"
      .columns=${[
        { key: 'name', label: 'Name' },
        { key: 'capturedAt', label: 'Captured at' },
      ] satisfies LyraCsvColumn[]}
      .getRows=${() => rows.map((row) => ({ name: row.name, capturedAt: new Date().toISOString() }))}
    ></lr-export-button>
  `,
};

export const MultiFormatMenu: Story = {
  render: () => html`
    <lr-export-button
      filename="demo"
      .rows=${rows}
      .columns=${columns}
      .formats=${['csv', 'json']}
    ></lr-export-button>
  `,
};

export const TrackedTrigger: Story = {
  render: () => html`
    <lr-export-button
      style="--lr-export-button-text-transform: uppercase; --lr-export-button-letter-spacing: var(--lr-size-0-04em)"
      .rows=${rows}
      .columns=${columns}
      .formats=${['csv', 'json']}
    ></lr-export-button>
  `,
};

export const CompactOutlined: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The opt-in small density keeps the shared hit-area floor while outlined chrome aligns the export action with a compact toolbar.',
      },
    },
  },
  render: () => html`
    <div dir="rtl">
      <lr-export-button
        size="s"
        appearance="outlined"
        label="تنزيل التقرير"
        .rows=${rows}
        .columns=${columns}
      ></lr-export-button>
    </div>
  `,
};

export const Disabled: Story = {
  render: () => html`
    <lr-export-button filename="demo" .rows=${rows} .columns=${columns} disabled></lr-export-button>
  `,
};

export const CustomFormats: Story = {
  render: () => {
    const formats: LyraExportFormatDescriptor[] = [
      {
        formatId: 'xlsx',
        label: 'Excel workbook',
        description: 'Preserves spreadsheet columns and data types',
        extension: 'xlsx',
      },
      {
        formatId: 'pdf',
        label: 'PDF report',
        description: 'Produces a presentation-ready document',
        extension: 'pdf',
      },
    ];

    const handleCustomExport = (event: CustomEvent<{ format: string }>) => {
      event.preventDefault();
      const button = event.currentTarget as LyraExportButton;
      const output = button.parentElement?.querySelector('output');
      button.loading = true;
      if (output) output.textContent = `Generating ${event.detail.format.toUpperCase()}…`;
      window.setTimeout(() => {
        button.loading = false;
        if (output) output.textContent = `${event.detail.format.toUpperCase()} export handled by the application.`;
      }, 900);
    };

    return html`
      <div>
        <lr-export-button
          open
          label="Download report"
          .formats=${formats}
          @lr-export-request=${handleCustomExport}
        ></lr-export-button>
        <output aria-live="polite">Custom formats emit an event for the application to handle.</output>
      </div>
    `;
  },
};

export const Loading: Story = {
  render: () => html`
    <lr-export-button
      loading
      label="Preparing export"
      .rows=${rows}
      .columns=${columns}
      .formats=${['csv', 'json']}
    ></lr-export-button>
  `,
};

export const NarrowLongContent: Story = {
  render: () => html`
    <div style="inline-size: 20rem; max-inline-size: 100%;">
      <lr-export-button
        open
        aria-label="Download the complete quarterly performance report"
        .formats=${[
          {
            formatId: 'spreadsheet',
            label: 'Spreadsheet with all regional performance metrics',
            description: 'Includes every measured category and the complete reporting history',
          },
          { formatId: 'json', label: 'Machine-readable JSON data' },
        ]}
      ></lr-export-button>
    </div>
  `,
};

export const PlainToolbarTriggers: Story = {
  render: () => html`
    <div style="display: flex; align-items: center; gap: var(--lr-space-s)">
      <lr-export-button appearance="plain" .rows=${rows}>
        <svg slot="icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" focusable="false">
          <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"></path>
        </svg>
      </lr-export-button>
      <lr-export-button
        appearance="plain"
        icon-only
        aria-label="Download data"
        .formats=${['csv', 'json']}
        .rows=${rows}
      ></lr-export-button>
    </div>
  `,
};
