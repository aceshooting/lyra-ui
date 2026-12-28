import { expect, fixtureCleanup, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { mountMap, restoreMapEnvironment, stubMapEnvironment } from '../../../../test/map-anchors.js';
import type { LyraMap } from '../../lr-map.js';

const start = Date.UTC(2026, 8, 1);
const duration = 60_000;
const track = [
  { time: start, longitude: 2, latitude: 40 },
  { time: start + duration / 2, longitude: 3, latitude: 41 },
  { time: start + duration, longitude: 4, latitude: 42 },
];

function controls(map: LyraMap) {
  const part = <T extends HTMLElement>(name: string) => map.shadowRoot!.querySelector<T>(`[part="${name}"]`)!;
  return {
    group: part('playback-controls'),
    play: part<HTMLButtonElement>('playback-toggle'),
    position: part<HTMLInputElement>('playback-position'),
    rate: part<HTMLSelectElement>('playback-rate'),
    follow: part<HTMLButtonElement>('playback-follow-button'),
    time: part('playback-time'),
  };
}

describe('lr-map route transport', () => {
  beforeEach(stubMapEnvironment);
  afterEach(() => { fixtureCleanup(); restoreMapEnvironment(); });

  it('accepts detached paint and rate configuration and rejects invalid seeks without moving progress', async () => {
    const { map } = await mountMap(el => {
      el.playbackControls = true;
      el.playbackTrack = track;
      el.playbackPaint = { headRadius: 9 };
      el.playbackSpeed = -1;
      expect(el.playTrack()).to.equal(false);
      expect(el.seekTrack(start)).to.equal(false);
    });
    expect(map.playbackPaint.headRadius).to.equal(9);
    expect(map.playbackSpeed).to.equal(1 / 16);
    expect(controls(map).rate.value).to.equal(String(1 / 16));
    map.playbackSpeed = 100;
    await map.updateComplete;
    expect(controls(map).rate.value).to.equal('64');
    map.playbackSpeed = Infinity;
    await map.updateComplete;
    expect(controls(map).rate.value).to.equal('1');

    expect(map.seekTrack(start + duration / 2)).to.equal(true);
    await map.updateComplete;
    const received: number[] = [];
    map.addEventListener('lr-map-playback-progress', event => { received.push(event.detail.time); });
    expect(map.seekTrack(NaN)).to.equal(false);
    expect(map.seekTrack(Infinity)).to.equal(false);
    await map.updateComplete;
    expect(controls(map).position.valueAsNumber).to.equal(duration / 2);
    expect(received).to.deep.equal([]);
    map.playbackPaint = undefined;
    await map.updateComplete;
    const defaultPaint = map.playbackPaint;
    map.playbackPaint = undefined;
    expect(map.playbackPaint === defaultPaint).to.equal(true);
    expect(controls(map).position.valueAsNumber).to.equal(duration / 2);
    expect(received).to.deep.equal([]);
  });

  it('is opt-in, sizes below the map, and enables only a positive-duration track', async () => {
    const { map } = await mountMap();
    expect(controls(map).group === null).to.equal(true);
    map.playbackControls = true;
    map.style.inlineSize = '320px';
    await map.updateComplete;
    const { group, play, position, rate, follow } = controls(map);
    expect([play.disabled, position.disabled, rate.disabled, follow.disabled]).to.deep.equal([true, true, true, true]);
    let progress = 0;
    map.addEventListener('lr-map-playback-progress', () => { progress++; });
    position.dispatchEvent(new Event('input'));
    expect(progress).to.equal(0);
    expect(position.valueAsNumber).to.equal(0);
    map.playbackTrack = [track[0]!];
    await map.updateComplete;
    expect(play.disabled).to.equal(true);
    map.setPlaybackTrack([track[0]!, { ...track[1]!, time: start }], { allowEqualTimestamps: true });
    await map.updateComplete;
    expect(play.disabled).to.equal(true);
    map.playbackTrack = track;
    await map.updateComplete;
    expect([play.disabled, position.disabled, rate.disabled, follow.disabled]).to.deep.equal([false, false, false, false]);
    const toolbar = group.getBoundingClientRect();
    const canvas = map.shadowRoot!.querySelector('[part="container"]')!.getBoundingClientRect();
    expect(toolbar.top).to.be.at.least(canvas.bottom - 1);
    expect(toolbar.width).to.be.at.most(321);
    expect(canvas.height).to.be.greaterThan(0);
    map.playTrack();
    map.removeAttribute('playback-controls');
    await map.updateComplete;
    expect(controls(map).group === null).to.equal(true);
    expect(map.playbackPlaying).to.equal(true);
    map.playbackControls = true;
    await map.updateComplete;
    expect(controls(map).play.getAttribute('aria-label')).to.equal('Pause');
    map.pauseTrack();
  });

  it('drives the map clock and mirrors elapsed progress, rate changes and follow camera updates', async () => {
    const { map, engine } = await mountMap(el => {
      el.playbackControls = true;
      el.playbackTrack = track;
      el.strings = { mapPlaybackControls: 'Replay controls', mapPlaybackFollow: 'Center camera' };
      el.locale = 'en';
    });
    const { group, play, position, rate, follow, time } = controls(map);
    expect(group.getAttribute('aria-label')).to.equal('Replay controls');
    expect(follow.textContent).to.equal('Center camera');
    expect(play.getAttribute('aria-label')).to.equal('Play');
    expect(position.valueAsNumber).to.equal(0);
    expect(position.getAttribute('aria-valuetext')).to.equal('0:00 of 1:00');
    await expect(map).to.be.accessible();

    play.click();
    expect(map.playbackPlaying).to.equal(true);
    await waitUntil(() => position.valueAsNumber > 0, 'clock advances the rendered scrubber');
    expect(play.getAttribute('aria-label')).to.equal('Pause');
    play.click();
    await map.updateComplete;
    expect(map.playbackPlaying).to.equal(false);
    expect(play.getAttribute('aria-label')).to.equal('Play');

    const progress = oneEvent(map, 'lr-map-playback-progress');
    position.valueAsNumber = duration / 2;
    position.dispatchEvent(new Event('input'));
    expect((await progress).detail).to.deep.equal({ time: start + duration / 2, index: 1 });
    await map.updateComplete;
    expect(time.textContent).to.equal('0:30 of 1:00');

    rate.value = '2';
    rate.dispatchEvent(new Event('change'));
    expect(map.playbackSpeed).to.equal(2);
    map.playbackSpeed = 7;
    await map.updateComplete;
    expect(rate.value).to.equal('7');

    follow.click();
    await map.updateComplete;
    await waitUntil(() => engine.getCenter().lng === 3);
    expect([map.playbackFollow, follow.getAttribute('aria-pressed')]).to.deep.equal([true, 'true']);
    expect(map.seekTrack(start + duration)).to.equal(true);
    await map.updateComplete;
    expect(position.valueAsNumber).to.equal(duration);
    expect(engine.getCenter().lng).to.equal(4);
    follow.click();
    await map.updateComplete;
    map.seekTrack(start);
    expect(engine.getCenter().lng).to.equal(4);
    expect(follow.getAttribute('aria-pressed')).to.equal('false');
  });

  it('preserves a running clock on a same-task move and gives keyboard seeks the native range contract', async () => {
    const { map, wrapper } = await mountMap(el => {
      el.playbackControls = true;
      el.playbackTrack = track;
    });
    const { play, position, rate, follow } = controls(map);
    let ended = 0;
    map.addEventListener('lr-map-playback-ended', () => { ended++; });
    map.playTrack();
    await waitUntil(() => position.valueAsNumber > 0, 'playback advanced before moving');
    const before = position.valueAsNumber;
    const destination = document.createElement('section');
    wrapper.append(destination);
    destination.append(map);
    expect(map.playbackPlaying).to.equal(true);
    await waitUntil(() => position.valueAsNumber > before, 'the same clock continues after moving');

    await focusByKeyboard(position);
    await sendKeys({ press: 'End' });
    await waitUntil(() => position.valueAsNumber === duration && !map.playbackPlaying, 'End seeks to the final point');
    expect(ended).to.equal(0);
    expect(play.getAttribute('aria-label')).to.equal('Play');
    await sendKeys({ press: 'Home' });
    await waitUntil(() => position.valueAsNumber === 0, 'Home seeks to the first point');

    destination.inert = true;
    await waitUntil(() => play.disabled && position.disabled && rate.disabled && follow.disabled, 'inert map disables the transport');
    destination.inert = false;
    await waitUntil(() => !play.disabled && !position.disabled && !rate.disabled && !follow.disabled, 'removing inert restores transport');
  });

  it('retires the ended event when a progress listener replaces the completed track', async () => {
    const { map } = await mountMap(el => {
      el.playbackControls = true;
      el.playbackTrack = track;
      el.playbackSpeed = 16;
    });
    const { play, position } = controls(map);
    let ended = 0;
    map.addEventListener('lr-map-playback-ended', () => { ended++; });
    map.seekTrack(start + duration - 100);
    map.addEventListener('lr-map-playback-progress', event => {
      if (event.detail.time === start + duration) map.playbackTrack = track.slice(1);
    });
    play.click();
    await waitUntil(() => position.max === String(duration / 2), 'the replacement track owns the control');
    expect([map.playbackPlaying, position.valueAsNumber, ended]).to.deep.equal([false, 0, 0]);
  });

  it('settles at the natural end, restarts on Play, and resets after track replacement or reconnect', async () => {
    const { map, wrapper } = await mountMap(el => {
      el.playbackControls = true;
      el.playbackTrack = track;
      el.playbackSpeed = 16;
    });
    const { play, position } = controls(map);
    map.seekTrack(start + duration - 100);
    const ended = oneEvent(map, 'lr-map-playback-ended');
    play.click();
    expect((await ended).detail).to.deep.equal({ time: start + duration, index: 2 });
    await map.updateComplete;
    expect([map.playbackPlaying, position.valueAsNumber, play.getAttribute('aria-label')]).to.deep.equal([false, duration, 'Play']);

    const reset = oneEvent(map, 'lr-map-playback-progress');
    play.click();
    expect((await reset).detail).to.deep.equal({ time: start, index: 0 });
    expect(map.playbackPlaying).to.equal(true);

    map.playbackTrack = track.slice(1);
    await map.updateComplete;
    expect([map.playbackPlaying, position.valueAsNumber]).to.deep.equal([false, 0]);
    expect(position.max).to.equal(String(duration / 2));

    map.playTrack();
    await waitUntil(() => position.valueAsNumber > 0, 'the replacement track advances');
    map.remove();
    await Promise.resolve();
    expect(map.playbackPlaying).to.equal(false);
    wrapper.append(map);
    await map.updateComplete;
    expect([map.playbackPlaying, position.valueAsNumber]).to.deep.equal([false, 0]);
    map.playbackTrack = [];
    await map.updateComplete;
    expect(play.disabled).to.equal(true);
  });

  it('renders clock ticks without re-deriving the map semantics', async () => {
    const { map } = await mountMap(el => {
      el.playbackControls = true;
      el.playbackTrack = track;
    });
    const { position } = controls(map);
    const instance = map['session'].chrome as unknown as { syncMapSemantics(...args: unknown[]): void };
    const original = instance.syncMapSemantics;
    let syncs = 0;
    instance.syncMapSemantics = function (this: unknown, ...args: unknown[]) { syncs++; return original.apply(this, args); };
    try {
      map.playTrack();
      let ticks = 0;
      map.addEventListener('lr-map-playback-progress', () => { ticks++; });
      await waitUntil(() => ticks >= 3 && position.valueAsNumber > 0, 'several clock ticks render');
      await map.updateComplete;
      expect(syncs).to.equal(0);
    } finally {
      map.pauseTrack();
      delete (instance as { syncMapSemantics?: unknown }).syncMapSemantics;
    }
  });

  it('steps the scrubber by deterministic, direction-aware keys and keeps the clock readout left to right', async () => {
    const { map } = await mountMap(el => {
      el.playbackControls = true;
      el.playbackTrack = track;
      el.dir = 'rtl';
    });
    const { position, time } = controls(map);
    expect([getComputedStyle(time).direction, getComputedStyle(time).unicodeBidi]).to.deep.equal(['ltr', 'isolate']);
    map.seekTrack(start + duration / 2);
    await map.updateComplete;
    await focusByKeyboard(position);
    const steps: number[] = [];
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowRight', 'PageUp', 'ArrowUp']) {
      await sendKeys({ press: key });
      await map.updateComplete;
      steps.push(position.valueAsNumber);
    }
    expect(steps).to.deep.equal([30_600, 30_000, 29_400, 35_400, 36_000]);
    map.dir = 'ltr';
    await map.updateComplete;
    await sendKeys({ press: 'ArrowRight' });
    await map.updateComplete;
    expect(position.valueAsNumber).to.equal(36_600);
  });

  it('gives the scrubber pointer feedback and the pressed follow button a forced-colors state', async () => {
    const { map } = await mountMap(el => {
      el.playbackControls = true;
      el.playbackTrack = track;
    });
    const { position, follow, rate } = controls(map);
    expect(getComputedStyle(position).cursor).to.equal('pointer');
    const rest = getComputedStyle(position).accentColor;
    await resetMouse();
    try {
      await hoverUntilMatched(position, 'scrubber receives hover');
      await waitUntil(() => getComputedStyle(position).accentColor !== rest, 'hover moves the accent');
    } finally {
      await resetMouse();
    }
    follow.click();
    await map.updateComplete;
    await setForcedColors('active');
    try {
      expect([getComputedStyle(follow).outlineStyle, getComputedStyle(rate).outlineStyle]).to.deep.equal(['solid', 'none']);
      if (!matchMedia('(forced-colors: active)').matches) return;
      await focusByKeyboard(follow);
      await waitUntil(() => getComputedStyle(follow).outlineColor === getComputedStyle(follow).color, 'the ring is the text color of the fill');
      const pressed = getComputedStyle(follow).backgroundColor;
      follow.disabled = true;
      await waitUntil(() => getComputedStyle(follow).backgroundColor !== pressed, 'a disabled one loses the fill');
    } finally {
      await setForcedColors('none');
    }
  });

  it('paints the playback-rate option list with the themed surface', async () => {
    const { map } = await mountMap(el => {
      el.playbackControls = true;
      el.playbackTrack = track;
      el.style.setProperty('--lr-color-surface', 'rgb(10, 20, 30)');
      el.style.setProperty('--lr-color-text', 'rgb(240, 241, 242)');
    });
    const option = controls(map).rate.querySelector('option')!;
    expect([getComputedStyle(option).backgroundColor, getComputedStyle(option).color]).to.deep.equal(['rgb(10, 20, 30)', 'rgb(240, 241, 242)']);
  });

  it('reconciles the playback scrubber DOM value with live() when a listener reverts a scrub', async () => {
    const { map } = await mountMap(el => {
      el.playbackControls = true;
      el.playbackTrack = track;
    });
    const { position } = controls(map);
    map.seekTrack(start + 1_000);
    await map.updateComplete;
    expect(position.valueAsNumber).to.equal(1_000);

    map.addEventListener('lr-map-playback-progress', event => {
      if (event.detail.time > start + 1_000) map.seekTrack(start + 1_000);
    });
    position.value = '5000';
    position.dispatchEvent(new Event('input'));
    await waitUntil(() => position.value === '1000', 'scrubber reconciles DOM value after reverted scrub');
    expect(position.value).to.equal('1000');
  });

  it('paints forced-colors hover and active outlines on legend toggles and pick controls', async () => {
    const { map } = await mountMap(el => {
      el.legend = [{ color: '#ff0000', label: 'Alpha', pattern: 'solid', value: 'a' }];
      el.legendInteractive = true;
      el.pickMode = true;
    });
    const toggle = map.shadowRoot!.querySelector<HTMLButtonElement>('[part~="legend-toggle"]')!;
    const pickCancel = map.shadowRoot!.querySelector<HTMLButtonElement>('[part="pick-cancel"]')!;
    await setForcedColors('active');
    try {
      expect([getComputedStyle(toggle).outlineStyle, getComputedStyle(pickCancel).outlineStyle]).to.deep.equal(['none', 'none']);
      await hoverUntilMatched(toggle, 'legend toggle hovered');
      expect(getComputedStyle(toggle).outlineStyle).to.equal('solid');
      await hoverUntilMatched(pickCancel, 'pick cancel hovered');
      expect(getComputedStyle(pickCancel).outlineStyle).to.equal('solid');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});

