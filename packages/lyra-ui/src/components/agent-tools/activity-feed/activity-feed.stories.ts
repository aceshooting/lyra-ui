import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { createRef, ref } from 'lit/directives/ref.js';
import '../../lr-activity-feed.js';
import type { ActivityEntry, LyraActivityFeed } from './activity-feed.class.js';

const meta: Meta = {
  title: 'ActivityFeed',
  component: 'lr-activity-feed',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'An append-only streaming log of granular agent actions, collapsing to a "Completed N steps" summary once the run is over. Omit `label` to localize the visible header; any supplied string, including "Activity" or an empty string, is rendered verbatim. An empty `label` remains visibly blank, while an otherwise unnamed header and list use the localized `activityFeedLabel` semantic fallback.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

const entries: ActivityEntry[] = [
  {
    id: '1',
    text: 'Searching the web for recent changes',
    icon: '🔍',
    variant: 'brand',
  },
  { id: '2', text: 'Read src/index.ts', variant: 'neutral' },
  { id: '3', text: 'Read package.json', variant: 'neutral' },
  { id: '4', text: 'Ran the test suite', variant: 'success' },
];

export const LiveExpanded: Story = {
  name: 'Live, expanded',
  render: () =>
    html`<lr-activity-feed style="max-width: 32rem;" mode="live" expanded .entries=${entries}></lr-activity-feed>`,
};

export const DisclosureEntries: Story = {
  render: () => html`<lr-activity-feed
    style="max-width: 32rem; --lr-activity-feed-max-height: 24rem"
    mode="post-hoc"
    expanded
    .expandedEntryIds=${['agent']}
    .entries=${[
      { id: 'plan', text: 'Planned the change', kind: 'reasoning', durationMs: 4200, detail: 'The parser drops the last row.\nFix the parser before the view.' },
      { id: 'say', text: 'I will start with the parser.', kind: 'narration' },
      { id: 'read', text: 'Read parser.ts', kind: 'tool', status: 'success', durationMs: 120, detail: '214 lines' },
      {
        id: 'agent', text: 'Reviewed the tests', kind: 'subagent', status: 'running',
        children: [
          { id: 'agent-1', text: 'Read parser.test.ts', kind: 'tool', status: 'success', durationMs: 90 },
          { id: 'agent-2', text: 'Run the suite', kind: 'tool', status: 'error', detail: '1 of 48 failed' },
          { id: 'agent-3', text: 'Write the summary', kind: 'tool', status: 'incomplete' },
        ],
      },
    ] satisfies ActivityEntry[]}
  ></lr-activity-feed>`,
};

export const HeaderMethods: Story = {
  render: () => {
    const feed = createRef<LyraActivityFeed>();
    return html`
      <button type="button" @click=${() => feed.value?.focus({ preventScroll: true })}>Focus activity header</button>
      <button type="button" @click=${() => feed.value?.click()}>Toggle activity</button>
      <lr-activity-feed ${ref(feed)} mode="post-hoc" .entries=${entries}></lr-activity-feed>
    `;
  },
};

export const BlankVisibleLabel: Story = {
  name: 'Blank visible label, localized semantics',
  render: () => html`
    <lr-activity-feed
      style="max-width: 32rem;"
      expanded
      label=""
      .strings=${{ activityFeedLabel: 'Activity feed' }}
    ></lr-activity-feed>
  `,
};

export const RethemedLiveIndicator: Story = {
  name: 'Live indicator rethemed',
  render: () => html`
    <lr-activity-feed
      style="max-width: 32rem; --lr-activity-feed-live-status-color: var(--lr-color-success);"
      mode="live"
      expanded
      .entries=${entries}
    ></lr-activity-feed>
  `,
};

export const PostHocCollapsed: Story = {
  name: 'Post-hoc, collapsed (finished run)',
  render: () =>
    html`<lr-activity-feed style="max-width: 32rem;" mode="post-hoc" .entries=${entries}></lr-activity-feed>`,
};

export const WithTimestamps: Story = {
  render: () => {
    const now = Date.now();
    const withTimes: ActivityEntry[] = entries.map((entry, i) => ({
      ...entry,
      timestamp: new Date(now - (entries.length - i) * 60000),
    }));
    return html`<lr-activity-feed
      style="max-width: 32rem;"
      mode="live"
      expanded
      with-timestamps
      .entries=${withTimes}
    ></lr-activity-feed>`;
  },
};

export const VirtualizedLongRun: Story = {
  name: 'Virtualized (300 entries)',
  render: () => {
    const many: ActivityEntry[] = Array.from({ length: 300 }, (_, i) => ({
      id: `e${i}`,
      text: `Step ${i + 1} of the run`,
      variant: i % 25 === 0 ? 'brand' : 'neutral',
    }));
    return html`<lr-activity-feed style="max-width: 32rem;" mode="live" expanded .entries=${many}></lr-activity-feed>`;
  },
};

const renderRichEntryText = (entry: ActivityEntry) => html`
  <strong>${entry.text}</strong><span> · tool: search</span>
`;

export const RichEntryTextWithConsumerPartStyling: Story = {
  name: 'Rich entry text with consumer part styling',
  render: () => html`
    <div style="max-width: 32rem;">
      <style>
        lr-activity-feed::part(entry-text) {
          color: var(--lr-color-brand);
          font-style: italic;
        }
      </style>
      <lr-activity-feed
        mode="live"
        expanded
        virtualize-at="0"
        .entries=${entries.slice(0, 1)}
        .renderText=${renderRichEntryText}
      ></lr-activity-feed>
    </div>
  `,
};

const renderLinkedEntryText = (entry: ActivityEntry) => html`
  <a href="https://example.com" target="_blank" rel="noopener noreferrer">${entry.text}</a>
`;

export const RenderTextAnchorLinkColor: Story = {
  name: 'renderText anchor styling hook',
  render: () => html`
    <div style="max-width: 32rem;">
      <lr-activity-feed
        mode="live"
        expanded
        virtualize-at="0"
        style="--lr-activity-feed-entry-text-link-color: var(--lr-color-danger);"
        .entries=${entries.slice(0, 1)}
        .renderText=${renderLinkedEntryText}
      ></lr-activity-feed>
    </div>
  `,
  parameters: {
    docs: {
      description: {
        story:
          'A `renderText` callback\'s returned anchor renders inside this shadow root (or the internal `<lr-virtual-list>`\'s, once virtualized), unreachable from page CSS or `::part()`; `--lr-activity-feed-entry-text-link-color` (here retuned to the danger token) is the styling hook for it.',
      },
    },
  },
};

const dataEntries: ActivityEntry[] = [
  {
    id: 'd1',
    text: 'Read the changed file',
    data: { path: 'src/index.ts', additions: 12, deletions: 3 },
  },
];

const renderEntryTextWithSourceData = (entry: ActivityEntry) => {
  const source = entry.data as { path?: string; additions?: number; deletions?: number } | undefined;
  return html`
    <strong>${entry.text}</strong>
    ${source ? html`<span> · ${source.path} (+${source.additions}/-${source.deletions})</span>` : ''}
  `;
};

/**
 * An entry's opaque `data` is never read or rendered by the feed itself -- it is retained by
 * reference and handed back to `renderText`, so richer per-entry context (here, the diff stat
 * behind the summarized line) does not have to be re-derived by re-scanning a source array by id.
 */
export const EntryDataInRenderText: Story = {
  name: 'Entry data surfaced in renderText',
  render: () => html`
    <div style="max-width: 32rem;">
      <lr-activity-feed
        mode="live"
        expanded
        virtualize-at="0"
        .entries=${dataEntries}
        .renderText=${renderEntryTextWithSourceData}
      ></lr-activity-feed>
    </div>
  `,
};

export const LiveStreamingDemo: Story = {
  name: 'Live demo (entries streaming in, then completes)',
  render: () => {
    const steps = [
      'Reading the repository structure…',
      'Searching for related issues…',
      'Opening src/index.ts…',
      'Opening package.json…',
      'Running the test suite…',
      'Summarizing findings…',
    ];
    const feedRef = createRef<LyraActivityFeed>();
    let timer: ReturnType<typeof setTimeout> | undefined;

    function start(): void {
      const feed = feedRef.value;
      if (!feed) return;
      if (timer !== undefined) clearTimeout(timer);
      let i = 0;
      const tick = (): void => {
        if (i >= steps.length) {
          feed.mode = 'post-hoc';
          timer = undefined;
          return;
        }
        feed.entries = [...feed.entries, { id: `s${i}`, text: steps[i]! }];
        i++;
        timer = setTimeout(tick, 500);
      };
      feed.entries = [];
      feed.mode = 'live';
      feed.expanded = true;
      timer = setTimeout(tick, 500);
    }
    return html`
      <div style="display:flex; flex-direction:column; gap:0.75rem; max-width:32rem;">
        <lr-activity-feed mode="live" ${ref(feedRef)}></lr-activity-feed>
        <button
          data-start
          style="font:inherit; font-size:0.8125rem; padding:0.3rem 0.7rem; border:1px solid var(--lr-color-border); border-radius:var(--lr-radius); background:var(--lr-color-surface); cursor:pointer; align-self:flex-start;"
          @click=${start}
        >
          Start run
        </button>
      </div>
    `;
  },
};

export const DensityAndChrome: Story = {
  name: 'size="s" + frame="plain"',
  render: () => html`
    <div style="display:grid; gap:1rem; max-width:32rem;">
      <lr-activity-feed expanded .entries=${entries}></lr-activity-feed>
      <lr-activity-feed size="s" expanded .entries=${entries}></lr-activity-feed>
      <div style="border:1px solid var(--lr-color-border); border-radius:var(--lr-radius); padding:0.75rem;">
        <lr-activity-feed frame="plain" expanded .entries=${entries}></lr-activity-feed>
      </div>
    </div>
  `,
  parameters: {
    docs: {
      description: {
        story:
          'Top to bottom: the default card, `size="s"` (tighter header/entry-row spacing with chrome intact), and `frame="plain"` inside a container that already supplies the outer border. Plain keeps the feed’s internal header/body divider.',
      },
    },
  },
};

export const Narrow320: Story = {
  name: 'Narrow (320px)',
  render: () => html`
    <div style="inline-size: 320px; max-inline-size: 100%;">
      <lr-activity-feed mode="live" expanded with-timestamps .entries=${entries}></lr-activity-feed>
    </div>
  `,
};

export const RetainedTail: Story = {
  render: () => html`<lr-activity-feed .entries=${Array.from({length:10001}, (_, i) => ({id:`step-${i}`, text:`Step ${i + 1}`}))}></lr-activity-feed>`,
};
