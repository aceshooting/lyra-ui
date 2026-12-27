import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '../../lr-xml-viewer.js';
import type { LyraXmlViewer, XmlViewerTreeSource } from '../../lr-xml-viewer.js';
import { storyColor } from '../../../../../../.storybook/theme-contract.js';

const meta: Meta = { title: 'DocumentViewer/XmlViewer', component: 'lr-xml-viewer', tags: ['autodocs'] };
export default meta;
type Story = StoryObj;

const FEED = `<?xml version="1.0"?>
<rss version="2.0"><channel><title>Agent updates</title>
<item><title>Release 3.7</title><link href="https://example.test/3.7">Details</link></item>
</channel></rss>`;

export const Default: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Inline `xml` owns the document by presence. Read `source` for the current `{ kind: "inline", value }` snapshot; clearing `xml` returns authority to `src`.',
      },
    },
  },
  render: () => html`<lr-xml-viewer
    name="feed.rss"
    .xml=${FEED}
    copyable
    @lr-copy=${(event: CustomEvent) => console.info('XML copied', event.detail)}
    @lr-copy-error=${(event: CustomEvent) => console.warn('XML copy failed', event.detail)}
  ></lr-xml-viewer>`,
};

export const ExpandDepth: Story = {
  render: () => html`<lr-xml-viewer name="feed.rss" .xml=${FEED} expand-depth="2"></lr-xml-viewer>`,
};

/** Only the rows near the viewport are mounted while the page scrolls. */
export const PageWindowing: Story = {
  render: () => html`<lr-xml-viewer
    with-windowing
    name="records.xml"
    .xml=${`<records>${Array.from({ length: 1000 }, (_, id) => `<record id="${id}">Record ${id}</record>`).join('')}</records>`}
  ></lr-xml-viewer>`,
};

export const RenderLimit: Story = {
  render: () => html`<lr-xml-viewer name="large.xml" .xml=${`<root>${'<item/>'.repeat(5_005)}</root>`}></lr-xml-viewer>`,
};

export const RightToLeftCollapsed: Story = {
  render: () => html`<div dir="rtl">
    <lr-xml-viewer name="feed.rss" .xml=${FEED} expand-depth="1"></lr-xml-viewer>
  </div>`,
};

export const Narrow320: Story = {
  render: () => html`<div style="max-inline-size:320px"><lr-xml-viewer name="feed.rss" .xml=${FEED}></lr-xml-viewer></div>`,
};

export const ThemedActiveMatch: Story = {
  name: 'Themed active search match (cssprop)',
  parameters: {
    docs: {
      description: {
        story:
          '`--lr-xml-viewer-active-match-color` recolors the outline on the *current* search match only — the dashed outline on the remaining matches keeps `--lr-color-warning`, which is exactly the distinction hijacking that token could not express. Set it on the element or any ancestor; it is not declared on `:host`, so an ancestor value is never shadowed. Call `search()` on the element to light it up.',
      },
    },
  },
  render: () => html`
    <lr-xml-viewer
      style="--lr-xml-viewer-active-match-color: ${storyColor('brand')};"
      name="feed.rss"
      .xml=${FEED}
    ></lr-xml-viewer>
  `,
};

export const Highlights: Story = {
  name: 'Host-supplied highlights',
  parameters: {
    docs: {
      description: {
        story:
          'Resolved `node-path` entries tint their rows and add focusable `highlight-action` buttons. Painting retains at most 100 entries from a 1,000-entry candidate window; `activeHighlightId` is retained from anywhere in the bounded host snapshot and painted first. Retune tones through `--lr-xml-viewer-highlight-<tone>-bg`, and the active outline through `--lr-xml-viewer-highlight-active-outline`.',
      },
    },
  },
  render: () => html`
    <lr-xml-viewer
      name="feed.rss"
      .xml=${FEED}
      active-highlight-id="channel"
      .highlights=${[
        { id: 'channel', anchor: { kind: 'node-path', path: [0] }, tone: 'success', label: 'Channel' },
        { id: 'item', anchor: { kind: 'node-path', path: [0, 1] }, tone: 'warning' },
      ]}
    ></lr-xml-viewer>
  `,
};

export const AttributeAnchor: Story = {
  name: 'Attribute-addressing node-path anchor',
  parameters: {
    docs: {
      description: {
        story:
          "A `node-path` whose trailing segment is `'@attrName'` resolves to one specific attribute of the addressed element, and that one `attribute` pair is outlined with `--lr-xml-viewer-active-attribute-color` — so a citation pointing at a single attribute value of a multi-attribute element stays identifiable in the rendered tree.",
      },
    },
  },
  render: () => html`
    <lr-xml-viewer
      name="feed.rss"
      .xml=${FEED}
      .anchor=${{ kind: 'node-path', path: [0, 1, 1, '@href'] }}
    ></lr-xml-viewer>
  `,
};


export const SearchCollapsedBranches: Story = {
  parameters: { docs: { description: { story: 'Collapse a branch or the root, then use search, next, or previous. Imperative navigation reopens the selected match and its ancestors; subsequent manual collapse still works.' } } },
  render: () => html`<section style="max-inline-size: 32rem">
    ${(['search', 'searchNext', 'searchPrevious'] as const).map((method) => html`
      <button @click=${(event: Event) => {
        const viewer = (event.currentTarget as HTMLElement).parentElement!.querySelector<LyraXmlViewer>('lr-xml-viewer')!;
        if (method === 'search') void viewer.search('needle');
        else void viewer[method]();
      }}>${method}</button>
    `)}
    <lr-xml-viewer max-height="12rem" expand-depth="1"
      .xml=${'<root><first><entry>needle one</entry></first><second><entry>needle two</entry></second></root>'}
    ></lr-xml-viewer>
  </section>`,
};

/** `--lr-xml-viewer-tag-color` retints every rendered element tag name, independent of the
 *  active-attribute outline (`--lr-xml-viewer-active-attribute-color`). */
export const RetintedTagColor: Story = {
  render: () => html`
    <lr-xml-viewer
      name="feed.rss"
      .xml=${FEED}
      style="--lr-xml-viewer-tag-color: var(--lr-color-success);"
    ></lr-xml-viewer>
  `,
};

export const ConfiguredLimits: Story = {
  render: () => html`<lr-xml-viewer max-nodes="100000" max-rows="10000" max-bytes="52428800" expand-depth="1" .xml=${FEED}></lr-xml-viewer>`,
};

function millionInspectionSource(deep = false): XmlViewerTreeSource {
  const count = 1_000_000;
  const indexOf = (key: string | number) => {
    const text = String(key);
    if (!/^n\d+$/.test(text)) return -1;
    const index = Number(text.slice(1));
    return Number.isSafeInteger(index) && index >= 0 && index < count ? index : -1;
  };
  return {
    revision: 1,
    async project(request) {
      const focusIndex = request.action.type === 'reveal' ? indexOf(request.action.key) : -1;
      let closed = deep && request.state !== null ? Number(request.state) : -1;
      if (request.action.type === 'reset' || focusIndex >= 0) closed = -1;
      if (deep && request.action.type === 'toggle') closed = request.action.expanded ? -1 : indexOf(request.action.key);
      const visible = closed < 0 ? count : closed + 1;
      return { state: String(closed), total: count, rows: { count: visible,
        keyAt: (index: number) => `n${index}`, indexOfKey: (key: string | number) => { const index = indexOf(key); return index < visible ? index : -1; },
        itemAt: (index: number) => ({ key: `n${index}`,
          value: { name: deep ? 'child' : String(index), path: `n${index}`, kind: 'element' as const,
            value: String(index) },
          parentKey: deep && index > 0 ? `n${index - 1}` : null,
          level: deep ? index + 1 : 1, position: deep ? 1 : index + 1, setSize: deep ? 1 : count,
          childCount: deep && index < count - 1 ? 1 : 0, expanded: deep && index !== closed, selected: false,
        }),
      }, ...(focusIndex >= 0 ? { focusIndex } : {}) };
    },
    async search(request) {
      const index = /^\d+$/.test(request.query) ? Number(request.query) : -1;
      const hits = Number.isSafeInteger(index) && index >= 0 && index < count ? [{ key: `n${index}` }] : [];
      return { hits, total: hits.length, exhaustive: true };
    },
    async copy(request) {
      const index = request.key === null ? 0 : indexOf(request.key);
      if (index < 0) throw new RangeError('Unknown node');
      let text: string;
      if (deep) text = '<child>'.repeat(count - index - 1) + String(count - 1) + '</child>'.repeat(count - index - 1);
      else if (request.scope === 'document') {
        text = '<root>';
        for (let current = 0; current < count; current++) text += `<n>${current}</n>`;
        text += '</root>';
      } else text = `<n>${index}</n>`;
      if (text.length > request.maxBytes) throw new RangeError('Complete copy exceeds its budget');
      return text;
    },
  };
}

export const MillionNodeSource: Story = {
  parameters: { docs: { description: { story: 'A complete million-node indexed provider. Search a numeric node value globally; Search reveals its first exact compact key. Copy requests complete provider text, never the mounted window.' } } },
  render: () => {
    const provider = millionInspectionSource();
    return html`<div style="max-width: 32rem">
      <lr-xml-viewer .treeSource=${provider} copyable max-height="20rem" aria-label="Million XML nodes"></lr-xml-viewer>
      <button @click=${(event: Event) => void (event.currentTarget as HTMLElement).parentElement!.querySelector<LyraXmlViewer>('lr-xml-viewer')!.revealSourceKey('n999999')}>Final node</button>
      <button @click=${async (event: Event) => {
        const viewer = (event.currentTarget as HTMLElement).parentElement!.querySelector<LyraXmlViewer>('lr-xml-viewer')!;
        await viewer.search('999999');
      }}>Search final node</button>
    </div>`;
  },
};

export const MillionDeepSource: Story = {
  parameters: { docs: { description: { story: 'One million expanded logical levels use compact n-index keys. Logical aria-level remains exact while visual indentation is bounded; revealSourceKey does not build an ancestor-path array. Legacy node-path anchors apply only to providers using JSON.stringify(path) keys; these compact keys use revealSourceKey instead.' } } },
  render: () => html`<div style="max-width: 320px"><lr-xml-viewer .treeSource=${millionInspectionSource(true)} max-height="16rem" aria-label="Deep XML hierarchy"></lr-xml-viewer>
    <button @click=${(event: Event) => void (event.currentTarget as HTMLElement).parentElement!.querySelector<LyraXmlViewer>('lr-xml-viewer')!.revealSourceKey('n999999')}>Deepest node</button></div>`,
};

export const AttributeLimit: Story = {
  name: 'Attribute limit (first 256 per element)',
  parameters: {
    docs: {
      description: {
        story: 'Each element row renders at most 256 attributes; `[part="attribute-more"]` shows a `+N` count for the rest.',
      },
    },
  },
  render: () => html`<lr-xml-viewer
    name="wide.xml"
    .xml=${`<record ${Array.from({ length: 264 }, (_, index) => `field${index + 1}="${index + 1}"`).join(' ')}><child/></record>`}
  ></lr-xml-viewer>`,
};
