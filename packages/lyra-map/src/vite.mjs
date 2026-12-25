import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
export const workerBridgeToken = '__LYRA_MODULAR_WORKER_BRIDGE__';
const bridgeQuoted = new RegExp(`(['"])${workerBridgeToken}\\1`);
// A single consumer graph owns the renderer, module worker, and their shared chunks.
export function lyraMapWorkerPlugin({
  workerEntry = new URL('./worker.mjs', import.meta.url),
  packageName = '@aceshooting/lyra-map'
} = {}) {
  const defaultEnv = {};
  const states = new WeakMap();
  let command;
  const workerPath = workerEntry instanceof URL ? fileURLToPath(workerEntry) : resolve(workerEntry);
  const stateFor = (ctx) => {
    const key = ctx?.environment ?? defaultEnv;
    let state = states.get(key);
    if (!state) {
      state = { reference: undefined, hits: 0 };
      states.set(key, state);
    }
    return state;
  };
  const isServer = (ctx, options) =>
    Boolean(options?.ssr || ctx?.environment?.config?.consumer === 'server' || ctx?.environment?.name === 'ssr');
  return {
    name: 'modular-worker-same-consumer-graph',
    // A shared renderer/worker chunk must not acquire document-only Vite preload helpers.
    // Exclusion covers the companion package and its subpaths, keeping the bridge
    // visible to the dev transform instead of copying it into optimizer output.
    config() {
      return { build: { modulePreload: false }, optimizeDeps: { exclude: packageName ? [packageName] : [] } };
    },
    buildStart() {
      const state = stateFor(this);
      state.reference = undefined;
      state.hits = 0;
    },
    configResolved(config) {
      command = config.command;
    },
    configureServer(server) {
      // Linked/generated companions can be outside the consumer workspace.
      // Extend the resolved allowlist so Vite serves and transforms this ESM graph.
      const directory = dirname(workerPath);
      if (!server.config.server.fs.allow.includes(directory)) server.config.server.fs.allow.push(directory);
    },
    // Vite 8 (Rolldown) skips modules the filter rejects before calling the handler.
    transform: { filter: { code: { include: bridgeQuoted } }, handler(code, _id, options) {
      if (isServer(this, options)) return;
      const pattern = new RegExp(bridgeQuoted.source, 'g');
      if (!pattern.test(code)) return;
      if (command === 'serve') {
        pattern.lastIndex = 0;
        return {
          code:
            `import __lyraModularDevWorkerUrl from ${JSON.stringify(workerPath + '?worker&url')};\n` +
            code.replace(pattern, () => 'new URL(__lyraModularDevWorkerUrl, import.meta.url).href'),
          map: null
        };
      }
      const state = stateFor(this);
      if (!state.reference) state.reference = this.emitFile({ type: 'chunk', id: workerPath, name: 'map-worker' });
      state.hits++;
      pattern.lastIndex = 0;
      return {
        // A replacement function: the emitted reference id can contain `$` sequences that a replacement
        // string would expand (for example `$1` into the captured quote).
        code: code.replace(pattern, () => `new URL(import.meta.ROLLUP_FILE_URL_${state.reference}, import.meta.url).href`),
        map: null
      };
    } },
    generateBundle() {
      const state = stateFor(this);
      if (state.hits > 1) throw new Error(`Expected at most one modular worker URL bridge, found ${state.hits}`);
    }
  };
}
