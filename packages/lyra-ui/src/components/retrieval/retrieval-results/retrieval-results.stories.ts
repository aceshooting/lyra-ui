import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '../../lr-retrieval-results.js';
import type { RetrievalChunk } from '../../../ai/types.js';
import { storyColor } from '../../../../../../.storybook/theme-contract.js';

const meta: Meta = {
  title: 'Retrieval Results',
  component: 'lr-retrieval-results',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A ranked retrieval surface that canonicalizes chunk identity before every derived path and politely announces later settled zero-result transitions without replaying initial or reconnect content.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

const chunks: RetrievalChunk[] = [
  {
    id: 'c1',
    text: 'Radium and polonium were both discovered by Marie and Pierre Curie in 1898, while studying the mineral pitchblende.',
    score: 0.92,
    source: { id: 's1', name: 'curie-bio.pdf' },
    metadata: { author: 'M. Curie', section: 'Discoveries' },
  },
  {
    id: 'c2',
    text: 'Marie Curie won the Nobel Prize in Physics in 1903 and Chemistry in 1911.',
    score: 0.6,
    source: { id: 's1', name: 'curie-bio.pdf' },
  },
  {
    id: 'c3',
    text: 'Unrelated background text about the periodic table of elements.',
    score: 0.2,
    source: { id: 's2', name: 'chemistry-101.pdf' },
  },
];

export const Default: Story = {
  render: () =>
    html`<lr-retrieval-results
      active-chunk-id="c2"
      .chunks=${chunks}
      @lr-selection-change=${(e: CustomEvent) => console.log('lr-selection-change', e.detail)}
      @lr-chunk-open=${(e: CustomEvent) => console.log('lr-chunk-open', e.detail)}
    ></lr-retrieval-results>`,
};

export const Compact: Story = {
  render: () => html`<lr-retrieval-results presentation="compact" .chunks=${chunks}></lr-retrieval-results>`,
};

export const GroupedBySource: Story = {
  render: () => html`<lr-retrieval-results grouping="source" .chunks=${chunks}></lr-retrieval-results>`,
};

/**
 * `grouping="custom"` buckets rows under whatever key `groupBy` returns — a relevance tier here —
 * with `groupLabel` rendering the header and `groupOrder` pinning the sequence. The built-in
 * identity/sort/virtualization pipeline is unchanged; only the bucketing key is host-supplied.
 */
export const GroupedByRelevanceTier: Story = {
  render: () => html`
    <lr-retrieval-results
      grouping="custom"
      .chunks=${chunks}
      .groupBy=${(chunk: RetrievalChunk) => (chunk.score >= 0.75 ? 'high' : chunk.score >= 0.4 ? 'medium' : 'low')}
      .groupLabel=${(id: string, grouped: RetrievalChunk[]) => `${id} relevance (${grouped.length})`}
      .groupOrder=${['high', 'medium', 'low']}
    ></lr-retrieval-results>
  `,
};

export const NotSelectable: Story = {
  render: () => html`<lr-retrieval-results without-selection .chunks=${chunks}></lr-retrieval-results>`,
};

export const Loading: Story = {
  render: () => html`<lr-retrieval-results loading></lr-retrieval-results>`,
};

export const LoadingMore: Story = {
  render: () => html`<lr-retrieval-results loading has-more .chunks=${chunks}></lr-retrieval-results>`,
};

export const HasMore: Story = {
  render: () =>
    html`<lr-retrieval-results
      has-more
      .chunks=${chunks}
      @lr-load-more=${() => console.log('lr-load-more')}
    ></lr-retrieval-results>`,
};

export const ErrorState: Story = {
  render: () => html`<lr-retrieval-results error-text="Retrieval failed. Please try again."></lr-retrieval-results>`,
};

export const Empty: Story = {
  render: () => html`<lr-retrieval-results></lr-retrieval-results>`,
};

export const Narrow: Story = {
  name: 'Narrow long content + states (320px)',
  render: () => html`
    <div style="display:grid; gap:1rem; inline-size:320px; max-inline-size:100%;">
      <lr-retrieval-results
        has-more
        .selectedChunkIds=${['long-result']}
        .chunks=${[
          {
            id: 'long-result',
            text: 'UnbrokenRetrievedEvidenceTokenThatMustWrapInsideTheNarrowResultWithoutHorizontalOverflow plus a long explanatory passage.',
            score: 0.987,
            source: {
              id: 'long-source',
              name: 'source-with-a-deliberately-long-unbroken-filename-that-must-not-overflow.pdf',
            },
            metadata: {
              'a-deliberately-long-metadata-key': 'anUnbrokenMetadataValueThatMustRemainInsideTheRow',
            },
          },
        ] satisfies RetrievalChunk[]}
      ></lr-retrieval-results>
      <lr-retrieval-results loading></lr-retrieval-results>
      <lr-retrieval-results error-text="A long retrieval error remains contained in the narrow allocation."></lr-retrieval-results>
      <lr-retrieval-results></lr-retrieval-results>
    </div>
  `,
};

export const ThemedSelectedRow: Story = {
  name: 'Themed selected row (cssprop)',
  parameters: {
    docs: {
      description: {
        story:
          '`--lr-retrieval-results-selected-border-color` recolors the inline-start marker on a selected row without hijacking library-wide `--lr-color-brand`. Set it on the element or any ancestor — it is not declared on `:host`, so an ancestor value is never shadowed. Selection is marked with a border rather than a fill by design, so recoloring it can never push the row’s own text below its contrast floor.',
      },
    },
  },
  render: () => html`
    <lr-retrieval-results
      style="--lr-retrieval-results-selected-border-color: ${storyColor('warning')};"
      .chunks=${chunks}
      .selectedChunkIds=${['c1']}
    ></lr-retrieval-results>
  `,
};

export const AnnounceOnMount: Story = {
  name: 'Announce on mount',
  parameters: {
    docs: {
      description: {
        story:
          'A results panel rendered in response to a retrieval the user just ran should carry `announce`: the state it is already presenting when it first mounts is sent to the shared light-DOM sink once — `errorText` assertively, or the localized empty-result message politely. A panel that is `loading`, or that already has chunks, announces nothing. Leave it off for a panel that is part of the page being loaded; later transitions announce either way.',
      },
    },
  },
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-m); inline-size: 520px; max-inline-size: 100%;">
      <button
        @click=${(event: Event) => {
          const host = (event.currentTarget as HTMLElement).parentElement!;
          const results = document.createElement('lr-retrieval-results');
          results.setAttribute('announce', '');
          results.setAttribute(
            'error-text',
            'The retrieval service timed out before any chunk was returned.'
          );
          host.append(results);
        }}
      >
        Show a freshly mounted failed retrieval
      </button>
      <lr-retrieval-results
        error-text="This one is part of the page and is deliberately not announced."
      ></lr-retrieval-results>
    </div>
  `,
};

export const InputLimit: Story = {
  render: () => html`<lr-retrieval-results .chunks=${Array.from({ length: 10001 }, (_, index) => ({
    id: `chunk-${index}`, text: `Result ${index + 1}`, score: 0.5,
    source: { id: 'source', name: 'Source document' },
  }))}></lr-retrieval-results>`,
};

const millionResultSource: import('./retrieval-results.class.js').RetrievalResultsSource = {
  revision: 1,
  async query({ pageNumber, pageSize, query, signal }) {
    await new Promise(resolve => setTimeout(resolve, 40));
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    return {
      total: 1_000_000,
      rows: Array.from({ length: Math.min(pageSize, 1_000_000 - (pageNumber - 1) * pageSize) }, (_, index) => {
        const order = (pageNumber - 1) * pageSize + index;
        return { key: `chunk-${order}`, order, value: { id: `chunk-${order}`, text: `Generated retrieval passage ${order}.`, score: 1 - order / 1_000_000, source: { id: 'generated', name: `Document ${order}` } } };
      }),
      groups: query.grouping === 'none' ? [] : [{ key: 'generated', label: 'Generated documents', startIndex: 0, itemCount: 1_000_000 }],
    };
  },
  async lookup(keys) {
    return keys.flatMap(key => {
      const order = /^chunk-\d+$/.test(key) ? Number(key.slice(6)) : -1;
      return Number.isSafeInteger(order) && order >= 0 && order < 1_000_000
        ? [{ key, order, value: { id: key, text: `Generated retrieval passage ${order}.`, score: 1 - order / 1_000_000, source: { id: 'generated', name: `Document ${order}` } } }] : [];
    });
  },
  async locate(key) {
    const order = /^chunk-\d+$/.test(key) ? Number(key.slice(6)) : -1;
    return Number.isSafeInteger(order) && order >= 0 && order < 1_000_000 ? order : null;
  },
};

/** The provider keeps full selection records available across independently loaded pages. */
export const MillionSource: Story = {
  render: () => html`<p>Browse one million generated passages. Selections remain available across pages.</p><lr-retrieval-results .dataSource=${millionResultSource}></lr-retrieval-results>`,
};
