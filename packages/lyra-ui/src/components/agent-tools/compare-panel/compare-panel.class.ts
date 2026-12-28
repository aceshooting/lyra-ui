import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { tag } from '../../../internal/prefix.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, query } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { preventHeldPress } from '../../../internal/key-guards.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import type { LyraLiveRegion } from '../../utility/live-region/live-region.class.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { announceVia } from '../../../internal/live-region-announcement.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { styles } from './compare-panel.styles.js';
import { overallSemanticLabel, overallSemanticRole } from '../semantic-owner.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import { optionalLiteralSetConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_compareResponseA, LYRA_DEFAULT_compareResponseB, LYRA_DEFAULT_compareVoteBetter, LYRA_DEFAULT_compareVoteBothBad, LYRA_DEFAULT_compareVoteLabel, LYRA_DEFAULT_compareVoteRecorded, LYRA_DEFAULT_compareVoteTie } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_comparePanel } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type CompareVote = 'a' | 'b' | 'tie' | 'both-bad';

const COMPARE_VOTE = optionalLiteralSetConverter<CompareVote>(['a', 'b', 'tie', 'both-bad']);

export interface LyraComparePanelEventMap {
  'lr-vote-request': CustomEvent<{ choice: CompareVote; itemId: string }>;
  'lr-vote-change': CustomEvent<{ vote: CompareVote; itemId: string }>;
}

/**
 * `<lr-compare-panel>` — side-by-side A/B output comparison with a winner
 * vote (LMSYS-arena / LangSmith-pairwise style): two slotted panes, a vote
 * bar, synchronized reading.
 * A host may commit `itemId` and its controlled `vote` in either assignment order. Changing only
 * `itemId` clears the prior vote; an explicit vote in the same update is preserved.
 * `allowedVotes` is a clone-owned, bounded readonly snapshot; create and reassign a new array
 * after changing the permitted choices.
 *
 * @customElement lr-compare-panel
 * @slot a - The first output (any content — a chat message, markdown, a viewer).
 * @slot b - The second output.
 * @slot prompt - Optional shared-input header above both panes.
 * @event lr-vote-request - `detail: { choice, itemId }`. Cancelable; preventing it preserves the prior vote.
 *   Pressing the button of the vote already held emits nothing and announces nothing.
 * @event lr-vote-change - `detail: { vote, itemId }`. Fired after an accepted user vote is committed
 *   to `vote`; not fired for a vetoed request, a listener-written vote, or host assignments.
 * @csspart base - The outer wrapper.
 * @csspart prompt - The optional prompt header, hidden when the `prompt` slot is empty.
 * @csspart panes - The row (or, under 640px, column) wrapping both panes. Stacked panes size to
 *   their content up to the configured maximum height.
 * @csspart pane-a - The first pane's labeled scroll region.
 * @csspart pane-b - The second pane's labeled scroll region.
 * @csspart pane-header - A pane's visible heading.
 * @csspart vote-bar - The `role="group"` row of vote buttons.
 * @csspart vote-button - One vote button.
 * @csspart live-region - The internal vote-announcement live region.
 * @cssprop [--lr-compare-panel-max-height=var(--lr-size-24rem)] - Cap on how tall each pane's
 *   scroll region grows before it scrolls internally.
 * @cssprop [--lr-compare-panel-selected-bg=var(--lr-color-brand-quiet)] - Selected vote
 *   button background.
 * @cssprop [--lr-compare-panel-selected-border-color=var(--lr-color-brand)] - Selected vote
 *   button border color.
 * @cssprop [--lr-compare-panel-selected-color=var(--lr-color-brand)] - Selected vote button text
 *   color.
 * @cssprop [--lr-compare-panel-selected-font-weight=var(--lr-font-weight-semibold)] - Selected
 *   vote button font weight.
 * @status stable
 * @since 4.0.0
 */
export class LyraComparePanel extends LyraElement<LyraComparePanelEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    comparePanel: LYRA_DEFAULT_comparePanel,
    compareResponseA: LYRA_DEFAULT_compareResponseA,
    compareResponseB: LYRA_DEFAULT_compareResponseB,
    compareVoteBetter: LYRA_DEFAULT_compareVoteBetter,
    compareVoteBothBad: LYRA_DEFAULT_compareVoteBothBad,
    compareVoteLabel: LYRA_DEFAULT_compareVoteLabel,
    compareVoteRecorded: LYRA_DEFAULT_compareVoteRecorded,
    compareVoteTie: LYRA_DEFAULT_compareVoteTie,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  constructor() {
    super();
    repairControlFocusOnUpdate(this, (control) => {
      const votes = [...this.renderRoot.querySelectorAll<HTMLElement>('button')];
      return [
        // The next pair keeps the place of the reader among the choices.
        votes.find((vote) => vote.dataset['vote'] === control.dataset['vote']),
        ...votes,
        this.renderRoot.querySelector<HTMLElement>('[part="base"]'),
      ];
    }, { siblings: false });
    trackScrollRegions(this, () => [
      this.paneAEl ? { el: this.paneAEl, role: false } : null,
      this.paneBEl ? { el: this.paneBEl, role: false } : null,
    ]);
  }

  private emitVoteRequest(detail: LyraComparePanelEventMap['lr-vote-request']['detail']): CustomEvent {
    const request = this.emit('lr-vote-request', Object.freeze(detail), { cancelable: true });
    return request;
  }
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['allowedVotes']);

  static override styles = [LyraElement.styles, styles];

  static override properties = {
    labelA: { attribute: 'label-a', noAccessor: true },
    labelB: { attribute: 'label-b', noAccessor: true },
    vote: { reflect: true, noAccessor: true, converter: COMPARE_VOTE },
    itemId: { attribute: 'item-id', noAccessor: true },
    syncScroll: { type: Boolean, attribute: 'sync-scroll', noAccessor: true },
    disabled: { type: Boolean, reflect: true, noAccessor: true },
  };

  private readonly announcements = new AnnouncementSinkController(this);
  private readonly slotPresence = new SlotPresenceController(this);

  @query('[part="pane-a"]') private paneAEl?: HTMLElement;
  @query('[part="pane-b"]') private paneBEl?: HTMLElement;
  @query(tag('live-region')) private liveRegion?: LyraLiveRegion;

  private _labelA = '';
  private _labelB = '';
  private _vote: CompareVote | null = null;
  private _itemId = '';
  private _syncScroll = false;
  private _disabled = false;
  private pendingScrollReset = false;
  private suppressSync = false;
  private readonly syncFrame = new OwnedFrame(this);
  private voteAssignedInCommit = false;

  /** Label naming the first (`a`) pane. */
  get labelA(): string {
    return this._labelA;
  }
  set labelA(next: string) {
    const old = this._labelA;
    this._labelA = next ?? '';
    this.requestUpdate('labelA', old);
  }

  /** Label naming the second (`b`) pane. */
  get labelB(): string {
    return this._labelB;
  }
  set labelB(next: string) {
    const old = this._labelB;
    this._labelB = next ?? '';
    this.requestUpdate('labelB', old);
  }

  /** The selected vote, or `null` when none is chosen. Reflects to the `vote` attribute. */
  get vote(): CompareVote | null {
    return this._vote;
  }
  private voteWriteVersion = 0;
  set vote(next: CompareVote | null) {
    const version = ++this.voteWriteVersion;
    this.voteAssignedInCommit = true;
    const old = this._vote;
    this._vote = COMPARE_VOTE.normalizeReflected(this, 'vote', next) ?? null;
    this.requestUpdate('vote', old);
    queueMicrotask(() => {
      if (this.voteWriteVersion === version && !this.isUpdatePending) this.voteAssignedInCommit = false;
    });
  }

  /** Identifier of the item under comparison. Changing it resets both panes to the top. */
  get itemId(): string {
    return this._itemId;
  }
  set itemId(next: string) {
    const old = this._itemId;
    this._itemId = next ?? '';
    if (old !== this._itemId) {
      this.pendingScrollReset = true;
    }
    this.requestUpdate('itemId', old);
  }

  /** Clone-owned vote choices shown in the canonical `a`, `b`, `tie`, `both-bad` order.
   *  JS-only so the positive choice list stays typed instead of relying on a
   *  lossy comma-separated attribute representation. Reassign a new array after changes. */
  @property({ attribute: false }) allowedVotes: readonly CompareVote[] = ['a', 'b', 'tie', 'both-bad'];

  /** Keeps the two panes scrolled to the same position. */
  get syncScroll(): boolean {
    return this._syncScroll;
  }
  set syncScroll(next: boolean) {
    const old = this._syncScroll;
    this._syncScroll = Boolean(next);
    this.requestUpdate('syncScroll', old);
  }

  /** Disables voting. Reflects to the `disabled` attribute. */
  get disabled(): boolean {
    return this._disabled;
  }
  set disabled(next: boolean) {
    const old = this._disabled;
    this._disabled = Boolean(next);
    this.requestUpdate('disabled', old);
  }

  override disconnectedCallback(): void {
    this.resetScrollSyncFrame();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
    this.resetScrollSyncFrame();
  }

  private resetScrollSyncFrame(): void {
    this.syncFrame.cancel();
    this.suppressSync = false;
  }

  private voteDispatching = false;
  private castVote(choice: CompareVote, itemId: string): void {
    // A vote belongs to the pair on screen, not to one assigned since the last render.
    if (this.voteDispatching || itemId !== this.itemId) return;
    this.voteDispatching = true;
    try {
      if (this.disabled || choice === this.vote || !Array.isArray(this.allowedVotes) || !this.allowedVotes.includes(choice)) return;
      const voteVersion = this.voteWriteVersion;
      const labelAText = normalizeLabel(this.labelA) ?? this.localize('compareResponseA');
      const labelBText = normalizeLabel(this.labelB) ?? this.localize('compareResponseB');
      const label =
        choice === 'a'
          ? labelAText
          : choice === 'b'
            ? labelBText
            : choice === 'tie'
              ? this.localize('compareVoteTie')
              : this.localize('compareVoteBothBad');
      const event = this.emitVoteRequest({ choice, itemId });
      if (
        event.defaultPrevented ||
        this.disabled ||
        !Array.isArray(this.allowedVotes) ||
        !this.allowedVotes.includes(choice)
      ) return;
      if (this.itemId === itemId && this.voteWriteVersion !== voteVersion) return;
      // A listener can advance to a new pair during dispatch. Keep its vote state intact.
      if (this.itemId === itemId) {
        this.vote = choice;
        // The recorded vote answers this pair. A listener that moves on to the next one starts it empty.
        this.voteAssignedInCommit = false;
        this.emit('lr-vote-change', Object.freeze({ vote: choice, itemId }));
      }
      announceVia(this.liveRegion, this.announcements, this.localize('compareVoteRecorded', undefined, { label }));
    } finally {
      this.voteDispatching = false;
    }
  }

  private voteButton(choice: CompareVote, label: string): TemplateResult | typeof nothing {
    if (!Array.isArray(this.allowedVotes) || !this.allowedVotes.includes(choice)) return nothing;
    const { itemId } = this;
    return html`<button
      part="vote-button"
      type="button"
      data-vote=${choice}
      ?disabled=${this.disabled}
      aria-pressed=${this.vote === choice ? 'true' : 'false'}
      ?data-selected=${this.vote === choice}
      @click=${() => this.castVote(choice, itemId)}
    >
      ${label}
    </button>`;
  }

  private readonly onPaneAScroll = (): void => this.syncPaneScroll('a');
  private readonly onPaneBScroll = (): void => this.syncPaneScroll('b');

  private syncPaneScroll(source: 'a' | 'b'): void {
    if (!this.syncScroll || this.suppressSync) return;
    // Only a rendered pane scrolls, and both panes render together.
    const from = (source === 'a' ? this.paneAEl : this.paneBEl)!;
    const to = (source === 'a' ? this.paneBEl : this.paneAEl)!;
    const fromMax = from.scrollHeight - from.clientHeight;
    const toMax = to.scrollHeight - to.clientHeight;
    if (fromMax <= 0) return;
    if (!this.isConnected || !this.ownerDocument.defaultView) return;
    const fraction = from.scrollTop / fromMax;
    const position = fraction * toMax;
    // A rounded native scroll event can arrive after frame suppression ends. Avoid feeding
    // its subpixel difference back into the other pane and drifting on every subsequent frame.
    if (Math.abs(to.scrollTop - position) <= 1) return;
    this.suppressSync = true;
    to.scrollTop = position;
    this.syncFrame.schedule(() => {
      this.suppressSync = false;
    });
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('itemId') && !this.voteAssignedInCommit) this.vote = null;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.voteAssignedInCommit = false;
    if (changed.has('syncScroll') && !this.syncScroll) this.resetScrollSyncFrame();
    if (this.pendingScrollReset) {
      this.pendingScrollReset = false;
      if (this.paneAEl) this.paneAEl.scrollTop = 0;
      if (this.paneBEl) this.paneBEl.scrollTop = 0;
    }
  }

  override render(): TemplateResult {
    const labelAText = normalizeLabel(this.labelA) ?? this.localize('compareResponseA');
    const labelBText = normalizeLabel(this.labelB) ?? this.localize('compareResponseB');
    return html`
      <div
        part="base" tabindex="-1"
        role=${overallSemanticRole(this, 'group') ?? nothing}
        aria-label=${overallSemanticLabel(this, this.localize('comparePanel')) ?? nothing}
      >
        <div part="prompt" ?hidden=${!this.slotPresence.has('prompt')}>
          <slot name="prompt"></slot>
        </div>
        <div part="panes">
          <div part="pane-a" role="region" aria-label=${labelAText} @scroll=${this.onPaneAScroll}>
            <div part="pane-header">${labelAText}</div>
            <slot name="a"></slot>
          </div>
          <div part="pane-b" role="region" aria-label=${labelBText} @scroll=${this.onPaneBScroll}>
            <div part="pane-header">${labelBText}</div>
            <slot name="b"></slot>
          </div>
        </div>
        <div part="vote-bar" role="group" aria-label=${this.localize('compareVoteLabel')} @keydown=${preventHeldPress}>
          ${keyed(this.itemId, html`${this.voteButton('a', this.localize('compareVoteBetter', undefined, { label: labelAText }))}
          ${this.voteButton('b', this.localize('compareVoteBetter', undefined, { label: labelBText }))}
          ${this.voteButton('tie', this.localize('compareVoteTie'))}
          ${this.voteButton('both-bad', this.localize('compareVoteBothBad'))}`)}
        </div>
      </div>
      <lr-live-region part="live-region" mode="polite"></lr-live-region>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-compare-panel': LyraComparePanel;
  }
}
