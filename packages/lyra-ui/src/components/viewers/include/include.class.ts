import { isShadowRootNode, isSvgElement } from '../../../internal/dom-guards.js';
import { html, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { nextId } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { literalSetConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { TextViewerTarget, type LyraSearchChangeDetail, type LyraTextViewerTargetEventMap } from '../../../internal/text-viewer-target.js';
import {
  resolveOwnerFetchTarget,
  type OwnerFetchTarget,
  isResourceLimitError,
} from '../../../internal/resource-loader.js';
import type { ResourceCacheLease } from '../../../internal/safe-resource-cache.js';
import { loadDompurify } from '../../../internal/dompurify-loader.js';
import {
  acquireSanitizedIncludeResource,
  IncludeResourceError,
  invalidateIncludeResource,
  MAX_INCLUDE_BYTES,
  type LyraIncludeMode,
} from './include-resource.js';
import { styles } from './include.styles.js';
import type { AnchorResultDetail, TextSelectDetail } from '../../../internal/document-anchors.js';
import { assertPassiveSvgLimits, elementsIncludingTemplateContents, sanitizePassiveMarkup } from '../../../internal/passive-markup.js';
import { SVG_URL_PRESENTATION_ATTRIBUTES } from '../../../internal/safe-svg.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type { LyraIncludeMode } from './include-resource.js';

const INCLUDE_MODE = literalSetConverter<LyraIncludeMode>(
  ['cors', 'no-cors', 'same-origin'],
  'same-origin',
);

/**
 * Why a `lr-include-error` fired instead of a successful `lr-load`:
 * - `'blocked-url'` — `src` failed the shared `safeFetchUrl()` scheme
 *   allowlist; `fetch()` was never called.
 * - `'network'` — `fetch()` itself rejected (DNS/CORS/connection failure).
 * - `'http'` — the fetch completed but the response was not `ok`.
 * - `'missing-sanitizer'` — the fetch succeeded but the optional `dompurify`
 *   peer failed to load, so the fragment could not be sanitized.
 * - `'resource-too-large'` — the source markup exceeded Include's 2 MiB
 *   size cap.
 * - `'missing-fragment'` — a requested same-page or remote fragment id was
 *   not present after sanitization.
 */
export type LyraIncludeErrorReason =
  | 'blocked-url'
  | 'network'
  | 'http'
  | 'missing-sanitizer'
  | 'resource-too-large'
  | 'missing-fragment';

/** The detail both spellings of Include's failure notification carry. */
export interface LyraIncludeErrorDetail {
  status: number;
  reason: LyraIncludeErrorReason;
  error?: unknown;
}

export interface LyraIncludeEventMap extends LyraTextViewerTargetEventMap {
  'lr-load': CustomEvent<{ src: string }>;
  'lr-include-error': CustomEvent<LyraIncludeErrorDetail>;
  /**
   * Shoelace spells this failure `sl-error` where Web Awesome spells it `wa-include-error`, so
   * both migrated spellings resolve here. Neither is deprecated.
   */
  'lr-error': CustomEvent<LyraIncludeErrorDetail>;
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
  'lr-anchor-result': CustomEvent<AnchorResultDetail>;
  'lr-text-select': CustomEvent<TextSelectDetail>;
}

class LyraIncludeBase extends LyraElement<LyraIncludeEventMap> {}

interface SamePageIncludeSource {
  kind: 'same-page';
  fragment: string;
}

interface RemoteIncludeSource {
  kind: 'remote';
  url: string;
  fragment: string;
  owner: OwnerFetchTarget['view'];
}

type IncludeSource = SamePageIncludeSource | RemoteIncludeSource;

const ID_REFERENCE_ATTRIBUTES = [
  'aria-activedescendant',
  'aria-controls',
  'aria-describedby',
  'aria-details',
  'aria-errormessage',
  'aria-flowto',
  'aria-labelledby',
  'aria-owns',
  'for',
  'form',
  'headers',
  'list',
] as const;

function decodedFragment(hash: string): string {
  const encoded = hash.startsWith('#') ? hash.slice(1) : hash;
  try {
    return decodeURIComponent(encoded);
  } catch {
    return encoded;
  }
}

function isTemplateElement(element: Element): element is HTMLTemplateElement {
  return element.localName === 'template' && 'content' in element;
}

/** The first element with `id`: the fragment's own tree first, then nested template contents. */
function elementWithId(root: DocumentFragment, id: string): Element | null {
  const direct = root.getElementById(id);
  if (direct) return direct;
  if (!root.querySelector('template')) return null;
  for (const element of elementsIncludingTemplateContents(root)) {
    if (element.id === id) return element;
  }
  return null;
}

const utf8 = new TextEncoder();

/**
 * `<lr-include>` loads an HTML fragment from `src` and transcludes it into
 * the page as sanitized light-DOM content, so the fragment participates in
 * the surrounding page's CSS cascade exactly like a native server-side
 * include — unlike `<lr-html-viewer>`, which renders a foreign document
 * inside an isolated preview card.
 *
 * Loaded markup always passes through the shared DOMPurify-backed
 * sanitizer (`loadDompurify()`, the same loader `<lr-html-viewer>`
 * uses) before any of it is inserted into the light DOM — there is no `allow-scripts`
 * escape hatch here, unlike the Web Awesome/Shoelace components this element
 * otherwise mirrors: their raw, unsanitized injection (with an opt-in to
 * actually re-execute embedded `<script>` tags) is incompatible with this
 * library's sanitize-always contract, so that option is simply omitted
 * rather than shipped as a documented no-op.
 * The post-sanitization transclusion profile is network-silent and non-interactive: HTML anchors
 * are retained, but only resolvable same-document `#fragment` links survive and those ids are
 * rebased per include instance (SVG links, MathML `href` and image-map areas never survive).
 * `<slot>`/`<marquee>` are unwrapped and `slot`/`inert` attributes removed, so included content
 * stays in the default slot and the accessibility tree. Other navigation and resource attributes such as `href`, `src`, `srcset`,
 * `action`, `ping`, and `poster` are removed, so images never load. Form controls and custom
 * elements cannot remain interactive; their wrappers are unwrapped when their ordinary children
 * are safe, while elements such as inputs that have no passive content are removed.
 * A `src` beginning with `#` clones the matching same-page element's children
 * without fetching. A remote URL may carry the same kind of fragment; the
 * fragmentless response is byte-capped and sanitized before the target is
 * selected. The passive profile covers nested template contents before cache retention as well
 * as live insertion; template text and supported fragment selection remain available.
 * Cloned ids are rebased per instance so repeated includes do not
 * introduce duplicate document ids, and `name` attributes are dropped so included markup cannot
 * shadow `window` or `document` properties.
 *
 * `mode` deliberately defaults to `'same-origin'` rather than the `'cors'`
 * default those upstream components document — a same-origin-only fetch
 * fails closed unless a consumer explicitly opts in to cross-origin fetching
 * with `mode="cors"` (and the remote server cooperates via CORS headers).
 * `'no-cors'` is rarely useful: a cross-origin response is then opaque
 * (`status` `0`, unreadable body) and fails.
 *
 * A failure is announced twice under two names that always carry the same
 * detail object and always fire together: `lr-include-error` (Web Awesome
 * spells it `wa-include-error`) and `lr-error` (Shoelace spells it
 * `sl-error`, and it is the name every other Lyra component uses for a load
 * failure). The two upstreams disagree, so both spellings are supported and
 * neither is deprecated — listen to whichever one your migration produced.
 * The one exception: `lr-error` is left out when a `lr-include-error` listener
 * removes the element or starts another load.
 *
 * This is a deliberately bare transclusion primitive with no label/hint/
 * error chrome — its interaction idiom (silently swapping light-DOM content)
 * is incompatible with a generic label/hint/error frame. Listen for
 * `lr-include-error` to build your own error UI, and author meaningful
 * fallback content inside `<lr-include>` for when the source never
 * succeeds; that fallback (and any previously successful include) is left
 * untouched on failure. No live region wraps the slot either: the
 * fragment can contain its own landmarks and nested content, and forcing the
 * whole host into a live region would re-announce all of it on every load.
 *
 * No implicit ARIA role and no computed accessible name are applied around
 * the transcluded content — the fragment's own semantics (headings,
 * landmarks, its own `role`/`aria-*` attributes) surface directly and
 * unmodified, exactly as they would in a native include. The host carries an
 * explicit `aria-busy` state: `"true"` while a source is being loaded and
 * sanitized, and
 * `"false"` otherwise.
 *
 * @customElement lr-include
 * @slot - Fallback content shown until (or unless) a fetch succeeds; overwritten with the sanitized fragment once one does.
 * @event lr-load - The source fragment was sanitized and written into the light DOM. `detail: { src }`.
 * @event lr-include-error - Loading, selecting, or sanitizing the fragment failed; see `LyraIncludeErrorReason` for `detail.reason`. Mirrors Web Awesome's `wa-include-error`.
 * @event lr-error - The same failure under the spelling Shoelace's `sl-error` migrates to; it fires right after `lr-include-error` with the identical detail object, unless a listener of that one removed the element or started another load. Neither spelling is deprecated.
 * @event {CustomEvent<LyraSearchChangeDetail>} lr-search-change -
 *   Fired whenever included-content search state changes. `matchCountExact=false` makes the
 *   retained count a lower bound. Bubbling, composed, and non-cancelable.
 * @event {CustomEvent<AnchorResultDetail>} lr-anchor-result - Fired after an `anchor` assignment or
 *   `scrollToAnchor()` call is applied. `detail: { found: boolean }`. Bubbling, composed, and
 *   non-cancelable.
 * @event {CustomEvent<TextSelectDetail>} lr-text-select - Fired after a selection ends inside the
 *   included content. `detail: { text: string; anchor: LyraAnchor | null; rects: DOMRect[] }`.
 *   Bubbling, composed, and non-cancelable.
 * @csspart base - The non-layout (`display: contents`) wrapper around the default slot.
 * @status stable
 * @since 4.0.0
 */
export class LyraInclude extends TextViewerTarget(LyraIncludeBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    anchorJumped: LYRA_DEFAULT_anchorJumped,
    anchorJumpedToPage: LYRA_DEFAULT_anchorJumpedToPage,
    anchorNotFound: LYRA_DEFAULT_anchorNotFound,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  // `srOnly` keeps the anchor-target mixin's aria-hidden diagnostic mirror from painting as
  // visible body text beside the transcluded fragment. The spoken copy lives in light DOM.
  static override styles = [LyraElement.styles, styles, srOnly];


  /**
   * HTML fragment source. Remote URLs are validated through the shared
   * `safeFetchUrl()` allowlist (`http:`, `https:`, `blob:`, `data:`). Use
   * `#id` to clone a same-page source's children or `/partial.html#id` to
   * select children from a sanitized remote document.
   * An empty/falsy value is a no-op: no fetch, no events, existing content
   * untouched.
   */
  @property({ reflect: true, converter: declaredDefaultConverter('') }) src = '';

  /**
   * Forwarded to `fetch(url, { mode })`. Deliberately defaults to
   * `'same-origin'` rather than the `'cors'` default documented by the
   * Web Awesome/Shoelace components this element otherwise mirrors — a
   * consumer opts in to cross-origin fetching explicitly. An invalid/typo'd
   * attribute value is defensively normalized back to `'same-origin'`
   * rather than letting `fetch()` throw synchronously for an invalid
   * `RequestMode`.
   */
  @property({ reflect: true, converter: INCLUDE_MODE })
  mode: LyraIncludeMode = 'same-origin';

  /** Opts out of sharing bounded, sanitized remote resources with matching Include requests: no
   *  retained values and no in-flight deduplication. By default they are shared. */
  @property({ type: Boolean, attribute: 'without-cache' }) withoutCache = false;

  /** Includes the whole sanitized remote document and ignores the hash in `src`. No effect on a
   *  same-page `#id` source. The fetched markup is sanitized exactly as for a fragment. */
  @property({ type: Boolean, attribute: 'without-fragment' }) withoutFragment = false;

  private generation = 0;
  private resourceLease?: ResourceCacheLease<string>;
  // Drawn from the realm-shared id sequence, so instances from separately bundled copies of the
  // library (or other generated ids) can never collide in one document.
  private readonly clonePrefix = nextId('include-fragment');
  /** Source parameters and generation of the most recent `load()`. */
  private loadKey?: string;
  private loadGeneration = -1;

  private sourceKey(): string {
    return JSON.stringify([this.src, this.mode, this.withoutCache, this.withoutFragment]);
  }

  /** A scheduled load is redundant when `reload()` already started one for the same parameters. */
  private scheduleLoad(): void {
    this.scheduleAfterUpdate(() => {
      if (this.loadGeneration === this.generation && this.loadKey === this.sourceKey()) return;
      void this.load();
    });
  }

  protected override textContentRoot(): Element | null {
    return this;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('src') || changed.has('mode') || changed.has('withoutCache') ||
      changed.has('withoutFragment')) {
      // Retire a superseded load now, not when its replacement starts: until then it could still
      // fetch, fail, or (after a swap back to the same source) pass for the pending load.
      if (this.loadKey !== undefined && this.loadKey !== this.sourceKey()) {
        this.generation++;
        this.releaseResourceLease();
        this.setAttribute('aria-busy', 'false');
      }
      this.scheduleLoad();
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.detached.cancel()) return;
    this.setAttribute('aria-busy', 'false');
    if (this.hasUpdated && this.src) this.scheduleLoad();
  }

  /** A same-task DOM move keeps the transcluded content and its lease; a genuine disconnect ends both. */
  private readonly detached = new DeferredTeardown(() => {
    this.generation++;
    this.releaseResourceLease();
    this.setAttribute('aria-busy', 'false');
  });

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.detached.schedule();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.detached.flush();
  }

  /** Invalidates this remote source's retained value and loads it again. Same-page fragments are
   *  simply cloned again from their current source DOM. Called right after a property change, it
   *  loads the new source once and resolves after that load settles. */
  async reload(): Promise<void> {
    if (!this.isConnected) return;
    const source = this.resolveSource();
    if (source?.kind === 'remote') {
      invalidateIncludeResource(source.url, this.effectiveMode, source.owner);
    }
    await this.load();
  }

  private get effectiveMode(): LyraIncludeMode {
    return this.mode;
  }

  private resolveSource(): IncludeSource | null {
    const value = this.src.trim();
    if (!value) return null;
    if (value.startsWith('#')) {
      return { kind: 'same-page', fragment: decodedFragment(value) };
    }
    const target = resolveOwnerFetchTarget(this, value);
    if (!target) return null;
    try {
      const parsed = new target.view.URL(target.url);
      const fragment = this.withoutFragment ? '' : decodedFragment(parsed.hash);
      parsed.hash = '';
      return { kind: 'remote', url: parsed.href, fragment, owner: target.view };
    } catch {
      return null;
    }
  }

  private releaseResourceLease(): void {
    this.resourceLease?.release();
    this.resourceLease = undefined;
  }

  private async sanitizeSamePage(
    source: Element,
    generation: number,
    key: string,
  ): Promise<string | null> {
    const markup = source.innerHTML;
    // UTF-8 never takes fewer bytes than UTF-16 code units, so a long string fails without encoding.
    if (markup.length > MAX_INCLUDE_BYTES || utf8.encode(markup).byteLength > MAX_INCLUDE_BYTES) {
      this.fail(0, 'resource-too-large');
      return null;
    }
    const sanitizer = await loadDompurify();
    if (!this.isConnected || generation !== this.generation || this.sourceKey() !== key) return null;
    if (!sanitizer) {
      this.fail(0, 'missing-sanitizer');
      return null;
    }
    try {
      return sanitizePassiveMarkup(sanitizer, markup, this.ownerDocument, 'transclusion');
    } catch (error) {
      if (!isResourceLimitError(error)) throw error;
      this.fail(0, 'resource-too-large', error);
      return null;
    }
  }

  private fragmentFromSanitized(markup: string, fragmentId: string): DocumentFragment | null {
    const template = this.ownerDocument.createElement('template');
    template.innerHTML = markup;
    let output = template.content;
    if (fragmentId) {
      const target = elementWithId(output, fragmentId);
      if (!target) return null;
      const parent = isTemplateElement(target) ? target.content : target;
      output = this.ownerDocument.createDocumentFragment();
      while (parent.firstChild) output.append(parent.firstChild);
    }

    this.rebaseFragmentIds(output);
    return output;
  }

  private rebaseFragmentIds(fragment: DocumentFragment): void {
    const idMap = new Map<string, string>();
    let index = 0;
    const elements = elementsIncludingTemplateContents(fragment);
    for (const element of elements) {
      // A named `<img>` in the light DOM would become a `window`/`document` property.
      element.removeAttribute('name');
      if (!element.id) continue;
      const original = element.id;
      const next = `${this.clonePrefix}-${++index}`;
      if (!idMap.has(original)) idMap.set(original, next);
      element.id = next;
    }

    for (const element of elements) {
      for (const attribute of ID_REFERENCE_ATTRIBUTES) {
        if (!element.hasAttribute(attribute)) continue;
        const tokens = element.getAttribute(attribute)!.split(/\s+/).filter(Boolean);
        const replacements = tokens
          .map((token) => idMap.get(token))
          .filter((token): token is string => Boolean(token));
        if (replacements.length > 0) element.setAttribute(attribute, replacements.join(' '));
        else element.removeAttribute(attribute);
      }
      for (const attribute of ['href', 'xlink:href'] as const) {
        const value = element.getAttribute(attribute)?.trim();
        if (!value) {
          element.removeAttribute(attribute);
          continue;
        }
        if (!value.startsWith('#')) {
          element.removeAttribute(attribute);
          continue;
        }
        const replacement = idMap.get(decodedFragment(value));
        if (replacement) element.setAttribute(attribute, `#${replacement}`);
        else element.removeAttribute(attribute);
      }
      for (const attribute of element.getAttributeNames()) {
        const value = element.getAttribute(attribute)!; // only an earlier name is ever removed
        // Only SVG paint refers to a resource this way; in a label, a title or data it is text.
        if (!isSvgElement(element) || !SVG_URL_PRESENTATION_ATTRIBUTES.has(attribute.toLowerCase()) || !/url\s*\(/i.test(value)) continue;
        const match = /^\s*url\(\s*(['"]?)#([A-Za-z_][\w:.-]*)\1\s*\)\s*$/i.exec(value);
        const replacement = match ? idMap.get(match[2]!) : undefined;
        if (replacement) element.setAttribute(attribute, `url(#${replacement})`);
        else element.removeAttribute(attribute);
      }
    }
  }

  private async load(): Promise<void> {
    const generation = ++this.generation;
    const key = this.sourceKey();
    this.loadKey = key;
    this.loadGeneration = generation;
    this.releaseResourceLease();
    // Unconditionally reset first: a superseded generation's in-flight fetch
    // may still be settling (as an aborted/rejected promise) after this new
    // generation starts, and none of its own early-return paths below touch
    // aria-busy, so a stale "true" from that generation must not survive
    // into this one. Re-set to 'true' just below if this generation actually
    // reaches the fetch.
    this.setAttribute('aria-busy', 'false');
    const src = this.src;
    if (!src?.trim()) return; // idle no-op: no fetch, no events, content untouched
    if (!this.isConnected) return;

    const source = this.resolveSource();
    if (!source) {
      this.emitError({ status: 0, reason: 'blocked-url' });
      return;
    }

    this.setAttribute('aria-busy', 'true');
    let lease: ResourceCacheLease<string> | undefined;
    try {
      let markup: string | null;
      let fragmentId = source.fragment;
      if (source.kind === 'same-page') {
        // Resolve against the tree this element lives in first (a shadow root keeps its own ids),
        // then the owner document.
        const root = this.getRootNode();
        const scoped = isShadowRootNode(root) ? root.getElementById(source.fragment) : null;
        const target = scoped ?? this.ownerDocument.getElementById(source.fragment);
        if (!target) {
          this.fail(0, 'missing-fragment');
          return;
        }
        markup = await this.sanitizeSamePage(target, generation, key);
        fragmentId = '';
      } else {
        lease = acquireSanitizedIncludeResource(
          source.url,
          this.effectiveMode,
          !this.withoutCache,
          source.owner,
        );
        this.resourceLease = lease;
        markup = await lease.promise;
      }
      if (
        markup == null ||
        !this.isConnected ||
        generation !== this.generation ||
        // Parameters changed before their own load started; that load owns the next result.
        this.sourceKey() !== key ||
        (source.kind === 'remote' && this.ownerDocument.defaultView !== source.owner)
      ) return;

      const fragment = this.fragmentFromSanitized(markup, fragmentId);
      if (!fragment) {
        this.fail(0, 'missing-fragment');
        return;
      }
      // Extraction and id rebasing change what renders, so the sanitizer's own ceilings are applied
      // again to exactly what is inserted.
      try {
        assertPassiveSvgLimits(fragment);
      } catch (error) {
        if (!isResourceLimitError(error)) throw error;
        this.fail(0, 'resource-too-large', error);
        return;
      }
      if (
        generation !== this.generation ||
        !this.isConnected ||
        this.sourceKey() !== key ||
        (source.kind === 'remote' && this.ownerDocument.defaultView !== source.owner)
      ) return;
      this.replaceChildren(fragment);
      // `replaceChildren()` is imperative light-DOM work and does not schedule a Lit update. The shared
      // text-viewer target observes loaded text during `updated()`, so explicitly invalidate it
      // to recompute any active search against the replacement fragment.
      this.requestUpdate();
      this.setAttribute('aria-busy', 'false');
      this.emit('lr-load', { src });
    } catch (error) {
      if (
        !this.isConnected ||
        generation !== this.generation ||
        this.sourceKey() !== key ||
        (source.kind === 'remote' && this.ownerDocument.defaultView !== source.owner)
      ) return; // silent
      if (error instanceof IncludeResourceError) {
        this.fail(error.status, error.reason, error.cause ?? error);
      } else {
        this.fail(0, 'network', error);
      }
    } finally {
      if (this.resourceLease === lease) this.resourceLease = undefined;
      lease?.release();
    }
  }

  private fail(status: number, reason: LyraIncludeErrorReason, error?: unknown): void {
    this.setAttribute('aria-busy', 'false');
    this.emitError({ status, reason, error });
  }

  /**
   * Announces one failure under both supported spellings. The two upstreams disagree on the name
   * (`wa-include-error` vs `sl-error`), so a migrated listener finds whichever it was written
   * against; the *same* detail object is dispatched to both so a consumer reading `detail.reason`
   * cannot observe a difference between them.
   */
  private emitError(detail: LyraIncludeErrorDetail): void {
    const { generation, src, mode, withoutCache, withoutFragment } = this;
    this.emit('lr-include-error', detail);
    if (this.isConnected && this.generation === generation && this.src === src && this.mode === mode &&
      this.withoutCache === withoutCache && this.withoutFragment === withoutFragment) {
      this.emit('lr-error', detail);
    }
  }

  override render(): TemplateResult {
    return html`<span part="base"><slot></slot></span>${this.renderAnchorLiveRegion()}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-include': LyraInclude;
  }
}
