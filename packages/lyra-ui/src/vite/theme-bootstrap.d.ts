import type { LyraThemeColorMeta } from '../theme/theme.js';

/** A style axis the bootstrap can restore, or `'all'`. */
export type LyraThemeBootstrapRestoreAxis = 'all' | 'look' | 'surface' | 'density' | 'mode' | 'accent' | 'contrast' | 'motion' | 'shape' | 'elevation' | 'typography' | 'chartPalette';

export interface LyraThemeBootstrapPluginOptions {
  /** Restore from the same cookie as the runtime. */
  storage?: import('../theme/theme.js').LyraStyleCookieStorage | undefined;
  /**
   * Trusted local classic script path or file URL that runs before the bootstrap. Each composed
   * part runs in its own `try` block, so a thrown exception is reported without skipping the
   * restore; share values through `globalThis`, since top-level `let`, `const` and `class`
   * declarations stay local to the part.
   */
  before?: string | URL | undefined;
  /** Trusted local classic script path or file URL that runs after all bootstrap helpers, isolated like `before`. */
  after?: string | URL | undefined;
  /** Embed the bootstrap in each HTML page. The page CSP must allow the inline script. */
  inline?: boolean | undefined;
  /**
   * In external mode, add the script's `integrity` (`sha256-<base64>`) so a CSP hash source can
   * authorize it. A script on another origin then also needs CORS. Default `false`.
   */
  integrity?: boolean | undefined;
  /** Add the browser chrome color synchronization to the classic script. `{ token }` names the root custom property it reads. */
  themeColorMeta?: LyraThemeColorMeta | undefined;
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
  /**
   * Fixed public file name in external mode below the Vite `base`. Omitted, the dev server uses
   * `lyra-theme-bootstrap.js` and a build emits the script under the application's
   * `assetFileNames` pattern (content hashed by default).
   */
  fileName?: string | undefined;
}

/**
 * The Vite hooks this plugin implements, typed structurally so Vite stays an application dependency.
 * Optional members admit an explicit `undefined`, so the plugin also assigns to Vite's `Plugin`
 * under `exactOptionalPropertyTypes` (Node's `IncomingMessage.url` is `string | undefined`).
 */
export interface LyraThemeBootstrapPlugin {
  name: string;
  api: {
    /**
     * The composed classic script's `sha256-<base64>` value. Inline and external delivery carry
     * the same bytes; wrap it in single quotes for a CSP `script-src` hash source.
     */
    scriptIntegrity(): string;
  };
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
  transformIndexHtml(html: string, context?: { path: string }): string | {
    html: string;
    tags: { tag: 'script'; attrs: Record<string, string>; children?: string; injectTo: 'head-prepend' }[];
  };
  generateBundle(this: {
    emitFile(file: { type: 'asset'; name?: string; fileName?: string; source: string }): string;
    getFileName(referenceId: string): string;
  }): void;
}

/**
 * The SHA-256 integrity value (`sha256-<base64>`) of a classic script's exact text: an SRI
 * `integrity` value, and a CSP hash source when wrapped in single quotes.
 */
export declare function lyraThemeBootstrapIntegrity(source: string): string;

/**
 * Inserts the classic bootstrap script after the head's charset and Content-Security-Policy
 * declarations. Serves and emits the script as an asset by default; builds name it and the
 * optional sheets under the application's `assetFileNames` pattern and reference the final
 * files. With `inline: true`, embeds the bytes in the document and uses Vite's `html.cspNonce`
 * if configured. `api.scriptIntegrity()` returns the hash for a CSP.
 */
export declare function lyraThemeBootstrapPlugin(options?: LyraThemeBootstrapPluginOptions): LyraThemeBootstrapPlugin;
