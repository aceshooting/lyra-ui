import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-org-chart.js';
import type { LyraOrgChartDottedLink, LyraOrgChartNode, LyraOrgChartRenderContext } from './org-chart.class.js';

const meta: Meta = {
  title: 'Data Display/Org Chart',
  component: 'lr-org-chart',
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

const ORG_NODES: LyraOrgChartNode[] = [
  {
    id: 'ceo',
    name: 'Ava Chen',
    title: 'Chief Executive Officer',
    department: 'Executive',
    status: 'active',
    badge: 'HQ',
    children: [
      {
        id: 'cos',
        name: 'Sam Rivera',
        title: 'Chief of Staff',
        department: 'Executive',
        role: 'assistant',
        status: 'active',
      },
      {
        id: 'vp-eng',
        name: 'Nadia Okafor',
        title: 'VP Engineering',
        department: 'Engineering',
        status: 'active',
        children: [
          {
            id: 'em-core',
            name: 'Liam Patel',
            title: 'Engineering Manager',
            department: 'Platform',
            status: 'busy',
            children: [
              { id: 'ic-1', name: 'Mina Park', title: 'Staff Engineer', department: 'Platform', status: 'active' },
              { id: 'ic-2', name: 'Open Role', title: 'Senior Engineer', department: 'Platform', status: 'open' },
            ],
          },
          {
            id: 'em-ui',
            name: 'Chloe Moreau',
            title: 'Design Systems Lead',
            department: 'UI Engineering',
            status: 'active',
            secondaryManagerIds: ['vp-design'],
          },
        ],
      },
      {
        id: 'vp-design',
        name: 'Devon Brooks',
        title: 'VP Design',
        department: 'Design',
        status: 'away',
        children: [
          { id: 'des-1', name: 'Farah Mansour', title: 'Principal Designer', department: 'Design', status: 'active' },
        ],
      },
    ],
  },
];

const DOTTED_LINKS: LyraOrgChartDottedLink[] = [
  { from: 'vp-eng', to: 'des-1', label: 'Architecture guild' },
];

/** Vertical top-down org chart with an assistant shoulder node, dotted-line links, and minimap. */
export const Default: Story = {
  render: () => html`
    <lr-org-chart
      with-minimap
      selected-key="vp-eng"
      .nodes=${ORG_NODES}
      .dottedLinks=${DOTTED_LINKS}
    ></lr-org-chart>
  `,
};

/** Horizontal left-to-right reporting layout. */
export const Horizontal: Story = {
  render: () => html`
    <lr-org-chart
      orientation="horizontal"
      with-minimap
      .nodes=${ORG_NODES}
      .dottedLinks=${DOTTED_LINKS}
    ></lr-org-chart>
  `,
};

/** Custom card body via `renderNode` while keeping built-in branch toggles and keyboard navigation. */
export const CustomRenderNode: Story = {
  render: () => {
    const renderNode = (node: LyraOrgChartNode, ctx: LyraOrgChartRenderContext) => html`
      <div>
        <strong>${node.name}</strong>
        <div>${node.title ?? ''} · L${ctx.depth + 1}</div>
      </div>
    `;
    return html`<lr-org-chart .nodes=${ORG_NODES} .renderNode=${renderNode}></lr-org-chart>`;
  },
};

/** Pre-populated search filter highlighting matching nodes and dimming non-matches. */
export const SearchHighlight: Story = {
  render: () => html`
    <lr-org-chart query="Design" .nodes=${ORG_NODES}></lr-org-chart>
  `,
};

/** Right-to-left horizontal layout mirroring root placement, connectors, and arrow navigation. */
export const RightToLeft: Story = {
  render: () => html`
    <div dir="rtl" lang="ar">
      <lr-org-chart orientation="horizontal" with-minimap .nodes=${ORG_NODES}></lr-org-chart>
    </div>
  `,
};

/** Narrow 320px container allocation with responsive toolbar wrapping and compact viewport. */
export const Narrow: Story = {
  render: () => html`
    <div style="inline-size: 320px">
      <lr-org-chart .nodes=${ORG_NODES}></lr-org-chart>
    </div>
  `,
};

/** Empty state with a custom empty slot. */
export const Empty: Story = {
  render: () => html`
    <lr-org-chart><span slot="empty">Assign people to build an organization chart.</span></lr-org-chart>
  `,
};
