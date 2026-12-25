import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../lr-citation-badge.js';
import '../lr-graph.js';
import '../lr-knowledge-graph-explorer.js';
import '../lr-memory-panel.js';
import '../lr-neighbor-list.js';
import '../lr-path-strip.js';
import '../lr-source-picker.js';
import type { LyraCitationBadge } from '../lr-citation-badge.js';
import type { LyraGraph } from '../lr-graph.js';
import type { LyraMemoryPanel } from '../lr-memory-panel.js';
import type { LyraNeighborList } from '../lr-neighbor-list.js';
import type { LyraPathStrip } from '../lr-path-strip.js';
import type { LyraSourcePicker } from '../lr-source-picker.js';

describe('retrieval components with input that is no longer valid', () => {
  it('lr-citation-badge names itself by its number for a status it does not know', async () => {
    const badge = await fixture<LyraCitationBadge>(html`<lr-citation-badge index="2" source-id="a"></lr-citation-badge>`);
    badge.status = 'constructor' as unknown as LyraCitationBadge['status'];
    await badge.updateComplete;
    const name = badge.shadowRoot!.querySelector('[aria-label]')!.getAttribute('aria-label')!;
    expect([name.includes('2'), name.includes('constructor'), name.includes('undefined')]).to.deep.equal([true, false, false]);
  });

  it('lr-graph shows an empty graph for untyped nodes and recovers with a real list', async () => {
    const graph = await fixture<LyraGraph>(html`<lr-graph label="Graph"></lr-graph>`);
    for (const value of ['none', 'none', 5, null, () => []]) {
      graph.nodes = value as unknown as LyraGraph['nodes'];
      await graph.updateComplete;
      expect(graph.shadowRoot!.querySelectorAll('[part~="node"]').length).to.equal(0);
    }
    graph.nodes = [{ id: 'a', label: 'A' }];
    await graph.updateComplete;
    expect(graph.nodes.map(node => node.id)).to.deep.equal(['a']);
  });

  it('lr-neighbor-list shows rows whose relation or label is not text', async () => {
    const list = await fixture<LyraNeighborList>(html`<lr-neighbor-list></lr-neighbor-list>`);
    list.rows = [
      { relation: 5, direction: 'out', node: { id: 'a', label: 'Paris' } },
      { relation: 'near', direction: 'out', node: { id: 'b', label: {} } },
    ] as unknown as LyraNeighborList['rows'];
    await list.updateComplete;
    const text = list.shadowRoot!.textContent!;
    expect([text.includes('Paris'), text.includes('undefined'), text.includes('[object')]).to.deep.equal([true, false, false]);
  });

  it('lr-path-strip keeps the nearest of two equal steps active when the path changes', async () => {
    const node = (id: string) => ({ kind: 'node' as const, node: { id, label: id, type: 'place' } });
    const relation = (name: string) => ({ kind: 'edge' as const, relation: name });
    const strip = await fixture<LyraPathStrip>(html`<lr-path-strip
      .path=${[node('a'), relation('r'), node('b'), relation('s'), node('a')]}></lr-path-strip>`);
    const steps = (): HTMLElement[] => [...strip.shadowRoot!.querySelectorAll<HTMLElement>('[part="node"], [part="relation"]')];
    steps()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    await strip.updateComplete;
    strip.path = [node('a'), relation('r'), node('a'), relation('s'), node('a'), relation('t'), node('c')];
    await strip.updateComplete;
    await nextFrame();
    expect(steps().map(step => step.tabIndex)).to.deep.equal([-1, -1, -1, -1, 0, -1, -1]);
  });

  it('lr-source-picker selects nothing when it becomes read-only in the task of the click', async () => {
    const picker = await fixture<LyraSourcePicker>(html`<lr-source-picker
      .sources=${[{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]}></lr-source-picker>`);
    let changes = 0;
    picker.addEventListener('lr-selection-change', () => { changes += 1; });
    const all = picker.shadowRoot!.querySelector<HTMLElement>('[part="select-all-control"]');
    expect(all === null).to.equal(false);
    picker.readonly = true;
    all!.click();
    await picker.updateComplete;
    expect(changes).to.equal(0);
  });
});

describe('lr-memory-panel after its application forgets everything', () => {
  it('moves focus to the panel because the button and the entries are gone', async () => {
    const panel = await fixture<LyraMemoryPanel>(html`<lr-memory-panel .longTerm=${[{ id: 'a', text: 'Likes tea' }]}></lr-memory-panel>`);
    await panel.updateComplete;
    panel.addEventListener('lr-forget', () => { panel.longTerm = []; });
    panel.shadowRoot!.querySelector<HTMLElement>('[part="forget-all-button"]')!.click();
    await waitUntil(() => panel.shadowRoot!.querySelector('lr-confirm-bar') !== null);
    const bar = panel.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('lr-confirm-bar')!;
    await waitUntil(() => bar.shadowRoot?.querySelector('[part~="approve-button"]') != null);
    const approve = bar.shadowRoot!.querySelector<HTMLElement>('[part~="approve-button"]')!;
    approve.focus();
    approve.click();
    await waitUntil(() => panel.shadowRoot!.activeElement?.getAttribute('part') === 'base');
    expect(panel.shadowRoot!.querySelectorAll('[part="item"]').length).to.equal(0);
  });
});
