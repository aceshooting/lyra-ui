import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import '../../lr-knowledge-graph-explorer.js';
import type { LyraKnowledgeGraphExplorer } from '../../lr-knowledge-graph-explorer.js';
import type { LyraGraph } from '../graph/graph.class.js';
import type { LyraGraphLegend } from '../graph-legend/graph-legend.class.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';

const nodes = [
  { id: 'a', label: 'Alpha', type: 'topic' },
  { id: 'b', label: 'Beta', type: 'topic' },
  { id: 'c', label: 'Gamma' },
];
const edges = [{ source: 'a', target: 'b', label: 'links' }];
const nodeTypes = [{ id: 'topic', label: 'Topic' }];

const part = <T extends Element>(el: LyraKnowledgeGraphExplorer, name: string): T | null =>
  el.shadowRoot!.querySelector<T>(`[part="${name}"]`);
const popover = (el: LyraKnowledgeGraphExplorer): LyraPopover => part<LyraPopover>(el, 'detail-popover')!;
const pinButton = (el: LyraKnowledgeGraphExplorer): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>('[part="detail-card"] lr-button[slot="actions"]')!;

async function openDetails(el: LyraKnowledgeGraphExplorer): Promise<void> {
  await el.updateComplete;
  await waitUntil(() => popover(el).open && part(el, 'detail-card') !== null, 'the preset selection opens its details', { timeout: 5000 });
}

describe('knowledge-graph-explorer hardening', () => {
  it('keeps the selection when a slotted overlay closes and keeps its own popover lifecycle inside', async () => {
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer
      .nodes=${nodes} .edges=${edges} selected-node-id="a"
      ><div slot="detail-actions" id="slotted"></div></lr-knowledge-graph-explorer>`);
    await openDetails(el);
    const leaked: string[] = [];
    for (const type of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide'])
      el.addEventListener(type, (event) => { if (event.composedPath()[0] === popover(el)) leaked.push(type); });
    const slotted = el.querySelector('#slotted')!;
    slotted.dispatchEvent(new CustomEvent('lr-hide', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.selectedNodeId, 'a consumer overlay closing is not a details dismissal').to.equal('a');
    expect(part(el, 'detail-card') !== null).to.equal(true);
    popover(el).open = false;
    await el.updateComplete;
    expect(el.selectedNodeId, 'the details popover closing still clears the selection').to.equal(null);
    expect(leaked).to.deep.equal([]);
  });

  it('keeps composed search-field events inside the host', async () => {
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer .nodes=${nodes}></lr-knowledge-graph-explorer>`);
    const input = part<HTMLElement>(el, 'search')!;
    const leaked: string[] = [];
    for (const type of ['lr-change-request', 'lr-clear', 'lr-input-settled', 'lr-change', 'change'])
      el.addEventListener(type, () => leaked.push(type));
    for (const type of ['lr-change-request', 'lr-clear', 'lr-input-settled', 'lr-change', 'change'])
      input.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, cancelable: true }));
    expect(leaked).to.deep.equal([]);
  });

  it('a listener writing back the same pins or hidden types resolves the request itself', async () => {
    const pins = ['b'];
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer
      .nodes=${nodes} .nodeTypes=${nodeTypes} .pinnedNodeIds=${pins} selected-node-id="a"></lr-knowledge-graph-explorer>`);
    await openDetails(el);
    const settled: string[] = [];
    el.addEventListener('lr-pin-change', () => settled.push('pin'));
    el.addEventListener('lr-hidden-types-change', () => settled.push('hidden'));
    el.addEventListener('lr-pin-change-request', () => { el.pinnedNodeIds = pins; });
    pinButton(el).click();
    await el.updateComplete;
    expect([...el.pinnedNodeIds], 'the repeated source wins over the proposal').to.deep.equal(['b']);

    const hidden: string[] = [];
    el.hiddenTypes = hidden;
    await el.updateComplete;
    el.addEventListener('lr-hidden-types-change-request', () => { el.hiddenTypes = hidden; });
    part<LyraGraphLegend>(el, 'legend')!.shadowRoot!.querySelector('button')!.click();
    await el.updateComplete;
    expect([...el.hiddenTypes]).to.deep.equal([]);
    expect(settled).to.deep.equal([]);
  });

  it('a legend listener writing back the same hidden types suppresses the legend commit', async () => {
    const legend = await fixture<LyraGraphLegend>(html`<lr-graph-legend .types=${nodeTypes}></lr-graph-legend>`);
    const hidden: string[] = [];
    legend.hiddenTypes = hidden;
    await legend.updateComplete;
    let settled = 0;
    legend.addEventListener('lr-visibility-change', () => settled++);
    legend.addEventListener('lr-visibility-change-request', () => { legend.hiddenTypes = legend.hiddenTypes; });
    legend.shadowRoot!.querySelector('button')!.click();
    await legend.updateComplete;
    expect([...legend.hiddenTypes]).to.deep.equal([]);
    expect(settled).to.equal(0);
  });

  it('does not commit a selection or pin after a request listener detaches the host', async () => {
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer
      .nodes=${nodes} selected-node-id="a"></lr-knowledge-graph-explorer>`);
    await openDetails(el);
    const parent = el.parentElement!;
    const settled: string[] = [];
    el.addEventListener('lr-pin-change', () => settled.push('pin'));
    el.addEventListener('lr-selection-change', () => settled.push('selection'));
    el.addEventListener('lr-pin-change-request', () => el.remove(), { once: true });
    pinButton(el).click();
    expect([...el.pinnedNodeIds]).to.deep.equal([]);
    parent.append(el);
    el.query = 'Beta';
    await el.updateComplete;
    el.addEventListener('lr-selection-change-request', () => el.remove(), { once: true });
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-result"] button')!.click();
    expect(el.selectedNodeId).to.equal('a');
    expect(settled).to.deep.equal([]);
  });

  it('renders through null or malformed collections, inherited detail keys and a non-string query', async () => {
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer
      .nodes=${[...nodes, { id: 'constructor', label: 'Ctor' }]} .edges=${edges}></lr-knowledge-graph-explorer>`);
    const unsafe = el as unknown as Record<string, unknown>;
    unsafe['entityDetails'] = null;
    // Hidden types make the type catalog resolve, which an empty list skips.
    el.hiddenTypes = ['topic'];
    unsafe['nodeTypes'] = [null, { id: 'topic', label: 'Topic' }];
    await el.updateComplete;
    unsafe['nodeTypes'] = null;
    unsafe['path'] = null;
    unsafe['query'] = 7;
    await el.updateComplete;
    el.selectedNodeId = 'constructor';
    await el.updateComplete;
    unsafe['query'] = { trim: null };
    await el.updateComplete;
    expect(part(el, 'base') !== null).to.equal(true);
    expect(part(el, 'path') === null).to.equal(true);
    el.entityDetails = { b: { description: 'Own detail' } };
    el.selectedNodeId = 'constructor';
    await el.updateComplete;
    // An inherited key resolves no details: the degree falls back to the live count.
    const card = part<HTMLElement & { entity: { degree?: number; description?: string } }>(el, 'detail-card');
    expect(card === null).to.equal(false);
    expect(card!.entity.description).to.equal(undefined);
    expect(card!.entity.degree).to.equal(0);
  });

  it('closes the details popover on disconnect and reopens the retained selection on reconnect', async () => {
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer
      .nodes=${nodes} selected-node-id="a"></lr-knowledge-graph-explorer>`);
    await openDetails(el);
    const parent = el.parentElement!;
    el.remove();
    expect(popover(el).open).to.equal(false);
    expect(el.selectedNodeId).to.equal('a');
    parent.append(el);
    await openDetails(el);
    expect(el.selectedNodeId).to.equal('a');
  });

  it('closes the details popover when adopted into another document', async () => {
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer
      .nodes=${nodes} selected-node-id="a"></lr-knowledge-graph-explorer>`);
    await openDetails(el);
    const other = document.implementation.createHTMLDocument('other');
    other.body.append(other.adoptNode(el));
    expect(popover(el).open).to.equal(false);
    expect(el.selectedNodeId).to.equal('a');
  });

  it('restores closed-set defaults when their attributes are removed or invalid', async () => {
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer
      .nodes=${nodes} renderer="canvas" view="list" fit-to="container" node-labels="always" highlight="hover"></lr-knowledge-graph-explorer>`);
    for (const name of ['renderer', 'view', 'fit-to', 'node-labels', 'highlight']) el.removeAttribute(name);
    await el.updateComplete;
    expect([el.renderer, el.view, el.fitTo, el.nodeLabels, el.highlight]).to.deep.equal(['svg', '2d', 'none', undefined, 'selection']);
    const graph = part<LyraGraph>(el, 'graph')!;
    expect(graph.getAttribute('renderer')).to.equal('svg');
    expect(graph.getAttribute('fit-to')).to.equal('none');
    expect(graph.hasAttribute('node-labels')).to.equal(false);
    expect(graph.view).to.equal('2d');
    for (const name of ['renderer', 'view', 'fit-to', 'node-labels', 'highlight']) el.setAttribute(name, 'bogus');
    await el.updateComplete;
    expect([el.renderer, el.view, el.fitTo, el.nodeLabels, el.highlight]).to.deep.equal(['svg', '2d', 'none', undefined, 'selection']);
    expect(graph.getAttribute('renderer')).to.equal('svg');
  });

  it('forwards .strings to every composed library child', async () => {
    const strings = { graphLegendLabel: 'Légende' };
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer
      .nodes=${nodes} .edges=${edges} .nodeTypes=${nodeTypes} .pinnedNodeIds=${['a', 'b']}
      .path=${[{ kind: 'node', node: { id: 'a', label: 'Alpha' } }]} .strings=${strings} selected-node-id="a"></lr-knowledge-graph-explorer>`);
    await openDetails(el);
    await el.updateComplete;
    const children = [...el.shadowRoot!.querySelectorAll<HTMLElement & { strings?: unknown }>('*')]
      .filter((child) => child.localName.startsWith('lr-'));
    const names = new Set(children.map((child) => child.localName));
    for (const name of ['lr-input', 'lr-graph-legend', 'lr-chip', 'lr-button', 'lr-path-strip', 'lr-graph', 'lr-popover', 'lr-entity-card', 'lr-neighbor-list'])
      expect(names.has(name), name).to.equal(true);
    // `strings` is snapshotted on assignment, so compare the forwarded override, not identity.
    const forwarded = (child: { strings?: unknown }) => (child.strings as Record<string, unknown> | undefined)?.['graphLegendLabel'];
    expect(children.filter((child) => forwarded(child) !== 'Légende').map((child) => child.localName)).to.deep.equal([]);
    expect(part<LyraGraphLegend>(el, 'legend')!.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Légende');
  });

  it('moves the search-result tab stop to a result focused by pointer or script', async () => {
    const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer
      query="a" .nodes=${nodes}></lr-knowledge-graph-explorer>`);
    const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="search-result"] button')];
    expect(buttons.length).to.equal(3);
    buttons[2]!.focus();
    await el.updateComplete;
    expect(buttons.map((button) => button.tabIndex)).to.deep.equal([-1, -1, 0]);
  });

  it('renders no template whitespace under a preserving white-space', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre-wrap"><lr-knowledge-graph-explorer
      style="block-size: 1000px" .nodes=${nodes} .nodeTypes=${nodeTypes} .pinnedNodeIds=${['a']} selected-node-id="a"></lr-knowledge-graph-explorer></div>`);
    const el = wrapper.querySelector<LyraKnowledgeGraphExplorer>('lr-knowledge-graph-explorer')!;
    await openDetails(el);
    // The legend is this family's own template too; other composed controls own their whitespace.
    const legendRoot = part<LyraGraphLegend>(el, 'legend')!.shadowRoot;
    const own = (text: Text): boolean => text.getRootNode() !== el.shadowRoot && text.getRootNode() !== legendRoot;
    expect(renderedTemplateWhitespace(el.shadowRoot!, { allow: own })).to.deep.equal([]);
    el.query = 'a';
    await el.updateComplete;
    expect(renderedTemplateWhitespace(el.shadowRoot!, { allow: own })).to.deep.equal([]);
    el.query = 'zzz';
    await el.updateComplete;
    expect(renderedTemplateWhitespace(el.shadowRoot!, { allow: own })).to.deep.equal([]);
  });
});
