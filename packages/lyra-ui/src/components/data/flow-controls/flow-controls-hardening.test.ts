import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-flow-canvas.js';
import '../../lr-flow-controls.js';
import type { LyraFlowControls } from '../../lr-flow-controls.js';
import type { LyraFlowCanvas, FlowNode } from '../../lr-flow-canvas.js';

const nodes: FlowNode[] = [{ id: 'a', position: { x: 0, y: 0 } }];
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const button = (el: LyraFlowControls, part: string) =>
  el.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${part}"]`)!;

it('binds a for target written synchronously after connection, before the first update', async () => {
  const root = await fixture<HTMLElement>(html`<div><lr-flow-canvas id="late-for"></lr-flow-canvas></div>`);
  const canvas = root.querySelector<LyraFlowCanvas>('lr-flow-canvas')!;
  canvas.nodes = nodes;
  await canvas.updateComplete;
  const controls = document.createElement('lr-flow-controls') as LyraFlowControls;
  root.append(controls);
  controls.for = 'late-for';
  await controls.updateComplete;
  await frame();
  await controls.updateComplete;
  expect(button(controls, 'fit').disabled).to.equal(false);
  expect(button(controls, 'zoom-out').disabled).to.equal(false);
  const before = canvas.viewport.zoom;
  button(controls, 'zoom-out').click();
  expect(canvas.viewport.zoom).to.be.lessThan(before);
});

it('does not drive viewport methods once the canvas locks before the next snapshot', async () => {
  const canvas = await fixture<LyraFlowCanvas>(html`
    <lr-flow-canvas style="width:400px;height:300px"><lr-flow-controls slot="bottom-start"></lr-flow-controls></lr-flow-canvas>
  `);
  canvas.nodes = nodes;
  await canvas.updateComplete;
  await frame();
  const controls = canvas.querySelector<LyraFlowControls>('lr-flow-controls')!;
  await controls.updateComplete;
  expect(button(controls, 'zoom-in').disabled).to.equal(false);
  const calls: string[] = [];
  const target = canvas as unknown as Record<string, unknown>;
  for (const method of ['zoomIn', 'zoomOut', 'fit']) target[method] = () => calls.push(method);
  try {
    canvas.readonly = true;
    for (const part of ['zoom-in', 'zoom-out', 'fit']) button(controls, part).click();
    expect(calls).to.deep.equal([]);
  } finally {
    for (const method of ['zoomIn', 'zoomOut', 'fit']) delete target[method];
  }
});

it('forwards a host aria-describedby onto the semantic group', async () => {
  const root = await fixture<HTMLElement>(html`<div>
    <p id="controls-hint">Use these buttons to frame the workflow.</p>
    <lr-flow-canvas><lr-flow-controls slot="bottom-start" aria-describedby="controls-hint"></lr-flow-controls></lr-flow-canvas>
  </div>`);
  const controls = root.querySelector<LyraFlowControls>('lr-flow-controls')!;
  await controls.updateComplete;
  const base = controls.shadowRoot!.querySelector('[part="base"]') as HTMLElement & { ariaDescribedByElements?: Element[] | null };
  const hint = root.querySelector('#controls-hint')!;
  if (Reflect.has(base, 'ariaDescribedByElements')) {
    await waitUntil(() => (base.ariaDescribedByElements ?? []).includes(hint), 'the host description never reached the group');
  } else {
    await waitUntil(() => (base.getAttribute('aria-describedby') ?? '').includes('controls-hint'), 'no fallback description');
  }
});
