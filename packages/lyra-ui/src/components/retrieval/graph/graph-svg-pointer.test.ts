import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { graphWork, NODE_COUNT_TIMEOUT } from '../../../../test/graph-test-support.js';
import { countCalls } from '../../../../test/scale-budgets.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraGraph, LyraGraphEdge, LyraGraphNode } from './graph.class.js';
import '../../lr-graph.js';

async function mountSvg(nodes: LyraGraphNode[], edges: LyraGraphEdge[] = []): Promise<{ el: LyraGraph; part: (selector: string) => SVGGraphicsElement }> {
  const el = await fixture<LyraGraph>(html`<lr-graph width="320" height="240" seed="7" .nodes=${nodes} .edges=${edges}></lr-graph>`);
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="node"]').length === nodes.length, undefined, { timeout: NODE_COUNT_TIMEOUT });
  return { el, part: selector => el.shadowRoot!.querySelector<SVGGraphicsElement>(selector)! };
}

const pair: LyraGraphNode[] = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];

it('keeps SVG structure through hover-driven dimming and selection changes', async () => {
  const nodes = [
    { id: 'a', x: 40, y: 40 }, { id: 'b', x: 200, y: 40 }, { id: 'c', x: 100, y: 150 },
  ];
  const edges = [
    { id: 'ab', source: 'a', target: 'b', accessibleLabel: 'A to B' },
    { id: 'bc', source: 'b', target: 'c', accessibleLabel: 'B to C' },
  ];
  const el = await fixture<LyraGraph>(html`<lr-graph layout="preset" width="320" height="240"
    .nodes=${nodes} .edges=${edges} .communities=${[{ id: 'group', memberIds: ['a', 'b', 'c'] }]}></lr-graph>`);
  const root = el.shadowRoot!;
  await waitUntil(() => root.querySelector('[part="hull"]') !== null, 'the SVG is ready', { timeout: NODE_COUNT_TIMEOUT });
  await el.updateComplete;
  const [a, , c] = root.querySelectorAll('[part="node"]');
  const [ab, bc] = root.querySelectorAll('[part="link"]');
  a!.dispatchEvent(new MouseEvent('mouseleave'));
  el.addEventListener('lr-node-enter', () => {
    el.dimmedNodeIds = ['c'];
    el.dimmedEdgeIds = ['bc'];
  });
  const { scene } = graphWork(el);
  const labels = countCalls(scene, 'nodeAccessibleText'), coordinates = countCalls(scene, 'linkCoordinates');
  const hulls = countCalls(scene, 'communityHull'), lists = countCalls(scene, 'renderDataList');
  const query = root.querySelectorAll;
  let itemQueries = 0;
  root.querySelectorAll = function (...args: Parameters<ShadowRoot['querySelectorAll']>) {
    if (/\[part="(?:node|link|hull)"\]/.test(args[0])) itemQueries++;
    return query.apply(this, args);
  };
  try {
    a!.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;
    expect(a!.hasAttribute('data-hovered')).to.equal(true);
    expect(c!.hasAttribute('data-dimmed')).to.equal(true);
    expect(bc!.hasAttribute('data-dimmed')).to.equal(true);
    el.selectedNodeIds = ['a'];
    el.selectedEdgeIds = ['ab'];
    await el.updateComplete;
    for (const item of [a!, ab!]) {
      expect(item.hasAttribute('data-selected')).to.equal(true);
      expect(item.getAttribute('aria-current')).to.equal('true');
    }
    expect({ labels: labels.calls, coordinates: coordinates.calls, hulls: hulls.calls, lists: lists.calls, itemQueries })
      .to.deep.equal({ labels: 0, coordinates: 0, hulls: 0, lists: 0, itemQueries: 0 });

    el.selectedNodeIds = [];
    el.selectedEdgeIds = [];
    el.nodes = [...nodes, { id: 'd', label: 'Delta', x: 240, y: 160 }];
    await el.updateComplete;
    expect(root.querySelectorAll('[part="node"]').length).to.equal(4);
    expect(root.querySelector('[data-selected], [aria-current="true"]') === null).to.equal(true);
    expect(root.querySelector('[part="data-list"]')!.textContent).to.include('Delta');
  } finally {
    root.querySelectorAll = query;
    labels.restore(); coordinates.restore(); hulls.restore(); lists.restore();
  }
});

it('keeps current, pressed and dimmed state aligned through a new selection mode and reordered rows', async () => {
  const { el } = await mountSvg(pair, [{ id: 'ab', source: 'a', target: 'b', accessibleLabel: 'A to B' }]);
  const root = el.shadowRoot!;
  const nodes = () => [...root.querySelectorAll('[part="node"]')];
  const edge = () => root.querySelector('[part="link"]')!;
  el.selectedNodeIds = ['a'];
  el.selectedEdgeIds = ['ab'];
  el.dimmedNodeIds = ['b'];
  await el.updateComplete;
  expect(nodes().map(item => item.getAttribute('aria-current'))).to.deep.equal(['true', null]);
  expect(edge().getAttribute('aria-current')).to.equal('true');
  el.selectionMode = 'multiple';
  await el.updateComplete;
  expect(nodes().map(item => item.getAttribute('aria-pressed'))).to.deep.equal(['true', 'false']);
  expect(edge().getAttribute('aria-pressed')).to.equal('true');
  expect(edge().hasAttribute('aria-current')).to.equal(false);
  el.nodes = [pair[1]!, pair[0]!];
  await el.updateComplete;
  expect(nodes().map(item => item.getAttribute('aria-pressed'))).to.deep.equal(['false', 'true']);
  expect(nodes().map(item => item.hasAttribute('data-dimmed'))).to.deep.equal([true, false]);
  el.selectedNodeIds = ['b'];
  el.selectedEdgeIds = [];
  el.dimmedNodeIds = [];
  await el.updateComplete;
  expect(nodes().map(item => item.getAttribute('aria-pressed'))).to.deep.equal(['true', 'false']);
  expect(nodes().some(item => item.hasAttribute('data-dimmed'))).to.equal(false);
  expect(edge().getAttribute('aria-pressed')).to.equal('false');
  expect(root.querySelectorAll('svg [tabindex="0"]').length).to.equal(1);
});

it('paints a selected edge only when it has a width', async () => {
  const { el } = await mountSvg(pair, [
    { id: 'zero', source: 'a', target: 'b', width: 0 },
    { id: 'negative', source: 'b', target: 'a', width: -4 },
    { id: 'plain', source: 'a', target: 'b', width: 2 },
  ]);
  el.selectedEdgeIds = ['zero', 'negative', 'plain'];
  await el.updateComplete;
  const links = [...el.shadowRoot!.querySelectorAll('[part="link"]')];
  expect(links.map(link => link.hasAttribute('data-selected'))).to.deep.equal([false, false, true]);
  expect(links.map(link => Number.parseFloat(getComputedStyle(link).strokeWidth) > 0)).to.deep.equal([false, false, true]);
  expect(el.selectedEdgeIds).to.deep.equal(['zero', 'negative', 'plain']);
});

for (const [kind, enter, leave] of [
  ['node', 'lr-node-enter', 'lr-node-leave'],
  ['link', 'lr-edge-enter', 'lr-edge-leave'],
] as const) {
  it(`treats the hit area of a ${kind} and its painted part as one hover target`, async () => {
    const { el, part } = await mountSvg(pair, [{ source: 'a', target: 'b' }]);
    const hit = part(`[data-hit-area="${kind}"]`);
    const painted = part(`[part="${kind}"]`);
    const events: string[] = [];
    for (const name of [enter, leave]) el.addEventListener(name, () => events.push(name));
    const cross = (from: Element, to: Element) => {
      from.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: to }));
      to.dispatchEvent(new MouseEvent('mouseenter', { relatedTarget: from }));
    };
    hit.dispatchEvent(new MouseEvent('mouseenter'));
    expect(painted.hasAttribute('data-hovered')).to.equal(true);
    cross(hit, painted);
    cross(painted, hit);
    expect(events).to.deep.equal([enter]);
    hit.dispatchEvent(new MouseEvent('mouseleave'));
    expect(events).to.deep.equal([enter, leave]);
    expect(painted.hasAttribute('data-hovered')).to.equal(false);
  });
}

it('tints a small node while the pointer is over its larger hit area', async () => {
  const { el, part } = await mountSvg([{ id: 'a', label: 'A', radius: 6 }]);
  await el.focusNode('a', { zoom: 0.25 });
  const painted = part('[part="node"]');
  try {
    await resetMouse();
    const resting = getComputedStyle(painted).fill;
    await hoverUntilMatched(part('[data-hit-area="node"]'), 'hit area hovered', () => {
      const rect = painted.getBoundingClientRect();
      return [rect.left + rect.width / 2 + 9, rect.top + rect.height / 2];
    });
    expect(painted.matches(':hover'), 'the pointer is outside the painted node').to.equal(false);
    await waitUntil(() => getComputedStyle(painted).fill !== resting, 'the node shows its hover fill');
  } finally {
    await resetMouse();
  }
});

it('passes a click on the expansion badge to the node below it', async () => {
  const { el, part } = await mountSvg([{ id: 'a', label: 'A', radius: 12, expandable: true }]);
  await el.focusNode('a', { zoom: 1 });
  const painted = part('[part="node"]');
  painted.scrollIntoView({ block: 'center', inline: 'center' });
  const activated: string[] = [];
  el.addEventListener('lr-node-activate', event => activated.push(event.detail.nodeId));
  const rect = painted.getBoundingClientRect();
  const badge = part('[part="expand-indicator"] circle').getBoundingClientRect();
  const point: [number, number] = [Math.round(badge.left + badge.width / 2 - 2), Math.round(badge.top + badge.height / 2 + 2)];
  expect(Math.hypot(point[0] - rect.left - rect.width / 2, point[1] - rect.top - rect.height / 2)).to.be.lessThan(rect.width / 2);
  try {
    await sendMouse({ type: 'click', position: point });
    await waitUntil(() => activated.length > 0, 'the node takes the click');
    expect(activated).to.deep.equal(['a']);
  } finally {
    await resetMouse();
  }
});
