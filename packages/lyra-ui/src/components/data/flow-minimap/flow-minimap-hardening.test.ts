import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-flow-canvas.js';
import '../../lr-flow-minimap.js';
import type { LyraFlowMinimap } from '../../lr-flow-minimap.js';
import type { LyraFlowCanvas, FlowNode } from '../../lr-flow-canvas.js';

const nodes: FlowNode[] = [
  { id: 'a', position: { x: 0, y: 0 } },
  { id: 'b', position: { x: 300, y: 200 } },
];
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

async function mounted(): Promise<{ canvas: LyraFlowCanvas; minimap: LyraFlowMinimap; hit: SVGElement }> {
  const canvas = await fixture<LyraFlowCanvas>(html`
    <lr-flow-canvas style="width:400px;height:300px" .nodes=${nodes}>
      <lr-flow-minimap slot="bottom-end"></lr-flow-minimap>
    </lr-flow-canvas>
  `);
  const minimap = canvas.querySelector<LyraFlowMinimap>('lr-flow-minimap')!;
  await waitUntil(() => minimap.shadowRoot!.querySelector('[part="viewport-hit-area"]') !== null, 'viewport rectangle');
  const hit = minimap.shadowRoot!.querySelector<SVGElement>('[part="viewport-hit-area"]')!;
  (hit as unknown as { setPointerCapture: () => void }).setPointerCapture = () => {};
  return { canvas, minimap, hit };
}

it('binds a for target written synchronously after connection, before the first update', async () => {
  const root = await fixture<HTMLElement>(html`<div><lr-flow-canvas id="mm-late" style="width:400px;height:300px"></lr-flow-canvas></div>`);
  const canvas = root.querySelector<LyraFlowCanvas>('lr-flow-canvas')!;
  canvas.nodes = nodes;
  await canvas.updateComplete;
  const minimap = document.createElement('lr-flow-minimap') as LyraFlowMinimap;
  root.append(minimap);
  minimap.for = 'mm-late';
  await minimap.updateComplete;
  await waitUntil(
    () => minimap.shadowRoot!.querySelector('[part="base"]')?.getAttribute('role') === 'region',
    'the minimap never bound to its late for target',
  );
});

it('ignores a secondary or middle button press on the viewport rectangle', async () => {
  const { canvas, hit } = await mounted();
  const start = { ...canvas.viewport };
  for (const button of [1, 2]) {
    hit.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 40 + button, button, clientX: 20, clientY: 20, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 40 + button, clientX: 60, clientY: 50 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 40 + button, clientX: 60, clientY: 50 }));
  }
  expect(canvas.viewport).to.deep.equal(start);
  hit.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 44, button: 0, clientX: 20, clientY: 20, bubbles: true }));
  window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 44, clientX: 40, clientY: 20 }));
  expect(canvas.viewport.x, 'the primary button still drags').to.not.equal(start.x);
  window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 44, clientX: 40, clientY: 20 }));
});

it('keeps the viewport focus ring inside the clipped map surface', async () => {
  const { hit } = await mounted();
  await focusByKeyboard(hit as unknown as HTMLElement);
  const style = getComputedStyle(hit);
  expect(parseFloat(style.outlineWidth)).to.be.greaterThan(0);
  expect(parseFloat(style.outlineOffset)).to.equal(-parseFloat(style.outlineWidth));
});

it('re-floors the viewport hit area when a hidden minimap is revealed', async () => {
  const root = await fixture<HTMLElement>(html`<div>
    <lr-flow-canvas id="mm-reveal" style="width:400px;height:300px"></lr-flow-canvas>
    <div id="holder" style="display:none"><lr-flow-minimap for="mm-reveal"></lr-flow-minimap></div>
  </div>`);
  const canvas = root.querySelector<LyraFlowCanvas>('lr-flow-canvas')!;
  canvas.nodes = [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 60_000, y: 40_000 } }];
  await canvas.updateComplete;
  await frame();
  await frame();
  canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  await frame();
  await frame();
  const minimap = root.querySelector<LyraFlowMinimap>('lr-flow-minimap')!;
  await waitUntil(() => minimap.shadowRoot!.querySelector('[part="viewport-hit-area"]') !== null, 'viewport rectangle');
  root.querySelector<HTMLElement>('#holder')!.style.display = 'block';
  await waitUntil(() => {
    const rect = minimap.shadowRoot!.querySelector('[part="viewport-hit-area"]')!.getBoundingClientRect();
    return rect.width >= 24 && rect.height >= 24;
  }, 'the revealed hit area stayed below its interaction floor');
});

it('tracks a host description that mounts after the minimap', async () => {
  const root = await fixture<HTMLElement>(html`<div>
    <lr-flow-canvas style="width:400px;height:300px">
      <lr-flow-minimap slot="bottom-end" aria-describedby="late-map-hint"></lr-flow-minimap>
    </lr-flow-canvas>
  </div>`);
  const canvas = root.querySelector<LyraFlowCanvas>('lr-flow-canvas')!;
  canvas.nodes = nodes;
  const minimap = root.querySelector<LyraFlowMinimap>('lr-flow-minimap')!;
  await waitUntil(() => minimap.shadowRoot!.querySelector('[part="base"][role="region"]') !== null, 'region');
  const base = minimap.shadowRoot!.querySelector('[part="base"]') as HTMLElement & { ariaDescribedByElements?: Element[] | null };
  if (!Reflect.has(base, 'ariaDescribedByElements')) return;
  const hint = document.createElement('p');
  hint.id = 'late-map-hint';
  hint.textContent = 'Drag the rectangle to pan.';
  root.append(hint);
  await waitUntil(() => (base.ariaDescribedByElements ?? []).includes(hint), 'the late description was never projected');
  minimap.remove();
  expect(base.ariaDescribedByElements ?? []).to.not.include(hint);
});

it('follows a described target through removal and adoption into another document', async function () {
  const root = await fixture<HTMLElement>(html`<div>
    <p id="map-hint">Drag the rectangle to pan.</p>
    <lr-flow-canvas style="width:400px;height:300px" .nodes=${nodes}>
      <lr-flow-minimap slot="bottom-end" aria-describedby="map-hint"></lr-flow-minimap>
    </lr-flow-canvas>
  </div>`);
  const canvas = root.querySelector<LyraFlowCanvas>('lr-flow-canvas')!;
  const minimap = root.querySelector<LyraFlowMinimap>('lr-flow-minimap')!;
  await waitUntil(() => minimap.shadowRoot!.querySelector('[part="base"][role="region"]') !== null, 'region');
  const region = () => minimap.shadowRoot!.querySelector('[part="base"]') as HTMLElement & { ariaDescribedByElements?: Element[] | null };
  if (!Reflect.has(region(), 'ariaDescribedByElements')) this.skip();
  const hint = root.querySelector('#map-hint')!;
  const described = (target: Element): boolean => (region().ariaDescribedByElements ?? []).includes(target);
  await waitUntil(() => described(hint), 'the host description never reached the region');
  hint.remove();
  await waitUntil(() => !described(hint), 'a removed description stayed on the region');
  const replacement = document.createElement('p');
  replacement.id = 'map-hint';
  root.prepend(replacement);
  await waitUntil(() => described(replacement), 'the replacement description was not picked up');

  const iframe = await fixture<HTMLIFrameElement>(html`<iframe title="Flow"></iframe>`);
  const destination = iframe.contentDocument!;
  const foreign = destination.createElement('p');
  foreign.id = 'map-hint';
  destination.body.append(foreign, destination.adoptNode(canvas));
  await waitUntil(() => described(foreign), 'the new document did not supply the description');
  expect(described(replacement), 'the previous document let go').to.equal(false);
});

it('stops a viewport drag immediately when for no longer names its canvas', async () => {
  const { minimap, canvas, hit } = await mounted();
  const start = { ...canvas.viewport };
  hit.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 31, clientX: 20, clientY: 20, bubbles: true }));
  minimap.for = 'missing-flow';
  window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 31, clientX: 40, clientY: 20 }));
  window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 31 }));
  expect(canvas.viewport).to.deep.equal(start);
});

it('does not complete a partial wheel notch on a different canvas', async () => {
  const root = await fixture<HTMLElement>(html`<div>
    <lr-flow-canvas id="wheel-a" .nodes=${nodes}></lr-flow-canvas>
    <lr-flow-canvas id="wheel-b" .nodes=${nodes}></lr-flow-canvas>
    <lr-flow-minimap for="wheel-a"></lr-flow-minimap>
  </div>`);
  const minimap = root.querySelector('lr-flow-minimap')!;
  const canvas = root.querySelector<LyraFlowCanvas>('#wheel-b')!;
  let zooms = 0;
  canvas.zoomIn = () => { zooms++; };
  const map = () => minimap.shadowRoot!.querySelector('[part="map"]');
  const wheel = (deltaY: number) => map()!.dispatchEvent(new WheelEvent('wheel', { deltaY, cancelable: true }));
  await waitUntil(() => !!map());
  expect(wheel(-90)).to.equal(false);
  minimap.for = canvas.id;
  await minimap.updateComplete;
  await waitUntil(() => !!map());
  expect(wheel(-10)).to.equal(false);
  expect(zooms).to.equal(0);
  wheel(-90);
  expect(zooms).to.equal(1);
});
