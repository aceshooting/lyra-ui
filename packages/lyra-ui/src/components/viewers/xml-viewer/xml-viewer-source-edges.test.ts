import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraHierarchyQuery, LyraHierarchyRow, LyraHierarchySource, LyraInspectionNode } from '../../../data-sources.js';
import { withClipboard } from '../../../../test/clipboard.js';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';
import { __resetHierarchySourceRuntimeForTesting } from '../../../internal/lazy-hierarchy-source.js';
import '../../lr-xml-viewer.js';
import type { LyraXmlViewer } from './xml-viewer.class.js';

type Source = LyraHierarchySource<LyraInspectionNode, LyraHierarchyQuery>;

const nodes: readonly LyraInspectionNode[] = [
  { name: 'root', path: '[0]', kind: 'element' },
  { name: 'flag', path: '[1]', kind: 'attribute' },
  { name: 'id', path: '[2]', kind: 'attribute', value: 'a1' },
  { name: 'note', path: '[3]', kind: 'comment', value: 'remark' },
  { name: 'target', path: '[4]', kind: 'processing-instruction', value: 'data' },
  { name: '#text', path: '[5]', kind: 'text', value: 'hello' },
] as readonly LyraInspectionNode[];

function source(): Source {
  const rows = nodes.map((value, index): LyraHierarchyRow<LyraInspectionNode> => ({
    key: value.path, value, parentKey: null, level: 1, position: index + 1, setSize: nodes.length, childCount: 0, expanded: false, selected: false,
  }));
  return {
    revision: 1,
    async project() {
      return { state: 's', total: rows.length, rows: {
        count: rows.length, keyAt: index => rows[index]!.key, itemAt: index => rows[index]!,
        indexOfKey: (key: string | number) => rows.findIndex(row => row.key === key),
      } };
    },
    async search() { return { hits: [{ key: '[5]' }], total: 1, exhaustive: true }; },
    async copy() { return '<copied/>'; },
  } as Source;
}
const rowCount = (el: LyraXmlViewer): number => el.shadowRoot!.querySelectorAll('[part~="source-row"]').length;

describe('lr-xml-viewer source and lifecycle edges', () => {
  it('paints every provider node kind with its own part and omits a missing attribute value', async () => {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer style="display:block;height:400px" .treeSource=${source()}></lr-xml-viewer>`);
    await waitUntil(() => rowCount(el) === nodes.length);
    const text = (part: string): string[] => [...el.shadowRoot!.querySelectorAll(`.syntax[part="${part}"]`)].map(node => node.textContent!.trim());
    expect(text('attribute')).to.deep.equal(['flag', 'id="a1"']);
    expect(text('comment')).to.deep.equal(['note remark']);
    expect(text('pi')).to.deep.equal(['target data']);
    expect(text('text')).to.deep.equal(['#text hello']);
  });

  it('keeps activation keys on a provider copy button and lets other keys reach the dialog around it', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-xml-viewer style="display:block;height:400px" copyable .treeSource=${source()}></lr-xml-viewer></div>`);
    const el = wrapper.querySelector('lr-xml-viewer')!;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="copy-button"]') !== null);
    const seen: string[] = [];
    wrapper.addEventListener('keydown', event => seen.push(event.key));
    const button = el.shadowRoot!.querySelector('[part="copy-button"]')!;
    for (const key of ['Enter', ' ', 'Escape']) button.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true }));
    expect(seen).to.deep.equal(['Escape']);
  });

  it('answers a provider search step before its runtime has loaded', async () => {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer></lr-xml-viewer>`);
    el.treeSource = source();
    expect([await el.searchPrevious(), await el.searchNext()]).to.deep.equal([false, false]);
    await waitUntil(() => rowCount(el) > 0);
  });

  it('applies limits changed behind a provider to the inline document it returns to', async () => {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .xml=${'<r><a/><b/><c/><d/></r>'}></lr-xml-viewer>`);
    el.treeSource = source();
    await waitUntil(() => rowCount(el) > 0);
    el.maxNodes = 3;
    await el.updateComplete;
    el.treeSource = undefined;
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'the inline document exceeds the new limit');
    expect(el.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(0);
    el.maxNodes = 100;
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="node"]').length === 5);
  });

  it('retires a reveal and a match scroll when the viewer is removed during the update', async () => {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .xml=${'<r><a id="x">needle</a></r>'}></lr-xml-viewer>`);
    const parent = el.parentNode!;
    const reveal = el.scrollToAnchor({ kind: 'node-path', path: [0, '@id'] });
    el.remove();
    expect(await reveal).to.equal(false);
    parent.append(el);
    await el.updateComplete;
    const search = el.search('needle');
    el.remove();
    await search;
    parent.append(el);
    await el.updateComplete;
    expect(await el.search('needle')).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[data-active-match]').length).to.equal(1);
  });

  it('keeps only the newest of two reveals and drops one whose document was replaced', async () => {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .xml=${'<r><a/><b/></r>'}></lr-xml-viewer>`);
    const [older, newer] = await Promise.all([
      el.scrollToAnchor({ kind: 'node-path', path: [0] }), el.scrollToAnchor({ kind: 'node-path', path: [1] }),
    ]);
    expect([older, newer]).to.deep.equal([false, true]);
    const stale = el.scrollToAnchor({ kind: 'node-path', path: [0] });
    el.xml = '<other/>';
    await stale;
    expect(el.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(1);
  });

  it('reports an over-long provider query as a lower bound', async () => {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .treeSource=${source()}></lr-xml-viewer>`);
    await waitUntil(() => rowCount(el) > 0);
    const reported: boolean[] = [];
    el.addEventListener('lr-search-change', event => reported.push(event.detail.matchCountExact));
    expect(await el.search('x'.repeat(5000))).to.equal(0);
    expect(reported.at(-1)).to.equal(false);
  });

  it('copies nothing from a node button kept after the viewer was removed', async () => {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer copyable .xml=${'<r/>'}></lr-xml-viewer>`);
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
    const written: string[] = [];
    await withClipboard({ writeText: async (text: string) => { written.push(text); } }, async () => {
      button.click();
      await waitUntil(() => written.length === 1);
      el.remove();
      button.click();
      await Promise.resolve();
    });
    expect(written).to.deep.equal(['<r/>']);
  });
});

it('reports a tree source whose code cannot be loaded with lr-render-error', async () => {
  __resetHierarchySourceRuntimeForTesting();
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer></lr-xml-viewer>`);
  const { gate } = (el as unknown as { treeSourceHost: { gate: { registerElements: () => Promise<unknown> } } }).treeSourceHost;
  const register = gate.registerElements;
  const failure = new Error('chunk unavailable');
  gate.registerElements = () => Promise.reject(failure);
  const errors: unknown[] = [];
  el.addEventListener('lr-render-error', event => errors.push(event.detail.error));
  await captureConsoleWarnings(async () => {
    el.treeSource = source();
    await waitUntil(() => el.shadowRoot!.querySelector('[part="source-error"]') !== null, 'the notice');
  });
  expect(errors.length === 1 && errors[0] === failure).to.equal(true);
  gate.registerElements = register;
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="source-error"] button')!.click();
  await waitUntil(() => el.shadowRoot!.querySelector('[data-source-key]') !== null, 'the rows');
  expect(errors.length).to.equal(1);
});
