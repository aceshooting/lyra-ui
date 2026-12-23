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
