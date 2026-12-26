import { html } from 'lit';
import { createRef, ref } from 'lit/directives/ref.js';
import type { Meta, StoryObj } from '@storybook/web-components';
import type { AgentRun, ChatMessage } from '../../../ai/types.js';
import type { ToolTimelineApprovalDetail, ToolTimelineEntry } from '../../agent-tools/tool-timeline/tool-timeline.class.js';
import type { LyraAgentWorkspace } from './agent-workspace.class.js';
import '../../lr-agent-workspace.js';
import '../../lr-button.js';

const messages: ChatMessage[] = [
  { id: 'm-1', role: 'user', text: 'What changed in the latest release?' },
  { id: 'm-2', role: 'assistant', text: 'I found the relevant release notes and summarized the changes.' },
];

const narrowLongContent = 'LocalizedAgentWorkspaceContentWithoutNaturalBreaks'.repeat(4);
const narrowLongMessages: ChatMessage[] = [
  { id: 'narrow-long', role: 'assistant', text: narrowLongContent },
];

const structuredMessages: ChatMessage[] = [
  {
    id: 'm-structured',
    role: 'assistant',
    text: 'This legacy text is superseded by the ordered parts below.',
    parts: [
      { id: 'reasoning', type: 'reasoning', text: 'Checking the release notes', state: 'complete' },
      { id: 'answer', type: 'text', text: 'The structured answer appears after the reasoning step.', state: 'complete' },
    ],
    metadata: { model: 'lyra-reasoner', source: 'release-notes' },
  },
];

const run: AgentRun = {
  id: 'run-1',
  status: { kind: 'collecting', message: 'Collecting context' },
  model: 'lyra-reasoner',
  startedAt: Date.now() - 12_000,
  steps: [
    { id: 'retrieve', kind: 'retrieval', label: 'Retrieve release notes', status: { kind: 'done' } },
    { id: 'summarize', kind: 'generation', label: 'Summarize changes', status: { kind: 'running' } },
  ],
};

const meta: Meta = {
  title: 'AI/Agent Workspace',
  component: 'lr-agent-workspace',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Message ids are unique nonempty occurrence identities and normalize first-wins before the bounded transcript window.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`
    <div style="height: 720px; padding: var(--lr-space-m);">
      <lr-agent-workspace
        label="Release assistant"
        .messages=${messages}
        .run=${run}
        .metrics=${[
          { id: 'input-tokens', label: 'Input tokens', value: 1_240 },
          { id: 'output-tokens', label: 'Output tokens', value: 286 },
        ]}
        .tools=${[{ id: 'tool-1', name: 'release-search', args: { version: 'latest' }, status: 'success' }]}
        .retrievalChunks=${[
          { id: 'chunk-1', text: 'Release notes passage', score: 0.94, source: { id: 'doc-1', name: 'CHANGELOG.md' } },
        ]}
        .groundingAssessment=${{ supportedClaims: 3, unsupportedClaims: 0, coverage: 1, confidence: 0.96 }}
      ></lr-agent-workspace>
    </div>
  `,
};

/** A nonempty `parts` array takes precedence over the legacy `text` shortcut. */
export const StructuredParts: Story = {
  render: () => html`
    <div style="height: 480px; padding: var(--lr-space-m);">
      <lr-agent-workspace label="Structured response" .messages=${structuredMessages}></lr-agent-workspace>
    </div>
  `,
};

/** Public retrieval, context-budget, and built-in composer state forwarded to their child surfaces. */
export const ControlledChildState: Story = {
  render: () => html`
    <div style="height: 640px; padding: var(--lr-space-m);">
      <lr-agent-workspace
        label="Controlled assistant state"
        .messages=${messages}
        .retrievalChunks=${[
          { id: 'chunk-1', text: 'Release notes passage', score: 0.94, source: { id: 'doc-1', name: 'CHANGELOG.md' } },
        ]}
        .retrievalLoading=${true}
        .retrievalHasMore=${true}
        .contextSegments=${[
          { id: 'context-1', label: 'Release notes', text: 'Selected context', tokens: 1_240 },
        ]}
        .contextTotal=${16_384}
        .composerStatus=${'streaming'}
        .composerValue=${'Review the collected context'}
        .composerMinRows=${3}
        .composerMaxRows=${6}
        .composerSubmitDisabled=${true}
        .composerWithoutStop=${true}
        .composerSpellcheck=${false}
        .composerWrap=${'hard'}
      ></lr-agent-workspace>
    </div>
  `,
};

export const NarrowAllocation: Story = {
  render: () => html`
    <div style="inline-size: 360px; height: 640px;">
      <lr-agent-workspace label="Narrow assistant" .messages=${messages} .run=${run}></lr-agent-workspace>
    </div>
  `,
};

/** 320px allocation with long localized chrome, an action, unbroken transcript content, and the built-in composer. */
export const NarrowLongContent: Story = {
  name: 'Narrow long content (320px)',
  render: () => html`
    <div style="inline-size:320px; max-inline-size:100%; block-size:640px;">
      <lr-agent-workspace
        .messages=${narrowLongMessages}
        .strings=${{
          agentWorkspaceLabel: narrowLongContent,
          composerPlaceholder: narrowLongContent,
        }}
      >
        <lr-button slot="header-actions" size="s" variant="neutral">${narrowLongContent}</lr-button>
      </lr-agent-workspace>
    </div>
  `,
};

export const CustomSlots: Story = {
  render: () => html`
    <div style="height: 560px;">
      <lr-agent-workspace .messages=${messages} .run=${run}>
        <div slot="header-actions">
          <lr-button size="s" variant="neutral">Export</lr-button>
        </div>
        <div slot="details" style="padding: var(--lr-space-m);">Application-specific run inspector</div>
        <div slot="composer">Application-specific composer</div>
      </lr-agent-workspace>
    </div>
  `,
};

/** The first persistence attempt fails and keeps the edited approval open for a retry. */
export const DeferredToolApproval: Story = {
  render: () => {
    const workspaceRef = createRef<LyraAgentWorkspace>();
    const entry: ToolTimelineEntry = {
      id: 'tool-approval', name: 'save_draft', args: { path: '/draft' },
      status: 'pending', needsApproval: true,
    };
    let rejectNext = true;
    const decide = (event: CustomEvent<ToolTimelineApprovalDetail>) => {
      event.preventDefault();
      window.setTimeout(async () => {
        const workspace = workspaceRef.value;
        if (!workspace) return;
        if (rejectNext) {
          rejectNext = false;
          workspace.revertPendingApproval();
          return;
        }
        workspace.tools = [{ ...entry, approved: event.detail.approved,
          status: event.detail.approved ? 'success' : 'denied' }];
        await workspace.updateComplete;
        workspace.finalizePendingApproval();
      }, 500);
    };
    return html`<div style="height: 560px; padding: var(--lr-space-m);">
      <p>The first decision fails to save. Retry it to complete.</p>
      <lr-agent-workspace
        ${ref(workspaceRef)}
        label="Deferred tool approval"
        .tools=${[entry]}
        @lr-approval-decision-request=${decide}
      ></lr-agent-workspace>
    </div>`;
  },
};

export const ProgressiveMarkdown: Story = {
  render: () => html`<lr-agent-workspace
    .messages=${[{ id: 'progressive-message', role: 'assistant', parts: [
      { id: 'progressive-text', type: 'text', state: 'streaming', text: '# Answer\n\nA **settled paragraph**.\n\nThe response continues' },
    ] }]}></lr-agent-workspace>`,
};

export const RetainedTranscript: Story = {
  parameters: { docs: { description: { story: 'Large append-ordered inputs retain their latest tail. The parent notice reports original admission loss even when named slots replace all fallback content.' } } },
  render: () => html`<lr-agent-workspace style="block-size:24rem" without-composer
    .messages=${Array.from({ length: 12000 }, (_, i) => ({ id: `m${i}`, role: 'assistant', text: `Message ${i}` }))}>
    <div slot="messages">A host-owned virtual transcript replaces the built-in message preview.</div>
    <div slot="details">Host-owned details replace the built-in detail components.</div>
  </lr-agent-workspace>`,
};

export const EmbeddedReview: Story = {
  render: () => html`<lr-agent-workspace label="Conversation review" heading-level="4" composer-disabled
    style="--lr-agent-workspace-radius: var(--lr-radius); --lr-agent-workspace-padding: var(--lr-space-s)">
  </lr-agent-workspace>`,
};

export const ReadOnlyRunDetails: Story = {
  render: () => html`<lr-agent-workspace
    label="Run history" run-without-retry run-without-cancel .messages=${messages}
    .run=${{ ...run, status: { kind: 'error' } }}
    .metrics=${[{ id: 'tokens', label: 'Input tokens', value: 12345 },
      { id: 'cached', label: 'Cache hits', value: 0.625, format: { style: 'percent' } }]}
  ></lr-agent-workspace>`,
};

const imageMessages: ChatMessage[] = [
  { id: 'chart', role: 'assistant', text: 'Revenue by month: ![bar chart, highest in June](data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%2290%22%20height=%2230%22%3E%3Crect%20width=%2290%22%20height=%2230%22%20fill=%22teal%22/%3E%3C/svg%3E)' },
];

/** Images in messages show as their alternative text by default; `without-images="false"` loads them. */
export const TrustedImages: Story = {
  render: () => html`<div style="display: grid; gap: var(--lr-space-m);">
    <lr-agent-workspace label="Default" without-composer .messages=${imageMessages}></lr-agent-workspace>
    <lr-agent-workspace label="Trusted messages" without-composer without-images="false" .messages=${imageMessages}></lr-agent-workspace>
  </div>`,
};
