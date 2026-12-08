import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-av-player.js';
import type { LyraAvCue } from '../../lr-av-player.js';
import {
  hoverUntilMatched,
  resetMouse,
  sendMouse,
  settlePointer,
} from '../../../../test/wtr-mouse.js';

/**
 * Resolve once `target`'s box has stopped moving.
 *
 * The transport-controls row re-lays out when metadata arrives (the duration label goes from a
 * placeholder to a real timestamp, which resizes the flexible timeline next to it), so a pointer
 * dispatched at a rect read before that settle can land outside the element it was aimed at.
 * `hoverUntilMatched()` recovers from that, but only after burning a full retry window -- waiting
 * for a stable box first keeps the landing on its fast path.
 */
async function stableRect(target: Element): Promise<void> {
  const frame = (): Promise<void> =>
    new Promise((resolve) => {
      requestAnimationFrame(() => resolve());
    });
  let previous = '';
  for (let attempt = 0; attempt < 10; attempt += 1) {
    await frame();
    const { left, top, width, height } = target.getBoundingClientRect();
    const current = `${left},${top},${width},${height}`;
    if (current === previous) return;
    previous = current;
  }
}

it('consumes removed mime-type as absent with null readback and later audio detection recovery', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-av-player']>(html`<lr-av-player mime-type="audio/mpeg"></lr-av-player>`);
  expect(el.shadowRoot!.querySelector('[part="media"]')!.localName).to.equal('audio');
  el.removeAttribute('mime-type');
  await el.updateComplete;
  expect(el.mimeType).to.equal(null);
  expect(el.shadowRoot!.querySelector('[part="media"]')!.localName).to.equal('video');
  el.setAttribute('mime-type', '');
  await el.updateComplete;
  expect(el.mimeType).to.equal('');
  expect(el.shadowRoot!.querySelector('[part="media"]')!.localName).to.equal('video');
  el.setAttribute('mime-type', 'audio/mpeg');
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="media"]')!.localName).to.equal('audio');
});

it('keeps the unavailable timeline resting paint under hover and press while retaining enabled feedback', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-av-player']>(html`<lr-av-player data-lr-theme-scope style="inline-size: 400px; --lr-transition-fast: 0s;"></lr-av-player>`);
  const timeline = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline"]')!;
  const read = (): string[] => { const style = getComputedStyle(timeline); return [style.backgroundColor, style.borderColor]; };
  await resetMouse();
  const resting = read();
  expect(timeline.getAttribute('aria-disabled')).to.equal('true');
  try {
    await stableRect(timeline);
    await hoverUntilMatched(timeline, 'unavailable timeline should receive hover');
    // A hover/press that must change NOTHING cannot be polled for -- "the pointer event has not
    // been processed yet" and "it was correctly inert" read identically. Two frames turns each
    // read into a real assertion (docs/agents/testing.md).
    await settlePointer();
    expect(read()).to.deep.equal(resting);
    await sendMouse({ type: 'down' });
    await settlePointer();
    expect(read()).to.deep.equal(resting);
    await resetMouse();
    const media = el.shadowRoot!.querySelector<HTMLMediaElement>('[part="media"]')!;
    Object.defineProperty(media, 'duration', { configurable: true, value: 100 });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    expect(timeline.getAttribute('aria-disabled')).to.equal('false');
    const enabledRest = read();
    // Metadata re-rendered the control row, so let the timeline's box settle before aiming at it.
    await stableRect(timeline);
    await hoverUntilMatched(timeline, 'enabled timeline should receive hover');
    // This paint MUST change, so poll it instead of reading after a fixed number of frames: a
    // pointer-driven repaint is not guaranteed to land within two frames on every engine.
    await waitUntil(
      () => read().join('|') !== enabledRest.join('|'),
      'hovering the enabled timeline never repainted it',
    );
    expect(read()).to.not.deep.equal(enabledRest);
  } finally { await resetMouse(); }
});

for (const count of [128, 256]) {
  it(`bounds omitted-end reconciliation linearly for ${count} admitted cues on public seek and native timeupdate`, async () => {
    const cues: LyraAvCue[] = Array.from({ length: count }, (_, index) => ({ cueId: `cue-${index}`, start: index, text: `Cue ${index}` }));
    const el = await fixture<HTMLElementTagNameMap['lr-av-player']>(html`<lr-av-player kind="audio" .cues=${cues}></lr-av-player>`);
    const media = el.shadowRoot!.querySelector<HTMLMediaElement>('[part="media"]')!;
    Object.defineProperty(media, 'duration', { configurable: true, value: count + 1 });
    Object.defineProperty(media, 'currentTime', { configurable: true, writable: true, value: 0 });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    // Count effective start reads, rather than use elapsed-time thresholds that vary by engine.
    const internal = el as unknown as { safeCueStart(cue: LyraAvCue): number };
    const original = internal.safeCueStart;
    let reads = 0;
    internal.safeCueStart = function (cue) { reads += 1; return original.call(this, cue); };
    const changes: Array<{ cueId: string | null; index: number }> = [];
    el.addEventListener('lr-cue-change', (event) => changes.push(event.detail));
    try {
      el.seek(count / 2 + 0.5);
      expect(changes.at(-1)).to.deep.equal({ cueId: `cue-${count / 2}`, index: count / 2 });
      expect(reads, 'each reconciliation reads at most a constant number of starts per cue').to.be.at.most(count * 4);
      reads = 0;
      media.currentTime = count - 0.5;
      media.dispatchEvent(new Event('timeupdate'));
      expect(changes.at(-1)).to.deep.equal({ cueId: `cue-${count - 1}`, index: count - 1 });
      expect(reads).to.be.at.most(count * 4);
    } finally { internal.safeCueStart = original; }
  });
}

it('keeps inferred ends chronological through equal starts, explicit overlaps, duration changes and same-task cue replacement', async () => {
  const cues: LyraAvCue[] = [
    { cueId: 'late', start: 20, text: 'Last open' },
    { cueId: 'early', start: 0, text: 'First open' },
    { cueId: 'equal-first', start: 10, text: 'Equal first' },
    { cueId: 'equal-last', start: 10, text: 'Equal last' },
    { cueId: 'overlap', start: 5, end: 25, text: 'Explicit overlap' },
    { cueId: 'equal-first', start: 12, text: 'Duplicate omitted' },
  ];
  const el = await fixture<HTMLElementTagNameMap['lr-av-player']>(html`<lr-av-player kind="audio" .cues=${cues}></lr-av-player>`);
  const media = el.shadowRoot!.querySelector<HTMLMediaElement>('[part="media"]')!;
  let duration = 40;
  Object.defineProperty(media, 'duration', { configurable: true, get: () => duration });
  Object.defineProperty(media, 'currentTime', { configurable: true, writable: true, value: 0 });
  const changes: Array<{ cueId: string | null; index: number }> = [];
  el.addEventListener('lr-cue-change', (event) => changes.push(event.detail));
  media.dispatchEvent(new Event('loadedmetadata'));
  await el.updateComplete;
  expect(el.cues.map((cue) => cue.cueId)).to.deep.equal(['late', 'early', 'equal-first', 'equal-last', 'overlap']);
  for (const [time, cueId, index] of [[2, 'early', 1], [7, 'overlap', 4], [10, 'equal-last', 3], [21, 'late', 0]] as const) {
    el.seek(time);
    expect(changes.at(-1)).to.deep.equal({ cueId, index });
  }
  duration = 10;
  media.dispatchEvent(new Event('durationchange'));
  el.seek(10);
  expect(changes.at(-1)).to.deep.equal({ cueId: 'equal-last', index: 3 });
  duration = 40;
  media.dispatchEvent(new Event('durationchange'));
  el.seek(21);
  expect(changes.at(-1)).to.deep.equal({ cueId: 'late', index: 0 });
  el.cues = [{ cueId: 'replacement-open', start: 0, text: 'Open' }, { cueId: 'replacement-end', start: 3, end: 4, text: 'Finite' }];
  // The public seek must use the new snapshot before Lit renders the replacement.
  el.seek(5);
  expect(changes.at(-1)).to.deep.equal({ cueId: null, index: -1 });
});

type AvPlayer = HTMLElementTagNameMap['lr-av-player'];
const mediaOf = (el: AvPlayer): HTMLMediaElement => el.shadowRoot!.querySelector<HTMLMediaElement>('[part="media"]')!;

it('keeps the rate select on the current rate after a user choice and later programmatic writes', async () => {
  const el = await fixture<AvPlayer>(html`<lr-av-player kind="audio" .rates=${[1, 1.5, 2]}></lr-av-player>`);
  const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="rate-select"]')!;
  // A user pick marks that option dirty, after which its selected attribute alone no longer moves it.
  select.options[1]!.selected = true;
  select.dispatchEvent(new Event('change'));
  await el.updateComplete;
  expect(el.playbackRate).to.equal(1.5);
  el.playbackRate = 1;
  await el.updateComplete;
  expect(select.value).to.equal('1');
  el.playbackRate = 1.5;
  await el.updateComplete;
  expect(select.value).to.equal('1.5');
});

it('flushes the final throttled position and cue when playback ends, without repeating it', async () => {
  const el = await fixture<AvPlayer>(html`<lr-av-player kind="audio"></lr-av-player>`);
  const media = mediaOf(el);
  Object.defineProperty(media, 'duration', { configurable: true, value: 30 });
  Object.defineProperty(media, 'currentTime', { configurable: true, writable: true, value: 29.9 });
  media.dispatchEvent(new Event('loadedmetadata'));
  await el.updateComplete;
  const times: number[] = [];
  el.addEventListener('lr-time-change', (event) => times.push(event.detail.currentTime));
  media.dispatchEvent(new Event('timeupdate'));
  media.currentTime = 30;
  media.dispatchEvent(new Event('timeupdate'));
  expect(times, 'the second tick falls inside the throttle window').to.deep.equal([29.9]);
  media.dispatchEvent(new Event('ended'));
  await el.updateComplete;
  expect(times).to.deep.equal([29.9, 30]);
  expect(el.shadowRoot!.querySelector('[part="timeline"]')!.getAttribute('aria-valuenow')).to.equal('30');
  media.dispatchEvent(new Event('ended'));
  expect(times).to.deep.equal([29.9, 30]);
});

it('treats a whitespace-only src as no source rather than an unsafe one', async () => {
  const el = await fixture<AvPlayer>(html`<lr-av-player kind="audio"></lr-av-player>`);
  let errors = 0;
  el.addEventListener('lr-render-error', () => { errors += 1; });
  el.src = '   ';
  await el.updateComplete;
  expect(errors).to.equal(0);
  expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  expect(mediaOf(el).hasAttribute('src')).to.equal(false);
});

it('detects audio from a padded, upper-case MIME type and restores string defaults on removal', async () => {
  const el = await fixture<AvPlayer>(html`<lr-av-player mime-type=" AUDIO/MPEG " src="https://example.test/a.mp3" name="Clip" poster="https://example.test/p.png"></lr-av-player>`);
  expect(mediaOf(el).localName).to.equal('audio');
  for (const attribute of ['src', 'name', 'poster']) el.removeAttribute(attribute);
  await el.updateComplete;
  expect([el.src, el.name, el.poster]).to.deep.equal(['', '', '']);
});

it('waits for fresh visibility when a cleared waveform returns', async () => {
  const original = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
  const callbacks: IntersectionObserverCallback[] = [];
  class TestIntersectionObserver {
    constructor(callback: IntersectionObserverCallback) { callbacks.push(callback); }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): IntersectionObserverEntry[] { return []; }
    readonly root = null;
    readonly rootMargin = '0px';
    readonly thresholds = [0];
  }
  Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: TestIntersectionObserver });
  const entry = (target: Element, isIntersecting: boolean): IntersectionObserverEntry => {
    const bounds = target.getBoundingClientRect();
    return {
      target, time: performance.now(), rootBounds: null, boundingClientRect: bounds,
      intersectionRect: isIntersecting ? bounds : new DOMRectReadOnly(), isIntersecting,
      intersectionRatio: isIntersecting ? 1 : 0,
    };
  };
  try {
    const el = await fixture<AvPlayer>(html`<lr-av-player .peaks=${[0.25, 0.75]}></lr-av-player>`);
    const frame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()));
    callbacks[0]!([entry(el, true)], {} as IntersectionObserver);
    await frame();
    let paints = 0;
    const internals = el as unknown as { paintWaveform(): void };
    const paint = internals.paintWaveform.bind(el);
    internals.paintWaveform = () => { paints += 1; paint(); };
    el.peaks = [];
    await el.updateComplete;
    el.peaks = [0.5, 1];
    await el.updateComplete;
    expect(paints, 'visibility seen before the waveform was cleared is not trusted').to.equal(0);
    callbacks.at(-1)!([entry(el, true)], {} as IntersectionObserver);
    await frame();
    expect(paints).to.equal(1);
  } finally {
    if (original) Object.defineProperty(window, 'IntersectionObserver', original);
    else delete (window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver;
  }
});

it('reveals search matches only through a usable transcript list on a connected player', async () => {
  const cues: LyraAvCue[] = [
    { cueId: 'a', start: 0, end: 5, text: 'alpha' },
    { cueId: 'b', start: 5, end: 10, text: 'beta alpha' },
  ];
  const el = await fixture<AvPlayer>(html`<lr-av-player kind="audio" .cues=${cues}></lr-av-player>`);
  await el.updateComplete;
  const list = el.shadowRoot!.querySelector<HTMLElement>('lr-virtual-list')!;
  // An unregistered list element carries no scrollToIndex().
  Object.defineProperty(list, 'scrollToIndex', { configurable: true, value: undefined });
  try {
    expect(await el.search('alpha')).to.equal(2);
    expect(await el.searchNext()).to.equal(true);
  } finally {
    delete (list as unknown as { scrollToIndex?: unknown }).scrollToIndex;
  }
  let scrolls = 0;
  Object.defineProperty(list, 'scrollToIndex', { configurable: true, value: () => { scrolls += 1; } });
  const pending = el.searchNext();
  el.remove();
  expect(await pending).to.equal(true);
  expect(scrolls, 'a detached player does not scroll its transcript').to.equal(0);
});
