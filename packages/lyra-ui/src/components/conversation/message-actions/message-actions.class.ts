export type {} from '../../utility/copy-button/copy-button.class.js';
import type { LyraCopyButtonTooltip } from '../../utility/copy-button/copy-button.class.js';
import { attributeOf, childrenOf, hasAttributeOf, localNameOf } from '../../../internal/safe-dom-read.js';
export type {} from '../message-feedback/message-feedback.class.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { blankNumberConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { tag } from '../../../internal/prefix.js';
import { awaitLazyChildren, ensureLazyChildren, loadLazyChildren, trackLazyChildLoad } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import {
  html,
  nothing,
  type PropertyValues,
  type TemplateResult,
  type ReactiveController,
} from 'lit';
import { property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { pencilIcon, regenerateIcon } from '../../../internal/icons.js';
import {
  getInheritedPropertyDescriptor,
  getOwnDataDescriptor,
  isObjectValue,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { styles } from './message-actions.styles.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  focusIsElsewhere,
  isComposedFocusAvailable,
  isComposedSubtreeAvailable,
  isComposedSubtreeExcluded,
  isSemanticActionElement,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { activeFocusFromHost, composedParentElement } from '../../../internal/active-element.js';
import { isEditableKeyEventTarget, keyEventOwnedByInnerControl } from '../../../internal/hotkey.js';
import { RovingToolbarController, leaseTabIndex, observeStopChanges } from '../../../internal/roving-toolbar.js';
import { SlottedOverlayController } from '../../../internal/slotted-overlay-controller.js';
import type {
  LyraClipboardWriteFailure,
  LyraClipboardWriteSuccess,
} from '../../../internal/clipboard.js';
import {
  isLyraToolbarActionProvider,
  type LyraToolbarAction,
  type LyraToolbarActionProvider,
} from '../../../internal/toolbar-actions.js';
import type {
  LyraMessageFeedback,
  MessageFeedbackDetailByRating,
  MessageFeedbackDetailConfiguration,
  MessageFeedbackDetailFor,
  MessageFeedbackSubmitDetail,
  MessageFeedbackValue,
  MessageFeedbackWithdrawDetail,
} from '../message-feedback/message-feedback.class.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_editMessage, LYRA_DEFAULT_messageActionsLabel, LYRA_DEFAULT_regenerateResponse } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type MessageActionControl = 'copy' | 'regenerate' | 'edit' | 'feedback';

const MESSAGE_ACTION_CONTROLS: readonly MessageActionControl[] = [
  'copy',
  'regenerate',
  'edit',
  'feedback',
];

interface ManagedToolbarAction {
  owner: Element;
  action: LyraToolbarAction;
  /** Opaque source identity used only to detect a provider action replacement. */
  source: object;
}

interface ProjectedToolbarAction {
  readonly action: LyraToolbarAction;
  readonly source: object;
}

interface DirectToolbarAction extends LyraToolbarAction {
  hasAuthoredTabIndex(): boolean;
}

interface DisabledProjection {
  readonly valid: boolean;
  readonly disabled: boolean;
}

const MAX_TOOLBAR_ACTIONS = 100;
const COMPOSITE_ROLES = new Set(['menu', 'menubar', 'listbox', 'tree', 'treegrid', 'grid', 'tablist', 'radiogroup']);

/** Whether `element` belongs to a composite widget (an open menu, a listbox…) that owns its own roving focus. */
function insideComposite(element: Element, root: Element): boolean {
  for (let node = composedParentElement(element); node && node !== root; node = composedParentElement(node)) {
    if (COMPOSITE_ROLES.has(attributeOf(node, 'role') ?? '')) return true;
  }
  return false;
}

function dataCallable(value: object, key: PropertyKey): Function | undefined {
  const descriptor = getInheritedPropertyDescriptor(value, key);
  return descriptor &&
    Object.hasOwn(descriptor, 'value') &&
    typeof descriptor.value === 'function'
    ? descriptor.value
    : undefined;
}

function dataValue(value: object, key: PropertyKey): unknown {
  const descriptor = getInheritedPropertyDescriptor(value, key);
  return descriptor && Object.hasOwn(descriptor, 'value') ? descriptor.value : undefined;
}

function projectDisabled(value: object): DisabledProjection {
  const descriptor = getInheritedPropertyDescriptor(value, 'disabled');
  if (!descriptor) return { valid: true, disabled: false };
  if (Object.hasOwn(descriptor, 'value')) {
    return { valid: true, disabled: descriptor.value === true };
  }
  if (typeof descriptor.get !== 'function') return { valid: false, disabled: true };
  try {
    return {
      valid: true,
      disabled: Reflect.apply(descriptor.get, value, []) === true,
    };
  } catch {
    return { valid: false, disabled: true };
  }
}

function projectToolbarAction(value: unknown): ProjectedToolbarAction | undefined {
  if (!isObjectValue(value)) return undefined;
  const id = dataValue(value, 'id');
  const focus = dataCallable(value, 'focus');
  const setTabIndex = dataCallable(value, 'setTabIndex');
  const matchesEventPath = dataCallable(value, 'matchesEventPath');
  const releaseTabIndex = dataCallable(value, 'releaseTabIndex');
  const disabled = projectDisabled(value);
  if (
    typeof id !== 'string' ||
    id.trim().length === 0 ||
    !focus ||
    !setTabIndex ||
    !matchesEventPath ||
    !disabled.valid
  )
    return undefined;
  const action: LyraToolbarAction = {
    id,
    disabled: disabled.disabled,
    focus(options) {
      try {
        Reflect.apply(focus, value, [options]);
      } catch {
        // A hostile provider action cannot strand later controls.
      }
    },
    setTabIndex(tabIndex) {
      try {
        Reflect.apply(setTabIndex, value, [tabIndex]);
      } catch {
        // A hostile provider action cannot strand later controls.
      }
    },
    ...(releaseTabIndex
      ? {
          releaseTabIndex() {
            try {
              Reflect.apply(releaseTabIndex, value, []);
            } catch {
              // One failed optional release cannot strand a later action.
            }
          },
        }
      : {}),
    matchesEventPath(path) {
      try {
        return Reflect.apply(matchesEventPath, value, [path]) === true;
      } catch {
        return false;
      }
    },
  };
  return { source: value, action };
}

export interface LyraMessageActionsEventMap {
  'lr-regenerate': CustomEvent<null>;
  'lr-edit': CustomEvent<null>;
  'lr-copy': CustomEvent<LyraClipboardWriteSuccess>;
  'lr-copy-error': CustomEvent<LyraClipboardWriteFailure>;
  'lr-feedback-change': CustomEvent<{ rating: MessageFeedbackValue }>;
  'lr-feedback-submit-request': CustomEvent<LyraEventDetailSnapshot<MessageFeedbackSubmitDetail>>;
  'lr-feedback-withdraw-request': CustomEvent<LyraEventDetailSnapshot<MessageFeedbackWithdrawDetail>>;
}

/**
 * `<lr-message-actions>` — the per-message action toolbar for `<lr-chat-message>`'s `actions`
 * slot: opt-in built-ins (copy / regenerate / edit / feedback) that emit intent events, plus a
 * default slot for custom controls (e.g. a slotted `<lr-branch-picker>`). It performs nothing
 * itself except the copy.
 *
 * `[part="base"]` is `role="toolbar"` with the WAI-ARIA APG roving-tabindex pattern applied to the
 * plain `<button>` elements this component renders itself (`regenerate`/`edit`); ArrowLeft/ArrowRight
 * (swapped under `effectiveDirection === 'rtl'`) plus Home/End move focus across every logical
 * action. Plain light-DOM actions are flattened directly. Composite controls opt into the exported
 * `LyraToolbarActionProvider` protocol, which keeps implementation nodes private while exposing
 * ordered focus/tab-stop operations and stable action IDs. Both feedback thumbs and both branch
 * controls therefore remain independent arrow-key stops without parent shadow-root inspection.
 * When a managed action leaves the toolbar, its optional `releaseTabIndex()` restores an untouched
 * authored tab stop; a consumer change made after toolbar management always remains authoritative.
 * Providers notify availability/order changes with `lr-toolbar-actions-change`; plain authored
 * actions are observed in light DOM. A former stop is cleared, and if it held focus, focus moves to
 * the nearest survivor or the stable toolbar without overriding a newer external focus move.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 * Built-in control names normalize first-wins before rendering, focus navigation, or intent
 * events, so each built-in can occur at most once. Provider action ids must be nonblank and unique
 * within that provider; invalid actions and later duplicates are omitted.
 *
 * ArrowLeft/ArrowRight/Home/End from a slotted feedback comment editor remain native editing keys. Roving navigation still operates on the actual toolbar and thumb actions.
 *
 * The toolbar has no `size`/`compact` property of its own: every built-in action composes
 * `<lr-icon-button>` (the embedded `lr-copy-button` does the same one level deeper), so each one's
 * hit area follows that component's shared `--lr-icon-button-size` floor, same as
 * everywhere else in the library. For a denser action row, lower
 * `--lr-icon-button-size-scope` (the subtree-scoped input) or
 * `--lr-theme-icon-button-size` (the application-wide one) -- NOT `--lr-icon-button-size` itself,
 * which every `LyraElement` re-declares on its own `:host` and so never reaches a composed child
 * -- on this element or any ancestor of it;
 * `::part(regenerate-button-control)`/`::part(edit-button-control)` also reach the built-ins'
 * composed native controls directly for a one-off override. Either way the shrink is local to the
 * elements it targets, not a library-wide floor change. A coarse-pointer/no-hover safety net
 * (`internal/tokens.styles.ts`'s `baseTokens`) then floors the rendered hit area back at
 * 2.75rem/44px regardless of how far the dense-row override lowered it, so an intentionally
 * cramped desktop toolbar is still comfortably tappable the moment the pointer reaching it is a
 * finger rather than a mouse.
 *
 * @customElement lr-message-actions
 * @slot - Additional controls (e.g. `lr-copy-button`, `lr-icon-button`, `lr-branch-picker`)
 *   appended after the built-ins; they participate in the toolbar's arrow-key navigation.
 * @event lr-regenerate - The regenerate built-in was activated. No detail.
 * @event lr-edit - The edit built-in was activated: a *request* to edit; the host swaps the message
 *   body for its own editor.
 * @event lr-copy - Clipboard writing fulfilled. Frozen `detail: { ok: true, text }`, surfaced by
 *   the embedded `lr-copy-button` (bubbles + composed already; not re-emitted, so exactly one event
 *   reaches a host listener).
 * @event lr-copy-error - Clipboard writing failed. Frozen
 *   `detail: { ok: false, text, reason, error }` from the embedded copy button.
 * @event lr-feedback-change - Bubbles unchanged from the embedded `lr-message-feedback`.
 *   `detail: { rating }`. A colliding event from a slotted custom child is contained at the slot
 *   boundary and remains observable directly on that child.
 * @event lr-feedback-submit-request - The built-in feedback control's terminal cancelable persistence
 *   request, including thumbs-only and detail-panel choices. While `feedback-immediate-rating` is
 *   set, `detail.stage` tells the early `'rating'` from the later `'details'`. Its frozen detail includes a nonblank
 *   `submissionId`; when prevented, pass that exact ID to `finalizePendingSubmit()` or
 *   `revertPendingSubmit()` on this wrapper. Slotted collisions are contained at the slot boundary.
 * @event lr-feedback-withdraw-request - Cancelable. Bubbles unchanged from the embedded
 *   `lr-message-feedback` when `feedback-withdrawable` is set. Frozen
 *   `detail: { rating, submissionId }`; when prevented, pass that ID to `finalizePendingSubmit()` or
 *   `revertPendingSubmit()` on this wrapper. Slotted collisions are contained at the slot boundary.
 * @cssprop [--lr-message-actions-gap=var(--lr-space-2xs)] - Gap between message actions.
 * @csspart base - The toolbar (`role="toolbar"`).
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart copy-button - The embedded `lr-copy-button`.
 * @csspart regenerate-button - The built-in regenerate action, a composed `<lr-icon-button>` as of
 *   16.0.0. It still owns the accessible name, the activation and the toolbar tab stop; its
 *   background, radius, hover/press mixes, focus ring and hit-area floor now come from
 *   `--lr-icon-button-*`.
 * @csspart regenerate-button-control - The regenerate action's own native `<button>`, forwarded
 *   because the painted surface sits one shadow boundary deeper than `regenerate-button`.
 * @csspart edit-button - The built-in edit action, likewise a composed `<lr-icon-button>`.
 * @csspart edit-button-control - The edit action's own native `<button>`.
 * @csspart feedback - The embedded `lr-message-feedback`.
 * @status stable
 * @since 4.0.0
 */
export class LyraMessageActions extends LyraElement<LyraMessageActionsEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    editMessage: LYRA_DEFAULT_editMessage,
    messageActionsLabel: LYRA_DEFAULT_messageActionsLabel,
    regenerateResponse: LYRA_DEFAULT_regenerateResponse,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'controls',
    'feedbackDetail',
    'feedbackDetailByRating',
    'feedbackReasonIds',
  ]);

  static override styles = [LyraElement.styles, missingNoticeStyles, styles];
  private readonly hostDescription = new HostDescriptionController(
    this, () => this.renderRoot.querySelector<HTMLElement>('[part="base"][role="toolbar"]'),
  );
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-feedback-submit-request',
    'lr-feedback-withdraw-request',
  ]);

  /** Which built-ins render, in display order. Duplicate names normalize first-wins. */
  @property({ attribute: false }) controls: readonly MessageActionControl[] = [];

  private controlsMemo?: { source: readonly MessageActionControl[]; value: readonly MessageActionControl[] };

  private get effectiveControls(): readonly MessageActionControl[] {
    const source = this.controls;
    if (this.controlsMemo && this.controlsMemo.source === source) return this.controlsMemo.value;
    const value: MessageActionControl[] = [];
    if (Array.isArray(source)) {
      for (const control of source) {
        if (MESSAGE_ACTION_CONTROLS.includes(control) && !value.includes(control)) value.push(control);
        if (value.length === MESSAGE_ACTION_CONTROLS.length) break;
      }
    }
    this.controlsMemo = { source, value };
    return value;
  }

  /** What the `copy` built-in copies. Required for it to render at all -- this component never
   *  interprets the slotted message body itself. */
  @property({ attribute: 'copy-text', converter: declaredDefaultConverter('') }) copyText = '';

  /** Forwarded to the `copy` built-in's `lr-copy-button` `tooltip`: normal hover or keyboard-focus
   *  tooltip plus feedback (`full`), feedback only (`copy`), or disabled (`none`). */
  @property({ converter: declaredDefaultConverter('full') }) tooltip: LyraCopyButtonTooltip = 'full';

  /** Forwarded to the `copy` built-in's `lr-copy-button` `copy-label`: its accessible name and
   *  resting tooltip text. When omitted, the copy button's localized Copy applies; an explicit empty
   *  string intentionally suppresses that fallback. */
  @property({ attribute: 'copy-label', converter: optionalStringConverter }) copyLabel?: string;

  /** Forwarded to the `copy` built-in's `lr-copy-button` `success-label`: its confirmation
   *  accessible name and tooltip text. When omitted, the copy button's localized Copied applies; an
   *  explicit empty string intentionally suppresses that fallback. */
  @property({ attribute: 'success-label', converter: optionalStringConverter }) successLabel?: string;

  /** Forwarded to the embedded `lr-message-feedback` when enabled. */
  @property({ attribute: 'feedback-rating' })
  feedbackRating: MessageFeedbackValue = null;

  /** Optional detail-panel configuration forwarded to the embedded `lr-message-feedback` `.detail`.
   *  Omit to keep the embedded feedback control thumbs-only. */
  @property({ attribute: false })
  feedbackDetail?: MessageFeedbackDetailConfiguration;

  /** Which rating opens the embedded `lr-message-feedback` detail panel; forwarded to `.detailFor`. */
  @property({ attribute: 'feedback-detail-for', converter: declaredDefaultConverter('down') })
  feedbackDetailFor: MessageFeedbackDetailFor = 'down';

  /** Controlled selected reason identifiers forwarded to the embedded `lr-message-feedback` `.reasonIds`. */
  @property({ attribute: false })
  feedbackReasonIds: readonly string[] = [];

  /** Controlled feedback comment forwarded to the embedded `lr-message-feedback` `.comment`. */
  @property({ attribute: 'feedback-comment', converter: declaredDefaultConverter('') })
  feedbackComment = '';

  /** Enables explicit feedback withdrawal on the embedded `lr-message-feedback`; forwarded to `.withdrawable`. */
  @property({ type: Boolean, reflect: true, attribute: 'feedback-withdrawable' })
  feedbackWithdrawable = false;

  /** Separate detail configurations for the two ratings, forwarded to the embedded
   *  `lr-message-feedback` `.detailByRating`. */
  @property({ attribute: false })
  feedbackDetailByRating?: MessageFeedbackDetailByRating;

  /** Submits a new rating at once and its details later; forwarded to the embedded
   *  `lr-message-feedback` `.immediateRating`. */
  @property({ type: Boolean, reflect: true, attribute: 'feedback-immediate-rating' })
  feedbackImmediateRating = false;

  /** Keeps the comment draft and the reasons that still apply when the rating changes; forwarded to
   *  the embedded `lr-message-feedback` `.keepComment`. */
  @property({ type: Boolean, reflect: true, attribute: 'feedback-keep-comment' })
  feedbackKeepComment = false;

  /** Adds a visible Close button to the embedded detail panel; forwarded to `.withClose`. */
  @property({ type: Boolean, reflect: true, attribute: 'feedback-with-close' })
  feedbackWithClose = false;

  /** Helper text below the embedded comment field; forwarded to `.commentHint`. */
  @property({ attribute: 'feedback-comment-hint' })
  feedbackCommentHint: string | null = '';

  /** Shows a live character count below the embedded comment field; forwarded to `.withCount`. */
  @property({ type: Boolean, reflect: true, attribute: 'feedback-with-count' })
  feedbackWithCount = false;

  /** Raw UTF-16 character limit of the embedded comment field; forwarded to `.maxCommentLength`. */
  // numeric-guard-exempt: pure pass-through to <lr-message-feedback>, which normalizes it.
  @property({ attribute: 'feedback-max-comment-length', converter: blankNumberConverter(undefined) })
  feedbackMaxCommentLength?: number;

  /** Inline error message of the embedded feedback control; forwarded to `.errorText`. */
  @property({ attribute: 'feedback-error-text' })
  feedbackErrorText: string | null = '';

  /** Whether this component's current built-in feedback child is awaiting a persistence settle.
   *  This is a nonreflecting read-through; no `feedback-pending` attribute or change event exists. */
  get feedbackPending(): boolean {
    return this.currentBuiltInFeedback()?.pending === true;
  }

  /** Settles only the currently rendered built-in feedback transaction identified by `submissionId`.
   *  A removed, replaced, stale, or mismatched child fails closed. */
  finalizePendingSubmit(submissionId: string): boolean {
    if (typeof submissionId !== 'string' || submissionId.trim() === '') return false;
    // The child is an element without methods until its code has loaded.
    return this.currentBuiltInFeedback()?.finalizePendingSubmit?.(submissionId) ?? false;
  }

  /** Reverts only the currently rendered built-in feedback transaction identified by `submissionId`.
   *  A removed, replaced, stale, or mismatched child fails closed. */
  revertPendingSubmit(submissionId: string): boolean {
    if (typeof submissionId !== 'string' || submissionId.trim() === '') return false;
    // The child is an element without methods until its code has loaded.
    return this.currentBuiltInFeedback()?.revertPendingSubmit?.(submissionId) ?? false;
  }

  /** Visually hides the bar until the enclosing message is hovered or any control inside has focus.
   *  The bar also stays revealed while an `lr-dropdown`, `lr-popover` or `lr-context-menu` opened
   *  from a slotted control is open: that menu sits in the browser top layer, where Chromium and
   *  WebKit stop matching `:focus-within` here while focus is inside it. So it does while the
   *  detail form of a feedback control in the bar is open. */
  @property({
    type: Boolean,
    reflect: true,
    attribute: 'reveal-on-interaction',
  })
  revealOnInteraction = false;

  /** Disables the built-in controls and makes the custom action slot inert. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Accessible name for the toolbar. Omitting it localizes the default `messageActionsLabel`
   *  message; an explicit empty string (`label=""` or `.label = ''`) suppresses that default and
   *  renders no label. */
  @property({ converter: optionalStringConverter }) label?: string;

  /** Overrides the toolbar's computed accessible name. Wins over `label` and the localized
   *  default. Attribute-reflects from a host-level `aria-label` so a plain-markup consumer gets
   *  ARIA-name forwarding without setting a JS property. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  private activeStopIndex = 0;
  private readonly rovingToolbar = new RovingToolbarController();
  /** Drives the `data-revealed` host attribute imperatively, not via a Lit
   *  template binding while `revealOnInteraction` is active. CSS alone cannot key `:host`'s own opacity off the
   *  ancestor `lr-chat-message`'s hover state from inside this component's own shadow DOM, so the
   *  reveal state is tracked in JS instead (see `bindHoverTarget()`). */
  private revealed = false;

  private hoverTarget: HTMLElement | null = null;
  /** Whether a menu opened from a slotted control is open -- see `revealOnInteraction`. */
  private readonly slottedOverlay = new SlottedOverlayController(this, () =>
    this.renderRoot?.querySelector<HTMLSlotElement>('[part="base"] > slot:not([name])')
  );
  private slottedOverlayWasOpen = false;
  private watchedFeedback: ReadonlySet<LyraMessageFeedback> = new Set();
  private feedbackWasOpen = false;
  private readonly feedbackWatcher: ReactiveController = { hostUpdated: () => this.onFeedbackUpdated() };
  private stopSyncGeneration = 0;
  private stopObserver?: MutationObserver;
  private managedStops: ManagedToolbarAction[] = [];
  private directActions = new WeakMap<Element, DirectToolbarAction>();
  private nextDirectActionId = 0;
  private focusedStop?: {
    index: number;
    owner: Element;
    id: string;
    source: object;
    repair: ComposedFocusRepairSnapshot;
  };

  private currentBuiltInFeedback(): LyraMessageFeedback | undefined {
    const base = this.renderRoot?.querySelector<HTMLElement>('[part="base"]');
    const feedback = base?.querySelector<LyraMessageFeedback>(
      `${tag('message-feedback')}[part~="feedback"]`,
    );
    return feedback &&
      feedback.parentElement === base &&
      feedback.getRootNode() === this.renderRoot &&
      feedback.isConnected
      ? feedback
      : undefined;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('focusin', this.onFocusIn);
    this.addEventListener('focusout', this.onFocusOut);
    if (this.revealOnInteraction) this.bindHoverTarget();
    if (this.hasUpdated) {
      this.syncWatchedFeedback();
      void this.reconcileStopsAfterChildren();
    }
  }

  override disconnectedCallback(): void {
    this.stopSyncGeneration++;
    this.stopObserver?.disconnect();
    this.stopObserver = undefined;
    this.releaseManagedStops();
    this.focusedStop = undefined;
    this.unbindHoverTarget();
    this.syncWatchedFeedback([]);
    this.removeEventListener('focusin', this.onFocusIn);
    this.removeEventListener('focusout', this.onFocusOut);
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.stopSyncGeneration++;
    this.stopObserver?.disconnect();
    this.stopObserver = undefined;
    this.releaseManagedStops();
    this.focusedStop = undefined;
    this.unbindHoverTarget();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('revealOnInteraction')) {
      if (this.revealOnInteraction) this.bindHoverTarget();
      else this.unbindHoverTarget();
    }
    const overlayOpen = this.slottedOverlay.open;
    if (overlayOpen !== this.slottedOverlayWasOpen) {
      this.slottedOverlayWasOpen = overlayOpen;
      // Opening reveals; closing hands the reveal back to hover and focus, which neither
      // pointerleave nor focusout re-checks once the menu that held the bar open has gone.
      if (overlayOpen) this.setRevealed(true);
      else this.releaseReveal();
    }
  }

  /** Whether a surface opened from the bar is open, which must not vanish with it. */
  private get surfaceOpen(): boolean {
    return this.slottedOverlay.open || this.feedbackControls().some((feedback) => feedback.detailOpen);
  }

  /** Hides the bar unless the pointer, focus or an open surface still keeps it. */
  private releaseReveal(): void {
    if (this.hoverTarget?.matches(':hover') || this.matches(':focus-within') || this.surfaceOpen) return;
    this.setRevealed(false);
  }

  private onFeedbackUpdated(): void {
    const open = [...this.watchedFeedback].some((feedback) => feedback.detailOpen);
    if (open === this.feedbackWasOpen) return;
    this.feedbackWasOpen = open;
    if (open) this.setRevealed(true);
    else this.releaseReveal();
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.setActiveStop(this.logicalActions(), 0);
    void this.reconcileStopsAfterChildren();
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  /** The built-in feedback form and every slotted one; one that has not upgraded yet joins later. */
  private feedbackControls(): LyraMessageFeedback[] {
    const builtIn = this.currentBuiltInFeedback();
    return [...(builtIn ? [builtIn] : []), ...this.querySelectorAll<LyraMessageFeedback>(tag('message-feedback'))];
  }

  private syncWatchedFeedback(next = this.feedbackControls().filter((feedback) => typeof feedback.addController === 'function')): void {
    const previous = this.watchedFeedback;
    if (next.length === previous.size && next.every((feedback) => previous.has(feedback))) return;
    this.watchedFeedback = new Set(next);
    for (const feedback of previous) if (!this.watchedFeedback.has(feedback)) feedback.removeController(this.feedbackWatcher);
    for (const feedback of next) if (!previous.has(feedback)) feedback.addController(this.feedbackWatcher);
    this.onFeedbackUpdated();
  }

  private ensureLazyActionChildren(): void {
    const controls = this.effectiveControls;
    const roots: ParentNode[] = [];
    if ((controls.includes('copy') && Boolean(this.copyText)) || controls.includes('feedback')) {
      roots.push(this.renderRoot);
    }
    if (this.childElementCount > 0) roots.push(this);
    for (const root of roots) {
      const pending = loadLazyChildren('message-actions', root);
      if (pending) {
        // Joins the load above and shows the notice when it fails.
        ensureLazyChildren(this, 'message-actions', true, root);
        trackLazyChildLoad(
          this,
          pending.then(async () => {
            if (!this.isConnected) return;
            this.syncWatchedFeedback();
            await this.reconcileStopsAfterChildren();
          }),
        );
      }
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.syncActionChildren(changed.has('controls') || changed.has('disabled'));
  }

  private syncActionChildren(updateStops: boolean): void {
    this.ensureLazyActionChildren();
    this.syncWatchedFeedback();
    if (updateStops) {
      const stops = this.logicalActions();
      this.setActiveStop(
        stops,
        Math.min(this.activeStopIndex, Math.max(0, stops.length - 1))
      );
      void this.reconcileStopsAfterChildren();
    }
  }

  private setRevealed(revealed: boolean): void {
    if (this.revealed === revealed) return;
    this.revealed = revealed;
    // This visual-only state does not affect the template. Toggling directly avoids scheduling a
    // second Lit update when a slotted overlay changes during willUpdate().
    this.toggleAttribute('data-revealed', revealed);
  }

  private bindHoverTarget(): void {
    this.unbindHoverTarget();
    if (typeof this.closest !== 'function') return;
    const parent = this.parentNode;
    const target =
      (this.closest(tag('chat-message')) as HTMLElement | null) ??
      // nodeType, not `instanceof ShadowRoot`: the global is absent during server rendering.
      (parent?.nodeType === 11 /* DOCUMENT_FRAGMENT_NODE */ && 'host' in parent
        ? (parent as ShadowRoot).host as HTMLElement
        : this.parentElement);
    if (!target) return;
    this.hoverTarget = target;
    target.addEventListener('pointerenter', this.onHoverTargetEnter);
    target.addEventListener('pointerleave', this.onHoverTargetLeave);
    if (target.matches(':hover') || this.matches(':focus-within') || this.surfaceOpen) {
      this.setRevealed(true);
    }
  }

  private unbindHoverTarget(): void {
    this.hoverTarget?.removeEventListener(
      'pointerenter',
      this.onHoverTargetEnter
    );
    this.hoverTarget?.removeEventListener(
      'pointerleave',
      this.onHoverTargetLeave
    );
    this.hoverTarget = null;
    this.setRevealed(false);
  }

  private onHoverTargetEnter = (): void => {
    this.setRevealed(true);
  };

  private onHoverTargetLeave = (): void => {
    if (!this.matches(':focus-within') && !this.surfaceOpen) this.setRevealed(false);
  };

  private onFocusIn = (event: Event): void => {
    this.setRevealed(true);
    const stops = this.logicalActions();
    const path = event.composedPath();
    const index = stops.findIndex(({ action }) =>
      action.matchesEventPath(path)
    );
    if (index >= 0) {
      this.setActiveStop(stops, index, stops[index]);
      const base = this.renderRoot.querySelector<HTMLElement>('[part="base"]');
      const repair = base ? captureComposedFocusRepair(this, base) : null;
      const stop = stops[index];
      this.focusedStop =
        stop && repair
          ? {
              index,
              owner: stop.owner,
              id: stop.action.id,
              source: stop.source,
              repair,
            }
          : undefined;
    } else {
      this.focusedStop = undefined;
    }
  };

  private onFocusOut = (event: Event): void => {
    if (!this.hoverTarget?.matches(':hover') && !this.surfaceOpen) this.setRevealed(false);
    const destination = (event as FocusEvent).relatedTarget;
    if (
      destination &&
      (destination as Node).nodeType === 1 &&
      !composedContains(this, destination as Element)
    ) {
      this.focusedStop = undefined;
    }
  };

  /** Immediate rendered children plus flattened slotted roots that own logical actions. */
  private actionRoots(): Element[] {
    const base = this.renderRoot.querySelector('[part="base"]');
    if (!base) return [];
    const direct = [...base.children].filter(
      (element) => element.localName !== 'slot'
    );
    // render() emits the default slot inside every base it renders.
    const slot = base.querySelector<HTMLSlotElement>('slot')!;
    return [...direct, ...slot.assignedElements({ flatten: true })];
  }

  private sameAction(
    left: ManagedToolbarAction,
    right: ManagedToolbarAction
  ): boolean {
    return (
      left.owner === right.owner &&
      left.source === right.source &&
      left.action.id === right.action.id
    );
  }

  private isAvailable(action: LyraToolbarAction): boolean {
    try {
      return action.disabled !== true;
    } catch {
      // Direct actions may override methods read by the focus-availability predicate.
      return false;
    }
  }

  private isProviderAvailable(element: Element): boolean {
    try {
      return isComposedSubtreeAvailable(element);
    } catch {
      // Slotted providers may override DOM methods read by the availability predicate.
      return false;
    }
  }

  private isSubtreeExcluded(element: Element): boolean {
    try {
      return isComposedSubtreeExcluded(element);
    } catch {
      // Fail closed when a slotted wrapper overrides DOM methods read during pruning.
      return true;
    }
  }

  private directActionFor(element: Element): DirectToolbarAction {
    let action = this.directActions.get(element);
    if (action) return action;
    const target = element as HTMLElement;
    const id = `direct-${++this.nextDirectActionId}`;
    const tabIndexLease = leaseTabIndex();
    action = {
      id,
      get disabled() {
        return !isComposedFocusAvailable(element);
      },
      focus(options) {
        target.focus(options);
      },
      setTabIndex(tabIndex) {
        tabIndexLease.set(target, tabIndex);
      },
      releaseTabIndex: () => tabIndexLease.release(),
      hasAuthoredTabIndex() {
        return tabIndexLease.hasAuthored(target);
      },
      matchesEventPath(path) {
        return path.includes(element);
      },
    };
    this.directActions.set(element, action);
    return action;
  }

  private logicalActions(): ManagedToolbarAction[] {
    if (this.disabled) return [];
    const actions: ManagedToolbarAction[] = [];
    const addProvider = (
      owner: Element,
      provider: LyraToolbarActionProvider
    ): void => {
      const getToolbarActions = dataCallable(provider, 'getToolbarActions');
      if (!getToolbarActions) return;
      let provided: unknown;
      try {
        provided = Reflect.apply(getToolbarActions, provider, []);
      } catch {
        return;
      }
      let isArray = false;
      try {
        isArray = Array.isArray(provided);
      } catch {
        return;
      }
      if (!isArray) return;
      const length = getOwnDataDescriptor(provided as object, 'length');
      if (
        length === MISSING_OWN_DATA_DESCRIPTOR ||
        length === UNSAFE_OWN_DATA_DESCRIPTOR ||
        typeof length.value !== 'number' ||
        !Number.isSafeInteger(length.value) ||
        length.value < 0
      )
        return;
      const seen = new Set<string>();
      const inspected = Math.min(length.value, MAX_TOOLBAR_ACTIONS);
      for (let index = 0; index < inspected; index += 1) {
        const candidate = getOwnDataDescriptor(provided as object, String(index));
        if (
          candidate === MISSING_OWN_DATA_DESCRIPTOR ||
          candidate === UNSAFE_OWN_DATA_DESCRIPTOR
        )
          continue;
        const projected = projectToolbarAction(candidate.value);
        if (!projected || seen.has(projected.action.id)) continue;
        seen.add(projected.action.id);
        if (this.isAvailable(projected.action)) {
          actions.push({ owner, ...projected });
        }
      }
    };
    const visit = (element: Element): void => {
      if (insideComposite(element, this)) return;
      if (isLyraToolbarActionProvider(element)) {
        if (this.isProviderAvailable(element)) {
          addProvider(element, element);
        }
        return;
      }
      const knownAction = this.directActions.get(element);
      if (
        isSemanticActionElement(element) ||
        (knownAction?.hasAuthoredTabIndex() ?? hasAttributeOf(element, 'tabindex'))
      ) {
        const action = this.directActionFor(element);
        if (this.isAvailable(action)) {
          actions.push({ owner: element, action, source: action });
        }
        return;
      }
      if (this.isSubtreeExcluded(element)) return;
      if (localNameOf(element) === 'details' && !hasAttributeOf(element, 'open')) {
        for (const child of element.children) {
          if (child.localName === 'summary') {
            visit(child);
            break;
          }
        }
        return;
      }
      for (const child of childrenOf(element)) visit(child);
    };
    for (const root of this.actionRoots()) visit(root);
    return actions;
  }

  private setActiveStop(
    stops: ManagedToolbarAction[],
    index: number,
    preferred?: ManagedToolbarAction
  ): void {
    this.stopObserver?.disconnect();
    for (const previous of this.managedStops) {
      if (!stops.some((stop) => this.sameAction(stop, previous)))
        this.releaseManagedStop(previous);
    }
    const preferredIndex = preferred
      ? stops.findIndex((stop) => this.sameAction(stop, preferred))
      : -1;
    this.activeStopIndex =
      stops.length === 0
        ? 0
        : preferredIndex >= 0
        ? preferredIndex
        : Math.min(Math.max(0, index), stops.length - 1);
    stops.forEach(({ action }, stopIndex) => {
      action.setTabIndex(stopIndex === this.activeStopIndex ? 0 : -1);
    });
    this.managedStops = stops;
    this.observeStopChanges();
  }

  private releaseManagedStop(stop: ManagedToolbarAction): void {
    stop.action.releaseTabIndex?.();
    if (this.directActions.get(stop.owner) === stop.action) {
      this.directActions.delete(stop.owner);
    }
  }

  private releaseManagedStops(): void {
    for (const stop of this.managedStops) this.releaseManagedStop(stop);
    this.managedStops = [];
  }

  private observeStopChanges(): void {
    this.stopObserver?.disconnect();
    const Observer = this.ownerDocument.defaultView?.MutationObserver;
    const base = this.renderRoot.querySelector<HTMLElement>('[part="base"]');
    if (!Observer || !base || !this.isConnected) {
      this.stopObserver = undefined;
      return;
    }
    const observer = new Observer(this.onStopMutations);
    const roots = new Set<Node>([base, ...this.actionRoots()]);
    observeStopChanges(observer, roots);
    this.stopObserver = observer;
  }

  private onStopMutations = (records: MutationRecord[]): void => {
    void records;
    void this.reconcileStopsAfterChildren();
  };

  private async reconcileStopsAfterChildren(): Promise<void> {
    const generation = ++this.stopSyncGeneration;
    const pending: PromiseLike<unknown>[] = [];
    for (const root of this.actionRoots()) {
      let updateComplete: unknown;
      try {
        updateComplete = (root as Element & { updateComplete?: Promise<unknown> }).updateComplete;
      } catch {
        continue;
      }
      if (
        updateComplete !== undefined &&
        updateComplete !== null &&
        typeof (updateComplete as PromiseLike<unknown>).then === 'function'
      ) {
        pending.push(updateComplete as PromiseLike<unknown>);
      }
    }
    await Promise.allSettled(pending);
    await Promise.resolve();
    if (generation !== this.stopSyncGeneration || !this.isConnected) return;
    const stops = this.logicalActions();
    const focused = this.focusedStop;
    const retainedIndex = focused
      ? stops.findIndex(
          (stop) =>
            stop.owner === focused.owner &&
            stop.source === focused.source &&
            stop.action.id === focused.id
        )
      : -1;
    const targetIndex =
      retainedIndex >= 0
        ? retainedIndex
        : focused
        ? Math.min(Math.max(0, focused.index), Math.max(0, stops.length - 1))
        : Math.min(this.activeStopIndex, Math.max(0, stops.length - 1));
    this.setActiveStop(stops, targetIndex);
    // Deliberately not the shared helper's ordered fallback list (toolbar-then-survivor expressed
    // as `[survivor, toolbar]`): that list is typed and implemented over real HTMLElements, which
    // it probes with the composed availability predicate and then focuses directly. A survivor
    // here is a LyraToolbarAction -- the public protocol whose whole point is that a composite
    // child contributes a focusable logical action *without* handing its implementation node to
    // the parent. So the toolbar half stays on the shared primitive (it names a real element, this
    // component's own [part="base"]), and the survivor half stays bespoke: the toolbar focus is
    // also the gate proving focus was still ours to move before the action takes it, and it is the
    // correct resting place when no survivor exists at all.
    if (focused && retainedIndex < 0) {
      const base = this.renderRoot.querySelector<HTMLElement>('[part="base"]');
      // A focus handler may have passed the focus on from the toolbar.
      if (base && applyComposedFocusRepair(focused.repair, base) &&
        !focusIsElsewhere(activeFocusFromHost(base), base, this.ownerDocument)) {
        stops[targetIndex]?.action.focus();
      }
      if (this.focusedStop === focused) this.focusedStop = undefined;
    }
  }

  private onSlotChange = (): void => {
    this.syncActionChildren(true);
  };

  private onToolbarActionsChange = (event: Event): void => {
    event.stopPropagation();
    this.syncWatchedFeedback();
    void this.reconcileStopsAfterChildren();
  };

  private containSlottedFeedbackEvent = (event: Event): void => {
    event.stopPropagation();
  };

  private onToolbarKeyDown = (e: KeyboardEvent): void => {
    // A slotted text field or open menu owns its own arrow/Home/End keys.
    if (e.defaultPrevented || isEditableKeyEventTarget(e) || keyEventOwnedByInnerControl(e, { container: this })) return;
    const stops = this.logicalActions();
    if (stops.length === 0) return;
    const path = e.composedPath();
    const originIndex = stops.findIndex(({ action }) =>
      action.matchesEventPath(path)
    );
    if (originIndex < 0 && path[0] !== e.currentTarget) return;
    const currentIndex = originIndex >= 0 ? originIndex : this.activeStopIndex;
    const target = this.rovingToolbar.move(e, stops.length, currentIndex, this.effectiveDirection);
    if (target === null) return;
    e.preventDefault();
    this.setActiveStop(stops, target);
    stops[target]?.action.focus();
  };

  private onRegenerateClick = (): void => {
    if (!this.disabled && this.effectiveControls.includes('regenerate')) this.emit('lr-regenerate', null);
  };

  private onEditClick = (): void => {
    if (!this.disabled && this.effectiveControls.includes('edit')) this.emit('lr-edit', null);
  };

  private renderControl(type: MessageActionControl) {
    switch (type) {
      case 'copy':
        return this.copyText
          ? html`<lr-copy-button .strings=${this.strings}
              part="copy-button"
              .disabled=${this.disabled}
              .value=${this.copyText}
              .tooltip=${this.tooltip}
              .copyLabel=${this.copyLabel}
              .successLabel=${this.successLabel}
              data-detailed-error-only
            ></lr-copy-button>`
          : nothing;
      case 'regenerate':
        return html`<lr-icon-button .strings=${this.strings}
          part="regenerate-button"
          .disabled=${this.disabled}
          exportparts="button:regenerate-button-control"
          aria-label=${this.localize('regenerateResponse')}
          @click=${this.onRegenerateClick}
        >
          ${regenerateIcon()}
        </lr-icon-button>`;
      case 'edit':
        return html`<lr-icon-button .strings=${this.strings}
          part="edit-button"
          .disabled=${this.disabled}
          exportparts="button:edit-button-control"
          aria-label=${this.localize('editMessage')}
          @click=${this.onEditClick}
        >
          ${pencilIcon()}
        </lr-icon-button>`;
      case 'feedback':
        return html`<lr-message-feedback .strings=${this.strings}
          part="feedback"
          .disabled=${this.disabled}
          .rating=${this.feedbackRating}
          .detail=${this.feedbackDetail}
          .detailFor=${this.feedbackDetailFor}
          .reasonIds=${this.feedbackReasonIds}
          .comment=${this.feedbackComment}
          .withdrawable=${this.feedbackWithdrawable}
          .detailByRating=${this.feedbackDetailByRating}
          .immediateRating=${this.feedbackImmediateRating}
          .keepComment=${this.feedbackKeepComment}
          .withClose=${this.feedbackWithClose}
          .commentHint=${this.feedbackCommentHint}
          .withCount=${this.feedbackWithCount}
          .maxCommentLength=${this.feedbackMaxCommentLength}
          .errorText=${this.feedbackErrorText}
        ></lr-message-feedback>`;
    }
  }

  override render(): TemplateResult {
    const fallback = this.label === '' ? '' : normalizeLabel(this.label) ?? this.localize('messageActionsLabel');
    const override = this.accessibleLabel;
    const label = override === '' ? '' : normalizeLabel(override) ?? fallback;
    return html`
      <div
        part="base"
        role="toolbar"
        aria-disabled=${this.disabled ? 'true' : nothing}
        aria-label=${label}
        tabindex="-1"
        @keydown=${this.onToolbarKeyDown}
        @lr-toolbar-actions-change=${this.onToolbarActionsChange}
      >
        ${repeat(
          this.effectiveControls,
          (type) => type,
          (type) => this.renderControl(type)
        )}
        <slot
          ?inert=${this.disabled}
          @slotchange=${this.onSlotChange}
          @lr-feedback-change=${this.containSlottedFeedbackEvent}
          @lr-feedback-submit-request=${this.containSlottedFeedbackEvent}
          @lr-feedback-withdraw-request=${this.containSlottedFeedbackEvent}
        ></slot>
      </div>
      ${renderMissingNotice(this)}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-message-actions': LyraMessageActions;
  }
}
