import { devWarnOnce, litDevWarnings } from './dev-warning.js';
import { DOCUMENT_TOKEN_SCOPE_SELECTOR, LAYER_CONSUMED_INPUTS } from './document-tokens.generated.js';
import { foreignLyraTokenLayer, hasLyraTokens, lyraTokenLayerArrivedLate } from './document-tokens.js';
import { flattenedParentElement } from './composed-tree.js';
import { warnRetiredAttribute } from './dev-retired-members.js';
export { DEV_DIAGNOSTICS, devWarn, devWarnOnce, deprecationWarningKey, warnDeprecatedUsage, type LyraDeprecatedUsageKind } from './dev-warning.js';
export { flushAliasWarnings, settleAliasDefault, supersedeAliasDefault, warnAliasAttribute, warnAliasWrite } from './dev-alias-warnings.js';
export { warnRetiredListener, watchRetiredProperties } from './dev-retired-members.js';

/**
 * Structural view of the `protected static knownUnobservedAttributes` a component may declare for
 * attributes it owns without observing -- host state it reflects onto itself as output
 * (`<lr-animated-image playing>`), and documented public attributes consumed only by
 * `:host([attr])` selectors (`<lr-page disable-sticky="header">`).
 *
 * Declaring it keeps the dev-mode unknown-attribute diagnostic from reporting a component's own
 * API as a mistake, while leaving it armed for everything else -- do not use it to silence a
 * warning about an attribute a consumer really did get wrong, which is the diagnostic's whole job.
 */
interface KnownUnobservedAttributeHost {
  knownUnobservedAttributes: readonly string[];
}

const GLOBAL_ATTRIBUTE_EXEMPTIONS = new Set([
  'id',
  'hidden',
  'inert',
  'tabindex',
  'title',
  'role',
  'part',
  'exportparts',
  'is',
  'popover',
  'translate',
  'spellcheck',
  'autocapitalize',
  'autofocus',
  'contenteditable',
  'draggable',
  'enterkeyhint',
  'inputmode',
  'nonce',
  'accesskey',
  'itemid',
  'itemprop',
  'itemref',
  'itemscope',
  'itemtype',
  'autocorrect',
  'writingsuggestions',
  'virtualkeyboardpolicy',
]);

/**
 * Framework-owned attributes: written by a host framework's renderer, never by the app author,
 * and never something a Lyra component could react to. Decided per-framework, not with a blanket
 * underscore or dash rule, so a genuine typo (`_foo`, `ng-reflectx`) keeps warning:
 *
 * - `_ngcontent-*` / `_nghost-*` -- Angular's emulated view encapsulation writes these as pure CSS
 *   scoping markers on every element inside/hosting a component using the (default) `Emulated`
 *   encapsulation mode, custom elements included. The id suffix shape changed across Angular
 *   versions (`_ngcontent-c0` pre-Ivy-stable, `_ngcontent-ng-c1234567890` current), so the
 *   exemption matches the stable prefix, not the suffix.
 * - `ng-reflect-*` -- Angular's dev-mode-only reflection of a bound `@Input()`'s last value back
 *   onto the DOM (for the dev tools/debugger), one attribute per input, present only when Angular
 *   itself is not built for production (`ngDevMode` true). Prefix-exempt: the suffix is the
 *   kebab-cased input name, which varies per binding.
 * - `ng-version` -- set once, verbatim, on an Angular application's root element by
 *   `bootstrapApplication`/`bootstrapModule`. Exact-match, not a prefix: unlike the two above it
 *   is a single fixed attribute, not a per-input family.
 * - Vue's scoped-style marker (`data-v-<hash>`) needs no entry here -- it already matches the
 *   `data-*` prefix below.
 * - Svelte's scoped-style mechanism writes a generated class (`svelte-<hash>`) onto `class`, never
 *   a new attribute, so there is nothing to exempt for it. Same for React, which manages custom
 *   element properties/attributes directly with no framework-owned attribute of its own.
 * - `defer-hydration` / `hydrate-internals-*` -- Lit SSR's hydration protocol: the first defers a
 *   nested element's hydration until its parent hydrates, the second marks an `ElementInternals`
 *   ARIA value mirrored into markup, which hydration strips. Both are present on connect.
 */
const FRAMEWORK_ATTRIBUTE_EXACT = new Set(['ng-version', 'defer-hydration']);
const FRAMEWORK_ATTRIBUTE_PREFIXES = ['_ngcontent-', '_nghost-', 'ng-reflect-', 'hydrate-internals-'];

function isFrameworkOwnedAttribute(name: string): boolean {
  return (
    FRAMEWORK_ATTRIBUTE_EXACT.has(name) ||
    FRAMEWORK_ATTRIBUTE_PREFIXES.some((prefix) => name.startsWith(prefix))
  );
}

/** `class`/`style`/`slot`/`lang`/`dir`/`aria-label`/`aria-describedby` are not exempted here --
 *  `LyraElement`'s own `REACTIVE_HOST_ATTRIBUTES`/`DIRECTION_HOST_ATTRIBUTES` already merge them
 *  into every component's `observedAttributes`, so they never reach this exemption check at all. */
function isExemptAttribute(name: string): boolean {
  return (
    name.startsWith('data-') ||
    name.startsWith('aria-') ||
    GLOBAL_ATTRIBUTE_EXEMPTIONS.has(name) ||
    isFrameworkOwnedAttribute(name)
  );
}

function levenshteinDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const distances: number[][] = Array.from({ length: rows }, () =>
    new Array<number>(cols).fill(0)
  );
  for (let i = 0; i < rows; i++) distances[i]![0] = i;
  for (let j = 0; j < cols; j++) distances[0]![j] = j;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      distances[i]![j] = Math.min(
        distances[i - 1]![j]! + 1,
        distances[i]![j - 1]! + 1,
        distances[i - 1]![j - 1]! + cost
      );
    }
  }
  return distances[rows - 1]![cols - 1]!;
}

const SUGGESTION_MAX_DISTANCE = 3;

function closestObservedAttribute(
  name: string,
  observed: readonly string[]
): string | undefined {
  let best: string | undefined;
  let bestDistance = SUGGESTION_MAX_DISTANCE + 1;
  for (const candidate of observed) {
    // The length difference bounds the distance from below, so a far-off candidate is skipped.
    if (Math.abs(name.length - candidate.length) >= bestDistance) continue;
    const distance = levenshteinDistance(name, candidate);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = candidate;
    }
  }
  return bestDistance <= SUGGESTION_MAX_DISTANCE ? best : undefined;
}

const attributeNamesByClass = new WeakMap<object, { observed: readonly string[]; all: ReadonlySet<string> }>();
const EMPTY_ATTRIBUTE_NAMES: ReadonlySet<string> = new Set();

/** Reads the constructor from the host's prototype chain so a shadowed own `constructor` (null,
 *  primitive, or accessor) never aborts dev-mode diagnostics on connect. */
function trustedHostConstructor(host: object): Function | undefined {
  let prototype: object | null = Object.getPrototypeOf(host);
  while (prototype) {
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'constructor');
    if (descriptor && Object.hasOwn(descriptor, 'value')) {
      return typeof descriptor.value === 'function' ? descriptor.value : undefined;
    }
    prototype = Object.getPrototypeOf(prototype);
  }
  return undefined;
}

function attributeNamesFor(ctor: object): { observed: readonly string[]; all: ReadonlySet<string> } {
  let names = attributeNamesByClass.get(ctor);
  if (!names) {
    const observed = (ctor as { observedAttributes?: readonly string[] }).observedAttributes ?? [];
    const known = (ctor as Partial<KnownUnobservedAttributeHost>).knownUnobservedAttributes ?? [];
    names = { observed, all: new Set([...observed, ...known]) };
    attributeNamesByClass.set(ctor, names);
  }
  return names;
}

/**
 * Dev-mode-only: warns once per (tag, attribute-name) when `host` carries an attribute that
 * isn't in `observedAttributes`, isn't in `knownUnobservedAttributes`, and isn't in the
 * always-exempt global/data/aria set. No-op when Lit's own dev-mode signal isn't present
 * (production, or a dev environment where Lit itself is not in dev mode).
 *
 * `knownUnobservedAttributes` exists because "not observed" is not the same as "not ours". Two
 * shapes of genuinely-owned attribute never reach `observedAttributes`:
 *
 * - **Self-reflected read-only state.** `<lr-animated-image>` publishes its live `playing` state
 *   with `toggleAttribute('playing', ...)`, `<lr-menu-item>` does the same for `submenu-open`,
 *   `<lr-app-rail>` for its derived `mode`. Nothing observes them because setting them from
 *   markup means nothing -- they are output, not input. Left undeclared, a component reports its
 *   *own* attribute as unknown, in every consumer app, the moment that state turns on.
 * - **CSS-only public attributes.** `<lr-page>`'s documented `disable-sticky` is consumed purely
 *   by `:host([disable-sticky~="header"])` selectors, so it needs no reactive property. Left
 *   undeclared, correct authored markup draws a warning telling the author it is wrong.
 *
 * Both cases are false positives against real, documented API, which is corrosive in a way a
 * missed warning is not: a diagnostic that cries wolf about a component's own output teaches
 * consumers to tune out the ones that matter.
 */
export function warnUnknownAttributes(
  host: Element,
  observedAttributes?: readonly string[],
  knownUnobservedAttributes?: readonly string[]
): void {
  const warnings = litDevWarnings();
  if (!warnings) return;
  const names = host.getAttributeNames();
  if (names.length === 0) return;
  const ctor = trustedHostConstructor(host);
  let observed: readonly string[];
  let observedSet: ReadonlySet<string>;
  if (observedAttributes === undefined && knownUnobservedAttributes === undefined) {
    // A class's observed and known attribute names are fixed once it is defined; resolve them
    // once per class instead of re-running the `observedAttributes` getter on every connect.
    if (ctor) {
      const classNames = attributeNamesFor(ctor);
      observed = classNames.observed;
      observedSet = classNames.all;
    } else {
      observed = [];
      observedSet = EMPTY_ATTRIBUTE_NAMES;
    }
  } else {
    observed = observedAttributes ?? (ctor as { observedAttributes?: readonly string[] } | undefined)?.observedAttributes ?? [];
    observedSet = new Set([
      ...observed,
      ...(knownUnobservedAttributes ?? (ctor as Partial<KnownUnobservedAttributeHost> | undefined)?.knownUnobservedAttributes ?? []),
    ]);
  }
  const isFormAssociated = (ctor as { formAssociated?: boolean } | undefined)?.formAssociated === true;
  for (const name of names) {
    if (observedSet.has(name) || (name === 'form' && isFormAssociated) || isExemptAttribute(name)) continue;
    if (warnRetiredAttribute(host, name)) continue;
    const key = `lyra-unknown-attribute:${host.localName}:${name}`;
    if (warnings.has(key)) continue;
    warnings.add(key);
    const suggestion = closestObservedAttribute(name, observed);
    console.warn(
      suggestion
        ? `<${host.localName}>: unknown attribute '${name}' — did you mean '${suggestion}'?`
        : `<${host.localName}>: unknown attribute '${name}'`
    );
  }
}

const checkedScopeChains = new WeakSet<Element>();
const THEME_SCOPE_LIST = `:root,${DOCUMENT_TOKEN_SCOPE_SELECTOR}`;
const LAYER_INPUTS = new Set(LAYER_CONSUMED_INPUTS);

/** The layer-consumed `--lr-theme-*` inputs `element`'s own inline style sets. */
function inlineLayerInputs(element: Element): string[] {
  const style = (element as Partial<ElementCSSInlineStyle>).style;
  if (!style || style.length === 0) return [];
  const found: string[] = [];
  for (let index = 0; index < style.length; index++) {
    const name = style.item(index);
    if (LAYER_INPUTS.has(name)) found.push(name);
  }
  return found;
}

/**
 * Development-only theme-scope diagnostic (RFC 0002), run on every Lyra connect. It reads no
 * computed style. Each warning is issued once per page under a fixed key, so a test that exercises
 * the case deliberately can seed exactly that key:
 *
 * - `lyra-theme-scope:false-marker` -- `data-lr-theme-scope="false"` still marks a scope (HTML
 *   presence semantics), which is rarely what a framework binding meant.
 * - `lyra-theme-scope:unscoped-input` -- walking from the host (included) up the flattened tree
 *   (a slotted node continues at its assigned slot, as custom properties inherit) to the nearest
 *   theme scope, an element's inline style sets a --lr-theme-* input that the
 *   document layer consumes, but the element is not a scope, so the components below it no longer
 *   re-derive from it. Stylesheet-applied inputs and later `setProperty()` calls are left to
 *   `findUnscopedThemeInputs()` and the migration report.
 * - `lyra-theme-scope:layer-missing` -- the layer could not be adopted into the host's document.
 * - `lyra-theme-scope:late-static-layer` -- a static copy of the layer (theme.css, tokens-root.css)
 *   applied only after this copy had adopted its own, which was then withdrawn.
 * - `lyra-theme-scope:foreign-layer` -- a different token layer (another Lyra release) was already
 *   present; the later-adopted layer wins where their values differ.
 */
const layerVerifiedSinceCheckpoint = new WeakSet<Document>();
/** Documents whose root glass dark share was already checked (one computed-style read each). */
const glassShareChecked = new WeakSet<Document>();
const GLASS_SHARE = '--lr-theme-surface-glass-dark-share';

/**
 * `lyra-style:glass-dark-share` -- the root's glass dark share is not a percentage, so dark Glass
 * chrome loses its fill (the input is deliberately not registered with `@property`). Read once per
 * document, on the root only.
 */
function checkGlassShare(doc: Document): void {
  if (glassShareChecked.has(doc) || !doc.documentElement || !doc.defaultView) return;
  glassShareChecked.add(doc);
  const view = doc.defaultView as Window & typeof globalThis;
  const value = view.getComputedStyle(doc.documentElement).getPropertyValue(GLASS_SHARE).trim();
  // The document's own realm answers; a realm without CSS.supports() cannot judge the value.
  const css = view.CSS;
  if (typeof css?.supports !== 'function') return;
  if (value && !css.supports('color', `color-mix(in srgb, red clamp(0%, ${value}, 100%), blue)`)) {
    devWarnOnce(
      'lyra-style:glass-dark-share',
      `${GLASS_SHARE}: ${value} is not a percentage, so dark Glass chrome loses its fill; use a percentage such as 10% (the default).`
    );
  }
}

export function warnThemeScopeUsage(host: Element): void {
  if (!litDevWarnings()) return;
  if (host.getAttribute('data-lr-theme-scope') === 'false') {
    devWarnOnce(
      'lyra-theme-scope:false-marker',
      `<${host.localName}>: data-lr-theme-scope="false" still marks a theme scope; omit the attribute (or bind it to null) to unmark the element.`
    );
  }
  const doc = host.ownerDocument;
  // Once per document per microtask checkpoint, like the adoption check itself: a batch insert
  // connects every element before the next checkpoint.
  if (doc.defaultView && !layerVerifiedSinceCheckpoint.has(doc)) {
    layerVerifiedSinceCheckpoint.add(doc);
    queueMicrotask(() => layerVerifiedSinceCheckpoint.delete(doc));
    checkGlassShare(doc);
    if (!hasLyraTokens(doc)) {
      devWarnOnce(
        'lyra-theme-scope:layer-missing',
        `<${host.localName}>: the Lyra document token layer is not adopted in this document; link @aceshooting/lyra-ui/theme.css (or tokens-root.css) or call adoptLyraTokens(document).`
      );
    }
  }
  if (lyraTokenLayerArrivedLate(doc)) {
    devWarnOnce(
      'lyra-theme-scope:late-static-layer',
      'theme.css (or tokens-root.css) was applied after Lyra registered its first element, so Lyra adopted its own copy of the token layer first and withdrew it later. Load the stylesheet before registering Lyra to avoid restyling the page twice.'
    );
  }
  const foreign = foreignLyraTokenLayer(doc);
  if (foreign) {
    devWarnOnce(
      'lyra-theme-scope:foreign-layer',
      `A different Lyra token layer (${foreign}) was already present in this document; the later-adopted layer wins where values differ. Load one copy of @aceshooting/lyra-ui per page.`
    );
  }
  for (let element: Element | null = host; element && !checkedScopeChains.has(element); element = flattenedParentElement(element)) {
    checkedScopeChains.add(element);
    // A partial DOM (an SSR-shaped host) may lack Element.matches(); there is no scope chain to read.
    if (typeof element.matches !== 'function' || element.matches(THEME_SCOPE_LIST)) break;
    const inputs = inlineLayerInputs(element);
    if (inputs.length) {
      devWarnOnce(
        'lyra-theme-scope:unscoped-input',
        `<${element.localName}> sets ${inputs.join(', ')} inline but is not a theme scope, so Lyra components below it keep the nearest scope's values. Add data-lr-theme-scope to the element.`
      );
      break;
    }
  }
}
