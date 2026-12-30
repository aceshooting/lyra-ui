import { COPY_BUTTON_RESET, copyOutcome, reportCopyOutcome } from '../../../internal/record-copy-feedback.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { checkIcon, copyIcon, errorCircleIcon, spinnerIcon } from '../../../internal/icons.js';
import { acquireNativeControlDescription } from '../../../internal/native-control-description.js';
import { acquireResolvedAriaRelationship } from '../../../internal/aria-controls.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { collectInitialSlotAssignment } from '../../../internal/initial-slot-collection.js';
import { finiteDuration } from '../../../internal/numbers.js';
import { isElementNode, isHtmlElement } from '../../../internal/dom-guards.js';
import { OwnedTimeout } from '../../../internal/owned-timer.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import {
  optionalSizeConverter,
  type LyraSize,
} from '../../../internal/variants.js';
import { sizes } from '../../../internal/sizes.styles.js';
import {
  writeClipboardText,
  writeAcceptedClipboardText,
  writeAcceptedClipboardValue,
  type LyraClipboardWriteOutcome,
  type LyraClipboardWriteFailure,
  type LyraClipboardWriteSuccess,
} from '../../../internal/clipboard.js';
import type { LyraToolbarAction } from '../../../internal/toolbar-actions.js';
import type { LyraIconButton } from '../../forms/icon-button/icon-button.class.js';
import { styles } from './copy-button.styles.js';
import { leaseTabIndex } from '../../../internal/tab-index-lease.js';
import { blankNumberConverter, literalSetConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import type { PlaceStrategy } from '../../../internal/positioner.js';
import {
  PositioningStrategyState,
  positioningStrategyConverter,
} from '../../../internal/positioning-strategy.js';
/** The `feedback-duration` default, in milliseconds: the mirrored upstream default. Deliberately
 *  not the library's shared built-in copy-feedback duration, which only internal copy affordances
 *  use. */
const DEFAULT_FEEDBACK_DURATION = 1000;

export type {
  LyraClipboardWriteFailure,
  LyraClipboardWriteOutcome,
  LyraClipboardWriteSuccess,
  LyraCopyErrorReason,
} from '../../../internal/clipboard.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_copied, LYRA_DEFAULT_copy, LYRA_DEFAULT_copyFailed, LYRA_DEFAULT_loading } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { PlaceStrategy };

/** When the copy button's tooltip is available. */
export type LyraCopyButtonTooltip = 'full' | 'copy' | 'none';

/** Side on which the copy button's tooltip appears. */
export type LyraCopyButtonTooltipPlacement = 'top' | 'right' | 'bottom' | 'left';

const COPY_BUTTON_TOOLTIP = literalSetConverter<LyraCopyButtonTooltip>(
  ['full', 'copy', 'none'],
  'full',
);

const COPY_BUTTON_TOOLTIP_PLACEMENT = literalSetConverter<LyraCopyButtonTooltipPlacement>(
  ['top', 'right', 'bottom', 'left'],
  'top',
);

type CopyStatus = 'rest' | 'pending' | 'success' | 'error';

/** A missing/empty source is an activation failure, but not a platform clipboard failure. */
class CopySourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CopySourceError';
  }
}

export interface LyraCopyButtonEventMap {
  'lr-copy': CustomEvent<LyraClipboardWriteSuccess>;
  'lr-error': CustomEvent<null>;
  'lr-toolbar-actions-change': Event;
  'lr-copy-error': CustomEvent<LyraClipboardWriteFailure>;
}
/**
 * `<lr-copy-button>` — a standalone icon-only copy-to-clipboard affordance for a plain
 * single/multi-line text value in a layout the consumer controls (e.g. absolutely positioned in
 * the corner of an `lr-textarea` or a read-only output field). Unlike `lr-code-block`'s or
 * `lr-json-viewer`'s own built-in copy buttons, this takes no positioning opinion of its own and
 * has no code/JSON content model to adopt just to reuse the copy affordance.
 *
 * When `from` is set it takes precedence over `value`: an element id copies `textContent`,
 * `id[attribute]` copies an attribute, and `id.property` copies a property. An empty value, a
 * missing source, or a rejected Clipboard API call enters the error state. When both properties
 * are empty, an optional `valueProvider` can produce the text on activation. Native `dir` and
 * `lang` remain inherited global attributes. Renderer bookkeeping and manifest-inferred form
 * metadata are deliberately not component properties; this control is not form-associated.
 *
 * The confirmation state is only entered once the clipboard write actually resolves; a rejected
 * write (denied permission, insecure context, unfocused document) renders a distinct failure
 * glyph, announces itself through the live region, and emits both `lr-error` and the retained,
 * detailed `lr-copy-error` alias.
 *
 * Optional `size` selects the shared `2xs` through `xl` height, glyph-font and radius ladder for
 * the built-in trigger; `small`/`medium`/`large` alias `s`/`m`/`l`. Unset preserves its established
 * shared `--lr-icon-button-size` floor (2.25rem by default) and inherited glyph font. A selected
 * tier supplies the composed icon button's `--lr-icon-button-size-scope` input, retaining its
 * coarse-pointer/no-hover minimum of 2.75rem/44px and allowing larger icon content to grow it.
 * Shared form-control theme inputs retune the selected tier; public `--lr-icon-button-*` paint
 * tokens and `::part(base-control)` remain available. With `size` unset, ancestor
 * `--lr-icon-button-size-scope` and `--lr-theme-icon-button-size` inputs still control the hit
 * area. A custom default-slot trigger keeps its caller-owned geometry at every tier.
 *
 * @customElement lr-copy-button
 * @slot - A custom trigger. When present, it replaces the built-in icon button.
 * @slot copy-icon - Resting copy icon for the built-in button.
 * @slot success-icon - Confirmation icon for the built-in button.
 * @slot error-icon - Failure icon for the built-in button.
 * @event lr-copy - Clipboard writing fulfilled. The frozen shared outcome detail is
 *   `{ ok: true, text }`. Failed writes emit `lr-copy-error` instead.
 * @event lr-error - The source could not be resolved or clipboard writing failed. A bubbling,
 *   composed, non-cancelable `CustomEvent` with no detail, matching the mapped notification. When
 *   handling a bubbling `lr-error`, compare its origin with this button to tell it from a failure
 *   of a nested icon.
 * @event lr-copy-error - Source resolution or clipboard writing failed. The frozen detail is
 *   `{ ok: false, text, reason, error }`, where
 *   `reason` is `'unsupported' | 'denied' | 'failed'` and `error` is the platform error (a
 *   `DOMException` for a real rejection) or a component-created source error. Retained as a
 *   richer Lyra compatibility alias for `lr-error`.
 * @event lr-toolbar-actions-change - The logical action exposed to a parent toolbar changed its
 *   disabled state or backing trigger. Bubbling, composed, and non-cancelable.
 * @csspart base - The built-in trigger, which is a composed `<lr-icon-button>` rather than this
 *   component's own `<button>` as of 16.0.0. It still owns the accessible name, the activation and
 *   every part token below; its paint (background, radius, hover/press mixes, focus ring, hit-area
 *   floor) now comes from `<lr-icon-button>`'s own `--lr-icon-button-*` contract, so a rule that
 *   set `background`/`border`/`padding` through `::part(base)` must move to `base-control` or to
 *   the token.
 * @csspart button - Mapped alias for `base` on the same composed trigger.
 * @csspart base-control - The composed `<lr-icon-button>`'s own native control, forwarded so the
 *   painted surface stays reachable across the extra shadow boundary.
 * @csspart base-success - The trigger while the copied confirmation is showing.
 * @csspart base-error - The trigger while the failure state is showing.
 * @csspart copy-icon - The resting copy glyph.
 * @csspart success-icon - The confirmation glyph.
 * @csspart error-icon - The failure glyph.
 * @csspart feedback - Visually hidden, `aria-hidden` mirror of the outcome text. The announcement
 * uses the shared light-DOM polite region because live regions inside shadow roots are not reliable;
 * style the composed tooltip through its `tooltip__*` parts.
 * @csspart copy-button - Web Awesome-named outer wrapper: the nested tooltip element that
 *   contains the trigger.
 * @csspart tooltip__base - The nested tooltip's base wrapper.
 * @csspart tooltip__base__popup - The nested tooltip's popup wrapper.
 * @csspart tooltip__base__arrow - The nested tooltip's arrow.
 * @csspart tooltip__body - The nested tooltip's content wrapper.
 * @cssprop [--error-color=var(--lr-color-danger)] - Error-state icon color.
 * @cssprop [--success-color=var(--lr-color-success)] - Success-state icon color.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override for
 *   {@link positioningStrategy}/`hoist`, read by the composed tooltip when neither instance
 *   property is explicitly set.
 * @cssstate success - The clipboard write completed.
 * @cssstate error - Source resolution or clipboard writing failed.
 * @status stable
 * @since 4.0.0
 */
export class LyraCopyButton extends LyraElement<LyraCopyButtonEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    copied: LYRA_DEFAULT_copied,
    copy: LYRA_DEFAULT_copy,
    copyFailed: LYRA_DEFAULT_copyFailed,
    loading: LYRA_DEFAULT_loading,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, sizes, styles];

  /** The plain text to copy. */
  @property({ converter: declaredDefaultConverter('') }) value = '';

  /** Lazily produces text on activation when both `from` and `value` are empty.
   * May return a string or a promise. Only one provider activation runs while pending. */
  @property({ attribute: false }) valueProvider?: (() => string | Promise<string>) | undefined;

  /** Id-based source expression. Takes precedence over `value`; supports `id`, `id[attr]`, and
   * `id.property`. */
  @property({ converter: declaredDefaultConverter('') }) from = '';

  /** Accessible name and resting tooltip text. When omitted, uses localized Copy; an explicit
   *  empty string intentionally suppresses that fallback. */
  @property({ attribute: 'copy-label', converter: optionalStringConverter }) copyLabel?: string;

  /** Confirmation accessible name and tooltip text. When omitted, uses localized Copied; an
   *  explicit empty string intentionally suppresses that fallback. */
  @property({ attribute: 'success-label', converter: optionalStringConverter }) successLabel?: string;

  /** Failure accessible name and tooltip text. When omitted, uses localized failure copy; an
   *  explicit empty string intentionally suppresses that fallback. */
  @property({ attribute: 'error-label', converter: optionalStringConverter }) errorLabel?: string;

  /** Tooltip behavior: normal hover or keyboard-focus tooltip plus feedback, feedback only, or
   *  disabled. Keyboard focus means the focused control matches `:focus-visible` and no pointer
   *  press preceded it; focus of any kind still describes the button. */
  @property({ reflect: true, converter: COPY_BUTTON_TOOLTIP })
  tooltip: LyraCopyButtonTooltip = 'full';

  /** Side on which the tooltip appears. */
  @property({ attribute: 'tooltip-placement', reflect: true, converter: COPY_BUTTON_TOOLTIP_PLACEMENT })
  tooltipPlacement: LyraCopyButtonTooltipPlacement = 'top';

  private readonly strategy = new PositioningStrategyState(this);

  /**
   * CSS positioning scheme the tooltip is laid out with (`'absolute'` or `'fixed'`), matching
   * `<lr-popover>`, `<lr-dropdown>`, and `<lr-tooltip>`. `'absolute'` (the default) keeps the
   * tooltip in its local scrolling context; `'fixed'` escapes clipped containers. Unsupported
   * values normalize to `'absolute'`. When unset on the instance, `--lr-positioning-strategy`
   * cascades to the composed tooltip.
   * @default 'absolute'
   */
  @property({
    attribute: 'positioning-strategy',
    reflect: true,
    converter: positioningStrategyConverter,
  })
  get positioningStrategy(): PlaceStrategy {
    return this.strategy.value;
  }
  set positioningStrategy(next: PlaceStrategy) {
    this.strategy.set(next);
  }

  /**
   * Retained boolean alias of {@link positioningStrategy} (`hoist` === `positioningStrategy === 'fixed'`).
   * Use fixed positioning for the tooltip so it can escape clipped containers.
   * @default false
   */
  @property({ type: Boolean, reflect: true })
  get hoist(): boolean {
    return this.strategy.hoist;
  }
  set hoist(next: boolean) {
    this.strategy.setHoist(next);
  }

  /** Accessible name forwarded from the host to the internal button. When unset or blank, the
   * localized Copy/Copied/failure state provides the name so the icon-only trigger never becomes
   * unnamed. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  /** Prevent activation and remove the internal button from the tab order. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Optional shared density tier for the built-in trigger. Unset preserves its original geometry. */
  @property({ reflect: true, converter: optionalSizeConverter })
  size: LyraSize | undefined;

  /** How long, in milliseconds, the copied confirmation or failure state remains visible.
   *  Defaults to `1000`. A non-finite value falls back to `1000`; a negative one clamps to `0`. */
  @property({ converter: blankNumberConverter(DEFAULT_FEEDBACK_DURATION), attribute: 'feedback-duration' }) feedbackDuration: number = DEFAULT_FEEDBACK_DURATION;

  @state() private status: CopyStatus = 'rest';
  // Acquired on connect, not on the first outcome: assistive tech has to have been observing a
  // live region *before* text arrives for the change to be announced at all, and the first copy
  // can land in the same task this element is appended in.
  /** Handle on the shared light-DOM live region outcomes actually announce through -- a region
   *  rendered inside this shadow root is not reliably announced (JAWS with Firefox ignores one
   *  outright), so `[part="feedback"]` is only an `aria-hidden` mirror. */
  private readonly sink = new AnnouncementSinkController(this, { eager: ['polite'] });

  @state() private hasCustomTrigger = false;

  /** Whether the default slot's assignment has been read at least once, and (when it has) the
   *  custom-trigger element that read found -- `undefined` for "no custom trigger", distinct from
   *  "never collected". */
  private triggerCollected = false;
  private lastObservedTrigger: HTMLElement | undefined;

  @query('[part~="base"]') private buttonEl?: LyraIconButton;

  @query('slot:not([name])') private defaultSlot?: HTMLSlotElement;

  private readonly internals = attachInternalsSafely(this);

  private readonly toolbarAction = this.createToolbarAction();

  constructor() {
    super();
    // `aria-label` is the retained public spelling for naming the internal button. A default
    // group role also makes that host-level attribute valid ARIA when the copy button is nested
    // inside another component's axe-tested subtree; the actual activation role remains on the
    // native button (or on the consumer's custom trigger).
    /** Default ARIA role of the host, `'group'`; an author-supplied `role` attribute is preserved. */
    this.internals.role = 'group';
  }

  /** Reverts the copied or failed feedback; owned by the current document's window. */
  private readonly feedbackTimer = new OwnedTimeout(this);

  /** Bumped by every activation, every source change, and every disconnect, so an in-flight
   *  clipboard promise that settles late can tell whether its outcome still describes the text
   *  the button is currently showing. */
  private copyGeneration = 0;
  private pendingProvider?: () => string | Promise<string>;
  /** The source the shown feedback belongs to. */
  private feedbackSource?: { readonly value: string; readonly from: string };

  /** Retires the feedback and any running copy of a former source. An activation calls this itself,
   *  so the update for a source assigned just before it does not retire the new copy. */
  private retireFormerSource(): void {
    const { value, from, feedbackSource } = this;
    const changed = !feedbackSource || feedbackSource.value !== value || feedbackSource.from !== from;
    if (changed) this.feedbackSource = { value, from };
    if (this.hasUpdated && (
      changed || (this.pendingProvider !== undefined && this.pendingProvider !== this.valueProvider)
    )) this.resetFeedback();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.retireFormerSource();
    if (this.hasUpdated && this.disabled && this.status === 'pending') this.resetFeedback();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('disabled') || changed.has('hasCustomTrigger')) {
      this.emit('lr-toolbar-actions-change');
    }
    this.syncHostRelationships();
  }

  private hostRelationshipLeases: Array<{ update(target: HTMLElement | null): void; release(): void }> = [];
  private relationshipSyncGeneration = 0;

  /** Projects the host's own `aria-describedby`/`aria-labelledby` onto the inner native button. */
  private syncHostRelationships(): void {
    const generation = ++this.relationshipSyncGeneration;
    const iconButton = this.buttonEl;
    if (!iconButton) {
      this.releaseHostRelationships();
      return;
    }
    void iconButton.updateComplete.then(() => {
      if (
        generation !== this.relationshipSyncGeneration ||
        !this.isConnected ||
        !iconButton.isConnected ||
        iconButton.getRootNode() !== this.renderRoot
      ) {
        return;
      }
      const target = iconButton.control;
      if (this.hostRelationshipLeases.length === 0) {
        this.hostRelationshipLeases = [
          acquireNativeControlDescription(this, target, () => ''),
          acquireResolvedAriaRelationship(this, target, 'aria-labelledby'),
        ];
      } else {
        for (const lease of this.hostRelationshipLeases) lease.update(target);
      }
    });
  }

  private releaseHostRelationships(): void {
    this.relationshipSyncGeneration += 1;
    for (const lease of this.hostRelationshipLeases) lease.release();
    this.hostRelationshipLeases = [];
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // happy-dom (through at least 20.14.5) never fires the default slot's INITIAL `slotchange` --
    // see `collectInitialSlotAssignment`'s own doc -- so a copy button whose custom trigger child
    // already exists at connect (the ordinary "render once data is ready" Lit pattern) would
    // otherwise never learn about it: the built-in `<lr-icon-button>` keeps rendering alongside
    // the slotted trigger instead of yielding to it. Collect once here too, from the slot's
    // current assignment.
    // Deferred a microtask: `hasCustomTrigger`
    // is reactive, so writing it synchronously inside `firstUpdated()` -- after this same update
    // has already been marked complete -- trips Lit's "scheduled an update after an update
    // completed" dev warning. A real `slotchange` event runs this same collection from a
    // task/microtask entirely outside the update cycle, which never trips it; queuing a microtask
    // here reproduces that same "outside the cycle" timing instead of writing `hasCustomTrigger`
    // from inside it. Still guaranteed to land before any caller's own `await el.updateComplete`
    // continuation: that continuation is queued only once this update's promise resolves, later in
    // this same synchronous turn, so it always joins the microtask queue behind the one queued here.
    const slot = this.defaultSlot;
    queueMicrotask(() => {
      collectInitialSlotAssignment(slot, (s) => this.onDefaultSlotChangeFromSlot(s));
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // Axe cannot yet see ElementInternals' default ARIA role in every engine, so expose the same
    // default through markup while still preserving any role the author supplied before connect.
    if (!this.hasAttribute('role')) this.setAttribute('role', 'group');
    // Lit SSR mirrors the internals role as `role` plus a `hydrate-internals-role` marker, and
    // hydration strips every marked attribute; dropping the marker keeps this same role fallback.
    if (this.getAttribute('hydrate-internals-role') === this.getAttribute('role'))
      this.removeAttribute('hydrate-internals-role');
    // Disconnecting released the projected host relationships, and a plain move schedules no
    // update to restore them.
    if (this.hasUpdated) this.syncHostRelationships();
  }

  override disconnectedCallback(): void {
    this.toolbarAction.releaseTabIndex?.();
    this.releaseHostRelationships();
    super.disconnectedCallback();
    this.resetFeedback();
  }

  override adoptedCallback(): void {
    this.toolbarAction.releaseTabIndex?.();
    this.releaseHostRelationships();
    super.adoptedCallback();
    this.sink.adopted();
    // Adoption may occur while already disconnected, so defensively retire old-realm resources
    // even when no additional disconnected callback will run.
    this.resetFeedback();
  }

  private cancelFeedbackTimer(): void {
    this.feedbackTimer.cancel();
  }

  /** @internal Resets displayed feedback and retires in-flight writes when an enclosing component replaces its source. */
  [COPY_BUTTON_RESET](): void {
    this.resetFeedback();
  }

  private resetFeedback(): void {
    this.copyGeneration += 1;
    this.cancelFeedbackTimer();
    this.setStatus('rest');
  }

  private setStatus(status: CopyStatus): void {
    this.status = status;
    if (status !== 'pending') this.pendingProvider = undefined;
    this.internals.ariaBusy = status === 'pending' ? 'true' : null;
    setCustomState(this.internals, 'success', status === 'success');
    setCustomState(this.internals, 'error', status === 'error');
  }

  private customTrigger(): HTMLElement | undefined {
    return this.defaultSlot?.assignedElements({ flatten: true }).find(isHtmlElement);
  }

  private activeTrigger(): HTMLElement | undefined {
    return this.hasCustomTrigger ? this.customTrigger() : this.buttonEl;
  }

  /** The built-in trigger's OWN logical action. A roving toolbar has to lease the tab stop of the
   *  native control inside the composed `<lr-icon-button>`: writing `tabindex` on that custom
   *  element host neither adds nor removes its shadow-internal button's stop, so a host-level lease
   *  would leave every copy button permanently tabbable. `undefined` while a consumer's own custom
   *  trigger is in use -- that element IS the native control, and the lease below applies to it
   *  directly. */
  private composedTriggerAction(): LyraToolbarAction | undefined {
    if (this.hasCustomTrigger) return undefined;
    const [action] = this.buttonEl?.getToolbarActions() ?? [];
    return action;
  }

  private createToolbarAction(): LyraToolbarAction {
    const host = this;
    const lease = leaseTabIndex();
    let delegated: LyraToolbarAction | undefined;
    const releaseDelegated = (): void => {
      const previous = delegated;
      delegated = undefined;
      previous?.releaseTabIndex?.();
    };
    const releaseTabIndex = (): void => {
      releaseDelegated();
      lease.release();
    };
    return {
      id: 'copy',
      get disabled() {
        const trigger = host.activeTrigger();
        return !trigger || host.disabled || (trigger as Partial<HTMLButtonElement>).disabled === true;
      },
      focus(options) {
        host.activeTrigger()?.focus(options);
      },
      setTabIndex(tabIndex) {
        const composed = host.composedTriggerAction();
        if (composed) {
          if (delegated !== composed) {
            releaseTabIndex();
            delegated = composed;
          }
          composed.setTabIndex(tabIndex);
          return;
        }
        releaseDelegated();
        lease.set(host.activeTrigger() ?? undefined, tabIndex);
      },
      releaseTabIndex,
      matchesEventPath(path) {
        // `!= null`, not `!== undefined`: `activeTrigger()` can hand back the `buttonEl` @query,
        // whose Lit getter is `this.renderRoot?.querySelector(selector) ?? null` -- so before the
        // first render this is NULL and an `!== undefined` guard would guard nothing.
        const trigger = host.activeTrigger();
        return trigger != null && path.includes(trigger);
      },
    };
  }

  /** The stable logical copy action exposed to an enclosing composite toolbar. Its optional
   *  release method restores an untouched authored trigger tabindex when the parent leaves. */
  getToolbarActions(): readonly LyraToolbarAction[] {
    return [this.toolbarAction];
  }

  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.activeTrigger()?.focus(options);
  }

  override blur(): void {
    this.activeTrigger()?.blur();
  }

  /** Activates the native button, matching the host focus/blur forwarding contract. */
  override click(): void {
    if (deferClick(this)) return;
    this.activeTrigger()?.click();
  }

  private sourceById(id: string): Element | null {
    const root = this.getRootNode();
    if (
      (root.nodeType === 9 || root.nodeType === 11) &&
      typeof (root as Partial<Document | ShadowRoot>).getElementById === 'function'
    ) {
      const source = (root as Document | ShadowRoot).getElementById(id);
      if (isElementNode(source)) return source;
    }
    // A shadow-root-local id wins so duplicate ids cannot unexpectedly cross a component
    // boundary. The mapped `from` contract is nevertheless document-scoped when no local
    // candidate exists, matching ordinary author markup and remaining correct after adoption.
    const documentSource = this.ownerDocument.getElementById(id);
    return isElementNode(documentSource) ? documentSource : null;
  }

  private resolveCopyText(): string {
    if (!this.from) {
      if (!this.value) throw new CopySourceError('The copy value is empty.');
      return this.value;
    }

    const expression = this.from.trim();
    const attributeMatch = /^(.*?)\[([^\]]+)\]$/.exec(expression);
    const propertyMatch = attributeMatch ? null : /^(.*?)\.([^.]*)$/.exec(expression);
    const id = (attributeMatch?.[1] ?? propertyMatch?.[1] ?? expression).trim();
    const splitSource = id ? this.sourceById(id) : null;
    const wholeIdSource =
      !splitSource && (attributeMatch || propertyMatch) ? this.sourceById(expression) : null;
    const source = splitSource ?? wholeIdSource;
    if (!source) throw new CopySourceError(`The copy source "${id}" was not found.`);

    let resolved: unknown;
    if (wholeIdSource) {
      resolved = source.textContent;
    } else if (attributeMatch) {
      const attribute = attributeMatch[2]!.trim();
      resolved = attribute ? source.getAttribute(attribute) : null;
    } else if (propertyMatch) {
      const propertyName = propertyMatch[2]!.trim();
      resolved = propertyName ? (source as unknown as Record<string, unknown>)[propertyName] : undefined;
    } else {
      resolved = source.textContent;
    }

    const text = resolved == null ? '' : String(resolved);
    if (!text) throw new CopySourceError(`The copy source "${expression}" resolved to an empty value.`);
    return text;
  }

  private showStatus(status: CopyStatus): void {
    const owner = this.ownerDocument.defaultView;
    if (!this.isConnected || !owner) return;
    this.setStatus(status);
    // Announced from the transition, not from a rendered text change: the shared region appends
    // each announcement as its own node, so copying twice in a row is read twice instead of the
    // second one being a silent no-op.
    this.sink.announcePolite(this.statusLabel(status));
    // A NaN/negative feedbackDuration (a bad attribute, or a stray programmatic assignment) must
    // not reach setTimeout() unsanitized. Any
    // earlier pending revert is replaced, and a reset, disconnect or adoption cancels this one.
    const duration = finiteDuration(this.feedbackDuration, DEFAULT_FEEDBACK_DURATION, 0);
    this.feedbackTimer.schedule(duration, () => this.setStatus('rest'));
  }

  private reportCopy(outcome: LyraClipboardWriteOutcome, current: () => boolean): void {
    reportCopyOutcome({
      announce: ok => this.showStatus(ok ? 'success' : 'error'),
      emit: (name: 'lr-copy' | 'lr-error' | 'lr-copy-error', detail) => this.emit(name, detail ?? null),
      // A component that renders this button reports a failure as `lr-copy-error` alone.
      genericError: !this.hasAttribute('data-detailed-error-only'),
    }, outcome, current);
  }

  private async copy(): Promise<void> {
    if (this.disabled) return;
    this.retireFormerSource();
    if (this.status === 'pending') return;
    const generation = ++this.copyGeneration;
    const owner = this.isConnected ? this.ownerDocument.defaultView : null;
    const provider = this.valueProvider;
    if (!this.from && !this.value && typeof provider === 'function') {
      if (owner) await this.copyFromProvider(provider, generation, owner);
      return;
    }
    let text = '';
    try {
      text = this.resolveCopyText();
    } catch (error) {
      this.reportCopy(copyOutcome('failure', { text, error }), () => this.isCurrentCopy(generation));
      return;
    }
    if (!owner) return;
    const outcome = await writeClipboardText(owner, text);
    // Disabling while the write is in flight drops its outcome, as on the provider path.
    this.reportCopy(outcome, () => this.isCurrentCopy(generation, owner) && !this.disabled);
  }

  private async copyFromProvider(
    provider: () => string | Promise<string>,
    generation: number,
    owner: Window,
  ): Promise<void> {
    const current = () => this.isCurrentCopy(generation, owner) &&
      !this.disabled && !this.from && !this.value && this.valueProvider === provider;
    this.cancelFeedbackTimer();
    this.pendingProvider = provider;
    this.setStatus('pending');
    let outcome: LyraClipboardWriteOutcome | undefined;
    try {
      const result = provider();
      const requireText = (text: unknown): string => {
        if (typeof text !== 'string' || text.length === 0) throw new CopySourceError('The copy provider returned no text.');
        return text;
      };
      outcome = typeof result === 'string'
        ? await writeAcceptedClipboardText(owner, requireText(result), current)
        : await writeAcceptedClipboardValue(owner, Promise.resolve(result).then(requireText), current);
    } catch (error) {
      outcome = copyOutcome('failure', { text: '', error });
    }
    if (!this.isCurrentCopy(generation, owner)) return;
    if (!current() || !outcome) {
      this.setStatus('rest');
      return;
    }
    this.reportCopy(outcome, current);
  }

  private isCurrentCopy(generation: number, owner?: Window): boolean {
    return (
      this.isConnected &&
      generation === this.copyGeneration &&
      (owner === undefined || this.ownerDocument.defaultView === owner)
    );
  }

  private onClick = (): void => {
    void this.copy();
  };

  private onDefaultSlotChange = (event: Event): void => {
    this.onDefaultSlotChangeFromSlot(event.currentTarget as HTMLSlotElement);
  };

  /**
   * Reads the default slot's currently assigned elements and updates `hasCustomTrigger` --
   * wired as the `slotchange` handler (via `onDefaultSlotChange`) for every later mutation, and
   * called once more from `firstUpdated()` (see `collectInitialSlotAssignment`) to cover an
   * environment, or a real-browser timing race, where the slot's initial assignment never fires
   * `slotchange`. Idempotent over an unchanged assignment: `lastObservedTrigger` is the identity
   * of the trigger element the previous call resolved (or `undefined` for "no custom trigger"), so
   * a second call that resolves the exact same element finds nothing new and is a silent no-op.
   */
  private onDefaultSlotChangeFromSlot(slot: HTMLSlotElement): void {
    const trigger = slot.assignedElements({ flatten: true }).find(isHtmlElement);
    if (this.triggerCollected && trigger === this.lastObservedTrigger) return;
    this.triggerCollected = true;
    this.lastObservedTrigger = trigger;
    const hasCustomTrigger = trigger !== undefined;
    if (hasCustomTrigger !== this.hasCustomTrigger) {
      this.hasCustomTrigger = hasCustomTrigger;
      return;
    }
    // Replacing one custom trigger with another leaves the boolean state unchanged but still
    // requires the parent toolbar to transfer its roving tab stop to the new backing node.
    this.emit('lr-toolbar-actions-change');
  }

  private onCustomTriggerClick = (): void => {
    if (this.hasCustomTrigger) void this.copy();
  };

  private stopInternalTooltipEvent = (event: Event): void => {
    event.stopPropagation();
  };

  private statusLabel(status: CopyStatus): string {
    if (status === 'pending') return this.localize('loading');
    const label = status === 'success' ? this.successLabel : status === 'error' ? this.errorLabel : this.copyLabel;
    return label === ''
      ? ''
      : normalizeLabel(label) ?? this.localize(status === 'success' ? 'copied' : status === 'error' ? 'copyFailed' : 'copy');
  }

  private renderIcon(): TemplateResult {
    if (this.status === 'pending') {
      return html`<span part="copy-icon" data-pending aria-hidden="true">${spinnerIcon()}</span>`;
    }
    if (this.status === 'error') {
      return html`<span part="error-icon" aria-hidden="true"><slot name="error-icon">${errorCircleIcon()}</slot></span>`;
    }
    if (this.status === 'success') {
      return html`<span part="success-icon" aria-hidden="true"><slot name="success-icon">${checkIcon()}</slot></span>`;
    }
    return html`<span part="copy-icon" aria-hidden="true"><slot name="copy-icon">${copyIcon()}</slot></span>`;
  }

  override render(): TemplateResult {
    // Empty at rest so the live region announces only real outcomes -- including the first one
    // after mount, which no announcement should precede.
    const statusLabel = this.statusLabel(this.status);
    const feedback = this.status === 'rest' ? '' : statusLabel;
    // State encoded in the part name, since `::part(base)[data-state]` is invalid CSS and
    // silently never matches. Consumers style the failure with `::part(base-error)`.
    const part =
      this.status === 'success'
        ? 'base button base-success'
        : this.status === 'error'
        ? 'base button base-error'
        : 'base button';
    const tooltipDisabled = this.tooltip === 'none' || statusLabel.trim() === '';
    const tooltipOpen = !tooltipDisabled && this.status !== 'rest';
    const buttonLabel = this.accessibleLabel?.trim() ? this.accessibleLabel : statusLabel;
    return html`<lr-tooltip
        part="copy-button"
        .strings=${this.strings}
        .trigger=${this.tooltip === 'full' ? 'hover focus' : 'manual'}
        .placement=${this.tooltipPlacement}
        .positioningStrategy=${this.strategy.authored as PlaceStrategy}
        .disabled=${tooltipDisabled}
        .open=${tooltipOpen}
        @lr-show=${this.stopInternalTooltipEvent}
        @lr-after-show=${this.stopInternalTooltipEvent}
        @lr-hide=${this.stopInternalTooltipEvent}
        @lr-after-hide=${this.stopInternalTooltipEvent}
        exportparts="base:tooltip__base, base__popup:tooltip__base__popup, base__arrow:tooltip__base__arrow, body:tooltip__body"
        >${this.hasCustomTrigger
          ? nothing
          : html`<lr-icon-button
                .strings=${this.strings}
                slot="trigger"
                part=${part}
                exportparts="button:base-control"
                ?disabled=${this.disabled}
                aria-label=${buttonLabel}
                aria-busy=${this.status === 'pending' ? 'true' : 'false'}
                @click=${this.onClick}
                >${this.renderIcon()
              }</lr-icon-button>`
        }<slot slot="trigger" @slotchange=${this.onDefaultSlotChange} @click=${this.onCustomTriggerClick}></slot
        ><span>${statusLabel}</span
      ></lr-tooltip
      ><span part="feedback" aria-hidden="true">${feedback}</span>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-copy-button': LyraCopyButton;
  }
}
