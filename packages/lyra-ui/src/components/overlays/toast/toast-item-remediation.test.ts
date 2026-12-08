import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../lr-toast-item.js';
import type { LyraToastItem } from '../../lr-toast-item.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

function part(el: LyraToastItem, name: string): CSSStyleDeclaration {
  return getComputedStyle(el.shadowRoot!.querySelector(`[part~="${name}"]`)!);
}

/** Active time of the ring animation, in ms of countdown it currently shows. */
function ringActiveMs(el: LyraToastItem, duration: number): number {
  const indicator = el.shadowRoot!.querySelector<SVGCircleElement>('[part="progress-ring__indicator"]')!;
  return Number(indicator.getAnimations()[0]?.effect?.getComputedTiming().progress) * duration;
}

describe('lr-toast-item remediation', () => {
  it('keeps the paused progress ring on the countdown across re-renders and duration changes', async function () {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) this.skip();
    const el = await fixture<LyraToastItem>(
      html`<lr-toast-item duration="20000" style="--lr-toast-show-duration: 0ms">Ring</lr-toast-item>`,
    );
    await waitUntil(() => el.hasAttribute('data-visible'), 'toast visible');
    // wait-reason: real countdown time must accumulate before the pause so a double count shows
    await aTimeout(300);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[part="close-button"]')!);
    const paused = ringActiveMs(el, 20000);
    expect(paused, 'the ring advanced before the focus pause').to.be.greaterThan(200);

    el.variant = 'success';
    await el.updateComplete;
    expect(ringActiveMs(el, 20000) - paused, 'an unrelated re-render keeps the ring in place').to.be.lessThan(100);

    el.duration = 40000;
    await el.updateComplete;
    expect(ringActiveMs(el, 40000) - paused, 'a new duration restarts the ring at the elapsed time').to.be.lessThan(100);
  });

  it('keeps the accent bar and the progress ring readable under forced colors', async () => {
    let active = false;
    try {
      await setForcedColors('active');
      active = matchMedia('(forced-colors: active)').matches;
    } catch {
      active = false;
    }
    try {
      if (!active) return;
      const el = await fixture<LyraToastItem>(html`<lr-toast-item duration="20000">Forced</lr-toast-item>`);
      await waitUntil(() => el.hasAttribute('data-visible'), 'toast visible');
      const probe = document.createElement('span');
      probe.style.setProperty('forced-color-adjust', 'none');
      probe.style.backgroundColor = 'Highlight';
      document.body.append(probe);
      const highlight = getComputedStyle(probe).backgroundColor;
      probe.remove();
      expect(part(el, 'accent').backgroundColor).to.equal(highlight);
      expect(part(el, 'progress-ring__track').stroke).to.not.equal(part(el, 'progress-ring__indicator').stroke);
    } finally {
      await setForcedColors('none');
    }
  });

  it('paints a disabled slotted action as unavailable', async () => {
    const el = await fixture<LyraToastItem>(
      html`<lr-toast-item duration="0">Saved <button disabled>Undo</button><button>Redo</button></lr-toast-item>`,
    );
    const [disabled, enabled] = [...el.querySelectorAll('button')];
    expect(getComputedStyle(disabled!).cursor).to.equal('not-allowed');
    expect(Number(getComputedStyle(disabled!).opacity)).to.be.lessThan(1);
    expect(getComputedStyle(enabled!).cursor).to.equal('pointer');
    expect(getComputedStyle(enabled!).opacity).to.equal('1');
  });

  it('rebinds announcements and drops prior-document focus return across document adoption', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <button type="button">Origin</button>
      <lr-toast-item duration="0" style="--lr-toast-show-duration: 0ms; --lr-toast-hide-duration: 0ms">Initial</lr-toast-item>
      <iframe title="Adopted toast host"></iframe>
    </div>`);
    const origin = wrapper.querySelector('button')!;
    const item = wrapper.querySelector<LyraToastItem>('lr-toast-item')!;
    const frame = wrapper.querySelector('iframe')!;
    const foreign = frame.contentDocument!;
    await waitUntil(() => item.hasAttribute('data-visible'), 'toast visible before adoption');
    await focusByKeyboard(origin);
    await focusByKeyboard(item.shadowRoot!.querySelector<HTMLElement>('[part="close-button"]')!);

    foreign.body.append(foreign.adoptNode(item));
    await item.updateComplete;
    item.textContent = 'Adopted notice';
    await waitUntil(
      () => sinkTexts('polite', foreign).includes('Adopted notice'),
      'adopted toast announces through the new document sink',
    );
    await item.hide();
    expect(document.activeElement === origin).to.equal(false);
  });
});
