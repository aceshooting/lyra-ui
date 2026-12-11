import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-graph.js';
import type { LyraGraph } from './graph.class.js';

async function mount(): Promise<LyraGraph> {
  const graph = await fixture<LyraGraph>(html`<lr-graph width="360" height="280" seed="12"
    .nodes=${[{ id: 'a', position: { x: -40, y: 0 } }, { id: 'b', position: { x: 40, y: 0 } }]}
  ></lr-graph>`);
  await waitUntil(() => graph.getNodeScreenPosition('b') !== undefined, 'the camera has a measurable drawing surface');
  return graph;
}

function expectCentered(graph: LyraGraph): void {
  const point = graph.getNodeScreenPosition('b')!;
  const svg = graph.shadowRoot!.querySelector('svg')!.getBoundingClientRect();
  const host = graph.getBoundingClientRect();
  expect(point.x).to.be.closeTo(svg.left - host.left + svg.width / 2, 1);
  expect(point.y).to.be.closeTo(svg.top - host.top + svg.height / 2, 1);
}

it('settles a camera focus when the browser refuses a frame and accepts the next request', async () => {
  const graph = await mount();
  const original = window.requestAnimationFrame;
  const before = graph.getNodeScreenPosition('b');
  let focus: Promise<boolean>;
  let refused = 0;
  try {
    window.requestAnimationFrame = () => { refused++; throw new Error('Animation frame unavailable'); };
    focus = graph.focusNode('b', { zoom: 2 });
  } finally { window.requestAnimationFrame = original; }
  expect(await focus).to.equal(false);
  expect(refused).to.equal(1);
  expect(graph.getNodeScreenPosition('b')).to.deep.equal(before);
  expect(await graph.focusNode('b', { zoom: 2 })).to.equal(true);
  expectCentered(graph);
});

it('supersedes a camera focus when the browser cannot cancel its queued frame', async () => {
  const graph = await mount();
  const original = window.cancelAnimationFrame;
  const pending = graph.focusNode('a', { zoom: 2 });
  let current: Promise<boolean>;
  let refused = 0;
  try {
    window.cancelAnimationFrame = () => { refused++; throw new Error('Animation frame cannot be cancelled'); };
    current = graph.focusNode('b', { zoom: 1.5 });
  } finally { window.cancelAnimationFrame = original; }
  expect(await pending).to.equal(false);
  expect(await current).to.equal(true);
  expect(refused).to.equal(1);
  expectCentered(graph);
});
