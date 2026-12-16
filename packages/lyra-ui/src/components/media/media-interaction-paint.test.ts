import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LitElement } from 'lit';
import { toRgba } from '../../../test/color-contrast.js';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import { setForcedColors } from '../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../test/wtr-mouse.js';
import '../lr-alert.js';
import '../lr-animated-image.js';
import '../lr-attachment-chip.js';
import '../lr-av-player.js';
import '../lr-image-viewer.js';
import '../lr-chart.js';
import '../lr-sequence-playback.js';
import '../lr-toast-item.js';

const pixel = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="40" height="40"%3E%3C/svg%3E';
type Setup = readonly [tag: string, part: string, props: object, token?: string];

async function mount([tag, part, props, token]: Setup): Promise<HTMLElement> {
  const element = document.createElement(tag) as LitElement;
  Object.assign(element, props);
  if (token) element.style.setProperty(token, 'rgb(200, 0, 0)');
  const host = await fixture<HTMLDivElement>(html`<div style="inline-size: 30rem; padding: 2rem">${element}</div>`);
  const target = () => host.firstElementChild!.shadowRoot!.querySelector<HTMLElement>(`[part~="${part}"]`);
  await waitUntil(() => target() !== null && target()!.getBoundingClientRect().width > 0, `${tag} renders ${part}`);
  return target()!;
}

describe('pressed fill follows an authored hover fill', () => {
  for (const setup of [
    ['lr-chart', 'legend-item', { labels: ['A'], datasets: [{ label: 'One', data: [1] }, { label: 'Two', data: [2] }] }, '--lr-chart-legend-item-hover-bg'],
    ['lr-alert', 'close-button', { open: true, closable: true, textContent: 'Saved' }, '--lr-alert-close-hover-bg'],
    ['lr-toast-item', 'close-button', { duration: 0, textContent: 'Saved' }, '--lr-toast-close-button-hover-bg'],
    ['lr-animated-image', 'play-button', { src: pixel, alt: 'Loop' }, '--lr-animated-image-play-button-hover-bg'],
    ['lr-attachment-chip', 'remove-button', { filename: 'a.txt', removable: true }, '--lr-attachment-chip-action-hover-bg'],
  ] as readonly Setup[]) {
    it(`${setup[0]} ${setup[1]}`, async function () {
      this.timeout(20000);
      const target = await mount(setup);
      const fill = () => toRgba(getComputedStyle(target).backgroundColor);
      try {
        await hoverUntilMatched(target, 'the pointer reaches the control');
        await waitUntil(() => { const [r, g, b] = fill(); return r === 200 && g === 0 && b === 0; }, 'the hover fill paints', { timeout: 4000 });
        await sendMouse({ type: 'down' });
        await waitUntil(() => target.matches(':active') && fill()[0] !== 200, 'the press paints its own fill', { timeout: 4000 });
        // Let the fill transition finish, then expect a step from the authored red, not a default tint.
        await Promise.all(target.getAnimations().map((animation) => animation.finished.catch(() => undefined)));
        const [r, g, b, a] = fill();
        expect(a).to.equal(255);
        expect(r - Math.max(g, b)).to.be.greaterThan(100);
      } finally {
        await resetMouse();
      }
    });
  }
});

describe('forced-colors focus ring survives hover', () => {
  for (const setup of [
    ['lr-av-player', 'rate-select', { src: 'data:,', playbackRates: [1, 2] }],
    ['lr-image-viewer', 'rotate-button', { src: pixel, alt: 'Dot' }],
    ['lr-sequence-playback', 'rate', { itemCount: 5, withRate: true }],
  ] as readonly Setup[]) {
    it(`${setup[0]} ${setup[1]}`, async function () {
      this.timeout(20000);
      const target = await mount(setup);
      await setForcedColors('active');
      try {
        if (!matchMedia('(forced-colors: active)').matches) return;
        await focusByKeyboard(target);
        const ring = getComputedStyle(target);
        const focused = [ring.outlineStyle, ring.outlineWidth];
        expect(Number.parseFloat(focused[1]!)).to.be.at.least(2);
        await hoverUntilMatched(target, 'the pointer reaches the focused control');
        expect(target.matches(':focus-visible')).to.equal(true);
        expect([getComputedStyle(target).outlineStyle, getComputedStyle(target).outlineWidth]).to.deep.equal(focused);
      } finally {
        await resetMouse();
        await setForcedColors('none');
      }
    });
  }
});
