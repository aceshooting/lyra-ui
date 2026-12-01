import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-source-card.js';
import '../../lr-source-list.js';

const meta: Meta = {
  title: 'SourceList',
  component: 'lr-source-list',
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`
    <lr-source-list label-plural="2 sources" style="max-width: 32rem;">
      <lr-source-card source-id="doc-1" heading="annual_report.pdf" page="12">
        <span slot="excerpt">Revenue grew 12% year over year, driven primarily by...</span>
        <span slot="full"
          >Revenue grew 12% year over year, driven primarily by strong performance in the cloud
          infrastructure segment, which saw a 34% increase in customer adoption across enterprise
          accounts.</span
        >
      </lr-source-card>
      <lr-source-card source-id="doc-2" heading="meeting_notes.txt">
        <span slot="excerpt">Team agreed to revisit the roadmap next quarter.</span>
      </lr-source-card>
    </lr-source-list>
  `,
};

export const ExpandedInitially: Story = {
  render: () => html`
    <lr-source-list label-plural="1 source" expanded style="max-width: 32rem;">
      <lr-source-card source-id="doc-1" heading="notes.txt">
        <span slot="excerpt">Rendered already expanded.</span>
      </lr-source-card>
    </lr-source-list>
  `,
};

export const Empty: Story = {
  render: () => html`<lr-source-list style="max-width: 32rem;"></lr-source-list>`,
};

export const FallbackLabel: Story = {
  render: () => html`
    <lr-source-list label="Source" style="max-width: 32rem;">
      <lr-source-card source-id="doc-1" heading="a.pdf">
        <span slot="excerpt">No label-plural set, so the plain label is used.</span>
      </lr-source-card>
    </lr-source-list>
  `,
};

export const Interactive: Story = {
  render: () => html`
    <div>
      <button type="button" @click=${(event: Event) => {
        const button = event.currentTarget as HTMLButtonElement;
        button.parentElement?.querySelector('lr-source-list')?.focus({ preventScroll: true });
      }}>Focus sources header</button>
      <lr-source-list
        label-plural="3 sources"
        style="max-width: 32rem;"
        @lr-toggle=${(e: Event) => {
          const log = document.getElementById('source-list-log');
          if (log) log.textContent = `lr-toggle: ${JSON.stringify((e as CustomEvent).detail)}`;
        }}
      >
        <lr-source-card source-id="doc-1" heading="annual_report.pdf" page="12">
          <span slot="excerpt">Revenue grew 12% year over year.</span>
          <span slot="full">Revenue grew 12% year over year, driven primarily by cloud adoption.</span>
        </lr-source-card>
        <lr-source-card source-id="doc-2" heading="meeting_notes.txt">
          <span slot="excerpt">Team agreed to revisit the roadmap next quarter.</span>
        </lr-source-card>
        <lr-source-card source-id="doc-3" heading="spec.pdf" page="4" href="https://example.com/spec.pdf">
          <span slot="excerpt">See section 4 for the full API contract.</span>
        </lr-source-card>
      </lr-source-list>
      <p id="source-list-log" style="font-size: 0.8125rem; color: var(--lr-color-text-quiet);">
        Toggle the header — the event fires here.
      </p>
    </div>
  `,
};

export const SlottedControlsAndSemantics: Story = {
  render: () => html`
    <lr-source-list label-plural="1 source" expanded style="max-width: 32rem;">
      <lr-source-card source-id="doc-1" heading="annual_report.pdf">
        <span slot="excerpt">A source card alongside author-owned controls and status.</span>
      </lr-source-card>
      <a href="https://example.com/">Open the source index</a>
      <div role="status">Citation processing complete.</div>
    </lr-source-list>
  `,
};

export const NarrowAllStates: Story = {
  name: 'Narrow long content + states (320px)',
  render: () => html`
    <div style="display:grid; gap:1rem; inline-size:320px; max-inline-size:100%;">
      <lr-source-list label-plural="2 sources with deliberately long labels">
        <lr-source-card
          source-id="collapsed-long"
          heading="collapsed-source-with-a-very-long-unbroken-filename-that-must-not-overflow.pdf"
        >
          <span slot="excerpt">Collapsed list state.</span>
        </lr-source-card>
      </lr-source-list>
      <lr-source-list label-plural="1 expanded source with long evidence" expanded>
        <lr-source-card
          source-id="expanded-long"
          heading="expanded-source-with-a-very-long-unbroken-filename-that-must-not-overflow.pdf"
        >
          <span slot="excerpt"
            >UnbrokenExcerptTokenThatMustWrapInsideTheNarrowSourceListWithoutHorizontalScrolling.</span
          >
          <span slot="full">Long full evidence remains reachable from the card disclosure.</span>
        </lr-source-card>
      </lr-source-list>
      <lr-source-list label="Empty source list"></lr-source-list>
    </div>
  `,
};

export const DensityAndChrome: Story = {
  name: 'size="s" + frame="plain"',
  render: () => html`
    <div style="display:grid; gap:1rem; max-width:32rem;">
      <lr-source-list label-plural="2 sources" expanded>
        <lr-source-card source-id="doc-1" heading="annual_report.pdf">
          <span slot="excerpt">Default card framing keeps this panel visually distinct.</span>
        </lr-source-card>
      </lr-source-list>
      <lr-source-list label-plural="2 sources" size="s" expanded>
        <lr-source-card size="s" source-id="doc-1" heading="annual_report.pdf">
          <span slot="excerpt">The dense size keeps the card while tightening header and list spacing.</span>
        </lr-source-card>
      </lr-source-list>
      <div style="border:1px solid var(--lr-color-border); border-radius:var(--lr-radius); padding:0.75rem;">
        <lr-source-list label-plural="1 source" frame="plain" expanded>
          <lr-source-card frame="plain" source-id="doc-1" heading="notes.txt">
            <span slot="excerpt">Plain nests in existing message chrome without a second outer frame.</span>
          </lr-source-card>
        </lr-source-list>
      </div>
    </div>
  `,
  parameters: {
    docs: {
      description: {
        story:
          'Top to bottom: the default card, `size="s"` (tighter header/list spacing with chrome intact), and `frame="plain"` inside a container that already supplies the outer border. Plain keeps the panel’s internal header/list divider.',
      },
    },
  },
};
