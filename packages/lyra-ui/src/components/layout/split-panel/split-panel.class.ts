import { readPersistedState, writePersistedState } from '../../../internal/persisted-state.js';
import { html, type ComplexAttributeConverter, type PropertyValues, type TemplateResult } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { writeDefault } from '../../../internal/early-property-writes.js';
import { isRtl } from '../../../internal/rtl.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { finiteRange } from '../../../internal/numbers.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import {
  isRepeatedActivationKey,
  shouldIgnoreNavigationKey,
} from '../../../internal/key-guards.js';
import { SeparatorDragController, separatorArrowDirection, separatorCoordinate, separatorDelta } from '../../../internal/separator-drag.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';
import { styles } from './split-panel.styles.js';
import type { LyraSplitPanelSnapFunction } from './split-panel-snap.js';
import { blankNumberConverter, literalSetConverter, optionalLiteralSetConverter, optionalStringConverter } from '../../../internal/converters.js';
import { layoutAxisExtent } from '../../../internal/layout-scale.js';
import { OrientationBreakpointController, type BreakpointBasis } from '../../../internal/orientation-breakpoint.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { OwnedMutationObserver, OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_resizeDivider, LYRA_DEFAULT_resizeValuePercent } from '../../../internal/default-strings/layout.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const DEFAULT_POSITION = 50;
const DEFAULT_SNAP_THRESHOLD = 12;
const KEYBOARD_STEP_PERCENT = 1;
// String snap points are interaction configuration, not an unbounded data channel. The source
// prefix and accepted-token count are independent ceilings: malformed text is cheap to skip, and
// a dense valid string cannot make every pointer move allocate or resolve an arbitrary list.
const MAX_SNAP_SOURCE_CODE_UNITS = 16_384;
const MAX_SNAP_TOKENS = 256;
const POSITION_EPSILON = 0.000_1;

export type LyraSplitPanelOrientation = LyraOrientation;
export type LyraSplitPanelPrimary = 'start' | 'end';

export type { LyraSplitPanelSnapFunctionParams, LyraSplitPanelSnapFunction } from './split-panel-snap.js';
export { SNAP_NONE } from './split-panel-snap.js';

/** A proposed user-driven divider position, normalized after constraints and snapping. */
export interface LyraSplitPanelRepositionDetail {
  /** Position as a percentage from the selected primary pane's edge. */
  position: number;
  /** The same position in pixels from the selected primary pane's edge. */
  positionInPixels: number;
}

interface StoredSplitPosition {
  version: 1;
  primary: LyraSplitPanelPrimary | null;
  value: number;
}

function isStoredSplitPosition(record: unknown): record is StoredSplitPosition {
  if (typeof record !== 'object' || record === null) return false;
  const { version, primary, value } = record as Partial<StoredSplitPosition>;
  return version === 1 && (primary === null || primary === 'start' || primary === 'end') &&
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && (primary !== null || value <= 100);
}

const STACK_BREAKPOINT_BASIS = literalSetConverter<BreakpointBasis>(['container', 'viewport'], 'container');
const ORIENTATION = literalSetConverter<LyraSplitPanelOrientation>(['horizontal', 'vertical'], 'horizontal');
const PRIMARY = optionalLiteralSetConverter<LyraSplitPanelPrimary>(['start', 'end']);

/** `lr-split-panel-stack-change` detail: whether the panes are now stacked. */
export interface LyraSplitPanelStackChangeDetail {
  stacked: boolean;
}

const snapConverter: ComplexAttributeConverter<string | LyraSplitPanelSnapFunction | undefined> = {
  fromAttribute(value): string {
    return value ?? '';
  },
  toAttribute(value): string | null {
    return typeof value === 'string' && value !== '' ? value : null;
  },
};

export interface LyraSplitPanelEventMap {
  /** Cancelable proposal before each pointer or keyboard resize step. */
  'lr-resize-request': CustomEvent<LyraSplitPanelRepositionDetail>;
  /** Emitted after each accepted pointer or keyboard resize step. */
  'lr-resize': CustomEvent<LyraSplitPanelRepositionDetail>;
  /** Emitted when an accepted drag or keyboard step finishes. */
  'lr-resize-change': CustomEvent<LyraSplitPanelRepositionDetail>;
  'lr-reset': CustomEvent<LyraSplitPanelRepositionDetail>;
  /** Emitted whenever a pointer or keyboard interaction repositions the divider. */
  'lr-reposition': CustomEvent<null>;
  /** Emitted when `stackBreakpoint` stacks or unstacks the panes after the first render. */
  'lr-split-panel-stack-change': CustomEvent<LyraSplitPanelStackChangeDetail>;
}

interface DragState {
  pointerId: number;
  startCoordinate: number;
  startPrimaryPixels: number;
  bounds: { min: number; max: number };
  rtl: boolean;
  orientation: LyraSplitPanelOrientation;
  primary: LyraSplitPanelPrimary | undefined;
  size: number;
  /** Visual pixels per layout pixel along the drag axis when the gesture started. */
  scale: number;
  storageKey: string | undefined;
  /** The position of the last accepted move, while it is the one to settle. */
  accepted?: LyraSplitPanelRepositionDetail | undefined;
}

interface DividerSourceSnapshot {
  inert: string | null;
  appliedInert: string | null;
}

interface NormalizedSnapToken {
  readonly repeated: boolean;
  readonly value: number;
  readonly unit: 'px' | '%';
}

interface SnapLengthScan {
  readonly end: number;
  readonly recognized: boolean;
  readonly token?: Omit<NormalizedSnapToken, 'repeated'>;
}

function isAsciiDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

function matchesAsciiToken(source: string, index: number, token: string): boolean {
  if (index + token.length > source.length) return false;
  for (let offset = 0; offset < token.length; offset += 1) {
    const sourceCode = source.charCodeAt(index + offset);
    const foldedSourceCode = sourceCode >= 65 && sourceCode <= 90 ? sourceCode + 32 : sourceCode;
    if (foldedSourceCode !== token.charCodeAt(offset)) return false;
  }
  return true;
}

function isSnapWhitespace(code: number): boolean {
  return code >= 9 && code <= 13 || code === 32 || code === 160 || code === 5_760 ||
    code >= 8_192 && code <= 8_202 || code === 8_232 || code === 8_233 || code === 8_239 ||
    code === 8_287 || code === 12_288 || code === 65_279;
}

function skipSnapWhitespace(source: string, start: number): number {
  let cursor = start;
  while (cursor < source.length && isSnapWhitespace(source.charCodeAt(cursor))) cursor += 1;
  return cursor;
}

/** Scans one decimal px/% length. A failed numeric run returns its furthest consumed index so the
 * caller never retries each suffix of a grammar-looking malformed token. */
function scanSnapLength(source: string, start: number): SnapLengthScan {
  // Read a minus sign with its length so recovery cannot reinterpret a negative as positive.
  let cursor = source.charCodeAt(start) === 45 ? start + 1 : start;
  if (isAsciiDigit(source.charCodeAt(cursor))) {
    while (isAsciiDigit(source.charCodeAt(cursor))) cursor += 1;
    if (source.charCodeAt(cursor) === 46 && isAsciiDigit(source.charCodeAt(cursor + 1))) {
      cursor += 2;
      while (isAsciiDigit(source.charCodeAt(cursor))) cursor += 1;
    }
  } else if (source.charCodeAt(cursor) === 46 && isAsciiDigit(source.charCodeAt(cursor + 1))) {
    cursor += 2;
    while (isAsciiDigit(source.charCodeAt(cursor))) cursor += 1;
  } else {
    return { end: start + 1, recognized: false };
  }

  const numberEnd = cursor;
  let unit: 'px' | '%' | undefined;
  if (source.charCodeAt(cursor) === 37) {
    unit = '%';
    cursor += 1;
  } else if (matchesAsciiToken(source, cursor, 'px')) {
    unit = 'px';
    cursor += 2;
  }
  if (unit === undefined) return { end: Math.max(start + 1, numberEnd), recognized: false };

  const numericValue = Number(source.slice(start, numberEnd));
  return {
    end: cursor,
    recognized: true,
    token: Number.isFinite(numericValue) && numericValue >= 0 ? Object.freeze({ value: numericValue, unit }) : undefined,
  };
}

function normalizeSnapTokens(value: string): readonly NormalizedSnapToken[] {
  const source = value.slice(0, MAX_SNAP_SOURCE_CODE_UNITS);
  const tokens: NormalizedSnapToken[] = [];
  let index = 0;
  while (index < source.length && tokens.length < MAX_SNAP_TOKENS) {
    if (matchesAsciiToken(source, index, 'repeat(')) {
      const innerStart = skipSnapWhitespace(source, index + 7);
      const scanned = scanSnapLength(source, innerStart);
      if (scanned.recognized) {
        const close = skipSnapWhitespace(source, scanned.end);
        if (source.charCodeAt(close) === 41) {
          if (scanned.token) tokens.push(Object.freeze({ repeated: true, ...scanned.token }));
          index = close + 1;
          continue;
        }
        // A malformed repeat wrapper still contains the plain length the previous loose grammar
        // accepted, but it is normalized once rather than reparsed on every pointer move.
        if (scanned.token) tokens.push(Object.freeze({ repeated: false, ...scanned.token }));
      }
      index = Math.max(index + 7, scanned.end);
      continue;
    }

    const scanned = scanSnapLength(source, index);
    if (scanned.recognized && scanned.token) {
      tokens.push(Object.freeze({ repeated: false, ...scanned.token }));
    }
    index = Math.max(index + 1, scanned.end);
  }
  return Object.freeze(tokens);
}

function nearlyEqual(left: number | undefined, right: number | undefined): boolean {
  if (left === right) return true;
  if (left == null || right == null) return false;
  return Math.abs(left - right) <= POSITION_EPSILON;
}

/**
 * `<lr-split-panel>` — an accessible, draggable two-pane layout.
 *
 * `position` and `positionInPixels` are measured from the selected `primary`
 * panel's edge. Without a primary panel, `start` is the reference and its
 * percentage is preserved when the component resizes. Selecting `start` or
 * `end` instead preserves that panel's pixel size.
 *
 * An opt-in `stackBreakpoint` (unset by default) stacks the panes in block flow whenever the
 * component's own inline size is below it, the same `<x>Breakpoint`/`<x>BreakpointBasis` contract
 * as `<lr-multi-split>`'s `orientationBreakpoint`. Stacked panes take their natural block size, the
 * host's block size follows them, and the divider is removed from layout, the tab order and the
 * accessibility tree, so pointer and keyboard resizing stop. The read-only `stacked` property, the
 * `stacked` host attribute and `:state(stacked)` report the layout; `lr-split-panel-stack-change`
 * announces each crossing after the first render. `position` is kept while stacked (an assignment
 * meanwhile applies when the panes split again).
 *
 * @customElement lr-split-panel
 * @slot start - Content in the logical start pane.
 * @slot end - Content in the logical end pane.
 * @slot divider - Optional decorative content rendered inside the draggable divider. Assigned
 *   content is inert, so the separator remains the sole resize control.
 * @event lr-resize-request - Cancelable snapped and constrained position proposal on each pointer
 *   or keyboard step. Both detail values measure from the selected primary edge and match accepted
 *   public readback. Call `preventDefault()` to keep `position` unchanged. Not fired when a consumer
 *   sets `position` or `positionInPixels` directly. `detail: LyraSplitPanelRepositionDetail`.
 * @event lr-resize - Accepted pointer or keyboard resize step with the same position detail.
 * @event lr-resize-change - Accepted position when a drag ends, a keyboard step commits, or the divider resets.
 * @event lr-reset - The divider returned to its configured default after an accepted reset gesture. Detail contains position and positionInPixels.
 * @event lr-reposition - Non-cancelable post-commit notification after a pointer or keyboard
 *   interaction moves the divider. Not fired when a consumer sets `position` or
 *   `positionInPixels` directly.
 * @event lr-split-panel-stack-change - `detail: { stacked }`, fired when `stackBreakpoint` stacks or
 *   unstacks the panes after the first render. The initial layout is read from `stacked`.
 * @cssstate stacked - The panes are stacked below `stackBreakpoint`.
 * @csspart base - The component's layout wrapper.
 * @csspart panel - Shared part on both pane wrappers.
 * @csspart start - The logical start pane.
 * @csspart end - The logical end pane.
 * @csspart divider - The draggable separator. Its numeric ARIA range remains percentages while
 *   `aria-valuetext` reports the measured current percentage through the effective locale.
 * @cssprop [--divider-width=4px] - Visible divider thickness.
 * @cssprop [--divider-hit-area=12px] - Requested divider hit area, subject to the divider's minimum.
 * @cssprop [--min=0] - Minimum size of the primary pane, or the start pane when `primary` is unset.
 * @cssprop [--max=100%] - Maximum size of the primary pane, or the start pane when `primary` is unset.
 * @cssprop [--lr-split-panel-divider-width=var(--divider-width)] - Lyra-prefixed divider-width alias.
 * @cssprop [--lr-split-panel-divider-hit-area=var(--divider-hit-area)] - Lyra-prefixed hit-area alias.
 * @cssprop [--lr-split-panel-divider-min-hit-area=var(--lr-icon-button-size)] - Minimum interactive
 *   divider size in either orientation. Scope a smaller minimum to fine-pointer layouts with
 *   controls close to the divider. Set the requested hit area separately when needed.
 * @cssprop [--lr-split-panel-divider-color=var(--lr-color-border)] - Resting divider background.
 * @cssprop [--lr-split-panel-panel-overflow=auto] - `overflow` of both panes. `auto` keeps each
 *   pane its own scroll container; `visible` lets content (popups, shadows) spill past the pane.
 * @cssprop [--lr-split-panel-min=var(--min)] - Lyra-prefixed minimum-size alias.
 * @cssprop [--lr-split-panel-max=var(--max)] - Lyra-prefixed maximum-size alias.
 * @cssprop [--lr-split-panel-divider-hover-color=var(--lr-color-brand)] - Background of `divider`
 *   on hover/keyboard focus, independent of any other component's own hover token that happens to
 *   default to the same shared brand color.
 * @cssprop [--lr-split-panel-divider-active-color=color-mix(in oklab, var(--lr-split-panel-divider-hover-color, var(--lr-color-brand)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] -
 *   Background of `divider` while being dragged.
 * @status stable
 * @since 8.0.0
 */
export class LyraSplitPanel extends LyraElement<LyraSplitPanelEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    resizeDivider: LYRA_DEFAULT_resizeDivider,
    resizeValuePercent: LYRA_DEFAULT_resizeValuePercent,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** `stacked` is reflected output, not input. */
  protected static readonly knownUnobservedAttributes: readonly string[] = ['stacked'];

  private readonly stackInternals = attachInternalsSafely(this);
  private _stacked = false;
  /** Resolves `stackBreakpoint` under its basis and owns the viewport `MediaQueryList`. */
  private readonly stackBreakpoints = new OrientationBreakpointController(this, () => this.syncStacked(true));
  /** A crossing measured inside a resize callback restacks on the next frame: changing the layout
   *  inside the callback would resize the observed box again before delivery completes. */
  private readonly stackFrame = new OwnedFrame(this);

  private _startPosition = DEFAULT_POSITION;
  private _orientation: LyraSplitPanelOrientation = 'horizontal';
  private _primary?: LyraSplitPanelPrimary;
  private _snapThreshold = DEFAULT_SNAP_THRESHOLD;
  private availableSize = 0;
  /** Visual pixels per layout pixel along the split axis, from the latest base measurement: an
   *  ancestor `transform: scale()` or `zoom` makes visual rects and pointer coordinates disagree
   *  with the layout pixels `positionInPixels`, snap points and the constraints are expressed in. */
  private axisScale = 1;
  /** Bumped on every disconnect and adoption, so a reconnect task queued earlier never runs. */
  private lifecycleGeneration = 0;
  /** The attribute whose change is being applied to `orientation`, if any. */
  private orientationAttributeSource: 'orientation' | 'vertical' | null = null;
  /** Whether script wrote `orientation`/`vertical` directly, which the first connection's
   *  markup tie-break must never undo. */
  private orientationWrittenByProperty = false;
  private initialUpdate = true;
  private explicitlyPositioned = false;
  private measuredConstraintBounds = { min: 0, max: 0 };
  private readonly resizeWriteGuard = new VetoWriteGuard();
  private resizeRequestSequence = 0;
  private pendingPositionInPixels?: number;
  private preservedPrimaryPixels?: number;
  /** True while the measurement path writes the reflected `position` attribute itself. */
  private reflectingPosition = false;
  private readonly sizeObserver = new OwnedResizeObserver(this, () => {
    this.scheduleStackSync();
    // Written inside the delivery: a deferred write would paint one frame at the old proportion.
    this.measureAndSynchronize(false);
  });
  private resizeView?: Window;
  private drag?: DragState;
  private readonly dragController = new SeparatorDragController(
    this,
    (event) => this.onPointerMove(event),
    (event) => this.onPointerEnd(event),
  );
  private readonly dividerSourceSnapshots = new Map<Element, DividerSourceSnapshot>();
  private readonly dividerSourceObserver = new OwnedMutationObserver(this, (records) => {
    if (records.some((record) => this.dividerSourceSnapshots.has(record.target as Element))) {
      this.syncDividerSources();
    }
  });
  /** The divider sources the observer currently watches, so an unchanged set is not re-armed. */
  private readonly observedDividerSources = new Set<Element>();
  private normalizedSnapSource?: string;
  private cachedNormalizedSnapTokens: readonly NormalizedSnapToken[] = Object.freeze([]);

  private readonly cachedElements = new Map<string, Element>();

  private queryElement<T extends Element>(selector: string): T | undefined {
    const cached = this.cachedElements.get(selector);
    // A server-rendered root that cannot be hydrated is rendered again with new elements.
    if (cached && this.renderRoot.contains(cached)) return cached as T;
    const found = this.renderRoot?.querySelector<T>(selector) ?? undefined;
    if (found) this.cachedElements.set(selector, found);
    return found;
  }

  private get baseElement(): HTMLElement | undefined {
    return this.queryElement('[part~="base"]');
  }

  private get dividerElement(): HTMLElement | undefined {
    return this.queryElement('[part~="divider"]');
  }

  private get dividerSlot(): HTMLSlotElement | undefined {
    return this.queryElement('slot[name="divider"]');
  }

  private get minProbe(): HTMLElement | undefined {
    return this.queryElement('.constraint-min');
  }

  private get maxProbe(): HTMLElement | undefined {
    return this.queryElement('.constraint-max');
  }

  /** Divider position as a percentage from the primary panel's edge.
   * @default 50 */
  @property({ converter: blankNumberConverter(DEFAULT_POSITION), reflect: true })
  get position(): number {
    const start = finiteRange(this._startPosition, DEFAULT_POSITION, 0, 100);
    return this.primary === 'end' ? 100 - start : start;
  }
  set position(value: number) {
    this.explicitlyPositioned = true;
    markVetoGuardWrite(this.resizeWriteGuard);
    const oldPosition = this.position;
    const oldPixels = this.positionInPixels;
    const next = finiteRange(value, DEFAULT_POSITION, 0, 100);
    this.pendingPositionInPixels = undefined;
    const layoutSize = this.measuredLayoutSize();

    if (layoutSize > 0) {
      this.availableSize = layoutSize;
      this.applyPrimaryPixels((next / 100) * layoutSize, false, oldPosition, oldPixels);
      return;
    }

    this._startPosition = this.primary === 'end' ? 100 - next : next;
    this.preservedPrimaryPixels = undefined;
    this.requestSynchronizedUpdate(oldPosition, oldPixels);
  }

  /**
   * Divider position in pixels from the primary panel's edge.
   * @default 0
   */
  @property({ converter: blankNumberConverter(undefined), attribute: 'position-in-pixels' })
  get positionInPixels(): number {
    if (this.pendingPositionInPixels != null) return this.pendingPositionInPixels;
    if (this.availableSize <= 0) return 0;
    return (this.position / 100) * this.availableSize;
  }
  set positionInPixels(value: number | undefined | null) {
    // Before the first measurement there is no pixel position to fall back on, so an unusable write
    // is ignored rather than collapsing the primary pane to 0px once the split is measured.
    if (value != null && !Number.isFinite(value) && this.pendingPositionInPixels == null && this.availableSize <= 0) {
      return;
    }
    this.explicitlyPositioned = true;
    markVetoGuardWrite(this.resizeWriteGuard);
    const oldPosition = this.position;
    const oldPixels = this.positionInPixels;

    if (value == null) {
      this.pendingPositionInPixels = undefined;
      this.preservedPrimaryPixels = this.availableSize > 0 ? this.positionInPixels : undefined;
      this.requestSynchronizedUpdate(oldPosition, oldPixels);
      return;
    }

    const layoutSize = this.measuredLayoutSize();
    const next = finiteRange(value, oldPixels, 0, layoutSize > 0 ? layoutSize : Number.MAX_VALUE);
    if (layoutSize > 0) {
      this.availableSize = layoutSize;
      this.applyPrimaryPixels(next, false, oldPosition, oldPixels);
      return;
    }

    this.pendingPositionInPixels = next;
    this.preservedPrimaryPixels = next;
    this.requestSynchronizedUpdate(oldPosition, oldPixels);
  }

  /** Layout axis. Horizontal places panes at logical start and end. An unsupported attribute
   * value or property write falls back to `horizontal` and the reflected attribute is repaired.
   * @default 'horizontal' */
  @property({ reflect: true, converter: ORIENTATION })
  get orientation(): LyraSplitPanelOrientation {
    return this._orientation;
  }
  set orientation(value: LyraSplitPanelOrientation) {
    const source = this.orientationAttributeSource;
    if (source === null) this.orientationWrittenByProperty = true;
    // The `vertical` attribute must not overwrite an authored `orientation` attribute: that one
    // wins the markup tie-break on connection, and Lit reflects the settled value after render.
    const next = source === 'vertical'
      ? ORIENTATION.normalize(value)
      : ORIENTATION.normalizeReflected(this, 'orientation', value);
    if (next === this._orientation) return;
    const old = this._orientation;
    const oldVertical = this.vertical;
    this._orientation = next;
    this.requestUpdate('orientation', old);
    this.requestUpdate('vertical', oldVertical);
  }

  /** Boolean compatibility alias for `orientation="vertical"`.
   * @default false */
  @property({ type: Boolean, reflect: true })
  get vertical(): boolean {
    return this.orientation === 'vertical';
  }
  set vertical(value: boolean) {
    this.orientation = value ? 'vertical' : 'horizontal';
  }

  /** Persist committed user resizes under this key and restore them on a new mount.
   * An explicit position or pixel binding wins over saved state. */
  @property({ attribute: 'storage-key', converter: optionalStringConverter }) storageKey?: string;

  /** Initial percentage when neither an explicit nor a saved position exists. Supplying a
   * finite percentage also enables a double-click or Enter reset on the divider. */
  @property({ attribute: 'default-position', converter: blankNumberConverter(undefined) }) defaultPosition?: number;

  /** Prevents pointer and keyboard repositioning. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Pane whose pixel size remains fixed while the host resizes. Reflected; an unsupported value
   *  behaves as unset and removes the attribute. */
  @property({ reflect: true, converter: PRIMARY })
  get primary(): LyraSplitPanelPrimary | undefined {
    return this._primary;
  }
  set primary(value: LyraSplitPanelPrimary | undefined | null) {
    const next = PRIMARY.normalizeReflected(this, 'primary', value);
    if (next === this._primary) return;
    this.stopDragging();
    const oldPrimary = this._primary;
    const oldPosition = this.position;
    const oldPixels = this.positionInPixels;
    const layoutSize = this.measuredLayoutSize();
    const referencePixels =
      layoutSize > 0 && !oldPrimary ? (oldPosition / 100) * layoutSize : oldPixels;
    this._primary = next;
    // `position` is public state measured from whichever edge `primary` selects. Switching that
    // reference must not silently rewrite the assigned number; instead, move the physical divider
    // so the same percentage/pixel value is now measured from the newly selected edge. This also
    // makes declarative attributes order-independent (`position="25" primary="end"` and the
    // reversed spelling both place the divider 25% from the end).
    if (layoutSize > 0) {
      this.availableSize = layoutSize;
      this.applyPrimaryPixels(referencePixels, false, oldPosition, oldPixels);
    } else {
      this._startPosition = next === 'end' ? 100 - oldPosition : oldPosition;
      // Before the first measurement there are no pixels to preserve, only the percentage.
      this.preservedPrimaryPixels = this.pendingPositionInPixels ?? (this.availableSize > 0 ? oldPixels : undefined);
    }
    this.requestUpdate('primary', oldPrimary);
  }

  private _snap: string | LyraSplitPanelSnapFunction = '';
  /** Space-separated pixel/percent snap points, `repeat(...)`, or a snap callback. String
   * preprocessing reads at most 16,384 UTF-16 code units and retains at most 256 finite valid
   * tokens, caching their numeric value/unit projection until the source changes. Assigning the Web Awesome `undefined`
   * spelling restores the inert empty-string read default. */
  @property({ reflect: true, converter: snapConverter })
  get snap(): string | LyraSplitPanelSnapFunction {
    return this._snap;
  }
  set snap(value: string | LyraSplitPanelSnapFunction | undefined) {
    const old = this._snap;
    this._snap = value ?? '';
    this.requestUpdate('snap', old);
  }

  /** Maximum distance in pixels at which string snap points take effect.
   * @default 12 */
  @property({ converter: blankNumberConverter(DEFAULT_SNAP_THRESHOLD), attribute: 'snap-threshold' })
  get snapThreshold(): number {
    return this._snapThreshold;
  }
  set snapThreshold(value: number) {
    const old = this._snapThreshold;
    this._snapThreshold = finiteRange(value, DEFAULT_SNAP_THRESHOLD, 0, Number.MAX_VALUE);
    this.requestUpdate('snapThreshold', old);
  }

  /** Opt-in inline-size breakpoint below which the panes stack. Unset by default, which turns the
   *  stacked mode off entirely. Accepts a bare pixel number (`768`) or a `px`/`rem`/`em` length
   *  (`stack-breakpoint="48rem"`). Under the default `container` basis the component's own inline
   *  size is compared strictly `<`, `rem` resolving against the document root's font size like a
   *  container query and `em` against this element's; anything else (`''`, `%`, `vw`, `calc()`,
   *  garbage) behaves as unset. */
  @property({ attribute: 'stack-breakpoint', converter: optionalStringConverter }) stackBreakpoint?: number | string;

  private _stackBreakpointBasis: BreakpointBasis = 'container';
  /** Which box `stackBreakpoint` measures: `'container'` (the default) observes this component's
   *  own inline size; `'viewport'` evaluates `matchMedia('(max-width: <breakpoint>)')`, which is
   *  inclusive, so it flips together with a sibling `@media` rule using the same length. Any other
   *  attribute value or property write behaves as `'container'`. */
  @property({ attribute: 'stack-breakpoint-basis', converter: STACK_BREAKPOINT_BASIS })
  get stackBreakpointBasis(): BreakpointBasis {
    return this._stackBreakpointBasis;
  }
  set stackBreakpointBasis(value: BreakpointBasis) {
    const old = this._stackBreakpointBasis;
    this._stackBreakpointBasis = STACK_BREAKPOINT_BASIS.normalize(value);
    this.requestUpdate('stackBreakpointBasis', old);
  }

  /** Whether the panes are currently stacked below `stackBreakpoint`. Read-only, reflected as the
   *  `stacked` host attribute and `:state(stacked)`; always `false` while `stackBreakpoint` is unset. */
  get stacked(): boolean {
    return this._stacked;
  }

  private get effectiveOrientation(): LyraSplitPanelOrientation {
    return this.orientation;
  }

  private measuredLayoutSize(): number {
    // A stacked base no longer has a split axis; assignments stay pending until it splits again.
    return this.isConnected && !this._stacked ? this.baseAxisSize() : 0;
  }

  /** The inline size the stack breakpoint compares, or 0 while unmeasurable (detached, hidden). */
  private stackInlineSize(): number {
    const size = this.baseElement?.clientWidth || this.clientWidth;
    return Number.isFinite(size) && size > 0 ? size : 0;
  }

  private nextStacked(): boolean {
    if (!this.stackBreakpoints.active) return false;
    if (this.stackBreakpointBasis === 'viewport') return this.stackBreakpoints.isBelow(0);
    const size = this.stackInlineSize();
    // An unmeasurable (hidden or detached) host keeps its last layout instead of collapsing.
    return size > 0 ? this.stackBreakpoints.isBelow(size) : this._stacked;
  }

  /** Re-derives `stacked`; `announce` is false only for the initial layout. */
  private syncStacked(announce: boolean): void {
    const next = this.nextStacked();
    if (next === this._stacked) return;
    const old = this._stacked;
    // Stacking takes the divider out of layout and the tab order; a keyboard user on it moves into
    // the panes instead of being stranded on the document body.
    const dividerHadFocus = next && this.dividerElement != null && this.shadowRoot?.activeElement === this.dividerElement;
    this._stacked = next;
    this.toggleAttribute('stacked', next);
    setCustomState(this.stackInternals, 'stacked', next);
    if (next) this.stopDragging();
    this.requestUpdate('stacked', old);
    if (dividerHadFocus) {
      void this.updateComplete.then(() => {
        // Only while the stacked layout that removed the divider still holds.
        if (this.isConnected && this._stacked) restoreComposedFocus(this, true);
      });
    }
    if (announce) this.emit('lr-split-panel-stack-change', { stacked: next });
  }

  private scheduleStackSync(): void {
    if (this.nextStacked() !== this._stacked) this.stackFrame.schedule(() => this.syncStacked(true));
    else this.stackFrame.cancel();
  }

  private readonly seedStackedNow = (): void => {
    this.syncStacked(false);
  };

  override connectedCallback(): void {
    const authoredOrientation = this.getAttribute('orientation');
    super.connectedCallback();
    // The canonical string form wins when both APIs appear in initial markup, independent of the
    // browser's custom-element attribute-upgrade order. Only markup is tie-broken: a property
    // write, and any reconnect after the first render, keep the current value.
    if (!this.hasUpdated && !this.orientationWrittenByProperty && authoredOrientation !== null) {
      this.orientationAttributeSource = 'orientation';
      try {
        writeDefault(this, () => { this.orientation = ORIENTATION.normalize(authoredOrientation); });
      } finally {
        this.orientationAttributeSource = null;
      }
    }
    if (this.hasUpdated) {
      const generation = this.lifecycleGeneration;
      const ownerDocument = this.ownerDocument;
      const view = ownerDocument.defaultView;
      if (!view) return;
      view.queueMicrotask(() => {
        if (generation !== this.lifecycleGeneration || !this.isConnected || this.ownerDocument !== ownerDocument) return;
        this.syncDividerSources();
        this.observeSize();
        // The new allocation may cross the stack breakpoint, and a platform without
        // ResizeObserver delivers no initial observation to re-evaluate it.
        this.syncStacked(true);
        this.measureAndSynchronize(false);
      });
    }
  }

  override disconnectedCallback(): void {
    this.lifecycleGeneration += 1;
    this.stopDragging();
    this.resetDividerSourceObserver();
    this.restoreDividerSources();
    this.sizeObserver.clear();
    this.stackFrame.cancel();
    this.resizeView?.removeEventListener('resize', this.onWindowResize);
    this.resizeView = undefined;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    // A reconnect task or a stacking frame queued in the previous document never runs here; the
    // next connection re-arms observation in the new owner realm.
    this.lifecycleGeneration += 1;
    this.stopDragging();
    this.stackFrame.cancel();
    this.sizeObserver.clear();
    this.resizeView?.removeEventListener('resize', this.onWindowResize);
    this.resizeView = undefined;
  }

  override attributeChangedCallback(name: string, oldValue: string | null, value: string | null): void {
    if (name === 'position' && this.reflectingPosition) return;
    const previous = this.orientationAttributeSource;
    if (name === 'orientation' || name === 'vertical') this.orientationAttributeSource = name;
    try {
      super.attributeChangedCallback(name, oldValue, value);
    } finally {
      this.orientationAttributeSource = previous;
    }
  }

  private get storageFullKey(): string | undefined {
    return this.storageKey ? `lr-split-panel:${this.storageKey}:position` : undefined;
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (changed.has('stackBreakpoint') || changed.has('stackBreakpointBasis')) {
      this.stackBreakpoints.configure(this.stackBreakpoint, this.stackBreakpointBasis);
      // The first layout is seeded before the first render (after it when hydrating) and never
      // announced; later configuration changes are real crossings.
      if (this.hasUpdated) this.syncStacked(true);
      else if (this.isConnected) this.seedFirstRenderState(this.seedStackedNow);
    }
    if (!this.hasUpdated && !this.explicitlyPositioned) {
      this.applyDefaultPosition();
      // Storage is browser-only: a hydrating first render reproduces the server's default, then
      // the saved position applies on the next update.
      this.seedFirstRenderState(this.restorePersistedPosition);
    }
  }

  /** Seeds the first render from `defaultPosition`, which a server render resolves identically.
   *  Kept separate from an authored position so the uncontrolled default never counts as one. */
  private applyDefaultPosition(): void {
    if (this.defaultPosition == null || !Number.isFinite(this.defaultPosition)) return;
    const percent = finiteRange(this.defaultPosition, DEFAULT_POSITION, 0, 100);
    this._startPosition = this.primary === 'end' ? 100 - percent : percent;
  }

  /** Restores a persisted position unless an explicit one arrived first. */
  private readonly restorePersistedPosition = (): void => {
    if (this.explicitlyPositioned) return;
    const saved = readPersistedState(this.storageFullKey, isStoredSplitPosition, this);
    if (!saved || saved.primary !== (this.primary ?? null)) return;
    if (saved.primary) this.positionInPixels = saved.value;
    else this.position = saved.value;
  };

  override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.syncDividerSources();
    this.measureAndSynchronize(true);
    this.observeSize();
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (changed.has('disabled') && this.disabled) this.stopDragging();
    if (!this.initialUpdate && (changed.has('orientation') || changed.has('vertical') || changed.has('stacked'))) {
      this.stopDragging();
      this.measureAndSynchronize(false);
    } else if (!this.initialUpdate) {
      // Measurement can change the DOM without changing Lit's last committed values.
      this.synchronizeMeasuredDom();
    }
    this.initialUpdate = false;
  }

  private requestSynchronizedUpdate(oldPosition: number, oldPixels: number | undefined): void {
    if (!nearlyEqual(oldPosition, this.position)) this.requestUpdate('position', oldPosition);
    if (!nearlyEqual(oldPixels, this.positionInPixels)) {
      this.requestUpdate('positionInPixels', oldPixels);
    }
  }

  /** The base's layout size along the split axis. One rect read also refreshes `axisScale`. */
  private baseAxisSize(): number {
    const base = this.baseElement;
    if (!base) return 0;
    const { size, scale } = layoutAxisExtent(base, this.effectiveOrientation === 'vertical' ? 'height' : 'width');
    this.axisScale = scale;
    return finiteRange(size, 0, 0, Number.MAX_VALUE);
  }

  /** An ancestor transform can change after the last measurement without resizing the base, so no
   *  observer reports it. An interaction re-reads the scale before converting visual pixels. */
  private refreshAxisScale(): void {
    this.baseAxisSize();
  }

  /** A constraint probe's size, converted to layout pixels by the base's last measured scale. */
  private axisSize(element: Element | undefined): number {
    if (!element) return 0;
    const rect = element.getBoundingClientRect();
    const measured = (this.effectiveOrientation === 'vertical' ? rect.height : rect.width) / this.axisScale;
    return finiteRange(measured, 0, 0, Number.MAX_VALUE);
  }

  private constraintBounds(size = this.availableSize): { min: number; max: number } {
    const min = finiteRange(this.axisSize(this.minProbe), 0, 0, size);
    // Zero is a valid authored maximum (`--max: 0` collapses the controlled pane), so only a
    // genuinely absent probe falls back to the full axis size.
    const rawMax = this.maxProbe ? this.axisSize(this.maxProbe) : size;
    const max = finiteRange(rawMax, size, min, size);
    return { min, max };
  }

  /** Resolves a user or property-supplied position without mutating public
   *  state. The interaction request event needs this finalized (snapped and
   *  constrained) value before any assignment occurs. */
  private resolvePrimaryPixels(
    requestedPixels: number,
    useSnap: boolean,
    fallbackPixels: number | undefined,
    bounds = this.constraintBounds(),
  ): number {
    const size = this.availableSize;
    const proposed = finiteRange(
      requestedPixels,
      fallbackPixels ?? (DEFAULT_POSITION / 100) * size,
      0,
      size,
    );
    const snapped = useSnap ? this.applySnap(proposed, size) : proposed;
    const { min, max } = bounds;
    return finiteRange(snapped, proposed, min, max);
  }

  private applyPrimaryPixels(
    requestedPixels: number,
    useSnap: boolean,
    oldPosition = this.position,
    oldPixels = this.positionInPixels,
    scheduleUpdate = true,
    resolvedPrimaryPixels?: number,
  ): boolean {
    const size = this.availableSize;
    if (size <= 0) {
      this.pendingPositionInPixels = finiteRange(requestedPixels, 0, 0, Number.MAX_VALUE);
      this.preservedPrimaryPixels = this.pendingPositionInPixels;
      if (scheduleUpdate) this.requestSynchronizedUpdate(oldPosition, oldPixels);
      return false;
    }

    const primaryPixels =
      resolvedPrimaryPixels ?? this.resolvePrimaryPixels(requestedPixels, useSnap, oldPixels);
    const primaryPercent = (primaryPixels / size) * 100;
    this._startPosition = this.primary === 'end' ? 100 - primaryPercent : primaryPercent;
    this.pendingPositionInPixels = undefined;
    this.preservedPrimaryPixels = primaryPixels;
    if (scheduleUpdate) this.requestSynchronizedUpdate(oldPosition, oldPixels);
    return (
      !nearlyEqual(oldPosition, this.position) || !nearlyEqual(oldPixels, this.positionInPixels)
    );
  }

  /** Proposes a user-driven position before committing it. Direct
   *  property assignments deliberately continue through applyPrimaryPixels()
   *  without either interaction event. */
  private requestReposition(
    requestedPixels: number,
    useSnap: boolean,
    bounds = this.constraintBounds(),
  ): boolean {
    if (this.availableSize <= 0) return false;
    const oldPosition = this.position;
    const oldPixels = this.positionInPixels;
    const primaryPixels = this.resolvePrimaryPixels(requestedPixels, useSnap, oldPixels, bounds);
    const position = (primaryPixels / this.availableSize) * 100;
    if (nearlyEqual(oldPosition, position) && nearlyEqual(oldPixels, primaryPixels)) return false;

    const detail = Object.freeze({ position, positionInPixels: primaryPixels });
    const snapshot = {
      drag: this.drag,
      generation: this.lifecycleGeneration,
      storageKey: this.storageKey,
      disabled: this.disabled,
      primary: this.primary,
      orientation: this.effectiveOrientation,
      rtl: isRtl(this),
      size: this.availableSize,
      snap: this.snap,
      snapThreshold: this.snapThreshold,
    };
    const requestSequence = ++this.resizeRequestSequence;
    const mark = this.resizeWriteGuard.open();
    const request = this.emit('lr-resize-request', detail, { cancelable: true });
    if (request.defaultPrevented || this.resizeWriteGuard.touchedSince(mark)) return false;
    const currentBounds = this.constraintBounds();
    if (
      !this.isConnected || this.drag !== snapshot.drag ||
      this.lifecycleGeneration !== snapshot.generation ||
      this.resizeRequestSequence !== requestSequence ||
      this.storageKey !== snapshot.storageKey ||
      this.disabled || this.disabled !== snapshot.disabled ||
      this.primary !== snapshot.primary ||
      this.effectiveOrientation !== snapshot.orientation ||
      isRtl(this) !== snapshot.rtl ||
      !nearlyEqual(this.availableSize, snapshot.size) ||
      this.snap !== snapshot.snap ||
      this.snapThreshold !== snapshot.snapThreshold ||
      !nearlyEqual(this.position, oldPosition) ||
      !nearlyEqual(this.positionInPixels, oldPixels) ||
      !nearlyEqual(currentBounds.min, bounds.min) ||
      !nearlyEqual(currentBounds.max, bounds.max)
    ) {
      if (snapshot.drag && this.drag === snapshot.drag) this.stopDragging();
      return false;
    }
    if (
      !this.applyPrimaryPixels(
        requestedPixels,
        useSnap,
        oldPosition,
        oldPixels,
        true,
        primaryPixels,
      )
    ) {
      return false;
    }
    const accepted = Object.freeze({ position: this.position, positionInPixels: this.positionInPixels });
    this.emit('lr-resize', accepted);
    this.emit('lr-reposition', null);
    // A listener can move the divider or switch views. Neither replacement belongs to this step.
    const stands = this.lifecycleGeneration === snapshot.generation &&
      this.storageKey === snapshot.storageKey &&
      nearlyEqual(this.position, accepted.position) &&
      nearlyEqual(this.positionInPixels, accepted.positionInPixels);
    if (!stands && this.drag) this.drag.accepted = undefined;
    return stands;
  }

  private readMeasurement(): { readonly nextSize: number; readonly nextBounds: { min: number; max: number } } | null {
    if (this._stacked) return null;
    const nextSize = this.baseAxisSize();
    if (nextSize <= 0) return null;
    const nextBounds = this.constraintBounds(nextSize);
    return { nextSize, nextBounds };
  }

  private commitMeasurement(
    plan: { readonly nextSize: number; readonly nextBounds: { min: number; max: number } },
    initial: boolean,
  ): void {
    if (this._stacked) return;
    const { nextSize, nextBounds } = plan;
    const oldPosition = this.position;
    const oldPixels = this.positionInPixels;
    const pending = this.pendingPositionInPixels;
    const preserved = this.preservedPrimaryPixels;
    const sizeChanged = !nearlyEqual(this.availableSize, nextSize);
    this.availableSize = nextSize;
    if (
      this.drag &&
      (sizeChanged || !nearlyEqual(nextBounds.min, this.drag.bounds.min) || !nearlyEqual(nextBounds.max, this.drag.bounds.max))
    ) this.stopDragging();
    this.measuredConstraintBounds = nextBounds;

    const requestedPixels =
      pending != null
        ? pending
        : !initial && sizeChanged && this.primary && preserved != null
          ? preserved
          : (this.position / 100) * nextSize;
    const resolvedPixels = this.resolvePrimaryPixels(requestedPixels, false, oldPixels, nextBounds);
    this.applyPrimaryPixels(requestedPixels, false, oldPosition, oldPixels, false, resolvedPixels);
    // Measurements run from firstUpdated/updated/ResizeObserver. Scheduling another Lit update
    // from those lifecycle phases produces a dev-mode warning and an avoidable second render, so
    // synchronize the three measurement-owned DOM values directly. Property assignments and user
    // interactions still take the normal reactive update path.
    this.synchronizeMeasuredDom();
  }

  private measureAndSynchronize(initial: boolean): void {
    const plan = this.readMeasurement();
    if (plan) this.commitMeasurement(plan, initial);
  }

  private synchronizeMeasuredDom(): void {
    const startPosition = finiteRange(this._startPosition, DEFAULT_POSITION, 0, 100);
    const startPositionCss = `${startPosition}%`;
    const base = this.baseElement;
    if (base && base.style.getPropertyValue('--_lr-split-panel-start-position') !== startPositionCss) {
      base.style.setProperty('--_lr-split-panel-start-position', startPositionCss);
    }
    const divider = this.dividerElement;
    if (divider) {
      const bounds = this.ariaBounds;
      const position = Math.round(this.position);
      const valueNow = String(position);
      const valueText = this.resizeValueText(position);
      const valueMin = String(Math.round(bounds.min));
      const valueMax = String(Math.round(bounds.max));
      if (divider.getAttribute('aria-valuenow') !== valueNow) {
        divider.setAttribute('aria-valuenow', valueNow);
      }
      if (divider.getAttribute('aria-valuetext') !== valueText) {
        divider.setAttribute('aria-valuetext', valueText);
      }
      if (divider.getAttribute('aria-valuemin') !== valueMin) {
        divider.setAttribute('aria-valuemin', valueMin);
      }
      if (divider.getAttribute('aria-valuemax') !== valueMax) {
        divider.setAttribute('aria-valuemax', valueMax);
      }
    }
    const reflectedPosition = String(this.position);
    if (this.getAttribute('position') !== reflectedPosition) {
      // This mirrors the measured state; parsing it back through the setter would re-measure the
      // layout and re-resolve the constraints the measurement just applied.
      this.reflectingPosition = true;
      try {
        this.setAttribute('position', reflectedPosition);
      } finally {
        this.reflectingPosition = false;
      }
    }
  }

  private observeSize(): void {
    if (this.sizeObserver.active || this.resizeView || !this.isConnected) return;
    if (this.baseElement) this.sizeObserver.observe(this.baseElement);
    // `--min`/`--max` may change through the cascade without changing the host's own box. The
    // hidden probes turn those CSS values into observable allocation changes so constraints are
    // re-applied immediately even when no host resize accompanies the theme/style update.
    if (this.minProbe) this.sizeObserver.observe(this.minProbe);
    if (this.maxProbe) this.sizeObserver.observe(this.maxProbe);
    if (this.sizeObserver.active) return;
    const view = this.ownerDocument.defaultView;
    if (view) {
      this.resizeView = view;
      view.addEventListener('resize', this.onWindowResize);
    }
  }

  private readonly onWindowResize = (): void => {
    this.syncStacked(true);
    this.measureAndSynchronize(false);
  };

  private snapshotDividerSource(source: Element): DividerSourceSnapshot {
    const inert = source.getAttribute('inert');
    return { inert, appliedInert: inert };
  }

  private adoptDividerSourceInert(source: Element, snapshot: DividerSourceSnapshot): void {
    const current = source.getAttribute('inert');
    if (current !== snapshot.appliedInert) snapshot.inert = current;
  }

  private makeDividerSourceInert(source: Element, snapshot: DividerSourceSnapshot): void {
    if (!source.hasAttribute('inert')) source.setAttribute('inert', '');
    snapshot.appliedInert = source.getAttribute('inert');
  }

  private restoreDividerSource(source: Element, snapshot: DividerSourceSnapshot): void {
    this.adoptDividerSourceInert(source, snapshot);
    if (snapshot.inert === null) source.removeAttribute('inert');
    else source.setAttribute('inert', snapshot.inert);
  }

  private restoreDividerSources(): void {
    for (const [source, snapshot] of this.dividerSourceSnapshots) {
      this.restoreDividerSource(source, snapshot);
    }
    this.dividerSourceSnapshots.clear();
  }

  private resetDividerSourceObserver(): void {
    this.dividerSourceObserver.clear();
    this.observedDividerSources.clear();
  }

  /** Watches each current divider source's `inert`; re-arms only when the set of sources changed. */
  private observeDividerSources(): void {
    const sources = this.dividerSourceSnapshots;
    if (
      sources.size === this.observedDividerSources.size &&
      [...sources.keys()].every((source) => this.observedDividerSources.has(source))
    ) {
      return;
    }
    this.resetDividerSourceObserver();
    for (const source of sources.keys()) {
      this.observedDividerSources.add(source);
      this.dividerSourceObserver.observe(source, { attributes: true, attributeFilter: ['inert'] });
    }
  }

  private syncDividerSources(): void {
    // Every caller runs after the first render, which created the unconditional divider slot.
    const assigned = new Set(this.dividerSlot!.assignedElements({ flatten: true }));
    for (const [source, snapshot] of this.dividerSourceSnapshots) {
      this.adoptDividerSourceInert(source, snapshot);
      if (!assigned.has(source)) {
        this.restoreDividerSource(source, snapshot);
        this.dividerSourceSnapshots.delete(source);
      }
    }
    for (const source of assigned) {
      const snapshot = this.dividerSourceSnapshots.get(source) ?? this.snapshotDividerSource(source);
      this.dividerSourceSnapshots.set(source, snapshot);
      this.adoptDividerSourceInert(source, snapshot);
      this.makeDividerSourceInert(source, snapshot);
    }
    this.observeDividerSources();
  }

  private readonly onDividerSlotChange = (): void => {
    this.syncDividerSources();
  };

  private resolveNormalizedSnapLength(token: NormalizedSnapToken, size: number): number | undefined {
    const resolved = token.unit === '%' ? token.value / 100 * size : token.value;
    return Number.isFinite(resolved) && resolved >= 0 ? resolved : undefined;
  }

  private get normalizedSnapTokens(): readonly NormalizedSnapToken[] {
    const source = typeof this.snap === 'string' ? this.snap : '';
    if (source === this.normalizedSnapSource) return this.cachedNormalizedSnapTokens;
    this.normalizedSnapSource = source;
    this.cachedNormalizedSnapTokens = normalizeSnapTokens(source);
    return this.cachedNormalizedSnapTokens;
  }

  private applySnap(position: number, size: number): number {
    const threshold = finiteRange(this.snapThreshold, DEFAULT_SNAP_THRESHOLD, 0, Number.MAX_VALUE);
    if (typeof this.snap === 'function') {
      try {
        return finiteRange(
          this.snap({ pos: position, size, snapThreshold: threshold }),
          position,
          0,
          size,
        );
      } catch {
        return position;
      }
    }

    const tokens = this.normalizedSnapTokens;
    if (tokens.length === 0) return position;

    let nearest = position;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const token of tokens) {
      const point = this.resolveNormalizedSnapLength(token, size);
      if (point == null || point < 0) continue;

      const candidates = token.repeated
        ? [
            Math.floor(position / point) * point,
            Math.round(position / point) * point,
            Math.ceil(position / point) * point,
          ]
        : [point];
      for (const candidate of candidates) {
        if (!Number.isFinite(candidate) || candidate < 0 || candidate > size) continue;
        const distance = Math.abs(position - candidate);
        if (distance < nearestDistance) {
          nearest = candidate;
          nearestDistance = distance;
        }
      }
    }
    return nearestDistance <= threshold ? nearest : position;
  }

  private pointerCoordinate(event: PointerEvent): number {
    return separatorCoordinate(event, this.effectiveOrientation === 'vertical' ? 'block' : 'inline');
  }

  private onPointerDown(event: PointerEvent): void {
    if (this.disabled || this._stacked || this.drag || event.button !== 0 || this.availableSize <= 0) return;
    this.refreshAxisScale();
    const primaryPixels = this.positionInPixels;
    if (!this.dragController.start(event, event.currentTarget as HTMLElement)) return;
    event.preventDefault();
    this.drag = {
      pointerId: event.pointerId,
      startCoordinate: this.pointerCoordinate(event),
      startPrimaryPixels: primaryPixels,
      bounds: this.constraintBounds(),
      rtl: isRtl(this),
      orientation: this.effectiveOrientation,
      primary: this.primary,
      size: this.availableSize,
      scale: this.axisScale,
      storageKey: this.storageFullKey,
    };
    this.dividerElement?.setAttribute('data-dragging', '');
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    // The controller only reports the one pointer it started, whose drag is still set.
    const drag = this.drag!;
    if (
      this.disabled ||
      isRtl(this) !== drag.rtl ||
      this.effectiveOrientation !== drag.orientation ||
      this.primary !== drag.primary ||
      this.storageFullKey !== drag.storageKey ||
      !nearlyEqual(this.availableSize, drag.size)
    ) {
      this.stopDragging();
      return;
    }
    // Pointer coordinates are visual pixels; the position is kept in layout pixels.
    let delta = separatorDelta(
      drag.startCoordinate,
      event,
      this.effectiveOrientation === 'vertical' ? 'block' : 'inline',
      drag.rtl,
    ) / drag.scale;
    if (this.primary === 'end') delta *= -1;
    if (this.requestReposition(drag.startPrimaryPixels + delta, true, drag.bounds)) {
      drag.accepted = { position: this.position, positionInPixels: this.positionInPixels };
    }
  };

  private readonly onPointerEnd = (event: PointerEvent): void => {
    const drag = this.drag!;
    const bounds = this.constraintBounds();
    const shouldSettle = event.type === 'pointerup' && !this.disabled && drag.accepted !== undefined &&
      // The application can also move the divider while it refuses a step.
      nearlyEqual(this.position, drag.accepted.position) &&
      nearlyEqual(this.positionInPixels, drag.accepted.positionInPixels) &&
      // Another key is another view, whose own position the drag must not replace.
      this.storageFullKey === drag.storageKey &&
      this.effectiveOrientation === drag.orientation && this.primary === drag.primary &&
      isRtl(this) === drag.rtl &&
      nearlyEqual(this.availableSize, drag.size) &&
      nearlyEqual(bounds.min, drag.bounds.min) && nearlyEqual(bounds.max, drag.bounds.max);
    this.stopDragging();
    if (shouldSettle) this.emitResizeChange();
  };

  private stopDragging(): void {
    const pointerId = this.drag?.pointerId;
    this.drag = undefined;
    this.dividerElement?.removeAttribute('data-dragging');
    if (pointerId != null) this.dragController.end(pointerId);
  }

  private emitResizeChange(): LyraSplitPanelRepositionDetail {
    const positionInPixels = this.positionInPixels;
    const detail = Object.freeze({ position: this.position, positionInPixels });
    writePersistedState(this.storageFullKey, {
      version: 1, primary: this.primary ?? null, value: this.primary ? positionInPixels : detail.position,
    } satisfies StoredSplitPosition, this);
    this.emit('lr-resize-change', detail);
    return detail;
  }

  private resetDivider(): void {
    if (this.disabled || this._stacked || this.defaultPosition == null || !Number.isFinite(this.defaultPosition) || this.drag) return;
    const percent = finiteRange(this.defaultPosition, DEFAULT_POSITION, 0, 100);
    if (!this.requestReposition((percent / 100) * this.availableSize, false)) return;
    this.emit('lr-reset', this.emitResizeChange());
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (this.disabled || this._stacked || this.availableSize <= 0 || event.defaultPrevented || shouldIgnoreNavigationKey(event)) return;
    this.refreshAxisScale();
    const current = this.positionInPixels;
    let next: number | undefined;
    const { min, max } = this.constraintBounds();
    if (event.key === 'Enter' && this.defaultPosition != null && Number.isFinite(this.defaultPosition)) {
      event.preventDefault();
      // A held Enter resets once; auto-repeat must not re-propose a reset a listener vetoed.
      if (!isRepeatedActivationKey(event)) this.resetDivider();
      return;
    }
    if (event.key === 'Home') next = min;
    else if (event.key === 'End') next = max;
    else {
      const physicalDirection = separatorArrowDirection(
        event,
        this.effectiveOrientation === 'vertical' ? 'block' : 'inline',
        isRtl(this),
      );
      if (physicalDirection !== 0) {
        const primaryDirection = this.primary === 'end' ? -physicalDirection : physicalDirection;
        next = current + (primaryDirection * KEYBOARD_STEP_PERCENT * this.availableSize) / 100;
      }
    }

    if (next == null) return;
    event.preventDefault();
    if (this.requestReposition(next, false)) this.emitResizeChange();
  }

  private get separatorLabel(): string {
    const number = getPlainNumberFormat(this.effectiveLocale);
    return resolveAccessibleName(this, this.localize('resizeDivider', undefined, {
      a: number.format(1),
      b: number.format(2),
    }))!;
  }

  private resizeValueText(position: number): string {
    return this.localize('resizeValuePercent', undefined, {
      value: getPlainNumberFormat(this.effectiveLocale).format(Math.round(position)),
    });
  }

  private get ariaBounds(): { min: number; max: number } {
    if (this.availableSize <= 0) return { min: 0, max: 100 };
    const bounds = this.measuredConstraintBounds;
    return {
      min: (bounds.min / this.availableSize) * 100,
      max: (bounds.max / this.availableSize) * 100,
    };
  }

  override render(): TemplateResult {
    const orientation = this.effectiveOrientation;
    const startPosition = finiteRange(this._startPosition, DEFAULT_POSITION, 0, 100);
    const ariaBounds = this.ariaBounds;
    const position = Math.round(this.position);
    const stacked = this._stacked;
    // Children are bound flush so a `white-space: pre*` host context renders no template text.
    return html`<div
        part="base"
        data-orientation=${orientation}
        ?data-stacked=${stacked}
        style=${styleMap({ '--_lr-split-panel-start-position': `${startPosition}%` })}
      ><div part="start panel"><slot name="start"></slot></div><div
          part="divider"
          role="separator"
          aria-label=${this.separatorLabel}
          aria-orientation=${orientation === 'vertical' ? 'horizontal' : 'vertical'}
          aria-valuenow=${String(position)}
          aria-valuetext=${this.resizeValueText(position)}
          aria-valuemin=${String(Math.round(ariaBounds.min))}
          aria-valuemax=${String(Math.round(ariaBounds.max))}
          aria-disabled=${this.disabled ? 'true' : 'false'}
          tabindex=${this.disabled || stacked ? '-1' : '0'}
          ?inert=${stacked}
          @dblclick=${this.resetDivider}
          @pointerdown=${this.onPointerDown}
          @keydown=${this.onKeyDown}
        ><slot name="divider" @slotchange=${this.onDividerSlotChange}></slot></div><div
          part="end panel"><slot name="end"></slot></div><div class="constraint-box" aria-hidden="true"><div
          class="constraint-min"></div><div class="constraint-max"></div></div></div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-split-panel': LyraSplitPanel;
  }
}
