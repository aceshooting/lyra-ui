// The registry lives in src/internal so every component that renders an icon can share it; this
// public route re-exports each name explicitly so subpath consumers and tooling see the contract.
export {
  ICON_DEFAULTS_CHANGED,
  getDefaultIconFamily,
  getDefaultIconVariant,
  getIconLibrary,
  registerIconLibrary,
  setDefaultIconFamily,
  subscribeIconLibrary,
  unregisterIconLibrary,
} from '../../../internal/icon-library.js';
import type { LyraIconLibrary } from '../../../internal/icon-library.js';

export type {
  LyraIconLibrary,
  LyraIconLibraryMutator,
  LyraIconLibraryOptions,
  LyraIconLibraryResolver,
} from '../../../internal/icon-library.js';

// Type-only: the shape of the shared registry the internal module keeps under this global key.
declare function createIconRegistry(): {
  libraries: Map<string, LyraIconLibrary>;
  listeners: Set<(name: string) => void>;
  defaultFamily: string;
  defaultVariant: string;
};
declare const registryKey: unique symbol;
declare global {
  interface Window {
    [registryKey]?: ReturnType<typeof createIconRegistry>;
  }
}
