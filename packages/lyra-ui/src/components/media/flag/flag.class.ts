import { cacheBounded } from '../../../internal/bounded-cache.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { loadingBlockStyles } from '../../../internal/loading-block.styles.js';
import { styleMap } from '../../../internal/style-map.js';
import { getDisplayNames } from '../../../internal/intl-cache.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import type { LyraMessageKey } from '../../../internal/localization.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { safeMediaSrc, safeMediaSrcFor } from '../../../internal/safe-url.js';
import { styles } from './flag.styles.js';
import { ALPHA2_RE, alpha3ToAlpha2, languageToCountry } from './language-map.js';
import { announceAfterMount } from '../../../internal/lazy-part-failures.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { getFlagResolverGeneration, subscribeFlagResolver, loadFlagUrlResolver, warnMissingFlagResolver } from './flag-url-resolver.js';
import { literalSetConverter, optionalStringConverter } from '../../../internal/converters.js';

export type { LyraFlagFidelity, LyraFlagShape, LyraFlagUrlResolver } from './flag-url-resolver.js';
import type { LyraFlagFidelity, LyraFlagShape, LyraFlagUrlResolver } from './flag-url-resolver.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_flagLoadError } from '../../../internal/default-strings/media.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_loading } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export { loadFlagUrl, loadBulkFlagUrl, setFlagUrlResolver } from './flag-url-resolver.js';
const FLAG_LOAD_ERROR_KEY = 'flagLoadError' as LyraMessageKey;
type LyraFlagSourceState =
  | { readonly status: 'idle'; readonly identity: string }
  | { readonly status: 'loading'; readonly identity: string; readonly url?: string }
  | { readonly status: 'loaded'; readonly identity: string; readonly url: string }
  | { readonly status: 'unresolved'; readonly identity: string }
  | { readonly status: 'error'; readonly identity: string };

const FLAG_FIDELITY = literalSetConverter<LyraFlagFidelity>(['compact', 'standard', 'detailed'], 'standard');
const FLAG_SHAPE = literalSetConverter<LyraFlagShape>(['rect', 'circle'], 'rect');

/** A rejection reason as text for a development warning; some values cannot be stringified. */
function describeRejection(reason: unknown): string {
  try {
    return String(reason);
  } catch {
    return 'an unprintable rejection';
  }
}

/**
 * Shared document-scoped intersection observer for pending lazy flag images. All pending flags in
 * one document share a single observer instance and tear it down when the last pending flag settles.
 */
type FlagVisibilityCallback = (intersecting: boolean) => void;

interface SharedFlagVisibilityHub {
  observer: IntersectionObserver | null;
  readonly listeners: Map<Element, FlagVisibilityCallback>;
}

const flagVisibilityHubs = new WeakMap<Document, SharedFlagVisibilityHub>();

function observeFlagVisibility(host: Element, callback: FlagVisibilityCallback): () => void {
  const doc = host.ownerDocument;
  const Observer = doc?.defaultView?.IntersectionObserver;
  if (!doc || !Observer) return () => {};
  let hub = flagVisibilityHubs.get(doc);
  if (!hub) {
    hub = { observer: null, listeners: new Map() };
    flagVisibilityHubs.set(doc, hub);
  }
  let observer = hub.observer;
  if (!observer) {
    const currentHub = hub;
    try {
      observer = new Observer((entries) => {
        for (const entry of entries) {
          const listener = currentHub.listeners.get(entry.target);
          if (listener) listener(Boolean(entry.isIntersecting));
        }
      });
      currentHub.observer = observer;
    } catch {
      return () => {};
    }
  }
  hub.listeners.set(host, callback);
  observer.observe(host);
  let active = true;
  const targetHub = hub;
  return () => {
    if (!active) return;
    active = false;
    if (targetHub.listeners.get(host) === callback) {
      targetHub.listeners.delete(host);
      targetHub.observer?.unobserve(host);
      if (targetHub.listeners.size === 0) {
        targetHub.observer?.disconnect();
        targetHub.observer = null;
      }
    }
  };
}

/**
 * In-flight resolutions, deduplicated per resolver and registration: a request started by a
 * superseded registration can never be handed to a flag resolving through its replacement, also
 * when the same function is installed again, whatever order the two resolutions settle in. Each map holds at most 256 entries and releases them as they settle.
 */
const pendingFlagUrls = new WeakMap<LyraFlagUrlResolver, Map<string, Promise<string | undefined>>>();

function sharedFlagUrl(resolve: LyraFlagUrlResolver, code: string, fidelity: LyraFlagFidelity, generation: number): Promise<string | undefined> {
  let pending = pendingFlagUrls.get(resolve);
  if (!pending) {
    pending = new Map();
    pendingFlagUrls.set(resolve, pending);
  }
  const key = `${generation}:${code}:${fidelity}`;
  const cached = pending.get(key);
  if (cached) return cached;
  let request: Promise<string | undefined>;
  try { request = Promise.resolve(resolve(code, fidelity === 'standard' ? undefined : { variant: fidelity })); }
  catch (error) { return Promise.reject(error); }
  cacheBounded(pending, key, request);
  const owner = pending;
  const release = () => { if (owner.get(key) === request) owner.delete(key); };
  void request.then(release, release);
  return request;
}

/**
 * Resolves an ISO 3166-1 alpha-2 region code to a human-readable, localized
 * display name (e.g. `'FR'` -> `'France'`) via `Intl.DisplayNames`, for use as
 * the default accessible name (`alt`) instead of a bare code read
 * letter-by-letter by most screen readers. Falls back to the uppercase code
 * itself if `Intl.DisplayNames` throws (unrecognized region) or isn't
 * available in the current runtime. `displayNameFor()` runs on every
 * `render()` pass for a flag without an explicit `label` (e.g. toggling
 * `shape`), not just on country/language change, so the instance comes from
 * the shared per-locale `Intl` cache rather than a fresh ICU locale-data
 * lookup each time.
 */
function displayNameFor(code: string, locale: string): string {
  try {
    return getDisplayNames(locale, { type: 'region' }).of(code.toUpperCase()) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

/**
 * `<lr-flag>` — a country/language flag.
 *
 * Flag images are shipped by the optional peer package `@aceshooting/lyra-flags`,
 * not bundled into lyra-ui itself, so importing the core library pulls zero flag
 * weight. Give it a `country` (ISO 3166-1 alpha-2 or alpha-3) or a `language` tag (mapped to
 * a representative country). While that peer package's `flagUrl()` resolves,
 * the host carries `aria-busy="true"`; a decorative skeleton and ordinary, non-live localized
 * loading text render in its place. A missing or failed peer resolver fails closed with a localized visible error and a
 * shared light-DOM assertive announcement, plus a one-time development-only `console.warn` naming the code and the
 * `flag-peer.js` import that registers a resolver -- the visible error alone cannot tell a
 * developer that the fix is a missing import rather than missing flag data;
 * an installed resolver returning no URL for an unknown code remains a valid
 * empty result.
 *
 * **Bundle-size note:** `country`/`language` resolve through the peer package's
 * `flagUrl(code)`, which lazily fetches one requested flag at runtime. A
 * bundler may still emit the complete reachable lazy-chunk graph; use a
 * literal asset subpath import when the deployment artifact must be pruned.
 * If every `<lr-flag>` in your app is pinned to the same `fidelity` (no
 * per-instance switching), register `@aceshooting/lyra-flags/standard`/`/compact`/`/detailed` with
 * `setFlagUrlResolver()` instead of importing `flag-peer.js` (which always registers the full
 * three-tier resolver) — the tier-specific entry excludes the other two tiers' generated loader
 * maps from the reachable graph; see that package's README for the exact shape.
 * If you already
 * have a flag's URL at build time (e.g. from your own literal
 * `import frUrl from '@aceshooting/lyra-flags/flags/fr.svg?url'`), pass it as
 * `src` instead to skip the peer-package round trip (and its loading-skeleton
 * flash) entirely.
 *
 * **Rendering many flags at once** (a country table, a picker listing every locale): resolve every
 * code up front with `@aceshooting/lyra-flags`'s `flagUrls()` (one call, returns `{code: url}` for
 * all 249 flags) and pass results through `src`, instead of letting each `<lr-flag>` instance
 * independently call `flagUrl()` — this skips one peer-resolution round trip per instance. Image
 * fetches themselves are unaffected either way (each flag is a distinct asset; there is no sprite).
 * Or import `flag-peer-bulk.js` instead of `flag-peer.js` (never both) to get this automatically,
 * registering a resolver backed by one shared `flagUrls()` call — worthwhile only when the page
 * renders most/all flags; a page with a handful pays an unneeded 249-entry fetch. For such a page
 * showing compact flags, `flag-peer-bulk-compact.js` registers the same shared table for the
 * `"compact"` tier.
 * When that page ALSO leaves every `<lr-flag>` on the default `fidelity="standard"`, import
 * `flag-peer-bulk-standard.js` instead: it registers the same bulk resolver through the peer
 * package's tier-committed `@aceshooting/lyra-flags/standard/bulk` entry, so the detailed and compact
 * tiers' lazy-chunk graphs never become reachable (measured at +15.8MB of emitted assets on a real
 * production build with a 156-country flag column). It is committed to one tier, so
 * `fidelity="compact"/"detailed"` on an individual element resolves to that code's standard asset
 * — a silent no-op, not an error; use `flag-peer-bulk.js` when per-instance fidelity must be
 * honoured.
 *
 * **Sizing:** the host has no intrinsic `width` — it sizes from `--lr-flag-size` (default
 * `var(--lr-size-1em)`, with `inline-size` derived from `--lr-flag-aspect-ratio` via CSS
 * `aspect-ratio`, or matching `--lr-flag-size` on both axes for `shape="circle"`). Leave
 * `--lr-flag-size` unset to scale naturally with surrounding `font-size`, or set `--lr-flag-size`
 * directly (e.g. `--lr-flag-size: 1.5rem`) to size the flag independently of adjacent text. Do not
 * set `width`/`inline-size` directly on rectangular flags: making both axes definite defeats
 * `aspect-ratio` (which only participates when at most one axis is definite per the CSS sizing
 * spec), squashing the image instead of scaling it.
 *
 * The ~65 flags whose design includes a detailed coat of arms/seal/emblem (e.g. `es`, `pt`) ship
 * three fidelity tiers; choose one with `fidelity`: `"compact"` (a tiny WebP raster for icon-scale
 * use — menu items, language selectors, dense lists), the default `"standard"` (icon-optimized
 * vector for card/row sizes), or `"detailed"` (the pristine full-detail vector for hero-scale
 * display). A no-op for every other code — all tiers resolve to the same file. See `fidelity`'s own
 * doc.
 *
 * @customElement lr-flag
 * @example <lr-flag country="fr"></lr-flag>
 * @example <lr-flag language="en" label="English"></lr-flag>
 * @example <lr-flag src=${frUrl} label="French"></lr-flag>
 * @example <lr-flag country="es" fidelity="compact"></lr-flag>
 * @example <lr-flag country="es" fidelity="detailed" shape="circle"></lr-flag>
 * @csspart image - The underlying <img>.
 * @slot fallback - Rendered in place of the flag when `country`/`language` cannot resolve to a
 *   current flag (an unassigned, historical, or malformed code). Wins over the `fallback` property.
 *   Distinct from the peer-resolver failure that produces `[part="error"]`: an unresolvable code is
 *   data, not a defect.
 * @csspart fallback-image - The `fallback` property's placeholder image, when no `fallback` slot
 *   content is supplied. It uses the same frame sizing, object fit, and shape clipping as `image`.
 * @csspart error - Ordinary localized visible error rendered when the optional peer resolver is
 *   unavailable or fails; each fresh resolution failure appends the same localized message to the
 *   shared light-DOM assertive announcement sink.
 * @cssprop [--lr-flag-aspect-ratio=4 / 3] - Rectangular flag aspect ratio.
 * @cssprop [--lr-flag-object-fit=cover] - How the image fits its flag frame.
 * @cssprop [--lr-flag-radius=calc(var(--lr-radius) * 0.33)] - Rectangular flag corner radius.
 * @cssprop [--lr-flag-size=var(--lr-size-1em)] - Flag block size (and inline size when `shape="circle"`).
 * @status stable
 * @since 4.0.0
 */
export class LyraFlag extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    flagLoadError: LYRA_DEFAULT_flagLoadError,
    loading: LYRA_DEFAULT_loading,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, srOnly, loadingBlockStyles];

  /** ISO 3166-1 alpha-2 or alpha-3 country code (e.g. `fr`, `us`, `FRA`). Takes precedence over
   *  `language`. */
  @property({ converter: optionalStringConverter }) country?: string;

  /**
   * Placeholder image URL rendered in place of a flag when the code cannot resolve — a historical
   * or defunct state in a longitudinal dataset, say. Unset renders the `fallback` slot's content
   * instead, or nothing at all, so the element still occupies its normal footprint in a table or
   * card grid rather than showing error wording.
   */
  @property({ converter: optionalStringConverter }) fallback?: string;

  /** BCP-47-ish language tag (e.g. `en`, `en-US`) resolved to a country flag. */
  @property({ converter: optionalStringConverter }) language?: string;

  /**
   * A pre-resolved flag image URL — takes precedence over `country`/`language`
   * and skips the `@aceshooting/lyra-flags` peer-package lookup (and its
   * loading-skeleton round trip) entirely. See the class doc: mainly useful to
   * avoid even the small per-flag async hop when you already have the URL at
   * build time. `label` is effectively required alongside `src` — there's no
   * `country`/`language` to derive a fallback `alt` from.
   */
  @property({ converter: optionalStringConverter }) src?: string;

  /**
   * Accessible label / `alt` text used when `aria-label` is unset. Defaults to a localized, human-readable
   * region name derived from the *resolved country code* via
   * `Intl.DisplayNames` (e.g. `"United Kingdom"`) — for a `language`-only
   * element (e.g. `language="en"`) that's the mapped country's display name,
   * not the language tag itself. Falls back to the bare uppercase code if
   * `Intl.DisplayNames` can't resolve it. Has no default when only `src` is
   * given (no country/language to derive one from).
   */
  @property({ converter: optionalStringConverter }) label?: string;

  /** Flag crop geometry. Invalid runtime values normalize to `rect`. */
  @property({ reflect: true, converter: FLAG_SHAPE })
  shape: LyraFlagShape = 'rect';

  /**
   * Which fidelity tier to load, for the ~65 `country`/`language` codes whose source art embeds a
   * coat of arms/seal/emblem (for every other code all tiers are the same file, so this is a safe
   * no-op):
   * - `"compact"` — a tiny WebP raster for icon-scale use (menu items, language selectors, dense
   *   lists; ~12–28px), where the emblem detail is invisible anyway.
   * - `"standard"` (default) — the icon-optimized vector, for card/row sizes (~28–96px).
   * - `"detailed"` — the pristine, full-detail vector, for rendering larger than icon scale (e.g.
   *   a hero display) where the extra illustrative detail is actually visible.
   *
   * Has no effect when `src` is set — a pre-resolved URL is used as-is regardless.
   */
  @property({ reflect: true, converter: FLAG_FIDELITY })
  fidelity: LyraFlagFidelity = 'standard';

  @state() private sourceState: LyraFlagSourceState = Object.freeze({
    status: 'idle',
    identity: 'idle',
  });
  @state() private resolverGeneration = getFlagResolverGeneration();
  private stopFlagResolverSubscription?: () => void;
  private readonly announcements = new AnnouncementSinkController(this);
  private sourceRestartPending = true;
  private activeSourceRequest = 0;

  /**
   * Bumped on every `willUpdate` pass; captured by each in-flight resolver
   * `.then()` so a resolution for a `country`/`language` that's since changed
   * (or been cleared) can recognize itself as stale and no-op instead of
   * overwriting newer state.
   */
  private resolveToken = 0;

  private readonly onResolverGeneration = (generation: number): void => {
    if (!this.isConnected || generation === this.resolverGeneration) return;
    this.resolverGeneration = generation;
  };

  /** Whether the pending image's host was last reported outside the viewport. */
  private imageOffscreen = false;
  private watchingImage = false;
  private observedVisibilityDocument?: Document;
  private stopFlagVisibility?: () => void;

  /**
   * `aria-busy` reports resolution and image download, not a lazy image the browser is still
   * deferring off-screen. `loading` stays true in that case, so `loading` with
   * `aria-busy="false"` is the deferred state.
   */
  private syncBusy(): void {
    const state = this.sourceState;
    const pendingImage = this.isConnected && state.status === 'loading' && state.url !== undefined;
    if (pendingImage) {
      const doc = this.ownerDocument;
      if (!this.watchingImage || this.observedVisibilityDocument !== doc) {
        this.stopFlagVisibility?.();
        this.watchingImage = true;
        this.imageOffscreen = false;
        this.observedVisibilityDocument = doc;
        this.stopFlagVisibility = observeFlagVisibility(this, (intersecting) => {
          if (this.imageOffscreen === !intersecting) return;
          this.imageOffscreen = !intersecting;
          this.syncBusy();
        });
      }
    } else if (this.watchingImage) {
      this.stopWatchingImage();
    }
    const busy = String(state.status === 'loading' && !(pendingImage && this.imageOffscreen));
    if (this.getAttribute('aria-busy') !== busy) this.setAttribute('aria-busy', busy);
  }

  private stopWatchingImage(): void {
    this.watchingImage = false;
    this.imageOffscreen = false;
    this.observedVisibilityDocument = undefined;
    this.stopFlagVisibility?.();
    this.stopFlagVisibility = undefined;
  }

  /** True while the effective source is resolving or its native image is loading. */
  get loading(): boolean {
    return this.sourceState.status === 'loading';
  }

  private get code(): string | undefined {
    // Property writes are untyped at runtime; a non-string code names no flag.
    const country = typeof this.country === 'string' ? this.country : undefined;
    const language = typeof this.language === 'string' ? this.language : undefined;
    if (country) {
      // Length alone disambiguates the two ISO 3166-1 code spaces, so accepting alpha-3 needs no
      // new API and cannot be ambiguous: a 2-letter value is alpha-2, a 3-letter value is alpha-3.
      // Statistical sources (World Bank, UN, IMF) key on alpha-3, so this removes the ~249-row
      // conversion table every such consumer otherwise maintains.
      if (ALPHA2_RE.test(country)) return country.toLowerCase();
      return alpha3ToAlpha2(country);
    }
    if (language) return languageToCountry(language);
    return undefined;
  }

  /**
   * True when the component has a `country`/`language` to resolve but no flag can be produced for
   * it — an unassigned, historical, or malformed code. Distinct from the peer-resolver failure that
   * drives `data-error`: a dissolved federation in a longitudinal dataset is *data*, not a bug, and
   * a consumer needs to style the two apart.
   */
  private get unresolved(): boolean {
    if (typeof this.src === 'string' && this.src.trim()) return false;
    if (!(typeof this.country === 'string' && this.country) && !(typeof this.language === 'string' && this.language)) return false;
    return this.code === undefined || this.sourceState.status === 'unresolved';
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const moved = this.detached.cancel();
    if (!moved) {
      this.sourceRestartPending = true;
      this.stopFlagResolverSubscription = subscribeFlagResolver(this.onResolverGeneration);
    }
    if (this.resolverGeneration !== getFlagResolverGeneration()) {
      this.resolverGeneration = getFlagResolverGeneration();
    }
    if (!moved) this.requestUpdate();
  }

  /** A same-task DOM move keeps the resolved flag; a genuine disconnect restarts resolution on return. */
  private readonly detached = new DeferredTeardown(() => {
    this.resolveToken++;
    this.sourceRestartPending = true;
    this.stopFlagResolverSubscription?.();
    this.stopFlagResolverSubscription = undefined;
    this.stopWatchingImage();
  });

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.detached.schedule();
  }

  override adoptedCallback(): void {
    this.detached.flush();
    super.adoptedCallback();
    this.resolveToken++;
    this.sourceRestartPending = true;
    this.announcements.adopted();
    this.requestUpdate();
  }

  /** Our components mark a flag beside a name with `data-decorative`: when it is missing, the name says
   *  it all, so there is no error text. In a list the value is `row`, and a single missing flag keeps
   *  its empty box there, so that the names stay in line. */
  private get decorative(): boolean {
    return this.hasAttribute('data-decorative');
  }

  private announceLoadError(): void {
    announceAfterMount(this, this.announcements, () => this.localize(FLAG_LOAD_ERROR_KEY), () => this.sourceState.status === 'error');
  }

  private setSourceState(state: LyraFlagSourceState, announceError = false): void {
    this.sourceState = Object.freeze(state);
    this.toggleAttribute('data-error', state.status === 'error');
    // Reflected separately from data-error so a consumer can style "no flag exists for this code"
    // (a historical state in a dataset) differently from "the resolver failed" (a real fault).
    this.toggleAttribute('data-unresolved', this.unresolved);
    this.syncBusy();
    if (announceError && this.isConnected && !this.decorative) this.announceLoadError();
  }

  private failSource(identity: string, announce = true, withoutResolver = false): void {
    this.setSourceState({ status: this.decorative && !withoutResolver ? 'unresolved' : 'error', identity }, announce);
  }

  /** Whether `image` is still the rendered image of the load this event or check belongs to. */
  private isCurrentImage(image: EventTarget | null, identity: string, request: number, url?: string): boolean {
    return this.isConnected
      && request === this.activeSourceRequest
      && image !== null
      && image === this.renderRoot.querySelector('[part="image"]')
      && this.sourceState.status === 'loading'
      && this.sourceState.identity === identity
      && (url === undefined || this.sourceState.url === url);
  }

  private onImageLoad(event: Event, identity: string, url: string, request: number): void {
    if (this.isCurrentImage(event.currentTarget, identity, request, url)) this.setSourceState({ status: 'loaded', identity, url });
  }

  private onImageError(event: Event, identity: string, request: number): void {
    if (this.isCurrentImage(event.currentTarget, identity, request)) this.failSource(identity);
  }

  /**
   * A server-rendered image can finish, or fail, before hydration attaches its load and error
   * listeners, and neither event fires again. Once hydration is done, an image that already
   * completed settles from its own state. A broken image and one without natural dimensions both
   * report a zero natural size, so only `decode()` tells those two apart.
   */
  private settleCompletedImage(): void {
    const state = this.sourceState;
    if (state.status !== 'loading' || state.url === undefined) return;
    const image = this.renderRoot.querySelector<HTMLImageElement>('[part="image"]');
    if (!image?.complete) return;
    const { identity, url } = state;
    const request = this.activeSourceRequest;
    const settle = (loaded: boolean): void => {
      if (!this.isCurrentImage(image, identity, request, url)) return;
      if (loaded) this.setSourceState({ status: 'loaded', identity, url });
      else this.failSource(identity);
    };
    if (image.naturalWidth > 0 || image.naturalHeight > 0) settle(true);
    else void image.decode().then(() => settle(true), () => settle(false));
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const sourceChanged =
      changed.has('country')
      || changed.has('language')
      || changed.has('src')
      || changed.has('fidelity')
      || changed.has('resolverGeneration');
    // `isConnected` has no meaningful answer during SSR generation (no live document to be
    // connected to) -- skipping source resolution there, the way a real disconnected browser
    // element does, would make the server-rendered idle/empty template permanently disagree with
    // the connected browser's first hydration render, which does resolve a source immediately.
    if (typeof Node !== 'undefined' && !this.isConnected) {
      if (sourceChanged) {
        this.resolveToken++;
        this.sourceRestartPending = true;
      }
      return;
    }
    if (
      this.hasUpdated &&
      !sourceChanged &&
      !this.sourceRestartPending
    ) {
      return;
    }
    const connectionBaseline = this.sourceRestartPending;
    this.sourceRestartPending = false;
    const token = ++this.resolveToken;
    const request = ++this.activeSourceRequest;
    const URLCtor = this.ownerDocument?.defaultView?.URL ?? globalThis.URL;
    const documentLocation = this.ownerDocument?.location;
    const directValue = typeof this.src === 'string' ? this.src.trim() : '';
    if (directValue) {
      const identity = `direct:${directValue}`;
      const url = safeMediaSrc(directValue, URLCtor, documentLocation);
      if (!url) {
        this.failSource(identity, !connectionBaseline);
        return;
      }
      this.setSourceState({ status: 'loading', identity, url });
      // Browser-only first mounts run this before the image exists; a hydrating mount runs it
      // after the server-rendered image has been adopted.
      if (!this.hasUpdated) this.seedFirstRenderState(() => this.settleCompletedImage());
      return;
    }
    const code = this.code;
    if (!code) {
      this.setSourceState({ status: 'idle', identity: 'idle' });
      // Without a resolver the flags of the other rows take no space, so this one takes none either.
      if (this.decorative) void loadFlagUrlResolver().then((resolve) => {
        if (token === this.resolveToken && this.isConnected && typeof resolve !== 'function') this.failSource('idle', false, true);
      }, () => {});
      return;
    }
    const fidelity = this.fidelity;
    const identity = `peer:${code}:${fidelity}:${this.resolverGeneration}`;
    this.setSourceState({ status: 'loading', identity });
    // The registry generation this resolution belongs to, captured with the resolver promise. A
    // registration that lands before it settles supersedes it: the subscription restarts the
    // flag, so this continuation neither warns about a missing resolver nor resolves through the
    // replaced one.
    const generation = getFlagResolverGeneration();
    const superseded = () => token !== this.resolveToken || request !== this.activeSourceRequest
      || !this.isConnected || generation !== getFlagResolverGeneration();
    void loadFlagUrlResolver()
      .then(async (resolve) => {
        if (superseded()) return;
        if (typeof resolve !== 'function') {
          warnMissingFlagResolver(code);
          this.failSource(identity, true, true);
          return;
        }
        const candidate = await sharedFlagUrl(resolve, code, fidelity, generation);
        if (superseded()) return;
        if (candidate === undefined) {
          this.setSourceState({ status: 'unresolved', identity });
          return;
        }
        const url = safeMediaSrc(candidate, URLCtor, documentLocation);
        if (!url) {
          this.failSource(identity);
          return;
        }
        this.setSourceState({ status: 'loading', identity, url });
      })
      .catch((err: unknown) => {
        if (superseded()) return;
        this.failSource(identity);
        devWarnOnce('lyra-flag-resolve-failed', `<lr-flag> failed to resolve a flag URL for "${code}": ${describeRejection(err)}`);
      });
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // Also toggled here, not only in setSourceState(): an unresolvable code never starts a
    // resolution, so setSourceState() may never run for exactly the case this reflects.
    const unresolved = this.unresolved;
    if (this.hasAttribute('data-unresolved') !== unresolved) this.toggleAttribute('data-unresolved', unresolved);
  }

  override render(): TemplateResult {
    const state = this.sourceState;
    const request = this.activeSourceRequest;
    // Checked before the error branch: an unresolvable code is data, not a failure, so it must not
    // fall through to localized error wording that reads to a user as a bug.
    if (this.unresolved) {
      const fallbackUrl = this.fallback
        ? safeMediaSrcFor(this, this.fallback)
        : null;
      const fallbackAlt = hostAriaLabel(this) ?? normalizeLabel(this.label) ?? '';
      return html`<slot name="fallback"
        >${fallbackUrl
          ? html`<img part="fallback-image" src=${fallbackUrl} alt=${fallbackAlt} loading="lazy" decoding="async" /><span class="ring" aria-hidden="true"></span>`
          : nothing}</slot
      >`;
    }
    if (state.status === 'error') {
      return html`<span part="error">${this.localize(FLAG_LOAD_ERROR_KEY)}</span>`;
    }
    const url = state.status === 'loading' || state.status === 'loaded' ? state.url : undefined;
    if (!url && state.status !== 'loading') return html``;
    const code = this.code;
    const alt = hostAriaLabel(this)
      ?? normalizeLabel(this.label)
      ?? (this.label === '' ? '' : null)
      ?? (code ? displayNameFor(code, this.effectiveLocale) : '');
    return html`${state.status === 'loading'
        ? html`<span class="sr-only">${this.localize('loading')}</span
            ><span
              class="skeleton lr-loading-block"
              data-shape=${this.shape === 'circle' ? 'circle' : 'rect'}
              aria-hidden="true"
              style=${styleMap({
                inlineSize: '100%',
                blockSize: '100%',
                borderRadius: this.shape === 'circle' ? '50%' : undefined,
              })}
            ></span>`
        : null}${url
        ? keyed(
            `${state.identity}:${request}`,
            html`<img
              part="image"
              src=${url}
              alt=${alt}
              ?hidden=${state.status !== 'loaded'}
              loading="lazy"
              decoding="async"
              @load=${(event: Event) => this.onImageLoad(event, state.identity, url, request)}
              @error=${(event: Event) => this.onImageError(event, state.identity, request)}
            />`,
          )
        : null}${state.status === 'loaded' ? html`<span class="ring" aria-hidden="true"></span>` : null}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-flag': LyraFlag;
  }
}
