import { collectionSupport } from './collection-snapshot.js';
import { html, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { AnnouncementSinkController } from './announcer.js';
import { isAccessibilityVisible } from './accessibility-exposure.js';
import type { LyraElement } from './lyra-element.js';
import { snapshotLyraHighlightAnchorKind, snapshotLyraHighlights } from './highlight-collection.js';
import { SnapshotProperty } from './collection-source-tracker.js';
import { observeTextSelection, textSelectionShadowRoots } from './text-selection-observer.js';
import type {
  LyraAnchor,
  LyraAnchorKind,
  LyraHighlight,
  HighlightActivateDetail,
  TextSelectDetail,
  AnchorResultDetail,
} from './document-anchors.js';

type PublicConstructor<T> = new (...args: never[]) => T;
type InternalMixinConstructor<T> = new (...args: any[]) => T;
type MixedConstructor<Base extends PublicConstructor<object>, Added> = Base & (
  new (...args: ConstructorParameters<Base>) => InstanceType<Base> & Added
);

const ANCHOR_RETRY_INTERVAL_MS = 250;
const ANCHOR_TIMEOUT_MS = 5000;
/** @internal Maximum records a capped highlight renderer receives from one retained snapshot. */
export const HIGHLIGHT_CANDIDATE_LIMIT = 1_000;

export interface LyraAnchorTargetEventMap {
  'lr-highlight-activate': CustomEvent<HighlightActivateDetail>;
  'lr-text-select': CustomEvent<TextSelectDetail>;
  'lr-anchor-result': CustomEvent<AnchorResultDetail>;
}

/** Public surface a `DocumentAnchorTarget`-mixed viewer exposes -- what hosts type against.
 *  External registry authors who can't extend `LyraElement` implement this interface by hand
 *  instead of adopting the mixin. */
export interface LyraAnchorTarget {
  highlights: readonly LyraHighlight[];
  activeHighlightId: string | null;
  anchor: LyraAnchor | string | null;
  readonly anchorKinds: readonly LyraAnchorKind[];
  scrollToAnchor(target: LyraAnchor | string): Promise<boolean>;
}

/** Protected extension points implemented by the anchor-target mixins. */
declare class DocumentAnchorTargetHooks {
  /** @internal Cancels a retry when the underlying document authority changes. */
  protected cancelPendingAnchor(): void;
  /** @internal The document in use, an empty value for none. Another one ends the jumps asked of it. */
  protected anchorSource(): unknown;
  /** @internal Ends a jump asked of a former source. Every update does so before it applies `anchor`. */
  protected cancelFormerAnchor(): void;
  protected anchorRetryIntervalMs: number;
  protected anchorTimeoutMs: number;
  /** @internal Counts requests; one that waited must not scroll once this has moved on. */
  protected anchorGeneration: number;
  /** @internal An `anchor` assignment that waits for its update, or that a newer request replaced. */
  protected anchorAssignment: 'waiting' | 'replaced' | undefined;
  /** @internal The generation of the last jump that moved the viewer. */
  protected movedAnchorGeneration: number;
  /** @internal The place in the order of requests of a search or step that starts now. */
  protected anchorMark(): number;
  /** @internal Lets such a request move the viewer, unless a jump that started later already has. */
  protected claimFromAnchors(mark: number): boolean;
  /** @internal Whether the jump of `generation` may still move the viewer; it does so right after. */
  protected claimForAnchor(generation: number): boolean;
  /** @internal Ends every jump so far, also an assigned `anchor` that waits for its update. */
  protected replaceAnchor(): void;
  /** @internal Ends the running jump because another move took over; that jump reports `found: false`. */
  protected yieldAnchor(): void;
  /** @internal A jump failed with `error`. Returns whether the viewer has announced that itself. */
  protected anchorThrew(error: unknown): boolean;
  protected applyAnchor(anchor: LyraAnchor): Promise<boolean>;
  protected computeSelectionAnchor(range: Range, text: string): LyraAnchor | null;
  protected selectionShadowRoots(contentRoot: Element): ShadowRoot[];
  protected bindTextSelection(contentRoot: Element): void;
  protected unbindTextSelection(): void;
}

export type { DocumentAnchorTargetHooks };

/** Returns at most the candidate ceiling, reserving its first slot for an active entry anywhere
 * in the already-owned, globally bounded immutable snapshot. */
export function prioritizedHighlightCandidates<T extends LyraHighlight>(
  highlights: readonly T[],
  activeHighlightId: string | null,
  omitted?: (kind: string | undefined) => void,
): T[] {
  const ordinary: T[] = [];
  let active: T | undefined;
  for (let index = 0; index < highlights.length; index++) {
    const highlight = highlights[index]!;
    if (activeHighlightId !== null && highlight.id === activeHighlightId) {
      active ??= highlight;
    } else if (ordinary.length < HIGHLIGHT_CANDIDATE_LIMIT) {
      ordinary.push(highlight);
    } else omitted?.(snapshotLyraHighlightAnchorKind(highlight));
  }
  if (!active) return ordinary;
  if (ordinary.length >= HIGHLIGHT_CANDIDATE_LIMIT) {
    const displaced = ordinary.pop()!;
    omitted?.(snapshotLyraHighlightAnchorKind(displaced));
  }
  ordinary.unshift(active);
  return ordinary;
}

/**
 * Mixin that turns a `LyraElement` subclass into an anchor-target viewer without the text-quote
 * resolver: adds `highlights`/`activeHighlightId`/`anchor`/`anchorKinds`, `scrollToAnchor()` with a
 * generation-guarded retry-until-loaded loop, `lr-highlight-activate`/`lr-text-select`/
 * `lr-anchor-result` event plumbing, and `bindTextSelection()` for selection->anchor emission.
 * `computeSelectionAnchor()` declines by default, so region, time-range and cell viewers keep
 * navigation and highlights without loading the quote engine; `DocumentAnchorTarget` (in
 * `anchor-target.ts`) is the text-capable extension whose default builds a `text-quote` anchor.
 * The constructor uses `never[]` because callers never construct through this helper's structural
 * return type; unlike `any[]`, that keeps the implementation detail out of every adopting viewer's
 * public declaration. It is bound to `LyraElement` because the mixin needs `this.emit()`,
 * `this.localize()` and `this.scheduleAfterUpdate()`.
 */
/** @internal Source-only overload preserving subclass statics and protected members. */
export function DocumentAnchorTargetBase<
  T extends InternalMixinConstructor<LyraElement<LyraAnchorTargetEventMap>>,
>(
  Base: T,
): T & InternalMixinConstructor<LyraAnchorTarget & DocumentAnchorTargetHooks & { renderAnchorLiveRegion(): unknown }>;
/** Public, declaration-safe mixin signature. */
export function DocumentAnchorTargetBase<
  T extends PublicConstructor<LyraElement<LyraAnchorTargetEventMap>>,
>(
  Base: T,
): MixedConstructor<T, LyraAnchorTarget & DocumentAnchorTargetHooks & { renderAnchorLiveRegion(): unknown }>;
export function DocumentAnchorTargetBase(
  Base: InternalMixinConstructor<LyraElement<LyraAnchorTargetEventMap>>,
): InternalMixinConstructor<LyraElement<LyraAnchorTargetEventMap> & LyraAnchorTarget & {
  renderAnchorLiveRegion(): unknown;
}> {
  class DocumentAnchorTargetBaseElement extends Base implements LyraAnchorTarget {
    protected static collectionSupport = collectionSupport;
    protected static readonly ownedCollectionProperties = Object.freeze([
      'anchor',
    ]);

    protected static readonly immutableEventDetails = Object.freeze([
      'lr-text-select',
    ]);

    // Tracks the caller's array weakly: the viewer retains only its bounded snapshot.
    private readonly highlightsStore = new SnapshotProperty<readonly LyraHighlight[]>(
      snapshotLyraHighlights([]), snapshotLyraHighlights,
    );
    @property({ attribute: false })
    get highlights(): readonly LyraHighlight[] { return this.highlightsStore.read(); }
    set highlights(value: readonly LyraHighlight[]) {
      // A parent template re-commits an object binding on every render. Re-assigning the same
      // source, or the retained snapshot itself, is not a change and must not repaint highlights.
      this.highlightsStore.assign(this, 'highlights', value);
    }
    @property({ attribute: 'active-highlight-id' }) activeHighlightId: string | null = null;
    /** Declarative jump target (a `LyraAnchor`, or the `id` of a `highlights` entry): assigning a new
     *  one scrolls to it, announces the result and fires `lr-anchor-result`. Re-assigning the
     *  identical object or id -- which a parent template does on every render -- is not a new
     *  request; call `scrollToAnchor()` to jump to the same anchor again (the same citation
     *  activated twice). */
    @property({ attribute: false }) anchor: LyraAnchor | string | null = null;

    /** Instance capability mirror; overridden per adopting viewer (e.g. pdf-viewer sets `['page',
     *  'text-quote', 'region']`) so a standalone element is feature-detectable without the
     *  document-viewer registry. */
    readonly anchorKinds: readonly LyraAnchorKind[] = [];

    /** Real-timer thresholds for the retry loop, exposed as overridable instance fields (not module
     *  constants) so tests can shrink them instead of waiting out the real 5s timeout. */
    protected anchorRetryIntervalMs = ANCHOR_RETRY_INTERVAL_MS;
    protected anchorTimeoutMs = ANCHOR_TIMEOUT_MS;

    @state() private anchorAnnouncementText = '';

    protected anchorGeneration = 0;
    protected movedAnchorGeneration = 0;
    /** The generation of a jump that another move ended, until a newer jump or a new source replaces it. */
    private yieldedAnchor?: number;
    protected anchorAssignment: 'waiting' | 'replaced' | undefined;
    /** The generation of an anchor applied while detached. Its jump waits for the connection. */
    private detachedAnchor?: number;
    /** Whether the generation has already reached the place `anchorMark()` counted for the anchor to apply. */
    private anchorPlaced = false;
    /** The source that the latest jump was asked of, or that of a later update. */
    private jumpSource: unknown;
    private anchorRetryHandle?: number;
    private anchorRetryOwner?: Window;
    private anchorRetryResolve?: () => void;
    private selectionCleanup?: () => void;
    private selectionContentRoot?: Element;
    // Mounted at connect: the live region must already exist before the first anchor result arrives.
    private readonly anchorAnnouncementSink = new AnnouncementSinkController(this, { eager: ['polite'] });

    override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
      super.requestUpdate(...args);
      if (args[0] !== 'anchor' || (this.anchor ?? null) === (args[1] ?? null)) return;
      // The assignment that this one replaces keeps the place `anchorMark()` counted for it.
      if (this.anchorAssignment === 'waiting') this.anchorGeneration++;
      this.yieldedAnchor = undefined;
      this.anchorAssignment = 'waiting';
    }

    protected override willUpdate(changed: PropertyValues): void {
      super.willUpdate(changed);
      this.cancelFormerAnchor();
      const replaced = this.anchorAssignment === 'replaced';
      this.anchorAssignment = undefined;
      if (changed.has('anchor') && !replaced) {
        if (this.anchor != null) {
          // A per-viewer applyAnchor() may reject (a superseded page-text read, a rendition
          // failure). A caller of the public method can observe that, but this declarative path
          // has nobody to hand it to, so an unhandled rejection would escape to the page. Swallow
          // it HERE only, never inside scrollToAnchor() itself -- a subclass that overrides
          // scrollToAnchor() to surface its own localized error (lr-ebook-viewer) still needs the
          // throw to reach its own catch.
          void this.scrollToAnchor(this.anchor).catch(() => undefined);
          if (!this.isConnected) this.detachedAnchor = this.anchorGeneration;
        } else if (changed.get('anchor') != null) {
          this.cancelPendingAnchor();
        }
      }
      this.anchorPlaced = false;
    }

    override connectedCallback(): void {
      super.connectedCallback();
      if (this.detachedAnchor === this.anchorGeneration) this.cancelAnchorRetry();
    }

    override disconnectedCallback(): void {
      // Bump the generation first so an in-flight retry loop's post-cancel generation check (see
      // `resolveWithRetry`) reliably observes staleness and stops instead of scheduling another
      // retry against a detached element.
      this.cancelPendingAnchor();
      this.unbindTextSelection();
      super.disconnectedCallback();
    }

    /** Reached with live work only by a host adopted while detached: a connected one was released by
     *  its disconnect. The work moves along instead of being dropped, because the selection binding
     *  belongs to the viewer and a pending `scrollToAnchor()` still owes its caller a result. */
    override adoptedCallback(): void {
      super.adoptedCallback();
      if (this.selectionCleanup && this.selectionContentRoot) this.bindTextSelection(this.selectionContentRoot);
      // Ends the wait on the former window's timer; the loop retries and waits on the new window.
      this.cancelAnchorRetry();
    }

    /** @internal Cancels pending document navigation before a source replacement or refresh. Such a
     *  jump ends without a result; `yieldAnchor()` is for a move inside the same document. */
    protected cancelPendingAnchor(): void {
      this.stopAnchor();
      this.yieldedAnchor = undefined;
    }

    protected anchorSource(): unknown {
      return undefined;
    }

    protected cancelFormerAnchor(): void {
      const source = this.anchorSource();
      // A jump asked while there is no document waits for the first one.
      if (this.jumpSource && source !== this.jumpSource) {
        this.cancelPendingAnchor();
        this.anchorPlaced = this.anchorAssignment === 'waiting';
      }
      this.jumpSource = source;
    }

    private stopAnchor(): void {
      // The request that replaced an assignment ends here too, so the assignment counts again.
      if (this.anchorAssignment === 'replaced') this.anchorAssignment = undefined;
      this.anchorGeneration++;
      this.cancelAnchorRetry();
    }

    /** Starts a jump; an assigned anchor that waits for its update keeps its older place. */
    private nextAnchorGeneration(): number {
      this.yieldedAnchor = undefined;
      if (!this.anchorPlaced) this.anchorGeneration = this.anchorMark() + 1;
      this.anchorPlaced = false;
      return this.anchorGeneration;
    }

    protected anchorMark(): number {
      // An assigned anchor gets its generation in the coming update but is older than this request.
      return this.anchorGeneration + (this.anchorAssignment === 'waiting' ? 1 : 0);
    }

    protected claimFromAnchors(mark: number): boolean {
      if (this.movedAnchorGeneration > mark) return false;
      if (this.anchorMark() <= mark) this.replaceAnchor();
      return true;
    }

    protected claimForAnchor(generation: number): boolean {
      if (generation !== this.anchorGeneration || this.anchorAssignment === 'waiting') return false;
      this.movedAnchorGeneration = generation;
      return true;
    }

    protected yieldAnchor(): void {
      const ended = this.yieldedAnchor ?? this.anchorMark();
      this.stopAnchor();
      this.yieldedAnchor = ended;
    }

    protected replaceAnchor(): void {
      const unapplied = this.anchorAssignment === 'waiting' && this.anchor != null;
      this.yieldAnchor();
      this.anchorAssignment = 'replaced';
      if (!unapplied) return;
      // No jump will run for this assignment, so nothing else reports its result.
      const ended = this.yieldedAnchor;
      const report = (): void => { if (this.yieldedAnchor === ended) this.settleAnchor(ended!, undefined, false); };
      void this.updateComplete.then(report, report);
    }

    protected anchorThrew(_error: unknown): boolean {
      return false;
    }

    /** Per-viewer hook: attempts to resolve+scroll to one raw anchor, returning whether it
     *  succeeded. Default declines everything -- every real adopting viewer overrides this. */
    protected async applyAnchor(_anchor: LyraAnchor): Promise<boolean> {
      return false;
    }

    /** Per-viewer hook building a `LyraAnchor` from an ended selection. Default: no anchor. */
    protected computeSelectionAnchor(_range: Range, _text: string): LyraAnchor | null {
      return null;
    }

    /** Clears any outstanding retry wait, both the underlying timer and (crucially) the `Promise`
     *  a `resolveWithRetry()` loop is currently suspended on -- `clearTimeout()` alone would stop
     *  the timer from firing without ever settling that `Promise`, leaving the suspended loop
     *  (and the `scrollToAnchor()` call awaiting it) hung forever instead of observing the
     *  generation guard and unwinding. */
    private cancelAnchorRetry(): void {
      if (this.anchorRetryHandle !== undefined) {
        this.anchorRetryOwner?.clearTimeout(this.anchorRetryHandle);
        this.anchorRetryHandle = undefined;
      }
      this.anchorRetryOwner = undefined;
      const resolveWait = this.anchorRetryResolve;
      if (resolveWait) {
        this.anchorRetryResolve = undefined;
        resolveWait();
      }
    }

    /**
     * Resolves to the `found` of the one `lr-anchor-result` this jump emits. A throwing
     * `applyAnchor()` counts as not found, and so does a jump that a search, a page change or
     * another move ended. Only a jump that a newer jump, a newly assigned `anchor`, a new source or
     * a disconnect replaced resolves `false` without an event.
     */
    async scrollToAnchor(target: LyraAnchor | string): Promise<boolean> {
      // Bump the generation *before* cancelling the previous retry wait -- cancellation resolves
      // a suspended `resolveWithRetry()` loop's pending Promise from a superseded call, scheduling
      // that loop's continuation (a microtask) to re-check the generation next. Bumping first
      // guarantees that check always sees the new value: it can only run after this call's own
      // synchronous statements finish, by which point the bump has already happened either way.
      const generation = this.nextAnchorGeneration();
      this.jumpSource = this.anchorSource();
      this.cancelAnchorRetry();
      this.anchorAssignment = 'replaced';
      let anchor: LyraAnchor | undefined;
      let found = false;
      let announced = false;
      try {
        await this.updateComplete;
        if (generation === this.anchorGeneration) {
          anchor = typeof target === 'string' ? this.highlights.find((h) => h.id === target)?.anchor : target;
          // An unresolvable highlight id still reports a definite (negative) result.
          found = anchor ? await this.resolveWithRetry(anchor, generation) : false;
          if (found && typeof target === 'string' && target && generation === this.anchorGeneration) this.activeHighlightId = target;
        }
      } catch (error) {
        found = false;
        if (generation === this.anchorGeneration) announced = this.anchorThrew(error);
      }
      return this.settleAnchor(generation, anchor, found, announced);
    }

    /** Reports the end of a jump, unless something that answers for itself has replaced it. */
    private settleAnchor(generation: number, anchor: LyraAnchor | undefined, found: boolean, announced = false): boolean {
      if (this.yieldedAnchor === generation) {
        // The move that took over is what the user follows now, so this result is not announced.
        this.yieldedAnchor = undefined;
        found = false;
      } else {
        if (generation !== this.anchorGeneration || (!found && this.anchorAssignment === 'waiting')) return false;
        if (!announced) this.announceAnchorResult(anchor, found);
      }
      this.emit('lr-anchor-result', { found });
      return found;
    }

    /** Waits for `ms`, and no longer than `until` or the next `cancelAnchorRetry()`. */
    private pauseAnchor(view: Window, ms: number, until?: Promise<unknown>): Promise<void> {
      return new Promise<void>((resolve) => {
        const wake = (): void => { if (this.anchorRetryResolve === resolve) this.cancelAnchorRetry(); };
        this.anchorRetryResolve = resolve;
        this.anchorRetryOwner = view;
        this.anchorRetryHandle = view.setTimeout(wake, ms);
        void until?.then(wake, wake);
      });
    }

    private async resolveWithRetry(anchor: LyraAnchor, generation: number): Promise<boolean> {
      let deadline = Date.now() + this.anchorTimeoutMs;
      let followed = false;
      for (;;) {
        if (generation !== this.anchorGeneration) return false;
        if (generation === this.detachedAnchor && !this.isConnected) {
          // A detached viewer has nothing to scroll. The connection or a newer request ends the wait.
          await new Promise<void>((resolve) => { this.anchorRetryResolve = resolve; });
          deadline = Date.now() + this.anchorTimeoutMs;
          continue;
        }
        // A new source can be loaded and not yet rendered; until then the former one is on the page.
        // That update can also end this jump. Only one is followed: a viewer may always ask for another.
        const view = this.ownerDocument.defaultView;
        if (this.isUpdatePending && !followed && view) {
          await this.pauseAnchor(view, deadline - Date.now(), this.updateComplete);
          if (Date.now() >= deadline) return false;
          followed = true;
          continue;
        }
        followed = false;
        // An assignment that waits for its update has replaced this jump; that update ends the wait.
        const ok = this.anchorAssignment !== 'waiting' && await this.applyAnchor(anchor);
        if (generation !== this.anchorGeneration) return false;
        if (ok) return true;
        if (Date.now() >= deadline) return false;
        if (!view) return false;
        await this.pauseAnchor(view, this.anchorRetryIntervalMs);
      }
    }

    private announceAnchorResult(anchor: LyraAnchor | undefined, found: boolean): void {
      if (!found || !anchor) {
        this.announce(this.localize('anchorNotFound'));
        return;
      }
      const page = 'page' in anchor ? anchor.page : undefined;
      this.announce(
        page != null ? this.localize('anchorJumpedToPage', undefined, { page }) : this.localize('anchorJumped'),
      );
    }

    private announce(text: string): void {
      // Each sink write appends a fresh light-DOM child, so an identical back-to-back result is a
      // distinct accessible-tree addition without mutating the user-visible/localized text. The
      // document-level sink does not inherit this component's visibility, so block the write when
      // the host or one of its composed ancestors is excluded from the accessibility tree.
      if (isAccessibilityVisible(this)) this.anchorAnnouncementSink.announcePolite(text);
      this.anchorAnnouncementText = text;
    }

    /** Renders the visually-hidden, aria-hidden mirror of the latest anchor-jump announcement.
     *  The spoken copy is appended to the shared light-DOM sink acquired on connection while this
     *  host and its composed ancestors remain exposed to the accessibility tree. Adopting
     *  viewers include this once in their own `render()` output -- the mixin doesn't own `render()` itself,
     *  matching how `components/graph/graph.class.ts` hand-rolls its own equivalent
     *  `[part="live-region"]` without a mixin. Deliberately not `protected`: unlike the other mixin
     *  hooks, a real adopting viewer's own `render()` *calls* this directly rather than overriding it,
     *  and the mixin's exported return-type annotation needs it visible for that call to type-check. */
    renderAnchorLiveRegion(): unknown {
      return html`<div
        part="anchor-live-region"
        class="sr-only"
        aria-hidden="true"
      >${this.anchorAnnouncementText}</div>`;
    }

    /** Attaches selection-end listeners to `contentRoot` and emits `lr-text-select` once for each
     *  non-collapsed selection that ends inside it: after the pointer that drags it is released,
     *  or after a keyboard/touch change settles. Reads the selection shadow-aware: composed ranges
     *  where `Selection.getComposedRanges()` exists, `ShadowRoot.getSelection()` next, else
     *  `document.getSelection()`. Collapsed selections never fire. */
    protected selectionShadowRoots(contentRoot: Element): ShadowRoot[] {
      return textSelectionShadowRoots(this, contentRoot);
    }

    protected bindTextSelection(contentRoot: Element): void {
      this.unbindTextSelection();
      this.selectionContentRoot = contentRoot;
      this.selectionCleanup = observeTextSelection(
        this,
        contentRoot,
        (range, text, rects) => {
          const anchor = this.computeSelectionAnchor(range, text);
          this.emit('lr-text-select', { text, anchor, rects });
        },
        () => this.selectionShadowRoots(contentRoot),
      );
    }

    /** Removes the current selection-root listeners without requiring the host to disconnect. */
    protected unbindTextSelection(): void {
      this.selectionCleanup?.();
      this.selectionCleanup = undefined;
      this.selectionContentRoot = undefined;
    }
  }
  return DocumentAnchorTargetBaseElement;
}
