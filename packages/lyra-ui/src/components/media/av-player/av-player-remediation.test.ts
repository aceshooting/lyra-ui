import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import '../../lr-av-player.js';
import type { LyraAvCue } from '../../lr-av-player.js';
import {
  hoverUntilMatched,
  resetMouse,
  sendMouse,
  settlePointer,
} from '../../../../test/wtr-mouse.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { cueRows, enableWaveformPainting } from '../../../../test/av-player-fixtures.js';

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

type Player = HTMLElementTagNameMap['lr-av-player'];
const SRC_A = 'https://example.test/a.mp3';
const SRC_B = 'https://example.test/b.mp3';
const native = (el: Player): HTMLMediaElement => el.shadowRoot!.querySelector('audio, video') as HTMLMediaElement;
async function loadMetadata(el: Player, duration = 100): Promise<HTMLMediaElement> {
  const media = native(el);
  Object.defineProperty(media, 'duration', { value: duration, configurable: true });
  media.dispatchEvent(new Event('loadedmetadata'));
  await el.updateComplete;
  return media;
}

describe('legacy cue snapshot boundary', () => {
  it('does not re-read a mutated cue array on an unrelated keyless update or a reconnect', async () => {
    const cues = [{ cueId: 'a', start: 0, end: 5, text: 'Original' }];
    const el = await fixture<Player>(html`<lr-av-player kind="audio" .cues=${cues}></lr-av-player>`);
    cues[0]!.text = 'Mutated';
    cues.push({ cueId: 'b', start: 5, end: 9, text: 'Added' });
    el.requestUpdate();
    await el.updateComplete;
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;
    expect(el.cues.map((cue) => cue.text)).to.deep.equal(['Original']);
  });

  it('publishes cues assigned while a cue source was bound once the source is cleared', async () => {
    const el = await fixture<Player>(html`<lr-av-player kind="audio"></lr-av-player>`);
    el.cueSource = { revision: 1, count: 0, getCue: () => null, findCue: () => null,
      activeAt: () => ({ index: null, cue: null, validFrom: 0, validUntil: Infinity }),
      search: () => ({ count: 0, getMatch: () => { throw new Error('none'); } }) } as unknown as Player['cueSource'];
    await el.updateComplete;
    const cues = [{ cueId: 'deferred', start: 0, end: 2, text: 'Deferred' }];
    el.cues = cues;
    cues[0]!.text = 'Mutated while deferred';
    el.cueSource = null;
    await el.updateComplete;
    expect(el.cues.map((cue) => cue.text)).to.deep.equal(['Deferred']);
  });
});

describe('timeline highlight markers', () => {
  it('projects time-range anchors safely and keeps rendering when an anchor turns hostile', async () => {
    const anchor = { kind: 'time-range', start: 10, end: 20 } as { kind: 'time-range'; start: number; end?: number };
    const el = await fixture<Player>(html`<lr-av-player src=${SRC_A} .highlights=${[
      { id: 'hostile', anchor },
      { id: 'nan', anchor: { kind: 'time-range', start: Number.NaN } },
      { id: 'ok', anchor: { kind: 'time-range', start: 30 } },
    ]}></lr-av-player>`);
    await loadMetadata(el);
    Object.defineProperty(anchor, 'start', { configurable: true, get: () => { throw new Error('hostile getter'); } });
    Object.defineProperty(anchor, 'kind', { configurable: true, get: () => { throw new Error('hostile getter'); } });
    el.activeHighlightId = 'hostile';
    await el.updateComplete;
    const markers = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="timeline-marker"]')];
    expect(markers.length).to.equal(2);
    markers[0]!.click();
    expect(native(el).currentTime).to.equal(10);
  });

  it('renders at most the shared highlight candidate ceiling of markers', async () => {
    const highlights = Array.from({ length: 2_500 }, (_, index) => ({ id: `h${index}`, anchor: { kind: 'time-range' as const, start: index / 100 } }));
    const el = await fixture<Player>(html`<lr-av-player src=${SRC_A} .highlights=${highlights}></lr-av-player>`);
    await loadMetadata(el);
    expect(el.shadowRoot!.querySelectorAll('[part="timeline-marker"]').length).to.equal(1_000);
  });

  it('refuses a non-finite or negative time-range anchor start', async () => {
    const el = await fixture<Player>(html`<lr-av-player src=${SRC_A}></lr-av-player>`);
    const media = await loadMetadata(el);
    media.currentTime = 7;
    const timing = el as unknown as { anchorRetryIntervalMs: number; anchorTimeoutMs: number };
    timing.anchorRetryIntervalMs = 0;
    timing.anchorTimeoutMs = 0;
    expect(await el.scrollToAnchor({ kind: 'time-range', start: Number.NaN })).to.equal(false);
    expect(await el.scrollToAnchor({ kind: 'time-range', start: -4 })).to.equal(false);
    expect(media.currentTime).to.equal(7);
  });
});

it('repairs invalid playback-rate, volume and controls-surface attributes', async () => {
  const el = await fixture<Player>(html`<lr-av-player kind="audio" playback-rate="2" volume="0.5" controls-surface="clear"></lr-av-player>`);
  el.setAttribute('playback-rate', 'bogus');
  el.setAttribute('volume', '-3');
  el.setAttribute('controls-surface', 'bogus');
  await el.updateComplete;
  expect([el.playbackRate, el.getAttribute('playback-rate'), el.volume, el.getAttribute('volume'), el.controlsSurface, el.getAttribute('controls-surface')])
    .to.deep.equal([1, '1', 0, '0', 'regular', 'regular']);
  el.setAttribute('volume', '0');
  el.setAttribute('volume', '7');
  el.setAttribute('playback-rate', '1');
  el.setAttribute('playback-rate', 'NaN');
  await el.updateComplete;
  expect([el.getAttribute('volume'), el.getAttribute('playback-rate')]).to.deep.equal(['1', '1']);
});

it('cancels a pending time-range anchor retry when the source changes', async () => {
  const el = await fixture<Player>(html`<lr-av-player src=${SRC_A}></lr-av-player>`);
  const pending = el.scrollToAnchor({ kind: 'time-range', start: 25 });
  el.src = SRC_B;
  await el.updateComplete;
  const media = await loadMetadata(el);
  expect(await pending).to.equal(false);
  expect(media.currentTime).to.not.equal(25);
});

it('renders no template whitespace under a preserving white-space with markers and a transcript', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre"><lr-av-player src=${SRC_A}
    .cues=${[{ cueId: 'a', start: 0, end: 5, text: 'Hello', speaker: 'Host' }]}
    .highlights=${[{ id: 'h', anchor: { kind: 'time-range', start: 10, end: 20 } }]}></lr-av-player></div>`);
  const el = wrapper.querySelector('lr-av-player')!;
  await loadMetadata(el);
  await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null);
  // The transcript list's own rows and spacers belong to lr-virtual-list's template.
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  expect(renderedTemplateWhitespace(el, { allow: (text) => list.shadowRoot!.contains(text) || text.parentNode === list }))
    .to.deep.equal([]);
});

it('does not emit spurious lr-rate-change on initial mount or detached write', async () => {
  const rates: number[] = [];
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  host.addEventListener('lr-rate-change', (event) => {
    rates.push((event as CustomEvent<{ rate: number }>).detail.rate);
  });
  render(html`<lr-av-player kind="audio" playback-rate="1.5"></lr-av-player>`, host);
  const el = host.querySelector<Player>('lr-av-player')!;
  await el.updateComplete;
  expect(rates).to.deep.equal([]);
  el.playbackRate = 2;
  await el.updateComplete;
  expect(rates).to.deep.equal([2]);

  const detached = document.createElement('lr-av-player') as Player;
  const detachedRates: number[] = [];
  detached.addEventListener('lr-rate-change', (event) => {
    detachedRates.push((event as CustomEvent<{ rate: number }>).detail.rate);
  });
  detached.playbackRate = 1.25;
  host.append(detached);
  await detached.updateComplete;
  expect(detachedRates).to.deep.equal([]);
});

it('restores controls-surface reflection when removed at default regular', async () => {
  const el = await fixture<Player>(html`<lr-av-player kind="audio" controls-surface="regular"></lr-av-player>`);
  expect(el.getAttribute('controls-surface')).to.equal('regular');
  el.removeAttribute('controls-surface');
  await el.updateComplete;
  expect(el.controlsSurface).to.equal('regular');
  expect(el.getAttribute('controls-surface')).to.equal('regular');
});

it('redraws waveform canvas when devicePixelRatio changes without a layout resize', async () => {
  const listeners: Array<() => void> = [];
  const originalMatchMedia = window.matchMedia.bind(window);
  const originalDpr = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
  let dpr = 1;
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => dpr });
  window.matchMedia = ((query: string) => {
    if (query.startsWith('(resolution:')) {
      const mql = {
        matches: true,
        media: query,
        addEventListener: (_type: string, cb: () => void) => { listeners.push(cb); },
        removeEventListener: (_type: string, cb: () => void) => {
          const index = listeners.indexOf(cb);
          if (index >= 0) listeners.splice(index, 1);
        },
      };
      return mql as unknown as MediaQueryList;
    }
    return originalMatchMedia(query);
  }) as typeof window.matchMedia;
  let el: Player | undefined;
  try {
    el = await fixture<Player>(html`<lr-av-player kind="audio" .peaks=${[0.2, 0.8]}></lr-av-player>`);
    enableWaveformPainting(el);
    const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('canvas')!;
    Object.defineProperty(canvas, 'clientWidth', { configurable: true, value: 100 });
    Object.defineProperty(canvas, 'clientHeight', { configurable: true, value: 20 });
    window.dispatchEvent(new Event('resize'));
    expect(canvas.width).to.equal(100);
    dpr = 2;
    const activeListener = listeners.at(-1);
    expect(activeListener !== undefined).to.equal(true);
    activeListener!();
    expect(canvas.width).to.equal(200);
  } finally {
    el?.remove();
    window.matchMedia = originalMatchMedia;
    if (originalDpr) Object.defineProperty(window, 'devicePixelRatio', originalDpr);
    else delete (window as unknown as { devicePixelRatio?: number }).devicePixelRatio;
  }
});

it('preserves cue-current contrast, inset focus ring, and timeline/cue outlines under forced colors', async function () {
  if (!(await enterForcedColors())) this.skip();
  try {
    const cues: LyraAvCue[] = [
      { cueId: 'c1', start: 0, end: 10, text: 'Current cue' },
      { cueId: 'c2', start: 10, end: 20, text: 'Next cue' },
    ];
    const el = await fixture<Player>(html`<lr-av-player
      kind="audio"
      .cues=${cues}
      .highlights=${[{ id: 'h1', anchor: { kind: 'time-range', start: 5, end: 8 }, label: 'Mark' }]}
    ></lr-av-player>`);
    await loadMetadata(el, 30);
    el.seek(2);
    await el.updateComplete;
    await waitUntil(() => cueRows(el).length === 2, 'cues render');
    const [currentCue, nextCue] = cueRows(el) as [HTMLButtonElement, HTMLButtonElement];
    const cueTime = currentCue.querySelector<HTMLElement>('[part="cue-time"]')!;

    const restBg = getComputedStyle(currentCue).backgroundColor;
    const restColor = getComputedStyle(currentCue).color;
    expect(getComputedStyle(cueTime).color).to.equal(restColor);

    await stableRect(currentCue);
    await hoverUntilMatched(currentCue, 'current cue hovered');
    expect(getComputedStyle(currentCue).backgroundColor).to.equal(restBg);
    expect(getComputedStyle(currentCue).color).to.equal(restColor);
    await sendMouse({ type: 'down' });
    await waitUntil(() => currentCue.matches(':active'), 'current cue pressed');
    expect(getComputedStyle(currentCue).backgroundColor).to.equal(restBg);
    expect(getComputedStyle(currentCue).color).to.equal(restColor);
    await resetMouse();

    await focusByKeyboard(currentCue);
    expect(getComputedStyle(currentCue).outlineColor).to.equal(restColor);
    expect(getComputedStyle(currentCue).outlineColor).to.not.equal(restBg);

    await stableRect(nextCue);
    await hoverUntilMatched(nextCue, 'next cue hovered');
    expect(getComputedStyle(nextCue).outlineStyle).to.equal('solid');

    const timeline = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline"]')!;
    await stableRect(timeline);
    await hoverUntilMatched(timeline, 'timeline hovered');
    expect(getComputedStyle(timeline).outlineStyle).to.equal('solid');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

it('suppresses spurious host blur and focus events when moving focus across internal player controls', async () => {
  const cues: LyraAvCue[] = [
    { cueId: 'c1', start: 0, end: 10, text: 'First cue' },
    { cueId: 'c2', start: 10, end: 20, text: 'Second cue' },
  ];
  const wrap = await fixture<HTMLDivElement>(html`
    <div>
      <lr-av-player
        kind="audio"
        .cues=${cues}
        .highlights=${[{ id: 'h1', anchor: { kind: 'time-range', start: 5, end: 8 }, label: 'Mark' }]}
      ></lr-av-player>
      <button id="outside" type="button">Outside</button>
    </div>
  `);
  const el = wrap.querySelector<Player>('lr-av-player')!;
  const outside = wrap.querySelector<HTMLButtonElement>('#outside')!;
  await loadMetadata(el, 30);
  await waitUntil(() => cueRows(el).length === 2, 'cues render');

  let hostFocus = 0;
  let hostBlur = 0;
  el.addEventListener('focus', () => { hostFocus += 1; });
  el.addEventListener('blur', () => { hostBlur += 1; });

  const rateSelect = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="rate-select"]')!;
  const timeline = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline"]')!;
  const marker = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="timeline-marker"]')!;
  const cue = cueRows(el)[0] as HTMLButtonElement;

  rateSelect.focus();
  expect(hostFocus).to.equal(1);
  expect(hostBlur).to.equal(0);

  timeline.focus();
  marker.focus();
  cue.focus();
  rateSelect.focus();
  expect(hostFocus).to.equal(1);
  expect(hostBlur).to.equal(0);

  outside.focus();
  expect(hostBlur).to.equal(1);
});

it('refuses play() and toggle() while removed and plays again after it returns', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-av-player']>(html`<lr-av-player></lr-av-player>`);
  const parent = el.parentElement!;
  let plays = 0;
  const media = el.shadowRoot!.querySelector<HTMLMediaElement>('[part="media"]')!;
  media.play = async () => { plays += 1; };
  el.remove();
  await el.play();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.play();
  el.toggle();
  expect(plays).to.equal(0);
  parent.append(el);
  await el.play();
  expect(plays).to.equal(1);
});

it('plays the replacement that an lr-render-error listener sets for a refused src', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-av-player']>(html`<lr-av-player></lr-av-player>`);
  const played: string[] = [];
  const own = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = async function () { played.push(this.getAttribute('src') ?? ''); };
  try {
    el.addEventListener('lr-render-error', () => {
      el.src = '/replacement.mp4';
      void el.play();
    }, { once: true });
    el.src = 'javascript:alert(1)';
    await el.updateComplete;
    await el.updateComplete;
    expect(played).to.deep.equal(['/replacement.mp4']);
  } finally {
    HTMLMediaElement.prototype.play = own;
    el.src = '';
    await el.updateComplete;
  }
});
