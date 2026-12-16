import { ModelWorkMeter, type ModelIncrementalWork, type ModelWorkUnit } from './model-work.js';

interface ModelWorkBatch {
  readonly unit: ModelWorkUnit;
  /** Consume at most limit units; unfinished batches must consume at least one. */
  run(limit: number): { readonly used: number; readonly done: boolean };
}
/** Visit `count` items, spending one unit each, without resuming the generator per item. */
export function modelWorkBatch(unit: ModelWorkUnit, count: number, visit: (index: number) => void): ModelWorkBatch {
  let index = 0;
  return { unit, run(limit) {
    const start = index; const end = Math.min(count, start + limit);
    while (index < end) visit(index++);
    return { used: index - start, done: index === count };
  } };
}
type ModelWorkRequest = ModelWorkUnit | ModelWorkBatch;
export type ModelWorkGenerator<T> = Generator<ModelWorkRequest, T, void>;

const MAX_BATCH_UNITS = 4096;

/** Generators request a unit before performing its bounded operation. */
export function createModelGeneratorWork<T>(factory: () => ModelWorkGenerator<T>): ModelIncrementalWork<T> {
  let initialize: (() => ModelWorkGenerator<T>) | undefined = factory;
  let generator: ModelWorkGenerator<T> | undefined;
  let request: IteratorResult<ModelWorkRequest, T> | undefined;
  let terminal = false; let stepping = false;
  // A caller hook may dispose the work from inside a step; a running generator cannot be returned,
  // so the step itself notices and unwinds it.
  const active = (): void => { if (terminal) throw new Error('Model work is no longer active'); };
  const release = (): void => {
    const retired = generator; generator = undefined; request = undefined; initialize = undefined;
    retired?.return(undefined as T);
  };
  return {
    step(budget) {
      active();
      if (stepping) throw new Error('Model work is already running');
      const meter = new ModelWorkMeter(budget);
      stepping = true;
      try {
        if (!generator) { generator = initialize!(); initialize = undefined; }
        if (!request) { request = generator.next(); active(); }
        while (!request.done) {
          if (typeof request.value === 'string') {
            if (!meter.take(request.value)) return { done: false, used: meter.used };
            request = generator.next(); active();
          } else {
            const batch = request.value;
            const limit = Math.min(MAX_BATCH_UNITS, meter.remaining(batch.unit));
            if (limit === 0) return { done: false, used: meter.used };
            const result = batch.run(limit); active();
            if (!Number.isSafeInteger(result.used) || result.used < 0 || result.used > limit || (!result.done && result.used === 0)) throw new Error('Invalid model batch progress');
            if (result.used > 0) meter.take(batch.unit, result.used);
            if (result.done) { request = generator.next(); active(); }
          }
        }
        terminal = true;
        const value = request.value;
        generator = undefined; request = undefined;
        return { done: true, used: meter.used, value };
      } catch (error) {
        terminal = true;
        try { release(); } catch { /* Preserve the original failure. */ }
        throw error;
      } finally { stepping = false; }
    },
    dispose() {
      terminal = true;
      if (!stepping) release();
    },
  };
}
