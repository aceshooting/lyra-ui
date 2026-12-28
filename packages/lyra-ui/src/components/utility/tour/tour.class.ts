import { blankNumberConverter, literalSetConverter } from '../../../internal/converters.js';
import { NativeModalCarrier } from '../../../internal/native-modal-carrier.js';
import { ModalOpenRequest } from '../../../internal/modal-open-request.js';
import { ModalSurfaceController } from '../../../internal/modal-surface-controller.js';
import { isCrossRealmPlainRecord } from '../../../internal/object-guards.js';
import { nativeModalCarrierStyles } from '../../../internal/native-modal-carrier.styles.js';
import { html, svg, nothing, type ComplexAttributeConverter, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import type { Placement } from '@floating-ui/dom';
import { LyraElement } from '../../../internal/lyra-element.js';
import { hasSlotContent } from '../../../internal/slot-content.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { cancelDeferredFocusReturn } from '../../../internal/deferred-focus-return.js';
import {
  activateOverlay,
  type OverlayHandle,
} from '../../../internal/overlay-manager.js';
import { collectFocusableElements } from '../../../internal/focus-navigation.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { nextId } from '../../../internal/a11y.js';
import {
  deferredPlaceReady as place,
  deferredTrackRect as trackRect,
  type DeferredOperationHandle,
} from '../../../internal/anchored-overlay-runtime.js';
import { resolveEffectivePositioningStrategy } from '../../../internal/positioning-strategy.js';
import { rtlAwarePlacement } from '../../../internal/rtl.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { finiteInteger, finiteNumber, finiteRange } from '../../../internal/numbers.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import {
  shouldIgnoreActivationKey,
  shouldIgnoreNavigationKey,
} from '../../../internal/key-guards.js';
import { readOwnArrayLength, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { keyEventOwnedByInnerControl } from '../../../internal/hotkey.js';
import { hasTopLayerAncestor, needsTopLayerEscape, promoteToTopLayer, releaseTopLayer } from '../../../internal/top-layer-escape.js';
import { styles } from './tour.styles.js';
import { resolveCssLength } from '../../../internal/css-length.js';
/** Default distance (px) between the target and the popover -- see `LyraTour.distance`. */
const DEFAULT_DISTANCE = 12;
/** Default extra px between a target's own box and the spotlight cutout/ring -- see
 *  `LyraTour.spotlightPadding`. */
const DEFAULT_SPOTLIGHT_PADDING = 4;
const MAX_TOUR_STEPS = 256;
const MAX_STEP_ID_LENGTH = 256;
import { CSS_NUMBER_SOURCE } from '../../../internal/css-number.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_next, LYRA_DEFAULT_previous } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_tourDone, LYRA_DEFAULT_tourSkip, LYRA_DEFAULT_tourStepOf } from '../../../internal/default-strings/utility.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

function hasActivationChange(changed: PropertyValues): boolean {
  return changed.has('open') || changed.has('activeIndex') || changed.has('steps');
}

function hasGeometryChange(changed: PropertyValues): boolean {
  return changed.has('placement') || changed.has('distance') || changed.has('spotlightPadding');
}

function findActiveIndex(list: readonly HTMLElement[], active: Element | null): number {
  if (!active) return -1;
  const exact = list.indexOf(active as HTMLElement);
  if (exact >= 0) return exact;
  for (let index = list.length - 1; index >= 0; index -= 1) {
    if (composedContains(list[index]!, active)) return index;
  }
  return -1;
}

const MAX_TARGET_SELECTOR_LENGTH = 8_192;
const MAX_HEADING_LENGTH = 4_096;
const MAX_CONTENT_LENGTH = 65_536;
const MAX_STEP_SPOTLIGHT_PADDING = 10_000;
/** A CSS `<number>` followed by one of the length units the spotlight padding resolves live. */
const SPOTLIGHT_PADDING_LENGTH = new RegExp(`^${CSS_NUMBER_SOURCE}(?:px|rem|em|vw|vh)$`, 'i');

/** `spotlight-padding`: a value carrying a `px`, `rem`, `em`, `vw` or `vh` unit stays the authored
 *  CSS length, resolved to pixels whenever the spotlight is painted; any other value parses with
 *  `Number()`. A removed or blank attribute keeps
 *  the default. */
const spotlightPaddingConverter: ComplexAttributeConverter<number | string> = {
  fromAttribute: (value) => {
    const trimmed = value?.trim();
    if (!trimmed) return DEFAULT_SPOTLIGHT_PADDING;
    return SPOTLIGHT_PADDING_LENGTH.test(trimmed) ? trimmed : Number(value);
  },
};

const TOUR_PLACEMENTS = new Set<Placement>([
  'top',
  'top-start',
  'top-end',
  'right',
  'right-start',
  'right-end',
  'bottom',
  'bottom-start',
  'bottom-end',
  'left',
  'left-start',
  'left-end',
]);
const TOUR_PLACEMENT_CONVERTER = literalSetConverter<Placement>([...TOUR_PLACEMENTS], 'bottom');

/**
 * Resolves the element a step spotlights/anchors to. A `string` is resolved via
 * `this.ownerDocument.querySelector<HTMLElement>(target)` (top-level light DOM only -- CSS
 * selectors can't pierce a closed shadow root); pass a direct `HTMLElement` or a resolver
 * function for anything else (inside a shadow root, not yet mounted, computed dynamically).
 * Resolved exactly once whenever this step becomes active, then retained as one connected
 * snapshot for that activation so rendering, focus routing, positioning, and the spotlight all
 * agree on the same element. It resolves again on a later activation/reconnect, so a target that
 * mounts later can still be found when its step is reached. Invalid selectors, throwing
 * resolvers, non-`HTMLElement` results, and detached elements all follow the documented
 * target-missing path instead of rejecting the component update.
 */
export type LyraTourTarget = string | HTMLElement | (() => HTMLElement | null);

export interface LyraTourStep {
  /** Stable business id for this step, never shown to the user. Collection occurrences remain
   *  unambiguous through the public `index`/`activeIndex` contract even when ids repeat. */
  readonly stepId: string;
  /** The element this step spotlights and anchors its popover to. */
  readonly target: LyraTourTarget;
  /** Visible step heading -- normally names the step's dialog via `aria-labelledby`.
   *  Plain text; not localized by this component (caller-supplied data, per the library's i18n
   *  exception for app content). A blank/whitespace heading is tolerated defensively and falls
   *  back to the localized step-progress text for the dialog name. */
  readonly heading: string;
  /** Visible step body copy. Rendered as plain text (Lit auto-escapes -- no HTML/markdown
   *  parsing). Ignored for the currently active step if the default slot carries real content
   *  (see the class doc's Slots section) -- the slot wins when both are present. */
  readonly content?: string;
  /** Per-step Floating UI placement override. Falls back to the tour-level `placement` prop
   *  (`'bottom'`) when omitted. Resolved through `rtlAwarePlacement()` before being passed to
   *  `place()`, same as `lr-menu`/`lr-popover`. */
  readonly placement?: Placement;
  /** Per-step override of the tour-level `spotlightPadding` prop (`4`). Extra px between the
   *  target's own box and the spotlight cutout/ring. `distance` (the offset between the target
   *  and the popover itself) is a tour-level-only setting -- it has no per-step override. */
  readonly spotlightPadding?: number;
  /** Opts this step's target OUT of the tour's default non-interactive-spotlight behavior --
   *  see the class doc's "Target interactivity" section. Defaults to `false`. */
  readonly interactiveTarget?: boolean;
  /** Hides the Previous control outright (not just disables it) for this step -- e.g. a step
   *  reached only via a side effect that can't be cleanly reversed. Defaults to `false`; compare
   *  with the first step, whose Previous control is disabled-but-visible instead, for a stable
   *  footer layout across steps. */
  readonly hidePrevious?: boolean;
}

/**
 * Reason a tour ended, forwarded as `lr-tour-end` detail.reason.
 * `'completed'`/`'skip'`/`'escape'` are emitted by the tour's own built-in dismiss triggers;
 * `'api'` is `end()`'s default, used when `open` is set to `false`;
 * `'unmount'` is emitted when the tour is removed from the DOM while still open by something
 * other than its own `end()`;
 * `'unavailable'` is emitted when deferred placement fails and the hidden panel cannot remain open,
 * or when `steps` becomes empty while open;
 * any other string is whatever a caller passes to `end()` directly.
 */
export type LyraTourEndReason =
  | 'completed'
  | 'skip'
  | 'escape'
  | 'api'
  | 'unmount'
  | 'unavailable'
  | (string & Record<never, never>);

type StepNavigation = 'next' | 'back' | 'goto';

export interface LyraTourEventMap {
  'lr-show': CustomEvent<null>;
  'lr-after-show': CustomEvent<null>;
  /** Cancelable proposal to end the tour. */
  'lr-close-request': CustomEvent<{ reason: LyraTourEndReason }>;
  'lr-hide': CustomEvent<{ reason: LyraTourEndReason }>;
  'lr-close': CustomEvent<{ reason: LyraTourEndReason }>;
  'lr-after-hide': CustomEvent<null>;
  'lr-tour-start': CustomEvent<{ readonly index: number }>;
  /** Cancelable proposal to move to another step, fired before `activeIndex` changes. */
  'lr-tour-step-change-request': CustomEvent<{
    readonly index: number;
    readonly previousIndex: number;
    readonly step: Readonly<LyraTourStep>;
    readonly via: StepNavigation;
  }>;
  'lr-tour-step-activate': CustomEvent<{
    readonly via: StepNavigation | 'api';
    readonly previousIndex: number;
    readonly index: number;
    readonly step: Readonly<LyraTourStep>;
  }>;
  'lr-tour-end': CustomEvent<{ reason: LyraTourEndReason }>;
  'lr-tour-target-missing': CustomEvent<{
    readonly index: number;
    readonly step: Readonly<LyraTourStep>;
  }>;
}

// Punches a rectangular hole (viewport minus the padded target rect) into the backdrop's own
// clip-path via the standard "keyhole" polygon technique: trace the full-viewport rectangle,
// slit inward to the target rectangle along a zero-width bridge (traversed once in, once back
// out along the exact same line so it contributes no net area), then trace the target rectangle
// itself. `evenodd` fill-rule turns the doubled-back bridge into a no-op and leaves the target
// rectangle excluded from the clipped (hit-testable, rendered) region -- this is what lets a
// pointer event fall through to the live page content underneath when a step opts into
// `interactiveTarget`.
function keyholeClipPath(x: number, y: number, width: number, height: number): string {
  const right = x + width;
  const bottom = y + height;
  return (
    `polygon(evenodd, 0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%, ` +
    `${x}px ${y}px, ${x}px ${bottom}px, ${right}px ${bottom}px, ${right}px ${y}px, ${x}px ${y}px, 0% 0%)`
  );
}

function boundedString(value: unknown, maxLength: number): string | undefined {
  return typeof value === 'string' ? value.slice(0, maxLength) : undefined;
}

function normalizeTourTarget(value: unknown): LyraTourTarget | undefined {
  if (typeof value === 'string') {
    const selector = value.slice(0, MAX_TARGET_SELECTOR_LENGTH);
    return selector ? selector : undefined;
  }
  if (typeof value === 'function') {
    return value as () => HTMLElement | null;
  }
  // The brand check fails closed on a hostile value itself.
  return isHtmlElement(value) ? value : undefined;
}

/** Owns a bounded, realm-neutral snapshot without invoking provider accessors or iterators. */
function snapshotTourSteps(value: unknown): readonly Readonly<LyraTourStep>[] {
  const normalized: Readonly<LyraTourStep>[] = [];
  let length: number;
  try {
    if (!Array.isArray(value)) return Object.freeze(normalized);
    length = Math.min(MAX_TOUR_STEPS, readOwnArrayLength(value) ?? 0);
  } catch {
    return Object.freeze(normalized);
  }
  for (let index = 0; index < length; index += 1) {
    const candidate = readOwnDataValue(value, String(index));
    if (!isCrossRealmPlainRecord(candidate)) continue;
    const stepId = boundedString(readOwnDataValue(candidate, 'stepId'), MAX_STEP_ID_LENGTH);
    const target = normalizeTourTarget(readOwnDataValue(candidate, 'target'));
    const heading = boundedString(readOwnDataValue(candidate, 'heading'), MAX_HEADING_LENGTH);
    if (!stepId || stepId !== stepId.trim() || !target || heading === undefined) continue;

    const content = boundedString(readOwnDataValue(candidate, 'content'), MAX_CONTENT_LENGTH);
    const rawPlacement = readOwnDataValue(candidate, 'placement');
    const placement = TOUR_PLACEMENTS.has(rawPlacement as Placement)
      ? (rawPlacement as Placement)
      : undefined;
    const rawPadding = readOwnDataValue(candidate, 'spotlightPadding');
    const spotlightPadding =
      typeof rawPadding === 'number' && Number.isFinite(rawPadding)
        ? finiteRange(rawPadding, DEFAULT_SPOTLIGHT_PADDING, 0, MAX_STEP_SPOTLIGHT_PADDING)
        : undefined;
    const rawInteractive = readOwnDataValue(candidate, 'interactiveTarget');
    const interactiveTarget = typeof rawInteractive === 'boolean' ? rawInteractive : undefined;
    const rawHidePrevious = readOwnDataValue(candidate, 'hidePrevious');
    const hidePrevious = typeof rawHidePrevious === 'boolean' ? rawHidePrevious : undefined;

    normalized.push(
      Object.freeze({
        stepId,
        target,
        heading,
        ...(content !== undefined ? { content } : {}),
        ...(placement !== undefined ? { placement } : {}),
        ...(spotlightPadding !== undefined ? { spotlightPadding } : {}),
        ...(interactiveTarget !== undefined ? { interactiveTarget } : {}),
        ...(hidePrevious !== undefined ? { hidePrevious } : {}),
      }),
    );
  }
  return Object.freeze(normalized);
}

/**
 * `<lr-tour>` -- a spotlight-and-step guided walkthrough for first-run onboarding. A sequence
 * of steps, each anchored to a target element elsewhere in the page via the shared Floating UI
 * positioner, shown against a dimmed full-viewport backdrop with a cutout/ring highlighting the
 * current target, with Next/Previous/Skip controls and a step-progress indicator. First-party
 * invention (no Web Awesome equivalent) -- nearest precedent in shape is `lr-dialog` (overlay
 * lifecycle/focus trap) + `lr-carousel` (index-based navigation) + `lr-stepper`
 * (progress/RTL arrow-key nav).
 *
 * **Not a form-associated control.** A tour is a walkthrough, not a field -- it deliberately has
 * no `label`/`hint`/`error` chrome and no `FormAssociated` mixin.
 *
 * **Controlled component.** `steps` is never mutated by this component (mirrors
 * `lr-stepper`'s `steps`); only `activeIndex` and `open` are self-managed, mirroring
 * `lr-carousel`'s `index`.
 *
 * **Target interactivity.** By default, the step's spotlighted target is non-interactive while
 * its step is active: it stays visually revealed but is outside the modal interaction model
 * and cannot be clicked -- every pointer event over the full
 * viewport, including directly over the visually-revealed target, is captured by the backdrop
 * (CSS `mask` does not affect hit-testing, only `clip-path` does) -- and cannot be reached by Tab
 * (the shared overlay focus trap confines Tab to the popover panel). Set `step.interactiveTarget`
 * to opt a step's target out of this: the backdrop additionally clips itself (via `clip-path`,
 * which *does* affect hit-testing) around the same rect, so pointer/click events fall through to
 * the live target underneath. The panel also becomes nonmodal and an explicit Tab route connects
 * its controls with the live target.
 *
 * **Focus management.** Default steps mark outside content inert and trap Tab in the panel.
 * The popover normally owns `role="dialog"`, `aria-modal="true"`, the accessible name and the
 * description. If a native modal is already open and the host is outside it, an internal native
 * `<dialog>` wraps the popover and owns these semantics instead. This keeps the controls
 * interactive without moving the host. Escape and close requests retain their normal cancelable lifecycle.
 *
 * On `interactiveTarget` steps the popover owns `role="dialog"` and `aria-modal="false"`.
 * The panel and the target's live composed focusables share one bounded Tab scope. If a native
 * modal is open, place the tour and its targets inside it. The browser makes an outside tour
 * host inert in these steps, including Next and Skip.
 *
 * Each step transition mounts a genuinely new popover DOM node (keyed on occurrence index plus
 * the step's `stepId`) so duplicate business ids cannot collapse distinct occurrences and focus
 * reliably re-enters the panel every time, even though the Previous/Next button that triggered
 * the transition lives inside that same persistent-looking region. Every step-related event
 * exposes the occurrence index; it is the authoritative collection identity.
 *
 * No `Home`/`End` jump-to-first/last-step shortcut and no click-to-jump progress dots, unlike
 * `lr-stepper` -- a tour's steps are tied to live DOM targets that may not exist until an
 * earlier step's side effect (opening a menu, navigating a route) has run, so free jumping is
 * unsafe by default. `goToStep()` remains available for a host that knows what it's doing (e.g.
 * a "restart tour" affordance elsewhere).
 *
 * When the tour ends, focus returns to the element that held it when the tour started, including
 * one the host re-shows only after the tour ends.
 *
 * @customElement lr-tour
 * @slot - Rich content overriding the currently active step's plain-text `content` for that step
 *   only. When real content is assigned, it's shown instead of `step.content`; when empty,
 *   `step.content` renders as plain text. Not scoped per step by this component itself -- a
 *   consumer that needs different rich content per step swaps the slotted children (or listens
 *   for `lr-tour-step-change-request` and re-renders them) itself, the same "consumer owns slotted
 *   content" pattern `lr-dialog`'s default slot already uses.
 * @event lr-show - Cancelable proposal before opening via `start()` or `open = true`. `preventDefault()` keeps the tour closed,
 *   also from a listener on an ancestor or the document; check `event.target` in a shared listener.
 * @event lr-after-show - Fired after the tour opens and renders.
 * @event lr-close-request - Cancelable proposal before an ordinary tour end, and the only veto of it.
 *   `detail: { reason }`. Preventing it keeps the tour open. Removal from the document does not
 *   request permission.
 * @event lr-hide - Non-cancelable notification immediately after the tour closes (or unmounts); `detail: { reason }`.
 * @event lr-close - Non-cancelable notification after the tour closes (or unmounts); `detail: { reason }`.
 * @event lr-after-hide - Fired after the tour closes and renders closed (or unmounts).
 * @event lr-tour-start - Fired by `start()`. `detail: { index }`. Not cancelable.
 * @event lr-tour-step-activate - While open, after rendering a changed index (never for a closed tour), emits `{ previousIndex, index, step, via }`; direct writes use `via: "api"`.
 * @event lr-tour-step-change-request - Fired by `next()`/`back()`/`goToStep()` before
 *   `activeIndex` changes. `detail: { index, previousIndex, step, via }`. Cancelable -- a listener
 *   calling `preventDefault()` leaves `activeIndex` unchanged, letting a tour gate advancement on a
 *   real action (e.g. an onboarding step demonstrating "click this button" shouldn't let Next
 *   silently skip past it). This is a deliberate departure from `lr-carousel`'s non-cancelable
 *   `lr-slide-change`.
 * @event lr-tour-end - Non-cancelable notification after the tour closes. `detail: { reason }`.
 *   Forced removal emits reason `unmount`; unavailable deferred placement or emptied `steps` emits
 *   `unavailable`.
 *   Neither requests permission because the closure cannot be vetoed.
 * @event lr-tour-target-missing - The active step's `target` did not resolve to a connected
 *   element. `detail: { index, step }`. Not cancelable -- informational. The tour does not
 *   auto-end; it renders that step's popover unanchored (viewport-centered, no spotlight cutout)
 *   instead of throwing. A host can listen and decide to `skip()`/`goToStep()` in response.
 * @csspart backdrop - The full-viewport dimmed scrim with the spotlight cutout, an inline `<svg>`.
 *   `aria-hidden="true"`.
 * @csspart spotlight - The decorative highlight ring drawn around the current target's (padded)
 *   rect. `pointer-events: none`, `aria-hidden="true"`.
 * @csspart popover - The step panel owns the surface, border and size. It has `role="dialog"`
 *   unless an internal native dialog wraps it.
 * @csspart popover-content - The scrolling box inside `popover` that owns the padding, the gap between
 *   the heading, body, progress and footer, and the overflow.
 * @csspart heading - The step's visible heading text element -- the `aria-labelledby` target.
 * @csspart body - Wrapper around the step's content (slotted or `step.content`).
 * @csspart progress - Wrapper around the built-in step-progress indicator (dots + text).
 * @csspart progress-dot - An individual decorative dot within `progress`. `aria-hidden="true"`.
 * @csspart progress-text - The visible "Step X of Y" text -- one of the dialog's
 *   `aria-describedby` targets.
 * @csspart footer - Wrapper around the Previous/Skip/Next-or-Done control row.
 * @csspart skip-button - The Skip control.
 * @csspart previous-button - The Previous control.
 * @csspart next-button - The Next/Done control (label switches on the last step).
 * @cssprop --lr-tour-backdrop-color - Backdrop scrim fill. Defaults to `--lr-color-overlay`.
 * @cssprop --lr-tour-spotlight-radius - Corner radius shared by the cutout and the ring.
 *   Defaults to `--lr-radius`.
 * @cssprop --lr-tour-spotlight-ring-color - Spotlight ring color. Defaults to `--lr-color-brand`.
 * @cssprop --lr-tour-spotlight-ring-width - Spotlight ring thickness. Defaults to
 *   `--lr-border-width-medium`.
 * @cssprop --lr-tour-popover-max-width - Maximum popover inline size. Defaults to `--lr-size-22rem`.
 * @cssprop [--lr-tour-progress-dot-current-bg=var(--lr-color-brand)] - Background of
 *   `progress-dot` for the current step, without repainting every other component that reuses the
 *   shared brand token.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override for the step
 *   popover's `fixed` default, read from computed style when a step is (re)positioned. Set it
 *   once on `:root`, a theme, or one clipping ancestor to change every unset tour beneath it; an
 *   unrecognized value falls back to `fixed`.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-highest)] - Shared floating-surface fill of the step panel.
 * @cssprop [--lr-overlay-border=var(--lr-color-border-subtle)] - Shared floating-surface edge of the step panel.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Shared floating-surface corner radius of the step panel.
 * @cssprop [--lr-overlay-shadow-modal=var(--lr-shadow-l)] - Elevation of the step panel.
 * @cssprop [--lr-tour-button-hover-bg=var(--lr-color-brand-quiet)] - Hover background of the previous and skip buttons.
 * @cssprop --lr-tour-button-active-bg - Pressed background of those buttons. Defaults to the hover background mixed by the press step.
 * @cssprop --lr-tour-next-button-hover-bg - Hover background of the next/finish button. Defaults to the brand fill mixed by the hover step.
 * @cssprop --lr-tour-next-button-active-bg - Pressed background of the next/finish button. Defaults to `--lr-tour-next-button-hover-bg` mixed by the press step, or the brand fill mixed by the press step while that hover token is unset.
 * @status stable
 * @since 4.0.0
 */
export class LyraTour extends LyraElement<LyraTourEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    next: LYRA_DEFAULT_next,
    previous: LYRA_DEFAULT_previous,
    tourDone: LYRA_DEFAULT_tourDone,
    tourSkip: LYRA_DEFAULT_tourSkip,
    tourStepOf: LYRA_DEFAULT_tourStepOf,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, nativeModalCarrierStyles, styles];
  static override properties = {
    steps: { attribute: false, noAccessor: true },
  };

  private _open = false;
  /** Whether the tour is open. After the first render, writes run `start()`/`end('api')`, with their
   *  events and the cancelable end request. An `open` declared before the first render while `steps`
   *  is still empty waits, with nothing rendered and no event, for the next `steps` assignment
   *  however late it comes: non-empty steps start the tour, an empty array ends it with
   *  `lr-tour-end` reason `unavailable`, and unsetting `open` ends the wait like any `end('api')`. */
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    return this._open;
  }
  set open(next: boolean) {
    const normalized = Boolean(next);
    if (this.#joinRequest(normalized)) return;
    if (normalized === this._open) return;
    if (!this.hasUpdated) {
      this.commitOpen(normalized);
      return;
    }
    if (normalized) this.start(this.activeIndex);
    else this.end('api');
    if (this._open !== normalized) this.toggleAttribute('open', this._open);
  }

  private readonly openRequest = new ModalOpenRequest();
  /** The step of a `start()` made while an open or close proposal is being dispatched. */
  private requestedStart: number | undefined;
  /** Counts committed open and close changes, so notifications of an older one can stop. */
  private openChanges = 0;

  /** Takes a request made during a running proposal; the last one decides when its event returns. */
  #joinRequest(next: boolean, start?: number): boolean {
    if (!this.openRequest.coalesce(next)) return false;
    if (!next || start !== undefined) this.requestedStart = start;
    return true;
  }

  /** Dispatches one proposal. False when it was vetoed or reversed, or when the host moved away. */
  #propose(next: boolean, dispatch: () => Event): boolean {
    const wasConnected = this.isConnected;
    const startDocument = this.ownerDocument;
    this.requestedStart = undefined;
    this.openRequest.begin(next);
    const accepted =
      !dispatch().defaultPrevented &&
      !this.openRequest.superseded(next) &&
      (!next || this.steps.length > 0) &&
      (!wasConnected || (this.isConnected && this.ownerDocument === startDocument));
    this.openRequest.finish();
    if (!accepted) this.toggleAttribute('open', this._open);
    return accepted;
  }

  private commitOpen(next: boolean): void {
    this.openChanges++;
    const old = this._open;
    this._open = next;
    this.requestUpdate('open', old);
  }

  private _steps: readonly Readonly<LyraTourStep>[] = Object.freeze([]);

  /** Ordered step data. Assignment clone-normalizes at most 256 own-data records into a frozen
   *  snapshot, omitting malformed/accessor rows and invalid optional fields, so later caller
   *  mutation cannot silently change rendering or an emitted event. Empty (the default) renders
   *  nothing. */
  get steps(): readonly Readonly<LyraTourStep>[] {
    return this._steps;
  }

  set steps(next: readonly LyraTourStep[]) {
    const previous = this._steps;
    this._steps = snapshotTourSteps(next);
    this.requestUpdate('steps', previous);
  }

  private _activeIndex = 0;
  private stepVia: StepNavigation | 'api' = 'api';

  /** Index of the currently active step, clamped to `[0, steps.length - 1]` by `goToStep()` --
   *  and, for a direct property/attribute assignment that bypasses that method (e.g. two-way
   *  binding an external store, or a bad `active-index` attribute), normalized the same way in
   *  `willUpdate()` below. */
  @property({ converter: blankNumberConverter(0), reflect: true, attribute: 'active-index' })
  get activeIndex(): number { return this._activeIndex; }
  set activeIndex(value: number) {
    const previous = this._activeIndex;
    this._activeIndex = value;
    this.stepVia = 'api';
    this.requestUpdate('activeIndex', previous);
  }

  private _placement: Placement = 'bottom';

  /** Tour-level default Floating UI placement, overridable per step via `LyraTourStep.placement`.
   *  Unsupported or blank values normalize to `'bottom'`. */
  @property({ reflect: true, converter: TOUR_PLACEMENT_CONVERTER })
  get placement(): Placement {
    return this._placement;
  }
  set placement(next: Placement) {
    const normalized = TOUR_PLACEMENT_CONVERTER.normalizeReflected(this, 'placement', next);
    const old = this._placement;
    if (old === normalized) {
      // An unsupported script write still reflects its fallback, as a plain reflected property
      // did. Attribute-originated writes arrive already converted, so they never land here.
      if (next !== normalized) this.setAttribute('placement', normalized);
      return;
    }
    this._placement = normalized;
    this.requestUpdate('placement', old);
  }

  /** Distance (px) between the target and the popover, passed straight to Floating UI's
   *  `offset()` middleware -- a tour-level-only setting, mirroring `lr-popover`'s `distance`
   *  prop exactly (can legitimately be negative for overlap). */
  @property({ converter: blankNumberConverter(DEFAULT_DISTANCE) }) distance = DEFAULT_DISTANCE;

  /** Tour-level default extra space between a target's own box and the spotlight cutout/ring,
   *  overridable per step via `LyraTourStep.spotlightPadding`: a number of CSS pixels, or a CSS
   *  length in `px`, `rem`, `em`, `vw` or `vh` resolved to pixels whenever the spotlight is painted
   *  (`rem` against the root font size, `em` against this element's own). Any other value uses
   *  the 4px default. Non-negative. */
  @property({ converter: spotlightPaddingConverter, attribute: 'spotlight-padding' })
  spotlightPadding: number | string = DEFAULT_SPOTLIGHT_PADDING;

  /** Whether a backdrop click dismisses the tour (`end('skip')`). Defaults to `false`, matching
   *  `lr-dialog`/`lr-lightbox`'s `lightDismiss`: a guided tour's backdrop click doing nothing by
   *  default avoids losing onboarding progress to a stray click. Set it to opt in. */
  @property({ type: Boolean, attribute: 'light-dismiss' }) lightDismiss = false;

  /** Omits the built-in "Step X of Y" progress indicator (dots + text) from the footer. */
  @property({ type: Boolean, attribute: 'without-progress' }) withoutProgress = false;

  /**
   * Shows the tour in the browser top layer during `interactiveTarget` steps too, wherever the
   * native Popover API exists, so its backdrop, spotlight and step popover paint above every page
   * layer whatever the stacking contexts around the host. Default (modal) steps are always shown
   * in the top layer; an interactive step otherwise is only when an ancestor traps the host or
   * its target has an open popover or modal dialog as an ancestor, so overlays the live target opens
   * stay above the tour.
   * Use it for a tour host inside a fixed or sticky header, toolbar or rail with its own `z-index`
   * that a sibling surface stacked higher would otherwise cover: such an ancestor is only a
   * stacking context, not a containing block, so the automatic escape never applies, and no
   * `z-index` on the tour can lift it out of that ancestor's context. An overlay the live target
   * opens then needs its own `top-layer` to stay above the tour. No DOM node moves, so anchoring,
   * focus, Escape and the Tab route are unchanged. Stacking contexts are deliberately not detected
   * automatically. Without native Popover API support the tour keeps its ordinary `z-index`
   * stacking. Changes apply live while open.
   * @default false
   */
  @property({ type: Boolean, attribute: 'top-layer', reflect: true }) topLayer = false;

  /** Host-level `aria-label` override for every step dialog's accessible name -- wins over each
   *  step's own `heading`, matching `lr-dialog`'s `accessibleLabel` pattern. Most consumers
   *  won't need this since each step already has a meaningful name via `heading`; setting it
   *  makes the *same* string name every step's dialog. Set as a plain `aria-label` attribute on
   *  `<lr-tour>` itself, not a public JS property. An explicitly empty `aria-label=""` suppresses
   *  the dialog's accessible name outright rather than falling back to the heading or step count --
   *  again as `lr-dialog` does. */
  @property({ attribute: 'aria-label' }) private accessibleLabel: string | null = null;

  @state() private unanchored = false;
  @state() private hasSlotContent = false;
  private spotlightPositioned = false;

  private overlay?: OverlayHandle;
  private readonly nativeModal = new NativeModalCarrier(this, {
    onCancel: () => { if (this.overlay?.isTopmost()) this.end('escape'); },
    onUnexpectedClose: () => {
      this.end('escape');
      if (this.open) this.#escapeContainingBlock();
    },
  });
  private readonly modalSurface = new ModalSurfaceController(this, this.nativeModal, () => this);
  private placeCleanup?: DeferredOperationHandle;
  private spotlightCleanup?: () => void;
  private interactiveKeyboardTarget?: HTMLElement;
  private interactiveKeyboardDocument?: Document;
  private overlayInteractive?: boolean;
  private activeTargetSnapshot: HTMLElement | null = null;
  private focusReturnTarget: HTMLElement | null = null;
  private openAwaitingSteps = false;
  private hasShown = false;
  /** The step still has to take focus once its popover is placed. */
  private focusPending = false;
  private reconnectGeneration = 0;
  private escapedInset?: {
    previous: { property: string; value: string; priority: string }[];
    written: string;
  };

  private readonly maskId = nextId('tour-mask');
  private readonly headingId = nextId('tour-heading');
  private readonly bodyId = nextId('tour-body');
  private readonly progressTextId = nextId('tour-progress-text');

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // Normalizes a direct `activeIndex` assignment (property or `active-index` attribute) that
    // bypasses `goToStep()`'s own `clampIndex()` -- e.g. two-way-binding an external store, or a
    // non-numeric `active-index` attribute. Setting the
    // property here, before render, is safe and doesn't schedule a second update.
    if (changed.has('activeIndex') || changed.has('steps')) {
      const maxIndex = Math.max(0, this.steps.length - 1);
      const normalizedIndex = finiteInteger(this.activeIndex, 0, 0, maxIndex);
      if (normalizedIndex !== this.activeIndex) this.activeIndex = normalizedIndex;
    }
    if (!this.hasUpdated || (this.open && hasActivationChange(changed))) this.hasSlotContent = hasSlotContent(this);
    if (this.open && hasActivationChange(changed)) {
      const interactive = !!this.steps[this.activeIndex]?.interactiveTarget;
      if (interactive) {
        this.modalSurface.hide();
        this.#releaseContainingBlockEscape();
      }
      this.nativeModal.prepare(!interactive);
    }
    // A declared `open` whose `steps` have not arrived yet stays requested until they do (assignment
    // order must not matter); an explicit emptying of `steps` while open still ends as unavailable.
    const noSteps = this.open && this.steps.length === 0;
    const awaitingSteps = noSteps && (!this.hasUpdated || (this.openAwaitingSteps && !changed.has('steps')));
    const cannotOpen = noSteps && !awaitingSteps;
    const stepsArrived = this.open && this.openAwaitingSteps && this.steps.length > 0;
    this.openAwaitingSteps = awaitingSteps;
    if (awaitingSteps) {
      return;
    }
    if (cannotOpen) {
      this.commitOpen(false);
      this.#deactivateOverlayInternal();
      if (this.hasUpdated) this.emitCloseNotifications('unavailable');
    } else if (changed.has('open') || stepsArrived) {
      if (this.open) {
        const active = activeFocusFromHost(this);
        // A restart from inside the closing step (an lr-tour-end listener calling start()) keeps
        // the original opener: the tour's own controls are about to be replaced.
        if (!active || !composedContains(this, active)) this.focusReturnTarget = isHtmlElement(active) ? active : null;
        this.#activateOverlayInternal();
      } else {
        this.#deactivateOverlayInternal();
      }
    }
    // Resolve once, before render, both to derive `unanchored` and to establish the single target
    // snapshot every other concern uses for this activation. Resolution is intentionally not
    // repeated from updated(), focus routing, or positioning: an unstable resolver must not make
    // those concerns disagree about which live element owns the active step.
    if (this.open && hasActivationChange(changed)) this.#captureTarget();
    if (this.open && (hasActivationChange(changed) || hasGeometryChange(changed))) {
      this.spotlightPositioned = false;
    }
  }

  // Runs after render so the manager can resolve the (possibly just-swapped, per keyed()) panel,
  // and so activateStep() can query the freshly-rendered popover/spotlight/mask elements.
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const activate = hasActivationChange(changed);
    // Listeners of the events below can move on or end the tour. The update that this starts reports
    // the new state, so nothing more is said about this one.
    const index = this.activeIndex;
    const shown = this.open && this.steps.length > 0;
    if (shown && (activate || hasGeometryChange(changed))) {
      const preserveInteractiveTargetFocus = changed.has('steps') && this.#canPreserveInteractiveTargetFocus();
      const overlayChanged = this.#activateOverlayInternal();
      const shouldFocus =
        changed.has('open') ||
        changed.has('activeIndex') ||
        overlayChanged ||
        (changed.has('steps') && !preserveInteractiveTargetFocus);
      if (shouldFocus) this.focusPending = true;
      this.#showStep(activate);
    } else if (this.open && changed.has('topLayer') && this.steps[this.activeIndex]?.interactiveTarget) {
      this.#escapeContainingBlock();
    }
    // Steps that arrive for an already declared `open` show the tour without a change of `open`.
    // A tour that a missing-target listener ended before this point was never reported as shown.
    if ((changed.has('open') || (shown && !this.hasShown)) && this.isConnected && (shown ? this.open : this.hasShown)) {
      this.hasShown = shown;
      this.emit(shown ? 'lr-after-show' : 'lr-after-hide');
    }
    const previousIndex: unknown = changed.get('activeIndex');
    const step = this.steps[index];
    if (this.open && this.activeIndex === index && typeof previousIndex === 'number' && previousIndex !== index && step) {
      this.emit('lr-tour-step-activate', Object.freeze({ previousIndex, index, step, via: this.stepVia }));
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // A reconnect (e.g. a drag-and-drop reparent keeping this same element instance) fires
    // disconnectedCallback then connectedCallback synchronously with no update in between, so
    // willUpdate never reruns to notice `open` is still true -- restore the scroll lock/trap and
    // positioning it dropped.
    const reconnect = ++this.reconnectGeneration;
    // A declared open still waiting for its steps renders nothing, so it must not take the modal lock.
    if (this.hasUpdated && this.open && this.steps.length > 0 && !this.openAwaitingSteps) {
      if (this.overlay?.isActive()) {
        this.overlay.resume();
      } else {
        this.#activateOverlayInternal();
      }
      // oxlint-disable-next-line typescript/no-misused-promises -- fire and forget: a throw becomes an unhandled rejection however it is wrapped, and `lr-tour.js` sits within bytes of its reviewed size budget
      queueMicrotask(async () => {
        // Only the latest of several synchronous moves restores the step.
        if (reconnect !== this.reconnectGeneration || !this.isConnected || !this.open) return;
        // willUpdate() never reruns on a reconnect (see the comment above), so re-derive
        // `unanchored` here too -- the target's resolvability may have changed while
        // disconnected, while retaining exactly one snapshot for this reconnect activation.
        const step = this.#captureTarget();
        const wasRequested = this.nativeModal.requested;
        this.nativeModal.prepare(!step?.interactiveTarget);
        if (this.nativeModal.requested !== wasRequested) this.requestUpdate();
        await this.updateComplete;
        if (reconnect !== this.reconnectGeneration || !this.isConnected || !this.open) return;
        this.focusPending = true;
        this.#showStep(true);
      });
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    const reconnect = ++this.reconnectGeneration;
    this.#disposePositioning();
    this.modalSurface.disconnect();
    this.#releaseContainingBlockEscape();
    this.overlay?.suspend();
    cancelDeferredFocusReturn(this);
    if (this.open) {
      // Deferred a microtask so a synchronous reparent (disconnect immediately followed by
      // reconnect) isn't mistaken for a real removal.
      queueMicrotask(() => {
        if (reconnect !== this.reconnectGeneration || this.isConnected || !this.open) return;
        this.commitOpen(false);
        this.hasShown = false;
        this.toggleAttribute('open', false);
        if (this.emitCloseNotifications('unmount')) this.emit('lr-after-hide');
      });
    }
  }

  /** Opens the tour at `index` (default `0`), clamped to `[0, steps.length - 1]`. Emits cancelable
   *  `lr-show` when opening from closed, then commits `open = true` and emits `lr-tour-start`. */
  start(index: number = 0): void {
    if (this.steps.length === 0) return;
    if (this.#joinRequest(true, index)) return;
    if (!this._open) {
      if (!this.#propose(true, () => this.emit('lr-show', null, { cancelable: true }))) return;
      index = this.requestedStart ?? index;
    }
    this.activeIndex = this.clampIndex(index);
    this.commitOpen(true);
    this.emit('lr-tour-start', Object.freeze({ index: this.activeIndex }));
  }

  /** Alias for `start(index)`, matching the standard overlay `show()`/`hide()`/`close()` surface. */
  show(index?: number): void { this.start(index); }
  /** Alias for `end(reason)`. */
  close(reason: LyraTourEndReason = 'api'): void { this.end(reason); }
  /** Alias for `end('api')`. */
  hide(): void { this.end('api'); }

  /** Advances to the next step. On the last step, ends the tour instead (`end('completed')`) --
   *  the built-in Next/Done button calls this same method, so a custom control wired to `next()`
   *  behaves identically to the built-in one. Cancelable via `lr-tour-step-change-request` (or
   *  `lr-close-request` when it triggers completion). */
  next(): void {
    const total = this.steps.length;
    if (total === 0) return;
    const current = this.clampIndex(this.activeIndex);
    if (current >= total - 1) {
      this.end('completed');
      return;
    }
    this.transitionTo(current + 1, 'next');
  }

  /** Moves to the previous step. No-op on the first step (`activeIndex === 0`). */
  back(): void {
    const current = this.clampIndex(this.activeIndex);
    if (current <= 0) return;
    this.transitionTo(current - 1, 'back');
  }

  /** Jumps directly to `index`, clamped to `[0, steps.length - 1]`. */
  goToStep(index: number): void {
    if (this.steps.length === 0) return;
    const clamped = this.clampIndex(index);
    if (clamped === this.clampIndex(this.activeIndex)) return;
    this.transitionTo(clamped, 'goto');
  }

  /** Sugar for `end('skip')`. What the built-in Skip button calls. */
  skip(): void {
    this.end('skip');
  }

  /** Steps whose change request is being dispatched. A listener may redirect to another step, but a
   *  repeated call for one of these is ignored, so requests cannot recurse without end. */
  private readonly requestedSteps = new Set<number>();

  /** Reports a committed close. Stops, with false, when a listener opened the tour again. */
  private emitCloseNotifications(reason: LyraTourEndReason): boolean {
    const change = this.openChanges;
    this.emit('lr-hide', { reason });
    if (change !== this.openChanges) return false;
    this.emit('lr-close', { reason });
    if (change !== this.openChanges) return false;
    this.emit('lr-tour-end', { reason });
    return change === this.openChanges;
  }

  /** Requests an ordinary end, then closes and publishes the accepted reason. */
  end(reason: LyraTourEndReason = 'api'): void {
    if (this.#joinRequest(false) || !this.open) return;
    if (!this.#propose(false, () => this.emit('lr-close-request', { reason }, { cancelable: true }))) {
      if (this.open && this.requestedStart !== undefined) this.start(this.requestedStart);
      return;
    }
    this.commitOpen(false);
    this.emitCloseNotifications(reason);
  }

  private clampIndex(index: number): number {
    return finiteInteger(index, 0, 0, Math.max(0, this.steps.length - 1));
  }

  private transitionTo(index: number, via: StepNavigation): void {
    if (this.requestedSteps.has(index)) return;
    // A same-turn raw assignment is reported as the step willUpdate() will clamp it to.
    const rawIndex = this.activeIndex;
    const previousIndex = this.clampIndex(rawIndex);
    const open = this.open;
    const wasConnected = this.isConnected;
    const startDocument = this.ownerDocument;
    // next(), back() and goToStep() only pass an index already clamped into the non-empty list.
    const step = this.steps[index]!;
    this.requestedSteps.add(index);
    let prevented: boolean;
    try {
      prevented = this.emit(
        'lr-tour-step-change-request',
        Object.freeze({ index, previousIndex, step, via }),
        { cancelable: true },
      ).defaultPrevented;
    } finally {
      this.requestedSteps.delete(index);
    }
    if (
      prevented ||
      (wasConnected && (!this.isConnected || this.ownerDocument !== startDocument)) ||
      this.open !== open ||
      !Object.is(this.activeIndex, rawIndex) ||
      this.steps[index] !== step
    ) {
      return;
    }
    this.activeIndex = index;
    this.stepVia = via;
  }

  #captureTarget(): LyraTourStep | undefined {
    const step = this.steps[this.activeIndex];
    this.activeTargetSnapshot = step ? this.#resolveTarget(step) : null;
    this.unanchored = !!step && !this.activeTargetSnapshot;
    return step;
  }

  #resolveTarget(step: LyraTourStep): HTMLElement | null {
    try {
      const { target } = step;
      const resolved =
        typeof target === 'string'
          ? this.ownerDocument.querySelector(target)
          : typeof target === 'function'
          ? target()
          : target;
      return isHtmlElement(resolved) && resolved.isConnected && resolved.ownerDocument === this.ownerDocument
        ? resolved
        : null;
    } catch {
      return null;
    }
  }

  #canPreserveInteractiveTargetFocus(): boolean {
    const previousTarget = this.interactiveKeyboardTarget;
    const step = this.steps[this.activeIndex];
    if (!previousTarget?.isConnected || !step?.interactiveTarget) return false;
    const currentTarget = this.activeTargetSnapshot;
    return currentTarget === previousTarget && composedContains(previousTarget, activeFocusFromHost(this));
  }

  // Uses the activation's normalized target snapshot, scrolls it into view, and (re)wires the shared
  // positioner (`place()`) for the popover and `trackRect()` for the spotlight cutout/ring.
  // Re-run on every step activation and live geometry-property change.
  // `unanchored` is already correctly derived for this render by willUpdate() (see its own doc)
  // by the time this runs, so the freshly queried popover already reflects the right
  // anchored/unanchored shape -- no separate corrective re-render/await round-trip needed here.
  #activateStep(activationChanged: boolean): DeferredOperationHandle | undefined {
    this.#disposePositioning();
    const step = this.steps[this.activeIndex];
    if (!step) return undefined;
    this.#escapeContainingBlock();
    const target = this.activeTargetSnapshot;

    if (!target?.isConnected) {
      if (activationChanged) {
        this.emit(
          'lr-tour-target-missing',
          Object.freeze({
            index: this.activeIndex,
            step,
          }),
        );
      }
      return undefined;
    }

    const popover = this.renderRoot.querySelector('[part="popover"]') as HTMLElement | null;
    if (!popover) return undefined;

    if (activationChanged) {
      const ownerWindow = target.ownerDocument.defaultView;
      const behavior = ownerWindow ? motionScrollBehavior(this) : 'instant';
      target.scrollIntoView({
        block: 'center',
        inline: 'nearest',
        behavior,
      });
    }

    const placement = rtlAwarePlacement(
      TOUR_PLACEMENT_CONVERTER.normalize(step.placement ?? this.placement),
      this,
    );
    this.placeCleanup = place(target, popover, {
      placement,
      offset: finiteNumber(this.distance, DEFAULT_DISTANCE),
      strategy: resolveEffectivePositioningStrategy(this, undefined, 'fixed'),
    });

    const interactive = !!step.interactiveTarget;
    if (interactive) {
      this.interactiveKeyboardTarget = target;
      this.interactiveKeyboardDocument = target.ownerDocument;
      this.interactiveKeyboardDocument.addEventListener('keydown', this.onInteractiveScopeKeyDown, true);
    }
    this.spotlightCleanup = trackRect(target, (rect) =>
      this.#paintSpotlight(rect, this.#spotlightPaddingPx(step), interactive),
    );
    return this.placeCleanup;
  }

  /** The step's spotlight padding in pixels. Resolved on every paint, so a `rem`/`em` length
   *  follows a live root or host font-size change. */
  #spotlightPaddingPx(step: LyraTourStep): number {
    const value: unknown = step.spotlightPadding ?? this.spotlightPadding;
    const px =
      typeof value === 'string' ? (resolveCssLength(value, { host: this }) ?? Number.NaN) : (value as number);
    return finiteRange(px, DEFAULT_SPOTLIGHT_PADDING, 0);
  }

  /** Places the active step and gives it focus, unless its missing-target listener left it. */
  #showStep(activationChanged: boolean): void {
    const index = this.activeIndex;
    const placement = this.#activateStep(activationChanged);
    if (this.isConnected && this.open && this.activeIndex === index) this.#settlePlacement(placement);
  }

  /** Watches every placement for failure; only a step that still needs focus receives it. */
  #settlePlacement(placement: DeferredOperationHandle | undefined): void {
    const focusStep = (): void => {
      if (!this.focusPending) return;
      this.focusPending = false;
      this.overlay?.focusInitial();
    };
    if (!placement) {
      focusStep();
      return;
    }
    void placement.ready.then((positioned) => {
      if (this.placeCleanup !== placement || !this.open || !this.isConnected) return;
      if (positioned) {
        focusStep();
        return;
      }
      // A modal tour cannot remain as a focus-trapping scrim with an unavailable hidden panel.
      // This is structural teardown, not a user-requested end reason, so it bypasses the
      // cancelable end lifecycle just like losing the component itself does.
      this.commitOpen(false);
      this.#deactivateOverlayInternal();
      this.emitCloseNotifications('unavailable');
    });
  }

  #paintSpotlight(rect: DOMRect, padding: number, interactive: boolean): void {
    const x = rect.left - padding;
    const y = rect.top - padding;
    const width = Math.max(0, rect.width + padding * 2);
    const height = Math.max(0, rect.height + padding * 2);

    const backdrop = this.renderRoot.querySelector('[part="backdrop"]') as SVGSVGElement | null;
    const cutout = backdrop?.querySelector('.cutout');
    const spotlight = this.renderRoot.querySelector('[part="spotlight"]') as HTMLElement | null;

    if (cutout) {
      cutout.setAttribute('x', String(x));
      cutout.setAttribute('y', String(y));
      cutout.setAttribute('width', String(width));
      cutout.setAttribute('height', String(height));
    }
    if (spotlight) {
      spotlight.style.left = `${x}px`;
      spotlight.style.top = `${y}px`;
      spotlight.style.width = `${width}px`;
      spotlight.style.height = `${height}px`;
      spotlight.hidden = false;
    }
    if (backdrop) {
      backdrop.style.clipPath = interactive ? keyholeClipPath(x, y, width, height) : '';
    }
    this.spotlightPositioned = true;
  }

  #resetSpotlightGeometry(): void {
    this.spotlightPositioned = false;
    const spotlight = this.renderRoot?.querySelector(
      '[part="spotlight"]',
    ) as HTMLElement | null;
    const backdrop = this.renderRoot?.querySelector(
      '[part="backdrop"]',
    ) as SVGSVGElement | null;
    const cutout = backdrop?.querySelector('.cutout');
    if (cutout) {
      for (const attribute of ['x', 'y', 'width', 'height']) cutout.setAttribute(attribute, '0');
    }
    if (spotlight) {
      spotlight.hidden = true;
      for (const property of ['left', 'top', 'width', 'height']) spotlight.style.removeProperty(property);
    }
    backdrop?.style.removeProperty('clip-path');
  }

  /** Promotes the host to the top layer until the tour ends; an interactive step only when opted
   *  in with `topLayer` or when it must escape (trapped, or its target is inside the top layer), so
   *  overlays its target opens stay above. */
  #escapeContainingBlock(): void {
    const target = this.activeTargetSnapshot;
    if (!this.steps[this.activeIndex]?.interactiveTarget) {
      this.overlay?.resume();
      this.modalSurface.show();
      this.#applyViewportInset();
      return;
    }
    if (
      this.steps[this.activeIndex]?.interactiveTarget &&
      !this.topLayer &&
      !needsTopLayerEscape(this) &&
      !(target && hasTopLayerAncestor(target))
    ) {
      this.#releaseContainingBlockEscape();
      return;
    }
    if (!promoteToTopLayer(this)) return;
    this.#applyViewportInset();
  }

  #applyViewportInset(): void {
    if (!this.escapedInset) {
      const previous = ['top', 'right', 'bottom', 'left'].map((property) => ({
        property,
        value: this.style.getPropertyValue(property),
        priority: this.style.getPropertyPriority(property),
      }));
      this.style.setProperty('inset', '0');
      this.escapedInset = { previous, written: this.style.getPropertyValue('top') };
    }
  }

  #releaseContainingBlockEscape(): void {
    releaseTopLayer(this);
    const inset = this.escapedInset;
    this.escapedInset = undefined;
    if (!inset) return;
    for (const { property, value, priority } of inset.previous) {
      if (this.style.getPropertyValue(property) !== inset.written ||
        this.style.getPropertyPriority(property) !== '') continue;
      this.style.removeProperty(property);
      if (value) this.style.setProperty(property, value, priority);
    }
  }

  #disposePositioning(): void {
    this.placeCleanup?.();
    this.placeCleanup = undefined;
    this.spotlightCleanup?.();
    this.spotlightCleanup = undefined;
    this.#resetSpotlightGeometry();
    this.interactiveKeyboardDocument?.removeEventListener('keydown', this.onInteractiveScopeKeyDown, true);
    this.interactiveKeyboardDocument = undefined;
    this.interactiveKeyboardTarget = undefined;
  }

  #activateOverlayInternal(): boolean {
    // Lit keeps updating a detached element, so `open = true` on a removed tour would lock scroll
    // on the real document and install a global Escape handler with nothing visible on screen,
    // and nothing self-heals it.
    if (!this.isConnected) return false;
    const interactive = !!this.steps[this.activeIndex]?.interactiveTarget;
    if (this.overlay?.isActive() && this.overlayInteractive === interactive) return false;
    if (this.overlay?.isActive()) {
      this.overlay.deactivate({ restoreFocus: false });
      this.overlay = undefined;
    }
    this.overlay = activateOverlay({
      host: this,
      panel: () => this.shadowRoot?.querySelector<HTMLElement>('[part="popover"]') ?? null,
      onEscape: () => this.end('escape'),
      onBackdrop: () => this.end('skip'),
      preferredInitialFocus: () => this.renderRoot.querySelector<HTMLElement>('[part="popover"]'),
      restoreFocusTo: () => {
        const target = this.focusReturnTarget;
        return target?.isConnected && target.ownerDocument === this.ownerDocument ? target : null;
      },
      modal: !interactive,
      trapFocus: !interactive,
      lockScroll: true,
      suspendWhenUnrendered: true,
      // Covers a trigger the host only re-shows after the close.
      deferredReturn: () => {
        const trigger = this.focusReturnTarget;
        if (!trigger || !this.isConnected) return undefined;
        return {
          candidates: () => [trigger.isConnected && trigger.ownerDocument === this.ownerDocument ? trigger : null],
          isCurrent: () => !this.open,
        };
      },
    });
    this.overlayInteractive = interactive;
    return true;
  }

  #deactivateOverlayInternal(): void {
    this.#disposePositioning();
    this.#releaseContainingBlockEscape();
    this.activeTargetSnapshot = null;
    this.modalSurface.hide();
    this.overlay?.deactivate();
    this.overlay = undefined;
    this.overlayInteractive = undefined;
    this.focusReturnTarget = null;
  }

  private onBackdropClick = (): void => {
    if (!this.lightDismiss) return;
    this.overlay?.dismissBackdrop();
  };

  private onDefaultSlotChange = (): void => {
    this.hasSlotContent = hasSlotContent(this);
  };

  #ownsDirectionalKeys(event: KeyboardEvent): boolean {
    return keyEventOwnedByInnerControl(event, { container: this });
  }

  private onInteractiveScopeKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Tab' || shouldIgnoreNavigationKey(event) || !this.open) return;
    if (!this.overlay?.isTopmost()) return;
    const popover = this.renderRoot.querySelector<HTMLElement>('[part="popover"]');
    if (!popover) return;
    const target = this.interactiveKeyboardTarget;
    if (!target) return;
    const panelFocusable = collectFocusableElements(popover);
    const targetFocusable = collectFocusableElements(target);
    if (panelFocusable.length === 0 && targetFocusable.length === 0) {
      event.preventDefault();
      popover.focus();
      return;
    }

    const active = activeFocusFromHost(this);
    const panelIndex = findActiveIndex(panelFocusable, active);
    const targetIndex = findActiveIndex(targetFocusable, active);
    const destination =
      panelIndex >= 0
        ? event.shiftKey && panelIndex === 0
          ? targetFocusable.at(-1) ?? panelFocusable.at(-1)
          : !event.shiftKey && panelIndex === panelFocusable.length - 1
          ? targetFocusable[0] ?? panelFocusable[0]
          : undefined
        : targetIndex >= 0
        ? event.shiftKey && targetIndex === 0
          ? panelFocusable.at(-1) ?? targetFocusable.at(-1)
          : !event.shiftKey && targetIndex === targetFocusable.length - 1
          ? panelFocusable[0] ?? targetFocusable[0]
          : undefined
        : active === popover && !event.shiftKey
        ? undefined
        : event.shiftKey
        ? targetFocusable.at(-1) ?? panelFocusable.at(-1)
        : panelFocusable[0] ?? targetFocusable[0];
    if (!destination) return;
    event.preventDefault();
    destination.focus();
  };

  private onPopoverKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.shiftKey || shouldIgnoreActivationKey(event)) return;
    if (this.#ownsDirectionalKeys(event)) return;

    const rtl = this.effectiveDirection === 'rtl';
    const forwardKey = rtl ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey = rtl ? 'ArrowRight' : 'ArrowLeft';
    if (event.key === forwardKey) {
      event.preventDefault();
      this.next();
    } else if (event.key === backwardKey) {
      event.preventDefault();
      this.back();
    }
  };

  private formatProgressNumber(value: number): string {
    try {
      return getPlainNumberFormat(this.effectiveLocale).format(value);
    } catch {
      return String(value);
    }
  }

  override render(): TemplateResult {
    const step = this.open ? this.steps[this.activeIndex] : undefined;
    if (!step) return html``;

    const total = this.steps.length;
    const isLastStep = this.activeIndex >= total - 1;
    const headingName = step.heading.trim();
    // Presence-based, matching lr-dialog's `hostAriaLabel !== null` test: `aria-label=""` is the
    // author declaring the panel has no accessible name, which is a different statement from not
    // declaring one. Whitespace joins the empty case because it cannot yield an
    // accessible name either.
    const authoredName = this.accessibleLabel;
    const useHeading = authoredName === null && headingName.length > 0;
    const fallbackName = this.localize('tourStepOf', undefined, {
      current: this.formatProgressNumber(this.activeIndex + 1),
      total: this.formatProgressNumber(total),
    });
    const panelName = authoredName?.trim() ?? fallbackName;
    const hasBodyContent = this.hasSlotContent || !!step.content;
    const describedBy = [hasBodyContent ? this.bodyId : '', this.withoutProgress ? '' : this.progressTextId]
      .filter((id) => id.length > 0)
      .join(' ');

    return this.nativeModal.render(html`<svg part="backdrop" aria-hidden="true" @click=${this.onBackdropClick}>${!this.unanchored
      ? svg`<defs><mask id=${this.maskId}><rect x="0" y="0" width="100%" height="100%" fill="white"></rect><rect class="cutout" x="0" y="0" width="0" height="0" fill="black"></rect></mask></defs>`
      : nothing}<rect class="scrim" x="0" y="0" width="100%" height="100%" mask=${this.unanchored ? nothing : `url(#${this.maskId})`}></rect></svg><div
      part="spotlight"
      aria-hidden="true"
      ?hidden=${this.unanchored || !this.spotlightPositioned}
    ></div>${keyed(
      JSON.stringify([this.activeIndex, step.stepId]),
      html`<div
        part="popover"
        data-lr-glass-surface="scroll"
        role=${this.nativeModal.requested ? nothing : 'dialog'}
        aria-modal=${this.nativeModal.requested ? nothing : step.interactiveTarget ? 'false' : 'true'}
        tabindex="-1"
        aria-label=${this.nativeModal.requested || useHeading ? nothing : panelName}
        aria-labelledby=${!this.nativeModal.requested && useHeading ? this.headingId : nothing}
        aria-describedby=${this.nativeModal.requested ? nothing : describedBy || nothing}
        ?data-unanchored=${this.unanchored}
        @keydown=${this.onPopoverKeyDown}
      ><span class="glass-scroll-layer" aria-hidden="true"></span><div part="popover-content"><span id=${this.headingId} part="heading" ?hidden=${!headingName}>${step.heading}</span><div id=${this.bodyId} part="body" ?hidden=${!hasBodyContent}><slot @slotchange=${this.onDefaultSlotChange}></slot>${this.hasSlotContent ? nothing : step.content ?? ''}</div>${!this.withoutProgress
        ? html`<div part="progress"><span part="progress-text" id=${this.progressTextId}>${fallbackName}</span><span class="dots">${this.steps.map(
            (_s, index) =>
              html`<span
                part="progress-dot"
                aria-hidden="true"
                ?data-current=${index === this.activeIndex}
              ></span>`,
          )}</span></div>`
        : nothing}<div part="footer">${!step.hidePrevious
        ? html`<button
            part="previous-button"
            type="button"
            ?disabled=${this.activeIndex === 0}
            @click=${this.back}
          >${this.localize('previous')}</button>`
        : nothing}<button part="skip-button" type="button" @click=${this.skip}>${this.localize('tourSkip')}</button><button part="next-button" type="button" @click=${this.next}>${this.localize(isLastStep ? 'tourDone' : 'next')}</button></div></div>${this.nativeModal.renderHelperSlot()}</div>`,
    )}`, { label: useHeading ? null : panelName, labelledBy: useHeading ? this.headingId : null, describedBy });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-tour': LyraTour;
  }
}
