import { createLyraThemeBootstrap, type LyraThemeBootstrapOptions } from '../theme/theme.js';

export interface RunLyraThemeBootstrapOptions extends Omit<LyraThemeBootstrapOptions, 'themeColorMeta'> {
  /** Raw profile text, a JSON-serializable record, or null for a missing record. */
  stored?: unknown;
  /** Reads the requested key instead of using stored. Throw to simulate denied storage. */
  readStorage?: ((key: string) => string | null) | undefined;
  /** Simulates inaccessible storage, regardless of the supplied record or reader. */
  storageDenied?: boolean | undefined;
  /** The simulated operating-system color preference. Defaults to false (light). */
  systemDark?: boolean | undefined;
}

/**
 * Run the serialized first-paint script against a fresh synthetic document in Node.js 22.3+.
 * Returns the root attributes, including both resolved-mode attributes. CSS rendering and
 * the theme-color meta element require a browser.
 */
export function runLyraThemeBootstrap({
  stored,
  readStorage,
  storageDenied = false,
  systemDark = false,
  ...bootstrapOptions
}: RunLyraThemeBootstrapOptions = {}): Record<string, string> {
  const vm = globalThis.process?.getBuiltinModule?.('node:vm');
  if (!vm) throw new Error('runLyraThemeBootstrap requires Node.js 22.3 or later.');

  const attributes = new Map<string, string>();
  const properties = new Map<string, string>();
  const style = {
    getPropertyValue: (name: string) => properties.get(name) ?? '',
    getPropertyPriority: () => '',
    setProperty: (name: string, value: string) => properties.set(name, value),
    removeProperty: (name: string) => properties.delete(name),
  };
  function read(key: string): string | null {
    if (storageDenied) throw new Error('Storage access denied.');
    if (readStorage) return readStorage(key);
    if (stored === null || stored === undefined) return null;
    return typeof stored === 'string' ? stored : JSON.stringify(stored) ?? null;
  }
  vm.runInNewContext(createLyraThemeBootstrap(bootstrapOptions), {
    document: {
      get cookie() {
        const key = bootstrapOptions.storageKey ?? 'lyra-theme';
        const value = read(key);
        return value === null ? '' : encodeURIComponent(key) + '=' + encodeURIComponent(value);
      },
      documentElement: {
        getAttribute: (name: string) => attributes.get(name) ?? null,
        setAttribute: (name: string, value: string) => attributes.set(name, value),
        removeAttribute: (name: string) => attributes.delete(name),
        style,
      },
      currentScript: null,
      createElement: () => ({ getContext: () => null }),
    },
    localStorage: { getItem: read },
    matchMedia: () => ({ matches: systemDark }),
    getComputedStyle: () => style,
    CSS: { supports: () => true },
  }, { contextCodeGeneration: { strings: false, wasm: false } });
  return Object.fromEntries(attributes);
}
