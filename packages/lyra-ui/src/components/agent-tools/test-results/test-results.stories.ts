import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '../../lr-test-results.js';
import { testResultDetailSlotName, type TestSuiteResult, type TestResultsSource, type TestStatus } from './test-results.class.js';

const meta: Meta = {
  title: 'Test Results',
  component: 'lr-test-results',
  parameters: {
    docs: {
      description: {
        component:
          'A bounded test-suite summary. Empty and blank suite or test IDs are omitted and later duplicates are first-wins before counts, state, slots, focus, and events.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

const mixedSuites: TestSuiteResult[] = [
  {
    id: 's1',
    name: 'math.test.ts',
    tests: [
      { id: 't1', name: 'adds numbers', status: 'passed', durationMs: 4 },
      { id: 't2', name: 'subtracts numbers', status: 'failed', durationMs: 9, message: 'expected 2 got 3' },
      { id: 't3', name: 'divides by zero', status: 'skipped' },
    ],
  },
  {
    id: 's2',
    name: 'network.test.ts',
    tests: [{ id: 't4', name: 'retries on 500', status: 'running' }],
  },
];

export const Default: Story = {
  render: () => html`<lr-test-results style="max-width:32rem" .suites=${mixedSuites}></lr-test-results>`,
};

export const MixedStatuses: Story = {
  name: 'Passed / Failed / Skipped / Running',
  parameters: {
    docs: {
      description: {
        story:
          'Every status pairs a localized word with a language-neutral decorative mark (or spinner), so translations never retain an English initial.',
      },
    },
  },
  render: () => html`<lr-test-results style="max-width:32rem" .suites=${mixedSuites}></lr-test-results>`,
};

export const LocalizedFailureDetailControl: Story = {
  name: 'Localized failure-detail control name',
  parameters: {
    docs: {
      description: {
        story:
          'The failure-detail toggle joins its suite and test names through the per-instance localized separator.',
      },
    },
  },
  render: () => html`
    <lr-test-results
      style="max-width:32rem"
      without-auto-expand-failures
      .suites=${mixedSuites}
      .strings=${{
        accessibleLabelSeparator: ' / ',
        testResultsToggleTest: 'Details: {name}',
      }}
    ></lr-test-results>
  `,
};

export const Empty: Story = {
  render: () => html`<lr-test-results></lr-test-results>`,
};

export const Narrow320: Story = {
  name: 'Narrow (320px)',
  render: () =>
    html`<div style="max-width:320px"><lr-test-results
      .suites=${[
        ...mixedSuites,
        {
          id: 'long',
          name: 'Long content',
          tests: [{ id: 'long-test', name: `test-${'identifier'.repeat(24)}`, status: 'passed' }],
        },
      ]}
    ></lr-test-results></div>`,
};

export const SuiteScopedDetails: Story = {
  name: 'Duplicate test ids with suite-scoped details',
  render: () => {
    const unitSlot = testResultDetailSlotName('unit', 'same');
    const integrationSlot = testResultDetailSlotName('integration', 'same');
    return html`
      <lr-test-results
        style="max-width:32rem"
        without-auto-expand-failures
        .suites=${[
          { id: 'unit', name: 'Unit', tests: [{ id: 'same', name: 'shared id', status: 'passed' }] },
          { id: 'integration', name: 'Integration', tests: [{ id: 'same', name: 'shared id', status: 'passed' }] },
        ]}
      >
        <p slot=${unitSlot}>Unit detail</p>
        <p slot=${integrationSlot}>Integration detail</p>
      </lr-test-results>
    `;
  },
};

export const LargeRunWithLateFailure: Story = {
  name: 'Large run with a reserved late failure',
  parameters: {
    docs: {
      description: {
        story:
          'All 1,002 normalized results contribute to the summary, while the failed final identity reserves one of the 1,000 mounted rows.',
      },
    },
  },
  render: () => html`
    <lr-test-results
      style="max-width:32rem"
      .suites=${[{
        id: 'large',
        name: 'large-run.test.ts',
        tests: [
          ...Array.from({ length: 1_001 }, (_, index) => ({
            id: `passing-${index}`,
            name: `passing test ${index + 1}`,
            status: 'passed' as const,
          })),
          { id: 'late-failure', name: 'late failure', status: 'failed' as const, message: 'Expected completion' },
        ],
      }]}
    ></lr-test-results>
  `,
};

export const RetintedActiveFilter: Story = {
  name: 'Retinted active filter toggle',
  parameters: {
    docs: {
      description: {
        story:
          '`--lr-test-results-filter-active-bg`, `-border-color`, and `-color` retint the pressed (active) status filter toggle. `::part(filter-toggle)[aria-pressed]` is invalid CSS, so without these props the active toggle could only be restyled by overriding the library-wide brand tokens. Unset, it renders exactly as before.',
      },
    },
  },
  render: () => html`
    <lr-test-results
      style="max-width:32rem;--lr-test-results-filter-active-bg: var(--lr-color-success-quiet);--lr-test-results-filter-active-border-color: var(--lr-color-success);--lr-test-results-filter-active-color: var(--lr-color-success)"
      .suites=${mixedSuites}
      .statusFilter=${['passed']}
    ></lr-test-results>
  `,
};

export const RunningIndicatorSize: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`--lr-test-results-spinner-size` controls the composed running indicator without overriding the child spinner component\'s public token globally.',
      },
    },
  },
  render: () => html`
    <lr-test-results
      style="max-width:32rem;--lr-test-results-spinner-size: 1.75rem"
      .suites=${mixedSuites}
    ></lr-test-results>
  `,
};

/** Pages are generated on demand; the host never constructs a million-element array. */
const millionSource: TestResultsSource = {
  revision: 1,
  async query({ pageNumber, pageSize, query }) {
    const statuses: TestStatus[] = ['passed', 'skipped', 'running', 'failed'];
    const offsets = statuses.map((status, index) => !query.statuses.length || query.statuses.includes(status) ? index : -1).filter(index => index >= 0);
    const total = 250_000 * offsets.length;
    return { total, summary: { total: 1_000_000, passed: 250_000, skipped: 250_000, running: 250_000, failed: 250_000 },
      rows: Array.from({ length: Math.min(pageSize, Math.max(0, total - (pageNumber - 1) * pageSize)) }, (_, offset) => {
        const position = (pageNumber - 1) * pageSize + offset;
        const index = Math.floor(position / offsets.length) * 4 + offsets[position % offsets.length]!;
        const id = `test-${index}`;
        return { key: JSON.stringify(['suite', id]), order: index, value: { suiteId: 'suite', suiteName: 'Complete run',
          test: { id, name: `Test ${index}`, status: statuses[index % 4]!, message: `Result ${index}` } } };
      }),
    };
  },
  async lookup() { return []; },
  async locate() { return null; },
};

export const MillionTestProvider: Story = {
  parameters: { docs: { description: { story: 'Browse every test through bounded provider pages and authoritative full-run counts. Legacy suites retain an O(n) canonical corpus, normalized in yielding chunks, with a 1,000-row priority window. Host-authored detail slot content remains the host’s responsibility.' } } },
  render: () => html`<lr-test-results .dataSource=${millionSource}></lr-test-results>`,
};
