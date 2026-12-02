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
  transform(
    this: { emitFile(file: { type: 'chunk'; id: string; name: string }): string },
    code: string,
  ): { code: string; map: null } | undefined;
  generateBundle(): void;
}

/** Bundles the renderer and module worker into one content-addressed module graph. */
export declare function lyraMapWorkerPlugin(options?: LyraMapWorkerPluginOptions): LyraMapWorkerPlugin;
