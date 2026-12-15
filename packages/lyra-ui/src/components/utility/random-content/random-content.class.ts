import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { observeReducedMotion } from '../../../internal/motion-observer.js';
import { AccessibleTextController } from '../../../internal/accessible-text-controller.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query } from 'lit/decorators.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { composedAccessibilityTextResult } from '../../../internal/announcement-text.js';
import { pauseIcon, playIcon, refreshIcon } from '../../../internal/icons.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { finiteDuration, finiteInteger } from '../../../internal/numbers.js';
import { OwnedInterval } from '../../../internal/owned-timer.js';
import { composedContains, deepActiveElement } from '../../../internal/overlay-manager.js';
import { literalSetConverter, blankNumberConverter } from '../../../internal/converters.js';
import { styles } from './random-content.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_randomContentNext, LYRA_DEFAULT_randomContentPause, LYRA_DEFAULT_randomContentResume } from '../../../internal/default-strings/utility.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type LyraRandomContentAnimation = 'none' | 'fade' | 'fade-up' | 'fade-down' | 'fade-left' | 'fade-right';
export type LyraRandomContentMode = 'unique' | 'random' | 'sequence';

const RANDOM_CONTENT_MODE = literalSetConverter<LyraRandomContentMode>(
  ['unique', 'random', 'sequence'],
  'unique',
);

const RANDOM_CONTENT_ANIMATION = literalSetConverter<LyraRandomContentAnimation>(
  ['none', 'fade', 'fade-up', 'fade-down', 'fade-left', 'fade-right'],
  'none',
);

export interface LyraRandomContentEventMap {
  'lr-content-change': CustomEvent<{ readonly items: readonly Element[] }>;
  'lr-pause-change': CustomEvent<{ readonly paused: boolean }>;
}

/**
 * `<lr-random-content>` — displays a randomly (or sequentially) chosen
 * subset of its slotted children and hides the rest, for A/B copy testing,
 * testimonial/quote rotation, or varying marketing copy on each render or
 * interval without any custom JS beyond slotting the candidates.
 *
 * Not a form-associated control: it is a content-rotation primitive over
 * caller-supplied children, so the label/hint/error frame doesn't apply.
 * Its built-in actions are the autoplay pause/resume control and the opt-in `with-next` action
 * that shows another selection.
 *
 * The host renders `display: block` by default, like the rest of this
 * family. A consumer needing an inline text-fragment swap inside a sentence
 * can override `lr-random-content { display: inline; }` from outside —
 * that isn't baked in here, since `display: contents` on the host risks
 * accessibility-tree inconsistencies across engines.
 *
 * Selection is driven by `autoplay`/`autoplayInterval` and the public
 * `randomize()` method. When autoplay is enabled, a built-in localized
 * pause/resume action exposes the reflected `paused` state. Rotation also
 * suspends while focus is anywhere inside the component and never hides a
 * subtree that currently owns focus.
 * Selection changes after mount are announced through a pre-mounted light-DOM live region,
 * except for timer-driven autoplay ticks. In particular, an explicit `randomize()` call is
 * announced even while autoplay is enabled. Announcement text omits subtree-pruned content; a
 * visibility-hidden wrapper omits its own text but can contain a visible override descendant.
 * A nested forwarding slot contributes flattened assigned text rather than fallback content;
 * later assigned-content and assignment changes are announced when they change the exposed
 * selection, while initial distribution stays silent.
 * Changes while the host or a composed ancestor is accessibility-hidden, as well as initial
 * connection and reconnection, stay silent.
 * Reactive selection changes written while detached and rendered during reconnection are part of
 * that silent baseline; a later explicit `randomize()` is still announced.
 *
 * **Before script runs, the first candidate is the one that shows.** Selection happens in
 * `firstUpdated()`, which a server renderer never executes, and it works by setting
 * `hidden`/`aria-hidden` on light-DOM siblings — something Lit's hydration diffing never inspects,
 * so no amount of first-render seeding can make the server agree. The shadow stylesheet therefore
 * hides every candidate after the first until a selection has actually been applied: a
 * server-rendered page (and a page whose script never runs at all) paints one candidate rather
 * than the entire pool, and hydration swaps that one for the chosen one instead of collapsing N
 * down to one. Randomness itself is genuinely unavailable server-side — there is no seed to share
 * — so authors who need a *specific* pre-hydration candidate order the pool accordingly.
 *
 * `fade-left`/`fade-right` are physical-direction transforms (matching the
 * upstream naming this component mirrors), not "previous/next" navigational
 * semantics like a carousel chevron, so they are deliberately **not**
 * mirrored under `:host(:dir(rtl))`.
 *
 * @customElement lr-random-content
 * @slot - The pool of candidate children. Direct element children are eligible; a direct
 * forwarding slot is flattened to its projected element candidates.
 * @event lr-content-change - The displayed selection changed (first render, `randomize()`,
 * a slot-change-triggered reselection, or an autoplay tick). `detail: { items }` is the exact
 * frozen snapshot of the elements now shown, in display order. Not emitted when the eligible
 * pool is empty, or when the element is only moved within the document.
 * @event lr-pause-change - Fired when `paused` changes via the built-in pause/resume button, so a
 * host mirroring or persisting that state stays in sync. Never fired for a host's own `paused`
 * write. `detail: { paused: boolean }` (the new `paused` value). Same name and shape as
 * `<lr-poll-status>`'s identical affordance.
 * @cssprop --lr-random-content-action-hover-bg - Hover fill of the action control.
 * @cssprop --lr-random-content-action-hover-color - Hover text color of the action control.
 * @cssprop --lr-random-content-action-active-bg - Active fill of the action control.
 * @cssprop --lr-random-content-action-active-color - Active text color of the action control.
 * @csspart base - The wrapping element around the default slot.
 * @csspart pause-button - The autoplay pause/resume action.
 * @csspart next-button - The opt-in action that selects another item and re-arms autoplay.
 * @cssprop [--lr-animation-duration=300ms] - Mapped duration of the entrance animation.
 * @cssprop [--lr-animation-easing=ease] - Mapped easing function for the entrance animation.
 * @cssprop [--lr-animation-translate=var(--lr-size-0-5em)] - Mapped travel distance for directional animations.
 * @cssprop [--animation-duration=300ms] - Web Awesome duration alias.
 * @cssprop [--animation-easing=ease] - Web Awesome easing alias.
 * @cssprop [--animation-translate=var(--lr-size-0-5em)] - Web Awesome travel-distance alias.
 * @cssprop [--lr-random-content-animation-duration=300ms] - Duration of the entrance animation.
 * @cssprop [--lr-random-content-animation-easing=ease] - Easing function for the entrance animation.
 * @cssprop [--lr-random-content-animation-translate=var(--lr-size-0-5em)] - Translation distance for directional animations.
 * @cssprop [--lr-random-content-item-gap=var(--lr-space-s)] - Gap between simultaneously selected items.
 * @cssprop [--lr-random-content-item-alignment=flex-start] - Cross-axis alignment of selected items.
 * @cssprop --lr-icon-button-bg - Resting background of the icon-only action buttons.
 * @cssprop --lr-icon-button-border - Resting border of the icon-only action buttons.
 * @cssprop --lr-icon-button-color - Resting foreground of the icon-only action buttons.
 * @cssprop --lr-icon-button-radius - Corner radius of the icon-only action buttons.
 * @status stable
 * @since 4.0.0
 */
export class LyraRandomContent extends LyraElement<LyraRandomContentEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    randomContentNext: LYRA_DEFAULT_randomContentNext,
    randomContentPause: LYRA_DEFAULT_randomContentPause,
    randomContentResume: LYRA_DEFAULT_randomContentResume,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = eventCollectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-content-change',
  ]);
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-content-change': Object.freeze(['items']),
  });

  static override styles = [LyraElement.styles, styles];

  private _animation: LyraRandomContentAnimation = 'none';

  /** Entrance effect applied to a child the instant it becomes shown. An unsupported value or a
   *  removed attribute normalizes to `'none'`. */
  @property({ reflect: true, converter: RANDOM_CONTENT_ANIMATION })
  get animation(): LyraRandomContentAnimation {
    return this._animation;
  }
  set animation(next: LyraRandomContentAnimation) {
    const normalized = RANDOM_CONTENT_ANIMATION.normalizeReflected(this, 'animation', next);
    const old = this._animation;
    if (old === normalized) return;
    this._animation = normalized;
    this.requestUpdate('animation', old);
  }

  /** Whether the displayed selection automatically re-rolls on an interval. */
  @property({ type: Boolean, reflect: true }) autoplay = false;

  /** Whether to show a built-in button that calls `randomize()` and re-arms the autoplay timer,
   *  so a manual pick is not replaced moments later by a tick already in flight. `false` (the
   *  default). */
  @property({ type: Boolean, reflect: true, attribute: 'with-next' }) withNext = false;

  /** Whether autoplay is user-paused. Reflected for external state styling. */
  @property({ type: Boolean, reflect: true }) paused = false;

  /** Milliseconds between autoplay ticks. Clamped to a 1000ms floor. */
  @property({ converter: blankNumberConverter(3000), attribute: 'autoplay-interval' })
  autoplayInterval = 3000;

  /** How many children are shown simultaneously -- a count, not the pool itself. NaN/negative/
   *  fractional/oversized all normalize through `finiteInteger`, clamped to at least 1 and at
   *  most the pool size -- see `clampedCount()`. */
  @property({ converter: blankNumberConverter(1) }) items = 1;

  private _mode: LyraRandomContentMode = 'unique';

  /** Selection algorithm — see `randomize()`: `'unique'` (default), `'random'` or `'sequence'`. Unsupported values normalize to `'unique'`. */
  @property({ reflect: true, converter: RANDOM_CONTENT_MODE })
  get mode(): LyraRandomContentMode {
    return this._mode;
  }
  set mode(next: LyraRandomContentMode) {
    const normalized = RANDOM_CONTENT_MODE.normalizeReflected(this, 'mode', next);
    const old = this._mode;
    if (old === normalized) return;
    this._mode = normalized;
    this.requestUpdate('mode', old);
  }

  @query('slot') private slotEl?: HTMLSlotElement;
  @query('[part="base"]') private baseEl?: HTMLElement;

  /**
   * Whether a selection has ever been applied to the pool. Drives `[part='base']`'s
   * `data-unselected` marker, which is what keeps a server-rendered page from painting the whole
   * candidate pool (see the class doc's SSR note).
   *
   * Deliberately NOT a reactive `@state`: it flips inside `applySelection()`, reached from
   * `firstUpdated()`, and a reactive write there schedules a second update purely to drop one
   * attribute -- Lit's change-in-update warning, for no rendered difference. The attribute is
   * removed imperatively instead; every later render commits the same `false` and leaves it off.
   */
  private hasAppliedSelection = false;

  private readonly timer = new OwnedInterval(this);
  // The `items` value a connection-time reselection already applied, so the pending update that
  // carried the same detached write does not select a second time.
  private connectReselectedItems?: number;
  private reduceMotion = false;
  private stopMotionWatch?: () => void;
  private sequenceCursor = 0;
  private previousSelection?: Element[];
  private selectionBeforeDisconnect?: Element[];
  private lastPool: Element[] = [];
  private managedPool = new Set<Element>();
  private readonly authorState = new WeakMap<Element, { hiddenAttribute: string | null; ariaHidden: string | null }>();
  private authorStateObserver?: MutationObserver;
  // Candidates, their aria-labelledby targets and shadow content all feed the announcement text.
  private readonly announcementText = new AccessibleTextController(
    this, [''], () => this.announceCurrentSelectionIfChanged(), [], true, true,
  );
  private authorStateObserverPauseDepth = 0;
  private focusWithin = false;
  private readonly announcementSink = new AnnouncementSinkController(this, { eager: ['polite'] });
  private connectionGeneration = 0;
  private selectionAnnouncementsArmed = false;
  private lastAnnouncementText = '';
  // Distinguishes a genuine later `updated()` pass from the very first one.
  // Lit reports every declared reactive property as "changed" on the first
  // update (including `items`, which otherwise would make `updated()` run a
  // redundant second selection right after `firstUpdated()` already ran one
  // -- doubling the emitted `lr-content-change` event and, for
  // mode="sequence", double-advancing the cursor).
  private hasUpdatedOnce = false;

  override connectedCallback(): void {
    this.connectionGeneration += 1;
    const connectionGeneration = this.connectionGeneration;
    super.connectedCallback();
    this.addEventListener('slotchange', this.onForwardedSlotChange);
    this.selectionAnnouncementsArmed = false;
    this.startAuthorStateObserver();
    this.reduceMotion = prefersReducedMotion(this);
    this.stopMotionWatch = observeReducedMotion(this, this.onMotionPreferenceChange);
    // `firstUpdated()` only ever runs once per element lifetime, but
    // `disconnectedCallback()` unconditionally stops the timer on every
    // disconnect -- without restarting here too, a disconnect/reconnect
    // cycle (e.g. a virtualized list reordering this element) would leave
    // autoplay permanently stopped. Harmless no-op before the shadow tree's
    // slot exists yet (`eligible()` returns `[]`, gated off below).
    if (this.hasUpdated) {
      this.reselect({ announce: false, keep: this.selectionBeforeDisconnect });
      this.connectReselectedItems = this.items;
    }
    this.selectionBeforeDisconnect = undefined;
    this.restartAutoplay();
    // A reactive `items` write made while detached can leave its Lit update pending until this
    // connection. Let that update settle into the reconnect baseline before lifecycle-driven
    // reselections become live; explicit randomize() remains an announced operation.
    void this.updateComplete.then(() => {
      if (this.isConnected && connectionGeneration === this.connectionGeneration) {
        this.lastAnnouncementText = this.selectionAnnouncement(this.previousSelection ?? []);
        this.selectionAnnouncementsArmed = true;
      }
    });
  }

  override disconnectedCallback(): void {
    this.connectionGeneration += 1;
    this.selectionBeforeDisconnect = this.previousSelection;
    this.selectionAnnouncementsArmed = false;
    this.stopAutoplay();
    this.stopAuthorStateObserver();
    this.removeEventListener('slotchange', this.onForwardedSlotChange);
    this.focusWithin = false;
    this.restoreManagedPool();
    this.stopMotionWatch?.();
    this.stopMotionWatch = undefined;
    super.disconnectedCallback();
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // Handles slotted content present at parse time: the slot's assigned
    // elements are already resolved synchronously once the shadow tree
    // renders, so this doesn't need to wait on the (async, and not
    // guaranteed-timed across engines) `slotchange` event just to read the
    // initial pool. `onSlotChange` below still exists for genuinely later
    // pool changes and as a fallback if `slotchange` is the only signal a
    // given engine ever fires for this content.
    this.reselect({ announce: false });
    this.restartAutoplay();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const connectReselectedItems = this.connectReselectedItems;
    this.connectReselectedItems = undefined;
    // A detached host owns no selection: disconnect restored the author state, and reconnection
    // selects again.
    if (this.hasUpdatedOnce && this.isConnected) {
      if (changed.has('items') && !Object.is(connectReselectedItems, this.items)) {
        this.reselect({ announce: this.selectionAnnouncementsArmed });
      }
      if (changed.has('autoplay') || changed.has('autoplayInterval') || changed.has('paused')) {
        this.restartAutoplay();
      }
    }
    this.hasUpdatedOnce = true;
  }

  private onMotionPreferenceChange = (reduced: boolean): void => {
    this.reduceMotion = reduced;
    this.restartAutoplay();
  };

  private eligible(): Element[] {
    return this.slotEl?.assignedElements({ flatten: true }) ?? [];
  }

  private clampedCount(poolSize: number): number {
    // Only called with poolSize >= 1 (reselect() returns early for an empty pool), so a [1,
    // poolSize] clamp is always well-formed here.
    return finiteInteger(this.items, 1, 1, poolSize);
  }

  private poolsEqual(a: Element[], b: Element[]): boolean {
    if (a.length !== b.length) return false;
    return a.every((el, index) => el === b[index]);
  }

  private shuffledPick(pool: Element[], count: number): Element[] {
    const arr = pool.slice();
    const n = Math.min(count, arr.length);
    for (let i = 0; i < n; i += 1) {
      const j = i + Math.floor(Math.random() * (arr.length - i));
      const swap = arr[i]!; // safe: i < n <= arr.length
      arr[i] = arr[j]!; // safe: j in [i, arr.length-1]
      arr[j] = swap;
    }
    return arr.slice(0, n);
  }

  private sameAsPrevious(selection: Element[]): boolean {
    const previous = this.previousSelection;
    if (!previous || previous.length !== selection.length) return false;
    const previousSet = new Set(previous);
    return selection.every((el) => previousSet.has(el));
  }

  private selectUnique(pool: Element[], count: number): Element[] {
    let picked = this.shuffledPick(pool, count);
    if (pool.length > count) {
      let attempts = 0;
      while (attempts < 10 && this.sameAsPrevious(picked)) {
        picked = this.shuffledPick(pool, count);
        attempts += 1;
      }
    }
    return picked;
  }

  private selectSequence(pool: Element[], count: number): Element[] {
    const total = pool.length;
    const start = this.sequenceCursor % total;
    const picked: Element[] = [];
    for (let k = 0; k < count; k += 1) {
      // safe: pool is non-empty (reselect() returns early for an empty pool), so total >= 1 and (start + k) % total is in [0, total-1]
      picked.push(pool[(start + k) % total]!);
    }
    this.sequenceCursor = (start + count) % total;
    return picked;
  }

  private computeSelectionForMode(pool: Element[], count: number): Element[] {
    switch (this.mode) {
      case 'sequence':
        return this.selectSequence(pool, count);
      case 'random':
        return this.shuffledPick(pool, count);
      case 'unique':
      default:
        return this.selectUnique(pool, count);
    }
  }

  private preserveFocusedSubtree(pool: Element[], selected: Element[]): Element[] {
    const active = deepActiveElement(this.ownerDocument);
    const focusedItem = pool.find((item) => composedContains(item, active));
    if (!focusedItem || selected.includes(focusedItem)) return selected;
    return [...selected.slice(0, -1), focusedItem];
  }

  private reconcileManagedPool(pool: Element[]): void {
    const nextPool = new Set(pool);
    for (const item of this.managedPool) {
      if (!nextPool.has(item)) this.restoreAuthorState(item);
    }
    for (const item of pool) {
      if (!this.authorState.has(item)) {
        this.authorState.set(item, {
          hiddenAttribute: item.getAttribute('hidden'),
          ariaHidden: item.getAttribute('aria-hidden'),
        });
      }
    }
    this.managedPool = nextPool;
  }

  /** `item` is managed, and reconcileManagedPool() recorded its author state on admission. */
  private restoreAuthorState(item: Element): void {
    const original = this.authorState.get(item)!;
    if (original.hiddenAttribute === null) item.removeAttribute('hidden');
    else item.setAttribute('hidden', original.hiddenAttribute);
    if (original.ariaHidden === null) item.removeAttribute('aria-hidden');
    else item.setAttribute('aria-hidden', original.ariaHidden);
    this.authorState.delete(item);
  }

  private restoreManagedPool(): void {
    for (const item of this.managedPool) this.restoreAuthorState(item);
    this.managedPool.clear();
    this.lastPool = [];
    this.previousSelection = undefined;
    this.lastAnnouncementText = '';
  }

  private applyManagedSelection(pool: Element[], selected: Element[]): void {
    const selectedSet = new Set(selected);
    for (const el of pool) {
      const shown = selectedSet.has(el);
      el.toggleAttribute('hidden', !shown);
      el.setAttribute('aria-hidden', shown ? 'false' : 'true');
    }
  }

  private applySelection(pool: Element[], selected: Element[]): void {
    this.withAuthorStateObserverPaused(() => {
      this.reconcileManagedPool(pool);
      this.applyManagedSelection(pool, selected);
    });
    // A real selection now owns hidden/aria-hidden on every candidate, so the pre-selection
    // stylesheet rule must stop applying. See `hasAppliedSelection` for why this is imperative.
    this.hasAppliedSelection = true;
    this.baseEl?.removeAttribute('data-unselected');
  }

  /** Records author writes to managed candidates; returns whether any managed candidate changed. */
  private captureAuthorStateMutations(records: MutationRecord[]): boolean {
    let captured = false;
    // The observer watches attributes only, and every managed item has a recorded author state.
    for (const record of records) {
      const item = record.target as Element;
      if (!this.managedPool.has(item)) continue;
      const state = this.authorState.get(item)!;
      if (record.attributeName === 'hidden') state.hiddenAttribute = item.getAttribute('hidden');
      if (record.attributeName === 'aria-hidden') state.ariaHidden = item.getAttribute('aria-hidden');
      captured = true;
    }
    return captured;
  }

  private observeAuthorState(): void {
    const observer = this.authorStateObserver;
    if (!observer) return;
    const options: MutationObserverInit = {
      attributes: true,
      attributeFilter: ['hidden', 'aria-hidden'],
      subtree: true,
    };
    observer.observe(this, options);
    for (const item of this.eligible()) {
      if (!this.contains(item)) observer.observe(item, options);
    }
  }

  private startAuthorStateObserver(): void {
    if (this.authorStateObserver) return;
    const MutationObserverCtor = this.ownerDocument.defaultView?.MutationObserver;
    if (!MutationObserverCtor) return;
    this.authorStateObserver = new MutationObserverCtor((records) => {
      // A nested disclosure toggling its own hidden state is not a candidate write.
      if (!this.captureAuthorStateMutations(records)) return;
      // Keep the current component-owned selection applied while retaining the author's latest
      // values for exact restoration when an item leaves the pool or the host disconnects.
      this.withAuthorStateObserverPaused(() => {
        const selected = this.preserveFocusedSubtree(this.lastPool, this.previousSelection ?? []);
        this.applyManagedSelection(this.lastPool, selected);
        this.previousSelection = selected;
      });
    });
    this.observeAuthorState();
  }

  private stopAuthorStateObserver(): void {
    const observer = this.authorStateObserver;
    if (!observer) return;
    this.captureAuthorStateMutations(observer.takeRecords());
    observer.disconnect();
    this.authorStateObserver = undefined;
    this.authorStateObserverPauseDepth = 0;
  }

  private withAuthorStateObserverPaused<T>(operation: () => T): T {
    const observer = this.authorStateObserver;
    const outermost = this.authorStateObserverPauseDepth === 0;
    if (outermost && observer) {
      this.captureAuthorStateMutations(observer.takeRecords());
      observer.disconnect();
    }
    this.authorStateObserverPauseDepth += 1;
    try {
      return operation();
    } finally {
      this.authorStateObserverPauseDepth -= 1;
      if (outermost && observer && this.isConnected) this.observeAuthorState();
    }
  }

  private selectionAnnouncement(selected: readonly Element[]): string {
    const content = selected
      .map((item) => composedAccessibilityTextResult(item).text.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join(' ');
    const context = this.getAttribute('aria-label')?.trim() ?? '';
    if (context && context !== content) return content ? `${context}: ${content}` : context;
    return content;
  }

  /** Rebinds the shared observer to the current content, then returns the announcement text. */
  private observeAnnouncementContent(): string {
    this.announcementText.bind();
    return this.selectionAnnouncement(this.previousSelection ?? []);
  }

  private announceCurrentSelectionIfChanged(
    text = this.selectionAnnouncement(this.previousSelection ?? []),
  ): void {
    if (!this.selectionAnnouncementsArmed) {
      this.lastAnnouncementText = text;
      return;
    }
    if (text === this.lastAnnouncementText) return;
    this.lastAnnouncementText = text;
    if (text) this.announcementSink.announcePolite(text);
  }

  private onForwardedSlotChange = (event: Event): void => {
    const slot = event.target as HTMLSlotElement;
    if (!this.contains(slot)) return;
    const text = this.observeAnnouncementContent();
    if (!this.poolsEqual(this.eligible(), this.lastPool)) {
      this.onSlotChange();
      return;
    }
    this.announceCurrentSelectionIfChanged(text);
  };

  private reselect(
    options: { resetPrevious?: boolean; announce?: boolean; keep?: readonly Element[] } = {},
  ): readonly Element[] {
    if (!this.isConnected) return Object.freeze([] as Element[]);
    const pool = this.eligible();
    this.lastPool = pool;
    if (pool.length === 0) {
      this.withAuthorStateObserverPaused(() => this.reconcileManagedPool(pool));
      this.previousSelection = undefined;
      this.lastAnnouncementText = '';
      // Release text observers still bound to the former candidates.
      this.announcementText.bind();
      return Object.freeze([] as Element[]);
    }
    if (options.resetPrevious) this.previousSelection = undefined;
    const count = this.clampedCount(pool.length);
    // A pure reconnect re-applies the selection it had, if every member is still in the pool.
    const keep = options.keep?.length === count && options.keep.every((el) => pool.includes(el)) ? options.keep : undefined;
    const selected = this.preserveFocusedSubtree(pool, keep ? [...keep] : this.computeSelectionForMode(pool, count));
    this.applySelection(pool, selected);
    this.previousSelection = selected;
    const announcement = this.observeAnnouncementContent();
    this.lastAnnouncementText = announcement;
    if (options.announce !== false) {
      this.announcementSink.announcePolite(announcement);
    }
    const exposedSelection = Object.freeze([...selected]);
    if (!keep) this.emit('lr-content-change', Object.freeze({ items: exposedSelection }));
    return exposedSelection;
  }

  private onSlotChange = (): void => {
    if (!this.isConnected) return;
    const pool = this.eligible();
    // A slot's first assignment of already-present light-DOM children can
    // itself dispatch an async `slotchange` shortly after `firstUpdated()`
    // already handled that same content synchronously above -- skip when
    // nothing about the pool actually changed to avoid double-emitting
    // `lr-content-change` (and, for mode="sequence", double-advancing the
    // cursor) for a single real content change.
    if (this.poolsEqual(pool, this.lastPool)) return;
    this.reselect({
      resetPrevious: true,
      announce: this.selectionAnnouncementsArmed,
    });
    this.restartAutoplay();
  };

  /**
   * Selects a new set of children using the current mode. Applies
   * `hidden`/`aria-hidden`, emits `lr-content-change`, and returns the
   * elements now shown. The selection is announced even when `autoplay` is enabled; only the
   * timer's own selections stay silent. Does not reset or restart the autoplay timer.
   */
  randomize(): readonly Element[] {
    return this.reselect();
  }

  /**
   * Re-arms the autoplay timer so the next tick is a full `autoplayInterval` away. Does nothing
   * while autoplay is off, paused, suspended by focus or reduced motion, or the pool has fewer
   * than two candidates.
   */
  restart(): void {
    this.restartAutoplay();
  }

  private stopAutoplay(): void {
    this.timer.cancel();
  }

  private restartAutoplay(): void {
    this.stopAutoplay();
    if (
      !this.isConnected ||
      !this.autoplay ||
      this.paused ||
      this.focusWithin ||
      this.reduceMotion ||
      this.eligible().length < 2
    ) {
      return;
    }
    const interval = finiteDuration(this.autoplayInterval, 3000, 1000);
    this.timer.schedule(interval, () => {
      if (this.ownerDocument.hidden) return;
      this.reselect({ announce: false });
    });
  }

  private onFocusIn = (): void => {
    this.focusWithin = true;
    this.stopAutoplay();
  };

  private onFocusOut = (): void => {
    const ownerWindow = this.ownerDocument.defaultView;
    const connectionGeneration = this.connectionGeneration;
    const finishFocusOut = (): void => {
      if (connectionGeneration !== this.connectionGeneration || !this.isConnected) return;
      // Only the content and the pause button suspend rotation; the next button does not, and it
      // has no focusout of its own, so focus resting there must already count as outside.
      const active = deepActiveElement(this.ownerDocument);
      const pauseButton = this.shadowRoot?.querySelector('[part="pause-button"]') ?? null;
      this.focusWithin = (this.baseEl !== undefined && composedContains(this.baseEl, active)) ||
        (pauseButton !== null && composedContains(pauseButton, active));
      if (!this.focusWithin) this.restartAutoplay();
    };
    if (ownerWindow) ownerWindow.queueMicrotask(finishFocusOut);
    else queueMicrotask(finishFocusOut);
  };

  // Emits only for the built-in button, never for a host's own `paused` write -- a controlled
  // binding that mirrors `paused` back into this element would otherwise echo forever. Same
  // contract and event name as <lr-poll-status>'s identical pause/resume affordance, so one host
  // handler serves both siblings.
  private togglePaused = (): void => {
    this.paused = !this.paused;
    if (!this.paused) this.focusWithin = false;
    this.emit('lr-pause-change', Object.freeze({ paused: this.paused }));
  };

  // The button does not suspend autoplay on focus (the button
  // is not the content being read), so a click always re-arms the timer.
  private showNext = (): void => {
    this.randomize();
    this.restartAutoplay();
  };

  override render(): TemplateResult {
    const hostLabel = normalizeLabel(this.getAttribute('aria-label')) ?? null;
    const multiple = finiteInteger(this.items, 1, 1, Number.MAX_SAFE_INTEGER) > 1;
    // Flush template edges and joins: an inherited white-space: pre would render the indentation.
    return html`<div
        part="base"
        ?data-multiple=${multiple}
        ?data-unselected=${!this.hasAppliedSelection}
        role=${hostLabel === null ? nothing : 'group'}
        aria-label=${hostLabel === null ? nothing : hostLabel}
        @focusin=${this.onFocusIn}
        @focusout=${this.onFocusOut}
      ><slot @slotchange=${this.onSlotChange}></slot></div>${this.withNext
        ? html`<button
            part="next-button"
            type="button"
            aria-label=${this.localize('randomContentNext')}
            @click=${this.showNext}
          >
            ${refreshIcon()}
          </button>`
        : nothing}${this.autoplay
        ? html`<button
            part="pause-button"
            type="button"
            aria-label=${this.localize(this.paused ? 'randomContentResume' : 'randomContentPause')}
            @focusin=${this.onFocusIn}
            @focusout=${this.onFocusOut}
            @click=${this.togglePaused}
          >
            ${this.paused ? playIcon() : pauseIcon()}
          </button>`
        : nothing}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-random-content': LyraRandomContent;
  }
}
