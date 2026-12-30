/** Feature preparation operations, embedded in the generated renderer with explicit dependencies. */
export function createPreparationRuntime({
  derefLayers,
  MessageType,
  prepareStyleLayers,
  prepareSources,
  prepareDraws,
  prepareShaders,
  prepareUniforms,
  prepareProjection,
  prepareSymbols,
  prepareTerrain,
  validateStyleAndEmit,
  snapshotFeatureRequirements
}) {
  // Style JSON never nests this deeply; depth and total node bounds stop stack and DAG exhaustion.
  const styleDepthLimit = 256;
  const styleNodeLimit = 100_000;
  // Inline source data holds coordinates, four nodes per position, so it has its own larger bound.
  const sourceDataNodeLimit = 5_000_000;
  /** Detaches plain style data without running caller accessors. */
  function snapshotStyle(value, ancestors = new Set(), budget = { count: 0, limit: styleNodeLimit, data: undefined }) {
    if (!value || typeof value !== 'object') return value;
    const array = Array.isArray(value);
    if (!array) {
      const prototype = Object.getPrototypeOf(value);
      if (prototype !== null && Object.getPrototypeOf(prototype) !== null) return value;
    }
    if (ancestors.has(value) || ancestors.size >= styleDepthLimit) throw new TypeError('Map style is cyclic or too deeply nested.');
    if (++budget.count > budget.limit) throw new TypeError('Map style exceeds size limit.');
    const read = (descriptor, nodes = budget) => {
      if (!descriptor || !Object.hasOwn(descriptor, 'value')) throw new TypeError('Map style must contain only data properties.');
      if (++nodes.count > nodes.limit) throw new TypeError('Map style exceeds size limit.');
      return snapshotStyle(descriptor.value, ancestors, nodes);
    };
    ancestors.add(value);
    let result;
    if (array) {
      result = [];
      const length = Object.getOwnPropertyDescriptor(value, 'length').value;
      for (let index = 0; index < length; index++) result.push(read(Object.getOwnPropertyDescriptor(value, index)));
    } else {
      const [style, sources] = ancestors;
      const source = ancestors.size === 3 && sources === Object.getOwnPropertyDescriptor(style, 'sources')?.value;
      const entries = [];
      for (const key of Reflect.ownKeys(value)) {
        if (typeof key !== 'string') continue;
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (!descriptor?.enumerable) continue;
        const nodes = source && key === 'data' ? budget.data ??= { count: 0, limit: sourceDataNodeLimit } : budget;
        entries.push([key, read(descriptor, nodes)]);
      }
      result = Object.fromEntries(entries);
    }
    ancestors.delete(value);
    return result;
  }

  async function prepareReplacement(style, json, options, controller) {
    const previous = options.transformStyle ? style.serialize() : undefined;
    const next = options.transformStyle ? options.transformStyle(previous, json) : json;
    // transformStyle can start the next replacement, which makes this one obsolete.
    controller.signal.throwIfAborted();
    const state = snapshotStyle(next);
    if ((options.validate ?? true) && validateStyleAndEmit(style, state)) return;
    await prepareTransaction(style, state, controller);
    return state;
  }

  async function prepareMapFeatures(map, requirements, options = {}) {
    const { signal } = options;
    signal?.throwIfAborted();
    const state = snapshotFeatureRequirements(requirements);
    map._lazyInitEmptyStyle();
    const style = map.style;
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    (style._modularFeaturePreparations ??= new Set()).add(controller);
    try {
      await abortable(Promise.resolve(style._modularReady), controller.signal);
      await prepareTransaction(style, state, controller);
      if (map.style !== style || map._removed)
        throw new DOMException('Map removed or style replaced', 'AbortError');
    } finally {
      signal?.removeEventListener('abort', abort);
      style._modularFeaturePreparations.delete(controller);
    }
  }

  function beginPreparation(style) {
    style._modularPreparation?.abort();
    return style._modularPreparation = new AbortController();
  }

  async function abortable(promise, signal) {
    signal.throwIfAborted();
    let listener;
    try {
      return await Promise.race([
        promise,
        new Promise((_, reject) => {
          listener = () => reject(new DOMException('Style preparation aborted', 'AbortError'));
          signal.addEventListener('abort', listener, { once: true });
        })
      ]);
    } finally {
      signal.removeEventListener('abort', listener);
    }
  }

  function compactLayers(layers) {
    if (!Array.isArray(layers)) throw new TypeError('Invalid style layers.');
    const compact = [];
    for (const key of Object.keys(layers)) {
      const index = Number(key);
      if (!Number.isInteger(index) || index < 0 || index >= layers.length || String(index) !== key) continue;
      const layer = layers[index];
      if (!layer) continue;
      if (Object.hasOwn(layer, 'ref') && layer.ref === undefined) {
        const copy = { ...layer };
        delete copy.ref;
        compact.push(copy);
      } else compact.push(layer);
    }
    return compact;
  }

  async function prepareTransaction(style, state, controller) {
    try {
      const signal = controller.signal;
      if (state.layers === null || state.sources === null) throw new TypeError('Invalid style layers or sources.');
      const { layers, sources } = await abortable(prepareModules(state), signal);
      const actors = await abortable(style.dispatcher.actorsPromise, signal);
      signal.throwIfAborted();
      const data = { layers: layers.map(layer => ({ type: layer.type })), sources };
      await Promise.all(actors.map(actor => actor.sendAsync({ type: MessageType.prepareFeatures, data }, controller)));
      signal.throwIfAborted();
    } catch (error) {
      if (error?.name !== 'AbortError' && error instanceof Error) {
        // A non-extensible failure cannot carry the marker; wrap it so it still reports as an error event.
        if (!Object.isExtensible(error)) throw Object.assign(new Error(error.message, { cause: error }), { modularPreparationFailure: true });
        error.modularPreparationFailure = true;
      }
      throw error;
    }
  }

  async function prepareStyle(style) {
    await prepareModules(style);
  }

  async function prepareModules(style) {
    const layers = derefLayers(compactLayers(style.layers ?? []));
    const sources = Object.values(style.sources ?? {}).map(s => s.type);
    const types = [...new Set(layers.map(l => l.type))];
    const programs = [...types, 'debug', 'sky'];
    if (types.some(type => type === 'line' || type === 'fill' || type === 'raster')) programs.push('layer-composite');
    const projection = style.projection?.type ?? 'mercator';
    if (projection !== 'mercator') programs.push('globe');
    if (style.terrain) programs.push('terrain');
    await Promise.all([
      prepareStyleLayers(layers),
      prepareSources(sources),
      prepareDraws(types),
      prepareShaders(programs),
      prepareUniforms(programs),
      prepareProjection(projection),
      types.includes('symbol') ? prepareSymbols() : undefined,
      style.terrain ? prepareTerrain() : undefined
    ]);
    return { layers, sources };
  }

  return { snapshotStyle, prepareReplacement, prepareMapFeatures, beginPreparation, prepareTransaction, prepareStyle };
}
