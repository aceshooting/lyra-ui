import { html, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { BUILTIN_ICON_PATHS, isBuiltInIconName } from '../../../internal/builtin-icons.js';
import { finiteNumber } from '../../../internal/numbers.js';
import type { ResourceCacheLease } from '../../../internal/safe-resource-cache.js';
import {
  getIconLibrary,
  ICON_DEFAULTS_CHANGED,
  subscribeIconLibrary,
  type LyraIconLibraryMutator,
} from './icon-library.js';
import type { IconErrorSinkHandle, IconRemoteHost } from './icon-remote-runtime.js';
import { styles } from './icon.styles.js';
import { blankNumberConverter, optionalLiteralSetConverter, declaredDefaultConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_iconLoadError, LYRA_DEFAULT_iconSanitizerMissing, LYRA_DEFAULT_iconTooLarge } from '../../../internal/default-strings/utility.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

type IconRemoteRuntimeModule = typeof import('./icon-remote-runtime.js');
/** Time between adding a live region and its first text. */
const LIVE_REGION_SETTLE_MS = 100;

type CloneSafeSvgFn = (node: Element, ownerDocument: Document) => SVGElement | null;

const defaultRemoteRuntimeLoader = (): Promise<IconRemoteRuntimeModule> => import('./icon-remote-runtime.js');
let loadRemoteRuntimeChunk = defaultRemoteRuntimeLoader;
let remoteRuntimeModule: IconRemoteRuntimeModule | undefined;
let remoteRuntimePromise: Promise<IconRemoteRuntimeModule> | undefined;
const defaultSafeSvgLoader = (): Promise<{ cloneSafeSvg: CloneSafeSvgFn }> => import('../../../internal/safe-svg.js');
let safeSvgLoader = defaultSafeSvgLoader;
let cloneSafeSvgFn: CloneSafeSvgFn | undefined;
let cloneSafeSvgPromise: Promise<CloneSafeSvgFn> | undefined;

function loadIconRemoteRuntime(): Promise<IconRemoteRuntimeModule> {
  return (remoteRuntimePromise ??= loadRemoteRuntimeChunk().then(
    (mod) => (remoteRuntimeModule = mod),
    (error: unknown) => {
      // A failed download is not final: the next icon that needs the chunk asks again.
      remoteRuntimePromise = undefined;
      throw error;
    },
  ));
}

function loadCloneSafeSvg(): Promise<CloneSafeSvgFn> {
  return (cloneSafeSvgPromise ??= safeSvgLoader().then(
    (mod) => (cloneSafeSvgFn = mod.cloneSafeSvg),
    (error: unknown) => {
      cloneSafeSvgPromise = undefined;
      throw error;
    },
  ));
}

/** @internal Replaces the chunk loaders and forgets their results, for load-failure tests. */
export function __setIconChunkLoadersForTesting(loaders: {
  safeSvg?: typeof defaultSafeSvgLoader;
  remoteRuntime?: typeof defaultRemoteRuntimeLoader;
} = {}): void {
  loadRemoteRuntimeChunk = loaders.remoteRuntime ?? defaultRemoteRuntimeLoader;
  remoteRuntimeModule = undefined;
  remoteRuntimePromise = undefined;
  safeSvgLoader = loaders.safeSvg ?? defaultSafeSvgLoader;
  cloneSafeSvgFn = undefined;
  cloneSafeSvgPromise = undefined;
}

/** Which side of a remote load failed, so the alert stays localized (and re-localizes when the
 *  locale changes) instead of freezing a resolved string into component state. */
type IconErrorReason = 'load' | 'too-large' | 'sanitizer';

type IconFetchState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'loaded'; node: SVGSVGElement }
  | { kind: 'sprite'; href: string }
  | { kind: 'empty' }
  | { kind: 'error'; reason: IconErrorReason };

/** Mirroring direction for `flip`. The axis values are physical; `rtl` mirrors on the x axis only
 *  while the icon's resolved direction is right-to-left — see `icon.styles.ts`. */
export type LyraIconFlip = 'x' | 'y' | 'both' | 'horizontal' | 'vertical' | 'rtl';

/** Sizing strategy for the icon's layout canvas. */
export type LyraIconCanvas = 'fixed' | 'auto' | 'square' | 'roomy';

/** Built-in motion treatments. Every treatment stops when reduced motion is requested. */
export type LyraIconAnimation =
  | 'beat'
  | 'fade'
  | 'beat-fade'
  | 'bounce'
  | 'flip'
  | 'flip-360'
  | 'shake'
  | 'spin'
  | 'spin-pulse'
  | 'spin-reverse'
  | 'spin-snap'
  | 'spin-snap-4'
  | 'spin-snap-8'
  | 'buzz'
  | 'wag'
  | 'float'
  | 'swing'
  | 'jello';

const ICON_FLIP = optionalLiteralSetConverter<LyraIconFlip>(['x', 'y', 'both', 'horizontal', 'vertical', 'rtl']);
const ICON_CANVAS = optionalLiteralSetConverter<LyraIconCanvas>(['fixed', 'auto', 'square', 'roomy']);
const ICON_ANIMATION = optionalLiteralSetConverter<LyraIconAnimation>([
  'beat', 'fade', 'beat-fade', 'bounce', 'flip', 'flip-360', 'shake', 'spin',
  'spin-pulse', 'spin-reverse', 'spin-snap', 'spin-snap-4', 'spin-snap-8',
  'buzz', 'wag', 'float', 'swing', 'jello',
]);

export interface LyraIconEventMap {
  'lr-load': CustomEvent<{ src: string }>;
  'lr-error': CustomEvent<{ src: string; error: unknown }>;
}

/** `<lr-icon>` — an SVG icon primitive. Renders a built-in named path with no network access at
 * all, or resolves a name through a registered icon library, or fetches one SVG document from
 * `src`. A library registered with `inlineSvg: true` resolves complete SVG documents bundled by
 * the application. Resolved markup is byte-capped and sanitized with DOMPurify before rendering.
 * Failed loads display a localized alert and render no partial markup.
 * Matching loads share a bounded cache of canonical sanitized SVGs. Each instance deep-clones the
 * canonical node before its trusted library mutator runs, so cached state is never mutated.
 * The mirrored upstreams' icon-name vocabularies are not bundled. The default library contains
 * only `add`, `check`, `close`, `search`, `menu`, `chevron-left`, `chevron-right`, `chevron-down`,
 * `expand`, `collapse`, `external-link`, `calendar`, `command`, `trash`, `refresh`, `sun`, `moon`, `monitor`, `gem`,
 * `sliders-horizontal` and `palette`; any other name renders no glyph unless a matching
 * library is registered, including through `registerIconLibrary('default', { resolver })`.
 * Of the built-in glyphs only `external-link` mirrors itself under right-to-left (unless `flip` is set); the
 * directional chevrons do not, so mirror them with `flip="rtl"` or through the part of the component that owns
 * the reading direction.
 * @customElement lr-icon
 * @slot - Optional custom SVG/path content when no `name`, `path`, `library`, or `src` resolves.
 * @event lr-load - A resolved icon finished loading. `detail: { src }` uses the icon name for
 *   inline assets and the URL for fetched icons and sprite references.
 * @event lr-error - An icon could not be resolved, fetched, or sanitized.
 *   `detail: { src, error }` uses the icon name for inline assets.
 * @csspart svg - The rendered SVG, whether built-in or fetched.
 * @csspart use - Every `<use>` element in the rendered SVG.
 * @csspart error - The visually hidden, `aria-hidden` mirror shown when a remote icon fails. A
 *   named icon (`label` or host `aria-label`) also appends the spoken error to Lyra's shared
 *   assertive light-DOM announcement sink while the icon and its composed ancestors are exposed to
 *   the accessibility tree; a decorative icon stays silent.
 * @csspart empty - Marker rendered when a remote icon resolved to an empty but valid document.
 * @cssprop [--lr-icon-size] - Optional inline and block size override for every canvas.
 * @cssprop [--lr-icon-stroke-width=var(--lr-theme-icon-stroke-width, 1.75)] - Stroke weight of the
 *   built-in stroked icons (and custom paths drawn inside them), in 24-unit viewBox units. A fetched
 *   `src` or library SVG keeps its own stroke attributes. A look or app may set the
 *   `--lr-theme-icon-stroke-width` hook once instead.
 * @cssprop [--lr-icon-rotate=0deg] - Rotation applied to the box. Written inline from the `rotate`
 *   property, so set that rather than this property.
 * @cssprop [--lr-icon-flip-x=1] - Horizontal scale factor, set to `-1` by `flip` (by `flip="rtl"`
 *   only under a right-to-left direction).
 * @cssprop [--lr-icon-flip-y=1] - Vertical scale factor, set to `-1` by `flip`.
 * @cssprop [--animation-delay=0s] - Delay before an icon animation starts.
 * @cssprop [--animation-direction=normal] - Playback direction for icon animations.
 * @cssprop [--animation-duration=var(--lr-duration-icon)] - Duration of one animation cycle.
 * @cssprop [--animation-iteration-count=infinite] - Number of animation cycles.
 * @cssprop [--animation-timing=var(--lr-easing-emphasized)] - Animation timing function.
 * @cssprop [--beat-fade-opacity=0.4] - Lowest opacity during `beat-fade`.
 * @cssprop [--beat-fade-scale=1.25] - Peak scale during `beat-fade`.
 * @cssprop [--beat-scale=1.25] - Scale multiplier for `beat` and `spin-pulse`; while unset,
 *   `spin-pulse` peaks at a gentler 1.1.
 * @cssprop [--bounce-height=calc(var(--lr-size-0-5em)*-1)] - Peak bounce height.
 * @cssprop [--bounce-jump-scale-x=0.95] - Horizontal scale at the top of a bounce.
 * @cssprop [--bounce-jump-scale-y=1.05] - Vertical scale at the top of a bounce.
 * @cssprop [--bounce-land-scale-x=1.08] - Horizontal scale while landing.
 * @cssprop [--bounce-land-scale-y=0.92] - Vertical scale while landing.
 * @cssprop [--bounce-rebound=calc(var(--lr-size-1em)*-0.1)] - Landing rebound distance.
 * @cssprop [--bounce-start-scale-x=1] - Initial horizontal bounce scale.
 * @cssprop [--bounce-start-scale-y=1] - Initial vertical bounce scale.
 * @cssprop [--bounce-anticipation=0] - Downward offset before a bounce.
 * @cssprop [--fade-opacity=0.4] - Lowest opacity during `fade` and `spin-pulse`.
 * @cssprop [--flip-angle=180deg] - Rotation angle for flip treatments.
 * @cssprop [--flip-x=0] - X coordinate of the flip rotation axis.
 * @cssprop [--flip-y=1] - Y coordinate of the flip rotation axis.
 * @cssprop [--flip-z=0] - Z coordinate of the flip rotation axis.
 * @cssprop [--flip-anticipation-scale=0.9] - Wind-up scale before a flip.
 * @cssprop [--flip-overshoot=0deg] - Extra angle before a flip settles.
 * @cssprop [--buzz-distance=calc(var(--lr-size-1em)*0.12)] - Horizontal buzz travel.
 * @cssprop [--wag-angle=12deg] - Peak wag angle.
 * @cssprop [--swing-angle=15deg] - Peak swing angle.
 * @cssprop [--jello-scale-x=1.18] - Horizontal jello stretch.
 * @cssprop [--jello-scale-y=0.82] - Vertical jello stretch.
 * @cssprop [--float-height=calc(var(--lr-size-0-5em)*-1)] - Float rise height.
 * @cssprop [--float-drift=0] - Horizontal float drift.
 * @cssprop [--float-tilt=4deg] - Rotation at the float peak.
 * @cssprop [--float-squash-x=1.04] - Resting horizontal float scale.
 * @cssprop [--float-squash-y=0.96] - Resting vertical float scale.
 * @cssprop [--float-stretch-x=0.96] - Peak horizontal float scale.
 * @cssprop [--float-stretch-y=1.04] - Peak vertical float scale.
 * @cssprop [--primary-color=currentColor] - Primary duotone layer color.
 * @cssprop [--primary-opacity=1] - Primary duotone layer opacity.
 * @cssprop [--secondary-color=currentColor] - Secondary duotone layer color.
 * @cssprop [--secondary-opacity=0.4] - Secondary duotone layer opacity.
 * @status stable
 * @since 4.0.0
 */
export class LyraIcon extends LyraElement<LyraIconEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    iconLoadError: LYRA_DEFAULT_iconLoadError,
    iconSanitizerMissing: LYRA_DEFAULT_iconSanitizerMissing,
    iconTooLarge: LYRA_DEFAULT_iconTooLarge,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, srOnly];
  private _name = '';
  /** A built-in glyph name, or the name handed to the resolver of a registered `library`.
   * Assigning `undefined`, as permitted by both pinned upstreams, clears the name. */
  @property({ reflect: true, useDefault: true })
  get name(): string {
    return this._name;
  }
  set name(value: string | undefined) {
    const old = this._name;
    this._name = value ?? '';
    this.requestUpdate('name', old);
  }
  /** Raw SVG path data, taking precedence over a built-in `name`. */
  @property({ converter: declaredDefaultConverter('') }) path = '';
  /** Accessible name. Empty (the default) leaves the icon `aria-hidden`. */
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /** Name of a registered icon library. `default` means the built-in glyph set; an
   *  unregistered name also falls back to it, so registration can happen after first render. */
  @property({ reflect: true, converter: declaredDefaultConverter('default') }) library = 'default';
  /** Family forwarded to a registered library resolver. Its vocabulary belongs to the library.
   *  While empty, the family from `setDefaultIconFamily()` is used. */
  @property({ reflect: true, useDefault: true }) family = '';
  /** Variant forwarded to a registered library resolver. Its vocabulary belongs to the library.
   *  While empty, the variant from `setDefaultIconFamily()` is used. */
  @property({ reflect: true, useDefault: true }) variant = '';
  private _src = '';
  /** URL of a single SVG document to fetch, used when no registered library resolves `name`.
   * Assigning the upstream `undefined` spelling aborts/clears the pending source on update. */
  @property()
  get src(): string {
    return this._src;
  }
  set src(value: string | undefined) {
    const old = this._src;
    this._src = value ?? '';
    this.requestUpdate('src', old);
  }
  /** Rotation in degrees, clockwise in both text directions. The zero default does not reflect and
   *  produces no `transform`, so an ordinary icon never becomes a containing block. */
  @property({ converter: blankNumberConverter(0), reflect: true, useDefault: true }) rotate = 0;
  /** Mirrors the icon about the vertical (`x`/`horizontal`), horizontal (`y`/`vertical`), or both
   *  axes in every direction. `rtl` mirrors about the vertical axis only while the icon's resolved
   *  direction (inherited `dir` or its own) is right-to-left, and follows later direction changes
   *  live; it composes with `rotate`. Unset by default: no mirroring. Do not combine `rtl` with a
   *  component that already mirrors its own directional glyph part, or the two mirrors cancel. */
  @property({ reflect: true, converter: ICON_FLIP })
  flip?: LyraIconFlip;

  /** Layout canvas. Unset/`fixed` is 1.25em × 1em; `auto` follows intrinsic width at 1em high;
   *  `square` is 1.25em × 1.25em; `roomy` is 1.5em × 1.5em. */
  @property({ reflect: true, converter: ICON_CANVAS })
  canvas?: LyraIconCanvas;

  /** Swaps the primary and secondary opacity hooks used by duotone SVGs. */
  @property({ type: Boolean, reflect: true, attribute: 'swap-opacity' })
  swapOpacity = false;

  /** Optional built-in motion treatment; all variants honor `prefers-reduced-motion`. */
  @property({ reflect: true, converter: ICON_ANIMATION })
  animation?: LyraIconAnimation;
  @state() private fetchState: IconFetchState = { kind: 'idle' };
  @query('svg') private svgEl?: SVGSVGElement;
  @query('slot') private customSlot?: HTMLSlotElement;
  private customContentObserver?: MutationObserver;
  private stopLibrarySubscription?: () => void;
  private resourceLease?: ResourceCacheLease<SVGSVGElement | null>;
  private errorAnnouncementSink?: IconErrorSinkHandle;
  /** Bumped by every load start and by disconnect, and re-checked after every `await`, so a
   *  superseded response can never paint over a newer one. */
  private generation = 0;
  private customSyncGeneration = 0;
  private pendingCustomSync?: Promise<void>;
  private pendingRemoteRuntime?: Promise<void>;
  /** @internal */
  protected remoteRuntimeLoader?: () => Promise<IconRemoteRuntimeModule>;

  override connectedCallback(): void {
    super.connectedCallback();
    this.stopLibrarySubscription ??= subscribeIconLibrary((name) => {
      if (name === this.library || (name === ICON_DEFAULTS_CHANGED && this.usesDefaultIconStyle())) void this.load();
    });
    if (this.hasUpdated) {
      queueMicrotask(() => {
        if (this.isConnected) this.syncCustomNodes();
      });
      if (this.hasResolvedSource()) this.scheduleAfterUpdate(() => void this.load());
    }
  }

  override disconnectedCallback(): void {
    this.generation++;
    this.customSyncGeneration++;
    this.pendingCustomSync = undefined;
    this.pendingRemoteRuntime = undefined;
    this.releaseResourceLease();
    this.stopLibrarySubscription?.();
    this.stopLibrarySubscription = undefined;
    this.customContentObserver?.disconnect();
    this.customContentObserver = undefined;
    // A detached icon holds no half-finished remote state; reconnecting re-resolves from scratch.
    // Assigning an equal-but-new state object would schedule an update while detached, and that
    // update re-clones slotted geometry the observer has deliberately stopped tracking.
    if (this.fetchState.kind !== 'idle') this.fetchState = { kind: 'idle' };
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.errorAnnouncementSink?.adopted();
  }

  protected override getUpdateComplete(): Promise<boolean> {
    const base = super.getUpdateComplete();
    if (!this.pendingCustomSync && !this.pendingRemoteRuntime) return base;
    return (async () => {
      const result = await base;
      while (this.pendingCustomSync || this.pendingRemoteRuntime) {
        const custom = this.pendingCustomSync;
        const remote = this.pendingRemoteRuntime;
        if (custom) await custom;
        if (remote) await remote;
      }
      return result;
    })();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('rotate')) {
      const angle = finiteNumber(this.rotate ?? 0, 0);
      if (angle) this.style.setProperty('--lr-icon-rotate', `${angle}deg`);
      else this.style.removeProperty('--lr-icon-rotate');
    }
    // Only a new render state or a different built-in glyph replaces the SVG that holds the
    // clones; content changes inside the slot arrive through slotchange and the mutation observer.
    if (changed.has('fetchState')) this.applyRemoteA11y();
    if (changed.has('fetchState') || changed.has('path') || changed.has('name')) this.syncCustomNodes();
    if (
      changed.has('src') ||
      changed.has('library') ||
      changed.has('name') ||
      changed.has('family') ||
      changed.has('variant')
    ) {
      this.generation++;
      this.releaseResourceLease();
      const loader = this.remoteRuntimeLoader;
      if ((loader || !remoteRuntimeModule) && this.hasResolvedSource()) {
        const loading = (loader ? loader() : loadIconRemoteRuntime()).then(
          () => { if (this.pendingRemoteRuntime === loading) this.pendingRemoteRuntime = undefined; },
          () => { if (this.pendingRemoteRuntime === loading) this.pendingRemoteRuntime = undefined; },
        );
        this.pendingRemoteRuntime = loading;
      }
      this.scheduleAfterUpdate(() => void this.load());
    }
  }

  private onCustomSlotChange = (): void => {
    this.syncCustomNodes();
  };

  /**
   * SVG geometry distributed through a shadow-DOM slot does not paint reliably in Chromium when
   * the slot itself is inside an SVG. Keep the public custom-content slot, but clone its
   * consumer-supplied SVG nodes into the component-owned SVG so path/circle/group content has a
   * real SVG parent; the clone boundary applies the shared SVG safety filters first.
   */
  private syncCustomNodes(): void {
    this.customContentObserver?.disconnect();
    // Only the built-in render owns a slot; a fetched document is never merged with slotted nodes.
    if (this.fetchState.kind !== 'idle') return;
    const svgEl = this.svgEl;
    if (!svgEl) return;
    svgEl.querySelectorAll('[data-lr-custom-copy]').forEach((node) => node.remove());

    const slot = this.customSlot;
    if (!slot) return;
    const elements = slot.assignedNodes({ flatten: true }).filter((node): node is Element => node.nodeType === 1);
    if (elements.length === 0) {
      this.customSyncGeneration++;
      return;
    }

    const clone = cloneSafeSvgFn;
    if (!clone) {
      const generation = ++this.customSyncGeneration;
      const pending = loadCloneSafeSvg().then(() => {
        if (this.pendingCustomSync === pending) this.pendingCustomSync = undefined;
        if (!this.isConnected || generation !== this.customSyncGeneration || this.fetchState.kind !== 'idle') return;
        this.syncCustomNodes();
      }, () => {
        if (this.pendingCustomSync === pending) this.pendingCustomSync = undefined;
        // Nothing is drawn without the sanitizer; the next content change or icon retries the load.
        if (this.isConnected && generation === this.customSyncGeneration && this.fetchState.kind === 'idle') {
          this.observeCustomContent(elements);
        }
      });
      this.pendingCustomSync = pending;
      return;
    }

    for (const node of elements) {
      const copy = clone(node, this.ownerDocument);
      if (!copy) continue;
      copy.setAttribute('data-lr-custom-copy', '');
      svgEl.append(copy);
    }
    this.observeCustomContent(elements);
  }

  private observeCustomContent(elements: readonly Element[]): void {
    this.customContentObserver?.disconnect();
    if (!this.isConnected) return;
    const MutationObserverCtor = this.ownerDocument.defaultView?.MutationObserver;
    if (!MutationObserverCtor) return;
    this.customContentObserver ??= new MutationObserverCtor(() => {
      if (this.isConnected) this.syncCustomNodes();
    });
    for (const node of elements) {
      this.customContentObserver.observe(node, {
        attributes: true,
        characterData: true,
        childList: true,
        subtree: true,
      });
    }
  }

  /** A host `aria-label` wins, and an empty one is the explicit opt-out; a whitespace-only label
   *  names nothing, so it never produces an unnamed `role="img"`. */
  private accessibleLabel(): string {
    return normalizeLabel(hostAriaLabel(this) ?? this.label) ?? '';
  }

  private hasResolvedSource(): boolean {
    return Boolean(this.src || (this.name && this.library && getIconLibrary(this.library)));
  }

  /** Whether the default family or variant reaches this icon's library resolver. */
  private usesDefaultIconStyle(): boolean {
    return Boolean(this.name && this.library && getIconLibrary(this.library) && (!this.family || !this.variant));
  }

  private releaseResourceLease(expected?: ResourceCacheLease<SVGSVGElement | null>): void {
    if (expected !== undefined) {
      if (this.resourceLease === expected) this.resourceLease = undefined;
      return;
    }
    this.resourceLease?.release();
    this.resourceLease = undefined;
  }

  private createRemoteHost(): IconRemoteHost {
    return {
      element: this,
      src: this.src,
      family: this.family,
      variant: this.variant,
      isCurrentLoad: (generation: number) => this.isConnected && generation === this.generation,
      ensureErrorSink: <T extends IconErrorSinkHandle>(create: () => T): T => {
        this.errorAnnouncementSink ??= create();
        return this.errorAnnouncementSink as T;
      },
      setResourceLease: (lease: ResourceCacheLease<SVGSVGElement | null>) => {
        this.resourceLease = lease;
      },
      releaseResourceLease: (expected?: ResourceCacheLease<SVGSVGElement | null>) => {
        this.releaseResourceLease(expected);
      },
      clearToIdle: (generation: number) => {
        if (this.isConnected && generation === this.generation) this.fetchState = { kind: 'idle' };
      },
      publishSanitizedIcon: (
        canonical: SVGSVGElement | null,
        generation: number,
        src: string,
        mutator: LyraIconLibraryMutator | undefined,
      ) => this.publishSanitizedIcon(canonical, generation, src, mutator),
      publishSpriteIcon: (href: string, generation: number) => this.publishSpriteIcon(href, generation),
      applyErrorState: async (reason: IconErrorReason, generation: number) => {
        if (!this.isConnected || generation !== this.generation) return;
        this.fetchState = { kind: 'error', reason };
        await this.updateComplete;
      },
      readAccessibleLabel: () => this.accessibleLabel(),
      formatErrorMessage: (reason: IconErrorReason) => this.errorMessage(reason),
      emitError: (src: string, error: unknown) => {
        this.emit('lr-error', { src, error });
      },
    };
  }

  private async load(): Promise<void> {
    // A listener snapshot can still reach an icon another listener just detached.
    if (!this.isConnected) return;
    const generation = ++this.generation;
    this.releaseResourceLease();
    const name = this.name;
    const library = name && this.library ? getIconLibrary(this.library) : undefined;
    if (!library && !this.src) {
      // Equal-but-new state objects are not equal to Lit, and every icon in the library reaches
      // this line on its first update — assigning unconditionally would cost every one of them a
      // second render (which also re-clones slotted geometry) for no change at all.
      if (this.fetchState.kind !== 'idle') this.fetchState = { kind: 'idle' };
      return;
    }

    this.fetchState = { kind: 'loading' };
    const loader = this.remoteRuntimeLoader;
    let runtime: IconRemoteRuntimeModule;
    try {
      runtime = loader ? await loader() : (remoteRuntimeModule ?? await loadIconRemoteRuntime());
    } catch (error) {
      if (!this.isConnected || generation !== this.generation) return;
      this.fetchState = { kind: 'error', reason: 'load' };
      await this.updateComplete;
      if (!this.isConnected || generation !== this.generation) return;
      void this.announceRuntimeFailure(generation);
      this.emit('lr-error', { src: library ? name : this.src, error });
      return;
    }
    if (!this.isConnected || generation !== this.generation) return;
    await runtime.runIconRemoteLoad(this.createRemoteHost(), generation, name, library);
  }

  /** The missing chunk also holds the announcement of a failed load, so a named icon says it here. */
  private async announceRuntimeFailure(generation: number): Promise<void> {
    if (!this.accessibleLabel()) return;
    try {
      const [{ AnnouncementSinkController }, { isAccessibilityVisible }] = await Promise.all([
        import('../../../internal/announcer.js'),
        import('../../../internal/accessibility-exposure.js'),
      ]);
      const failed = (): boolean => this.isConnected && generation === this.generation &&
        this.fetchState.kind === 'error' && this.accessibleLabel() !== '' && isAccessibilityVisible(this);
      if (!failed()) return;
      const sink = this.createRemoteHost().ensureErrorSink(() => {
        const controller = new AnnouncementSinkController(this);
        controller.connect();
        return controller;
      });
      sink.current('assertive');
      // A reader can miss the first text of a live region that has only just been added.
      await new Promise<void>((resolve) => { setTimeout(resolve, LIVE_REGION_SETTLE_MS); });
      if (failed()) sink.announceAssertive(this.errorMessage('load'));
    } catch {
      // The announcer did not load either.
    }
  }

  private async publishSpriteIcon(href: string, generation: number): Promise<void> {
    if (!this.isConnected || generation !== this.generation) return;
    this.fetchState = { kind: 'sprite', href };
    await this.updateComplete;
    if (!this.isConnected || generation !== this.generation) return;
    this.emit('lr-load', { src: href });
  }

  private async publishSanitizedIcon(
    canonical: SVGSVGElement | null,
    generation: number,
    src: string,
    mutator: LyraIconLibraryMutator | undefined,
  ): Promise<void> {
    if (!this.isConnected || generation !== this.generation) return;
    if (canonical) {
      // Import a private clone into the instance's document before running trusted consumer code.
      const node = this.ownerDocument.importNode(canonical, true) as SVGSVGElement;
      mutator?.(node);
      if (!this.isConnected || generation !== this.generation) return;
      this.fetchState = { kind: 'loaded', node };
    } else {
      this.fetchState = { kind: 'empty' };
    }
    await this.updateComplete;
    if (!this.isConnected || generation !== this.generation) return;
    this.emit('lr-load', { src });
  }

  private errorMessage(reason: IconErrorReason): string {
    if (reason === 'sanitizer') return this.localize('iconSanitizerMissing');
    if (reason === 'too-large') return this.localize('iconTooLarge');
    return this.localize('iconLoadError');
  }

  /** Applies presentation semantics to the fetched node. The stable wrapper rendered by
   * `render()` owns the accessible name through every request state. */
  private applyRemoteA11y(): void {
    const state = this.fetchState;
    if (state.kind !== 'loaded') return;
    state.node.setAttribute('part', 'svg');
    state.node.setAttribute('focusable', 'false');
    state.node.setAttribute('aria-hidden', 'true');
    state.node.removeAttribute('aria-label');
    for (const use of state.node.querySelectorAll('use')) {
      const parts = new Set((use.getAttribute('part') ?? '').split(/\s+/).filter(Boolean));
      parts.add('use');
      use.setAttribute('part', [...parts].join(' '));
    }
  }

  /**
   * The custom-content slot is a *sibling* of the SVG, never a child of it. An HTML parser puts
   * every element inside `<svg>` into the SVG namespace, so a server-rendered `<slot>` there comes
   * back as an inert SVG element that assigns nothing and has no `assignedNodes()` at all. Nothing
   * is lost by moving it out: slotted geometry never painted through the slot either way (see
   * `syncCustomNodes`, which clones it into the component-owned SVG), so the slot is purely an
   * assignment target and `icon.styles.ts` keeps it `display: none`.
   */
  private renderBuiltIn(): TemplateResult {
    const path = this.path || (isBuiltInIconName(this.name) ? BUILTIN_ICON_PATHS[this.name] : '') || '';
    return html`<svg
        part="svg"
        data-lr-stroked
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        ${path ? svg`<path d=${path}></path>` : nothing}</svg
      >${path ? nothing : html`<slot @slotchange=${this.onCustomSlotChange}></slot>`}`;
  }

  override render(): TemplateResult {
    const state = this.fetchState;
    const label = this.accessibleLabel();
    let content: TemplateResult;
    switch (state.kind) {
      case 'loaded':
        content = html`${state.node}`;
        break;
      case 'sprite':
        // A sprite cannot run a mutator, so an unfilled symbol paints with the text color.
        content = html`<svg part="svg" fill="currentColor" aria-hidden="true" focusable="false"><use part="use" href=${state.href}></use></svg>`;
        break;
      case 'error':
        content = html`<span part="error" class="sr-only" aria-hidden="true">${this.errorMessage(state.reason)}</span>`;
        break;
      case 'empty':
        content = html`<span part="empty" aria-hidden="true"></span>`;
        break;
      case 'loading':
        content = html``;
        break;
      case 'idle':
      default:
        content = this.renderBuiltIn();
        break;
    }
    return html`<span
      class="semantic-owner"
      role=${label ? 'img' : nothing}
      aria-label=${label || nothing}
      aria-hidden=${label ? 'false' : 'true'}
      >${content}</span
    >`;
  }
}
declare global {
  interface HTMLElementTagNameMap {
    'lr-icon': LyraIcon;
  }
}
