import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { ReactiveControllerHost } from 'lit';
import { highlightHitAreasOverlap, RegionHitTargetsController, type RegionRect } from './region-hit-targets.js';

it('assumes an overlap for a layout too dense to compare', () => {
  const pile = (count: number): RegionRect[] => Array.from({ length: count }, () => ({ x: 1, y: 1, width: 1, height: 1 }));
  const far: RegionRect[] = [{ x: 90, y: 90, width: 1, height: 1 }];
  const frame = { width: 1000, height: 1000 };
  expect(highlightHitAreasOverlap([pile(100), far], frame, 10)).to.equal(false);
  expect(highlightHitAreasOverlap([pile(2200), far], frame, 10)).to.equal(true);
});

it('returns to the action list when a resize finds fewer than two regions left', async () => {
  const element = await fixture<HTMLDivElement>(html`<div style="--lr-icon-button-size: 20px"><div style="inline-size: 400px; block-size: 400px"></div></div>`);
  const frame = element.firstElementChild as HTMLElement;
  const host = Object.assign(element, {
    addController: () => {}, removeController: () => {}, requestUpdate: () => {}, updateComplete: Promise.resolve(true),
  }) as unknown as ReactiveControllerHost & HTMLElement;
  let rects: RegionRect[] = [{ x: 0, y: 0, width: 5, height: 5 }, { x: 80, y: 80, width: 5, height: 5 }];
  const controller = new RegionHitTargetsController(host, () => rects);
  controller.bind(frame);
  await waitUntil(() => !controller.showActions(2), 'far regions stay on the image');
  rects = rects.slice(0, 1);
  frame.style.inlineSize = '300px';
  await waitUntil(() => controller.showActions(2));
  expect(controller.showActions(1)).to.equal(false);
  controller.hostDisconnected();
});
