import { HOST_PREFERENCE_TOKEN_CSS } from './host-preference-tokens.generated.js';

/** @internal Per-document tracking state shared with the lazy preference runtime. */
export interface DocumentPreferenceState {
  readonly roots: Set<ShadowRoot>;
  readonly mql?: MediaQueryList;
  active: boolean;
  checked: boolean;
  sheet?: CSSStyleSheet;
}

const ownedSheets = /* @__PURE__ */ new WeakSet<CSSStyleSheet>();

/** @internal Identifies sheets created by the lazy host preference runtime. */
export function isOwnedPreferenceSheet(sheet: CSSStyleSheet): boolean {
  return ownedSheets.has(sheet);
}

/** @internal Inserts the document's shared host preference sheet directly after `hostTokens`. */
export function insertPreferenceSheet(root: ShadowRoot, sheet: CSSStyleSheet): void {
  if (!('adoptedStyleSheets' in root)) return;
  const current = root.adoptedStyleSheets;
  if (current.includes(sheet)) return;
  try {
    root.adoptedStyleSheets = current.length > 0
      ? [current[0]!, sheet, ...current.slice(1)]
      : [sheet];
  } catch {
    // A cross-realm rejection during an in-flight document move is repaired on adoption.
  }
}

/** @internal Creates `doc`'s shared preference sheet on demand and adopts it onto tracked roots. */
export function applyHostPreferences(doc: Document, state: DocumentPreferenceState): void {
  const view = doc.defaultView as (Window & typeof globalThis) | null;
  if (!view || typeof view.CSSStyleSheet !== 'function') return;
  let sheet = state.sheet;
  if (!sheet) {
    sheet = new view.CSSStyleSheet();
    try {
      sheet.replaceSync(HOST_PREFERENCE_TOKEN_CSS);
    } catch {
      return;
    }
    ownedSheets.add(sheet);
    state.sheet = sheet;
  }
  for (const root of state.roots) insertPreferenceSheet(root, sheet);
}
