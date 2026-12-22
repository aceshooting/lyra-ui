import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { literalSetConverter } from './converters.js';
import { resolveCssLength } from './css-length.js';
import { CSS_NUMBER_SOURCE } from './css-number.js';
import { OwnedResizeObserver, readInlineSize } from './owned-observer.js';

/**
 * Which box a responsive breakpoint is compared against — the component's own measured allocation
 * (`'container'`, a `ResizeObserver`) or the viewport (`'viewport'`, a `matchMedia` query).
 *
 * This types the public `orientationBreakpointBasis` property on `<lr-multi-split>` and `<lr-stepper>`
 * and `<lr-multi-split>`'s `collapseBreakpointBasis`, so it must stay in the shipped `.d.ts` — unlike the
 * controllers below, it carries no internal-visibility tag. `tsconfig.json` sets `stripInternal`,
 * which erases any declaration whose JSDoc carries that tag; doing so here would leave public
 * properties referencing a member the published types don't export, which
 * `pnpm check:packed-consumer` catches as TS2305. Note the tag is matched anywhere in the comment
 * block, so do not name it in prose here either.
 */
export type BreakpointBasis = 'container' | 'viewport';

/** Runtime values for {@linkcode BreakpointBasis}. */
const BREAKPOINT_BASIS_VALUES: readonly BreakpointBasis[] = ['container', 'viewport'] as const;

/** Shared closed-set converter for `*-breakpoint-basis` attributes defaulting to `'container'`. */
export const breakpointBasisConverter = /* @__PURE__ */ literalSetConverter<BreakpointBasis>(
  BREAKPOINT_BASIS_VALUES,
  'container',
);

/** Relative CSS length units whose resolved pixel width can change without resizing a container. */
export type RelativeBreakpointUnit = 'rem' | 'em' | 'vw' | 'vh';

const RELATIVE_UNIT_RE = new RegExp(`^(?:${CSS_NUMBER_SOURCE})(r?em|v[wh])$`, 'i');

/** Returns the relative CSS length unit of a breakpoint expression, or `undefined` when static. */
export function relativeBreakpointUnit(
  raw: number | string | undefined,
): RelativeBreakpointUnit | undefined {
  if (typeof raw !== 'string') return undefined;
  const unit = RELATIVE_UNIT_RE.exec(raw.trim())?.[1]?.toLowerCase();
  if (unit === 'rem' || unit === 'em' || unit === 'vw' || unit === 'vh') return unit;
  return undefined;
}

function createMetricProbe(ownerDocument: Document, unit: 'rem' | 'em'): HTMLSpanElement {
  const probe = ownerDocument.createElement('span');
  probe.setAttribute('aria-hidden', 'true');
  const style = probe.style;
  style.all = 'initial';
  style.position = 'fixed';
  style.insetBlockStart = '0';
  style.insetInlineStart = '0';
  style.blockSize = '0';
  style.overflow = 'hidden';
  style.visibility = 'hidden';
  style.pointerEvents = 'none';
  style.fontSize = 'inherit';
  style.inlineSize = unit === 'rem' ? '1rem' : '1em';
  return probe;
}

/**
 * Watches relative CSS unit changes (`rem`, `em`, `vw`, `vh`) for container-basis breakpoints so
 * root or host font-size updates and viewport resizes re-evaluate thresholds even when the host's
 * own border box does not change. Arms zero probes and zero observers when all configured values
 * are static (`px` or bare numbers).
 *
 * @internal
 */
export class RelativeBreakpointUnitObserver implements ReactiveController {
  private readonly observer: OwnedResizeObserver;
  private needRem = false;
  private needEm = false;
  private needViewport = false;
  private remProbe?: HTMLSpanElement;
  private emProbe?: HTMLSpanElement;
  private remSize?: number;
  private emSize?: number;
  private resizeView?: Window;

  constructor(
    private readonly host: ReactiveControllerHost & Element,
    private readonly onChange: () => void,
    private readonly options?: { readonly renderRoot?: () => ParentNode | null },
  ) {
    this.observer = new OwnedResizeObserver(host, (entries) => this.handleResize(entries));
    host.addController(this);
  }

  /** Reconfigures watched relative units from one or more active breakpoint expressions. */
  configure(...values: ReadonlyArray<number | string | undefined>): void {
    let needRem = false;
    let needEm = false;
    let needViewport = false;
    for (const value of values) {
      const unit = relativeBreakpointUnit(value);
      if (unit === 'rem') needRem = true;
      else if (unit === 'em') needEm = true;
      else if (unit === 'vw' || unit === 'vh') needViewport = true;
    }
    this.needRem = needRem;
    this.needEm = needEm;
    this.needViewport = needViewport;
    this.sync();
  }

  hostConnected(): void {
    this.sync();
  }

  hostDisconnected(): void {
    this.teardown();
  }

  private readonly onViewportResize = (): void => {
    if (!this.host.isConnected) return;
    this.onChange();
  };

  private handleResize(entries: ResizeObserverEntry[]): void {
    let changed = false;
    for (const entry of entries) {
      const size = readInlineSize(entry);
      if (size === undefined) continue;
      if (entry.target === this.remProbe) {
        if (this.remSize === undefined) {
          this.remSize = size;
        } else if (this.remSize !== size) {
          this.remSize = size;
          changed = true;
        }
      } else if (entry.target === this.emProbe) {
        if (this.emSize === undefined) {
          this.emSize = size;
        } else if (this.emSize !== size) {
          this.emSize = size;
          changed = true;
        }
      }
    }
    if (changed) this.onChange();
  }

  private sync(): void {
    if (!this.host.isConnected) {
      this.teardown();
      return;
    }
    const ownerDocument = this.host.ownerDocument;
    const ownerWindow = ownerDocument.defaultView;

    if (this.needViewport && ownerWindow) {
      if (this.resizeView !== ownerWindow) {
        this.resizeView?.removeEventListener('resize', this.onViewportResize);
        this.resizeView = ownerWindow;
        ownerWindow.addEventListener('resize', this.onViewportResize);
      }
    } else if (this.resizeView) {
      this.resizeView.removeEventListener('resize', this.onViewportResize);
      this.resizeView = undefined;
    }

    const remParent = this.needRem ? (ownerDocument.body ?? ownerDocument.documentElement) : null;
    const emParent = this.needEm ? (this.options?.renderRoot?.() ?? this.host.shadowRoot ?? this.host) : null;

    let probesChanged = false;
    if (this.remProbe?.parentNode !== remParent) {
      this.remProbe?.remove();
      this.remProbe = undefined;
      this.remSize = undefined;
      if (remParent) {
        this.remProbe = createMetricProbe(ownerDocument, 'rem');
        remParent.appendChild(this.remProbe);
      }
      probesChanged = true;
    }
    if (this.emProbe?.parentNode !== emParent) {
      this.emProbe?.remove();
      this.emProbe = undefined;
      this.emSize = undefined;
      if (emParent) {
        this.emProbe = createMetricProbe(ownerDocument, 'em');
        emParent.appendChild(this.emProbe);
      }
      probesChanged = true;
    }

    if (!this.remProbe && !this.emProbe) {
      this.observer.clear();
      return;
    }
    if (probesChanged || !this.observer.active) {
      this.observer.clear();
      if (this.remProbe) this.observer.observe(this.remProbe);
      if (this.emProbe) this.observer.observe(this.emProbe);
    }
  }

  private teardown(): void {
    this.observer.clear();
    this.remProbe?.remove();
    this.remProbe = undefined;
    this.remSize = undefined;
    this.emProbe?.remove();
    this.emProbe = undefined;
    this.emSize = undefined;
    this.resizeView?.removeEventListener('resize', this.onViewportResize);
    this.resizeView = undefined;
  }
}

/** A bare CSS `<number>` with no unit — mirrors css-length.ts's `CSS_LENGTH_RE` numeric
 *  part. `matchMedia()`, unlike `resolveCssLength`, has no unitless default, so this is what the
 *  raw value must match before `arm()` appends `px` to it. */
const BARE_NUMBER_RE = new RegExp(`^${CSS_NUMBER_SOURCE}$`);

/** The grammar a raw value must satisfy to be a usable `'viewport'`-basis breakpoint: the same
 *  signed CSS `<number>` as `BARE_NUMBER_RE`, plus an optional `px`/`rem`/`em` unit — mirrors
 *  css-length.ts's `CSS_LENGTH_RE` subset accepted by this controller. This only decides whether `arm()` is worth calling
 *  `matchMedia()` at all; it is not consulted for the actual crossing comparison, which the
 *  browser owns under viewport basis. */
const VIEWPORT_LENGTH_RE = new RegExp(`^${CSS_NUMBER_SOURCE}(?:px|rem|em)?$`, 'i');

/** Resolves only the breakpoint vocabulary these controllers have always published. The shared
 * CSS-length resolver additionally supports percentages and viewport units for callers with an
 * explicit reference box, but accepting those here would silently mix viewport and measured-host
 * reference frames. */
function resolveBreakpointLength(
  raw: number | string | undefined,
  host: Element,
): number | undefined {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : undefined;
  if (typeof raw !== 'string' || !VIEWPORT_LENGTH_RE.test(raw.trim())) return undefined;
  return resolveCssLength(raw, { host });
}

/**
 * Owns the "is this component currently below its orientation breakpoint?"
 * question for `<lr-multi-split>` and `<lr-stepper>`, which expose an identically
 * named `orientationBreakpoint`/`orientationBreakpointBasis` contract.
 *
 * Under `'container'` basis the host measures itself (via its own
 * `ResizeObserver`) and passes that width to `isBelow()`. Under `'viewport'`
 * basis this controller holds a `MediaQueryList` and the passed width is
 * ignored — the case a self-measured threshold cannot express, e.g. two
 * siblings in a row that stacks via a pure-CSS `@media` rule.
 *
 * `resolved` and `active` answer different questions and must not be conflated. `resolved` is a
 * pixel number meaningful only under `'container'` basis, where this controller — not the browser
 * — owns the comparison. Under `'viewport'` basis the browser evaluates the `@media` rule itself,
 * so no single pixel value describes the crossing point (e.g. an `em`/`rem` length there resolves
 * against the browser's *initial* font size, not `resolveCssLength`'s live computed one); callers
 * must gate on `active` instead, which only asks whether the authored value is usable at all.
 *
 * Listener teardown rides on `hostDisconnected()`, so neither component
 * hand-writes it.
 *
 * @internal
 */
export class OrientationBreakpointController implements ReactiveController {
  private mediaQuery?: MediaQueryList;
  private mediaQueryListener?: (event: MediaQueryListEvent) => void;
  private belowViewport = false;
  private raw?: number | string;
  private basis: BreakpointBasis = 'container';

  constructor(
    private readonly host: ReactiveControllerHost & Element,
    /** Invoked only when a viewport-basis query actually flips. The host
     *  re-derives its effective axis and emits its own change event. */
    private readonly onViewportChange: () => void,
  ) {
    host.addController(this);
  }

  /** The breakpoint in pixels — meaningful only under `'container'` basis, where this controller
   *  itself owns the crossing comparison. Under `'viewport'` basis the browser's `matchMedia()`
   *  owns the comparison instead, so this number is not the one actually in effect there (see
   *  class doc); use `active`, not this, to test whether the feature is on.
   *  Deliberately re-resolved on every read rather than cached, so a `rem`
   *  breakpoint tracks the live root font size — caching would freeze the
   *  crossing width and defeat the point of accepting `rem`. */
  get resolved(): number | undefined {
    return resolveBreakpointLength(this.raw, this.host);
  }

  /** Whether the orientation-breakpoint feature is on at all, i.e. the authored value resolves to
   *  something usable under the current basis. Under `'container'` basis this is exactly
   *  `resolved !== undefined`. Under `'viewport'` basis `resolved` isn't meaningful (see class
   *  doc), so this instead checks that the raw value is a syntactically usable CSS length —
   *  the same grammar `arm()` hands to `matchMedia()`. */
  get active(): boolean {
    if (this.basis !== 'viewport') return this.resolved !== undefined;
    if (typeof this.raw === 'number') return Number.isFinite(this.raw);
    return typeof this.raw === 'string' && VIEWPORT_LENGTH_RE.test(this.raw.trim());
  }

  /** Whether the host needs a container-measuring `ResizeObserver` for the
   *  orientation feature. False under viewport basis, which arms nothing on
   *  the host, and false when the breakpoint doesn't resolve. */
  get containerObservationEnabled(): boolean {
    return this.basis === 'container' && this.resolved !== undefined;
  }

  /** Re-reads the host's authored configuration and (re-)arms. Idempotent —
   *  call it whenever `orientationBreakpoint` or the basis changes. A foreign basis from untyped
   *  code is `'container'`, so the comparison and the host's observation agree on it. */
  configure(raw: number | string | undefined, basis: BreakpointBasis): void {
    this.raw = raw;
    this.basis = basis === 'viewport' ? 'viewport' : 'container';
    this.arm();
  }

  /** Whether the effective axis should currently be the narrow one.
   *  `containerWidth` is consulted only under `'container'` basis. */
  isBelow(containerWidth: number): boolean {
    if (!this.active) return false;
    if (this.basis === 'viewport') return this.belowViewport;
    const breakpoint = this.resolved;
    return breakpoint !== undefined && containerWidth < breakpoint;
  }

  /** `hostDisconnected()` removes the `change` listener, so a viewport crossing that happens while
   *  the host is detached is never observed — and Lit schedules no update on a plain reconnect, so
   *  the hosts' `willUpdate()` re-derivation doesn't run either. Re-arming reads the live
   *  `matches` back, and comparing it against the pre-arm value announces exactly the crossing
   *  that was slept through.
   *
   *  The comparison is what makes this safe to do here: Lit connects controllers *before* the
   *  host's first update, when the basis is still the `'container'` default and no breakpoint has
   *  been configured. An unconditional announcement would reach the host's callback with
   *  `shouldEmit: true`, bypassing the `hasUpdated` guard both hosts use in `willUpdate()`
   *  precisely to suppress a spurious mount-time orientation-change event. With the diff, an
   *  unchanged (and therefore also an unconfigured) state stays silent. */
  hostConnected(): void {
    const before = this.belowViewport;
    this.arm();
    if (this.belowViewport !== before) this.onViewportChange();
  }

  hostDisconnected(): void {
    this.teardown();
  }

  private arm(): void {
    this.teardown();
    if (this.basis !== 'viewport' || !this.active) {
      this.belowViewport = false;
      return;
    }
    // Property updates may still complete after a host has been removed. Keep the last connected
    // state in that interval and let hostConnected() arm the latest authored value in its current
    // owner realm.
    if (!this.host.isConnected) return;
    const ownerWindow = this.host.ownerDocument.defaultView;
    if (!ownerWindow?.matchMedia) {
      this.belowViewport = false;
      return;
    }
    // The authored string goes to the browser verbatim. Inside a media query, `rem`/`em` resolve
    // against the browser's *initial* font size, ignoring any `html { font-size }` override —
    // unlike `resolveCssLength`, which reads the real computed size. That is exactly why viewport
    // basis matches a hand-authored `@media` rule using the same length, and exactly why its
    // crossing point can differ from container basis. A bare number/numeric-string — same
    // unitless form `resolveCssLength` accepts — becomes `<n>px`, the documented default unit,
    // since `matchMedia()` has no unitless default.
    const trimmed = typeof this.raw === 'number' ? `${this.raw}` : String(this.raw).trim();
    const length = BARE_NUMBER_RE.test(trimmed) ? `${trimmed}px` : trimmed;
    const mediaQuery = ownerWindow.matchMedia(`(max-width: ${length})`);
    const listener = (event: MediaQueryListEvent): void => {
      if (
        this.mediaQuery !== mediaQuery ||
        !this.host.isConnected ||
        this.host.ownerDocument.defaultView !== ownerWindow
      ) {
        return;
      }
      if (event.matches === this.belowViewport) return;
      this.belowViewport = event.matches;
      this.onViewportChange();
    };
    this.mediaQuery = mediaQuery;
    this.mediaQueryListener = listener;
    mediaQuery.addEventListener('change', listener);
    this.belowViewport = mediaQuery.matches;
  }

  private teardown(): void {
    if (this.mediaQuery && this.mediaQueryListener) {
      this.mediaQuery.removeEventListener('change', this.mediaQueryListener);
    }
    this.mediaQuery = undefined;
    this.mediaQueryListener = undefined;
  }
}

/** The collapsing pane's responsive band, widest first. Structurally identical to `<lr-multi-split>`'s
 *  own `LyraMultiSplitCollapseState`, which stays declared next to the property it types — this controller
 *  deliberately doesn't import from a component. */
export type CollapseBand = 'wide' | 'rail' | 'floating';

/** `<lr-multi-split>`'s documented `railBreakpoint` default, reapplied here because `resolveCssLength`
 *  reports an unparseable value as `undefined` rather than substituting anything. */
const DEFAULT_RAIL_PX = 640;
/** `<lr-multi-split>`'s documented `floatBreakpoint` default; same reasoning as above. */
const DEFAULT_FLOAT_PX = 400;

/**
 * Owns `<lr-multi-split>`'s two collapse thresholds — `railBreakpoint` and `floatBreakpoint` — and
 * classifies the current width into one of three bands.
 *
 * This is deliberately **not** a second instance of `OrientationBreakpointController`. That one
 * answers a single boolean against one threshold; collapse is a three-way classification against
 * two, and under `'viewport'` basis that means two `MediaQueryList`s whose `change` events can
 * arrive in either order across a fast resize. Both queries are therefore read together, live,
 * inside `classify()` — no band is ever assembled from one query's event plus the other's
 * remembered value, so an out-of-order pair cannot land the host on a band neither query supports.
 *
 * Two further differences from the orientation controller, both consequences of these breakpoints
 * having documented defaults rather than an off switch:
 *
 * - An unparseable length falls back to `640`/`400` instead of disabling the feature.
 * - The host's `ResizeObserver` is not droppable under `'viewport'` basis: `<lr-multi-split>` still reads
 *   its measured width for the container-basis orientation feature and for the `'auto'` release
 *   path, so this controller reports no `containerObservationEnabled` equivalent.
 *
 * The `railPx >= floatPx` invariant is enforced in **pixel** space under both bases: a `rem` rail
 * and a `px` float are resolved by `resolveCssLength` first and compared afterwards. Under
 * `'viewport'` basis that resolution follows container-query rules (live computed root font size)
 * while the query the browser actually evaluates follows media-query rules (initial font size), so
 * the two can disagree if an app overrides `html { font-size }` — the invariant is a sanity guard
 * against an inverted authored pair, not a promise about the exact crossing pixel.
 *
 * Listener teardown rides on `hostDisconnected()`, so the host doesn't hand-write it.
 *
 * @internal
 */
export class CollapseBreakpointController implements ReactiveController {
  private railQuery?: MediaQueryList;
  private floatQuery?: MediaQueryList;
  private mediaQueryListener?: () => void;
  private rawRail?: number | string;
  private rawFloat?: number | string;
  private basis: BreakpointBasis = 'container';
  /** The last band the armed queries produced — the diff `hostConnected()` compares against, and
   *  the guard that keeps two `change` events for one crossing from announcing it twice. Only
   *  meaningful under `'viewport'` basis; pinned to `'wide'` otherwise. */
  private band: CollapseBand = 'wide';

  constructor(
    private readonly host: ReactiveControllerHost & Element,
    /** Invoked only when the viewport-basis band actually changes. The host re-classifies and
     *  emits its own change event. */
    private readonly onViewportChange: () => void,
  ) {
    host.addController(this);
  }

  /** Re-reads the host's authored configuration and (re-)arms. Idempotent — call it whenever
   *  either breakpoint or the basis changes. */
  configure(rail: number | string | undefined, float: number | string | undefined, basis: BreakpointBasis): void {
    this.rawRail = rail;
    this.rawFloat = float;
    this.basis = basis;
    this.arm();
  }

  /** `floatBreakpoint` resolved to a finite, non-negative pixel width, falling back to the
   *  documented default. Re-resolved on every read so a `rem` length tracks the live root font
   *  size. */
  get floatPx(): number {
    return Math.max(0, resolveBreakpointLength(this.rawFloat, this.host) ?? DEFAULT_FLOAT_PX);
  }

  /** `railBreakpoint` resolved the same way, then held at or above `floatPx` — the class doc
   *  requires the rail band sit above the floating one, and an inverted pair would otherwise let
   *  `classify()` skip `'rail'` entirely while leaving a wide container reported as collapsed. */
  get railPx(): number {
    return Math.max(this.floatPx, this.railUnclampedPx);
  }

  /** Which band the collapsing pane belongs in right now. `containerWidth` is consulted only under
   *  `'container'` basis, where the comparison is strictly `<`; under `'viewport'` basis the
   *  browser owns it via `(max-width: …)`, which is inclusive (`<=`), so the two bases' crossing
   *  points differ by 1px — deliberate, so viewport basis lines up with a hand-authored `@media`
   *  rule using the same length. */
  classify(containerWidth: number): CollapseBand {
    if (this.viewportDriven) {
      // Both queries are read here, live and together — never one event's `matches` combined with
      // the other query's remembered value (see the class doc).
      if (this.floatQuery!.matches) return 'floating';
      if (this.railQuery!.matches) return 'rail';
      return 'wide';
    }
    // A detached viewport-driven host deliberately has no queries. Retain the last connected band
    // until hostConnected() can read the current owner window instead of accidentally falling back
    // to a container-width comparison while detached.
    if (this.basis === 'viewport') return this.band;
    if (containerWidth < this.floatPx) return 'floating';
    if (containerWidth < this.railPx) return 'rail';
    return 'wide';
  }

  /** Mirrors `OrientationBreakpointController.hostConnected()`: the `change` listeners are gone
   *  while detached and a plain reconnect schedules no Lit update, so re-arming and diffing the
   *  band is the only chance to notice a crossing that happened in between. The diff also keeps the
   *  very first connect — which Lit runs before the host's first update, before any `configure()` —
   *  silent, so no mount-time collapse event is invented. */
  hostConnected(): void {
    const before = this.band;
    this.arm();
    if (this.band !== before) this.onViewportChange();
  }

  hostDisconnected(): void {
    this.teardown();
  }

  /** `railBreakpoint` resolved and floored at 0, before the float-breakpoint invariant is applied
   *  — the raw side of the pixel-space comparison the class doc describes. */
  private get railUnclampedPx(): number {
    return Math.max(0, resolveBreakpointLength(this.rawRail, this.host) ?? DEFAULT_RAIL_PX);
  }

  /** Whether the live classification comes from `matchMedia` rather than a measured width. False
   *  whenever the queries aren't armed (container basis, or no `matchMedia` at all), which is what
   *  makes `classify()`'s non-null assertions safe. */
  private get viewportDriven(): boolean {
    return this.basis === 'viewport' && this.railQuery !== undefined && this.floatQuery !== undefined;
  }

  private arm(): void {
    this.teardown();
    if (this.basis !== 'viewport') {
      this.band = 'wide';
      return;
    }
    if (!this.host.isConnected) return;
    const ownerWindow = this.host.ownerDocument.defaultView;
    if (!ownerWindow?.matchMedia) {
      this.band = 'wide';
      return;
    }
    const floatLength = this.queryLength(this.rawFloat, DEFAULT_FLOAT_PX);
    // The `matchMedia`-side expression of `railPx`'s `Math.max`. Reusing the float query's own
    // text for an inverted pair (rather than `railPx` re-serialized to px) keeps the two queries
    // textually identical there, so they always agree and the `'rail'` band simply collapses away,
    // exactly as it does under container basis.
    const railLength = this.railUnclampedPx >= this.floatPx ? this.queryLength(this.rawRail, DEFAULT_RAIL_PX) : floatLength;
    const railQuery = ownerWindow.matchMedia(`(max-width: ${railLength})`);
    const floatQuery = ownerWindow.matchMedia(`(max-width: ${floatLength})`);
    const listener = (): void => {
      if (
        this.railQuery !== railQuery ||
        this.floatQuery !== floatQuery ||
        !this.host.isConnected ||
        this.host.ownerDocument.defaultView !== ownerWindow
      ) {
        return;
      }
      const next = this.classify(Number.POSITIVE_INFINITY);
      if (next === this.band) return;
      this.band = next;
      this.onViewportChange();
    };
    this.railQuery = railQuery;
    this.floatQuery = floatQuery;
    this.mediaQueryListener = listener;
    railQuery.addEventListener('change', listener);
    floatQuery.addEventListener('change', listener);
    this.band = this.classify(Number.POSITIVE_INFINITY);
  }

  /** Serializes one authored breakpoint for `matchMedia`. A parseable length goes to the browser
   *  verbatim, so `rem`/`em` get real media-query semantics (resolved against the *initial* font
   *  size, ignoring any `html { font-size }` override) and line up with a hand-authored `@media`
   *  rule — the whole point of viewport basis. A bare number/numeric string becomes `<n>px`, since
   *  `matchMedia()` has no unitless default. An unparseable value falls back to the documented
   *  default, and a negative one to `0px` (a valid query that simply never matches, matching the
   *  container-basis clamp). */
  private queryLength(raw: number | string | undefined, fallbackPx: number): string {
    const resolved = resolveBreakpointLength(raw, this.host);
    if (resolved === undefined) return `${fallbackPx}px`;
    if (resolved <= 0) return '0px';
    const trimmed = typeof raw === 'number' ? `${raw}` : String(raw).trim();
    return BARE_NUMBER_RE.test(trimmed) ? `${trimmed}px` : trimmed;
  }

  private teardown(): void {
    if (this.mediaQueryListener) {
      this.railQuery?.removeEventListener('change', this.mediaQueryListener);
      this.floatQuery?.removeEventListener('change', this.mediaQueryListener);
    }
    this.railQuery = undefined;
    this.floatQuery = undefined;
    this.mediaQueryListener = undefined;
  }
}
