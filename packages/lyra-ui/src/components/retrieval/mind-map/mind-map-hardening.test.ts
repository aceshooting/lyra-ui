import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import '../../lr-mind-map.js';
import type { LyraMindMap, LyraTopic } from './mind-map.class.js';
import { createMindMapLayout } from './mind-map-layout.js';
import type { LyraHierarchyQuery, LyraHierarchyRow, LyraHierarchySource } from '../../../data-sources.js';

expectDevWarning('virtual-list-scroll-scaling');

type Source = LyraHierarchySource<LyraTopic, LyraHierarchyQuery>;
type MapElement = LyraMindMap & { treeSource: Source | undefined };

const topics: LyraTopic[] = [{ id: 'root', label: 'Root', children: [{ id: 'child', label: 'Child' }] }];

function nodePosition(el: LyraMindMap, id: string): DOMPoint {
  const node = el.shadowRoot!.querySelector<SVGGElement>(`[part="node"][data-id="${id}"]`)!;
  return new DOMPoint(0, 0).matrixTransform(node.getScreenCTM()!);
}

describe('mind-map hardening', () => {
  it('gives every node a non-degenerate, natively targetable hit stroke', async () => {
    const el = await fixture<LyraMindMap>(html`<lr-mind-map style="inline-size: 160px; block-size: 160px"></lr-mind-map>`);
    el.topics = [{ id: 'tiny', label: 'T' }];
    await el.updateComplete;
    const hit = el.shadowRoot!.querySelector<SVGLineElement>('.node-hit')!;
    expect(hit.x1.baseVal.value).not.to.equal(hit.x2.baseVal.value);
    expect(getComputedStyle(hit).stroke).not.to.equal('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(hit).stroke).not.to.equal('transparent');
    el.scrollIntoView({ block: 'center', inline: 'center' });
    await aTimeout(0);
    const center = new DOMPoint(0, 0).matrixTransform(hit.getScreenCTM()!);
    const target = el.shadowRoot!.elementFromPoint(Math.round(center.x), Math.round(center.y + 14));
    expect(target === hit, 'a point inside the 36px target resolves to the hit stroke').to.equal(true);
  });

  it('falls back to the default ring gap for a zero or negative custom gap', async () => {
    const reference = await fixture<LyraMindMap>(html`<lr-mind-map .topics=${topics}></lr-mind-map>`);
    await reference.updateComplete;
    const offset = (el: LyraMindMap): [number, number] => {
      const root = nodePosition(el, 'root'), child = nodePosition(el, 'child');
      return [child.x - root.x, child.y - root.y];
    };
    const [dx, dy] = offset(reference);
    expect(Math.hypot(dx, dy)).to.be.greaterThan(0);
    for (const gap of ['0px', '-40px']) {
      const el = await fixture<LyraMindMap>(html`<lr-mind-map style="--lr-mind-map-ring-gap: ${gap}" .topics=${topics}></lr-mind-map>`);
      await el.updateComplete;
      const [x, y] = offset(el);
      // Same ring radius and same side of the hub as the default layout.
      expect(Math.abs(x - dx) + Math.abs(y - dy), `gap ${gap}`).to.be.lessThan(2);
    }
  });

  it('lays out a zero, negative or non-finite ring gap at the default step', () => {
    const layout = createMindMapLayout(topics);
    const radius = (ringGap: number): number => {
      const result = layout('Hub', { ringGap, rtl: false, isExpanded: () => true });
      const root = result.placed.find((node) => node.id === 'root')!;
      const child = result.placed.find((node) => node.id === 'child')!;
      return Math.round(Math.hypot(child.x - root.x, child.y - root.y));
    };
    expect([0, -10, Number.NaN, Number.POSITIVE_INFINITY].map(radius)).to.deep.equal([96, 96, 96, 96]);
    expect(radius(40)).to.equal(40);
  });

  it('drives a focused source row pinned outside the loaded window from the diagram keyboard', async function () {
    this.timeout(30000);
    const count = 1_000_000;
    let pending = 0;
    const row = (i: number): LyraHierarchyRow<LyraTopic> => ({ key: `n${i}`, value: { id: `n${i}`, label: `Topic ${i}` },
      parentKey: null, level: 1, position: i + 1, setSize: count, childCount: 0, expanded: false, selected: false });
    // A ranged view: the window can only resolve keys of pages it still caches.
    const source: Source = { revision: 1, project: async () => ({ state: 'ranged', total: count, rows: { count,
      async indexOfKey(key: string) { return Number(key.slice(1)); },
      async read(request: { offset: number; limit: number }) {
        pending++;
        await new Promise((resolve) => setTimeout(resolve, 5));
        pending--;
        return Array.from({ length: request.limit }, (_, offset) => row(request.offset + offset));
      } } }) } as unknown as Source;
    const el = await fixture<MapElement>(html`<lr-mind-map .treeSource=${source}></lr-mind-map>`);
    const sourceRow = (key: string) => el.shadowRoot!.querySelector<HTMLElement>(`[data-source-key="${key}"]`);
    await waitUntil(() => sourceRow('n5'), 'source rows render', { timeout: 10000 });
    await focusByKeyboard(sourceRow('n5')!);
    const list = el.shadowRoot!.querySelector<HTMLElement & { scrollToIndex(index: number, options?: object): void; updateComplete: Promise<boolean> }>('lr-virtual-list')!;
    // Visit more distant windows than the page cache retains, so the focused row's page is evicted.
    for (const index of [200_000, 400_000, 600_000, 800_000, count - 1]) {
      list.scrollToIndex(index, { align: 'start', behavior: 'auto' });
      await aTimeout(30);
      await list.updateComplete;
      await waitUntil(() => pending === 0 && sourceRow(`n${index}`), `window at ${index} loads`, { timeout: 10000 });
    }
    expect(sourceRow('n5') !== null, 'the focused row stays mounted as a pinned row').to.equal(true);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="node"][data-id="n5"]'), 'the pinned row is in the diagram', { timeout: 5000 });
    const svg = el.shadowRoot!.querySelector('svg[part="svg"]')!;
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    await waitUntil(() => el.shadowRoot!.querySelector('[data-source-key][tabindex="0"]')?.getAttribute('data-source-key') === 'n6',
      'ArrowDown from the pinned row moves the source tab stop', { timeout: 5000 });
  });
});

it('keeps expansion and focus on the implicit hub separate from a real topic with its old id', async () => {
  const roots = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
  const el = await fixture<LyraMindMap>(html`<lr-mind-map .topics=${roots}></lr-mind-map>`);
  const svg = el.shadowRoot!.querySelector<SVGSVGElement>('[part="svg"]')!;
  const ids = () => [...svg.querySelectorAll('[part="node"]')].map(node => node.getAttribute('data-id'));
  await focusByKeyboard(svg);
  const enter = () => svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  enter();
  await el.updateComplete;
  expect(ids()).to.deep.equal(['__hub__']);
  el.topics = [{ id: '__hub__', label: 'Real', children: roots }];
  await el.updateComplete;
  expect(ids()).to.deep.equal(['__hub__', 'a', 'b']);
  el.topics = [{ id: '__hub__', label: 'Real' }, ...roots];
  await el.updateComplete;
  expect(ids()).to.deep.equal(['___hub__']);
  enter();
  await el.updateComplete;
  expect(ids()).to.deep.equal(['___hub__', '__hub__', 'a', 'b']);
  el.topics = roots;
  await el.updateComplete;
  el.topics = [{ id: '__hub__', label: 'Real' }, ...roots];
  await el.updateComplete;
  enter();
  await el.updateComplete;
  expect(ids()).to.deep.equal(['___hub__']);
});

it('clears stale SVG descriptions after a topic is renamed, removed or the map emptied', async () => {
  const el = await fixture<LyraMindMap>(html`<lr-mind-map .topics=${topics}></lr-mind-map>`);
  const description = () => el.shadowRoot!.getElementById('mind-map-live')!.textContent!.trim();
  for (const replacement of [
    [{ id: 'child', label: 'Renamed' }],
    [{ id: 'other', label: 'Unrelated' }],
    [],
  ]) {
    el.topics = [...topics];
    await el.updateComplete;
    el.shadowRoot!.querySelector('[data-id="child"]')!.dispatchEvent(new MouseEvent('click'));
    await el.updateComplete;
    expect(description()).to.include('Child');
    el.topics = replacement;
    await el.updateComplete;
    if (!replacement.length) {
      el.topics = topics;
      await el.updateComplete;
    }
    expect(description()).not.to.include('Child');
  }
});
