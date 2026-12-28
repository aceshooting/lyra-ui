import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { NODE_COUNT_TIMEOUT } from '../../../../test/graph-test-support.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraGraph, LyraGraphEdge, LyraGraphNode } from './graph.class.js';
import '../../lr-graph.js';

async function mountSvg(nodes: LyraGraphNode[], edges: LyraGraphEdge[] = []): Promise<{ el: LyraGraph; part: (selector: string) => SVGGraphicsElement }> {
  const el = await fixture<LyraGraph>(html`<lr-graph width="320" height="240" seed="7" .nodes=${nodes} .edges=${edges}></lr-graph>`);
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="node"]').length === nodes.length, undefined, { timeout: NODE_COUNT_TIMEOUT });
  return { el, part: selector => el.shadowRoot!.querySelector<SVGGraphicsElement>(selector)! };
}

const pair: LyraGraphNode[] = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];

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
