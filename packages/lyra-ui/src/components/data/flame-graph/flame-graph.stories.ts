import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { LyraFlameNode } from './flame-graph.class.js';
import '../../lr-flame-graph.js';

const CPU_PROFILE: LyraFlameNode = {
  id: 'root',
  name: 'handleRequest',
  value: 120,
  baselineValue: 100,
  category: 'http',
  children: [
    {
      id: 'auth',
      name: 'verifyJwt',
      value: 18,
      baselineValue: 20,
      category: 'auth',
      children: [
        { id: 'crypto', name: 'ecdsaVerify', value: 14, baselineValue: 16, category: 'crypto' },
      ],
    },
    {
      id: 'query',
      name: 'loadWorkspace',
      value: 68,
      baselineValue: 48,
      category: 'db',
      detail: 'PostgreSQL primary pool',
      children: [
        { id: 'sql-plan', name: 'planQuery', value: 16, baselineValue: 14, category: 'db' },
        {
          id: 'sql-exec',
          name: 'executeQuery',
          value: 46,
          baselineValue: 28,
          category: 'db',
          children: [
            { id: 'index-scan', name: 'btreeIndexScan', value: 30, baselineValue: 18, category: 'db' },
            { id: 'row-decode', name: 'decodeRows', value: 12, baselineValue: 10, category: 'decode' },
          ],
        },
      ],
    },
    {
      id: 'render',
      name: 'serializeJson',
      value: 28,
      baselineValue: 30,
      category: 'encode',
    },
  ],
};

const AGENT_TRACE: LyraFlameNode = {
  id: 'agent-run',
  name: 'researchAgent',
  value: 18400,
  category: 'agent',
  detail: 'Total prompt + completion tokens',
  children: [
    {
      id: 'planner',
      name: 'planSubtasks',
      value: 4200,
      category: 'llm',
    },
    {
      id: 'retrieval',
      name: 'retrieveEvidence',
      value: 8600,
      category: 'retrieval',
      children: [
        { id: 'embed', name: 'embedQuery', value: 1100, category: 'embedding' },
        { id: 'rerank', name: 'crossEncoderRerank', value: 4900, category: 'rerank' },
        { id: 'cite', name: 'extractCitations', value: 2200, category: 'llm' },
      ],
    },
    {
      id: 'synthesis',
      name: 'synthesizeReport',
      value: 5200,
      category: 'llm',
    },
  ],
};

const meta: Meta = {
  title: 'Data Display/Flame Graph',
  component: 'lr-flame-graph',
  tags: ['autodocs'],
};

export default meta;

export const Default: StoryObj = {
  render: () => html`
    <lr-flame-graph
      label="HTTP request latency"
      unit="ms"
      .data=${CPU_PROFILE}
    ></lr-flame-graph>
  `,
};

export const AgentTokenTrace: StoryObj = {
  render: () => html`
    <lr-flame-graph
      label="Agent token breakdown"
      unit="tokens"
      .data=${AGENT_TRACE}
    ></lr-flame-graph>
  `,
};

export const IcicleMode: StoryObj = {
  render: () => html`
    <lr-flame-graph
      label="Top-down icicle profile"
      mode="icicle"
      unit="ms"
      .data=${CPU_PROFILE}
    ></lr-flame-graph>
  `,
};

export const DifferentialRegression: StoryObj = {
  render: () => html`
    <lr-flame-graph
      label="Latency regression diff"
      unit="ms"
      differential
      .data=${CPU_PROFILE}
    ></lr-flame-graph>
  `,
};

export const SearchHighlight: StoryObj = {
  render: () => html`
    <lr-flame-graph
      label="Filtered database frames"
      unit="ms"
      search="db"
      .data=${CPU_PROFILE}
    ></lr-flame-graph>
  `,
};

export const WithSummaryTable: StoryObj = {
  render: () => html`
    <lr-flame-graph
      label="Flame graph with accessible table"
      unit="ms"
      with-data-table
      differential
      .data=${CPU_PROFILE}
    ></lr-flame-graph>
  `,
};
