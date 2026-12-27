import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-responsive-panel.js';
import type { LyraResponsivePanel } from './responsive-panel.class.js';

const mount = (breakpoint: string): Promise<HTMLElement> => fixture<HTMLElement>(html`<div style="inline-size: 600px">
  <lr-responsive-panel style="display: block; width: 600px" overlay-breakpoint=${breakpoint} label="Panel">Body</lr-responsive-panel></div>`);
const panel = (wrapper: HTMLElement): LyraResponsivePanel => wrapper.querySelector<LyraResponsivePanel>('lr-responsive-panel')!;

it('follows viewport, root and own-font breakpoints and releases each measurement', async () => {
  const wrapper = await mount('1rem');
  const el = panel(wrapper);
  await waitUntil(() => el.effectiveMode === 'inline', 'rem breakpoint');
  el.overlayBreakpoint = '10em';
  await el.updateComplete;
  el.style.fontSize = '1px';
  await nextFrame();
  el.style.fontSize = '';
  el.overlayBreakpoint = '2em';
  el.overlayBreakpoint = '1vh';
  await el.updateComplete;
  window.dispatchEvent(new Event('resize'));
  el.overlayBreakpoint = '10000vw';
  await el.updateComplete;
  await waitUntil(() => el.effectiveMode === 'overlay', 'vw breakpoint');
  window.dispatchEvent(new Event('resize'));
  el.mode = 'inline';
  await el.updateComplete;
  el.mode = 'auto';
  el.overlayBreakpoint = 'nonsense';
  await el.updateComplete;
  el.remove();
  await nextFrame();
  expect(el.isConnected).to.equal(false);
});

it('drops a measurement that a newer one replaced while hydration held it back', async () => {
  const wrapper = await mount('400px');
  const el = panel(wrapper);
  await waitUntil(() => el.effectiveMode === 'inline', 'the wide panel is inline');
  await nextFrame();
  const held: Array<() => void> = [];
  // What the base class does until the hydrating render has finished.
  const queue = el as unknown as { updateBrowserDerivedState?: (update: () => void) => void };
  queue.updateBrowserDerivedState = (update) => { held.push(update); };
  el.style.width = '320px';
  await waitUntil(() => held.length > 0, 'the narrow size is held back');
  el.style.width = '600px';
  el.overlayBreakpoint = '401px';
  await el.updateComplete;
  await nextFrame();
  await nextFrame();
  delete queue.updateBrowserDerivedState;
  for (const update of held) update();
  await el.updateComplete;
  expect(el.effectiveMode).to.equal('inline');
});

it('measures a panel that is shown again before its new size is reported', async () => {
  const wrapper = await mount('400px');
  const el = panel(wrapper);
  el.style.width = '320px';
  await waitUntil(() => el.effectiveMode === 'overlay', 'the narrow panel is an overlay');
  const internals = el as unknown as { allocationInlineSize?: number; onBreakpointUnitChange(): void };
  // WebKit reports no size for a panel that is hidden in the frame that reported the last one.
  await nextFrame();
  await nextFrame();
  wrapper.style.display = 'none';
  await waitUntil(() => internals.allocationInlineSize === 0, 'the hidden size arrives');
  el.style.width = '600px';
  wrapper.style.display = '';
  internals.onBreakpointUnitChange();
  // Runs after the scheduled measurement and before the observer of the same frame.
  const mode = await new Promise<string>((resolve) => { requestAnimationFrame(() => resolve(el.effectiveMode)); });
  expect(mode).to.equal('inline');
});
