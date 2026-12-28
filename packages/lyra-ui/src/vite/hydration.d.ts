/**
 * The Vite, Rollup and Rolldown hooks this plugin implements, typed structurally so the bundler
 * stays an application dependency.
 */
export interface LyraHydrationPlugin {
  name: string;
  apply: 'build';
  enforce: 'pre';
  applyToEnvironment(environment: { config: { consumer: string; build?: { ssr?: unknown } | undefined } }): boolean;
  resolveId: {
    order: 'pre';
    handler(
      this: {
        resolve(source: string, importer?: string, options?: { skipSelf?: boolean }): Promise<{ id: string; external: boolean | 'absolute' } | null>;
      },
      source: string,
      importer: string | undefined,
      options?: unknown,
    ): Promise<string | { id: string; external: boolean | 'absolute' } | null>;
  };
  load(id: string): Promise<string> | null;
  transform(code: string, id: string, options?: unknown): { code: string; map: null } | null;
  generateBundle(
    this: { warn(message: string): void },
    options: unknown,
    bundle: Record<string, { type: 'asset' } | { type: 'chunk'; fileName: string; moduleIds: string[]; imports: string[]; dynamicImports: string[] }>,
  ): void;
}

/**
 * Installs the support of `@aceshooting/lyra-ui/hydration.js` before Lit reads it, on every page of
 * a browser build and however the build is split into chunks. Works with Vite, and with plain
 * Rollup and Rolldown. The chunk options of the application stay as they are, and server builds
 * are left alone.
 *
 * The build warns when Lit is external, because the plugin cannot order a module it does not
 * bundle, and when a chunk option separates the support from Lit so that their chunks import each
 * other.
 */
export declare function lyraHydrationPlugin(): LyraHydrationPlugin;
