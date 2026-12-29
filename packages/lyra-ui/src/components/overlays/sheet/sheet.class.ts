import { html, isServer, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { SettledAnnouncements } from '../../../internal/settled-announcement.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import {
  blankNumberConverter,
  literalSetConverter,
  omittedEmptyStringConverter,
  repairReflectedNumber,
  trueDefaultBooleanConverter,
} from '../../../internal/converters.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { captureFocusReturnOpener } from '../../../internal/deferred-focus-return.js';
import { closeIcon } from '../../../internal/icons.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { ModalOpenRequest } from '../../../internal/modal-open-request.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { registerNativeModalContext } from '../../../internal/native-modal-context.js';
import { clamp, finiteCount } from '../../../internal/numbers.js';
import { activateOverlay, type OverlayHandle } from '../../../internal/overlay-manager.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import {
  armClickSuppression,
  capturePointer,
  releasePointer,
  togglePointerGesture,
} from '../../../internal/pointer-capture.js';
import {
  animateRegisteredTogether,
  type RegisteredAnimationRequest,
  type RegisteredAnimationSpec,
} from '../../../internal/registered-animation.js';
import { isRtl } from '../../../internal/rtl.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { styleMap } from '../../../internal/style-map.js';
import {
  DEFAULT_SHEET_DETENTS,
  SHEET_PLACEMENTS,
  DETENT_PERCENT_FORMAT,
  clampDetentIndex,
  computeDragRatio,
  detentPercent,
  dragGrowthSign,
  effectiveReleaseVelocity,
  normalizeDetents,
  parseDetentsAttribute,
  resolveDragSnap,
  resolveHandleKeyAction,
  sheetAxis,
  type LyraSheetCloseDetail,
  type LyraSheetCloseReason,
  type LyraSheetCloseSource,
  type LyraSheetHideDetail,
  type LyraSheetPlacement,
  type LyraSheetRequestCloseDetail,
  type LyraSheetSnapChangeDetail,
} from './sheet-model.js';
import { styles } from './sheet.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_sheetLabel, LYRA_DEFAULT_sheetResizeHandle, LYRA_DEFAULT_sheetSnapped } from '../../../internal/default-strings/overlays.generated.js';
import { LYRA_DEFAULT_close } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type {
  LyraSheetCloseDetail,
  LyraSheetCloseReason,
  LyraSheetCloseSource,
  LyraSheetHideDetail,
  LyraSheetPlacement,
  LyraSheetRequestCloseDetail,
  LyraSheetSnapChangeDetail,
};

/** Events dispatched by `<lr-sheet>`. */
export interface LyraSheetEventMap {
  'lr-show': CustomEvent<null>;
  'lr-after-show': CustomEvent<null>;
  'lr-close-request': CustomEvent<LyraSheetRequestCloseDetail>;
  'lr-hide': CustomEvent<LyraSheetHideDetail>;
  'lr-close': CustomEvent<LyraSheetCloseDetail>;
  'lr-after-hide': CustomEvent<null>;
  'lr-snap-change': CustomEvent<LyraSheetSnapChangeDetail>;
}

const PLACEMENT_CONVERTER = literalSetConverter<LyraSheetPlacement>(SHEET_PLACEMENTS, 'bottom');

const DETENTS_CONVERTER = Object.freeze({
  fromAttribute: parseDetentsAttribute,
});

interface ActiveDragState {
  readonly pointerId: number;
  readonly handle: HTMLElement;
  readonly ownerWindow: Window;
  readonly resize: OwnedResizeObserver;
  readonly placement: LyraSheetPlacement;
  readonly nonModal: boolean;
  readonly detents: readonly number[];
  readonly axis: 'block' | 'inline';
  readonly direction: 'ltr' | 'rtl';
  readonly viewportExtent: number;
  readonly startCoord: number;
  readonly startIndex: number;
  readonly startRatio: number;
  lastCoord: number;
  lastTime: number;
  velocityPxPerMs: number;
  hasVelocitySample: boolean;
  currentRatio: number;
  moved: boolean;
}

function safeText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * An interactive bottom sheet with multiple snap positions (detents) that can attach to any logical
 * viewport edge.
 * The `bottom`, `top`, `start`, and `end` placements support pointer and touch dragging,
 * velocity-aware snapping, optional drag-to-dismiss, and modal or non-modal (modeless) presentation.
 *
 * Uses a native `<dialog>` top-layer element (`showModal()` by default; `show()` when
 * `non-modal` is set so underlying maps or dashboards stay interactive) coordinated through Lyra's
 * shared overlay stack for Escape ordering, focus trapping, focus return, and document scroll
 * locking.
 *
 * @customElement lr-sheet
 * @summary Draggable bottom sheet with multiple snap positions, logical edge placement, and modal or non-modal presentation.
 * @slot - The sheet body content.
 * @slot label - Custom header title content (overrides the `label` property when populated).
 * @slot header-actions - Extra controls rendered in the header row before the close button.
 * @slot footer - Action controls rendered in the sheet footer row.
 * @event lr-show - Fired before the sheet opens. Cancelable (`preventDefault()` keeps it closed).
 * @event lr-after-show - Fired after the sheet finishes opening.
 * @event lr-close-request - Single cancelable dismissal proposal before closing (`{ reason }`). Covers built-in controls (`'escape'`, `'backdrop'`, `'close-button'`, `'drag'`), `close()`, `hide()`, and setting `open = false`. `preventDefault()` keeps the sheet open.
 * @event lr-hide - Non-cancelable notification emitted immediately after a close is accepted (or when an open sheet unmounts); detail is `{ reason }`.
 * @event lr-close - Non-cancelable notification emitted after a close is accepted (or when an open sheet unmounts); detail is `{ reason }`.
 * @event lr-after-hide - Fired after the sheet finishes closing.
 * @event lr-snap-change - Fired when the active detent changes via drag, keyboard, or `snapTo()` (`{ index, detent }`).
 * @csspart base - Native `<dialog>` container (`showModal()` when modal, `show()` when non-modal).
 * @csspart backdrop - Full-viewport scrim rendered behind the panel in modal mode.
 * @csspart panel - Sheet surface sized to the active detent fraction.
 * @csspart handle - Draggable and keyboard-operable detent handle (`role="slider"`).
 * @csspart handle-bar - Visual drag indicator pill inside `handle`.
 * @csspart header - Header row containing title, `header-actions`, and close button.
 * @csspart title - Heading wrapper naming the sheet.
 * @csspart header-actions - Wrapper around the `header-actions` slot.
 * @csspart close-button - Built-in close button rendered unless `without-dismiss` is set.
 * @csspart body - Scrollable wrapper around the default slot.
 * @csspart footer - Wrapper around the `footer` slot.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-highest)] - Shared overlay surface fill inherited when `--lr-sheet-bg` is unset.
 * @cssprop [--lr-overlay-border=var(--lr-color-border-subtle)] - Shared overlay border color inherited when `--lr-sheet-border-color` is unset.
 * @cssprop [--lr-sheet-bg=var(--lr-overlay-surface)] - Panel background color.
 * @cssprop [--lr-sheet-color=var(--lr-overlay-color, inherit)] - Panel text color.
 * @cssprop [--lr-sheet-border-color=var(--lr-overlay-border)] - Panel edge and divider color.
 * @cssprop [--lr-sheet-radius=var(--lr-overlay-radius)] - Corner radius on the inward edges of the sheet.
 * @cssprop [--lr-sheet-shadow=var(--lr-overlay-shadow-modal)] - Panel elevation shadow.
 * @cssprop [--lr-sheet-overlay-color=var(--lr-color-overlay)] - Modal backdrop scrim color.
 * @cssprop [--lr-sheet-backdrop-filter=none] - Optional backdrop-filter applied to the modal scrim.
 * @cssprop [--lr-sheet-spacing=var(--lr-space-l)] - Body padding and header/footer inline padding.
 * @cssprop [--lr-sheet-spacing-block=var(--lr-space-m)] - Header and footer block padding.
 * @cssprop [--lr-sheet-duration=var(--lr-duration-base)] - Enter, exit, and snap transition duration.
 * @cssprop [--lr-sheet-backdrop-duration=var(--lr-duration-fast)] - Backdrop fade duration.
 * @cssprop [--lr-sheet-handle-color=var(--lr-color-border-strong)] - Drag indicator pill fill color.
 * @cssprop [--lr-sheet-handle-hover-bg=var(--lr-color-brand-quiet)] - Drag handle hover background.
 * @cssprop [--lr-sheet-handle-active-bg] - Drag handle pressed background.
 * @cssprop [--lr-sheet-handle-width=var(--lr-size-2-5rem)] - Drag indicator length along the edge.
 * @cssprop [--lr-sheet-handle-height=var(--lr-size-4px)] - Drag indicator thickness.
 * @cssprop [--lr-sheet-close-color=var(--lr-color-text-quiet)] - Close button resting color.
 * @cssprop [--lr-sheet-close-hover-color=var(--lr-color-brand)] - Close button hover and pressed color.
 * @cssprop [--lr-sheet-close-hover-bg=var(--lr-color-brand-quiet)] - Close button hover background.
 * @cssprop [--lr-sheet-close-active-bg] - Close button pressed background.
 * @status experimental
 * @since 38.3.0
 */
export class LyraSheet extends LyraElement<LyraSheetEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    close: LYRA_DEFAULT_close,
    sheetLabel: LYRA_DEFAULT_sheetLabel,
    sheetResizeHandle: LYRA_DEFAULT_sheetResizeHandle,
    sheetSnapped: LYRA_DEFAULT_sheetSnapped,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    modal: ['nonModal', (value) => !value, (value) => !value],
    dismissible: ['withoutDismiss', (value) => !value, (value) => !value],
    showHandle: ['withoutHandle', (value) => !value, (value) => !value],
  };

  private _open = false;
  private _detents: readonly number[] = DEFAULT_SHEET_DETENTS;
  private _activeDetent = 0;
  private _label = '';

  private readonly titleId = nextId('sheet-title');
  private readonly helperSlot = nextId('sheet-helper');
  private readonly slotPresence = new SlotPresenceController(this, { namedOnly: true });
  private readonly announcer = new AnnouncementSinkController(this);
  private readonly settled = new SettledAnnouncements((message) => this.announcer.announcePolite(message));
  private readonly hostDescription = new HostDescriptionController(this, () => this.dialogEl);
  private readonly openRequest = new ModalOpenRequest();
  /** Counts openings, so that a listener of a close cannot make it report on a later opening. */
  private openings = 0;
  /** Detent of the last `show(index)` made by a listener of the running open or close request. */
  private preflightDetent?: number | undefined;

  private overlay?: OverlayHandle;
  private focusReturnOpener: HTMLElement | null = null;
  private helperMountElement?: HTMLElement;
  private releaseNativeContext?: () => void;
  private pendingScrollLockRelease?: () => void;
  private transitionToken = 0;
  private connectionGeneration = 0;
  private transitionCompletion?: { opening: boolean; promise: Promise<void> };
  private transitionAnimations: Animation[] = [];
  private dragState?: ActiveDragState;
  private releaseClickSuppression?: () => void;

  /**
   * Whether the sheet is open. Assigning after initial render runs the cancelable `lr-show` /
   * `lr-close-request` lifecycle; initial markup `<lr-sheet open>` opens silently.
   */
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    return this._open;
  }
  set open(next: boolean) {
    const normalized = Boolean(next);
    if (this.openRequest.coalesce(normalized)) {
      if (!normalized) this.preflightDetent = undefined;
      return;
    }
    if (normalized === this._open) return;
    if (!this.hasUpdated) {
      this.applyOpenState(normalized);
      return;
    }
    if (normalized) void this.show();
    else void this.close('api');
  }

  /** Edge of the viewport to anchor the sheet to (`bottom`, `top`, `start`, or `end`). */
  @property({ reflect: true, converter: PLACEMENT_CONVERTER })
  placement: LyraSheetPlacement = 'bottom';

  /**
   * Ascending snap-point fractions in `[0.05, 1]`. Accepts an array of numbers or a
   * comma-separated attribute (e.g. `detents="0.35,0.65,0.92"`).
   * @default [0.5, 0.9]
   */
  @property({ converter: DETENTS_CONVERTER })
  get detents(): readonly number[] {
    return this._detents;
  }
  set detents(next: readonly number[]) {
    const old = this._detents;
    const normalized = normalizeDetents(next);
    this._detents = normalized;
    if (this.hasUpdated) {
      const clamped = clampDetentIndex(this._activeDetent, normalized);
      if (clamped !== this._activeDetent) {
        const oldDetent = this._activeDetent;
        this._activeDetent = clamped;
        repairReflectedNumber(this, 'active-detent', clamped);
        this.requestUpdate('activeDetent', oldDetent);
      }
    }
    this.requestUpdate('detents', old);
  }

  /**
   * Active 0-based index into `detents`. Blank attributes preserve `0`.
   * @default 0
   */
  @property({
    attribute: 'active-detent',
    reflect: true,
    converter: blankNumberConverter(0),
  })
  get activeDetent(): number {
    return clampDetentIndex(this._activeDetent, this._detents);
  }
  set activeDetent(next: number) {
    const old = this.activeDetent;
    const resolved = this.hasUpdated
      ? clampDetentIndex(next, this._detents)
      : finiteCount(next, 0);
    this._activeDetent = resolved;
    if (this.hasUpdated) repairReflectedNumber(this, 'active-detent', resolved);
    if (old !== this.activeDetent || !this.hasUpdated) {
      this.requestUpdate('activeDetent', old);
    }
  }

  /**
   * Opens modelessly via `show()` so background content stays interactive, omitting the modal
   * scrim, focus trap, and document scroll lock.
   */
  @property({ type: Boolean, attribute: 'non-modal', reflect: true })
  nonModal = false;

  /**
   * When `true` (default), opens modally via `showModal()` with a scrim, focus trap, and scroll
   * lock. When `false`, opens modelessly via `show()` so background content stays interactive.
   * @deprecated Use `non-modal` (`nonModal`), which has the opposite meaning.
   */
  @property({ type: Boolean, converter: trueDefaultBooleanConverter })
  modal = true;

  /**
   * Disables built-in dismissal affordances (close button, backdrop click, Escape, and dragging
   * below the lowest detent). Programmatic `hide()` always remains available.
   */
  @property({ type: Boolean, attribute: 'without-dismiss', reflect: true })
  withoutDismiss = false;

  /**
   * Whether built-in affordances (close button, backdrop click, Escape, and dragging below the
   * lowest detent) may dismiss the sheet. Programmatic `hide()` always remains available.
   * @deprecated Use `without-dismiss` (`withoutDismiss`), which has the opposite meaning.
   */
  @property({ type: Boolean, converter: trueDefaultBooleanConverter })
  dismissible = true;

  /** Visible title rendered in the header row when the `label` slot is empty. */
  @property({ reflect: true, converter: omittedEmptyStringConverter })
  get label(): string {
    return this._label;
  }
  set label(next: string) {
    const old = this._label;
    this._label = safeText(next);
    if (old !== this._label) this.requestUpdate('label', old);
  }

  /** Suppresses the header row even when `label`, `header-actions`, or close controls are set. */
  @property({ type: Boolean, attribute: 'without-header', reflect: true })
  withoutHeader = false;

  /** Hides the draggable, keyboard-accessible detent handle along the sheet's open edge. */
  @property({ type: Boolean, attribute: 'without-handle', reflect: true })
  withoutHandle = false;

  /**
   * Displays the detent handle.
   * @deprecated Use `without-handle` (`withoutHandle`), which has the opposite meaning.
   */
  @property({
    type: Boolean,
    attribute: 'show-handle',
    converter: trueDefaultBooleanConverter,
  })
  showHandle = true;

  /** Opens the sheet, optionally snapping to `detentIndex` first. */
  show(detentIndex?: number): Promise<void> {
    if (this.openRequest.coalesce(true)) {
      if (detentIndex !== undefined) this.preflightDetent = detentIndex;
      return this.transitionCompletion!.promise;
    }
    if (this._open) {
      this.applyDetent(detentIndex, true);
      return this.transitionCompletion?.opening
        ? this.transitionCompletion.promise
        : Promise.resolve();
    }
    const wasConnected = this.isConnected;
    const startDocument = this.ownerDocument;
    const finish = this.beginPreflight(true);
    const prevented = this.emit('lr-show', null, { cancelable: true }).defaultPrevented;
    const interrupted =
      this.openRequest.superseded(true) ||
      (wasConnected && (!this.isConnected || this.ownerDocument !== startDocument));
    this.openRequest.finish();
    if (prevented || interrupted) {
      this.toggleAttribute('open', this._open);
      return finish();
    }
    this.applyDetent(this.preflightDetent ?? detentIndex, false);
    this.cancelDrag(true);
    this.cancelTransitionAnimations();
    this.removeAttribute('data-closing');
    this.applyOpenState(true);
    return finish(this.settleTransition('lr-after-show'));
  }

  /**
   * Closes the sheet with the given `reason` (default `'api'`), emitting a single cancelable
   * `lr-close-request` before committing `open = false`, non-cancelable `lr-hide` and `lr-close`,
   * and `lr-after-hide` once the exit transition finishes.
   */
  close(reason: LyraSheetCloseReason = 'api'): Promise<void> {
    if (this.openRequest.coalesce(false)) {
      this.preflightDetent = undefined;
      return this.transitionCompletion?.promise ?? Promise.resolve();
    }
    if (!this._open) {
      return this.transitionCompletion?.opening === false
        ? this.transitionCompletion.promise
        : Promise.resolve();
    }
    const wasConnected = this.isConnected;
    const startDocument = this.ownerDocument;
    const finish = this.beginPreflight(false);
    const prevented = this.emit('lr-close-request', { reason }, { cancelable: true }).defaultPrevented;
    const interrupted =
      this.openRequest.superseded(false) ||
      (wasConnected && (!this.isConnected || this.ownerDocument !== startDocument));
    this.openRequest.finish();
    if (prevented || interrupted) {
      this.toggleAttribute('open', this._open);
      this.applyDetent(this.preflightDetent, true);
      return finish();
    }
    // The panel leaves from where the drag left it; settleTransition() clears the size.
    this.cancelDrag(false);
    this.cancelTransitionAnimations();
    const animateExit = this.isConnected && !prefersReducedMotion(this);
    if (animateExit) this.setAttribute('data-closing', '');
    this.applyOpenState(false);
    const settled = this.settleTransition('lr-after-hide');
    const openings = this.openings;
    this.emit('lr-hide', { reason });
    // A listener of `lr-hide` can open the sheet again; it is then not closed.
    if (openings === this.openings) this.emit('lr-close', { reason });
    return finish(settled);
  }

  /** Closes the sheet with reason `'api'` unless vetoed by `lr-close-request`. */
  hide(): Promise<void> {
    return this.close('api');
  }

  /** Moves to a requested detent, if any; `notify` reports the move as a snap. */
  private applyDetent(detentIndex: number | undefined, notify: boolean): void {
    if (detentIndex === undefined) return;
    const prev = this.activeDetent;
    const next = clampDetentIndex(detentIndex, this._detents);
    this._activeDetent = next;
    repairReflectedNumber(this, 'active-detent', next);
    if (prev === next) return;
    this.requestUpdate('activeDetent', prev);
    if (notify) this.notifySnapChange(next);
  }

  /** Snaps the sheet to `detentIndex` (clamped to valid bounds), emitting `lr-snap-change` if changed. */
  snapTo(detentIndex: number): void {
    this.cancelDrag(true);
    this.applyDetent(detentIndex, true);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const generation = ++this.connectionGeneration;
    if (this.hasUpdated && this._open) {
      queueMicrotask(() => {
        if (generation !== this.connectionGeneration || !this.isConnected || !this._open) return;
        this.presentDialog();
        this.activateSheetOverlay();
        if (!this.nonModal) this.overlay?.focusInitial();
      });
    }
  }

  override disconnectedCallback(): void {
    this.cancelDrag(true);
    this.releaseClickSuppression?.();
    this.releaseClickSuppression = undefined;
    this.transitionToken += 1;
    this.cancelTransitionAnimations();
    this.removeAttribute('data-closing');
    this.closeNativeDialog();
    this.flushPendingScrollLockRelease();
    this.overlay?.suspend();
    super.disconnectedCallback();

    if (this._open && !this.isConnected) {
      const generation = ++this.connectionGeneration;
      queueMicrotask(() => {
        if (generation !== this.connectionGeneration || this.isConnected || !this._open) return;
        this.deactivateSheetOverlay({ restoreFocus: false });
        this.applyOpenState(false);
        this.toggleAttribute('open', false);
        const openings = this.openings;
        this.emit('lr-hide', { reason: 'unmount' });
        if (openings === this.openings) this.emit('lr-close', { reason: 'unmount' });
        if (openings === this.openings) this.emit('lr-after-hide');
      });
    }
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.cancelDrag(true);
    this.announcer.adopted();
    this.hostDescription.adopted();
    this.closeNativeDialog();
    this.flushPendingScrollLockRelease();
    this.deactivateSheetOverlay({ restoreFocus: false });
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const clamped = clampDetentIndex(this._activeDetent, this._detents);
    if (this._activeDetent !== clamped) {
      this._activeDetent = clamped;
      repairReflectedNumber(this, 'active-detent', clamped);
    }
    const drag = this.dragState;
    if (drag && !this.dragStillValid(drag)) this.cancelDrag(true);
    if (this._open && !changed.has('open') && changed.has('nonModal') && !this.nonModal && this.hasUpdated) {
      this.focusReturnOpener = captureFocusReturnOpener(this) ?? this.focusReturnOpener;
    }
    if (changed.has('open')) {
      this.flushPendingScrollLockRelease();
      if (this._open) {
        // A hide listener can reopen the sheet while focus is still inside it.
        this.focusReturnOpener = captureFocusReturnOpener(this) ?? this.focusReturnOpener;
      } else {
        const focusInside = composedContains(this, activeFocusFromHost(this));
        const keepPresentation = this.hasAttribute('data-closing');
        if (keepPresentation) {
          this.demoteModalForExitAnimation();
        } else {
          this.removeAttribute('open');
          this.closeNativeDialog();
        }
        this.pendingScrollLockRelease = this.deactivateSheetOverlay({
          restoreFocus: !this.nonModal || focusInside,
          deferScrollLockRelease: keepPresentation,
        });
        this.focusReturnOpener = null;
      }
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (!this.isConnected) return;
    if (this._open && (changed.has('open') || changed.has('nonModal'))) {
      this.presentDialog();
      if (changed.has('nonModal') && !changed.has('open')) {
        this.deactivateSheetOverlay({ restoreFocus: false });
      }
      this.activateSheetOverlay();
      if (changed.has('open')) {
        if (!this.nonModal) this.overlay?.focusInitial();
        else this.overlay?.focusAutofocus();
      } else if (changed.has('nonModal') && !this.nonModal) {
        this.overlay?.focusInitial();
      }
    }
  }

  private get dialogEl(): HTMLDialogElement | null {
    return this.renderRoot?.querySelector<HTMLDialogElement>('dialog[part="base"]') ?? null;
  }

  private get panelEl(): HTMLElement | null {
    return this.renderRoot?.querySelector<HTMLElement>('[part="panel"]') ?? null;
  }

  private get backdropEl(): HTMLElement | null {
    return this.renderRoot?.querySelector<HTMLElement>('[part="backdrop"]') ?? null;
  }

  private get currentDetent(): number {
    return this._detents[this.activeDetent]!;
  }

  private beginPreflight(open: boolean): (transition?: Promise<void>) => Promise<void> {
    let settle!: (transition?: Promise<void>) => void;
    const completion = new Promise<void>((resolve) => {
      settle = resolve;
    });
    const previous = this.transitionCompletion;
    this.transitionCompletion = { opening: open, promise: completion };
    this.preflightDetent = undefined;
    this.openRequest.begin(open);
    return (transition) => {
      if (!transition && this.transitionCompletion?.promise === completion) {
        this.transitionCompletion = previous;
      }
      settle(transition);
      return completion;
    };
  }

  private applyOpenState(next: boolean): void {
    const old = this._open;
    this._open = next;
    if (next) this.openings += 1;
    this.requestUpdate('open', old);
  }

  private flushPendingScrollLockRelease(): void {
    const release = this.pendingScrollLockRelease;
    this.pendingScrollLockRelease = undefined;
    release?.();
  }

  private releaseModalContext(): void {
    const release = this.releaseNativeContext;
    this.releaseNativeContext = undefined;
    release?.();
    this.helperMountElement?.remove();
    this.helperMountElement = undefined;
  }

  private presentDialog(): void {
    const dialog = this.dialogEl;
    if (!dialog || !this.isConnected) return;
    if (!this.nonModal) {
      if (dialog.matches(':modal')) return;
      if (dialog.open) dialog.close();
      this.releaseModalContext();
      const mount = this.ownerDocument.createElement('span');
      mount.slot = this.helperSlot;
      mount.style.display = 'contents';
      this.append(mount);
      this.helperMountElement = mount;
      this.releaseNativeContext = registerNativeModalContext(dialog, this, mount);
      // Temporarily inert during showModal() so browser autofocus does not race activateOverlay().
      const wasInert = dialog.inert;
      dialog.inert = true;
      try {
        dialog.showModal();
      } catch {
        this.releaseModalContext();
        if (!dialog.open) dialog.show();
      } finally {
        dialog.inert = wasInert;
      }
      // Pre-mount the polite live region inside the modal's slotted light-DOM helper container.
      this.announcer.current('polite');
      return;
    }
    this.releaseModalContext();
    if (dialog.matches(':modal')) dialog.close();
    if (!dialog.open) dialog.show();
    this.announcer.current('polite');
  }

  /**
   * Switches a closing modal dialog to non-modal `show()` while the exit animation runs so
   * native modal inertness ends immediately and focus can return synchronously to the opener.
   */
  private demoteModalForExitAnimation(): void {
    const dialog = this.dialogEl;
    this.releaseModalContext();
    if (!dialog) return;
    if (dialog.matches(':modal')) {
      dialog.close();
      if (!this.isConnected) return;
      // The exit surface is only here to paint. Native show() would focus its first control,
      // even if the user has left the frame that contains this sheet.
      const wasInert = dialog.inert;
      dialog.inert = true;
      try {
        dialog.show();
      } finally {
        dialog.inert = wasInert;
      }
    }
  }

  private closeNativeDialog(): void {
    this.releaseModalContext();
    const dialog = this.dialogEl;
    if (dialog?.open) dialog.close();
  }

  private activateSheetOverlay(): void {
    if (!this.isConnected) return;
    if (this.overlay?.isActive()) {
      // A move in the page suspended it.
      this.overlay.resume();
      return;
    }
    const restoreFocusTo = this.focusReturnOpener ?? undefined;
    this.overlay = activateOverlay({
      ...(restoreFocusTo ? { restoreFocusTo } : {}),
      host: this,
      panel: () => this.panelEl,
      onEscape: () => {
        if (!this.withoutDismiss) void this.close('escape');
      },
      onBackdrop: () => {
        if (!this.nonModal && !this.withoutDismiss) void this.close('backdrop');
      },
      modal: !this.nonModal,
      trapFocus: !this.nonModal,
      lockScroll: !this.nonModal,
      // Covers an opener the host disables or hides while it reacts to the close.
      deferredReturn: () => {
        const opener = this.focusReturnOpener;
        const settled = this.transitionCompletion?.opening === false ? this.transitionCompletion.promise : undefined;
        return opener
          ? { candidates: () => [opener], isCurrent: () => !this.open, ...(settled ? { settled } : {}) }
          : undefined;
      },
    });
  }

  private deactivateSheetOverlay(options?: {
    restoreFocus?: boolean;
    deferScrollLockRelease?: boolean;
  }): (() => void) | undefined {
    const overlay = this.overlay;
    this.overlay = undefined;
    return overlay?.deactivate(options);
  }

  private notifySnapChange(index: number): void {
    this.settled.after(
      'size',
      () => this.emit('lr-snap-change', { index, detent: this._detents[index]! }),
      () => this.localize('sheetSnapped', undefined, {
        size: this.formatLocaleNumber(this._detents[this.activeDetent]!, DETENT_PERCENT_FORMAT),
      }),
    );
  }

  private panelAnimationName(showing: boolean): string {
    const suffix = `${this.placement.charAt(0).toUpperCase()}${this.placement.slice(1)}`;
    return `sheet.${showing ? 'show' : 'hide'}${suffix}`;
  }

  private panelAnimationSpec(showing: boolean): RegisteredAnimationSpec {
    const axis = sheetAxis(this.placement);
    const offscreen = (dir: 'ltr' | 'rtl'): string => {
      const sign = dragGrowthSign(this.placement, dir);
      const pct = `${-sign * 100}%`;
      return axis === 'block' ? `translateY(${pct})` : `translateX(${pct})`;
    };
    const buildFrames = (dir: 'ltr' | 'rtl'): Keyframe[] => {
      const hidden = { transform: offscreen(dir) };
      const shown = { transform: axis === 'block' ? 'translateY(0)' : 'translateX(0)' };
      return showing ? [hidden, shown] : [shown, hidden];
    };
    return {
      keyframes: buildFrames('ltr'),
      rtlKeyframes: buildFrames('rtl'),
      holdWhilePressed: showing,
      durationProperties: ['--lr-sheet-duration', '--lr-duration-base'],
      easingProperties: ['--lr-easing-standard'],
    };
  }

  private backdropAnimationSpec(showing: boolean): RegisteredAnimationSpec {
    const frames = [{ opacity: 0 }, { opacity: 1 }];
    return {
      keyframes: showing ? frames : frames.reverse(),
      durationProperties: ['--lr-sheet-backdrop-duration', '--lr-duration-fast'],
      easingProperties: ['--lr-easing-standard'],
    };
  }

  private cancelTransitionAnimations(): void {
    for (const animation of this.transitionAnimations) animation.cancel();
    this.transitionAnimations = [];
  }

  private async settleTransition(event: 'lr-after-show' | 'lr-after-hide'): Promise<void> {
    const token = ++this.transitionToken;
    await this.updateComplete;
    if (this.transitionToken !== token) return;
    if (this.isConnected && !prefersReducedMotion(this)) {
      const showing = event === 'lr-after-show';
      const direction = this.effectiveDirection;
      const panel = this.panelEl;
      const backdrop = !this.nonModal ? this.backdropEl : null;
      const requests: RegisteredAnimationRequest[] = [];
      if (panel) requests.push({ target: panel, animationName: this.panelAnimationName(showing), spec: this.panelAnimationSpec(showing) });
      if (backdrop) {
        requests.push({
          target: backdrop,
          animationName: showing ? 'sheet.overlay.show' : 'sheet.overlay.hide',
          spec: this.backdropAnimationSpec(showing),
        });
      }
      const animations = animateRegisteredTogether(this, direction, requests);
      this.transitionAnimations = animations;
      await Promise.all(animations.map((animation) => animation.finished.catch(() => undefined)));
      if (this.transitionToken !== token) return;
      this.cancelTransitionAnimations();
    }
    if (event === 'lr-after-hide') {
      if (this.hasAttribute('data-closing')) this.removeAttribute('data-closing');
      this.closeNativeDialog();
      this.flushPendingScrollLockRelease();
      this.clearDragInlineStyles();
    }
    this.emit(event);
  }

  private onNativeCancel = (event: Event): void => {
    event.preventDefault();
    if (!this._open || this.withoutDismiss) return;
    if (this.overlay && !this.overlay.isTopmost()) return;
    void this.close('escape');
  };

  private onNativeClose = (): void => {
    if (!this._open || this.hasAttribute('data-closing') || this.dialogEl?.open) return;
    // Recover cleanly if external code invoked native dialog.close() directly.
    this.releaseModalContext();
    this.presentDialog();
  };

  private onBackdropClick = (): void => {
    if (this.nonModal || this.withoutDismiss) return;
    this.overlay?.dismissBackdrop();
  };

  private onCloseButtonClick = (): void => {
    void this.close('close-button');
  };

  private onHandleKeyDown = (event: KeyboardEvent): void => {
    if (!this._open) return;
    const next = resolveHandleKeyAction(
      event,
      this.activeDetent,
      this._detents.length,
      this.placement,
      this.effectiveDirection,
    );
    if (next === null) return;
    event.preventDefault();
    if (next !== this.activeDetent) this.snapTo(next);
  };

  // Compare the normalized snap points, since equivalent replacements leave the drag intact.
  // Check direction on updates and release, keeping style and layout reads out of pointer moves.
  private dragStillValid(drag: ActiveDragState, moving = false): boolean {
    return drag.handle.isConnected && !this.withoutHandle && this.placement === drag.placement &&
      this.nonModal === drag.nonModal && this.activeDetent === drag.startIndex &&
      (this._detents === drag.detents || (this._detents.length === drag.detents.length &&
        this._detents.every((value, index) => value === drag.detents[index]))) &&
      (moving || drag.axis === 'block' || isRtl(this) === (drag.direction === 'rtl'));
  }

  private readonly checkDragExtent = (): void => {
    const drag = this.dragState;
    if (!drag) return;
    const dialog = this.dialogEl;
    const extent = drag.axis === 'block' ? dialog?.clientHeight : dialog?.clientWidth;
    if (extent !== drag.viewportExtent) this.cancelDrag(true);
  };

  private onHandlePointerDown = (event: PointerEvent): void => {
    if (!this._open || event.button !== 0 || this.dragState) return;
    const handle = event.currentTarget as HTMLElement | null;
    const ownerWindow = this.ownerDocument?.defaultView;
    if (!handle || !ownerWindow || this.withoutHandle) return;

    const axis = sheetAxis(this.placement);
    const dialog = this.dialogEl;
    const viewportExtent = Math.max(
      1,
      axis === 'block'
        ? (dialog?.clientHeight ?? ownerWindow.innerHeight)
        : (dialog?.clientWidth ?? ownerWindow.innerWidth),
    );
    const startCoord = axis === 'block' ? event.clientY : event.clientX;
    const startIndex = this.activeDetent;
    const startRatio = this.currentDetent;
    const resize = new OwnedResizeObserver(this, this.checkDragExtent);
    // Subscribe to inherited changes, but use live direction between renders.
    if (axis === 'inline') void this.effectiveDirection;

    this.dragState = {
      resize,
      pointerId: event.pointerId,
      handle,
      ownerWindow,
      placement: this.placement,
      nonModal: this.nonModal,
      detents: this._detents,
      axis,
      direction: axis === 'inline' && isRtl(this) ? 'rtl' : 'ltr',
      viewportExtent,
      startCoord,
      startIndex,
      startRatio,
      lastCoord: startCoord,
      lastTime: event.timeStamp,
      velocityPxPerMs: 0,
      hasVelocitySample: false,
      currentRatio: startRatio,
      moved: false,
    };
    // The panel follows a drag; only a press on its content holds the opening slide.
    for (const animation of this.transitionAnimations) {
      if (animation.playState === 'paused') animation.play();
    }
    this.setAttribute('data-dragging', '');
    capturePointer(handle, event.pointerId);
    togglePointerGesture(ownerWindow, true, this.onDragMove, this.onDragEnd, this.onDragCancel);
    handle.addEventListener('lostpointercapture', this.onDragCancel);
    if (dialog) resize.observe(dialog);
    if (!resize.active) ownerWindow.addEventListener('resize', this.checkDragExtent);
  };

  private readonly onDragMove = (event: PointerEvent): void => {
    const drag = this.dragState;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!this.dragStillValid(drag, true)) return this.cancelDrag(true);
    const coord = drag.axis === 'block' ? event.clientY : event.clientX;
    const deltaFromStart = coord - drag.startCoord;
    if (!drag.moved && Math.abs(deltaFromStart) >= 2) drag.moved = true;

    const now = event.timeStamp;
    const dt = now - drag.lastTime;
    if (dt > 0) {
      const instant = (coord - drag.lastCoord) / dt;
      drag.velocityPxPerMs = drag.hasVelocitySample
        ? drag.velocityPxPerMs * 0.4 + instant * 0.6
        : instant;
      drag.hasVelocitySample = true;
    }
    drag.lastCoord = coord;
    drag.lastTime = now;

    const ratio = computeDragRatio(
      drag.startRatio,
      deltaFromStart,
      drag.viewportExtent,
      this.placement,
      drag.direction,
    );
    drag.currentRatio = ratio;
    this.applyDragInlineStyles(ratio);
  };

  private readonly onDragEnd = (event: PointerEvent): void => {
    const drag = this.dragState;
    if (!drag || event.pointerId !== drag.pointerId) return;
    // The direction and resize observers may not have delivered a change made during this press.
    if (!this.dragStillValid(drag)) return this.cancelDrag(true);
    this.checkDragExtent();
    if (this.dragState !== drag) return;
    const idleMs = Math.max(0, event.timeStamp - drag.lastTime);
    const rawVelocity = effectiveReleaseVelocity(drag.velocityPxPerMs, idleMs);
    const sign = dragGrowthSign(this.placement, drag.direction);
    const growthVelocityPxPerMs = sign * rawVelocity;
    const { currentRatio, startIndex, moved, ownerWindow } = drag;

    this.finishDragCleanup(drag);
    if (moved) {
      this.releaseClickSuppression?.();
      this.releaseClickSuppression = armClickSuppression(ownerWindow, 'sheet');
    } else {
      this.clearDragInlineStyles();
      return;
    }

    const outcome = resolveDragSnap({
      currentRatio,
      startIndex,
      detents: this._detents,
      growthVelocityPxPerMs,
      dismissible: !this.withoutDismiss,
    });
    if (outcome.action === 'dismiss') {
      void this.close('drag');
      // A closing panel leaves from where the drag left it; a refused close returns to its detent.
      if (this.open) this.clearDragInlineStyles();
      return;
    }
    this.clearDragInlineStyles();
    const prev = this.activeDetent;
    this._activeDetent = outcome.index;
    repairReflectedNumber(this, 'active-detent', outcome.index);
    if (prev !== outcome.index) {
      this.requestUpdate('activeDetent', prev);
      this.notifySnapChange(outcome.index);
    }
  };

  private readonly onDragCancel = (event: Event): void => {
    const drag = this.dragState;
    if (!drag) return;
    if ('pointerId' in event && (event as PointerEvent).pointerId !== drag.pointerId) return;
    this.cancelDrag(true);
  };

  private finishDragCleanup(drag: ActiveDragState): void {
    this.dragState = undefined;
    this.removeAttribute('data-dragging');
    if (!drag.resize.active) drag.ownerWindow.removeEventListener('resize', this.checkDragExtent);
    drag.resize.clear();
    drag.handle.removeEventListener('lostpointercapture', this.onDragCancel);
    togglePointerGesture(drag.ownerWindow, false, this.onDragMove, this.onDragEnd, this.onDragCancel);
    releasePointer(drag.handle, drag.pointerId);
  }

  private cancelDrag(restoreStyles: boolean): void {
    if (this.dragState) this.finishDragCleanup(this.dragState);
    if (restoreStyles) this.clearDragInlineStyles();
  }

  private applyDragInlineStyles(ratio: number): void {
    const panel = this.panelEl;
    if (panel) panel.style.setProperty('--_lr-sheet-drag-size', `${clamp(ratio, 0, 1) * 100}%`);
    const backdrop = this.backdropEl;
    if (backdrop && !this.nonModal) {
      const lowest = this._detents[0]!;
      const opacity = clamp(ratio / lowest, 0, 1);
      backdrop.style.setProperty('--_lr-sheet-backdrop-opacity', String(opacity));
    }
  }

  private clearDragInlineStyles(): void {
    const panel = this.panelEl;
    if (panel) panel.style.removeProperty('--_lr-sheet-drag-size');
    const backdrop = this.backdropEl;
    if (backdrop) backdrop.style.removeProperty('--_lr-sheet-backdrop-opacity');
  }

  private renderHandle(): TemplateResult {
    const minPercent = detentPercent(this._detents[0]!);
    const maxPercent = detentPercent(this._detents[this._detents.length - 1]!);
    const currentPercent = detentPercent(this.currentDetent);
    const orientation = sheetAxis(this.placement) === 'block' ? 'vertical' : 'horizontal';
    const valueText = this.formatLocaleNumber(this.currentDetent, DETENT_PERCENT_FORMAT);

    return html`<div
      part="handle"
      role="slider"
      tabindex="0"
      aria-label=${this.localize('sheetResizeHandle')}
      aria-orientation=${orientation}
      aria-valuemin=${String(minPercent)}
      aria-valuemax=${String(maxPercent)}
      aria-valuenow=${String(currentPercent)}
      aria-valuetext=${valueText}
      @pointerdown=${this.onHandlePointerDown}
      @keydown=${this.onHandleKeyDown}
    ><span part="handle-bar" aria-hidden="true"></span></div>`;
  }

  override render(): TemplateResult {
    const hasLabelSlot = this.slotPresence.has('label');
    const hasHeaderActions = this.slotPresence.has('header-actions');
    const hasFooter = this.slotPresence.has('footer');
    const hasTitle = !this.withoutHeader && (hasLabelSlot || this._label.trim().length > 0);
    const showClose = !this.withoutHeader && !this.withoutDismiss;
    const showHeader = !this.withoutHeader && (hasTitle || hasHeaderActions || showClose);

    const explicitName = hostAriaLabel(this);
    const dialogAriaLabel =
      explicitName !== null ? explicitName : hasTitle ? undefined : this.localize('sheetLabel');
    const dialogAriaLabelledBy = explicitName === null && hasTitle ? this.titleId : undefined;

    const handleBeforeContent = this.placement === 'bottom' || this.placement === 'end';
    const sizeStyle = { '--_lr-sheet-size': `${this.currentDetent * 100}%` };

    return html`<dialog
      part="base"
      ?open=${isServer && this._open}
      ?inert=${!this._open}
      aria-modal=${!this.nonModal ? 'true' : nothing}
      aria-label=${ifDefined(dialogAriaLabel)}
      aria-labelledby=${ifDefined(dialogAriaLabelledBy)}
      @cancel=${this.onNativeCancel}
      @close=${this.onNativeClose}
    ><div
      part="backdrop"
      ?hidden=${this.nonModal}
      @click=${this.onBackdropClick}
    ></div><div
      part="panel"
      data-lr-glass-surface
      tabindex="-1"
      style=${styleMap(sizeStyle)}
    >${!this.withoutHandle && handleBeforeContent ? this.renderHandle() : nothing}<div class="sheet-content">${showHeader
      ? html`<div part="header">${hasTitle
          ? html`<div id=${this.titleId} part="title" role="heading" aria-level="2"><slot name="label">${this._label}</slot></div>`
          : nothing}${hasHeaderActions
          ? html`<div part="header-actions"><slot name="header-actions"></slot></div>`
          : nothing}${showClose
          ? html`<button
              part="close-button"
              type="button"
              aria-label=${this.localize('close')}
              @click=${this.onCloseButtonClick}
            >${closeIcon()}</button>`
          : nothing}</div>`
      : nothing}<div part="body" tabindex="-1"><slot></slot></div><div part="footer" ?hidden=${!hasFooter}><slot name="footer"></slot></div></div>${!this.withoutHandle && !handleBeforeContent ? this.renderHandle() : nothing}<slot name=${this.helperSlot}></slot></div></dialog>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-sheet': LyraSheet;
  }
}
