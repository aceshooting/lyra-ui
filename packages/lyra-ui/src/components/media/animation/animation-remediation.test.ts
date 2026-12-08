import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-animation.js';
import type { LyraAnimation } from '../../lr-animation.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { setAnimation } from '../../../utilities/animation-registry.js';

for (const reduced of [false, true]) {
  it(`creates one initial playing animation and start lifecycle (reduced motion ${reduced})`, async () => {
    await setReducedMotion(reduced ? 'reduce' : 'no-preference');
    const parent = await fixture<HTMLDivElement>(html`<div></div>`);
    const el = document.createElement('lr-animation');
    el.name = 'fade-in';
    el.play = true;
    el.duration = 10000;
    el.iterations = 1;
    const target = document.createElement('div');
    target.textContent = 'Animated content';
    const animate = target.animate.bind(target);
    let created = 0;
    target.animate = (...args) => { created += 1; return animate(...args); };
    const events: string[] = [];
    el.addEventListener('lr-start', () => events.push('start'));
    el.addEventListener('lr-finish', () => events.push('finish'));
    el.append(target);
    try {
      parent.append(el);
      await el.updateComplete;
      await waitUntil(() => events.includes('start'), 'lr-start never fired');
      if (reduced) await waitUntil(() => events.includes('finish'));
      expect(created).to.equal(1);
      expect(events).to.deep.equal(reduced ? ['start', 'finish'] : ['start']);
      if (!reduced) expect(target.getAnimations().length).to.equal(1);
      else el.start();
      if (!reduced) el.duration = 20000;
      await el.updateComplete;
      const starts = (): number => events.filter((event) => event === 'start').length;
      await waitUntil(() => starts() === 2, 'second lr-start never fired');
      expect(starts()).to.equal(2);
      el.remove();
      await aTimeout(0);
      el.play = true;
      parent.append(el);
      await el.updateComplete;
      await waitUntil(() => starts() === 3, 'third lr-start never fired');
      expect(starts()).to.equal(3);
    } finally {
      el.remove();
      await setReducedMotion('no-preference');
    }
  });
}

/** Mounts a playing-or-paused `lr-animation` around one child and records its lifecycle events. */
async function mountAnimation(configure: (el: LyraAnimation) => void): Promise<{ el: LyraAnimation; events: string[] }> {
  const parent = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-animation');
  configure(el);
  el.append(Object.assign(document.createElement('div'), { textContent: 'Animated content' }));
  const events: string[] = [];
  el.addEventListener('lr-start', () => events.push('start'));
  el.addEventListener('lr-finish', () => events.push('finish'));
  parent.append(el);
  await el.updateComplete;
  return { el, events };
}

/** Records every observer configuration the browser accepted. Restore with the returned function. */
function recordIntersectionObservers(): { created: IntersectionObserverInit[]; restore: () => void } {
  const Original = window.IntersectionObserver;
  const created: IntersectionObserverInit[] = [];
  window.IntersectionObserver = class extends Original {
    constructor(callback: IntersectionObserverCallback, init?: IntersectionObserverInit) {
      super(callback, init);
      created.push(init ?? {});
    }
  };
  return { created, restore: () => { window.IntersectionObserver = Original; } };
}

describe('lr-animation remediation', () => {
  it('snaps a zero-rate animation to its end under reduced motion, mounted playing or started later', async () => {
    await setReducedMotion('reduce');
    try {
      for (const startLater of [false, true]) {
        const { el, events } = await mountAnimation((element) => {
          element.name = 'fade-in';
          element.playbackRate = 0;
          element.play = !startLater;
        });
        if (startLater) el.start();
        await waitUntil(() => events.includes('finish'), `lr-finish never fired (started later: ${startLater})`);
        expect(events).to.deep.equal(['start', 'finish']);
        el.remove();
      }
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('keeps the zero-time lifecycle for a disabled registration whose timing the browser rejects', async () => {
    await setReducedMotion('no-preference');
    let cleanup = (): void => {};
    const { el, events } = await mountAnimation((element) => {
      element.name = 'fade-in';
      element.play = true;
      cleanup = setAnimation(element, 'animation.fade-in', { keyframes: [], options: { easing: 'not-an-easing' } });
    });
    try {
      await waitUntil(() => events.includes('finish'), 'lr-finish never fired');
      expect(events).to.deep.equal(['start', 'finish']);
    } finally {
      cleanup();
      el.remove();
    }
  });

  it('rebuilds a slide preset for a late-slotted target on the first inherited direction flip', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div dir="ltr"></div>`);
    const el = document.createElement('lr-animation');
    el.name = 'slide-in-start';
    el.duration = 10000;
    wrapper.append(el);
    await el.updateComplete;
    const target = document.createElement('p');
    target.textContent = 'Late content';
    el.append(target);
    const leadingTransform = (): string => {
      const [animation] = target.getAnimations();
      return String((animation?.effect as KeyframeEffect | null)?.getKeyframes()[0]?.['transform'] ?? '');
    };
    await waitUntil(() => leadingTransform() !== '', 'the late target never animated');
    const ltr = leadingTransform();
    wrapper.dir = 'rtl';
    await waitUntil(() => leadingTransform() !== '' && leadingTransform() !== ltr, 'the preset never mirrored');
  });

  it('restores the default root margin, keeping the thresholds, when root-margin is removed', async () => {
    const { created, restore } = recordIntersectionObservers();
    try {
      const el = await fixture<LyraAnimation>(html`<lr-animation name="fade-in" play-on-visible-repeat play-on-visible
        root-margin="10px" .threshold=${[0.5]}><p>Content</p></lr-animation>`);
      await aTimeout(0);
      el.removeAttribute('root-margin');
      await el.updateComplete;
      await aTimeout(0);
      expect(el.rootMargin).to.equal('0px');
      const last = created[created.length - 1]!;
      expect([last.rootMargin, last.threshold]).to.deep.equal(['0px', [0.5]]);
    } finally {
      restore();
    }
  });

  it('keeps its observer when the published threshold snapshot is assigned back', async () => {
    const { created, restore } = recordIntersectionObservers();
    try {
      const el = await fixture<LyraAnimation>(html`<lr-animation name="fade-in" play-on-visible-repeat play-on-visible
        .threshold=${[0, 0.5]}><p>Content</p></lr-animation>`);
      await aTimeout(0);
      const before = created.length;
      const snapshot = el.threshold;
      el.threshold = el.threshold;
      await el.updateComplete;
      await aTimeout(0);
      expect([created.length - before, el.threshold === snapshot]).to.deep.equal([0, true]);
    } finally {
      restore();
    }
  });
});
