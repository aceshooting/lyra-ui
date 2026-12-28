import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, html, oneEvent, aTimeout, waitUntil } from '@open-wc/testing';
import '../../lr-animated-image.js';
import type { LyraAnimatedImage } from '../../lr-animated-image.js';
import { LYRA_DEFAULT_STRINGS } from '../../../internal/localization.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { resolvedColorIn } from '../../../../test/shadow-style.js';

// A real, valid 1x1 pixel PNG -- loaded through a genuine <img> decode in the
// Chromium `wtr` launches (not mocked), so `load`/`naturalWidth`/etc. are all
// real browser-produced values, without depending on external network access.
const DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const BROKEN_DATA_URI = 'data:image/png;base64,not-a-valid-png';

/** Sets `el.src` and awaits the resulting real `lr-load`, registering the
 *  listener before the assignment per this repo's `oneEvent`-races-dispatch
 *  convention. */
async function loaded(el: LyraAnimatedImage, src = DATA_URI): Promise<void> {
  const ev = oneEvent(el, 'lr-load');
  el.src = src;
  await ev;
  await el.updateComplete;
}

it('clears a loaded image when src is removed and decodes a later restored source', async () => {
  const el = await fixture<LyraAnimatedImage>(html`<lr-animated-image alt="Preview"></lr-animated-image>`);
  const first = oneEvent(el, 'lr-load');
  el.setAttribute('src', DATA_URI); await first; await el.updateComplete;
  expect(el.hasAttribute('data-loaded')).to.equal(true);
  let errors = 0;
  el.addEventListener('lr-error', () => { errors++; });
  el.removeAttribute('src'); await el.updateComplete;
  expect(el.shadowRoot!.querySelector('img')!.getAttribute('src')).to.equal(null);
  expect(el.hasAttribute('data-loaded')).to.equal(false);
  expect(errors).to.equal(0);
  const restored = oneEvent(el, 'lr-load');
  el.setAttribute('src', DATA_URI); await restored; await el.updateComplete;
  expect(el.shadowRoot!.querySelector('img')!.naturalWidth).to.equal(1);
  expect(el.hasAttribute('data-loaded')).to.equal(true);
  expect(errors).to.equal(0);
});

/** Stubs `window.matchMedia('(prefers-reduced-motion: reduce)')` with a
 *  controllable fake `MediaQueryList` so reduced-motion arbitration is
 *  deterministic instead of depending on the ambient CI environment. Restore
 *  via `.restore()` in a `finally` block. */
function stubReducedMotion(initialMatches: boolean, ownerWindow: Window = window) {
  const original = ownerWindow.matchMedia;
  let matches = initialMatches;
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const fakeList = {
    get matches() {
      return matches;
    },
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: (_type: string, cb: (event: MediaQueryListEvent) => void) => listeners.add(cb),
    removeEventListener: (_type: string, cb: (event: MediaQueryListEvent) => void) => listeners.delete(cb),
  } as unknown as MediaQueryList;

  ownerWindow.matchMedia = ((query: string) =>
    query === '(prefers-reduced-motion: reduce)' ? fakeList : original(query)) as typeof window.matchMedia;

  return {
    restore(): void {
      ownerWindow.matchMedia = original;
    },
    listenerCount(): number { return listeners.size; },
    fire(nextMatches: boolean): void {
      matches = nextMatches;
      const event = { matches: nextMatches, media: fakeList.media } as MediaQueryListEvent;
      listeners.forEach((cb) => cb(event));
    },
  };
}

it('rebinds reduced-motion work to the adopted owner window and cleans up symmetrically', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const parentMotion = stubReducedMotion(false);
  const frameMotion = stubReducedMotion(true, frameWindow);
  const el = document.createElement('lr-animated-image') as LyraAnimatedImage;
  el.alt = 'Adopted image';
  el.play = true;

  try {
    document.body.append(el);
    await el.updateComplete;
    expect(el.playing).to.be.true;
    expect(parentMotion.listenerCount()).to.equal(1);
    expect(frameMotion.listenerCount()).to.equal(0);

    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    await aTimeout(0);
    expect(parentMotion.listenerCount()).to.equal(0);
    expect(frameMotion.listenerCount()).to.equal(1);
    expect(el.playing).to.be.false;

    el.remove();
    expect(frameMotion.listenerCount()).to.equal(0);
  } finally {
    el.remove();
    parentMotion.restore();
    frameMotion.restore();
    frame.remove();
  }
});

describe('default render / freeze-frame state', () => {
  it('defaults to not playing; once loaded, canvas is exposed and image is aria-hidden', async () => {
    const el = (await fixture(html`<lr-animated-image alt="Pixel"></lr-animated-image>`)) as LyraAnimatedImage;
    expect(el.playing).to.be.false;
    expect((el.shadowRoot!.querySelector('[part="control-box"]')) === null).to.be.true;

    await loaded(el);

    const img = el.shadowRoot!.querySelector('[part="image"]') as HTMLImageElement;
    const canvas = el.shadowRoot!.querySelector('[part="canvas"]') as HTMLCanvasElement;
    expect(img.getAttribute('aria-hidden')).to.equal('true');
    expect(canvas.getAttribute('aria-hidden')).to.be.null;
    expect(el.shadowRoot!.querySelector('[part="control-box"]')).to.not.be.null;
  });

  it('does not render an img src attribute for an empty src, and never fires lr-error for it', async () => {
    const el = (await fixture(html`<lr-animated-image alt="Pixel"></lr-animated-image>`)) as LyraAnimatedImage;
    let errorFired = false;
    el.addEventListener('lr-error', () => {
      errorFired = true;
    });
    el.src = '';
    await el.updateComplete;
    // wait-reason: asserting lr-error is NOT emitted for an empty src
    await aTimeout(20);
    expect(errorFired).to.be.false;
    const img = el.shadowRoot!.querySelector('[part="image"]') as HTMLImageElement;
    expect(img.hasAttribute('src')).to.be.false;
  });

  it('resets and re-arms capture on every src change (independent load cycles)', async () => {
    const el = (await fixture(html`<lr-animated-image alt="Pixel"></lr-animated-image>`)) as LyraAnimatedImage;
    await loaded(el);
    expect(el.shadowRoot!.querySelector('[part="control-box"]')).to.not.be.null;

    el.src = '';
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="control-box"]')) === null).to.be.true;

    await loaded(el);
    expect(el.shadowRoot!.querySelector('[part="control-box"]')).to.not.be.null;
  });
});

it('reflects play and accepts the upstream control sizing hooks', async () => {
  const el = (await fixture(html`
    <lr-animated-image
      play
      alt="Pixel"
      style="--control-box-size: 52px; --icon-size: 19px"
    ></lr-animated-image>
  `)) as LyraAnimatedImage;
  expect(el.play).to.be.true;
  expect(el.hasAttribute('play')).to.be.true;

  await loaded(el);
  const control = el.shadowRoot!.querySelector<HTMLElement>('[part="control-box"]')!;
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="play-button"]')!;
  const icon = el.shadowRoot!.querySelector<HTMLElement>('.icon:not([hidden])')!;
  expect(getComputedStyle(control).inlineSize).to.equal('52px');
  expect(getComputedStyle(button).fontSize).to.equal('19px');
  expect(getComputedStyle(icon).fontSize).to.equal('19px');
});

it('keeps the rendered play control at the icon-button hit-area floor when control-box-size is smaller', async () => {
  const el = (await fixture(html`
    <lr-animated-image alt="Pixel" style="--control-box-size: 1px"></lr-animated-image>
  `)) as LyraAnimatedImage;

  await loaded(el);

  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="play-button"]')!;
  const { width, height } = button.getBoundingClientRect();
  expect(width).to.be.at.least(36);
  expect(height).to.be.at.least(36);
});

it('reconciles playing against a reduced-motion preference that changed while detached', async () => {
  const motion = stubReducedMotion(false);
  try {
    const el = (await fixture(html`
      <lr-animated-image alt="Pixel" .play=${true}></lr-animated-image>
    `)) as LyraAnimatedImage;
    await el.updateComplete;
    expect(el.playing).to.be.true;
    const parent = el.parentElement!;

    el.remove();
    motion.fire(true);
    parent.append(el);
    await el.updateComplete;

    expect(el.playing).to.be.false;
    expect(el.hasAttribute('playing')).to.be.false;
  } finally {
    motion.restore();
  }
});

it('rebaselines detached play and unsafe-src writes without emitting on detach or reconnect', async () => {
  const motion = stubReducedMotion(false);
  const el = (await fixture(html`
    <lr-animated-image alt="Pixel"></lr-animated-image>
  `)) as LyraAnimatedImage;
  const parent = el.parentElement!;
  const events: string[] = [];
  el.addEventListener('lr-play', () => events.push('play'));
  el.addEventListener('lr-pause', () => events.push('pause'));
  el.addEventListener('lr-error', () => events.push('error'));

  try {
    el.remove();
    el.play = true;
    el.src = 'javascript:alert(1)';
    await el.updateComplete;
    expect(el.playing).to.be.true;
    expect(events, 'a detached update is state, not an observable transition').to.deep.equal([]);

    parent.append(el);
    await el.updateComplete;
    expect(el.playing).to.be.true;
    expect(el.hasAttribute('playing')).to.be.true;
    expect(events, 'reconnection rebaselines the detached state').to.deep.equal([]);

    el.play = false;
    await el.updateComplete;
    expect(events).to.deep.equal(['pause']);

    el.src = 'javascript:alert(2)';
    await el.updateComplete;
    expect(events).to.deep.equal(['pause', 'error']);
  } finally {
    el.remove();
    motion.restore();
  }
});

it('suppresses a detached write whose pending update first flushes after reconnection', async () => {
  const motion = stubReducedMotion(false);
  try {
    const el = (await fixture(html`
      <lr-animated-image alt="Pixel"></lr-animated-image>
    `)) as LyraAnimatedImage;
    const parent = el.parentElement!;
    const events: string[] = [];
    el.addEventListener('lr-play', () => events.push('play'));
    el.addEventListener('lr-error', () => events.push('error'));

    el.remove();
    el.play = true;
    el.src = 'javascript:alert(1)';
    parent.append(el);
    await el.updateComplete;

    expect(el.playing).to.be.true;
    expect(events).to.deep.equal([]);
  } finally {
    motion.restore();
  }
});

describe('lr-load / frozen frame capture', () => {
  it('fires lr-load and captures the frozen frame at the natural image size whatever the device pixel ratio', async () => {
    const originalDpr = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    Object.defineProperty(window, 'devicePixelRatio', { value: 3, configurable: true });
    try {
      const el = (await fixture(html`<lr-animated-image alt="Pixel"></lr-animated-image>`)) as LyraAnimatedImage;
      await loaded(el);

      const img = el.shadowRoot!.querySelector('[part="image"]') as HTMLImageElement;
      const canvas = el.shadowRoot!.querySelector('[part="canvas"]') as HTMLCanvasElement;
      expect(img.naturalWidth).to.be.greaterThan(0);
      expect(canvas.width).to.equal(img.naturalWidth);
      expect(canvas.height).to.equal(img.naturalHeight);
    } finally {
      if (originalDpr) Object.defineProperty(window, 'devicePixelRatio', originalDpr);
      else delete (window as unknown as { devicePixelRatio?: number }).devicePixelRatio;
    }
  });
});

describe('lr-error', () => {
  it('fires for a real broken image and does not render control-box', async () => {
    const el = (await fixture(html`<lr-animated-image alt="Pixel"></lr-animated-image>`)) as LyraAnimatedImage;
    const errorEvent = oneEvent(el, 'lr-error');
    el.src = BROKEN_DATA_URI;
    await errorEvent;
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="control-box"]')) === null).to.be.true;
  });

  it('fires for a src that fails safeMediaSrc(), with no request ever attempted', async () => {
    const el = (await fixture(html`<lr-animated-image alt="Pixel"></lr-animated-image>`)) as LyraAnimatedImage;
    const errorEvent = oneEvent(el, 'lr-error');
    el.src = 'javascript:alert(1)';
    await errorEvent;
    await el.updateComplete;
    const img = el.shadowRoot!.querySelector('[part="image"]') as HTMLImageElement;
    expect(img.hasAttribute('src')).to.be.false;
    expect((el.shadowRoot!.querySelector('[part="control-box"]')) === null).to.be.true;
  });
});

describe('play / playing / reduced-motion arbitration', () => {
  it('plays when play=true and the platform does not prefer reduced motion', async () => {
    const stub = stubReducedMotion(false);
    try {
      const el = (await fixture(
        html`<lr-animated-image play alt="Pixel"></lr-animated-image>`,
      )) as LyraAnimatedImage;
      expect(el.playing).to.be.true;
      await loaded(el);
      const img = el.shadowRoot!.querySelector('[part="image"]') as HTMLImageElement;
      const canvas = el.shadowRoot!.querySelector('[part="canvas"]') as HTMLCanvasElement;
      expect(img.getAttribute('aria-hidden')).to.be.null;
      expect(canvas.getAttribute('aria-hidden')).to.equal('true');
    } finally {
      stub.restore();
    }
  });

  it('toggles .play when the rendered play-button is clicked, firing lr-play/lr-pause', async () => {
    const stub = stubReducedMotion(false);
    try {
      const el = (await fixture(html`<lr-animated-image alt="Pixel"></lr-animated-image>`)) as LyraAnimatedImage;
      await loaded(el);
      const button = el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;

      const playEvent = oneEvent(el, 'lr-play');
      button.click();
      await playEvent;
      expect(el.play).to.be.true;
      expect(el.playing).to.be.true;

      const pauseEvent = oneEvent(el, 'lr-pause');
      button.click();
      await pauseEvent;
      expect(el.play).to.be.false;
      expect(el.playing).to.be.false;
    } finally {
      stub.restore();
    }
  });

  it('plays on the first press when play is already set but held frozen by reduced motion', async () => {
    const stub = stubReducedMotion(true);
    try {
      const el = (await fixture(html`<lr-animated-image alt="Pixel" play></lr-animated-image>`)) as LyraAnimatedImage;
      await loaded(el);
      expect(el.playing).to.be.false;
      const button = el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;
      const played = oneEvent(el, 'lr-play');
      button.click();
      await played;
      await el.updateComplete;
      const pauseLabel = (LYRA_DEFAULT_STRINGS.pauseWithContext as string).replace('{name}', 'Pixel');
      expect([el.play, el.playing, button.getAttribute('aria-label')]).to.deep.equal([true, true, pauseLabel]);
    } finally {
      stub.restore();
    }
  });

  it('stays frozen under OS reduced motion until the play button is pressed (ignoreReducedMotion defaults to false)', async () => {
    const stub = stubReducedMotion(true);
    try {
      const el = (await fixture(html`<lr-animated-image alt="Pixel"></lr-animated-image>`)) as LyraAnimatedImage;
      expect(el.ignoreReducedMotion).to.be.false;
      await loaded(el);
      const button = el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;
      expect(button.disabled).to.be.false;

      let playFired = false;
      el.addEventListener('lr-play', () => {
        playFired = true;
      });
      el.play = true;
      await el.updateComplete;

      expect(el.playing).to.be.false;
      expect(playFired).to.be.false;

      el.play = false;
      await el.updateComplete;
      const played = oneEvent(el, 'lr-play');
      button.click();
      await played;
      expect(el.playing).to.be.true;

      const paused = oneEvent(el, 'lr-pause');
      button.click();
      await paused;
      expect(el.playing).to.be.false;

      el.play = true;
      await el.updateComplete;
      expect(el.playing, 'a programmatic play after a pause follows the preference again').to.be.false;
    } finally {
      stub.restore();
    }
  });

  it('ignore-reduced-motion lets play take effect even under OS reduced motion', async () => {
    const stub = stubReducedMotion(true);
    try {
      const el = (await fixture(
        html`<lr-animated-image alt="Pixel" ignore-reduced-motion></lr-animated-image>`,
      )) as LyraAnimatedImage;
      expect(el.ignoreReducedMotion).to.be.true;
      await loaded(el);
      el.play = true;
      await el.updateComplete;

      expect(el.playing).to.be.true;
      const button = el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;
      expect(button.disabled).to.be.false;
      expect(el.hasAttribute('respect-reduced-motion')).to.equal(false);
    } finally {
      stub.restore();
    }
  });

  it('ignores retired motion opt-outs under both platform preferences', async () => {
    for (const reduced of [false, true]) {
      const stub = stubReducedMotion(reduced);
      try {
        const el = await fixture<LyraAnimatedImage>(html`<lr-animated-image alt="Pixel" play respect-reduced-motion="false"></lr-animated-image>`);
        await loaded(el);
        expect(el.playing).to.equal(!reduced);
        Reflect.set(el, 'respectReducedMotion', false);
        el.requestUpdate();
        await el.updateComplete;
        expect(el.playing).to.equal(!reduced);
        el.ignoreReducedMotion = true;
        await el.updateComplete;
        expect(el.playing).to.equal(true);
      } finally {
        stub.restore();
      }
    }
  });

  it('keeps ignore-reduced-motion authoritative with the retired attribute present', async () => {
    const stub = stubReducedMotion(true);
    try {
      const el = (await fixture(
        html`<lr-animated-image alt="Pixel" respect-reduced-motion ignore-reduced-motion></lr-animated-image>`,
      )) as LyraAnimatedImage;
      expect(el.ignoreReducedMotion).to.be.true;
    } finally {
      stub.restore();
    }
  });

  it('reacts live to an OS-level reduced-motion preference change while already connected', async () => {
    const stub = stubReducedMotion(false);
    try {
      const el = (await fixture(
        html`<lr-animated-image play alt="Pixel"></lr-animated-image>`,
      )) as LyraAnimatedImage;
      await el.updateComplete;
      expect(el.playing).to.be.true;

      const pauseEvent = oneEvent(el, 'lr-pause');
      stub.fire(true);
      await pauseEvent;
      expect(el.playing).to.be.false;
    } finally {
      stub.restore();
    }
  });

  it('exposes playing as a genuine getter-only state; control playback via .play', async () => {
    const el = (await fixture(html`<lr-animated-image alt="Pixel"></lr-animated-image>`)) as LyraAnimatedImage;
    expect(() => {
      (el as unknown as { playing: boolean }).playing = true;
    }).to.throw(TypeError);
    expect(el.playing).to.be.false;
  });
});

describe('accessible name on the play button', () => {
  it('uses the localized playWithContext/pauseWithContext text keyed off alt, in both states', async () => {
    const stub = stubReducedMotion(false);
    try {
      const el = (await fixture(
        html`<lr-animated-image alt="Site tour"></lr-animated-image>`,
      )) as LyraAnimatedImage;
      await loaded(el);
      const button = () => el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;
      expect(button().getAttribute('aria-label')).to.equal('Play Site tour');

      el.play = true;
      await el.updateComplete;
      expect(button().getAttribute('aria-label')).to.equal('Pause Site tour');
    } finally {
      stub.restore();
    }
  });

  it('lets a host aria-label (accessibleLabel) win verbatim over the per-state label, in both states', async () => {
    const stub = stubReducedMotion(false);
    try {
      const el = (await fixture(html`
        <lr-animated-image alt="Site tour" aria-label="Toggle hero animation"></lr-animated-image>
      `)) as LyraAnimatedImage;
      await loaded(el);
      const button = () => el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;
      expect(button().getAttribute('aria-label')).to.equal('Toggle hero animation');

      el.play = true;
      await el.updateComplete;
      expect(button().getAttribute('aria-label')).to.equal('Toggle hero animation');
    } finally {
      stub.restore();
    }
  });

  it('names the play button from computed copy when the host aria-label is explicitly empty', async () => {
    const el = (await fixture(html`
      <lr-animated-image alt="Site tour" aria-label=""></lr-animated-image>
    `)) as LyraAnimatedImage;
    await loaded(el);
    const button = el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;
    expect(button.getAttribute('aria-label')).to.equal('Play Site tour');

    el.removeAttribute('aria-label');
    el.accessibleLabel = 'Property-authored control name';
    await el.updateComplete;
    expect(button.getAttribute('aria-label')).to.equal('Property-authored control name');
  });

  it('keeps a non-empty accessible name on the play button under reduced motion', async () => {
    const stub = stubReducedMotion(true);
    try {
      const el = (await fixture(html`<lr-animated-image alt="Pixel"></lr-animated-image>`)) as LyraAnimatedImage;
      await loaded(el);
      const button = el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;
      const icon = el.shadowRoot!.querySelector<HTMLElement>('.icon:not([hidden])')!;
      expect(button.disabled).to.be.false;
      expect(button.getAttribute('aria-label')).to.equal('Play Pixel');
      expect(getComputedStyle(icon).opacity).to.equal('1');
    } finally {
      stub.restore();
    }
  });
});

describe('alt forwarding + decorative presence semantics', () => {
  it('forwards nonempty alt while preserving absent and explicit-empty values as decorative', async () => {
    const el = (await fixture(
      html`<lr-animated-image alt="Custom alt text"></lr-animated-image>`,
    )) as LyraAnimatedImage;
    await loaded(el);
    let img = el.shadowRoot!.querySelector('[part="image"]') as HTMLImageElement;
    let canvas = el.shadowRoot!.querySelector('[part="canvas"]') as HTMLCanvasElement;
    expect(img.alt).to.equal('Custom alt text');
    expect(canvas.getAttribute('aria-label')).to.equal('Custom alt text');

    el.alt = '';
    await el.updateComplete;
    img = el.shadowRoot!.querySelector('[part="image"]') as HTMLImageElement;
    canvas = el.shadowRoot!.querySelector('[part="canvas"]') as HTMLCanvasElement;
    expect(img.alt).to.equal('');
    expect(canvas.hasAttribute('aria-label')).to.be.false;
    expect(canvas.getAttribute('role')).to.equal('presentation');

    el.alt = undefined;
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="image"]') as HTMLImageElement).alt).to.equal('');
    expect(el.shadowRoot!.querySelector('[part="canvas"]')!.getAttribute('role')).to.equal('presentation');
  });
});

describe('string localization', () => {
  it('defaults playWithContext/pauseWithContext/animatedImageDefaultAlt to English with no locale registered', async () => {
    const el = (await fixture(html`<lr-animated-image></lr-animated-image>`)) as LyraAnimatedImage;
    await loaded(el);
    const button = el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;
    const img = el.shadowRoot!.querySelector('[part="image"]') as HTMLImageElement;
    expect(img.alt).to.equal('');
    expect(button.getAttribute('aria-label')).to.equal('Play Animated image');
  });

  it('honors a .strings override for playWithContext/pauseWithContext/animatedImageDefaultAlt', async () => {
    const overrides = {
      playWithContext: 'Lire {name}',
      pauseWithContext: 'Mettre {name} en pause',
      animatedImageDefaultAlt: 'Image animée',
    };
    const el = (await fixture(
      html`<lr-animated-image .strings=${overrides}></lr-animated-image>`,
    )) as LyraAnimatedImage;
    await loaded(el);
    const button = el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;
    const img = el.shadowRoot!.querySelector('[part="image"]') as HTMLImageElement;
    expect(img.alt).to.equal('');
    expect(button.getAttribute('aria-label')).to.equal('Lire Image animée');
  });
});

it('ignores native load/error callbacks after disconnection', async () => {
  const el = (await fixture(html`<lr-animated-image alt="Pixel"></lr-animated-image>`)) as LyraAnimatedImage;
  const image = el.shadowRoot!.querySelector('[part="image"]') as HTMLImageElement;
  let loads = 0;
  let errors = 0;
  el.addEventListener('lr-load', () => loads++);
  el.addEventListener('lr-error', () => errors++);
  el.remove();

  image.dispatchEvent(new Event('load'));
  image.dispatchEvent(new Event('error'));
  await aTimeout(0);
  expect(loads).to.equal(0);
  expect(errors).to.equal(0);
});

describe('RTL', () => {
  it('mirrors control-box to the top-start (physically top-left) corner under dir="rtl"', async () => {
    // Chromium resolves both `left` and `right` to used pixel offsets for a
    // `position: absolute` box (never a literal "auto" string once layout has
    // run), so mirroring is asserted by comparing which physical side sits
    // near the edge (the pinned side) rather than checking for "auto".
    const ltrEl = (await fixture(html`
      <lr-animated-image dir="ltr" alt="Pixel" style="inline-size: 12rem;"></lr-animated-image>
    `)) as LyraAnimatedImage;
    await loaded(ltrEl);
    const ltrBox = ltrEl.shadowRoot!.querySelector('[part="control-box"]') as HTMLElement;
    const ltrStyle = getComputedStyle(ltrBox);
    // LTR: inset-inline-end -> physical right, pinned near the edge (small
    // offset); the opposite side resolves to a much larger used value.
    expect(parseFloat(ltrStyle.right)).to.be.lessThan(parseFloat(ltrStyle.left));

    const rtlEl = (await fixture(html`
      <lr-animated-image dir="rtl" alt="Pixel" style="inline-size: 12rem;"></lr-animated-image>
    `)) as LyraAnimatedImage;
    await loaded(rtlEl);
    const rtlBox = rtlEl.shadowRoot!.querySelector('[part="control-box"]') as HTMLElement;
    const rtlStyle = getComputedStyle(rtlBox);
    // RTL: inset-inline-end -> physical left, mirrored to the opposite side.
    expect(parseFloat(rtlStyle.left)).to.be.lessThan(parseFloat(rtlStyle.right));
  });
});

describe('focus / blur', () => {
  it('forwards public focus()/blur() to the play button', async () => {
    const el = (await fixture(html`<lr-animated-image alt="Pixel"></lr-animated-image>`)) as LyraAnimatedImage;
    await loaded(el);
    el.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('play-button');
    el.blur();
    expect((el.shadowRoot!.activeElement) === (null)).to.equal(true);
  });

  it('relays one native focus/blur pair with payload and fires no prefixed alias', async () => {
    const el = (await fixture(html`<lr-animated-image alt="Pixel"></lr-animated-image>`)) as LyraAnimatedImage;
    await loaded(el);
    const button = el.shadowRoot!.querySelector('[part="play-button"]') as HTMLButtonElement;
    const related = document.createElement('button');
    const nativeEvents: FocusEvent[] = [];
    const aliases: string[] = [];
    const sequence: string[] = [];
    el.addEventListener('focus', (event) => {
      nativeEvents.push(event as FocusEvent);
      sequence.push('focus');
    });
    el.addEventListener('blur', (event) => {
      nativeEvents.push(event as FocusEvent);
      sequence.push('blur');
    });
    el.addEventListener('lr-focus', () => {
      aliases.push('lr-focus');
    });
    el.addEventListener('lr-blur', () => {
      aliases.push('lr-blur');
    });

    button.dispatchEvent(new FocusEvent('focus', {
      bubbles: true,
      composed: true,
      relatedTarget: related,
      view: window,
      detail: 7,
    }));
    button.dispatchEvent(new FocusEvent('blur', {
      bubbles: true,
      composed: true,
      relatedTarget: related,
      view: window,
      detail: 9,
    }));

    expect(nativeEvents.map((event) => event.type)).to.deep.equal(['focus', 'blur']);
    expect(nativeEvents.every((event) => event instanceof FocusEvent)).to.be.true;
    expect(nativeEvents.every((event) => event.target === el && event.bubbles && event.composed)).to.be.true;
    expect(nativeEvents.every((event) => event.relatedTarget === related && event.view === window)).to.be.true;
    expect(nativeEvents.map((event) => event.detail)).to.deep.equal([7, 9]);
    expect(sequence).to.deep.equal(['focus', 'blur']);
    expect(aliases, 'lr-focus/lr-blur compatibility aliases must not fire').to.deep.equal([]);
  });

  it('forwards host click() to the play button', async () => {
    const el = (await fixture(html`<lr-animated-image alt="Pixel"></lr-animated-image>`)) as LyraAnimatedImage;
    await loaded(el);
    expect(el.play).to.be.false;

    el.click();
    expect(el.play).to.be.true;
  });
});

describe('frozen-frame allocation ceiling', () => {
  it('downscales a very large DPR backing store to a bounded pixel budget', async () => {
    const el = (await fixture(html`<lr-animated-image alt="Large image"></lr-animated-image>`)) as LyraAnimatedImage;
    const img = el.shadowRoot!.querySelector('[part="image"]') as HTMLImageElement;
    const canvas = el.shadowRoot!.querySelector('[part="canvas"]') as HTMLCanvasElement;
    const originalDpr = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    Object.defineProperty(img, 'naturalWidth', { value: 20_000, configurable: true });
    Object.defineProperty(img, 'naturalHeight', { value: 20_000, configurable: true });
    Object.defineProperty(window, 'devicePixelRatio', { value: 4, configurable: true });

    try {
      img.dispatchEvent(new Event('load'));
      await el.updateComplete;
      expect(canvas.width).to.be.at.most(8192);
      expect(canvas.height).to.be.at.most(8192);
      expect(canvas.width * canvas.height).to.be.at.most(16_777_216);
    } finally {
      if (originalDpr) Object.defineProperty(window, 'devicePixelRatio', originalDpr);
      else delete (window as unknown as { devicePixelRatio?: number }).devicePixelRatio;
    }
  });
});

describe('play-button hover specificity', () => {
  it('a ::part(play-button):hover override wins without needing !important', async () => {
    const style = document.createElement('style');
    style.textContent = `lr-animated-image::part(play-button):hover { color: rgb(1, 2, 3); }`;
    document.head.appendChild(style);
    try {
      const el = (await fixture(html`
        <lr-animated-image
          alt="Pixel"
          ignore-reduced-motion
          style="inline-size: 160px; block-size: 100px"
        ></lr-animated-image>
      `)) as LyraAnimatedImage;
      await loaded(el);
      const button = el.shadowRoot!.querySelector<HTMLElement>('[part="play-button"]')!;
      expect((button as HTMLButtonElement).disabled).to.be.false;
      button.scrollIntoView({ block: 'center' });
      const rect = button.getBoundingClientRect();
      try {
        await sendMouse({
          type: 'move',
          position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
        });
        await waitUntil(
          () => getComputedStyle(button).color === 'rgb(1, 2, 3)',
          'the consumer play-button hover override never reached the rendered button',
        );
      } finally {
        await resetMouse();
      }
    } finally {
      style.remove();
    }
  });
});

describe('decorative icon slots', () => {
  it('keeps interactive glyph overrides inert and pointer-transparent in both states', async () => {
    const root = await fixture(html`
      <div>
        <button id="outside" type="button">Outside</button>
        <lr-animated-image alt="Pixel" style="inline-size: 160px; block-size: 100px">
          <button id="play-glyph" slot="play-icon" type="button" aria-label="Custom play glyph"></button>
          <button id="pause-glyph" slot="pause-icon" type="button" aria-label="Custom pause glyph"></button>
        </lr-animated-image>
      </div>
    `);
    const el = root.querySelector<LyraAnimatedImage>('lr-animated-image')!;
    const outside = root.querySelector<HTMLButtonElement>('#outside')!;
    const playGlyph = root.querySelector<HTMLButtonElement>('#play-glyph')!;
    const pauseGlyph = root.querySelector<HTMLButtonElement>('#pause-glyph')!;
    await loaded(el);

    for (const name of ['play-icon', 'pause-icon']) {
      const slot = el.shadowRoot!.querySelector<HTMLSlotElement>(`slot[name="${name}"]`)!;
      expect(slot.closest('button') === null, `${name} remains outside the native control`).to.equal(true);
      expect(
        slot.closest<HTMLElement>('[inert]')?.getAttribute('aria-hidden'),
        `${name} is decorative visual chrome`,
      ).to.equal('true');
    }

    outside.focus();
    playGlyph.focus();
    expect(document.activeElement?.id).to.equal('outside');
    let playGlyphClicks = 0;
    let pauseGlyphClicks = 0;
    playGlyph.addEventListener('click', () => playGlyphClicks++);
    pauseGlyph.addEventListener('click', () => pauseGlyphClicks++);

    const clickCenter = async (target: HTMLElement): Promise<void> => {
      const rect = target.getBoundingClientRect();
      await sendMouse({
        type: 'click',
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
    };
    el.scrollIntoView({ block: 'center', inline: 'center' });
    await aTimeout(0);
    try {
      await resetMouse();
      await clickCenter(playGlyph);
      await el.updateComplete;
      expect(playGlyphClicks, 'the visual glyph receives no pointer click').to.equal(0);
      expect(el.play).to.equal(true);
      pauseGlyph.focus();
      expect(document.activeElement?.id).to.not.equal('pause-glyph');
      await expect(el).to.be.accessible();

      await clickCenter(pauseGlyph);
      await el.updateComplete;
      expect(pauseGlyphClicks, 'the playing-state glyph receives no pointer click').to.equal(0);
      expect(el.play).to.equal(false);
      await expect(el).to.be.accessible();
    } finally {
      await resetMouse();
    }
  });
});

describe('accessibility', () => {
  it('is accessible (default frozen state)', async () => {
    const el = (await fixture(html`<lr-animated-image alt="Pixel"></lr-animated-image>`)) as LyraAnimatedImage;
    await loaded(el);
    await expect(el).to.be.accessible();
  });

  it('is accessible (actively playing state)', async () => {
    const stub = stubReducedMotion(false);
    try {
      const el = (await fixture(
        html`<lr-animated-image alt="Pixel" play></lr-animated-image>`,
      )) as LyraAnimatedImage;
      await loaded(el);
      expect(el.playing).to.be.true;
      await expect(el).to.be.accessible();
    } finally {
      stub.restore();
    }
  });
});

expectStaleAttribute('lr-animated-image', 'respect-reduced-motion');

describe('lr-animated-image remediation', () => {
  const OTHER_DATA_URI =
    'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

  it('keeps a load that completes while detached and shows the controls after reattach', async () => {
    const el = (await fixture(html`<lr-animated-image alt="Pixel"></lr-animated-image>`)) as LyraAnimatedImage;
    await loaded(el);
    const parent = el.parentElement!;
    el.remove();
    el.src = OTHER_DATA_URI;
    await el.updateComplete;
    const image = el.shadowRoot!.querySelector<HTMLImageElement>('[part="image"]')!;
    await waitUntil(() => image.complete && image.naturalWidth > 0, 'detached image never decoded');
    image.dispatchEvent(new Event('load'));
    parent.append(el);
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="control-box"]') !== null, 'controls never returned');
    expect(el.hasAttribute('data-loaded')).to.equal(true);
  });

  it('returns focus to the play button when a new src removes and then restores it', async () => {
    const el = (await fixture(html`<lr-animated-image alt="Pixel"></lr-animated-image>`)) as LyraAnimatedImage;
    await loaded(el);
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="play-button"]')!;
    await focusByKeyboard(button);
    expect(el.shadowRoot!.activeElement === button).to.equal(true);
    await loaded(el, OTHER_DATA_URI);
    const next = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="play-button"]')!;
    expect(el.shadowRoot!.activeElement === next).to.equal(true);
  });

  it('leaves focus where the user moved it while the new src was loading', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <button type="button">Elsewhere</button><lr-animated-image alt="Pixel"></lr-animated-image>
    </div>`);
    const el = wrapper.querySelector<LyraAnimatedImage>('lr-animated-image')!;
    const elsewhere = wrapper.querySelector('button')!;
    await loaded(el);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="play-button"]')!);
    const image = el.shadowRoot!.querySelector<HTMLImageElement>('[part="image"]')!;
    // Hold the native load back so the focus move deterministically lands first.
    image.addEventListener('load', (event) => event.stopImmediatePropagation(), { capture: true, once: true });
    el.src = OTHER_DATA_URI;
    await el.updateComplete;
    await waitUntil(() => image.complete && image.naturalWidth > 0, 'the new source never decoded');
    await focusByKeyboard(elsewhere);
    image.dispatchEvent(new Event('load'));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="play-button"]') !== null).to.equal(true);
    expect(document.activeElement === elsewhere).to.equal(true);
  });

  it('forgets the focus return when src is cleared before a later source loads', async () => {
    const el = (await fixture(html`<lr-animated-image alt="Pixel"></lr-animated-image>`)) as LyraAnimatedImage;
    await loaded(el);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="play-button"]')!);
    el.src = '';
    await el.updateComplete;
    await loaded(el, OTHER_DATA_URI);
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it('keeps the live image exposed when a loaded image has no natural size to freeze', async () => {
    const el = (await fixture(html`<lr-animated-image alt="Diagram"></lr-animated-image>`)) as LyraAnimatedImage;
    const image = el.shadowRoot!.querySelector<HTMLImageElement>('[part="image"]')!;
    const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    Object.defineProperty(image, 'naturalWidth', { value: 0, configurable: true });
    Object.defineProperty(image, 'naturalHeight', { value: 0, configurable: true });
    const load = oneEvent(el, 'lr-load');
    image.dispatchEvent(new Event('load'));
    await load;
    await el.updateComplete;
    expect([image.getAttribute('aria-hidden'), canvas.getAttribute('aria-hidden'), el.hasAttribute('data-loaded')])
      .to.deep.equal([null, 'true', false]);
    expect(el.shadowRoot!.querySelector('[part="play-button"]') !== null).to.equal(true);
  });

  it('exposes the live image when frozen-frame capture fails and restores the canvas for the next source', async () => {
    const el = await fixture<LyraAnimatedImage>(html`<lr-animated-image alt="Motion sample"></lr-animated-image>`);
    const image = el.shadowRoot!.querySelector<HTMLImageElement>('[part="image"]')!;
    const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
    const context = canvas.getContext('2d')!;
    const draw = context.drawImage;
    try {
      context.drawImage = () => { throw new DOMException('Image cannot be drawn', 'InvalidStateError'); };
      await loaded(el);
      expect(image.getAttribute('aria-hidden')).to.equal(null);
      expect(canvas.getAttribute('aria-hidden')).to.equal('true');
    } finally { context.drawImage = draw; }
    await loaded(el, OTHER_DATA_URI);
    // Each source renders a fresh image element, so a late event from the old one cannot settle it.
    expect(el.shadowRoot!.querySelector('[part="image"]')!.getAttribute('aria-hidden')).to.equal('true');
    expect(canvas.getAttribute('aria-hidden')).to.equal(null);
  });

  it('treats a whitespace-only alt and aria-label as absent', async () => {
    const el = (await fixture(html`<lr-animated-image alt="   " aria-label="   "></lr-animated-image>`)) as LyraAnimatedImage;
    await loaded(el);
    const canvas = el.shadowRoot!.querySelector('[part="canvas"]')!;
    const button = el.shadowRoot!.querySelector('[part="play-button"]')!;
    expect([canvas.getAttribute('role'), canvas.getAttribute('aria-label'), button.getAttribute('aria-label')])
      .to.deep.equal(['presentation', null, 'Play Animated image']);
  });

  it('marks the control edge and its pointer state with system colours under forced colors', async () => {
    let active = false;
    try {
      await setForcedColors('active');
      active = matchMedia('(forced-colors: active)').matches;
    } catch {
      active = false;
    }
    try {
      if (!active) return;
      const el = (await fixture(html`<lr-animated-image data-lr-theme-scope alt="Pixel" style="inline-size: 160px; block-size: 100px; --lr-transition-fast: 0s"></lr-animated-image>`)) as LyraAnimatedImage;
      await loaded(el);
      const box = el.shadowRoot!.querySelector<HTMLElement>('[part="control-box"]')!;
      const button = el.shadowRoot!.querySelector<HTMLElement>('[part="play-button"]')!;
      const icon = el.shadowRoot!.querySelector<HTMLElement>('.icon:not([hidden])')!;
      expect(getComputedStyle(box).outlineStyle).to.equal('solid');
      const highlight = resolvedColorIn(el.shadowRoot!, 'Highlight');
      const highlightText = resolvedColorIn(el.shadowRoot!, 'HighlightText');
      await hoverUntilMatched(button, 'the play button never reported :hover');
      await waitUntil(() => getComputedStyle(button).backgroundColor === highlight, 'hover paints the system highlight');
      expect(getComputedStyle(icon).color).to.equal(highlightText);
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});

describe('control state tokens', () => {
  it('paints the control scrim and the hovered and pressed play button from their own tokens', async () => {
    const el = (await fixture(html`
      <lr-animated-image data-lr-theme-scope
        alt="Pixel"
        ignore-reduced-motion
        style="inline-size: 160px; block-size: 100px; --lr-transition-fast: 0s; --lr-animated-image-control-box-bg: rgb(1, 2, 3); --lr-animated-image-play-button-hover-bg: rgb(10, 20, 30); --lr-animated-image-play-button-active-bg: rgb(70, 80, 90)"
      ></lr-animated-image>
    `)) as LyraAnimatedImage;
    await loaded(el);
    const box = el.shadowRoot!.querySelector<HTMLElement>('[part="control-box"]')!;
    const button = el.shadowRoot!.querySelector<HTMLElement>('[part="play-button"]')!;
    expect(getComputedStyle(box).backgroundColor).to.equal('rgb(1, 2, 3)');
    button.scrollIntoView({ block: 'center' });
    try {
      await hoverUntilMatched(button, 'the play button never reported :hover');
      await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(10, 20, 30)', 'hover token never painted');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(70, 80, 90)', 'pressed token never painted');
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
    }
  });
});

describe('source lifecycle hardening', () => {
  const controls = (el: LyraAnimatedImage) => el.shadowRoot!.querySelector('[part="control-box"]');

  it('settles again when src changes to the same URL with padding or toggles back in one task', async () => {
    const el = await fixture<LyraAnimatedImage>(html`<lr-animated-image alt="Preview"></lr-animated-image>`);
    await loaded(el);
    el.src = `  ${DATA_URI}  `;
    await el.updateComplete;
    await waitUntil(() => controls(el) !== null && el.hasAttribute('data-loaded'), 'a padded same-URL source settles', { timeout: 4000 });
    el.src = '';
    el.src = DATA_URI;
    await el.updateComplete;
    await waitUntil(() => controls(el) !== null && el.hasAttribute('data-loaded'), 'a toggled same-URL source settles', { timeout: 4000 });
  });

  it('ignores a late native error from the previous source image', async () => {
    const el = await fixture<LyraAnimatedImage>(html`<lr-animated-image alt="Preview"></lr-animated-image>`);
    await loaded(el);
    const previous = el.shadowRoot!.querySelector('img')!;
    let errors = 0;
    el.addEventListener('lr-error', () => { errors++; });
    await loaded(el, `${DATA_URI}#next`);
    previous.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(errors).to.equal(0);
    expect(controls(el) !== null).to.equal(true);
  });

  it('starts with an empty frozen-frame backing store and releases it on clear and on error', async () => {
    const el = await fixture<LyraAnimatedImage>(html`<lr-animated-image alt="Preview"></lr-animated-image>`);
    const canvas = () => el.shadowRoot!.querySelector('canvas')!;
    expect([canvas().width, canvas().height]).to.deep.equal([0, 0]);
    await loaded(el);
    expect(canvas().width > 0).to.equal(true);
    el.src = '';
    await el.updateComplete;
    expect([canvas().width, canvas().height]).to.deep.equal([0, 0]);
    await loaded(el);
    const failed = oneEvent(el, 'lr-error');
    el.src = BROKEN_DATA_URI;
    await failed;
    await el.updateComplete;
    expect([canvas().width, canvas().height]).to.deep.equal([0, 0]);
  });

  it('treats a non-string src as absent instead of throwing', async () => {
    const el = await fixture<LyraAnimatedImage>(html`<lr-animated-image alt="Preview"></lr-animated-image>`);
    let errors = 0;
    el.addEventListener('lr-error', () => { errors++; });
    el.src = 42 as never;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('img')!.hasAttribute('src')).to.equal(false);
    expect(errors).to.equal(0);
  });

  it('settles an image that finished loading before its load listener could observe it', async () => {
    const el = document.createElement('lr-animated-image') as LyraAnimatedImage;
    el.alt = 'Preview';
    el.src = DATA_URI;
    let dropped = 0;
    let loads = 0;
    el.addEventListener('lr-load', () => { loads++; });
    document.body.append(el);
    try {
      // Models a server-rendered image whose load fired before hydration attached listeners. The
      // shadow root exists from connection, before the first render creates the image.
      el.shadowRoot!.addEventListener('load', (event) => {
        if (dropped === 0) { dropped++; event.stopImmediatePropagation(); }
      }, { capture: true });
      await el.updateComplete;
      const img = el.shadowRoot!.querySelector('img')!;
      await waitUntil(() => img.complete && img.naturalWidth > 0 && dropped === 1, 'the image decodes unobserved');
      el.requestUpdate();
      await waitUntil(() => controls(el) !== null, 'the completed image settles', { timeout: 4000 });
      expect(loads).to.equal(1);
    } finally {
      el.remove();
    }
  });
});

it('settles a load in a frame document it was moved into', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const el = document.createElement('lr-animated-image') as LyraAnimatedImage;
  el.alt = 'Moved';
  try {
    frame.contentDocument!.body.append(el);
    await el.updateComplete;
    const settled = oneEvent(el, 'lr-load');
    el.src = DATA_URI;
    await settled;
    await el.updateComplete;
    expect(el.hasAttribute('data-loaded')).to.equal(true);
  } finally {
    frame.remove();
  }
});

it('loads again when the same source is assigned after an error', async () => {
  const el = await fixture<LyraAnimatedImage>(html`<lr-animated-image alt="Preview"></lr-animated-image>`);
  for (const assign of [() => { el.src = BROKEN_DATA_URI; }, () => { el.src = BROKEN_DATA_URI; }, () => { el.setAttribute('src', BROKEN_DATA_URI); }]) {
    const failed = oneEvent(el, 'lr-error');
    assign();
    await failed;
    await el.updateComplete;
  }
});
