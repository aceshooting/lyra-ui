import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-flow-canvas.js';
import '../../lr-flow-minimap.js';
import type { LyraFlowMinimap } from '../../lr-flow-minimap.js';
import type { LyraFlowCanvas, FlowNode } from '../../lr-flow-canvas.js';

const nodes: FlowNode[] = [
  { id: 'a', position: { x: 0, y: 0 } },
  { id: 'b', position: { x: 300, y: 200 } },
];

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

describe('lr-flow-minimap viewport drag boundaries', () => {
  it('ignores moves and releases from a different pointer during a viewport drag', async () => {
    const { canvas, hit } = await mounted();
    const start = { ...canvas.viewport };
    hit.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 11, clientX: 20, clientY: 20, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 12, clientX: 80, clientY: 80 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 12, clientX: 80, clientY: 80 }));
    expect(canvas.viewport).to.deep.equal(start);
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 11, clientX: 30, clientY: 20 }));
    expect(canvas.viewport.x, 'the owning pointer still pans').to.not.equal(start.x);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 11, clientX: 30, clientY: 20 }));
  });

  it('restores the original viewport when a drag returns to the press point', async () => {
    const { canvas, hit } = await mounted();
    await waitUntil(() => {
      const viewport = hit.ownerSVGElement!.querySelector('[part="viewport"]');
      return Number(viewport?.getAttribute('x')) === -canvas.viewport.x / canvas.viewport.zoom;
    }, 'the minimap reflects the current canvas viewport');
    const start = { ...canvas.viewport };
    const press = { pointerId: 13, clientX: 20, clientY: 20, bubbles: true };
    hit.dispatchEvent(new PointerEvent('pointerdown', press));
    window.dispatchEvent(new PointerEvent('pointermove', { ...press, clientX: 50 }));
    expect(canvas.viewport.x).not.to.equal(start.x);
    window.dispatchEvent(new PointerEvent('pointermove', press));
    window.dispatchEvent(new PointerEvent('pointerup', press));
    expect(canvas.viewport).to.deep.equal(start);
  });

  it('does not touch the canvas viewport for a pointermove with no displacement', async () => {
    const { canvas, hit } = await mounted();
    const start = { ...canvas.viewport };
    let calls = 0;
    const original = canvas.setViewport;
    canvas.setViewport = function (this: LyraFlowCanvas, ...args: Parameters<LyraFlowCanvas['setViewport']>) {
      calls++;
      return original.apply(this, args);
    };
    try {
      hit.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 13, clientX: 20, clientY: 20, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 13, clientX: 20, clientY: 20 }));
      window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 13, clientX: 20, clientY: 20 }));
      expect(calls).to.equal(0);
      expect(canvas.viewport).to.deep.equal(start);
    } finally {
      canvas.setViewport = original;
    }
  });
});

describe('lr-flow-minimap viewport geometry', () => {
  it('resumes a drag after its temporarily unavailable screen transform returns', async () => {
    const { canvas, hit } = await mounted();
    const svg = hit.ownerSVGElement!;
    await waitUntil(() => {
      const viewport = svg.querySelector('[part="viewport"]');
      return Number(viewport?.getAttribute('x')) === -canvas.viewport.x / canvas.viewport.zoom;
    }, 'the minimap reflects the current canvas viewport');
    const original = svg.getScreenCTM;
    const start = { ...canvas.viewport };
    hit.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 31, clientX: 20, clientY: 20, bubbles: true }));
    try {
      svg.getScreenCTM = () => null;
      window.dispatchEvent(new Event('resize'));
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 31, clientX: 40, clientY: 20 }));
      expect(canvas.viewport).to.deep.equal(start);

      svg.getScreenCTM = original;
      const inverse = original.call(svg)!.inverse();
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 31, clientX: 40, clientY: 20 }));
      expect(canvas.viewport.x).to.be.closeTo(start.x - 20 * inverse.a * start.zoom, 0.001);
      expect(canvas.viewport.y).to.be.closeTo(start.y - 20 * inverse.b * start.zoom, 0.001);
    } finally {
      svg.getScreenCTM = original;
      window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 31 }));
    }
    const canceled = { ...canvas.viewport };
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 31, clientX: 60, clientY: 20 }));
    expect(canvas.viewport).to.deep.equal(canceled);
  });
});

it('ignores a map click without a screen transform and accepts the next valid click', async () => {
  const { canvas, minimap } = await mounted();
  const svg = minimap.shadowRoot!.querySelector<SVGSVGElement>('[part="map"]')!;
  const original = svg.getScreenCTM;
  canvas.setViewport({ x: 120, y: -60, zoom: 1.5 });
  const start = { ...canvas.viewport };
  const click = () => svg.dispatchEvent(new MouseEvent('click', { clientX: 20, clientY: 20 }));
  try {
    svg.getScreenCTM = () => null;
    click();
    expect(canvas.viewport).to.deep.equal(start);
  } finally {
    svg.getScreenCTM = original;
  }
  click();
  expect(canvas.viewport.x).to.not.equal(start.x);
});

it('ignores map clicks and viewport drags while the map transform cannot be inverted', async () => {
  const { canvas, minimap, hit } = await mounted();
  const map = minimap.shadowRoot!.querySelector<SVGSVGElement>('[part="map"]')!;
  const layer = hit.ownerSVGElement!;
  const originals = [map.getScreenCTM, layer.getScreenCTM] as const;
  const singular = () => new DOMMatrix([0, 0, 0, 0, 0, 0]);
  const throwing = () => ({ inverse() { throw new DOMException('Singular', 'InvalidStateError'); } }) as unknown as DOMMatrix;
  let calls = 0;
  const setViewport = canvas.setViewport;
  canvas.setViewport = function (this: LyraFlowCanvas, ...args: Parameters<LyraFlowCanvas['setViewport']>) {
    calls++;
    return setViewport.apply(this, args);
  };
  const drag = (pointerId: number, unavailable?: () => DOMMatrix) => {
    hit.dispatchEvent(new PointerEvent('pointerdown', { pointerId, clientX: 20, clientY: 20, bubbles: true }));
    if (unavailable) {
      layer.getScreenCTM = unavailable;
      window.dispatchEvent(new Event('resize'));
    }
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId, clientX: 40, clientY: 20 }));
    window.dispatchEvent(new PointerEvent('pointercancel', { pointerId }));
  };
  try {
    for (const unavailable of [singular, throwing]) {
      map.getScreenCTM = layer.getScreenCTM = unavailable;
      map.dispatchEvent(new MouseEvent('click', { clientX: 20, clientY: 20 }));
      drag(41);
      [map.getScreenCTM, layer.getScreenCTM] = originals;
      drag(42, unavailable);
      [map.getScreenCTM, layer.getScreenCTM] = originals;
    }
    expect(calls).to.equal(0);
  } finally {
    [map.getScreenCTM, layer.getScreenCTM] = originals;
    canvas.setViewport = setViewport;
  }
});
