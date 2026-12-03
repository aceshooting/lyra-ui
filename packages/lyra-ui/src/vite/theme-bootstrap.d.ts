/** A style axis the bootstrap can restore, or `'all'`. */
export type LyraThemeBootstrapRestoreAxis = 'all' | 'look' | 'surface' | 'density' | 'mode' | 'accent' | 'contrast' | 'motion' | 'shape' | 'elevation' | 'typography' | 'chartPalette';

export interface LyraThemeBootstrapPluginOptions {
  /** Add the browser chrome color synchronization to the emitted classic script. */
  themeColorMeta?: boolean | 'surface' | undefined;
  /** Serialized to the classic script’s data-lr-theme-defaults attribute. */
  defaults?: import('../theme/theme.js').LyraThemeBootstrapOptions['defaults'] | undefined;
  /** Written as `data-lr-theme-storage-key`; default: the bootstrap's `lyra-theme` key. */
  storageKey?: string | undefined;
  /** Written as `data-lr-theme-restore`; unknown axes are dropped. Default: the whole profile. */
  restore?: LyraThemeBootstrapRestoreAxis | readonly LyraThemeBootstrapRestoreAxis[] | undefined;
  /** Written as `data-lr-theme-attributes`, the attributes that receive the resolved mode. */
  modeAttributes?: readonly string[] | undefined;
  /** Load the saved optional look before showing the page, and load optional looks on selection. */
  optionalLooks?: boolean | undefined;
  /** Advanced override for the bootstrap source file; default: this package's `theme-bootstrap.js`. */
  src?: string | URL | undefined;
  /** Public file name below the Vite `base`; default `lyra-theme-bootstrap.js`. */
  fileName?: string | undefined;
}

/**
 * The Vite hooks this plugin implements, typed structurally so Vite stays an application dependency.
 * Optional members admit an explicit `undefined`, so the plugin also assigns to Vite's `Plugin`
 * under `exactOptionalPropertyTypes` (Node's `IncomingMessage.url` is `string | undefined`).
 */
export interface LyraThemeBootstrapPlugin {
  name: string;
  configResolved(config: { base?: string | undefined; build?: { ssr?: unknown } | undefined }): void;
  configureServer(server: {
    middlewares: {
      use(handler: (
        request: { url?: string | undefined },
        response: { setHeader(name: string, value: string): unknown; end(body: string): unknown },
        next: () => void,
      ) => void): unknown;
    };
  }): void;
  transformIndexHtml(html: string): string | {
    html: string;
    tags: { tag: 'script'; attrs: Record<string, string>; injectTo: 'head-prepend' }[];
  };
  generateBundle(this: { emitFile(file: { type: 'asset'; fileName: string; source: string }): string }): void;
}

/**
 * Inserts the external bootstrap script after the head's charset and Content-Security-Policy
 * declarations so the page policy governs it. Serves the script in development and emits the
 * asset under the configured Vite base and file name for client builds.
 */
export declare function lyraThemeBootstrapPlugin(options?: LyraThemeBootstrapPluginOptions): LyraThemeBootstrapPlugin;
