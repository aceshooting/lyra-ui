import { finiteCount } from '../../../internal/numbers.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { declaredDefaultConverter, literalSetConverter, optionalStringConverter } from '../../../internal/converters.js';
import { checkIcon } from '../../../internal/icons.js';
import { OwnedMutationObserver, OwnedResizeObserver, readInlineSize } from '../../../internal/owned-observer.js';
import { requestLayoutPass } from '../../../internal/layout-pass.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraVariant } from '../../../internal/variants.js';
import { LYRA_VARIANT_VALUES } from '../../../internal/variant-values.js';
import { CustomElementUpgradeObserver } from '../../../internal/custom-element-upgrade-observer.js';
import type { LyraStep } from './step.class.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { SnapshotProperty } from '../../../internal/collection-source-tracker.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { holdFocus } from '../../../internal/control-focus-repair.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { isRtl } from '../../../internal/rtl.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { hasAuthoredExclusion } from '../../../internal/accessibility-exposure.js';
import { isAriaTrue } from '../../../internal/aria-values.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import {
  OrientationBreakpointController,
  type BreakpointBasis,
} from '../../../internal/orientation-breakpoint.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import {
  isRepeatedActivationKey,
  shouldIgnoreNavigationKey,
} from '../../../internal/key-guards.js';
import {
  observeScrollOverflow,
  SCROLL_OVERFLOW_ATTRIBUTE,
} from '../../../internal/scroll-overflow.js';
import { scrollOverflowFadeStyles } from '../../../internal/scroll-overflow.styles.js';
import { styles } from './stepper.styles.js';
import { getPlainListFormat, getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import { isComposedFocusAvailable } from '../../../internal/focus-navigation.js';
import { collectComposedFocusTargets } from '../../../internal/focus-traversal.js';
import { mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import { acquireResolvedAriaRelationship, HostDescriptionController, type ResolvedAriaRelationshipLease } from '../../../internal/aria-controls.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { isElementNode, isShadowRoot } from '../../../internal/dom-guards.js';
import { getRootNodeOf } from '../../../internal/safe-dom-read.js';
import { findDeclarativeAction, isDeclarativeActionInert } from '../../../internal/declarative-overlay-action.js';
import { asciiWhitespaceTokens } from '../../../internal/ascii-whitespace.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_stepperStateError, LYRA_DEFAULT_stepperStateLocked, LYRA_DEFAULT_stepperStatePending, LYRA_DEFAULT_stepperStepPosition, LYRA_DEFAULT_stepperSteps } from '../../../internal/default-strings/layout.generated.js';
import { LYRA_DEFAULT_stepperStateCompleted } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type LyraStepState = 'pending' | 'current' | 'completed' | 'error';

export interface LyraStepperOrientationChangeDetail {
  orientation: LyraOrientation;
}

export interface LyraStepItem {
  /** Stable business identity for this step. Duplicate IDs are valid occurrences and are
   * disambiguated by their zero-based collection index. */
  stepId: string;
  /** Nonblank text used as the step's visible and accessible name. */
  label: string;
  /** Progress state. Availability is independent so a disabled step retains its progress. */
  state: LyraStepState;
  /** Excludes this step from activation and roving focus without changing `state`. */
  disabled?: boolean | undefined;
  /** Optional native `title` tooltip for this step -- e.g. explaining why a disabled step is
   *  locked. Renders on the step's button, or on the non-interactive item that replaces it while
   *  `readonly`. Omit for no `title` attribute at all (not an empty string). */
  title?: string | undefined;
  /** Optional leading topic glyph for this step (e.g. a payment icon on a "Payment" step) --
   *  same `LyraPaletteItem`/`MentionItem`/`LyraSegmentedItem` precedent: intentionally general content
   *  (a `TemplateResult`, an emoji string, etc.), not a square-icon-only field. Rendered
   *  additionally to, never instead of, the state-driven index chip/checkmark -- the icon
   *  identifies the step's topic, the chip/checkmark identifies its state. It is inert and hidden
   *  from assistive technology, so it never supplies a second action or accessible name. */
  icon?: unknown;
}

/** Layout axis of a stepper. `auto` lays the steps in a row and stacks them when the stepper is too
 *  narrow to give each step room. */
export type LyraStepperOrientation = LyraOrientation | 'auto';

/** An unsupported or removed axis attribute falls back to the declared default. */
const STEPPER_ORIENTATION = literalSetConverter<LyraStepperOrientation>(['horizontal', 'vertical', 'auto'], 'horizontal');
const NARROW_ORIENTATION = literalSetConverter<LyraOrientation>(['horizontal', 'vertical'], 'vertical');
const BREAKPOINT_BASIS = literalSetConverter<BreakpointBasis>(['container', 'viewport'], 'container');
const STEP_VARIANT = literalSetConverter<LyraVariant>(LYRA_VARIANT_VALUES, 'brand');

function stepName(step: LyraStep): string {
  return typeof step.name === 'string' ? step.name : (step.getAttribute('name') ?? '');
}

function stepFlag(step: LyraStep, flag: 'completed' | 'disabled' | 'loading'): boolean {
  const value = step[flag];
  return typeof value === 'boolean' ? value : step.hasAttribute(flag);
}

function stepVariant(step: LyraStep): LyraVariant {
  return STEP_VARIANT.normalize(typeof step.variant === 'string' ? step.variant : step.getAttribute('variant'));
}

/** Payload of `lr-before-step-change` and `lr-step-change` in child-driven mode. */
export interface LyraStepChangeDetail {
  /** `name` of the step becoming current. */
  name: string;
  /** `name` of the step that was current, or `null` when none was. */
  previousName: string | null;
  /** The step becoming current. */
  step: LyraStep;
  /** The step that was current, or `null` when none was. */
  previousStep: LyraStep | null;
}

export interface LyraStepperEventMap {
  'lr-step-select': CustomEvent<{ stepId: string; index: number }>;
  'lr-before-step-change': CustomEvent<LyraStepChangeDetail>;
  'lr-step-change': CustomEvent<LyraStepChangeDetail>;
  'lr-stepper-orientation-change': CustomEvent<LyraStepperOrientationChangeDetail>;
}

const STEP_STATES = new Set<LyraStepState>([
  'pending',
  'current',
  'completed',
  'error',
]);
const MAX_STEPS = 256;

interface StepperInvokerRecord {
  count: number;
  handler: (event: Event) => void;
}
const invokerRecords = new WeakMap<Document | ShadowRoot, StepperInvokerRecord>();
/** Clicks a closed shadow root answered, which its document must not answer again. */
const answeredClicks = new WeakSet<Event>();
const INVOKER_COMMANDS = new Set(['next', 'previous', 'goto']);

/** One shared listener per document (and per shadow root the document cannot see into) resolves
 *  `data-stepper="<command> [id] [args]"` invokers, which may sit anywhere on the page, inside a shadow root or inside the stepper itself.
 *  Registered while at least one stepper is connected, so importing the module has no side effect.
 *  A click a listener already prevented, or one on a disabled, `aria-disabled` or inert invoker,
 *  does nothing; so does a `next`/`previous` naming an id that is not a stepper. */
function handleInvokerClick(event: Event): void {
  if (event.defaultPrevented || answeredClicks.has(event)) return;
  const invoker = findDeclarativeAction(event.composedPath(), 'data-stepper');
  if (!invoker) return;
  const scope = event.currentTarget;
  if (isShadowRoot(scope)) {
    // Only this root's own invokers: any other is answered where it is visible.
    if (getRootNodeOf(invoker) !== scope) return;
    answeredClicks.add(event);
  }
  if (isDeclarativeActionInert(invoker)) return;
  const [rawCommand, ...rest] = [...asciiWhitespaceTokens(invoker.getAttribute('data-stepper'))];
  const command = (rawCommand ?? '').toLowerCase();
  if (!INVOKER_COMMANDS.has(command)) return;
  const root = invoker.getRootNode() as Partial<Document | ShadowRoot>;
  const named = rest[0] ? root.getElementById?.(rest[0]) ?? null : null;
  const byId = named?.localName === tag('stepper');
  // Only `goto <step name>` may omit the id; a `next`/`previous` id must name a stepper.
  if (!byId && rest.length > 0 && command !== 'goto') return;
  const target = (byId ? named : invoker.closest(tag('stepper'))) as Partial<LyraStepper> | null;
  if (typeof target?.goTo !== 'function' || typeof target.next !== 'function' || typeof target.previous !== 'function') return;
  const args = byId ? rest.slice(1) : rest;
  if (command === 'next') target.next();
  else if (command === 'previous') target.previous();
  else if (args.length > 0) target.goTo(args.join(' '));
}

/** The stepper's own shadow root when it, or one around it, is closed, so that the document sees no
 *  click target inside it. */
function hiddenRootOf(stepper: Element): ShadowRoot | undefined {
  const own = getRootNodeOf(stepper);
  for (let root = own; isShadowRoot(root); root = getRootNodeOf(root.host)) {
    if (root.mode === 'closed') return own as ShadowRoot;
  }
  return undefined;
}

function acquireInvokers(doc: Document | ShadowRoot): void {
  const existing = invokerRecords.get(doc);
  if (existing) {
    existing.count += 1;
    return;
  }
  doc.addEventListener('click', handleInvokerClick);
  invokerRecords.set(doc, { count: 1, handler: handleInvokerClick });
}

function releaseInvokers(doc: Document | ShadowRoot): void {
  const record = invokerRecords.get(doc);
  if (!record) return;
  record.count -= 1;
  if (record.count > 0) return;
  doc.removeEventListener('click', record.handler);
  invokerRecords.delete(doc);
}

/** Creates the bounded, realm-neutral snapshot used by rendering, focus, and event correlation.
 * Duplicate step IDs remain valid occurrences because `lr-step-select` also publishes their
 * zero-based index. */
function snapshotSteps(value: unknown, reportOmitted: (count: number) => void): readonly Readonly<LyraStepItem>[] {
  try {
    if (!Array.isArray(value)) return Object.freeze([]);
  } catch {
    return Object.freeze([]);
  }

  const normalized: Readonly<LyraStepItem>[] = [];
  let length = 0;
  try {
    const sourceLength = finiteCount(value.length);
    length = Math.min(sourceLength, MAX_STEPS);
    reportOmitted(sourceLength - length);
  } catch {
    return Object.freeze(normalized);
  }
  for (let index = 0; index < length; index += 1) {
    try {
      const candidate: unknown = value[index];
      if (!candidate || typeof candidate !== 'object') continue;
      const record = candidate as Record<string, unknown>;
      const stepId = record['stepId'];
      const label = record['label'];
      const state = record['state'];
      const disabled = record['disabled'];
      const title = record['title'];
      const icon = record['icon'];
      if (
        typeof stepId !== 'string' ||
        stepId.length === 0 ||
        stepId !== stepId.trim() ||
        typeof label !== 'string' ||
        label.trim() === '' ||
        typeof state !== 'string' ||
        !STEP_STATES.has(state as LyraStepState) ||
        (disabled !== undefined && typeof disabled !== 'boolean') ||
        (title !== undefined && typeof title !== 'string')
      ) {
        continue;
      }
      normalized.push(
        Object.freeze({
          stepId,
          label,
          state: state as LyraStepState,
          ...(disabled !== undefined ? { disabled } : {}),
          ...(title !== undefined ? { title } : {}),
          ...(icon !== undefined ? { icon } : {}),
        })
      );
    } catch {
      // One hostile record must not reject the component's entire update.
    }
  }
  return Object.freeze(normalized);
}

/**
 * `<lr-stepper>` — ordered multi-step wizard/form navigation: label + index per step,
 * current/completed/locked/error state, click-to-jump. Mirrors `wa-stepper`, whose `wa-step`
 * children are `<lr-step>`; the stepper has two authoring modes.
 *
 * Data-driven mode: fully controlled, like `lr-table`'s `columns`/`rows` --
 * it never mutates `steps` itself; a click or Enter/Space on a non-disabled step fires a
 * non-cancelable `lr-step-select`, and the host decides whether/how `steps` changes in response.
 *
 * Child mode: with an empty `steps` array and `<lr-step>` children, the stepper owns the current
 * step. `active` names it (the first step when unset or unmatched), `goTo(name)`, `next()` and
 * `previous()` move it, and each move first emits a cancelable `lr-before-step-change` (a
 * `preventDefault()` veto keeps the current step) and then `lr-step-change`, and announces the new
 * position politely. `linear` stops a step being reached until every step before it is
 * `completed`; later steps render locked. `clickable` adds buttons with one roving tab stop
 * (Left/Right swapped under RTL, Up/Down while stacked, Home/End). An `aria-hidden="true"` step
 * keeps its number without a button. Without `clickable`, only methods and invokers move the step.
 * The navigation landmark then becomes a labelled group. Any element on the page with
 * `data-stepper="next <id>"`, `"previous <id>"` or `"goto <id> <step-name>"` drives the stepper
 * whose `id` it names when clicked. `label` names the group. The array mode wins
 * while `steps` is non-empty.
 *
 * `orientation="auto"` lays the steps in a row and stacks them whenever the stepper's own measured
 * width cannot give every step about 6em, so a phone-width container stacks without any breakpoint.
 *
 * An opt-in `orientationBreakpoint` (unset by default) makes the effective
 * layout/navigation axis respond to a measured inline size instead of only the authored
 * `orientation`: below that width (a pixel number or a `px`/`rem`/`em` CSS length), `narrowOrientation`
 * becomes effective; at/above it, `orientation` does. This mirrors `<lr-multi-split>`'s identically-named
 * `orientationBreakpoint`/`narrowOrientation`/`orientationBreakpointBasis` contract. Under the default
 * `orientationBreakpointBasis="container"` the breakpoint is measured on this stepper's own
 * `[part="base"]` inline size via `ResizeObserver`, so a stepper placed in a narrow split pane or
 * dialog still responds correctly even in a wide window; `orientationBreakpointBasis="viewport"`
 * instead evaluates `matchMedia('(max-width: <breakpoint>)')`, needed when the stepper has a fixed
 * width in a row that stacks at a shared breakpoint. The effective axis is exposed via the
 * `effectiveOrientation` getter, a `data-effective-orientation` host attribute (only present while
 * the breakpoint feature is active or `orientation` is `auto`), and `lr-stepper-orientation-change`.
 * A hidden stepper (`display: none` on it or an ancestor) keeps its current axis until it renders
 * again, and the initial axis is never reported as a change.
 *
 * An opt-in `readonly` (false by default) turns the same data into a passive
 * progress display: every step renders as a non-interactive item rather than a button, so no step
 * takes a tab stop and no `lr-step-select` is emitted. (A read-only horizontal strip that actually
 * overflows moves the single tab stop onto its own scroll container instead, so its off-screen
 * steps stay keyboard-reachable.) It is deliberately *not* a disabled
 * treatment -- `disabled` says "you may not do this", read-only says "there is nothing to do here"
 * -- so read-only steps keep normal opacity and every state glyph, current-step marker and
 * `--lr-stepper-*` custom property.
 *
 * @customElement lr-stepper
 * @event lr-step-select - Fired on click, or Enter/Space while focused, on a non-`disabled`
 *   step. Never fired while `readonly`. `detail: { stepId, index }`; the index disambiguates
 *   legitimate duplicate step IDs.
 *   Not cancelable: this component is fully controlled (mirrors
 *   `lr-table`'s `columns`/`rows` contract) and takes no default action of its own on selection
 *   (it never mutates `steps`), so there is no real veto point for `preventDefault()` to gate.
 * @event lr-stepper-orientation-change - `detail: { orientation }`, fired when an enabled
 *   `orientationBreakpoint`, or `orientation="auto"`, changes the effective layout/navigation axis.
 * @event lr-before-step-change - Child mode. Cancelable; `detail: { name, previousName, step,
 *   previousStep }`, fired before `active` changes. `preventDefault()` keeps the current step.
 * @event lr-step-change - Child mode. `detail` as `lr-before-step-change`; fired after `active`
 *   changed and the steps re-rendered. Also fires, without a preceding request, when hiding the
 *   current step moves `active` to a neighbouring step.
 * @slot - Child mode: one or more `<lr-step>` elements.
 * @csspart stepper - Child mode: the outer wrapper, a `<nav>` landmark while `clickable`, otherwise
 *   a labelled `role="group"`.
 * @csspart summary - Child mode: visually hidden "Step X of Y" text for assistive technology.
 * @csspart steps - Child mode: the list element that lays out the steps; the same node as `base`.
 * @csspart base - The root wrapper, and the horizontally scrolling track. Takes `tabindex="0"`
 *   only while `readonly` and genuinely overflowing, so an otherwise keyboard-unreachable
 *   read-only strip can still be scrolled; style that state with `::part(base):focus-visible`.
 *   In child mode it is the never-clipped step list, with no edge fade and no scroll stop.
 * @csspart step-item - The `role="listitem"` wrapper for one step.
 * @csspart step - A single step button, or a non-interactive `<div>` carrying the same part while
 *   `readonly`.
 * @csspart step-icon - Optional inert, aria-hidden leading topic glyph supplied by the item's
 *   `icon` field; content may have a natural aspect ratio and is not restricted to a square icon.
 *   Rendered additionally to, never instead of, `step-index`/`step-check`.
 * @csspart step-index - The numbered index chip, shown for `pending`/`current`/`error` steps.
 * @csspart step-check - The completed-checkmark glyph, shown for `completed` steps instead of `step-index`.
 * @csspart step-label - The step's label text.
 * @cssprop [--lr-stepper-marker-size=var(--lr-size-2rem)] - Child mode: diameter of each step's marker.
 * @cssprop [--lr-stepper-connector-color=var(--lr-color-neutral-fill-normal)] - Child mode: color of the
 *   line after a step that is not completed.
 * @cssprop [--lr-stepper-connector-active-color] - Child mode: color of the line after a completed
 *   step; unset, it follows that step's variant.
 * @cssprop [--lr-stepper-connector-width=var(--lr-border-width-medium)] - Child mode: line thickness.
 * @cssprop [--lr-stepper-connector-gap=var(--lr-size-0-35em)] - Child mode: gap between a marker and
 *   the line on both sides.
 * @cssprop [--lr-stepper-step-gap=var(--lr-space-m)] - Child mode: space between steps while stacked.
 * @cssprop [--marker-size=var(--lr-size-2rem)] - Child mode: compatibility fallback alias of
 *   `--lr-stepper-marker-size` (`--lr-stepper-marker-size` wins when both are set).
 * @cssprop [--connector-color=var(--lr-color-neutral-fill-normal)] - Child mode: compatibility
 *   fallback alias of `--lr-stepper-connector-color` (`--lr-stepper-connector-color` wins when both
 *   are set).
 * @cssprop [--connector-color-active] - Child mode: compatibility fallback alias of
 *   `--lr-stepper-connector-active-color` (`--lr-stepper-connector-active-color` wins when both are
 *   set).
 * @cssprop [--connector-width=var(--lr-border-width-medium)] - Child mode: compatibility fallback
 *   alias of `--lr-stepper-connector-width` (`--lr-stepper-connector-width` wins when both are set).
 * @cssprop [--connector-gap=var(--lr-size-0-35em)] - Child mode: compatibility fallback alias of
 *   `--lr-stepper-connector-gap` (`--lr-stepper-connector-gap` wins when both are set).
 * @cssprop [--gap=var(--lr-space-m)] - Child mode: compatibility fallback alias of
 *   `--lr-stepper-step-gap`, the space between stacked steps (`--lr-stepper-step-gap` wins when
 *   both are set). In a row the connectors span the space between steps, which share the width
 *   evenly.
 * @cssstate completed - Every step is completed (child mode: every `<lr-step>` is `completed`; data
 *   mode: every item's `state` is `completed`).
 * @cssstate loading - Child mode: at least one `<lr-step>` is `loading`.
 * @cssstate stacked - The steps are laid out vertically, by `orientation="vertical"`, an
 *   `orientationBreakpoint` or an `auto` stepper too narrow for a row.
 * @cssprop [--lr-scroll-fade-size=2rem] - Width of each decorative horizontal overflow fade.
 * @cssprop [--lr-stepper-justify=normal] - Alignment of the steps along the stepper while they fit: `start`,
 *   `center`, `end` or a `space-*` keyword. Overflowing steps stay aligned to the start.
 * Pointer-state hooks use inline `var()` fallbacks rather than a `:host` declaration, so they
 * inherit from the stepper or any ancestor without retheming another state.
 * @cssprop [--lr-stepper-hover-bg=var(--lr-color-brand-quiet)] - Background of a hovered,
 *   non-disabled step.
 * @cssprop [--lr-stepper-step-padding=var(--lr-space-2xs)] - Padding of each step target.
 * @cssprop [--lr-stepper-step-radius=var(--lr-radius)] - Corner radius of each step target.
 * @cssprop [--lr-stepper-step-min-block-size=auto] - Minimum step target block size.
 * @cssprop [--lr-stepper-step-color=var(--lr-color-text-quiet)] - Resting step text color.
 * @cssprop [--lr-stepper-hover-color=var(--lr-color-text)] - Text color of a hovered,
 *   non-disabled step.
 * @cssprop [--lr-stepper-active-bg=color-mix(in oklab, var(--lr-stepper-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Background of a pressed, non-disabled step.
 * @cssprop [--lr-stepper-active-color=var(--lr-color-text)] - Text color of a pressed,
 *   non-disabled step.
 * @cssprop [--lr-stepper-current-color=var(--lr-color-text)] - Text color of the `current` step.
 *   Declared as an inline `var()` fallback (never on `:host`), so setting it on the element or an
 *   ancestor recolors only the current step without hijacking the library-wide `--lr-color-text` token.
 * @cssprop [--lr-stepper-current-font-weight=var(--lr-font-weight-semibold)] - Font weight of the
 *   `current` step's label. `::part(step)[data-state='current']` is invalid CSS (an attribute
 *   selector cannot follow `::part`), so this is the only way to change just the current step's
 *   boldness without hijacking the library-wide `--lr-font-weight-semibold` token.
 * @cssprop [--lr-stepper-error-color=var(--lr-color-danger)] - Text color of an `error` step.
 * @cssprop [--lr-stepper-index-bg=var(--lr-color-neutral-fill-normal)] - Background of a step's
 *   `[part='step-index']` outside the current and error states.
 * @cssprop [--lr-stepper-index-border=none] - Border shorthand of a step's index circle (for example
 *   `2px solid currentColor`); the circle keeps its size.
 * @cssprop [--lr-stepper-current-index-border=var(--lr-stepper-index-border,none)] - Border of the `current` step's index.
 * @cssprop [--lr-stepper-error-index-border=var(--lr-stepper-index-border,none)] - Border of an `error` step's index.
 * @cssprop [--lr-stepper-index-color=var(--lr-color-neutral-on-normal)] - Text color of that index.
 * @cssprop [--lr-stepper-error-index-bg=var(--lr-color-neutral-fill-normal)] - Background of an
 *   `error` step's index.
 * @cssprop [--lr-stepper-error-index-color=var(--lr-color-neutral-on-normal)] - Text color of an
 *   `error` step's index.
 * @cssprop [--lr-stepper-check-color=var(--lr-color-success)] - Color of a completed step's
 *   `[part='step-check']` mark.
 * @cssprop [--lr-stepper-current-index-bg=var(--lr-color-brand)] - Background of the `current` step's
 *   numbered index chip (`step-index`).
 * @cssprop [--lr-stepper-current-index-color=var(--lr-color-on-brand)] - Text color of the `current`
 *   step's numbered index chip.
 * @status stable
 * @since 4.0.0
 */
export class LyraStepper extends LyraElement<LyraStepperEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    stepperStateCompleted: LYRA_DEFAULT_stepperStateCompleted,
    stepperStateError: LYRA_DEFAULT_stepperStateError,
    stepperStateLocked: LYRA_DEFAULT_stepperStateLocked,
    stepperStatePending: LYRA_DEFAULT_stepperStatePending,
    stepperStepPosition: LYRA_DEFAULT_stepperStepPosition,
    stepperSteps: LYRA_DEFAULT_stepperSteps,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = eventCollectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-before-step-change',
    'lr-step-change',
  ]);
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-before-step-change': Object.freeze(['step', 'previousStep']),
    'lr-step-change': Object.freeze(['step', 'previousStep']),
  });

  static override styles = [LyraElement.styles, scrollOverflowFadeStyles, styles];

  private omitted = 0;
  private readonly stepsSnapshot = new SnapshotProperty<readonly Readonly<LyraStepItem>[]>(
    Object.freeze([]),
    value => {
      this.omitted = 0;
      return snapshotSteps(value, count => { this.omitted = count; });
    },
  );

  /** Input positions beyond the 256-position limit on the latest assignment. */
  get omittedSteps(): number { return this.omitted; }

  /** Ordered step data. Never mutated by this component -- see the class doc's controlled-
   *  component contract. Empty (the default) renders nothing. Each step's optional `title`
   *  renders as a native `title` tooltip on that step -- e.g. to explain why a `disabled` step is
   *  locked. */
  @property({ attribute: false })
  get steps(): readonly LyraStepItem[] {
    return this.stepsSnapshot.read();
  }
  set steps(value: readonly LyraStepItem[]) {
    this.stepsSnapshot.assign(this, 'steps', value);
  }

  /** `'horizontal'` (the default) lays steps out in a row (Left/Right, RTL-aware, to navigate);
   *  `'vertical'` stacks them (Up/Down navigate instead, no RTL swap needed); `'auto'` lays them in
   *  a row and stacks them whenever the stepper's measured inline size cannot give each step about
   *  6em (plus the gaps), so a narrow container or a phone stacks with no breakpoint to author.
   *  `'auto'` measures the stepper, so a server-rendered one starts as a row. The *authored* axis
   *  used at/above `orientationBreakpoint` (or always, when that's unset) -- see
   *  `effectiveOrientation` for the live axis actually in effect. An unsupported value, from
   *  markup or script, resolves to `'horizontal'`.
   *  @default 'horizontal' */
  @property({ reflect: true, converter: STEPPER_ORIENTATION })
  orientation: LyraStepperOrientation = 'horizontal';

  /** Opt-in inline-size breakpoint, measured on `[part="base"]`. Below it, `narrowOrientation`
   *  becomes effective instead of `orientation`. Unset (the default): the
   *  authored `orientation` always applies.
   *
   *  Accepts a bare pixel number (`500`, `'500'`), an explicit `px` length (`'500px'`), a `rem`
   *  length (`'31.25rem'`) or an `em` length (`'3em'`). Under the default
   *  `orientationBreakpointBasis="container"`, `rem` resolves against the **document root**'s
   *  computed font size -- the rule a `@container` query follows, and *not* a `@media` query's --
   *  while `em` resolves against this element's own computed font size. The length is re-resolved
   *  on every measurement, never cached, so browser zoom, a user font-size preference or an app
   *  base-size token change are picked up with no invalidation step. To stay in step with a
   *  sibling `@media (max-width: …rem)` rule, use `orientationBreakpointBasis="viewport"`, which
   *  hands the length to the browser instead; see that property for why the two differ.
   *
   *  Any other value -- `%`, `vw`, `calc()`, `'auto'`, an unparseable string -- behaves exactly as
   *  unset (no responsive observation at all), rather than as an armed breakpoint that can never
   *  be crossed. Set `orientationBreakpointBasis="viewport"` for a viewport-relative breakpoint
   *  instead. */
  @property({ attribute: 'orientation-breakpoint', converter: optionalStringConverter }) orientationBreakpoint?:
    | number
    | string;

  /** Which box `orientationBreakpoint` measures. `'container'` (the default) observes this
   *  stepper's own `[part="base"]` inline size via `ResizeObserver`, comparing strictly `<`.
   *  `'viewport'` instead evaluates `matchMedia('(max-width: <breakpoint>)')`, which is inclusive
   *  (`<=`) -- native `max-width` semantics, deliberately, so the crossing point matches a CSS
   *  `@media` rule authored with the same length exactly.
   *
   *  A stepper given a fixed width in a row layout cannot react to that row stacking by measuring
   *  itself -- its own width never changes. That case requires `'viewport'`, which also lets the
   *  browser resolve a `rem` breakpoint with real `@media` semantics. An unsupported value, from
   *  markup or script, resolves to `'container'`.
   *  @default 'container' */
  @property({ reflect: true, converter: BREAKPOINT_BASIS, attribute: 'orientation-breakpoint-basis' })
  orientationBreakpointBasis: BreakpointBasis = 'container';

  /** Layout/navigation axis used below `orientationBreakpoint`. An unsupported value, from markup or
   *  script, resolves to `'vertical'`.
   *  @default 'vertical' */
  @property({ reflect: true, converter: NARROW_ORIENTATION, attribute: 'narrow-orientation' })
  narrowOrientation: LyraOrientation = 'vertical';

  /** When true, allows step labels to wrap when the effective orientation is vertical. The
   *  default preserves the single-line labels; horizontal
   *  labels remain single-line even when this property is enabled. */
  @property({ type: Boolean, reflect: true, attribute: 'wrap-labels' })
  wrapLabels = false;

  /** Turns the strip into a passive progress display. Each step renders as a non-interactive
   *  `role="listitem"` item instead of a button: no `tabindex`, no `aria-disabled`, no click or
   *  Enter/Space activation, and therefore no `lr-step-select` at all. Everything that describes
   *  *progress* is kept untouched -- the index chip, the completed checkmark, the optional topic
   *  icon, the per-step `title`, `aria-current="step"` on the current step, and every
   *  `--lr-stepper-*` custom property.
   *
   *  Deliberately not `disabled` styling: `disabled` says "you may not do this", read-only says
   *  "there is nothing to do here", so a read-only step keeps normal opacity and simply loses its
   *  pointer cursor (the same bargain `lr-slider` and `lr-rating` strike for their own `readonly`).
   *  A per-step `disabled` flag is inert while read-only for the same reason -- there is no
   *  activation left for it to gate, so it contributes no dimming either.
   *
   *  No *step* takes a tab stop: roving tabindex exists to give a composite *control* exactly one
   *  entry point, and a passive list is not a control. The one exception is the scroll container
   *  itself -- a read-only horizontal strip that genuinely overflows gives `[part="base"]`
   *  `tabindex="0"` so its hidden steps stay reachable by keyboard (see `syncScrollTabStop()`);
   *  a strip that fits, or a vertical one, still takes no tab stop at all. */
  @property({ type: Boolean, reflect: true }) readonly = false;

  /** Accessible name for the `role="list"` step strip. Attribute-reflects from a host-level
   *  `aria-label` so a plain-markup consumer gets ARIA-name forwarding without setting a JS
   *  property. Unset, the list renders without an `aria-label` (the role carries no localized
   *  default name). */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  /** Accessible name when no aria-label is supplied. In child mode it names the stepper's group or
   *  navigation landmark (a localized "Steps" when unset). */
  @property({ converter: optionalStringConverter }) label?: string;

  /** Child mode: the `name` of the current `<lr-step>`. Falls back to the first visible step when
   *  unset or when it matches no visible step. Changing it from script moves the step without the veto event;
   *  `goTo()`, `next()` and `previous()` ask first. Hiding the current step moves `active` to the next
   *  reachable visible step (else the previous one) and emits `lr-step-change` without a veto.
   *  Removing the attribute restores the empty default. */
  @property({ reflect: true, converter: declaredDefaultConverter('') }) active = '';

  /** Child mode: steps must be completed in order. `next()`, `goTo()`, an invoker and a click
   *  cannot reach a step until every visible step before it is `completed`; later steps render locked. */
  @property({ type: Boolean, reflect: true }) linear = false;

  /** Enables child step buttons for clicks and Enter/Space except on `aria-hidden="true"` steps.
   *  By default, only the methods and `data-stepper` invokers move the step. */
  @property({ type: Boolean, reflect: true }) clickable = false;

  private childSteps: LyraStep[] = [];
  private readonly stepUpgrades = new CustomElementUpgradeObserver(() => {
    if (this.isConnected) this.syncChildSteps();
  });
  private focusedChildStep?: LyraStep;
  /** The step last rendered as current, so hiding it can be reported as a forced move. */
  private currentChildStep?: LyraStep;
  private stepChangeVersion = 0;
  private readonly stepperInternals = attachInternalsSafely(this);
  @state() private childCount = 0;
  private readonly announcements = new AnnouncementSinkController(this);
  /** Light-DOM observer for `<lr-step>` children, armed only while `steps` is empty so data-driven
   *  steppers pay zero MutationObserver cost. */
  private readonly childStepsObserver = new OwnedMutationObserver(this, (records) => {
    const own = records.some((record) => {
      const target = record.target as Element;
      if (record.attributeName === 'hidden' || record.attributeName === 'aria-hidden')
        return target.parentElement === this && target.localName === tag('step');
      return target === this || target.closest?.(tag('stepper')) === this;
    });
    if (own) this.updateBrowserDerivedState(this.syncChildStepsNow);
  });
  private readonly autoOrientationPassKey = {};
  private autoFontSize?: number;
  private autoGap?: number;
  /** The pending pass derives the axis of a fresh mount, which is no change to report. */
  private autoPassSilent = false;
  /** ARIA idrefs do not cross a shadow boundary, so a host-authored `aria-describedby` is carried
   *  onto `[part="base"]`'s own `role="list"`, and follows later changes to it or its targets. */
  private readonly hostDescription = new HostDescriptionController(
    this, () => this.renderRoot?.querySelector<HTMLElement>('[part~="base"]') ?? null,
  );
  /** The same for `aria-labelledby`, on the element that carries the name: the group or landmark
   *  around `<lr-step>` children, otherwise the list. */
  private hostLabel?: ResolvedAriaRelationshipLease;

  private syncHostLabel(): void {
    const target = this.renderRoot.querySelector<HTMLElement>('[part="stepper"], [part="base"]');
    if (this.hostLabel) this.hostLabel.update(target);
    else this.hostLabel = acquireResolvedAriaRelationship(this, target, 'aria-labelledby');
  }

  private releaseHostLabel(): void {
    this.hostLabel?.release();
    this.hostLabel = undefined;
  }

  /** True while child mode is in effect: `<lr-step>` children and an empty `steps` array. */
  private get childMode(): boolean {
    return this.childSteps.length > 0 && this.steps.length === 0;
  }

  private get visibleChildSteps(): LyraStep[] {
    // A step can have left since the child observer last ran.
    return this.childSteps.filter((step) => step.parentNode === this && !step.hasAttribute('hidden'));
  }

  constructor() {
    super();
    // An accessor has no field initializer, so the documented defaults are reflected from here.
    this.requestUpdate('orientation', undefined);
    this.requestUpdate('orientationBreakpointBasis', undefined);
    this.requestUpdate('narrowOrientation', undefined);
    this.addEventListener('click', this.onChildClick);
    this.addEventListener('keydown', this.onChildKeyDown);
    this.addEventListener('focusin', this.onChildFocusIn);
    this.addEventListener('focusout', this.onChildFocusOut);
  }

  private syncChildStepsObserver(): void {
    if (this.isConnected && this.steps.length === 0) {
      if (!this.childStepsObserver.active) {
        this.childStepsObserver.observe(this, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['name', 'completed', 'loading', 'disabled', 'variant', 'hidden', 'inert', 'aria-hidden'],
        });
      }
    } else if (this.childStepsObserver.active) {
      this.childStepsObserver.clear();
    }
  }

  private _effectiveOrientation: LyraOrientation = 'horizontal';
  private readonly resizeFrame = new OwnedFrame(this);
  private readonly resizeObserver = new OwnedResizeObserver(this, entries => {
    const entryWidth = readInlineSize(entries[0]);
    if (this.orientation === 'auto' && !this.orientationBreakpoints.containerObservationEnabled) {
      this.scheduleAutoOrientationPass(true, entryWidth);
      return;
    }
    const width = entryWidth ?? this.orientationInlineSize();
    // A stepper hidden by display: none (its own or an ancestor's) measures 0; that is no
    // allocation to classify, so the current axis holds until it renders again.
    if (!(width > 0)) return;
    this.resizeFrame.schedule(() => {
      this.measuredInlineSize = width;
      // The text size may have changed with the allocation: measure both again.
      this.autoFontSize = undefined;
      this.autoGap = undefined;
      this.updateEffectiveOrientation(width, true);
    });
  });
  private readonlyFocusLost = false;
  private pendingStepFocus?: { stepId: string; index: number };
  @query('[part~="base"]') private baseEl?: HTMLElement;
  /** Container width seeded before the first render only when its orientation breakpoint
   *  consumes it, then refreshed on reconnect and by the allocation observer. */
  private measuredInlineSize = Number.POSITIVE_INFINITY;
  /** Owns breakpoint resolution, basis selection, and the viewport `MediaQueryList` lifecycle
   *  (including teardown on disconnect) -- see `OrientationBreakpointController`. */
  private orientationBreakpoints = new OrientationBreakpointController(
    this,
    () =>
      this.updateEffectiveOrientation(
        this.orientationInlineSize(),
        true
      )
  );

  /** Gates the horizontal [part="base"] edge fade on the track genuinely overflowing, with
   *  one-sided/RTL-aware logical-edge state -- see --lr-scroll-fade-size and stepper.styles.ts.
   *  Independent of the orientation controller above: the vertical rules zero the mask out
   *  regardless of this attribute. Stored (rather than a bare statement-expression call) so
   *  `updated()` can register each step on the controller's own `ResizeObserver` via
   *  `observeExtra()` below -- a step's own intrinsic content (a longer localized label, an icon
   *  loading in) can grow scrollWidth without [part="base"]'s own border box changing at all.
   *  The `onResize` hook re-syncs the read-only scroll tab stop from inside this controller's own
   *  (already-measured) `ResizeObserver` callback, which is the one path that flips overflow
   *  without a host update for `updated()` to ride on -- see `syncScrollTabStop()`. */
  private scrollOverflow = observeScrollOverflow(
    this,
    () => this.scrollTrack,
    () => this.syncScrollTabStop(),
    undefined,
    // Steps aligned to the end overflow the start edge, which scrollWidth does not count.
    (track) => {
      const first = track.querySelector('[part="step"]')?.getBoundingClientRect();
      const box = track.getBoundingClientRect();
      return first ? Math.max(box.left - first.left, first.right - box.right) : 0;
    }
  );

  /** The array-mode `[part="base"]` scroll track. Child mode's list is never clipped (its steps
   *  share the row and draw their own connectors), so it has no overflow to fade or scroll stop to
   *  offer, and is not observed at all. */
  private get scrollTrack(): HTMLElement | undefined {
    const base = this.baseEl;
    return base && !base.classList.contains('child-steps') ? base : undefined;
  }

  /** Whether a container-measuring observer is needed: an armed breakpoint or `orientation="auto"`. */
  private get observesContainer(): boolean {
    return this.orientationBreakpoints.containerObservationEnabled || this.orientation === 'auto';
  }

  /** The live layout/navigation axis after applying `orientationBreakpoint` -- identical to
   *  `orientation` whenever that's unset and `orientation` is not `'auto'`. See the class doc. */
  get effectiveOrientation(): LyraOrientation {
    return this._effectiveOrientation;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated && this.orientationBreakpoints.containerObservationEnabled)
      this.seedInlineSize();
    if (this.observesContainer)
      this.armResizeObserver();
    this.registerInvokers();
    // The server renders no light DOM, so a hydrating first render must reproduce that markup;
    // the child steps are read and projected right after it instead of before it.
    if (this.hasUpdated) {
      this.syncHostLabel();
      this.syncChildStepsObserver();
      this.syncChildSteps();
      if (this.orientation === 'auto') this.scheduleAutoOrientationPass(false);
    } else {
      this.seedFirstRenderState(this.seedChildStepsNow);
    }
  }

  private readonly syncChildStepsNow = (): void => this.syncChildSteps();
  /** The first read of the children derives the initial axis rather than changing it, so it never
   *  reports `lr-stepper-orientation-change`, even when hydration defers it past the first render. */
  private readonly seedChildStepsNow = (): void => this.syncChildSteps(false);

  private invokerScopes: readonly (Document | ShadowRoot)[] = [];

  private registerInvokers(): void {
    this.unregisterInvokers();
    const hiddenRoot = hiddenRootOf(this);
    this.invokerScopes = hiddenRoot ? [this.ownerDocument, hiddenRoot] : [this.ownerDocument];
    this.invokerScopes.forEach(acquireInvokers);
  }

  private unregisterInvokers(): void {
    this.invokerScopes.forEach(releaseInvokers);
    this.invokerScopes = [];
  }

  private seedInlineSize(): void {
    const hostWidth = this.getBoundingClientRect().width;
    if (hostWidth > 0) this.measuredInlineSize = hostWidth;
  }

  private readonly seedInlineSizeNow = (): void => {
    this.seedInlineSize();
    if (this.hasUpdated) this.updateEffectiveOrientation(this.orientationInlineSize(), false);
  };

  private orientationInlineSize(): number {
    const live = this.observesContainer ? this.baseEl?.clientWidth : undefined;
    return live !== undefined && live > 0 ? live : this.measuredInlineSize;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.releaseHostLabel();
    this.focusedChildStep = undefined;
    this.autoFontSize = undefined;
    this.autoGap = undefined;
    this.childStepsObserver.clear();
    this.stepUpgrades.disconnect();
    this.resetResizeObserver();
    this.unregisterInvokers();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.childStepsObserver.clear();
    this.stepUpgrades.disconnect();
    this.resetResizeObserver();
    this.unregisterInvokers();
    this.hostDescription.adopted();
    this.releaseHostLabel();
    if (this.isConnected && this.hasUpdated) {
      this.syncHostLabel();
      this.syncChildStepsObserver();
    }
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    if (this.observesContainer)
      this.armResizeObserver();
    if (this.orientation === 'auto') this.scheduleAutoOrientationPass(false);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // Children were not watched until now (before the first render, or while `steps` was in use).
    if (this.isConnected && this.steps.length === 0 && !this.childStepsObserver.active)
      this.updateBrowserDerivedState(this.seedChildStepsNow);
    if (changed.has('readonly') && this.hasUpdated) {
      // Switching to a read-only strip swaps the focused <button part=step> for a plain <div>, so
      // the focused node is removed; remember that focus was inside so it can be repaired.
      this.readonlyFocusLost = shadowFocusTarget(this)?.getAttribute('part') === 'step';
    }
    if (
      changed.has('active') ||
      changed.has('linear') ||
      changed.has('clickable') ||
      changed.has('steps') ||
      !this.hasUpdated
    ) {
      const visible = this.visibleChildSteps;
      this.applyChildState(visible);
      // Enabling `linear` (or moving `active`) can lock the focused step, whose button then
      // disables underneath focus.
      if (this.hasUpdated) this.repairChildFocus(visible);
    }
    if (changed.has('steps')) {
      const focusedStep = shadowFocusTarget(this) as HTMLElement | null;
      if (focusedStep?.getAttribute('part') === 'step') {
        this.pendingStepFocus = {
          // Every rendered step part carries data-step-id.
          stepId: focusedStep.dataset['stepId']!,
          index: Number(focusedStep.dataset['index']),
        };
      }
    }
    if (
      changed.has('orientationBreakpoint') ||
      changed.has('orientationBreakpointBasis')
    ) {
      this.orientationBreakpoints.configure(
        this.orientationBreakpoint,
        this.orientationBreakpointBasis
      );
    }
    // Property bindings can be committed after connection in the same turn. Resolve them before
    // taking the first container measurement so the initial layout uses the authored breakpoint.
    // `orientation="auto"` without a breakpoint measures in a batched layout pass after first
    // render instead of forcing `getBoundingClientRect()`/`getComputedStyle()` in `willUpdate()`.
    // Deferred past a hydrating first render, which must keep the server's unmeasured axis; the
    // late seed then re-derives the axis itself, since this update's pass below has already run.
    if (!this.hasUpdated && this.isConnected && this.orientationBreakpoints.containerObservationEnabled)
      this.seedFirstRenderState(this.seedInlineSizeNow);
    if (
      changed.has('orientation') ||
      (changed.has('steps') && this.orientation === 'auto') ||
      changed.has('narrowOrientation') ||
      changed.has('orientationBreakpoint') ||
      changed.has('orientationBreakpointBasis')
    ) {
      // Under 'viewport' basis, `configure()` just above (re-)armed `matchMedia` synchronously, so
      // `isBelow()` below already reflects a live, authoritative read -- the same "fresh
      // measurement" condition that earns an emit elsewhere.
      // That's only a genuine transition to emit for on a *later* update, though: on this
      // component's very first update `this.hasUpdated` is still false here (Lit only flips it
      // after this update completes), and `_effectiveOrientation` has no committed prior value to
      // transition away from yet, so the very first read must never emit. Under 'container' basis there's no fresh
      // read here at all -- only `measuredInlineSize`, seeded above before this first render, so
      // the first paint is already correct here too; the `ResizeObserver` callback's own fresh
      // measurement still owns every subsequent transition.
      this.updateEffectiveOrientation(
        this.orientationInlineSize(),
        this.hasUpdated && this.orientationBreakpointBasis === 'viewport'
      );
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.isConnected) this.syncHostLabel();
    this.syncChildStepsObserver();
    if (this.childMode && this.isConnected) this.announcements.current('polite');
    else this.announcements.releaseChannel('polite');
    this.syncCustomStates();
    // Each step's own intrinsic geometry (a label, image, font, or slot change) can alter scroll
    // reachability without [part="base"]'s own border box changing at all -- the primary observer
    // above only watches that one container, so every current step rides along on its single
    // ResizeObserver instance instead of a second one of its own.
    if (this.scrollTrack) {
      this.scrollOverflow.observeExtra(
        this.renderRoot.querySelectorAll('[part="step"]')
      );
    }
    // Runs after the controller's own `hostUpdated()` measurement (Lit drives every controller's
    // `hostUpdated` before the host's `updated`), so the overflow attribute it reads is this
    // render's, not the previous one's.
    this.syncScrollTabStop();
    if (
      this.orientation === 'auto' &&
      (changed.has('orientation') || changed.has('steps') || changed.has('childCount'))
    ) {
      this.scheduleAutoOrientationPass(false);
    }
    if (this.readonlyFocusLost) {
      this.readonlyFocusLost = false;
      restoreComposedFocus(
        this,
        true,
        this.renderRoot.querySelector<HTMLElement>('[part~="base"]')
      );
    }
    if (this.pendingStepFocus !== undefined) {
      const focusedOccurrence = this.pendingStepFocus;
      this.pendingStepFocus = undefined;
      const enabledIdentityMatches = [
        ...this.renderRoot.querySelectorAll<HTMLElement>('[part="step"]'),
      ].filter(
        (step) =>
          step.dataset['stepId'] === focusedOccurrence.stepId &&
          step.getAttribute('aria-disabled') !== 'true'
      );
      const retainedStep =
        enabledIdentityMatches.find(
          (step) => Number(step.dataset['index']) === focusedOccurrence.index
        ) ??
        // A unique business identity may move when the collection is reordered. Duplicate IDs
        // deliberately do not take this fallback: picking the first match would collapse two
        // legitimate occurrences and move focus to the wrong step on a data refresh.
        (enabledIdentityMatches.length === 1
          ? enabledIdentityMatches[0]
          : undefined);
      const target =
        retainedStep ??
        this.renderRoot.querySelector<HTMLElement>(
          '[part="step"][tabindex="0"]'
        );
      if (mayRestoreHostFocus(this)) {
        if (target) target.focus();
        else if (this.childMode) void this.focusStop();
        else if (!shadowFocusTarget(this)) holdFocus(this.baseEl!).focus();
      }
    }
    // Re-armed on every update: switching between the array and child templates replaces
    // [part="base"], and `orientation="auto"` needs the observer without any breakpoint.
    if (this.observesContainer) this.armResizeObserver();
    else this.resetResizeObserver();
  }

  /** Gives the horizontally scrolling `[part="base"]` its own tab stop while, and only while, it
   *  both is `readonly` and genuinely overflows.
   *
   *  A read-only strip renders every step as a plain `<div>`, so it has no tabbable descendant of
   *  any kind. A scroll container with content to scroll and nothing tabbable inside is
   *  unreachable by keyboard -- the WCAG 2.1.1 failure axe reports as
   *  `scrollable-region-focusable` -- so the container itself takes the stop. `role="list"` and
   *  its optional `aria-label` are unchanged, and `onKeyDown()` already returns early while
   *  read-only, so this is a pure scroll stop: arrow keys scroll the box natively and no roving
   *  semantics come back with it.
   *
   *  Both halves of the gate matter. While interactive, the roving tabindex already guarantees
   *  exactly one tabbable step inside, and a second stop on the container would make every
   *  stepper cost two tabs instead of one. While read-only but fitting, there is nothing to
   *  scroll to, so a stop there would be dead weight -- the same "only when it actually
   *  overflows" bargain the edge fade above already strikes, and what the browsers' own
   *  keyboard-focusable-scrollers behavior does. The vertical axis is excluded outright because
   *  its rules set `overflow: visible` on both axes (stepper.styles.ts), so that box never
   *  scrolls whatever `scrollWidth` reports.
   *
   *  Written as an attribute rather than through the template because overflow is measured, not
   *  rendered: the controller flips it from a `ResizeObserver`/content change with no state Lit
   *  could re-render from, and `[part="base"]` is a stable node across every re-render. */
  private syncScrollTabStop(): void {
    const base = this.scrollTrack;
    if (!base) return;
    const scrollable =
      this.effectiveOrientation === 'horizontal' &&
      base.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE);
    if (this.readonly && scrollable) {
      if (base.getAttribute('tabindex') !== '0') base.setAttribute('tabindex', '0');
    } else if (this.readonlyFocusLost || shadowFocusTarget(this) === base) {
      if (base.getAttribute('tabindex') !== '-1') base.setAttribute('tabindex', '-1');
    } else if (base.hasAttribute('tabindex')) {
      base.removeAttribute('tabindex');
    }
  }

  /** Classifies a measured inline size into the effective layout/navigation axis and, only on an
   *  actual transition, applies it -- mirrors `<lr-multi-split>`'s identically-shaped
   *  `updateEffectiveOrientation()`. `emitOnChange` is false for the property-driven re-derivation
   *  in `willUpdate()` (except a genuine viewport-basis transition after the first update -- see
   *  the comment in `willUpdate()`) and true for the `ResizeObserver`/`matchMedia` callbacks'
   *  own fresh measurements. */
  private updateEffectiveOrientation(
    width: number,
    emitOnChange: boolean
  ): void {
    // Normalized again here: a script write bypasses the attribute converters.
    const orientation = this.orientation;
    const next: LyraOrientation = this.orientationBreakpoints.isBelow(width)
      ? this.narrowOrientation
      : orientation === 'auto'
      ? this.autoStacks(width)
        ? 'vertical'
        : 'horizontal'
      : orientation;
    // Gated on `active` (not `resolvedOrientationBreakpoint`) so a viewport-basis breakpoint still
    // publishes this marker even though `resolved` is meaningless there -- see
    // OrientationBreakpointController's class doc.
    if (this.orientationBreakpoints.active || this.orientation === 'auto') {
      this.setAttribute('data-effective-orientation', next);
    } else {
      this.removeAttribute('data-effective-orientation');
    }
    if (next === this._effectiveOrientation) return;
    this._effectiveOrientation = next;
    for (const step of this.childSteps) step.vertical = next === 'vertical';
    this.requestUpdate();
    if (emitOnChange) {
      this.emit('lr-stepper-orientation-change', { orientation: next });
    }
  }

  /** Batches width and typography reads for `orientation="auto"` across sibling steppers so mount
   *  and resize never interleave style/layout reads with `data-effective-orientation` writes. */
  private scheduleAutoOrientationPass(emitOnChange: boolean, observedWidth?: number): void {
    if (!this.isConnected || this.orientation !== 'auto') return;
    // The first resize delivery can replace the mount's own pass before it ran.
    if (!emitOnChange) this.autoPassSilent = true;
    requestLayoutPass(this.ownerDocument, this.autoOrientationPassKey, () => {
      if (!this.isConnected || this.orientation !== 'auto') return undefined;
      const baseWidth = this.baseEl?.clientWidth;
      const liveWidth = observedWidth ?? (baseWidth && baseWidth > 0 ? baseWidth : this.getBoundingClientRect().width);
      if (!(liveWidth > 0)) return undefined;
      const view = this.ownerDocument.defaultView;
      const fontSize = view ? Number.parseFloat(view.getComputedStyle(this).fontSize) || 16 : 16;
      const gap = view && this.baseEl ? Number.parseFloat(view.getComputedStyle(this.baseEl).columnGap) || 0 : 0;
      return () => {
        if (!this.isConnected || this.orientation !== 'auto') return;
        this.measuredInlineSize = liveWidth;
        this.autoFontSize = fontSize;
        this.autoGap = gap;
        const silent = this.autoPassSilent;
        this.autoPassSilent = false;
        this.updateEffectiveOrientation(liveWidth, !silent);
      };
    });
  }

  /** Whether an `orientation="auto"` stepper stacks at this inline size: each step needs about
   *  6em to keep a short label on one line, plus the gaps between them. An unmeasured (infinite
   *  or zero) width never stacks, so the first paint is a row. */
  private autoStacks(width: number): boolean {
    if (!Number.isFinite(width) || width <= 0) return false;
    const count = this.childMode ? this.childCount : this.steps.length;
    if (count < 2) return false;
    const view = this.ownerDocument.defaultView;
    if (!view) return false;
    const fontSize = this.autoFontSize ?? (Number.parseFloat(view.getComputedStyle(this).fontSize) || 16);
    const gap = this.autoGap ?? (this.baseEl ? Number.parseFloat(view.getComputedStyle(this.baseEl).columnGap) || 0 : 0);
    return width < count * fontSize * 6 + (count - 1) * gap;
  }

  private observedBase?: HTMLElement;

  /** Creates (idempotently) and (re-)observes `[part="base"]` -- a no-op until `baseEl` exists (see
   *  `firstUpdated()`/`connectedCallback()`). */
  private armResizeObserver(): void {
    const base = this.baseEl;
    if (!base) return;
    if (this.observedBase === base && this.resizeObserver.active) return;
    this.resizeObserver.clear();
    this.resizeObserver.observe(base);
    this.observedBase = base;
  }

  private resetResizeObserver(): void {
    this.resizeFrame.cancel();
    this.resizeObserver.clear();
    this.observedBase = undefined;
  }

  // ---- Child mode (`<lr-step>` children) -------------------------------------------------------

  /** Re-reads the direct `<lr-step>` children and pushes the derived state down to them. */
  private syncChildSteps(emitOrientationChange = true): void {
    const steps = this.readChildSteps();
    for (const step of steps) this.stepUpgrades.observeElement(step);
    const hadChildren = this.childSteps.length > 0;
    this.childSteps = steps;
    const visible = this.visibleChildSteps;
    const countChanged = visible.length !== this.childCount;
    this.childCount = visible.length;
    if (hadChildren !== (steps.length > 0)) this.requestUpdate();
    const displaced = this.displacedStepChange(visible);
    if (displaced) this.active = displaced.name;
    this.applyChildState(visible);
    if (displaced) {
      void this.updateComplete.then(() => {
        if (this.isConnected && this.childMode && displaced.step === this.currentChildStep)
          this.emit('lr-step-change', displaced);
      });
    }
    this.repairChildFocus(visible);
    this.syncCustomStates();
    // The step count feeds `orientation="auto"`, so a changed count re-derives the axis too.
    if (countChanged && this.orientation === 'auto')
      this.updateEffectiveOrientation(this.orientationInlineSize(), emitOrientationChange);
  }

  /** A focused step that was removed, hidden, disabled, made inert or locked has lost (or is about
   *  to lose) focus. */
  private repairChildFocus(visible: readonly LyraStep[]): void {
    const focused = this.focusedChildStep;
    if (!focused || this.isFocusableChild(focused, visible)) return;
    this.focusedChildStep = undefined;
    void this.focusStop(focused);
  }

  /** Moves lost focus to the tab stop once it and the step `gone` have rendered, since a step's button
   *  only disables during its own update. Without a step to press, the rendered container takes it. */
  private async focusStop(gone?: LyraStep): Promise<void> {
    const owner = this.ownerDocument;
    // A step that has not upgraded yet has no updateComplete.
    await Promise.all([this.updateComplete, gone?.updateComplete]);
    // Read late: an `lr-step-change` listener can remove the step that became the stop.
    const stop = this.applyChildState();
    await stop?.updateComplete;
    if (!this.isConnected || this.ownerDocument !== owner) return;
    const preferred = (stop && this.childMode && this.clickable
      ? collectComposedFocusTargets(stop, { includeRoot: false, mode: 'programmatic' }).elements[0]
      : this.renderRoot.querySelector<HTMLElement>('[part="step"][tabindex="0"]')) ??
      holdFocus(this.renderRoot.querySelector<HTMLElement>('[part="stepper"], [part="base"]')!);
    restoreComposedFocus(this, true, preferred);
  }

  /** The visible direct `<lr-step>` children as they are now, not as the child observer last saw
   *  them, so a method called right after a synchronous DOM change acts on that change. */
  private liveVisibleChildSteps(): LyraStep[] {
    return this.readChildSteps().filter((step) => !step.hasAttribute('hidden'));
  }

  private readChildSteps(): LyraStep[] {
    return Array.from(this.children).filter(
      (child): child is LyraStep => child.localName === tag('step')
    );
  }

  /** Publishes the `completed`, `loading` and `stacked` custom states. */
  private syncCustomStates(): void {
    const child = this.childMode;
    const visible = child ? this.visibleChildSteps : [];
    const completed = child
      ? visible.length > 0 && visible.every((step) => stepFlag(step, 'completed'))
      : this.steps.length > 0 && this.steps.every((step) => step.state === 'completed');
    setCustomState(this.stepperInternals, 'completed', completed);
    setCustomState(this.stepperInternals, 'loading', visible.some((step) => stepFlag(step, 'loading')));
    setCustomState(this.stepperInternals, 'stacked', this.effectiveOrientation === 'vertical');
  }

  /** An unmatched name resolves to the first visible step. */
  private activeStepIndex(steps: readonly LyraStep[]): number {
    return Math.max(0, steps.findIndex((step) => stepName(step) === this.active));
  }

  /** When the rendered current step was just hidden, the move to the next reachable visible step
   *  (else the previous one), matching how `lr-tab-group` repairs a hidden selected tab. */
  private displacedStepChange(visible: readonly LyraStep[]): LyraStepChangeDetail | undefined {
    const previous = this.currentChildStep;
    const at = previous ? this.childSteps.indexOf(previous) : -1;
    if (!this.hasUpdated || !this.childMode || at < 0 || !previous!.hasAttribute('hidden')) return undefined;
    const boundary = this.linearBoundary(visible);
    const reachable = (step: LyraStep) => this.isReachable(step, visible.indexOf(step), boundary);
    const target = this.childSteps.slice(at + 1).find(reachable) ??
      this.childSteps.slice(0, at).reverse().find(reachable);
    return target
      ? { name: stepName(target), previousName: stepName(previous!), step: target, previousStep: previous! }
      : undefined;
  }

  /** In `linear` mode the 0-based index of the last step that may be reached. */
  private linearBoundary(steps: readonly LyraStep[]): number {
    if (!this.linear) return steps.length - 1;
    const firstIncomplete = steps.findIndex((step) => !stepFlag(step, 'completed'));
    return firstIncomplete === -1 ? steps.length - 1 : firstIncomplete;
  }

  private isReachable(step: LyraStep, index: number, boundary: number): boolean {
    return index >= 0 && index <= boundary && !stepFlag(step, 'disabled');
  }

  private reachableStep(steps: readonly LyraStep[], name: string): LyraStep | undefined {
    const index = steps.findIndex((step) => stepName(step) === name);
    const step = steps[index];
    return step && this.isReachable(step, index, this.linearBoundary(steps)) ? step : undefined;
  }

  /** Inert and aria-hidden steps still count toward progress and can be selected by name. */
  private isFocusable(step: LyraStep, index: number, boundary: number): boolean {
    return !hasAuthoredExclusion(step) && this.isReachable(step, index, boundary);
  }

  private applyChildState(steps = this.visibleChildSteps): LyraStep | undefined {
    if (!this.childMode) return;
    this.activeIndex = this.activeStepIndex(steps);
    const activeStep = steps[this.activeIndex];
    this.currentChildStep = activeStep;
    const boundary = this.linearBoundary(steps);
    const stop =
      activeStep && this.isFocusable(activeStep, this.activeIndex, boundary)
        ? activeStep
        : steps.find((step, index) => this.isFocusable(step, index, boundary));
    const vertical = this.effectiveOrientation === 'vertical';
    for (const step of this.childSteps) {
      if (step.parentNode !== this || !step.hasAttribute('hidden')) continue;
      step.active = false;
      if (isAriaTrue(step.getAttribute('aria-hidden'))) step.clickable = false;
      step.tabStop = false;
    }
    steps.forEach((step, index) => {
      step.position = index + 1;
      step.active = step === activeStep;
      step.locked = index > boundary;
      step.clickable = this.clickable && !isAriaTrue(step.getAttribute('aria-hidden'));
      step.vertical = vertical;
      step.first = index === 0;
      step.last = index === steps.length - 1;
      step.tabStop = step === stop;
      const previous = steps[index - 1];
      step.connectorStartVariant = previous && stepFlag(previous, 'completed') ? stepVariant(previous) : undefined;
    });
    return stop;
  }

  @state() private activeIndex = 0;

  /** Child mode: requests a change to the named step. Emits a cancelable `lr-before-step-change`;
   *  unless vetoed, updates `active`, emits `lr-step-change` and announces the new position. Does
   *  nothing when the step does not exist, has `hidden` or `disabled`, or is locked by `linear`. */
  goTo(name: string): void {
    if (this.steps.length > 0) return;
    const steps = this.liveVisibleChildSteps();
    const target = this.reachableStep(steps, name);
    if (!target) return;
    // The visible steps include the target, so some step always resolves as the current one.
    const previousStep = steps[this.activeStepIndex(steps)]!;
    if (target === previousStep) return;
    const active = this.active;
    const version = this.stepChangeVersion;
    const renderedPreviousStep = this.currentChildStep ?? previousStep;
    const detail: LyraStepChangeDetail = {
      name,
      previousName: stepName(previousStep),
      step: target,
      previousStep,
    };
    if (this.emit('lr-before-step-change', detail, { cancelable: true }).defaultPrevented) return;
    const canCommit = (children: readonly LyraStep[]): boolean =>
      this.steps.length === 0 && this.reachableStep(children, name) === target;
    if (this.active !== active || this.stepChangeVersion !== version) return;
    const live = this.readChildSteps();
    const liveVisible = live.filter((step) => !step.hasAttribute('hidden'));
    if (!canCommit(liveVisible)) return;
    this.childSteps = live;
    this.childCount = liveVisible.length;
    this.active = name;
    const committedVersion = ++this.stepChangeVersion;
    void this.updateComplete.then(() => {
      const visible = this.liveVisibleChildSteps();
      if (!this.isConnected || this.stepChangeVersion !== committedVersion ||
          this.active !== name || this.currentChildStep !== target ||
          target === renderedPreviousStep || !canCommit(visible)) return;
      const format = getPlainNumberFormat(this.effectiveLocale);
      const announcement = this.localize('stepperStepPosition', undefined, {
        current: format.format(visible.indexOf(target) + 1),
        total: format.format(visible.length),
      });
      this.emit('lr-step-change', {
        name,
        previousName: stepName(renderedPreviousStep),
        step: target,
        previousStep: renderedPreviousStep,
      } satisfies LyraStepChangeDetail);
      this.announcements.announcePolite(announcement);
    });
  }

  /** Child mode: goes to the visible step after the current one, if any. Reads the children as
   *  they are at the call, so a step appended or shown in the same turn counts. */
  next(): void {
    const steps = this.liveVisibleChildSteps();
    const target = steps[this.activeStepIndex(steps) + 1];
    if (target) this.goTo(stepName(target));
  }

  /** Child mode: goes back to the visible step before the current one, if any. Reads the children
   *  as they are at the call. */
  previous(): void {
    const steps = this.liveVisibleChildSteps();
    const target = steps[this.activeStepIndex(steps) - 1];
    if (target) this.goTo(stepName(target));
  }

  private ownStepOf(event: Event): LyraStep | undefined {
    const origin = event.target;
    if (!isElementNode(origin)) return undefined;
    const step = origin.closest(tag('step')) as LyraStep | null;
    return step && step.parentNode === this ? step : undefined;
  }

  private readonly onChildFocusIn = (event: FocusEvent): void => {
    this.focusedChildStep = this.ownStepOf(event);
  };

  private readonly onChildFocusOut = (event: FocusEvent): void => {
    const step = this.focusedChildStep;
    if (!step) return;
    if (event.relatedTarget) {
      this.focusedChildStep = undefined;
      return;
    }
    // A browser may drop focus while the step is still being removed, hidden or disabled, before
    // the child observer runs. Decide once that change has landed: keep a step that became
    // unavailable together with its focused control, so syncChildSteps() can repair focus, and
    // forget one that focus simply left.
    const origin = event.composedPath()[0];
    queueMicrotask(() => {
      if (this.focusedChildStep !== step) return;
      const controlLost = !isElementNode(origin) || !origin.isConnected || !isComposedFocusAvailable(origin);
      if (!controlLost || this.isFocusableChild(step, this.visibleChildSteps)) this.focusedChildStep = undefined;
    });
  };

  /** Whether `step` is still a visible child that can keep focus. */
  private isFocusableChild(step: LyraStep, visible: readonly LyraStep[]): boolean {
    return this.childMode && this.clickable && step.parentNode === this &&
      this.isFocusable(step, visible.indexOf(step), this.linearBoundary(visible));
  }

  private readonly onChildClick = (event: MouseEvent): void => {
    if (!this.childMode || !this.clickable || event.defaultPrevented) return;
    const step = this.ownStepOf(event);
    if (step && !hasAuthoredExclusion(step)) this.goTo(stepName(step));
  };

  private readonly onChildKeyDown = (event: KeyboardEvent): void => {
    if (!this.childMode || !this.clickable || event.defaultPrevented || shouldIgnoreNavigationKey(event)) return;
    const current = this.ownStepOf(event);
    if (!current) return;
    const steps = this.visibleChildSteps;
    const boundary = this.linearBoundary(steps);
    const navigable = steps.filter((step, index) => this.isFocusable(step, index, boundary));
    const target = resolveListMove(event, {
      count: navigable.length,
      current: navigable.indexOf(current),
      orientation: this.effectiveOrientation === 'vertical' ? 'vertical' : 'horizontal',
      direction: isRtl(this) ? 'rtl' : 'ltr',
      wrap: false,
      clamp: true,
      backwardFromMissing: 'first',
    });
    if (target === null) return;
    event.preventDefault();
    navigable[target]?.focus();
  };

  private renderChildren(): TemplateResult {
    const format = getPlainNumberFormat(this.effectiveLocale);
    const name = resolveAccessibleName(this, this.label, this.localize('stepperSteps'))!;
    // Bound flush: under an inherited white-space: pre* the template's own line breaks would render.
    const body = html`${this.childCount > 0 ? html`<span part="summary" class="visually-hidden"
        >${this.localize('stepperStepPosition', undefined, {
          current: format.format(this.activeIndex + 1),
          total: format.format(this.childCount),
        })}</span
      >` : nothing}<div part="base steps" class="child-steps" role="list"><slot></slot></div>`;
    // A landmark earns its keep only when its steps are buttons to navigate between.
    return this.clickable
      ? html`<nav part="stepper" aria-label=${name}>${body}</nav>`
      : html`<div part="stepper" role="group" aria-label=${name}>${body}</div>`;
  }

  /** `stepId` and `index` are those of the rendered step. `steps` can already hold others that have
   *  not rendered yet; the activation of a step that is no longer there is dropped. */
  private selectStep(stepId: string | undefined, index: number): void {
    const step = this.steps[index];
    // `readonly` is re-checked here, not only in render(): a read-only step binds no @click, but a
    // host can still dispatch a synthetic click at the part, and a passive progress display must
    // never publish a selection it has no way to have been asked for.
    if (this.readonly || !step || step.stepId !== stepId || step.disabled) return;
    this.emit('lr-step-select', {
      stepId: step.stepId,
      index,
    });
  }

  private focusStep(index: number): void {
    const button = this.renderRoot.querySelector(
      `[part="step"][data-index="${index}"]`
    ) as HTMLElement | null;
    button?.focus();
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    // A read-only strip owns no focus stop, so there is nothing to rove between and nothing to
    // activate. Returning before the preventDefault() branches below also leaves Space scrolling
    // the page and Home/End reaching whatever scroll container the list sits in, which is the
    // correct behavior for a passive list.
    if (this.readonly || e.defaultPrevented || shouldIgnoreNavigationKey(e)) return;
    const navigable = this.steps
      .map((step, index) => ({ step, index }))
      .filter(({ step }) => !step.disabled);
    if (navigable.length === 0) return;
    const focused = shadowFocusTarget(this) as HTMLElement | null;
    const focusedIndex = Number(focused?.dataset['index']);
    const currentIndex = navigable.findIndex(
      (item) => item.index === focusedIndex
    );
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (isRepeatedActivationKey(e)) return;
      this.selectStep(focused?.dataset['stepId'], focusedIndex);
      return;
    }
    const targetIndex = resolveListMove(e, {
      count: navigable.length,
      current: currentIndex,
      orientation: this.effectiveOrientation === 'vertical' ? 'vertical' : 'horizontal',
      direction: isRtl(this) ? 'rtl' : 'ltr',
      wrap: false,
      clamp: true,
      backwardFromMissing: 'first',
    });
    if (targetIndex === null) return;
    e.preventDefault();
    this.focusStep(navigable[targetIndex]!.index);
  };

  override render(): TemplateResult {
    // While a server (or a hydrating first render) cannot see the light DOM, an empty `steps`
    // renders the child-mode shell, so slotted <lr-step>s stay in the server markup.
    if (this.childMode || (this.steps.length === 0 && this.renderSlotPresence(false))) return this.renderChildren();
    // Roving tabindex needs exactly one stop in the tab order at all times -- the `current` step
    // when there is one, otherwise the first step a keyboard user could actually land on. Without
    // this fallback, an all-`completed`/all-`pending`/no-`current` `steps` array would leave every
    // button at tabindex="-1" and drop the whole stepper out of the tab order.
    const currentIndex = this.steps.findIndex(
      (step) => step.state === 'current'
    );
    // -1 while `readonly`, so no step claims the stop: roving tabindex gives a composite *control*
    // exactly one entry point, and a passive progress display is not a control.
    const rovingIndex = this.readonly
      ? -1
      : currentIndex >= 0 && !this.steps[currentIndex]!.disabled
      ? currentIndex
      : this.steps.findIndex((step) => !step.disabled);
    const numberFormat = getPlainNumberFormat(this.effectiveLocale);
    /** Non-colour state cue: completed, error and pending read as text, and a locked step says so
     *  instead of leaving it to `aria-disabled` plus a tooltip. The current step is already
     *  announced through `aria-current`, so it adds nothing. */
    const stateText = (step: Readonly<LyraStepItem>) => {
      const parts: string[] = [];
      if (step.state === 'completed') parts.push(this.localize('stepperStateCompleted'));
      else if (step.state === 'error') parts.push(this.localize('stepperStateError'));
      else if (step.state === 'pending') parts.push(this.localize('stepperStatePending'));
      if (step.disabled && !this.readonly) parts.push(this.localize('stepperStateLocked'));
      return parts.length === 0
        ? nothing
        : html`<span class="visually-hidden">${parts.length === 1 ? parts[0] : getPlainListFormat(this.effectiveLocale, { type: 'unit' }).format(parts)}</span>`;
    };
    /** The topic icon and state glyph, identical in both branches below, because `readonly`
     *  changes what a step *is*, never what progress it reports. The `step-label` span stays
     *  written out at each call site rather than joining this helper: it is the step's meaningful
     *  text content, and check:hit-area reads that statically to tell a labelled control from a
     *  compact icon-only one that owes the shared hit-area floor. */
    const stepGlyphs = (step: Readonly<LyraStepItem>, index: number) =>
      html`${step.icon !== undefined
        ? html`<span part="step-icon" aria-hidden="true" inert
            >${step.icon}</span
          >`
        : nothing}
      ${step.state === 'completed'
        ? html`<span part="step-check">${checkIcon()}</span>`
        : html`<span part="step-index"
            >${numberFormat.format(index + 1)}</span
          >`}`;
    // Bound flush at the shadow root: under an inherited white-space: pre* a leading line break
    // would render above the strip.
    return html`<div
        part="base"
        role="list"
        aria-label=${hostAriaLabel(this) === '' || (hostAriaLabel(this) === null && this.accessibleLabel === '') ? '' : resolveAccessibleName(this, this.label) ?? nothing}
        @keydown=${this.onKeyDown}
      >
        ${repeat(
          this.steps,
          (step, index) => `${step.stepId}\u0000${index}`,
          (step, index) => html`<div role="listitem" part="step-item">
            ${this.readonly
              ? // No button element, no tabindex, no @click and no aria-disabled: a read-only step
                // is a plain item inside the role="listitem" wrapper, so assistive technology
                // announces progress instead of an unavailable command. aria-current and the state
                // glyphs stay, because those describe progress, not availability.
                html`<div
                  part="step"
                  data-step-id=${step.stepId}
                  data-index=${index}
                  data-state=${step.state}
                  aria-current=${index === currentIndex ? 'step' : 'false'}
                  title=${step.title ?? nothing}
                >
                  ${stepGlyphs(step, index)}
                  <span part="step-label">${step.label}</span>
                  ${stateText(step)}
                </div>`
              : html`<button
                  type="button"
                  part="step"
                  data-step-id=${step.stepId}
                  data-index=${index}
                  data-state=${step.state}
                  aria-current=${index === currentIndex ? 'step' : 'false'}
                  aria-disabled=${step.disabled ? 'true' : 'false'}
                  tabindex=${index === rovingIndex ? '0' : '-1'}
                  title=${step.title ?? nothing}
                  @click=${(event: MouseEvent) => {
                    if (!event.defaultPrevented) this.selectStep(step.stepId, index);
                  }}
                >
                  ${stepGlyphs(step, index)}
                  <span part="step-label">${step.label}</span>
                  ${stateText(step)}
                </button>`}
          </div>`
        )}
      </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-stepper': LyraStepper;
  }
}
