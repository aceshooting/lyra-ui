import type { CSSResultOrNative } from 'lit';

/** Structural host contract for lazily-loaded cross-document stylesheet adoption. */
export interface CrossDocumentStyleHost extends HTMLElement {
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly renderOptions: { renderBefore?: ChildNode | null };
  readonly constructor: { readonly elementStyles: readonly CSSResultOrNative[] };
}

interface HostStyleAdoptionState {
  /** The `<style>` fallbacks in the root, until a live document takes constructed sheets. */
  inline?: readonly HTMLStyleElement[] | undefined;
  installed?: readonly CSSStyleSheet[];
}

// Constructed sheets belong to a document. Share replacement sheets only within that document;
// weak keys let discarded iframe documents and component classes be collected.
const adoptedComponentSheets = /* @__PURE__ */ new WeakMap<Document, WeakMap<object, CSSStyleSheet>>();
const hostStyleStates = /* @__PURE__ */ new WeakMap<CrossDocumentStyleHost, HostStyleAdoptionState>();

const cssRulesText = (sheet: CSSStyleSheet): string =>
  Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n');

const ownerSheetCtor = (owner: Document | null | undefined) =>
  (owner?.defaultView as (Window & typeof globalThis) | null)?.CSSStyleSheet;

function isCrossDocumentStyleSheetRejection(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'NotAllowedError'
  );
}

function getHostStyleState(host: CrossDocumentStyleHost): HostStyleAdoptionState {
  let state = hostStyleStates.get(host);
  if (!state) hostStyleStates.set(host, (state = {}));
  return state;
}

function resolveComponentSheets(host: CrossDocumentStyleHost): CSSStyleSheet[] | undefined {
  const styles = host.constructor.elementStyles;
  const originals = styles.map((style) => ('cssRules' in style ? style : style.styleSheet));
  return originals.some((sheet) => !sheet) ? undefined : (originals as CSSStyleSheet[]);
}

function adoptOwnerComponentStyles(
  host: CrossDocumentStyleHost,
  root: ShadowRoot,
  owner: Document,
  retained: readonly CSSStyleSheet[] = [],
): boolean {
  const Sheet = ownerSheetCtor(owner);
  if (!Sheet || !('adoptedStyleSheets' in root)) return false;
  const componentSheets = resolveComponentSheets(host);
  if (!componentSheets) return false;
  try {
    let cache = adoptedComponentSheets.get(owner);
    if (!cache) adoptedComponentSheets.set(owner, (cache = new WeakMap()));
    const cloneForOwner = (original: CSSStyleSheet): CSSStyleSheet => {
      if ((original as unknown) instanceof Sheet) return original;
      let sheet = cache.get(original);
      if (!sheet) {
        sheet = new Sheet({ disabled: original.disabled, media: original.media.mediaText });
        sheet.replaceSync(cssRulesText(original));
        cache.set(original, sheet);
      }
      return sheet;
    };
    const replacements = componentSheets.map(cloneForOwner);
    const retainedReplacements: CSSStyleSheet[] = [];
    for (const sheet of retained) {
      try {
        retainedReplacements.push(cloneForOwner(sheet));
      } catch {
        // An unreadable caller sheet cannot abort restoring component styles.
      }
    }
    root.adoptedStyleSheets = [...replacements, ...retainedReplacements];
    getHostStyleState(host).installed = replacements;
    return true;
  } catch {
    return false;
  }
}

/**
 * Installs component styles into a shadow root whose owner document rejected Lit's defining-realm
 * constructed sheets: prefers owner-realm constructed sheets so strict `style-src` CSPs hold, and
 * falls back to inline `<style>` elements only for viewless/inert documents or failed adoption.
 */
export function adoptOwnerComponentStylesOnCreate(
  host: CrossDocumentStyleHost,
  renderRoot: ShadowRoot,
): void {
  const owner = host.ownerDocument;
  if (adoptOwnerComponentStyles(host, renderRoot, owner)) {
    host.renderOptions.renderBefore ??= renderRoot.firstChild;
    return;
  }
  const inline: HTMLStyleElement[] = [];
  // Lit renders before this anchor and keeps it as its end marker, so it must outlive the styles.
  const anchor = owner.createComment('');
  renderRoot.appendChild(anchor);
  for (const style of host.constructor.elementStyles) {
    // policy-allow(inline-style): fallback only for viewless/inert documents or when
    // owner-realm constructed stylesheet adoption fails.
    const element = owner.createElement('style');
    element.textContent = 'cssRules' in style ? cssRulesText(style) : style.cssText;
    renderRoot.appendChild(element);
    inline.push(element);
  }
  getHostStyleState(host).inline = inline;
  host.renderOptions.renderBefore ??= anchor;
}

/** Restores constructed component and retained sheets when an element is adopted across documents. */
export function restoreAdoptedComponentStyles(
  host: CrossDocumentStyleHost,
  skipRetained?: (sheet: CSSStyleSheet) => boolean,
): void {
  const root = host.renderRoot as ShadowRoot | undefined;
  const owner = host.ownerDocument;
  const state = hostStyleStates.get(host);
  // Inert/SSR documents have no rendering realm; a later adoption into a live document restores
  // constructed sheets there and drops inline fallbacks, which a strict `style-src` would block.
  const Sheet = ownerSheetCtor(owner);
  if (!root || !Sheet || !('adoptedStyleSheets' in root)) return;
  const componentSheets = resolveComponentSheets(host);
  if (!componentSheets) return;
  const retained = root.adoptedStyleSheets.filter(
    (sheet) =>
      !componentSheets.includes(sheet) &&
      !state?.installed?.includes(sheet) &&
      !skipRetained?.(sheet),
  );
  try {
    root.adoptedStyleSheets = [...componentSheets, ...retained];
    getHostStyleState(host).installed = componentSheets;
  } catch (error) {
    if (!isCrossDocumentStyleSheetRejection(error)) throw error;
    if (!adoptOwnerComponentStyles(host, root, owner, retained)) return;
  }
  if (!state?.inline) return;
  for (const style of state.inline) style.remove();
  state.inline = undefined;
}
