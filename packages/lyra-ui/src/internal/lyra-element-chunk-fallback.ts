import type { LitElement } from 'lit';
import { parentNodeOf } from './safe-dom-read.js';

/**
 * What `LyraElement` does while an on-demand chunk of its own is missing: still loading, or not
 * loadable (offline, or replaced by a deploy). Part of the base bundle, since no chunk can supply it;
 * the hydration chunk shares what both need.
 */

const FIRST_RETRY_MS = 1_000;
const MAX_RETRY_MS = 60_000;

/**
 * Returns a function that loads a chunk once, however often it is called, and hands it to `onLoad`.
 * After a failure the next call tries again, and so does a timer, at growing intervals, for as long
 * as `isNeeded()`: an element that waits for the chunk may never ask a second time.
 */
export function loadWhileNeeded<T>(
  importer: () => Promise<T>,
  isNeeded: () => boolean,
  onLoad: (chunk: T) => void,
  delay = FIRST_RETRY_MS,
): () => void {
  let requested = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const load = (): void => {
    if (requested) return;
    requested = true;
    clearTimeout(retry);
    void importer().then(onLoad, () => {
      requested = false;
      if (!isNeeded()) return;
      retry = setTimeout(() => { if (isNeeded()) load(); }, delay);
      delay = Math.min(delay * 2, MAX_RETRY_MS);
    });
  };
  return load;
}

/** Removes a server render, keeping the leading `<style>` Lit emits for the component's styles. */
export function discardServerMarkup(root: ParentNode & Node): void {
  const styles =
    root.firstElementChild === root.firstChild && root.firstElementChild?.localName === 'style'
      ? root.firstChild
      : null;
  while (root.lastChild && root.lastChild !== styles) root.lastChild.remove();
}

/**
 * Without the hydration module nothing can check server markup against the first browser render or
 * recover from a mismatch, so a client render replaces it. `stale` counts the server nodes in front
 * of an unpatched Lit's own. Returns true when Lit's own hydration still runs once: the unmatched
 * marker left here makes it give up, and the caller clears the root and renders again.
 */
export function replaceServerRender(host: LitElement, stale: number | undefined): boolean {
  const root = host.shadowRoot;
  if (!root) return false;
  if (stale === undefined) {
    discardServerMarkup(root);
    root.appendChild(host.ownerDocument.createComment('/lit-part'));
    return true;
  }
  for (; stale > 0; stale -= 1) root.firstChild?.remove();
  host.renderOptions.renderBefore = root.firstChild;
  return false;
}

/** True once any ancestor container has completed Lit `hydrate()` (`_$litPart$` attached). */
export function hasHydratedLitAncestor(host: Element): boolean {
  let current: Node | null = parentNodeOf(host);
  while (current) {
    if ('_$litPart$' in current && (current as { _$litPart$?: unknown })._$litPart$ !== undefined) {
      return true;
    }
    current = parentNodeOf(current);
  }
  return false;
}

/** @internal Reports a deferred seed's failure like any task error, without stopping remaining seeds. */
export function reportSeedError(error: unknown): void {
  if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
  else setTimeout(() => { throw error; }, 0);
}

/** Runs queued post-hydration seed callbacks, reporting any error without stranding siblings. */
export function drainHydrationSeeds(seeds: Iterable<() => void>): void {
  for (const deferred of seeds) {
    try {
      deferred();
    } catch (error) {
      reportSeedError(error);
    }
  }
}

const provisionalSheets = /* @__PURE__ */ new WeakMap<LitElement, readonly CSSStyleSheet[]>();

/** Clones the component's sheets into its new document until the chunk installs the shared copies,
 *  so an adopted element is never shown unstyled, also when the chunk cannot be loaded. */
export function adoptProvisionalStyles(host: LitElement, root: ShadowRoot): void {
  const Sheet = (host.ownerDocument.defaultView as (Window & typeof globalThis) | null)?.CSSStyleSheet;
  if (!Sheet) return;
  try {
    const sheets = (host.constructor as typeof LitElement).elementStyles.map((style) => {
      const sheet = new Sheet();
      sheet.replaceSync('cssRules' in style ? Array.from(style.cssRules, (rule) => rule.cssText).join('\n') : style.cssText);
      return sheet;
    });
    dropProvisionalStyles(host, root);
    root.adoptedStyleSheets = [...sheets, ...root.adoptedStyleSheets];
    provisionalSheets.set(host, sheets);
  } catch {
    // The chunk's inline fallback covers a document that takes no constructed sheets.
  }
}

/** Removes the clones, just before the chunk installs the shared copies. */
export function dropProvisionalStyles(host: LitElement, root: ShadowRoot): void {
  const sheets = provisionalSheets.get(host);
  if (!sheets) return;
  provisionalSheets.delete(host);
  root.adoptedStyleSheets = root.adoptedStyleSheets.filter((sheet) => !sheets.includes(sheet));
}
