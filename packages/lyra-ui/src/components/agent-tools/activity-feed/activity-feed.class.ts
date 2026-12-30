import { LazyPartFailures, renderLoadError } from '../../../internal/lazy-part-failures.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { tag } from '../../../internal/prefix.js';
import { awaitLazyChildren, loadLazyChildren } from '../../../internal/lazy-children.js';
import { FollowTailController } from '../../../internal/follow-tail-controller.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { collectionSupport, inputLimitCounts, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { renderInputLimit } from '../../../internal/input-limit-notice.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, query } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { repeat } from 'lit/directives/repeat.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { frameConverter, requiredSizeConverter, type LyraFrame, type LyraSize } from '../../../internal/variants.js';
import type { LyraTranscriptMode } from '../../../internal/shared-unions.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { LYRA_CONTEXT_UPDATE } from '../../../internal/context-update.js';
import {
  acquireResolvedAriaRelationship,
  type ResolvedAriaRelationshipLease,
} from '../../../internal/aria-controls.js';
import { composedParentElement } from '../../../internal/active-element.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  repairComposedFocus,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { chevronIcon } from '../../../internal/icons.js';
import { getPlainDateTimeFormat, getNumberFormat } from '../../../internal/intl-cache.js';
import { finiteCount } from '../../../internal/numbers.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import type { LyraLiveRegion } from '../../utility/live-region/live-region.class.js';
import { announceVia } from '../../../internal/live-region-announcement.js';
import type { LyraVirtualList, LyraVirtualListRange } from '../../layout/virtual-list/virtual-list.class.js';
import { isActivityDisclosure, renderActivityEntry, type ActivityEntry, type ActivityEntryView } from './activity-entry.js';
import { styles } from './activity-feed.styles.js';
import {
  literalSetConverter,
  trueDefaultBooleanConverter,
  blankNumberConverter,
  optionalStringConverter,
} from '../../../internal/converters.js';
import { callerFormattedText } from '../../../internal/caller-format.js';
import { isDateObject } from '../../../internal/dom-guards.js';
import { resolveDateSource } from '../../../internal/locale-date.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_activityFeedCompletedSteps, LYRA_DEFAULT_activityFeedInputLimit, LYRA_DEFAULT_activityFeedLabel } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_details, LYRA_DEFAULT_durationMilliseconds, LYRA_DEFAULT_durationSeconds, LYRA_DEFAULT_knowledgeBaseAdminInputLimit, LYRA_DEFAULT_statusDenied, LYRA_DEFAULT_statusError, LYRA_DEFAULT_statusIncomplete, LYRA_DEFAULT_statusPending, LYRA_DEFAULT_statusRunning, LYRA_DEFAULT_statusSuccess } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { ActivityEntry, ActivityEntryKind } from './activity-entry.js';

/** Whether the feed is streaming a run live or replaying a finished one -- the library's shared
 *  transcript-mode vocabulary, identical to `<lr-thinking-panel>`'s `ThinkingPanelMode`. */
export type ActivityFeedMode = LyraTranscriptMode;

const ACTIVITY_FEED_MODE = literalSetConverter<ActivityFeedMode>(['live', 'post-hoc'], 'live');

export interface ActivityFeedToggleDetail {
  expanded: boolean;
}

export interface ActivityFeedFollowChangeDetail {
  following: boolean;
}

export interface ActivityFeedEntryToggleDetail {
  id: string;
  expanded: boolean;
}

export interface LyraActivityFeedEventMap {
  'lr-entry-toggle': CustomEvent<ActivityFeedEntryToggleDetail>;
  'lr-toggle-request': CustomEvent<ActivityFeedToggleDetail>;
  'lr-toggle': CustomEvent<ActivityFeedToggleDetail>;
  'lr-follow-change': CustomEvent<ActivityFeedFollowChangeDetail>;
}

const ACTIVITY_TIME_FORMAT_OPTIONS: Intl.DateTimeFormatOptions = Object.freeze({
  hour: 'numeric',
  minute: '2-digit',
});

function isNonBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * `<lr-activity-feed>` — an append-only streaming log of granular agent actions ("Searching the
 * web…", "Read src/index.ts"), collapsing to a localized "Completed N steps" summary once the run
 * is over. Entries stay in the order they were added; to change one, such as its `status`, assign a
 * new list with a new object for it (a list of steps that all change in place belongs to
 * `<lr-task-list>` instead). Implements the shared follow (stick-to-bottom) contract: `follow`
 * is a component-managed, host-assignable property, released on user scroll-up and re-engaged at
 * the bottom. `lr-follow-change` reports user-driven transitions only; direct host assignments are
 * controlled input and never echo an event. Above
 * `virtualizeAt` entries, the body renders through an internal `<lr-virtual-list>`
 * instead of a plain keyed list — same list semantics either way, keyed by `id`. Empty/blank ids
 * are omitted and duplicates normalize before counts, follow calculations, and rendering; the
 * first occurrence wins.
 *
 * Each entry's `text` renders as plain text by default; a host needing richer per-entry content
 * (rendered markdown, a trailing tool-call chip list, etc.) sets `renderText` to replace the
 * default text inside the stable `entry-text` styling wrapper, identically whether or not the feed
 * is currently virtualized. An entry's optional `data` is an opaque caller payload -- never read
 * or rendered by this component -- carried through by reference (never deep-cloned) and handed
 * back to `renderText`, so a host needing the original source record behind a rendered line does
 * not have to re-derive it by re-scanning its own source array on every render.
 *
 * An entry with `detail` or `children` is a disclosure: one line that opens in place. Its body is
 * created when it first opens and then kept; children form a nested list. `expandedEntryIds` holds
 * the open entries, and `lr-entry-toggle` reports a change made by the user.
 *
 * `size="s"` tightens the header and entry-row padding for dense transcript rows. `frame="plain"`
 * removes the outside card chrome when a containing message or panel already supplies it; the
 * header/body divider remains, so the disclosure keeps its internal structure -- the same two-knob
 * convention `<lr-thinking-panel>` and `<lr-confirm-bar>` already establish. The card's own paint
 * is retunable without a `::part(base)` override through `--lr-activity-feed-bg`,
 * `--lr-activity-feed-border-color` and `--lr-activity-feed-radius`; each is an inline `var()`
 * fallback at its point of use, so an unset feed renders with its built-in styling and any of the three can
 * be set on the feed or on an ancestor transcript.
 *
 * Focus is repaired, not merely dropped, when the currently focused control disappears from under
 * it: collapsing (`expanded` becoming `false`) moves focus already inside the body to
 * `[part="header"]` before the body is hidden, and an `entries` update that removes the specific
 * row holding focus does the same once that update (and, while virtualized, the internal
 * `<lr-virtual-list>`'s own follow-up render) has settled. Neither case fires when focus is
 * elsewhere -- appending a live entry never steals focus from an unrelated, still-present control.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * @customElement lr-activity-feed
 * @event lr-toggle-request - Cancelable proposal before a header activation changes the body.
 *   `detail: { expanded }` is the requested state.
 * @event lr-toggle - The header was activated, expanding or collapsing the body. `detail: {
 *   expanded }`.
 * @event lr-follow-change - A user scroll released or re-engaged `follow`. `detail: {
 *   following }`. Direct property/attribute assignments never echo an event.
 * @event lr-entry-toggle - The user opened or closed an entry; `expandedEntryIds` already holds the
 *   new state. `detail: { id, expanded }`. Not emitted for programmatic writes.
 * @cssprop [--lr-activity-feed-header-hover-bg] - Hover fill of the header.
 * @cssprop [--lr-activity-feed-header-active-bg] - Pressed fill of the header.
 * @csspart limit - Notice of input entries or expanded entry ids omitted by retention limits.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart base - The outer container.
 * @csspart header - The clickable header (`<button>`).
 * @csspart status-dot - The decorative mode indicator dot; pulses while `mode="live"`.
 * @csspart label - The header's title text — `label`, or its localized default when `label` is
 *   omitted.
 * @csspart summary - The header's one-line ticker (`live`) or completed-count summary
 *   (`post-hoc`).
 * @csspart toggle - The chevron indicator inside the header.
 * @csspart body - The scrollable region containing the entries (or the internal virtual-list).
 *   While the plain list overflows its capped height it is a tab stop so a keyboard user can
 *   scroll it; a short list adds none, and the virtual list owns its own keyboard target.
 * @csspart entry - One entry row; carries `data-variant`.
 * @csspart entry-disclosure - An entry with `detail` or `children` (also carries `entry`).
 * @csspart entry-header - The button of a disclosure entry.
 * @csspart entry-toggle - The chevron of a disclosure entry.
 * @csspart entry-toggle-expanded - The chevron while the entry is open (also carries `entry-toggle`).
 * @csspart entry-body - What a disclosure entry opens; created on first opening.
 * @csspart entry-detail - The wrapper around `detail` or the `renderDetail` output.
 * @csspart entry-detail-text - The plain `detail` text (also carries `entry-detail`).
 * @csspart entry-children - The nested list of `children`.
 * @csspart entry-status - The status glyph, only with a valid `status`.
 * @csspart entry-status-running - The glyph of a running entry (also carries `entry-status`).
 * @csspart entry-status-success - The glyph of a successful entry (also carries `entry-status`).
 * @csspart entry-status-error - The glyph of a failed entry (also carries `entry-status`).
 * @csspart entry-status-denied - The glyph of a denied entry (also carries `entry-status`).
 * @csspart entry-status-text - The text of the status, visible only for `incomplete`.
 * @csspart entry-duration - The formatted `durationMs`.
 * @csspart entry-icon - The literal `icon` hint, the glyph of `kind`, or a variant dot.
 * @csspart variant-dot - The variant dot rendered inside `entry-icon` when the entry sets no
 *   literal `icon`. Its own named part rather than an internal class, so it stays styleable in both
 *   the plain and virtualized rendering paths and reachable from a consumer's `::part()`. Also
 *   carries a variant-specific name, since `::part()` cannot be qualified by `[data-variant]`.
 * @csspart variant-dot-neutral - An entry with no `variant`'s dot (also carries `variant-dot`).
 * @csspart variant-dot-brand - A `brand`-variant entry's dot (also carries `variant-dot`).
 * @csspart variant-dot-success - A `success`-variant entry's dot (also carries `variant-dot`).
 * @csspart variant-dot-warning - A `warning`-variant entry's dot (also carries `variant-dot`).
 * @csspart variant-dot-danger - A `danger`-variant entry's dot (also carries `variant-dot`).
 * @csspart entry-text - The entry's text styling wrapper. `renderText`, when set, supplies rich
 *   content inside this stable part instead of replacing the part itself.
 * @csspart entry-timestamp - The formatted timestamp, only rendered while `with-timestamps` and a
 *   valid `timestamp` is set.
 * @cssprop [--lr-activity-feed-max-height=16rem] - Cap on how tall the expanded body grows
 *   before it scrolls internally (non-virtualized mode); also sizes the internal virtual-list.
 * @cssprop [--lr-activity-feed-live-status-color=var(--lr-color-brand)] - Background color of
 *   `status-dot` while `mode="live"`.
 * @cssprop [--lr-activity-feed-compact-header-padding=var(--lr-space-2xs) var(--lr-space-s)] -
 *   `[part="header"]` padding while `size` is `s` or smaller.
 * @cssprop [--lr-activity-feed-compact-header-gap=var(--lr-space-2xs)] - Gap between the header
 *   toggle, status dot, label, and summary while `size` is `s` or smaller.
 * @cssprop [--lr-activity-feed-compact-entry-padding=var(--lr-space-2xs) var(--lr-space-s)] -
 *   `[part="entry"]` padding while `size` is `s` or smaller.
 * @cssprop [--lr-activity-feed-compact-entry-gap=var(--lr-space-2xs)] - Gap between an entry's
 *   icon/dot and its label/timestamp while `size` is `s` or smaller.
 * @cssprop [--lr-activity-feed-entry-text-link-color=var(--lr-color-brand)] - Colour of an anchor
 *   returned from `renderText`. Such an anchor renders inside this component's shadow root (or
 *   the internal `<lr-virtual-list>`'s, once virtualized), so page CSS cannot reach it and
 *   `::part()` cannot select past the first compound selector to reach it either; without this
 *   hook it computes to the UA default link blue. For the browser's own link colors, set
 *   `color: revert` on the anchor itself.
 * @cssprop [--lr-activity-feed-bg=var(--lr-color-surface)] - Fill of the outer card
 *   (`[part="base"]`) while `frame="card"`. `frame="plain"` still removes the fill entirely.
 * @cssprop [--lr-activity-feed-border-color=var(--lr-color-border-subtle)] - Colour of the outer card's
 *   border and of the header/body divider, which `frame="plain"` keeps.
 * @cssprop [--lr-activity-feed-radius=var(--lr-radius)] - Corner radius of the outer card.
 *   `frame="plain"` still squares the corners.
 * @status stable
 * @since 4.0.0
 */
export class LyraActivityFeed extends LyraElement<LyraActivityFeedEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    activityFeedCompletedSteps: LYRA_DEFAULT_activityFeedCompletedSteps,
    activityFeedInputLimit: LYRA_DEFAULT_activityFeedInputLimit,
    activityFeedLabel: LYRA_DEFAULT_activityFeedLabel,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    details: LYRA_DEFAULT_details,
    durationMilliseconds: LYRA_DEFAULT_durationMilliseconds,
    durationSeconds: LYRA_DEFAULT_durationSeconds,
    knowledgeBaseAdminInputLimit: LYRA_DEFAULT_knowledgeBaseAdminInputLimit,
    statusDenied: LYRA_DEFAULT_statusDenied,
    statusError: LYRA_DEFAULT_statusError,
    statusIncomplete: LYRA_DEFAULT_statusIncomplete,
    statusPending: LYRA_DEFAULT_statusPending,
    statusRunning: LYRA_DEFAULT_statusRunning,
    statusSuccess: LYRA_DEFAULT_statusSuccess,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['entries', 'expandedEntryIds']);
  protected static readonly appendOrderedCollectionProperties = Object.freeze(['entries']);
  /** Entries may carry opaque caller `data`. Keep each admitted entry's identity only, rather
   *  than deep-cloning unknown data -- the same policy `<lr-prompt-queue>`'s `items` uses for its
   *  own opaque `metadata` field. */
  protected static override readonly identityCollectionProperties = Object.freeze(['entries']);

  static override styles = [LyraElement.styles, srOnly, styles];

  /** Append-only: stable ids, new entries at the end. The newest 10,000 caller-owned entry
   *  identities are retained; a localized limit notice discloses omitted history. Give a changed entry a new object with the same id.
   *  Empty/blank ids are omitted and duplicates normalize first-wins before summary,
   *  virtualization, and rendering. Assign a new array to update: mutating an array and assigning it again does not. */
  @property({ attribute: false }) entries: readonly ActivityEntry[] = [];

  /** `'live'` follows the tail (per `follow`) and pulses; `'post-hoc'` shows the completed-count
   *  summary and never scrolls. */
  @property({ reflect: true, converter: ACTIVITY_FEED_MODE })
  mode: ActivityFeedMode = 'live';

  /** Component-managed, host-assignable stick-to-bottom flag — released on user scroll-up,
   *  re-engaged at the bottom. Only drives scrolling in `'live'` mode. */
  @property({
    type: Boolean,
    reflect: true,
    converter: trueDefaultBooleanConverter,
  })
  follow = true;

  private readonly expandedWrites = new VetoWriteGuard();
  /** Body visibility. Never self-mutated on `mode` changes — a host wanting the finished feed
   *  collapsed sets `mode="post-hoc"` and `expanded=false` together. */
  @property({ type: Boolean, reflect: true }) expanded = false;

  /** Optional header-text override. Omission localizes `activityFeedLabel`; any supplied string,
   *  including `'Activity'` or `''`, is rendered verbatim. The semantic list uses an authored host
   *  `aria-label` when present (including an explicit empty value), otherwise its localized
   *  `activityFeedLabel` fallback, while this remains the visible header text. */
  @property({ converter: optionalStringConverter }) label?: string;

  /**
   * Density on the shared size scale. `s` (and the smaller `xs`/`2xs`) tightens the header and
   * entry-row padding and gap for dense transcript contexts; `m` (the default) and larger keep the
   * regular density. This changes density only; the outer border and surface remain, so use
   * `frame="plain"` to remove card chrome.
   * @default 'm'
   */
  @property({ reflect: true, converter: requiredSizeConverter })
  size: LyraSize = 'm';

  /** Visual chrome, in the library's shared container-frame vocabulary. `'card'` (the default)
   *  keeps the bordered, filled outer container. `'plain'` removes that outer border, background,
   *  and corner radius so a feed nested inside existing message chrome does not double it. Plain
   *  preserves the header/body divider and whichever regular or dense padding applies.
   *  @default 'card' */
  @property({ reflect: true, converter: frameConverter })
  frame: LyraFrame = 'card';

  /** Trailing `<time datetime>` per entry, default `hour:minute` in `effectiveLocale`. */
  @property({ type: Boolean, attribute: 'with-timestamps' }) withTimestamps = false;

  /** Overrides the default `hour:minute` rendering of every entry's `timestamp`.
   * A formatter that throws, or returns `null`/`undefined`, falls back to the default. */
  @property({ attribute: false }) formatTimestamp?: (date: Date) => string;

  /** Overrides the default plain text inside every `[part="entry-text"]` wrapper with an arbitrary
   *  `TemplateResult` (e.g. rendered markdown, or markdown plus a trailing list of
   *  `<lr-tool-call-chip>`s). The stable wrapper remains available for styling in both rendering
   *  paths, since both render every entry through the same internal template. A returned anchor
   *  is given the `--lr-activity-feed-entry-text-link-color` hook (see below) since it otherwise
   *  renders inside a shadow root neither page CSS nor `::part()` can reach past the wrapper;
   *  other descendant markup stays reachable only by inheritance or an inline style. In a disclosure
   *  entry this content sits inside a button, so it must not be interactive there. */
  @property({ attribute: false }) renderText?: (entry: ActivityEntry) => TemplateResult;

  /** Replaces the plain `detail` text of an entry with rich content. Called when the entry first
   *  opens and on later updates. */
  @property({ attribute: false }) renderDetail?: (entry: ActivityEntry) => TemplateResult;

  /** Ids of the open disclosure entries, children included. A user toggle assigns a new list and then
   *  emits `lr-entry-toggle`; assign your own list to control it. */
  @property({ attribute: false }) expandedEntryIds: readonly string[] = [];

  private expandedEntries: ReadonlySet<string> = new Set();
  private readonly openedEntries = new Set<string>();

  /** Above this entry count, the body renders through an internal `<lr-virtual-list>`. */
  @property({ converter: blankNumberConverter(199), attribute: 'virtualize-at' }) virtualizeAt = 199;

  @query(tag('live-region')) private liveRegion?: LyraLiveRegion;
  @query(tag('virtual-list')) private virtualListEl?: LyraVirtualList;

  private readonly headerId = nextId('activity-feed-header');
  private readonly bodyId = nextId('activity-feed-body');

  /** Stable across renders on purpose -- a fresh closure here would defeat the internal
   *  `<lr-virtual-list>`'s row-offset cache (it treats a `keyFunction` identity change the
   *  same as an `items` change) on every unrelated re-render. */
  private readonly activityEntryKey = (item: unknown): string => (item as ActivityEntry).id;

  /** `true` until the first completed update -- gates the mode-transition announcement so
   *  mounting in a non-default mode never announces historical state. */
  private isMounting = true;

  private readonly tail = new FollowTailController(this, {
    scroller: () => this.renderRoot.querySelector<HTMLElement>('[part="body"]'),
    shouldFollow: () => this.shouldFollowLiveTail && !this.isVirtualized,
  });
  private readonly virtualRelease = new OwnedFrame(this);
  private anchoringVirtualTail = false;
  private followUpdatedFromScroll = false;
  private ownerRealmGeneration = 0;
  private virtualAnchorRequest = 0;
  private externalLabelledByLease?: ResolvedAriaRelationshipLease;
  private externalDescribedByLease?: ResolvedAriaRelationshipLease;
  private syncedRelationshipTarget: HTMLElement | null = null;
  private syncedVirtualList: LyraVirtualList | null = null;
  private relationshipSyncRequest = 0;
  private normalizedSource?: readonly ActivityEntry[];
  private normalizedList: readonly ActivityEntry[] = [];
  private normalizedSeen?: Set<string>;
  private normalizedAllClean = false;
  /** Captured in `willUpdate()` before an `entries` change re-renders, settled in `updated()`
   *  once it's clear whether the specific row that held focus actually disappeared. The snapshot
   *  already records that row as its `activeElement`, so no parallel node field is kept. */
  private pendingEntryFocusRepair?: ComposedFocusRepairSnapshot;
  /** The entry around the captured focus, then its parent. */
  private pendingEntryFocusIds: readonly string[] = [];
  private entryFocusRepairRequest = 0;

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) {
      this.syncListRelationships();
      this.scheduleListRelationshipSync();
    }
    if (this.hasUpdated && this.shouldFollowLiveTail) this.scrollToLatest();
  }

  override disconnectedCallback(): void {
    this.releaseListRelationships();
    this.resetOwnerRealmWork();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.releaseListRelationships();
    this.resetOwnerRealmWork();
    if (this.isConnected && this.hasUpdated) {
      this.syncListRelationships();
      this.scheduleListRelationshipSync();
    }
    if (this.isConnected && this.shouldFollowLiveTail) this.scrollToLatest();
  }

  /** `virtualizeAt`, normalized to a finite non-negative integer (falling back to the
   *  property's own default of `199`) -- a raw `NaN` (e.g. an invalid `virtualize-at`
   *  attribute) would otherwise make `entries.length > virtualizeAt` always false,
   *  silently disabling virtualization instead of falling back to the default threshold. */
  private get effectiveVirtualizeAt(): number {
    return finiteCount(this.virtualizeAt, 199);
  }

  private get normalizedEntries(): readonly ActivityEntry[] {
    const source = this.entries;
    if (!Array.isArray(source)) {
      this.normalizedSource = undefined;
      this.normalizedList = [];
      this.normalizedSeen = undefined;
      this.normalizedAllClean = false;
      return this.normalizedList;
    }
    if (source === this.normalizedSource) return this.normalizedList;

    const prevSource = this.normalizedSource;
    const prevList = this.normalizedList;
    const prevSeen = this.normalizedSeen;
    if (
      prevSource &&
      prevSeen &&
      this.normalizedAllClean &&
      prevSource.length > 0 &&
      source.length > prevSource.length &&
      source[0] === prevSource[0] &&
      source[prevSource.length - 1] === prevSource[prevSource.length - 1]
    ) {
      let prefixMatches = true;
      try {
        for (let index = 0; index < prevSource.length; index += 1) {
          const item = source[index]!;
          if (item !== prevSource[index] || item.id !== prevList[index]!.id) {
            prefixMatches = false;
            break;
          }
        }
      } catch {
        prefixMatches = false;
      }
      if (prefixMatches) {
        const next = prevList.slice();
        let allClean = true;
        for (let index = prevSource.length; index < source.length; index += 1) {
          const item = source[index]!;
          let key: unknown;
          try {
            key = item.id;
          } catch {
            allClean = false;
            continue;
          }
          if (!isNonBlankString(key) || prevSeen.has(key)) {
            allClean = false;
            continue;
          }
          prevSeen.add(key);
          next.push(item);
        }
        this.normalizedSource = source;
        this.normalizedList = next;
        this.normalizedAllClean = allClean;
        return next;
      }
    }

    const projected: ActivityEntry[] = [];
    const seen = new Set<string>();
    let allClean = true;
    for (let index = 0; index < source.length; index += 1) {
      const item = source[index]!;
      let key: unknown;
      try {
        key = item.id;
      } catch {
        allClean = false;
        continue;
      }
      if (!isNonBlankString(key) || seen.has(key)) {
        allClean = false;
        continue;
      }
      seen.add(key);
      projected.push(item);
    }
    this.normalizedSource = source;
    this.normalizedList = projected;
    this.normalizedSeen = seen;
    this.normalizedAllClean = allClean;
    return projected;
  }

  private get isVirtualized(): boolean {
    return this.normalizedEntries.length > this.effectiveVirtualizeAt;
  }

  private get shouldFollowLiveTail(): boolean {
    return this.expanded && this.mode === 'live' && this.follow;
  }

  private resetOwnerRealmWork(): void {
    this.ownerRealmGeneration += 1;
    this.virtualAnchorRequest += 1;
    this.relationshipSyncRequest += 1;
    this.entryFocusRepairRequest += 1;
    this.pendingEntryFocusRepair = undefined;
    this.tail.cancel();
    this.virtualRelease.cancel();
    this.anchoringVirtualTail = false;
    this.followUpdatedFromScroll = false;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const explicitUnfollow = changed.has('follow') && !this.follow && !this.followUpdatedFromScroll;
    if ((changed.has('expanded') || changed.has('mode')) && this.expanded && this.mode === 'live' && !explicitUnfollow) {
      // Resetting to "anchored" on expand/live-transition, in willUpdate (not updated) so this
      // stays part of the SAME update pass rather than scheduling a second one -- identical
      // willUpdate/updated split rationale to lr-generation-metrics's elapsedMs computation.
      this.follow = true;
    }
    if (changed.has('expandedEntryIds')) this.syncExpandedEntries();
    if (changed.has('entries')) {
      // A new entry may reuse the id of a closed one, whose body must not appear in it.
      for (const id of this.openedEntries) if (!this.expandedEntries.has(id)) this.openedEntries.delete(id);
    }
    if (changed.has('expanded') && changed.get('expanded') === true && !this.expanded) {
      this.repairFocusOnCollapse();
    }
    if (
      changed.has('entries') ||
      changed.has('renderText') ||
      changed.has('renderDetail') ||
      changed.has('virtualizeAt') ||
      this.explicitRowRefresh
    ) {
      this.captureEntryFocusRepair();
    }
  }

  private explicitRowRefresh = false;
  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === 'expanded') markVetoGuardWrite(this.expandedWrites);
    if (args[0] === undefined) this.explicitRowRefresh = true;
    super.requestUpdate(...args);
  }

  private readonly loadAnnouncements = new AnnouncementSinkController(this);
  private readonly lazyParts = new LazyPartFailures(this, () => this.loadAnnouncements, () => this.localize('agentQuestionFormLoadFailed'));

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    void this.lazyParts.children('activity-feed');
    const explicitRefresh = this.explicitRowRefresh;
    this.explicitRowRefresh = false;
    if (
      explicitRefresh ||
      changed.has('withTimestamps') ||
      changed.has('formatTimestamp') ||
      changed.has('renderText') ||
      changed.has('renderDetail') ||
      changed.has('expandedEntryIds') ||
      changed.has('locale') ||
      changed.has('strings') ||
      changed.has(LYRA_CONTEXT_UPDATE)
    ) {
      this.virtualListEl?.requestUpdate?.();
    }
    this.syncListRelationships();
    this.scheduleListRelationshipSync();
    const wasMounting = this.isMounting;
    this.isMounting = false;
    const inputNotice = this.inputLimitMessage();
    if (!wasMounting && inputNotice && inputNotice !== this.lastInputNotice) announceVia(this.liveRegion, this.loadAnnouncements, inputNotice);
    this.lastInputNotice = inputNotice;

    if (!wasMounting && changed.has('mode')) {
      const previousMode = changed.get('mode') as ActivityFeedMode | undefined;
      if (previousMode === 'live' && this.mode === 'post-hoc') {
        announceVia(this.liveRegion, this.loadAnnouncements, this.completedStepsSummary(this.normalizedEntries.length));
      }
    }

    const explicitUnfollow = changed.has('follow') && !this.follow && !this.followUpdatedFromScroll;
    this.followUpdatedFromScroll = false;
    const justAnchored = (changed.has('expanded') || changed.has('mode')) && this.expanded && this.mode === 'live' && !explicitUnfollow;
    const followingChangedRenderPath =
      changed.has('virtualizeAt') && this.expanded && this.mode === 'live' && this.follow;
    if (
      justAnchored ||
      followingChangedRenderPath ||
      (changed.has('entries') && this.expanded && this.mode === 'live' && this.follow)
    ) {
      this.scrollToLatest();
    }

    if (this.pendingEntryFocusRepair) {
      this.settleEntryFocusRepair();
    }
  }

  /** Focuses the header button. A connected call before the first render waits for the button. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.headerElement?.focus(options);
  }

  /** Removes focus from the header button. */
  override blur(): void {
    this.headerElement?.blur();
  }

  /** Activates the rendered header button through the cancelable toggle lifecycle. */
  override click(): void {
    if (deferClick(this)) return;
    const header = this.headerElement;
    if (header) header.click();
    else super.click();
  }

  /** The always-rendered header button, also used to repair focus. */
  private get headerElement(): HTMLButtonElement | null {
    return this.renderRoot?.querySelector<HTMLButtonElement>('button[part="header"]') ?? null;
  }

  /** Moves focus already inside the body to `[part="header"]` before the body becomes hidden --
   *  the shared helper's synchronous capture-then-apply, called from `willUpdate()`, the same
   *  shape `<lr-callout>`'s own collapse handling uses. The header renders regardless of
   *  `expanded`, so its focusability never depends on the render this `willUpdate()` is about to
   *  commit, and no async settle (or generation guard) is needed. A no-op when focus is
   *  elsewhere. */
  private repairFocusOnCollapse(): void {
    repairComposedFocus(this, () => this.headerElement);
  }

  /**
   * Captures a possible focus repair before an update that can replace row content. Unlike collapsing,
   * whether repair is actually needed depends on whether the *specific* row that held focus
   * survives the render -- appending a new live entry must never steal focus from an unrelated,
   * still-present control. `settleEntryFocusRepair()` (`updated()`) resolves that once the render
   * (and, while virtualized, the internal `<lr-virtual-list>`'s own follow-up render) has
   * committed, by checking whether the originally focused node is still connected.
   */
  private captureEntryFocusRepair(): void {
    this.pendingEntryFocusRepair = captureComposedFocusRepair(this, this.headerElement) ?? undefined;
    const ids: string[] = [];
    for (let node = this.pendingEntryFocusRepair?.activeElement ?? null; node && node !== this; node = composedParentElement(node)) {
      if (node.matches('[part~="entry-disclosure"]')) ids.push((node as HTMLElement).dataset['entryId']!);
    }
    this.pendingEntryFocusIds = ids;
  }

  private virtualListReady(list: LyraVirtualList): Promise<unknown> {
    return list.updateComplete
      ?? (loadLazyChildren('activity-feed', this.renderRoot) ?? Promise.resolve()).then(
        () => this.virtualListEl?.updateComplete,
      );
  }

  /** Settles a capture from `captureEntryFocusRepair()`. Guarded by `entryFocusRepairRequest` (a
   *  newer capture supersedes an older, still-pending one) and `ownerRealmGeneration` (a
   *  disconnect/adopt in between invalidates it) so a stale check can never steal focus that has
   *  since legitimately moved elsewhere. */
  private settleEntryFocusRepair(): void {
    const pending = this.pendingEntryFocusRepair!;
    this.pendingEntryFocusRepair = undefined;
    const entryIds = this.pendingEntryFocusIds;
    const request = ++this.entryFocusRepairRequest;
    const generation = this.ownerRealmGeneration;
    const settle = (): void => {
      if (
        request !== this.entryFocusRepairRequest ||
        generation !== this.ownerRealmGeneration ||
        !this.isConnected
      ) {
        return;
      }
      // Still connected: the render kept (or reordered) this row, so its focus is still valid.
      if (pending.activeElement.isConnected) return;
      // Looked up now: the render may have replaced the header nodes.
      applyComposedFocusRepair(pending, [
        ...entryIds.map((id) => this.rowRoot.querySelector<HTMLElement>(`[data-entry-id="${CSS.escape(id)}"] > [part="entry-header"]`)),
        this.headerElement,
      ]);
    };
    const list = this.virtualListEl;
    if (list) {
      void this.virtualListReady(list).then(settle);
    } else {
      settle();
    }
  }

  private scrollToLatest(): void {
    const ownerDocument = this.ownerDocument;
    const ownerWindow = ownerDocument.defaultView;
    if (!ownerWindow || !this.isConnected || !this.shouldFollowLiveTail) return;
    const generation = this.ownerRealmGeneration;
    if (this.isVirtualized) {
      this.tail.cancel();
      this.virtualRelease.cancel();
      this.anchoringVirtualTail = true;
      const request = ++this.virtualAnchorRequest;
      // Deferred to updateComplete: the internal virtual-list may not have re-rendered its own
      // windowed rows for the latest `entries` yet within this same synchronous pass.
      void this.updateComplete.then(() => {
        const list = this.virtualListEl;
        if (
          request !== this.virtualAnchorRequest ||
          generation !== this.ownerRealmGeneration ||
          this.ownerDocument !== ownerDocument ||
          !this.isConnected
        ) {
          return;
        }
        if (!list || typeof list.scrollToIndex !== 'function' || !this.isVirtualized || !this.shouldFollowLiveTail) {
          this.anchoringVirtualTail = false;
          return;
        }
        list.scrollToIndex(this.normalizedEntries.length - 1, {
          align: 'end',
          behavior: 'auto',
        });
        this.virtualRelease.schedule(() => {
          if (!this.isVirtualized || !this.shouldFollowLiveTail) {
            this.anchoringVirtualTail = false;
            return;
          }
          this.virtualRelease.schedule(() => { this.anchoringVirtualTail = false; });
        });
      });
      return;
    }
    this.virtualAnchorRequest += 1;
    this.virtualRelease.cancel();
    this.anchoringVirtualTail = false;
    this.tail.scheduleScrollToTail();
  }

  private completedStepsSummary(count: number): string {
    return this.localize('activityFeedCompletedSteps', undefined, {
      count: getNumberFormat(this.effectiveLocale).format(count),
      pluralCount: count,
    });
  }

  /** The element that owns the real list role in either rendering path. The virtual list's public
   *  scrollContainer is its internal `[part="base"]` list owner, not the composed custom-element
   *  host, so host IDREF relationships reach the semantic element without widening virtual-list's
   *  public API. */
  private get listSemanticOwner(): HTMLElement | null {
    if (!this.isVirtualized) {
      return this.renderRoot.querySelector<HTMLElement>('[part="body"][role="list"]');
    }
    return this.virtualListEl?.scrollContainer ?? null;
  }

  /** Projects both authored host IDREF relationships onto the current semantic list owner. */
  private syncListRelationships(): void {
    const target = this.isConnected ? this.listSemanticOwner : null;
    if (!target) {
      this.releaseListRelationships();
      return;
    }
    if (target === this.syncedRelationshipTarget && this.externalLabelledByLease && this.externalDescribedByLease) {
      return;
    }
    this.syncedRelationshipTarget = target;
    this.syncedVirtualList = this.isVirtualized ? (this.virtualListEl ?? null) : null;
    if (!this.externalLabelledByLease) {
      this.externalLabelledByLease = acquireResolvedAriaRelationship(this, target, 'aria-labelledby');
    } else {
      this.externalLabelledByLease.update(target);
    }
    if (!this.externalDescribedByLease) {
      this.externalDescribedByLease = acquireResolvedAriaRelationship(this, target, 'aria-describedby');
    } else {
      this.externalDescribedByLease.update(target);
    }
  }

  /** A parent update can finish before the composed virtual list creates its real list owner. */
  private scheduleListRelationshipSync(): void {
    const list = this.virtualListEl;
    if (!this.isVirtualized || !list || !this.isConnected) {
      this.relationshipSyncRequest += 1;
      return;
    }
    if (list === this.syncedVirtualList && this.syncedRelationshipTarget !== null && this.syncedRelationshipTarget === list.scrollContainer) {
      return;
    }
    const request = ++this.relationshipSyncRequest;
    const ownerDocument = this.ownerDocument;
    const generation = this.ownerRealmGeneration;
    void this.virtualListReady(list).then(() => {
      if (
        request !== this.relationshipSyncRequest ||
        generation !== this.ownerRealmGeneration ||
        this.ownerDocument !== ownerDocument ||
        !this.isConnected ||
        !this.isVirtualized ||
        this.virtualListEl !== list
      ) {
        return;
      }
      this.syncListRelationships();
    });
  }

  private releaseListRelationships(): void {
    this.externalLabelledByLease?.release();
    this.externalLabelledByLease = undefined;
    this.externalDescribedByLease?.release();
    this.externalDescribedByLease = undefined;
    this.syncedRelationshipTarget = null;
    this.syncedVirtualList = null;
  }

  private toggle = (): void => {
    if (!this.isConnected) return;
    const expanded = !this.expanded;
    const generation = this.ownerRealmGeneration;
    const mark = this.expandedWrites.open();
    if (this.emit('lr-toggle-request', { expanded }, { cancelable: true }).defaultPrevented) return;
    // A listener that wrote `expanded`, also with its current value, has answered the request.
    if (this.expandedWrites.touchedSince(mark)) return;
    if (this.ownerRealmGeneration !== generation || this.expanded === expanded) return;
    this.expanded = expanded;
    this.emit('lr-toggle', { expanded });
  };

  private setFollowFromUser(following: boolean): void {
    if (following === this.follow) return;
    this.followUpdatedFromScroll = true;
    this.follow = following;
    this.emit('lr-follow-change', { following });
  }

  private onBodyScroll = (): void => {
    if (!this.expanded || this.isVirtualized || this.mode !== 'live') return;
    this.setFollowFromUser(this.tail.atTail);
  };

  private onVirtualListRangeChanged = (e: CustomEvent<LyraVirtualListRange>): void => {
    e.stopPropagation();
    if (!this.expanded || this.mode !== 'live') return;
    if (this.anchoringVirtualTail) return;
    const entries = this.normalizedEntries;
    const atBottom = entries.length > 0 && e.detail.end >= entries.length - 1;
    this.setFollowFromUser(atBottom);
  };

  private stopOwnedEvent = (event: Event): void => {
    event.stopPropagation();
  };

  private normalizedTimestamp(value: Date | string | undefined): Date | undefined {
    if (typeof value !== 'string' && !isDateObject(value)) return undefined;
    return resolveDateSource(value);
  }

  private formatDefaultTimestamp(date: Date): string {
    return getPlainDateTimeFormat(this.effectiveLocale, ACTIVITY_TIME_FORMAT_OPTIONS).format(date);
  }

  private readonly renderEntry = (item: unknown): TemplateResult =>
    renderActivityEntry(item as ActivityEntry, this.entryView(), false);

  private entryView(): ActivityEntryView {
    return {
      expanded: this.expandedEntries,
      opened: this.openedEntries,
      renderText: this.renderText,
      renderDetail: this.renderDetail,
      renderTimestamp: this.timestampTemplate,
      localize: this.localize.bind(this),
      locale: this.effectiveLocale,
      toggle: this.toggleEntry,
    };
  }

  private readonly timestampTemplate = (entry: ActivityEntry): TemplateResult | typeof nothing => {
    const ts = this.withTimestamps ? this.normalizedTimestamp(entry.timestamp) : undefined;
    return ts
      ? html`<time part="entry-timestamp" datetime=${ts.toISOString()}>${this.formatTimestamp
          ? callerFormattedText(this.formatTimestamp, [ts], () => this.formatDefaultTimestamp(ts))
          : this.formatDefaultTimestamp(ts)}</time>`
      : nothing;
  };

  private readonly toggleEntry = (id: string): void => {
    // Not `expandedEntries`, which misses a toggle made since the last update.
    const ids = this.requestedEntries();
    const expanded = !ids.delete(id);
    if (expanded) ids.add(id);
    this.expandedEntryIds = [...ids];
    this.emit('lr-entry-toggle', { id, expanded });
  };

  private requestedEntries(): Set<string> {
    return new Set(Array.isArray(this.expandedEntryIds) ? this.expandedEntryIds : []);
  }

  private get rowRoot(): ParentNode {
    return this.virtualListEl?.renderRoot ?? this.renderRoot;
  }

  /** Takes over `expandedEntryIds`. Focus inside a body that closes moves to the button of its entry. */
  private syncExpandedEntries(): void {
    this.expandedEntries = this.requestedEntries();
    for (const id of this.expandedEntries) this.openedEntries.add(id);
    if (!this.hasUpdated) return;
    for (const body of this.rowRoot.querySelectorAll<HTMLElement>('[part="entry-body"]:not([hidden])')) {
      if (!this.expandedEntries.has(body.parentElement!.dataset['entryId']!)) repairComposedFocus(body, () => body.previousElementSibling as HTMLElement);
    }
  }

  private lastInputNotice = '';
  private inputLimitMessage(): string {
    const counts = inputLimitCounts(this, 'entries');
    return counts ? this.localize('activityFeedInputLimit', undefined, counts) : '';
  }

  constructor() {
    super();
    // The plain list keeps its own `role="list"` and name; it only gains a tab stop while it
    // overflows. The virtual list is its own scroller and keyboard target.
    trackScrollRegions(this, () => {
      const el = this.renderRoot.querySelector<HTMLElement>('[part="body"]:not([data-virtualized])');
      return [el && { el, role: false }];
    });
  }

  override render(): TemplateResult {
    const entries = this.normalizedEntries;
    const fallbackLabel = this.localize('activityFeedLabel');
    const label = this.label == null ? fallbackLabel : this.label;
    const headerText = this.mode === 'live' ? entries[entries.length - 1]?.text ?? '' : this.completedStepsSummary(entries.length);
    const listAriaLabel = hostAriaLabel(this) ?? fallbackLabel;
    const headerAriaLabel = `${label} ${headerText}`.trim() ? nothing : fallbackLabel;
    const virtualized = entries.length > this.effectiveVirtualizeAt;
    const inputLimit = this.inputLimitMessage();
    const view = this.entryView();

    return html`
      <div part="base">
        ${renderLoadError(this.lazyParts)}
        ${inputLimit ? html`<p part="limit">${inputLimit}</p>` : nothing}
        ${publicCollectionTruncation(this, 'expandedEntryIds') && entries.some((entry) => isActivityDisclosure(entry, this.renderDetail))
          ? renderInputLimit(this, 'expandedEntryIds', () => this.localize('details'))
          : nothing}
        <button
          part="header"
          type="button"
          id=${this.headerId}
          aria-expanded=${this.expanded ? 'true' : 'false'}
          aria-controls=${this.bodyId}
          aria-label=${headerAriaLabel}
          @click=${this.toggle}
        >
          <span part="toggle" aria-hidden="true">${chevronIcon()}</span>
          <span part="status-dot" aria-hidden="true"></span>
          <span part="label">${label}</span>
          <span part="summary">${headerText}</span>
        </button>
        <div
          part="body"
          id=${this.bodyId}
          role=${virtualized ? nothing : 'list'}
          aria-label=${virtualized ? nothing : listAriaLabel}
          ?hidden=${!this.expanded}
          ?data-virtualized=${virtualized}
          @scroll=${this.onBodyScroll}
        >
          ${virtualized
            ? html`<lr-virtual-list
                exportparts="entry:entry, entry-disclosure:entry-disclosure, entry-header:entry-header, entry-toggle:entry-toggle, entry-toggle-expanded:entry-toggle-expanded, entry-body:entry-body, entry-detail:entry-detail, entry-detail-text:entry-detail-text, entry-children:entry-children, entry-status:entry-status, entry-status-running:entry-status-running, entry-status-success:entry-status-success, entry-status-error:entry-status-error, entry-status-denied:entry-status-denied, entry-status-text:entry-status-text, entry-duration:entry-duration, entry-icon:entry-icon, variant-dot:variant-dot, variant-dot-neutral:variant-dot-neutral, variant-dot-brand:variant-dot-brand, variant-dot-success:variant-dot-success, variant-dot-warning:variant-dot-warning, variant-dot-danger:variant-dot-danger, entry-text:entry-text, entry-timestamp:entry-timestamp"
                .items=${guard([this.entries], () => entries)}
                .renderItem=${this.renderEntry}
                .keyFunction=${this.activityEntryKey}
                aria-label=${listAriaLabel}
                @lr-visible-range-change=${this.onVirtualListRangeChanged}
                @lr-virtual-scroll=${this.stopOwnedEvent}
              ></lr-virtual-list>`
            : repeat(
                entries,
                (entry) => entry.id,
                (entry) => renderActivityEntry(entry, view, true),
              )}
        </div>
        <lr-live-region></lr-live-region>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-activity-feed': LyraActivityFeed;
  }
}
