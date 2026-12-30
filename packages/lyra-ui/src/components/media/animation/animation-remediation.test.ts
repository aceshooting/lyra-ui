import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-animation.js';
import type { LyraAnimation } from '../../lr-animation.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { setAnimation } from '../../../utilities/animation-registry.js';
import { LYRA_ANIMATION_NAMES, resolveCatalogAnimation } from './animation-catalog.js';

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

  it('reports lr-finish again when a finished reduced-motion animation is replayed', async () => {
    await setReducedMotion('reduce');
    try {
      const { el, events } = await mountAnimation((element) => {
        element.name = 'fade-in';
        element.iterations = 1;
        element.play = true;
      });
      await waitUntil(() => events.includes('finish'), 'first lr-finish never fired');
      await el.updateComplete;
      el.start();
      await waitUntil(() => events.filter((event) => event === 'finish').length === 2, 'the replay never finished');
      await el.updateComplete;
      expect([el.play, events.join()]).to.deep.equal([false, 'start,finish,start,finish']);
      el.remove();
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  for (const instant of ['reduced motion', 'a disabled registration', 'a zero duration'] as const) {
    it(`finishes a replay started by its own lr-finish listener under ${instant}`, async () => {
      await setReducedMotion(instant === 'reduced motion' ? 'reduce' : 'no-preference');
      let cleanup = (): void => {};
      let replays = 0;
      const { el, events } = await mountAnimation((element) => {
        element.name = 'fade-in';
        element.iterations = 1;
        if (instant === 'a zero duration') element.duration = 0;
        if (instant === 'a disabled registration') cleanup = setAnimation(element, 'animation.fade-in', { keyframes: [] });
        element.play = true;
        element.addEventListener('lr-finish', () => { if (++replays === 1) element.start(); });
      });
      try {
        await waitUntil(() => replays === 2, 'the synchronous replay never finished');
        await el.updateComplete;
        expect([el.play, events.join()]).to.deep.equal([false, 'start,finish,start,finish']);
      } finally {
        cleanup();
        el.remove();
        await setReducedMotion('no-preference');
      }
    });
  }

  it('snaps a disabled registration to its end at playback rate 0 without reduced motion', async () => {
    await setReducedMotion('no-preference');
    let cleanup = (): void => {};
    const { el, events } = await mountAnimation((element) => {
      element.name = 'fade-in';
      element.playbackRate = 0;
      element.play = true;
      cleanup = setAnimation(element, 'animation.fade-in', { keyframes: [] });
    });
    try {
      await waitUntil(() => events.includes('finish'), 'lr-finish never fired');
      expect(el.play).to.equal(false);
    } finally {
      cleanup();
      el.remove();
    }
  });

  it('keeps a cancel made by an lr-start listener, started later or mounted playing under reduced motion', async () => {
    await setReducedMotion('no-preference');
    const later = await mountAnimation((element) => {
      element.name = 'fade-in';
      element.duration = 10000;
      element.iterations = 1;
      element.addEventListener('lr-start', () => element.cancel());
    });
    const target = later.el.firstElementChild!;
    later.el.start();
    await later.el.updateComplete;
    await aTimeout(50);
    await later.el.updateComplete;
    expect([target.getAnimations().length, later.el.play]).to.deep.equal([0, false]);
    later.el.remove();
    await setReducedMotion('reduce');
    try {
      const mounted = await mountAnimation((element) => {
        element.name = 'fade-in';
        element.iterations = 1;
        element.play = true;
        element.addEventListener('lr-start', () => element.cancel());
      });
      await aTimeout(50);
      expect(mounted.events).to.deep.equal(['start']);
      mounted.el.remove();
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('creates its animation on reconnect after a visibility option changed while detached', async () => {
    const { el } = await mountAnimation((element) => {
      element.name = 'fade-in';
      element.duration = 10000;
      element.iterations = 1;
      element.play = true;
    });
    const target = el.firstElementChild!;
    const parent = el.parentNode!;
    await waitUntil(() => target.getAnimations().length === 1, 'the first animation never started');
    el.remove();
    await aTimeout(0);
    expect(target.getAnimations().length).to.equal(0);
    el.rootMargin = '5px';
    await el.updateComplete;
    await aTimeout(0);
    parent.appendChild(el);
    await el.updateComplete;
    await waitUntil(() => target.getAnimations().length === 1, 'the reconnect never rebuilt the animation');
    el.remove();
  });

  it('survives hostile keyframes, root and easing values', async () => {
    const revocable = Proxy.revocable([] as Keyframe[], {});
    revocable.revoke();
    const hostile = new Proxy({}, { get() { throw new Error('hostile'); }, getPrototypeOf() { throw new Error('hostile'); } });
    const throwingString = { toString() { throw new Error('hostile'); } };
    const cases: Array<[string, (element: LyraAnimation) => void]> = [
      ['revoked keyframes', (element) => { element.keyframes = revocable.proxy; }],
      ['symbol easing', (element) => { element.easing = Symbol('easing') as unknown as string; }],
      ['throwing easing', (element) => { element.easing = throwingString as unknown as string; }],
      ['hostile root', (element) => { element.root = hostile as unknown as Element; element.playOnVisible = true; }],
    ];
    for (const [label, configure] of cases) {
      const { el } = await mountAnimation((element) => {
        element.name = 'fade-in';
        element.duration = 10000;
        element.iterations = 1;
        element.play = true;
        configure(element);
      });
      await el.updateComplete;
      await aTimeout(0);
      expect(el.firstElementChild!.getAnimations().length, label).to.equal(1);
      el.remove();
    }
  });

  it('normalizes timing-preset writes and attributes to the declared set', async () => {
    const el = await fixture<LyraAnimation>(html`<lr-animation name="fade-in"><p>Content</p></lr-animation>`);
    expect(el.getAttribute('timing-preset')).to.equal('custom');
    el.setAttribute('timing-preset', 'bogus');
    await el.updateComplete;
    expect([el.timingPreset, el.getAttribute('timing-preset')]).to.deep.equal(['custom', 'custom']);
    el.timingPreset = 'fast';
    await el.updateComplete;
    expect([el.timingPreset, el.getAttribute('timing-preset')]).to.deep.equal(['fast', 'fast']);
    el.timingPreset = 'sideways' as LyraAnimation['timingPreset'];
    await el.updateComplete;
    expect([el.timingPreset, el.getAttribute('timing-preset')]).to.deep.equal(['custom', 'custom']);
    el.setAttribute('timing-preset', 'base');
    el.removeAttribute('timing-preset');
    await el.updateComplete;
    expect(el.timingPreset).to.equal('custom');
  });
});

describe('directional catalog names', () => {
  /** The sign of a movement on both axes, read from its `translate()`. */
  const signs = (transform: unknown): number[] =>
    /^translate\((.*?), (.*?)\)(?= |$)/.exec(String(transform))!.slice(1).map((part) =>
      part === '0' ? 0 : Math.sign(Number(/-?\d+/.exec(part)![0])));
  // Where the name points. An entry named up or down starts on the other side of it.
  const points: Record<string, readonly [number, number]> = {
    Up: [0, -1], Down: [0, 1], Left: [-1, 0], Right: [1, 0],
    TopLeft: [-1, -1], TopRight: [1, -1], BottomLeft: [-1, 1], BottomRight: [1, 1],
  };
  const pattern = /^(fade|slide|zoom|back|bounce)(In|Out)(Up|Down|Left|Right|(?:Top|Bottom)(?:Left|Right))(?:Big)?$/;

  it('move an exit towards its name and an entry from where it comes', () => {
    const names = LYRA_ANIMATION_NAMES.filter((name) => pattern.test(name));
    expect(names.length).to.equal(56);
    for (const name of names) {
      const [, , way, direction] = pattern.exec(name)!;
      const [x, y] = points[direction!]!;
      const frames = resolveCatalogAnimation(name)!;
      const vertical = direction === 'Up' || direction === 'Down';
      expect(signs((way === 'In' ? frames[0] : frames.at(-1))!['transform']), name)
        .to.deep.equal(way === 'In' && vertical ? [x, -y] : [x, y]);
    }
  });

  it('turn a corner around the bottom corner they name', () => {
    for (const [corner, entry, exit] of [
      ['DownLeft', -45, 45], ['DownRight', 45, -45], ['UpLeft', 45, -45], ['UpRight', -45, 45],
    ] as const) {
      for (const [name, frame, angle] of [[`rotateIn${corner}`, 0, entry], [`rotateOut${corner}`, 1, exit]] as const) {
        const frames = resolveCatalogAnimation(name)!;
        expect(frames[frame]!['transform'], name).to.equal(`rotate(${angle}deg)`);
        expect(frames.map((keyframe) => keyframe['transformOrigin']), name)
          .to.deep.equal(Array(2).fill(corner.endsWith('Left') ? 'left bottom' : 'right bottom'));
      }
    }
  });
});

it('animates a form whose fields are named like DOM members, and accepts it as the visibility root', async () => {
  await setReducedMotion('no-preference');
  const form = document.createElement('form');
  form.innerHTML = ['getAttribute', 'animate', 'ownerDocument', 'nodeType', 'localName'].map((name) => `<input name="${name}">`).join('');
  const el = document.createElement('lr-animation');
  Object.assign(el, { name: 'fade-in', play: true, duration: 10000, root: form });
  el.append(form);
  let starts = 0;
  el.addEventListener('lr-start', () => { starts += 1; });
  const original = window.IntersectionObserver;
  const roots: unknown[] = [];
  window.IntersectionObserver = class extends original {
    constructor(callback: IntersectionObserverCallback, init?: IntersectionObserverInit) {
      super(callback, init);
      roots.push(init?.root);
    }
  };
  try {
    (await fixture<HTMLElement>(html`<div></div>`)).append(el);
    await el.updateComplete;
    await waitUntil(() => starts === 1, 'lr-start never fired');
    expect(Element.prototype.getAnimations.call(form).length).to.equal(1);
    el.playOnVisible = true;
    await el.updateComplete;
    await waitUntil(() => roots.length > 0, 'no observer');
    expect(roots.every((root) => root === form)).to.equal(true);
  } finally {
    window.IntersectionObserver = original;
  }
});

it('plays once for a negative iterations value and keeps zero and Infinity', async () => {
  await setReducedMotion('no-preference');
  const el = await fixture<LyraAnimation>(html`<lr-animation name="fade-in" play duration="10000"><div>x</div></lr-animation>`);
  for (const [authored, used] of [[-1, 1], [-Infinity, 1], [0, 0], [Infinity, Infinity]] as const) {
    el.iterations = authored;
    await el.updateComplete;
    const target = el.querySelector('div')!;
    const [animation] = target.getAnimations();
    // A finished animation of zero iterations is no longer listed.
    expect(animation?.effect?.getTiming().iterations ?? 0, String(authored)).to.equal(used);
  }
});

it('falls back to 0px rootMargin on the first observer attempt for blank or non-string margins', async () => {
  const original = window.IntersectionObserver;
  const margins: Array<string | undefined> = [];
  window.IntersectionObserver = class extends original {
    constructor(callback: IntersectionObserverCallback, init?: IntersectionObserverInit) {
      // Record before super() so a rejected first attempt cannot be hidden by the fallback retry.
      margins.push(init?.rootMargin);
      super(callback, init);
    }
  };
  try {
    const el = await fixture<LyraAnimation>(html`<lr-animation name="fade-in" play-on-visible root-margin="   "><div>x</div></lr-animation>`);
    await waitUntil(() => margins.length >= 1);
    expect(margins).to.deep.equal(['0px']);
    margins.length = 0;
    Reflect.set(el, 'rootMargin', null);
    await el.updateComplete;
    await waitUntil(() => margins.length >= 1);
    expect(margins).to.deep.equal(['0px']);
  } finally {
    window.IntersectionObserver = original;
  }
});
