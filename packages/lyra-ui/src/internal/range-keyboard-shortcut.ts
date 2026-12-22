/**
 * Native ranges can step even when an arrow key has modifiers. Leave the key
 * event available and suppress any synchronous range events from its default action.
 */
export function preserveRangeKeyboardShortcut(event: KeyboardEvent): void {
  if (!event.isTrusted || event.defaultPrevented) return;
  const range = event.currentTarget as HTMLInputElement;
  const value = range.value;
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  const stop = () => controller.abort();
  range.addEventListener('pointerdown', stop, options);
  range.addEventListener('keydown', stop, options);
  range.addEventListener('input', input => {
    if (!input.isTrusted) return;
    range.value = value;
    input.stopImmediatePropagation();
    range.addEventListener('change', change => {
      if (!change.isTrusted) return;
      change.stopImmediatePropagation();
      stop();
    }, options);
  }, options);
  (range.ownerDocument.defaultView ?? globalThis).setTimeout(stop, 0);
}

export interface TimeRangeKeyboardTargetOptions {
  readonly action: number | 'min' | 'max';
  readonly current: number;
  readonly lo: number;
  readonly hi: number;
  readonly reachableMin: number;
  readonly reachableMax: number;
  readonly step: number;
}

/**
 * Resolves the target domain value for a keyboard action on a range handle without allowing
 * IEEE-754 overflow or an unstepped (`step <= 0`) range to swallow the key press.
 * Returns `undefined` when no move is possible (zero span with unstepped range or non-finite action).
 */
export function resolveTimeRangeKeyboardTarget(
  options: TimeRangeKeyboardTargetOptions,
): number | undefined {
  const { action, current, lo, hi, reachableMin, reachableMax, step } = options;
  if (action === 'min') return reachableMin;
  if (action === 'max') return reachableMax;
  if (action === 0 || !Number.isFinite(action)) return undefined;
  const direction = Math.sign(action);
  const safeStep = Number.isFinite(step) && step > 0 ? step : 0;
  let unit = safeStep;
  if (unit === 0) {
    const span = hi - lo;
    unit = Number.isFinite(span) ? span / 100 : hi / 100 - lo / 100;
  }
  if (!(unit > 0)) return undefined;
  const magnitude = unit * Math.abs(action);
  if (!Number.isFinite(magnitude)) return direction > 0 ? reachableMax : reachableMin;
  const candidate = current + direction * magnitude;
  if (!Number.isFinite(candidate)) return direction > 0 ? reachableMax : reachableMin;
  return candidate;
}
