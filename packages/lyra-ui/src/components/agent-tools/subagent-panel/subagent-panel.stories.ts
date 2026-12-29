import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components';
import type { SubagentNavigationRun, SubagentRun } from '../../lr-subagent-panel.js';
import '../../lr-subagent-panel.js';

const meta: Meta = { title: 'Agent Tools/Subagent Panel', component: 'lr-subagent-panel' };
export default meta;
type Story = StoryObj;

const depth12Runs: SubagentRun[] = Array.from({ length: 13 }, (_, depth) => ({
  id: `depth-${depth}`,
  ...(depth > 0 ? { parentId: `depth-${depth - 1}` } : {}),
  label: `Depth ${depth}`,
  status: depth === 11 ? 'error' : depth === 12 ? 'waiting-approval' : 'done',
}));

export const NestedRuns: Story = {
  render: () => html`<lr-subagent-panel
    .runs=${[
      { id: 'research', label: 'Researcher', status: 'running', task: 'Find primary sources', progressRatio: 0.6 },
      { id: 'writer', parentId: 'research', label: 'Writer', status: 'waiting-input', task: 'Draft the response' },
      { id: 'review', label: 'Reviewer', status: 'queued', task: 'Check every claim' },
    ]}
  ></lr-subagent-panel>`,
};

const navigationRuns: readonly SubagentNavigationRun[] = [
  { id: 'report', label: 'Report preparation', detail: 'Research and review' },
  {
    id: 'research',
    parentId: 'report',
    label: 'Research',
    href: '#research-summary',
    status: 'done',
    task: 'Collect primary sources',
    detail: '12 sources',
  },
  {
    id: 'review',
    parentId: 'report',
    label: 'Review',
    href: '#review-summary',
    status: 'running',
    task: 'Verify the draft',
    progressRatio: 0.4,
  },
];

export const RunNavigation: Story = {
  render: () => html`
    <lr-subagent-panel
      label="Report runs"
      selected-run-id="report"
      .navigationRuns=${navigationRuns}
      .navigationDetailRenderer=${(run: SubagentNavigationRun) =>
        run.id === 'research' ? html`<strong>${run.detail}</strong>` : undefined}
    ></lr-subagent-panel>
    <h3 id="research-summary">Research summary</h3>
    <p>Source collection is complete.</p>
    <h3 id="review-summary">Review summary</h3>
    <p>Draft verification is in progress.</p>
  `,
};

export const Narrow320: Story = {
  name: 'Narrow (320px, long nested runs)',
  render: () => html`
    <div style="inline-size: 320px; max-inline-size: 100%;">
      <lr-subagent-panel
        selected-run-id="writer"
        .runs=${[
          {
            id: 'research',
            label: 'Primary-source research specialist',
            status: 'running',
            task: 'Find authoritative evidence for every customer-facing claim in the proposed response',
            progressRatio: 0.6,
          },
          {
            id: 'writer',
            parentId: 'research',
            label: 'Multilingual response drafting specialist',
            status: 'waiting-input',
            task: 'Draft the response after the research specialist supplies sources',
          },
          {
            id: 'review',
            parentId: 'writer',
            label: 'Compliance and factual-accuracy reviewer',
            status: 'error',
            task: 'Verify every claim and request a retry when evidence is missing',
          },
        ]}
      ></lr-subagent-panel>
    </div>
  `,
};

/** Every supported visual indentation depth, with the longest badge plus both action variants. */
export const Depth12Narrow: Story = {
  name: 'Depth 12 narrow',
  render: () => html`
    <div dir="rtl" style="inline-size: 320px; max-inline-size: 100%;">
      <lr-subagent-panel selected-run-id="depth-12" .runs=${depth12Runs}></lr-subagent-panel>
    </div>
  `,
};

const densityRuns: SubagentRun[] = [
  { id: 'research', label: 'Researcher', status: 'running', task: 'Find primary sources', progressRatio: 0.6 },
  { id: 'writer', parentId: 'research', label: 'Writer', status: 'waiting-input', task: 'Draft the response' },
];

const longLabelRuns: SubagentRun[] = [
  { id: 'research', label: 'Research primary sources for the regional market overview', status: 'running' },
  { id: 'writer', parentId: 'research', label: 'Draft the summary for the quarterly planning meeting', status: 'waiting-input' },
];

export const DensityAndChrome: Story = {
  name: 'size="s" + frame="plain"',
  render: () => html`
    <div style="display:grid; gap:1rem; max-width:32rem;">
      <lr-subagent-panel .runs=${densityRuns}></lr-subagent-panel>
      <lr-subagent-panel size="s" .runs=${densityRuns}></lr-subagent-panel>
      <div style="border:1px solid var(--lr-color-border); border-radius:var(--lr-radius); padding:0.75rem;">
        <lr-subagent-panel frame="plain" .runs=${densityRuns}></lr-subagent-panel>
      </div>
    </div>
  `,
  parameters: {
    docs: {
      description: {
        story:
          'Top to bottom: the default card, `size="s"` (tighter run-trigger padding, gap, and task/model typography with each row\'s own border intact), and `frame="plain"` nested inside a container that already draws its own border -- without `plain` the two frames would double up.',
      },
    },
  },
};

/** Long labels stay on one line in a narrow sidebar; a cut label shows its full text as a `title`. */
export const Truncate: Story = {
  render: () => html`
    <div style="display:grid; gap:1rem; inline-size:18rem; max-inline-size:100%;">
      <lr-subagent-panel truncate .runs=${longLabelRuns}></lr-subagent-panel>
      <lr-subagent-panel truncate .navigationRuns=${longLabelRuns.map((run) => ({ ...run, href: `#${run.id}` }))}></lr-subagent-panel>
    </div>
  `,
};

export const RetryAttempts: Story = {
  render: () => html`
    <div @lr-run-retry=${(event: CustomEvent<{ runId: string; attempt: number }>) => {
      const output = (event.currentTarget as HTMLElement).querySelector('output')!;
      output.textContent = `Retry ${event.detail.attempt} for ${event.detail.runId}`;
    }}>
      <lr-subagent-panel .runs=${[
        { id: 'review', label: 'Reviewer', status: 'error' },
        { id: 'research', label: 'Researcher', status: 'cancelled' },
      ]}></lr-subagent-panel>
      <output></output>
    </div>
  `,
};
