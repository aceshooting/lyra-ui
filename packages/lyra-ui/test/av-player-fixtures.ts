import { waitUntil } from '@open-wc/testing';
import type { LyraAvPlayer, LyraAvCue } from '../src/components/lr-av-player.js';
import { hoverUntilMatched } from './wtr-mouse.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../src/internal/announcer.js';

export const MP3_SRC = 'https://example.test/podcast.mp3';

export const MP4_SRC = 'https://example.test/clip.mp4';

/**
 * Waits until `target`'s bounding rect stops changing for two consecutive samples. Most fixtures in
 * this file point `src` at a host that never resolves (the rate-select test, the timeline/marker/cue
 * hover-feedback test, and the withCues()-based cue-hover-bg fixture all do), so the native `error`
 * event that follows lands asynchronously and swaps in a `part="error"` banner above the
 * toolbar/timeline, shifting every control below it. That shift can land after a pointer has already
 * been landed on a hover target, silently dropping `:hover` mid-poll -- worse under coverage
 * instrumentation, which slows the event loop enough to widen the race window. Not every fixture
 * carries a `src` (the marker/press test below renders `kind="audio"` with none), but the wait is
 * cheap and a no-op once the rect is already quiet, so call it before the first hover/press in every
 * test rather than tracking which fixtures are actually exposed to the race.
 */
export async function waitForStableLayout(
  target: Element,
  { quietMs = 150, timeoutMs = 2000 }: { quietMs?: number; timeoutMs?: number } = {},
): Promise<void> {
  const settle = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
  let previous = target.getBoundingClientRect();
  let stableSince = Date.now();
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    // wait-reason: quiet-period layout detection polls the rect at a fixed cadence (no event signals layout stability)
    await settle(30);
    const rect = target.getBoundingClientRect();
    if (
      rect.top !== previous.top ||
      rect.left !== previous.left ||
      rect.width !== previous.width ||
      rect.height !== previous.height
    ) {
      previous = rect;
      stableSince = Date.now();
      continue;
    }
    if (Date.now() - stableSince >= quietMs) return;
  }
}

/**
 * Lands the pointer on `target` and polls `predicate` for the transitioned hover/active paint it
 * is expected to produce. Tolerant of the late layout shift `waitForStableLayout` documents: waits
 * the layout out before the first hover, and re-lands the pointer if the poll ever observes
 * `:hover` lost rather than letting the predicate race a target that moved out from under an
 * already-landed pointer.
 */
export async function hoverAndAwaitPaint(
  target: Element,
  hoverMessage: string,
  predicate: () => boolean,
  paintMessage: string,
  options: { timeout?: number; point?: (rect: DOMRect) => [number, number] } = {},
): Promise<void> {
  const { timeout = 2000, point } = options;
  await waitForStableLayout(target);
  await hoverUntilMatched(target, hoverMessage, point);
  await waitUntil(
    async () => {
      if (!target.matches(':hover')) {
        await hoverUntilMatched(target, hoverMessage, point);
      }
      return predicate();
    },
    paintMessage,
    { timeout },
  );
}

export function assertiveAnnouncements(): string[] {
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`,
  );
  return sink ? Array.from(sink.children, (child) => child.textContent ?? '') : [];
}

/** Canvas-unit tests own visibility explicitly; observer lifecycle is covered in its dedicated
 * suite above. Disconnecting the real observer prevents a late browser delivery from racing the
 * geometry/theme assertion under test. */
export function enableWaveformPainting(el: LyraAvPlayer): void {
  const internals = el as unknown as {
    unbindWaveformVisibilityObserver(): void;
    waveformVisible: boolean;
    drawWaveform(): void;
  };
  internals.unbindWaveformVisibilityObserver();
  internals.waveformVisible = true;
  internals.drawWaveform();
}

export const CUES: LyraAvCue[] = [
  { cueId: 'c1', start: 0, end: 10, text: 'Welcome to the show', speaker: 'Host' },
  { cueId: 'c2', start: 10, end: 25, text: 'Today we discuss agents', speaker: 'Host' },
  { cueId: 'c3', start: 25, end: 40, text: 'Thanks for having me', speaker: 'Guest' },
];

export function mediaEl(el: LyraAvPlayer): HTMLMediaElement {
  return el.shadowRoot!.querySelector('audio, video') as HTMLMediaElement;
}

// `renderItem`'s output (the `[part~="cue"]` rows) renders inside `<lr-virtual-list>`'s own nested
// shadow root, not directly in `el.shadowRoot` -- same pattern documented/used by pdf-viewer.test.ts
// for its `[part="page"]` rows.
export function cueRows(el: LyraAvPlayer): HTMLButtonElement[] {
  const list = el.shadowRoot!.querySelector('lr-virtual-list');
  return [...(list?.shadowRoot?.querySelectorAll('[part~="cue"]') ?? [])] as HTMLButtonElement[];
}
