/** A style axis the bootstrap can restore, or `'all'`. */
export type LyraThemeBootstrapRestoreAxis = 'all' | 'look' | 'surface' | 'density' | 'mode' | 'accent' | 'contrast' | 'motion' | 'shape' | 'elevation' | 'typography' | 'chartPalette';

export interface LyraThemeBootstrapPluginOptions {
  /** Restore from the same cookie as the runtime. */
  storage?: import('../theme/theme.js').LyraStyleCookieStorage | undefined;
  /** Trusted local classic script path or file URL prepended to the bootstrap. */
  before?: string | URL | undefined;
  /** Trusted local classic script path or file URL appended after all bootstrap helpers. */
  after?: string | URL | undefined;
  /** Embed the bootstrap in each HTML page. The page CSP must allow the inline script. */
  inline?: boolean | undefined;
  /** Add the browser chrome color synchronization to the classic script. */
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
  /** Serve granular sheets for the selected axes. True enables all four axes including Shadcn. */
  optionalSheets?: boolean | readonly ('look' | 'surface' | 'density' | 'accent')[] | undefined;
  /** Advanced override for the bootstrap source file; default: this package's `theme-bootstrap.js`. */
  src?: string | URL | undefined;
  /** Public file name in external mode below the Vite `base`; default `lyra-theme-bootstrap.js`. */
  fileName?: string | undefined;
}

/**
 * The Vite hooks this plugin implements, typed structurally so Vite stays an application dependency.
 * Optional members admit an explicit `undefined`, so the plugin also assigns to Vite's `Plugin`
 * under `exactOptionalPropertyTypes` (Node's `IncomingMessage.url` is `string | undefined`).
 */
export interface LyraThemeBootstrapPlugin {
  name: string;
  configResolved(config: {
    base?: string | undefined;
    build?: { ssr?: unknown } | undefined;
    html?: { cspNonce?: string | undefined } | undefined;
  }): void;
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
    tags: { tag: 'script'; attrs: Record<string, string>; children?: string; injectTo: 'head-prepend' }[];
  };
  generateBundle(this: { emitFile(file: { type: 'asset'; fileName: string; source: string }): string }): void;
}

/**
 * Inserts the classic bootstrap script after the head's charset and Content-Security-Policy
 * declarations. Serves and emits the script as an asset by default. With `inline: true`, embeds
 * the bytes in the document and uses Vite's `html.cspNonce` if configured.
 */
export declare function lyraThemeBootstrapPlugin(options?: LyraThemeBootstrapPluginOptions): LyraThemeBootstrapPlugin;
