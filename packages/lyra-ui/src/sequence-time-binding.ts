import { simulationClockLifetime, SimulationClockError, type SimulationClock, type ClockSnapshot } from './simulation-clock.js';
import { isTimeIndex, type TimeIndex } from './time-index.js';
import { sequencePlaybackAttachment, type SequencePlaybackOwner } from './internal/sequence-playback-binding.js';

export interface SequenceTimeBindingOptions { readonly signal?: AbortSignal | undefined; }
export type SequenceTimeBindingErrorCode = 'unsupported-control' | 'inactive-control' | 'already-bound' | 'invalid-clock' | 'invalid-index' | 'invalid-options';
export class SequenceTimeBindingError extends Error {
  constructor(readonly code: SequenceTimeBindingErrorCode, message: string = code) { super(message); this.name = 'SequenceTimeBindingError'; }
}
/** Bind a registered sequence control to shared epoch time without registering any elements.
 *  The control tracks the clock's position continuously; a control in time mode (a positive
 *  `durationMs`) shows the clock range as its timeline, and its seeks and rate choices are passed
 *  through to `clock.seek()` and `clock.setRate()`. */
export function bindSequencePlayback(control: HTMLElement, clock: SimulationClock, index: TimeIndex, options: SequenceTimeBindingOptions = {}): () => void {
  const fail = (code: SequenceTimeBindingErrorCode): never => { throw new SequenceTimeBindingError(code); };
  let signal: AbortSignal | undefined;
  try {
    if (options === null || typeof options !== 'object' || Array.isArray(options)) return fail('invalid-options');
    for (const key of Reflect.ownKeys(options)) {
      if (key !== 'signal') return fail('invalid-options');
      const descriptor = Object.getOwnPropertyDescriptor(options, key);
      if (!descriptor || !Object.hasOwn(descriptor, 'value')) return fail('invalid-options');
      signal = descriptor.value as AbortSignal | undefined;
    }
    if (signal !== undefined && (!signal || typeof signal.addEventListener !== 'function' || typeof signal.removeEventListener !== 'function' || typeof signal.aborted !== 'boolean')) return fail('invalid-options');
  } catch { return fail('invalid-options'); }
  if (signal?.aborted) return () => undefined;
  const attachment = sequencePlaybackAttachment(control);
  if (!attachment) return fail('unsupported-control');
  if (!control.isConnected || control.hidden) return fail('inactive-control');
  const lifetime = simulationClockLifetime(clock);
  if (!lifetime) return fail('invalid-clock');
  if (lifetime.disposed()) throw new SimulationClockError('disposed');
  if (!isTimeIndex(index)) return fail('invalid-index');
  if (!attachment.available()) return fail('already-bound');
  let owner: SequencePlaybackOwner | undefined, active = true, initializing = true;
  let unsubscribe: (() => void) | undefined, removeDispose: (() => void) | undefined, removeDelivery: (() => void) | undefined;
  let lastRevision: number | undefined;
  let pendingManual: { forceStep: boolean; forceSeek: boolean } | undefined;
  let action: { delivered: boolean; forceStep: boolean; forceSeek: boolean } | undefined;
  const release = (): void => {
    if (!active) return;
    active = false; signal?.removeEventListener('abort', release);
    unsubscribe?.(); removeDispose?.(); removeDelivery?.(); owner?.release();
  };
  const canPlay = (): boolean => index.length > 1 || (attachment.timeMode() && clock.snapshot.range[1] > clock.snapshot.range[0]);
  const project = (snapshot: ClockSnapshot, forceStep = false, forceSeek = false): void => {
    if (!active || !owner?.current()) return;
    if (action) action.delivered = true;
    forceStep ||= pendingManual?.forceStep ?? false;
    forceSeek ||= pendingManual?.forceSeek ?? false;
    pendingManual = undefined;
    const revisionChanged = lastRevision !== snapshot.revision;
    lastRevision = snapshot.revision;
    const [start, end] = snapshot.range;
    owner.project({
      count: index.length, index: index.locate(snapshot.instant)?.lowerIndex ?? 0, playing: canPlay() && snapshot.mode === 'replay' && snapshot.playing,
      timeMs: snapshot.instant - start, durationMs: end - start, rate: snapshot.rate,
      seeked: forceSeek || (revisionChanged && snapshot.reason === 'seek'),
    }, forceStep, initializing);
  };
  const command = (operation: () => void, forceStep = false, forceSeek = false): void => {
    if (!active) return;
    const deferred = lifetime.isDispatching();
    if (deferred) {
      pendingManual = {
        forceStep: forceStep || (pendingManual?.forceStep ?? false),
        forceSeek: forceSeek || (pendingManual?.forceSeek ?? false),
      };
    }
    const previousAction = action;
    const current = { delivered: false, forceStep, forceSeek }; action = current;
    try {
      operation();
      if (active && !current.delivered && !deferred) project(clock.snapshot, forceStep, forceSeek);
    } finally { if (action === current) action = previousAction; }
  };
  const selected = (): number => index.locate(clock.currentInstant())?.lowerIndex ?? 0;
  const normalized = (value: number): number => Math.max(0, Math.min(index.length - 1, Number.isFinite(value) ? Math.floor(Math.max(0, value)) : 0));
  try {
    signal?.addEventListener('abort', release, { once: true });
    if (!active || signal?.aborted) {
      release(); return release;
    }
    unsubscribe = clock.subscribe(value => project(value, action?.forceStep ?? false, action?.forceSeek ?? false));
    if (!active || signal?.aborted) {
      // Catch-up may abort before subscribe returns its cleanup.
      unsubscribe(); release(); return release;
    }
    if (lifetime.disposed()) throw new SimulationClockError('disposed');
    // Catch-up can synchronously invoke another owner or retire this host. Recheck at
    // the commit boundary; a failed outer transaction releases only its own subscription.
    if (!control.isConnected || control.hidden) return fail('inactive-control');
    if (!attachment.available()) return fail('already-bound');
    owner = attachment.attach({
      play: () => { if (canPlay()) command(() => clock.play()); },
      pause: () => command(() => clock.pause()),
      toggle: () => { if (canPlay()) command(() => clock.snapshot.playing ? clock.pause() : clock.play()); },
      next: () => { const next = selected() + 1; if (next < index.length) command(() => clock.stepTo(index.instantAt(next)), true); },
      previous: () => { const previous = selected() - 1; if (previous >= 0) command(() => clock.stepTo(index.instantAt(previous)), true); },
      goTo: value => { if (index.length) command(() => clock.seek(index.instantAt(normalized(value))), true, true); },
      seek: value => {
        const [start, end] = clock.snapshot.range;
        command(() => clock.seek(Math.max(start, Math.min(end, start + (Number.isFinite(value) ? value : 0)))), false, true);
      },
      setRate: value => { if (Number.isFinite(value) && value > 0) command(() => clock.setRate(value)); },
    }, release);
    project(clock.snapshot);
    initializing = false;
    removeDispose = lifetime.onDispose(release);
    removeDelivery = lifetime.onDelivery(() => {
      if (pendingManual) project(clock.snapshot, pendingManual.forceStep, pendingManual.forceSeek);
    });
    if (signal?.aborted) release();
    return release;
  } catch (error) { release(); throw error; }
}
