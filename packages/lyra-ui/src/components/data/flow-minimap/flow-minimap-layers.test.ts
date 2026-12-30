import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-flow-minimap.js';
import '../../lr-flow-canvas.js';
import type { LyraFlowMinimap } from '../../lr-flow-minimap.js';
import type { FlowStructureSnapshot } from '../../../internal/flow-types.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';

it('keeps the map hover and pressed fills while pointing at its separate viewport layer', async () => {
  const canvas = await fixture<HTMLElementTagNameMap['lr-flow-canvas']>(html`<lr-flow-canvas id="static-flow" hidden></lr-flow-canvas>`);
  canvas.registerCompanion = () => () => {};
  canvas.setViewport = () => {};
  const minimap = await fixture<LyraFlowMinimap>(html`<lr-flow-minimap for="static-flow" style="--lr-color-brand-quiet:rgb(1,2,3);--lr-transition-interactive:none"></lr-flow-minimap>`);
  const work = minimap as unknown as { snapshot: FlowStructureSnapshot };
  work.snapshot = {
    nodes: [{ id: 'n', x: 0, y: 0, width: 100, height: 100 }], edges: [],
    viewport: { x: 0, y: 0, zoom: 1, width: 100, height: 100, minZoom: 0.1, maxZoom: 4 },
    locked: false, orientation: 'horizontal', layerGap: 80, nodeGap: 40,
  };
  await minimap.updateComplete;
  const map = minimap.shadowRoot!.querySelector<SVGSVGElement>('[part="map"]')!;
  const hit = minimap.shadowRoot!.querySelector('[part="viewport-hit-area"]')!;
  try {
    await hoverUntilMatched(hit, 'the viewport layer never registered :hover');
    await waitUntil(() => getComputedStyle(map).backgroundColor === 'rgb(1, 2, 3)', 'map hover through the viewport layer');
    minimap.style.setProperty('--lr-flow-minimap-hover-bg', 'rgb(9, 18, 27)');
    minimap.style.setProperty('--lr-flow-minimap-active-bg', 'rgb(27, 18, 9)');
    await waitUntil(() => getComputedStyle(map).backgroundColor === 'rgb(9, 18, 27)');
    try {
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(map).backgroundColor === 'rgb(27, 18, 9)');
    } finally {
      await sendMouse({ type: 'up' });
    }
    work.snapshot = { ...work.snapshot, nodes: [] }; await minimap.updateComplete;
    const emptyBox = map.getAttribute('viewBox');
    work.snapshot = { ...work.snapshot, viewport: { ...work.snapshot.viewport, x: -10 } }; await minimap.updateComplete;
    expect(map.getAttribute('viewBox')).to.equal(emptyBox);
    expect(map.querySelectorAll('[part="node"]').length).to.equal(0);
  } finally { await resetMouse(); }
});
