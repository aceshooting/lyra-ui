import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { LyraGraph } from '../../lr-graph.js';

describe('2D graph screen positions', () => {
  it('tracks the rendered SVG node through public zoom and focus changes', async () => {
    const el = await fixture<LyraGraph>(html`
      <lr-graph seed="7" width="360" height="260" style="inline-size:360px;block-size:260px"
        .nodes=${[
          { id: 'left', label: 'Left', radius: 8 },
          { id: 'target', label: 'Target', radius: 8 },
        ]}
        .edges=${[{ id: 'connection', source: 'left', target: 'target' }]}></lr-graph>
    `);
    await waitUntil(() => {
      return el.shadowRoot!.querySelectorAll('[part="node"]').length === 2 &&
        el.getNodeScreenPosition('target') !== undefined;
    }, 'The SVG graph and its screen projection are ready', { timeout: 5000 });

    const target = el.shadowRoot!.querySelector<SVGGraphicsElement>('[part="node"][aria-label="Target"]')!;
    const svg = el.shadowRoot!.querySelector<SVGSVGElement>('[part="svg"]')!;
    const assertProjectionMatchesNode = () => {
      const point = el.getNodeScreenPosition('target')!;
      const nodeBounds = target.getBoundingClientRect();
      const hostBounds = el.getBoundingClientRect();
      expect(point.x).to.be.closeTo(nodeBounds.left + nodeBounds.width / 2 - hostBounds.left, 1);
      expect(point.y).to.be.closeTo(nodeBounds.top + nodeBounds.height / 2 - hostBounds.top, 1);
      return point;
    };

    const before = assertProjectionMatchesNode();
    expect(await el.focusNode('target', { zoom: 1.8 })).to.equal(true);
    await waitUntil(() => {
      const point = el.getNodeScreenPosition('target');
      if (!point) return false;
      const hostBounds = el.getBoundingClientRect();
      const svgBounds = svg.getBoundingClientRect();
      return Math.abs(point.x - (svgBounds.left - hostBounds.left + svgBounds.width / 2)) < 1 &&
        Math.abs(point.y - (svgBounds.top - hostBounds.top + svgBounds.height / 2)) < 1;
    }, 'The focused node reaches the SVG viewport center', { timeout: 3000 });
    const after = assertProjectionMatchesNode();
    expect(Math.hypot(after.x - before.x, after.y - before.y)).to.be.greaterThan(1);
  });
});

it('settles the latest pre-render focus after a hidden 2D graph becomes measurable', async () => {
  const parent = await fixture<HTMLDivElement>(html`<div style="display:none"></div>`);
  const graph = document.createElement('lr-graph');
  graph.nodes = [{ id: 'target' }];
  graph.fitTo = 'container';
  graph.style.cssText = 'width:320px;height:240px';
  const superseded = graph.focusNode('target');
  const arrival = graph.focusNode('target', { zoom: 2 });
  parent.append(graph);
  expect(await superseded).to.equal(false);
  await waitUntil(() => !!graph.shadowRoot?.querySelector('[part="node"]'));
  parent.style.display = 'block';
  expect(await arrival).to.equal(true);
  const point = graph.getNodeScreenPosition('target')!;
  expect(point.x).to.be.closeTo(graph.clientWidth / 2, 1);
  expect(point.y).to.be.closeTo(graph.clientHeight / 2, 1);
});

it('applies a pre-render fit after the 2D renderer mounts', async () => {
  const parent = await fixture<HTMLDivElement>(html`<div></div>`);
  const graph = document.createElement('lr-graph');
  graph.nodes = [{ id: 'target' }];
  graph.seed = 7;
  graph.fit({ padding: 60 });
  parent.append(graph);
  await waitUntil(() => !!graph.shadowRoot?.querySelector('[part="svg"] g')?.getAttribute('transform'));
});
