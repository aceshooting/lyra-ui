export interface LyraMapWorkerPluginOptions {
  /** Advanced override for a compatible generated worker entry. */
  workerEntry?: string | URL;
  /** Package to exclude from development dependency optimization. */
  packageName?: string;
}

/** The hooks the map worker plugin implements for Vite 8 and Vite Plus. */
export interface LyraMapWorkerPlugin {
  name: string;
  config(): {
    build: { modulePreload: false };
    optimizeDeps: { exclude: string[] };
  };
  buildStart(): void;
  configResolved(config: { command: 'build' | 'serve' }): void;
  configureServer(server: { config: { server: { fs: { allow: string[] } } } }): void;
  transform: {
    /** Modules whose code lacks the bridge marker never reach the handler. */
    filter: { code: { include: RegExp } };
    handler(
      this: { emitFile(file: { type: 'chunk'; id: string; name: string }): string },
      code: string,
    ): { code: string; map: null } | undefined;
  };
  generateBundle(): void;
}

/** Marker the generated renderer passes to its configured-worker guard; the plugin replaces it with the worker URL. */
export declare const workerBridgeToken: '__LYRA_MODULAR_WORKER_BRIDGE__';

/** Bundles the renderer and module worker into one content-addressed module graph. */
export declare function lyraMapWorkerPlugin(options?: LyraMapWorkerPluginOptions): LyraMapWorkerPlugin;
