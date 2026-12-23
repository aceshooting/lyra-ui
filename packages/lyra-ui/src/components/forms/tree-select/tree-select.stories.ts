import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { LyraTreeSelectNode } from './tree-select.class.js';
import '../../lr-tree-select.js';

const ORG_NODES: readonly LyraTreeSelectNode[] = [
  {
    id: 'eng',
    label: 'Engineering',
    description: 'Product & infrastructure teams',
    children: [
      {
        id: 'eng-fe',
        label: 'Frontend',
        children: [
          { id: 'eng-fe-ds', label: 'Design Systems' },
          { id: 'eng-fe-web', label: 'Web Platform' },
        ],
      },
      { id: 'eng-be', label: 'Backend' },
      { id: 'eng-sec', label: 'Security', disabled: true },
    ],
  },
  {
    id: 'ops',
    label: 'Operations',
    children: [
      { id: 'ops-it', label: 'IT Support' },
      { id: 'ops-fin', label: 'Finance' },
    ],
  },
];

const LAZY_NODES: readonly LyraTreeSelectNode[] = [
  { id: 'region-na', label: 'North America', hasChildren: true },
  { id: 'region-eu', label: 'Europe', hasChildren: true },
];

const loadRegionChildren = async (node: LyraTreeSelectNode): Promise<readonly LyraTreeSelectNode[]> => {
  await new Promise((resolve) => setTimeout(resolve, 300));
  if (node.id === 'region-na') {
    return [
      { id: 'us-east', label: 'US East' },
      { id: 'us-west', label: 'US West' },
    ];
  }
  return [
    { id: 'eu-west', label: 'EU West' },
    { id: 'eu-central', label: 'EU Central' },
  ];
};

const meta: Meta = {
  title: 'Forms & Inputs/Tree Select',
  component: 'lr-tree-select',
  tags: ['autodocs'],
};

export default meta;

export const Default: StoryObj = {
  render: () => html`
    <lr-tree-select
      label="Department"
      hint="Choose a team or org unit."
      placeholder="Select department…"
      clearable
      .nodes=${ORG_NODES}
    ></lr-tree-select>
  `,
};

export const MultipleCascade: StoryObj = {
  render: () => html`
    <lr-tree-select
      label="IAM Scopes"
      multiple
      cascade="both"
      searchable
      with-clear
      max-tag-count="2"
      placeholder="Select scopes…"
      .nodes=${ORG_NODES}
      .values=${['eng-fe-ds', 'ops-it']}
    ></lr-tree-select>
  `,
};

export const LeafOnlySearchable: StoryObj = {
  render: () => html`
    <lr-tree-select
      label="Target Team"
      leaf-only
      searchable
      placeholder="Search teams…"
      .nodes=${ORG_NODES}
    ></lr-tree-select>
  `,
};

export const LazyLoading: StoryObj = {
  render: () => html`
    <lr-tree-select
      label="Cloud Region"
      placeholder="Select region…"
      .nodes=${LAZY_NODES}
      .loadChildren=${loadRegionChildren}
    ></lr-tree-select>
  `,
};

export const AppearancesAndSizes: StoryObj = {
  render: () => html`
    <div style="display: grid; gap: 1rem; max-width: 24rem;">
      <lr-tree-select label="Outlined (s)" size="s" appearance="outlined" .nodes=${ORG_NODES}></lr-tree-select>
      <lr-tree-select label="Filled (m)" size="m" appearance="filled" .nodes=${ORG_NODES}></lr-tree-select>
      <lr-tree-select label="Filled Outlined (l)" size="l" appearance="filled-outlined" pill .nodes=${ORG_NODES}></lr-tree-select>
      <lr-tree-select label="Disabled" disabled value="eng-be" .nodes=${ORG_NODES}></lr-tree-select>
      <lr-tree-select label="Readonly" readonly value="eng-be" .nodes=${ORG_NODES}></lr-tree-select>
    </div>
  `,
};
