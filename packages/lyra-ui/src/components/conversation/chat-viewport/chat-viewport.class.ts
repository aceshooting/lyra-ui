import { OwnedMutationObserver, OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { ownRegistry } from '../../../internal/definition-registry.js';
import {
  assignedSlotOf, attributeOf, boundingRectOf, childNodesOf, elementsByTagNameOf, hasAttributeOf, isConnectedOf, localNameOf, matchesOf,
  nodeTypeOf, parentNodeOf, querySelectorOf, shadowRootOf,
} from '../../../internal/safe-dom-read.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { tag } from '../../../internal/prefix.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { chevronIcon } from '../../../internal/icons.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { layoutAxisExtent } from '../../../internal/layout-scale.js';
import { listenUntilPointerEnd } from '../../../internal/document-pointer.js';
import { keyEventOwnedByInnerControl } from '../../../internal/hotkey.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { isElementNode, isHtmlElement } from '../../../internal/dom-guards.js';
import { finiteCount, finiteDuration, finiteMidpoint, finiteRange } from '../../../internal/numbers.js';
import { requestPositionHold } from '../../../internal/list-position-hold.js';
import type { LyraVirtualList, LyraVirtualListRange } from '../../layout/virtual-list/virtual-list.class.js';
import { styles } from './chat-viewport.styles.js';
import { rangeInView, VisibleRange } from './visible-range.js';
import { findReadingRow, isInTranscript } from './reading-row.js';
import { ReleasedScroll, rowInView } from './released-scroll.js';
import {
  findMessage, findVirtualRow, offsetOfMessage, virtualCount, type ChatViewportMessageTarget, type ChatViewportScrollBlock,
} from './scroll-target.js';
import {
  literalSetConverter,
  trueDefaultBooleanConverter,
  blankNumberConverter,
  optionalStringConverter,
} from '../../../internal/converters.js';
import {
  AnnouncementSinkController,
  type AnnouncementSink,
} from '../../../internal/announcer.js';
import {
  composedAccessibilityText,
} from '../../../internal/accessibility-visibility.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { firstComposedFocusTarget } from '../../../internal/focus-traversal.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chatViewportLabel, LYRA_DEFAULT_newMessages, LYRA_DEFAULT_newMessagesCount } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_jumpToLatest } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { ChatViewportMessageTarget, ChatViewportScrollBlock } from './scroll-target.js';
export type ChatViewportLive = 'off' | 'polite' | 'assertive';

const CHAT_VIEWPORT_LIVE = literalSetConverter<ChatViewportLive>(
  ['off', 'polite', 'assertive'],
  'off',
);

export interface LyraChatViewportEventMap {
  'lr-follow-change': CustomEvent<{ following: boolean }>;
  'lr-reach-start': CustomEvent<null>;
  'lr-reach-end': CustomEvent<null>;
}

/** Consecutive `aria-busy` settle samples tolerated before the message's text is announced anyway. */
const MAX_BUSY_SETTLE_SAMPLES = 60;
/** Consecutive empty non-busy settle samples tolerated before polling stops. */
const MAX_EMPTY_SETTLE_SAMPLES = 10;

interface SettlingNodeEntry {
  text: string | null;
  owner: Window;
  handle: number;
  busy?: number;
  empty?: number;
}

/** The message held in place while `follow` is released, and where it was last seen. */
interface ReadingAnchor {
  readonly message: HTMLElement;
  /** Rows shown above the message that are no messages. Their own growth, such as an expanded tool
   *  call, moves the message; rows inserted between them and the message do not. */
  readonly above: { readonly row: HTMLElement; height: number }[];
  /** Distance from the scroll container's top edge to the message's top edge, in layout pixels. */
  offset: number;
  scrollTop: number;
  contentHeight: number;
  /** True while this component alone keeps the message in place (native anchoring is switched off). */
  owned: boolean;
}

const isUnreadBoundaryNode = (node: Node): boolean =>
  isElementNode(node) && hasAttributeOf(node, 'data-lr-chat-viewport-unread-boundary');

/**
 * `<lr-chat-viewport>` — the transcript scroll container: owns stick-to-bottom behavior while an
 * answer streams, the "jump to latest" pill, and the unread divider.
 *
 * **Two supported content shapes, auto-detected:** ordinary element children (typically
 * `<lr-chat-message>`s -- *slotted mode*), or exactly one `<lr-virtual-list>` (*virtual mode*,
 * detected by its `scrollToIndex()`/`scrollContainer` API, so custom prefixes and other realms keep
 * working). In virtual mode this component defers all scrolling to the slotted list's own
 * `scrollToIndex()`, follows its content extent (`items` or `source`) as it grows, and sizes
 * that list to its own height -- without which the list would scroll inside `lr-virtual-list`'s
 * 24rem `--lr-virtual-list-height` default no matter how tall this viewport is. That sizing is a
 * percentage, so virtual mode needs a height-bounded parent, the same requirement slotted mode's
 * own scroll container already has; a consumer's own rule or inline style setting
 * `--lr-virtual-list-height` on the list still wins.
 *
 * A slotted virtual list retains its normal first-10,000 `.items` admission policy. Supply a
 * bounded window of the newest messages in chronological order, or use its indexed `.source` for a long
 * transcript; this viewport reads the list count without copying or capping that source.
 *
 * **Follow/release state machine.** While `follow` is engaged, content growth re-scrolls to the end.
 * Release happens only on a *user-intent* gesture (wheel, touchmove, scrollbar-drag, or
 * PageUp/ArrowUp/Home/Shift+Space while the log region has focus) that leaves the view more than
 * `bottomThreshold` from the end -- a scroll caused by this component's own programmatic scrolling,
 * or by a layout shift, never releases it. Reaching the bottom again by any means re-engages `follow`.
 *
 * **First layout.** With `follow` engaged, a transcript opens at its last message, or at the first
 * unread one when `unreadStartIndex` is set: at the unread divider, or at that row of a slotted
 * virtual list. It stays there while the messages present at that point get their final height, until
 * the reader scrolls, a message is added or removed, or the host changes `unreadStartIndex`, `follow`
 * or the scroll position through a method.
 *
 * **Reading position.** While `follow` is released, slotted content added or resized above the
 * reader leaves the first visible message in place, also at the very start of the transcript. The
 * browser's native scroll anchoring does this where it acts; the component does it where it does
 * not: at scroll offset 0, and at any offset in a browser without working native anchoring. Messages
 * are found inside wrapper elements too, and a button or date line above them does not take their place.
 * A slotted virtual list keeps its rows in place in the same way, as its `keep-position` does, if they have keys.
 *
 * The internal log defaults to `live="off"`, which avoids announcing every streaming token. Consumers
 * that append complete messages at an announcement-safe cadence can opt into `polite` or `assertive`;
 * each newly appended direct child's accessibility-exposed text is then announced through the
 * document's shared light-DOM sink. Hidden, inert, `aria-hidden`, and CSS-hidden content is omitted.
 * Existing declarative children stay silent on mount, and appending the same text again creates a
 * new announcement. The shadow log itself always remains `aria-live="off"`.
 *
 * **Streamed messages: announce when settled.** Setting `live-settle` (a delay in ms) alongside a
 * `polite`/`assertive` `live` defers each appended child's announcement until its text has stopped
 * changing for that long and it no longer reports work in progress (`aria-busy="true"`,
 * `status="streaming"`, or a `streaming` descendant), then announces its final text once. An
 * `<lr-chat-message>` moving from `streaming` to `sent` also makes its own short completion
 * announcement; the settled announcement carries the reply text and follows it.
 *
 * **Host layout contract.** The host is a flex column (`display: flex; flex-direction: column`)
 * whose `[part="base"]` and `[part="scroll"]` grow with `flex: 1` -- do not override the host's
 * `display`. The viewport also needs a bounded block size: an explicit height, a definite-height
 * flex/grid track, or a positioned container. With `display: block`, or an unbounded parent, the
 * transcript grows with its content and nothing scrolls, without any error.
 *
 * **`scrollToUnread()` in virtual mode.** The target row is scrolled with `align: 'start'` so the
 * divider boundary lands at the top of the view with the unread content visible below it -- the
 * only alignment that matches what "scroll to the divider" means here. The underlying virtual list
 * only issues a corrective re-scroll for an initially-unmeasured target when that target's *own*
 * height is what was uncertain (`align: 'end'`/a downward `align: 'auto'`); a `'start'`-aligned
 * target's position is a function of the rows *before* it, so it has no such self-correction. In
 * practice the rows leading up to an unread boundary are usually ones the reader already scrolled
 * past (and so already measured), which keeps this accurate in the common case; a still-unmeasured
 * long-distance jump can land approximately rather than pixel-exact.
 *
 * Indexed transcript growth updates follow and unread counts even when physical scroll travel is
 * capped. Refresh a mutated indexed source with the child list's `requestUpdate()`. Growth keeps
 * user-released follow disengaged; reconnect reads the current count again.
 *
 * Renders no messages and computes no unread state itself -- the host supplies `unreadStartIndex`;
 * no virtualization of its own (`<lr-virtual-list>`); not a generic overflow surface
 * (`<lr-scroller>`); no message semantics (`<lr-chat-message>`).
 *
 * @customElement lr-chat-viewport
 * @slot - The transcript: ordinary element children, or exactly one `<lr-virtual-list>`.
 * @event lr-follow-change - `detail: { following }` — a reader changed stick-to-bottom: a user
 *   scroll-up release, scrolling back to the bottom, or a jump-button click. Direct `follow`
 *   assignments and calling `scrollToBottom()` are controlled input and do not echo an event,
 *   matching `lr-transcript-feed` and `lr-terminal`. Never fired for the initial mount state.
 * @event lr-reach-start - The view arrived within `bottomThreshold` of the start (load older
 *   history here). `detail: null`. Prepending history does not repeat it until the view arrives again.
 * @event lr-reach-end - The view arrived within `bottomThreshold` of the end. `detail: null`.
 * @csspart base - The positioning root.
 * @csspart scroll - The scroll container (`role="log"` and, in slotted mode, `tabindex="0"`). In
 *   virtual mode it stops scrolling itself and drops its tab stop because the slotted list owns
 *   both scrolling and keyboard focus.
 * @csspart content - The slotted-content wrapper the growth observers watch.
 * @csspart jump-pill - The built-in jump-to-latest button, absent while `follow` is engaged.
 * @csspart unread-divider - The "New messages" separator (slotted mode only).
 * @cssprop [--lr-chat-viewport-padding=var(--lr-space-m)] - Padding of the scroll container around
 *   the transcript (slotted mode; in virtual mode the slotted list owns its own spacing).
 * @cssprop [--lr-chat-viewport-gap=0] - Block-direction gap between slotted messages (slotted mode).
 * @cssprop [--lr-chat-viewport-content-max-inline-size=none] - Maximum inline size of the transcript
 *   column; a narrower column is centred in the scroll container.
 * @cssprop [--lr-chat-viewport-jump-bg=var(--lr-color-surface)] - Resting jump button fill.
 * @cssprop [--lr-chat-viewport-jump-hover-bg=var(--lr-color-brand-quiet)] - Jump button hover fill and the base for its active fill.
 * @cssprop [--lr-chat-viewport-jump-color=var(--lr-color-text)] - Jump button text and icon color.
 * @cssprop [--lr-chat-viewport-jump-border=var(--lr-border-width-thin) solid var(--lr-color-border)] - Jump button border shorthand.
 * @cssprop [--lr-chat-viewport-jump-radius=var(--lr-radius-pill)] - Jump button corner radius.
 * @cssprop [--lr-chat-viewport-jump-shadow=var(--lr-shadow-m)] - Jump button shadow.
 * @status stable
 * @since 4.0.0
 */
export class LyraChatViewport extends LyraElement<LyraChatViewportEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    chatViewportLabel: LYRA_DEFAULT_chatViewportLabel,
    jumpToLatest: LYRA_DEFAULT_jumpToLatest,
    newMessages: LYRA_DEFAULT_newMessages,
    newMessagesCount: LYRA_DEFAULT_newMessagesCount,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];
  private readonly hostDescription = new HostDescriptionController(
    this, () => this.renderRoot.querySelector<HTMLElement>('[part="scroll"][role="log"]'),
  );

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.releaseScrollbarDragListeners();
    this.scrollbarDragActive = false;
    this.clearUserIntent();
    this.clearKeyboardScrollIntent();
    this.hostDescription.adopted();
    this.announcements.adopted();
    this.resetAnnouncementSession();
  }

  
  /** Whether the viewport stays pinned to the end as content grows (default `true`); a user scroll away releases it and reaching the end re-engages it. Reflects to the `follow` attribute. */
  @property({ type: Boolean, reflect: true, converter: trueDefaultBooleanConverter }) follow = true;

  /** Shows a down chevron in place of the visible jump label. The button keeps its localized
   * action name and, when present, announces the unread count as its accessible description. */
  @property({ type: Boolean, attribute: 'jump-icon-only' }) jumpIconOnly = false;

  /** Live-region policy for newly appended direct children. Keep `off` for token-by-token
   * streaming; use `polite` or `assertive` only when messages are appended at an announcement-safe
   * cadence. Only accessibility-exposed text is copied. The shadow `role="log"` remains non-live;
   * announcements use a shared light-DOM sink.
   * @default 'off' */
  @property({ reflect: true, converter: CHAT_VIEWPORT_LIVE })
  live: ChatViewportLive = 'off';

  /** Announce-when-settled delay in ms for streamed messages, or `null` (the default) to announce
   *  each appended direct child once, at append time. When set and `live` is `polite` or
   *  `assertive`, a newly appended child is announced once, with its final accessibility-exposed
   *  text, after that text has stayed unchanged for at least this long and the child no longer
   *  reports work in progress (`aria-busy="true"`, `status="streaming"`, or a `streaming`
   *  descendant such as a streaming `<lr-streaming-text>`). Values below 50 are raised to 50;
   *  a non-finite value uses 1000. A child that is removed first, or never gains text, is not
   *  announced. */
  @property({ converter: blankNumberConverter(null), attribute: 'live-settle' }) liveSettle: number | null = null;

  /** Px distance from the end still counted as "at bottom." */
  @property({ converter: blankNumberConverter(24), attribute: 'bottom-threshold' }) bottomThreshold = 24;

  /** Index of the first unread item -- element-child index in slotted mode, `items` index in virtual
   *  mode. Host-owned unread bookkeeping in, divider/pill count out. `null` disables both. In slotted
   *  mode the pill counts only the rows that are or contain an `<lr-chat-message>`, so date lines do
   *  not count; without any such row it counts every element. */
  @property({ converter: blankNumberConverter(null), attribute: 'unread-start-index' }) unreadStartIndex: number | null = null;

  /** Accessible name for the log region. Omitting it localizes the default `chatViewportLabel`
   *  message; an explicit empty string (`label=""` or `.label = ''`) suppresses that default and
   *  renders no label. A host `aria-label` (see `accessibleLabel`) wins over both. */
  @property({ converter: optionalStringConverter }) label?: string;

  /** Host `aria-label`, forwarded to the internal `role="log"` element -- an `aria-label` left
   *  on the custom-element host itself names nothing, because the log role lives inside the
   *  shadow root. Wins over `label` and the localized default. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  @state() private unreadDividerTop: number | null = null;

  @query('[part="scroll"]') private scrollEl!: HTMLElement | null;
  @query('[part="content"]') private contentEl?: HTMLElement;
  @query('[part="content"] > slot') private contentSlot?: HTMLSlotElement;

  private pendingUserIntent = false;
  private keyboardScrollIntent?: {
    readonly owner: HTMLElement;
    readonly event: KeyboardEvent;
    readonly start: number;
    readonly height: number;
    readonly viewport: number;
    readonly cleanup: () => void;
    readonly moving: (position: number) => void;
    moved: boolean;
    last: number;
    heldFollow: boolean;
  };
  /** Owner-bound in-flight proactive expiry scheduled by `markUserIntent()` -- see that method and
   *  `cancelPendingUserIntentExpiry()`. */
  private readonly pendingUserIntentExpiryFrame = new OwnedFrame(this);
  private scrollbarDragActive = false;
  private scrollbarDragWindow?: Window;
  private scrollbarDragRelease?: () => void;
  private isMounting = true;
  private pendingScrollBehavior?: ScrollBehavior;
  /** Set when a reader's scroll or jump-pill click flips `follow`; only such flips emit. */
  private userFollowChange = false;
  /** Edges the last scroll was at; unset until a scroll or follow after (re)arming. */
  private reachedEdges?: { start: boolean; end: boolean };
  /** True until the transcript's opening position is final: see `followLayout()`. */
  private landing = true;
  /** Set once the opening position was applied to measured messages. */
  private landed = false;
  /** Where the view was put at the unread divider while `landing`. */
  private landingPosition?: { readonly top: number; readonly height: number };
  /** Row count of the slotted virtual list when it was put at its first unread row. */
  private landingCount?: number;
  /** Scroll height at the last scroll to the end. */
  private followedHeight?: number;
  private readingAnchor?: ReadingAnchor;
  /** Set once native scroll anchoring is seen not to act here. Not read from `CSS.supports()`: an
   *  engine can accept `overflow-anchor` without anchoring anything. */
  private nativeAnchoringInert = false;
  /** Scroll offset last written by `keepReadingPosition()`, until its scroll event arrives. */
  private correctedTop?: number;
  private readonly released = new ReleasedScroll(this, el => rowInView(this.virtualListEl, el, this.messageElements));
  private readonly contentResizeObserver = new OwnedResizeObserver(this, () => {
    const first = !this.contentSizeMeasured;
    this.contentSizeMeasured = true;
    const ready = this.released.ready();
    if (ready) this.scrollToMessage(ready.message, { block: ready.block, behavior: 'instant' });
    this.released.resized(this.listenedVirtualList?.scrollContainer ?? this.scrollEl);
    if (!this.follow) this.keepReadingPosition();
    this.visibleRange.update();
    if (!first) {
      // The layout is clean here. A frame callback would read it after a streaming child has written
      // in the same frame, which costs one more layout for every chunk.
      this.updateUnreadDividerPosition();
      if (!this.follow) return;
      // A reader's scroll may have happened whose event is still to come; it decides about following.
      if (this.pendingUserIntent || this.keyboardScrollIntent || this.scrollbarDragActive) this.scheduleGrowthTick();
      else this.followLayout();
      return;
    }
    // Messages already present at mount render after this component's own first update, so the
    // mount scroll and divider measurement saw them without a height. This is their first layout.
    this.updateUnreadDividerPosition();
    // With nothing new to show, scrolling again would cancel a scroll the reader has already started.
    const settled = this.effectiveUnreadStartIndex === null && this.followedHeight === this.scrollEl?.scrollHeight;
    if (this.follow && !settled) this.followLayout();
  });
  private contentSizeMeasured = false;
  private readonly contentMutationObserver = new OwnedMutationObserver(this, records => {
    if (this.listenedVirtualList) this.scheduleGrowthTick();
    else this.onContentMutations(records);
  });
  private readonly slotMutationObserver = new OwnedMutationObserver(this, records => {
    if (records.some((record) => parentNodeOf(record.target) === this)) this.sawOtherChange = true;
  });
  private readonly announcements = new AnnouncementSinkController(this);
  private announcementGeneration = 0;

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    // Invalidate at assignment time. Multiple writes in one Lit update can otherwise
    // restore the old settings before a pending child promise resumes.
    const [name, previous] = args;
    if (this.hasUpdated && (
      (name === 'live' && previous !== this.live) ||
      (name === 'liveSettle' && (previous == null) !== (this.liveSettle == null))
    )) {
      this.resetAnnouncementSession();
    }
    super.requestUpdate(...args);
  }

  private resetAnnouncementSession(): void {
    this.announcementGeneration++;
    this.clearSettlingNodes();
  }
  private get announcementSink(): AnnouncementSink | undefined {
    this.announcements.setExclusiveChannel(this.livePoliteness);
    return this.livePoliteness ? this.announcements.current(this.livePoliteness) : undefined;
  }
  private get livePoliteness(): 'polite' | 'assertive' | undefined {
    return this.live === 'polite' || this.live === 'assertive' ? this.live : undefined;
  }
  private readonly scrollResizeObserver = new OwnedResizeObserver(this, () => {
    if (this.scrollSizeMeasured && this.follow) this.followLayout();
    this.visibleRange.update();
    this.scrollSizeMeasured = true;
  });
  private scrollSizeMeasured = false;
  private readonly growthFrame = new OwnedFrame(this);
  private withdrawPositionHold?: () => void;
  /** The observed virtual list, null for slotted messages, undefined while disconnected. */
  private listenedVirtualList?: LyraVirtualList | null;
  private listUpgrade?: { child: HTMLElement; owner: Window };
  private observerWindow?: Window;
  /** Bumped on every real (non-skipped) `armObservers()` call and on teardown -- invalidates a
   *  still-pending deferred initial-measurement microtask from a now-stale arm. */
  private armGeneration = 0;
  private followFocusRepair: ComposedFocusRepairSnapshot | null = null;
  private readonly knownProjectedNodes = new WeakSet<Node>();
  /** Appended children waiting to settle (`liveSettle` mode): the text seen at the previous
   *  sample (`null` before the first stable sample) and the owner-bound pending timer. */
  private readonly settlingNodes = new Map<Node, SettlingNodeEntry>();
  private unreadBoundaryEl?: HTMLElement;

  /** Flattened message list, rebuilt only after a slotchange / update / public read invalidates it. */
  private messageElementsCache: HTMLElement[] | null = null;
  /** Whether the last flattened list held more than one message, so an addition keeps the mode. */
  private hasSeveralMessages = false;
  /** What the mutation observers have seen since the last slotchange: added messages, which they
   *  have handled, or a removal or a changed slot, which only a look at every message can follow. */
  private sawAddition = false;
  private sawOtherChange = false;

  private get messageElements(): HTMLElement[] {
    return (this.messageElementsCache ??= this.collectMessageElements());
  }

  private collectMessageElements(): HTMLElement[] {
    let elements = this.contentSlot?.assignedElements({ flatten: true }) ?? Array.from(this.children);
    // A composing shadow host can forward its own named slot as this
    // viewport's default content (agent-workspace does this). Native
    // `flatten:true` does not expand a slot that is itself an assigned node,
    // so expand those forwarding slots explicitly with a small depth cap.
    for (let depth = 0; depth < 4 && elements.some((element) => localNameOf(element) === 'slot'); depth++) {
      elements = elements.flatMap((element) =>
        localNameOf(element) === 'slot'
          ? (element as HTMLSlotElement).assignedElements({ flatten: true })
          : [element],
      );
    }
    const messages = elements.filter(
      (element) => !hasAttributeOf(element, 'data-lr-chat-viewport-unread-boundary'),
    ) as HTMLElement[];
    this.hasSeveralMessages = messages.length > 1;
    return messages;
  }

  private get virtualListEl(): LyraVirtualList | null {
    const messages = this.messageElements;
    const only = messages[0] as unknown as LyraVirtualList | undefined;
    // A form shows its fields as members, so the name alone does not make a list.
    return only && messages.length === 1 && typeof only.scrollToIndex === 'function' && 'scrollContainer' in only
      ? only
      : null;
  }

  /** `bottomThreshold` normalized to a finite, non-negative pixel distance -- a non-finite value
   *  would otherwise make the `distanceFromEnd <= bottomThreshold` comparison in `onScroll()`
   *  always false (a `NaN` comparison never succeeds), permanently preventing `follow` from
   *  re-engaging once released. */
  private get effectiveBottomThreshold(): number {
    return finiteRange(this.bottomThreshold, 24, 0);
  }

  /** `unreadStartIndex` normalized to a finite, non-negative integer -- `null` (the documented
   *  "disabled" sentinel) is passed through as-is, never coerced into a number. */
  private get effectiveUnreadStartIndex(): number | null {
    return this.unreadStartIndex == null ? null : finiteCount(this.unreadStartIndex);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.announcements.setExclusiveChannel(this.livePoliteness);
    if (this.hasUpdated) this.armObservers();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.listUpgrade = undefined;
    this.messageElementsCache = null;
    this.released.forget();
    this.teardownObservers();
    // Safety net for a drag still in progress (pointerdown fired, no matching pointerup/
    // pointercancel/lostpointercapture yet) when this element is disconnected -- without this the
    // window listeners `onPointerDown` added would leak for the lifetime of the page.
    this.releaseScrollbarDragListeners();
    // Safety net for a still-scheduled proactive user-intent expiry (see markUserIntent()).
    this.clearUserIntent();
    this.clearKeyboardScrollIntent();
    this.scrollbarDragActive = false;
    this.reachedEdges = undefined;
    this.followFocusRepair = null;
    this.resetAnnouncementSession();
    this.unreadBoundaryEl?.remove();
    this.unreadBoundaryEl = undefined;
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    this.messageElementsCache = null;
    if (this.hasUpdated && changed.has('follow') && this.follow && changed.get('follow') === false) {
      const pill = this.renderRoot.querySelector<HTMLElement>('[part="jump-pill"]')!;
      this.followFocusRepair = captureComposedFocusRepair(pill, () => this.transcriptFocusOwner());
    }
    // Read before the render below adds the jump pill (`position: absolute`, outside the scroller),
    // while the layout is still clean; reading after it would force one layout and the
    // `overflow-anchor` write would then need another.
    if (this.hasUpdated && changed.has('follow') && !this.follow) this.trackReadingAnchor();
    // Measure *before* render, not after. Measuring here
    // folds it into the same pass: Lit picks a `willUpdate()` write up in the render that is
    // already in flight, so no second update is ever scheduled. The measurement is valid this
    // early because nothing the pending render changes can move the rows it reads: both elements
    // whose presence this update can flip -- the divider itself and [part="jump-pill"] -- are
    // `position: absolute`, so they are out of flow, and the slotted rows are light-DOM children
    // that already reflect their final state by the time an update is scheduled at all. The first
    // update is excluded because `renderRoot` has no [part="content"] to measure against yet;
    // firstUpdated() -> armObservers() takes that initial measurement instead.
    if (this.hasUpdated && changed.has('unreadStartIndex')) {
      if (this.landed) this.landing = false;
      this.updateUnreadDividerPosition();
    }
  }

  override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.messageElementsCache = null;
    this.armObservers();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('live')) this.announcements.setExclusiveChannel(this.livePoliteness);
    if (!this.livePoliteness || this.effectiveLiveSettle === null) this.clearSettlingNodes();
    if (this.unreadBoundaryEl) {
      const unreadLabel = this.localize('newMessages');
      if (this.unreadBoundaryEl.getAttribute('aria-label') !== unreadLabel) {
        this.unreadBoundaryEl.setAttribute('aria-label', unreadLabel);
      }
    }
    const wasMounting = this.isMounting;
    this.isMounting = false;
    if (changed.has('follow')) {
      if (this.follow) {
        // The very first paint always lands at the end instantly -- there's no prior on-screen
        // position for an animated scroll to connect to, so animating it would just be motion for
        // its own sake (and, as a bonus, is more reliable than relying on a 'smooth' scroll's
        // variable-length animation to have actually finished by the time anything else inspects
        // scroll position). `pendingScrollBehavior`/reduced-motion only matter for a later, real
        // scroll (`scrollToBottom()` re-engaging a released `follow`), not this initial one.
        const behavior = wasMounting
          ? 'auto'
          : (this.pendingScrollBehavior ?? motionScrollBehavior(this));
        this.released.stopWaiting();
        if (!wasMounting) this.replaceScroll();
        if (!wasMounting || !this.landAtUnreadRow()) this.performScrollToEnd(behavior);
      } else if (wasMounting) {
        this.trackReadingAnchor();
      }
      if (!wasMounting && this.userFollowChange && changed.get('follow') !== this.follow) {
        this.emit('lr-follow-change', { following: this.follow });
      }
      this.userFollowChange = false;
    }
    const focusRepair = this.followFocusRepair;
    this.followFocusRepair = null;
    if (focusRepair) {
      // Focusing the scroll container without `preventScroll` triggers browser scroll-into-view
      // and aborts the smooth scroll started by `performScrollToEnd()` above.
      applyComposedFocusRepair(focusRepair, focusRepair.candidate, { preventScroll: true });
    }
  }

  private transcriptFocusOwner(): HTMLElement | null {
    const list = this.virtualListEl;
    return list ? firstComposedFocusTarget(list, { includeRoot: false }) : this.scrollEl;
  }

  /** Scrolls to the end and re-engages `follow`. Default `smooth`, forced to `instant` under
   *  `prefers-reduced-motion`. */
  scrollToBottom(options?: { behavior?: ScrollBehavior | undefined }): void {
    this.replaceScroll();
    const behavior = motionScrollBehavior(this, options?.behavior ?? 'smooth');
    if (this.follow) {
      this.performScrollToEnd(behavior);
    } else {
      this.pendingScrollBehavior = behavior;
      this.follow = true;
    }
  }

  /** Scrolls the unread divider to the top of the view; `false` when `unreadStartIndex` is
   *  `null`/out of range. Does not re-engage `follow`. See the class doc for why virtual mode uses
   *  `align: 'start'` and what that trades off. */
  scrollToUnread(options?: { behavior?: ScrollBehavior | undefined }): boolean {
    const unreadStartIndex = this.effectiveUnreadStartIndex;
    if (unreadStartIndex == null) return false;
    this.messageElementsCache = null;
    const behavior = motionScrollBehavior(this, options?.behavior ?? 'smooth');
    const list = this.virtualListEl;
    if (list) {
      if (unreadStartIndex >= virtualCount(list)) return false;
      this.replaceScroll();
      this.landing = !this.landed;
      list.scrollToIndex(unreadStartIndex, { align: 'start', behavior });
      return true;
    }
    const scrollEl = this.scrollEl;
    if (!scrollEl) return false;
    if (this.contentEl) this.updateUnreadDividerPosition();
    if (this.unreadDividerTop == null) return false;
    this.replaceScroll();
    // Requested before the first layout: apply it again once the messages have their height.
    this.landing = !this.contentSizeMeasured;
    scrollEl.scrollTo({ top: this.unreadDividerTop, behavior });
    return true;
  }

  /** Scrolls to the start of the transcript and releases `follow`. Default `smooth`, forced to
   *  `instant` under `prefers-reduced-motion`. */
  scrollToTop(options?: { behavior?: ScrollBehavior | undefined }): void {
    const behavior = motionScrollBehavior(this, options?.behavior ?? 'smooth');
    this.messageElementsCache = null;
    const list = this.virtualListEl;
    this.releaseFollow();
    if (list) this.released.scrollToRow(list, 0, 'start', behavior);
    else if (this.scrollEl) this.released.scrollTo(this.scrollEl, 0, behavior);
  }

  /**
   * Scrolls a message into view and releases `follow`. `target` is an element anywhere inside the
   * transcript, a message id, or an index: the row of a virtual list, a slotted element, or, when one
   * element wraps all messages, a child of it. `false`, without any effect, when the transcript does
   * not hold the target.
   * Only the transcript scrolls, never the page. Default `block` `start` and `behavior` `smooth`,
   * forced to `instant` under `prefers-reduced-motion`.
   */
  scrollToMessage(
    target: ChatViewportMessageTarget,
    options?: { block?: ChatViewportScrollBlock | undefined; behavior?: ScrollBehavior | undefined },
  ): boolean {
    const block = options?.block ?? 'start';
    const behavior = motionScrollBehavior(this, options?.behavior ?? 'smooth');
    this.messageElementsCache = null;
    const list = this.virtualListEl;
    if (list) {
      const index = findVirtualRow(list, target);
      if (index === undefined) return false;
      this.releaseFollow();
      this.released.scrollToRow(list, index, block === 'nearest' ? 'auto' : block, behavior);
      return true;
    }
    const message = findMessage(this.messageElements, target);
    if (!message) return false;
    this.releaseFollow();
    const rect = boundingRectOf(message);
    const scroll = this.scrollEl;
    const content = this.contentEl;
    if (scroll && content && rect.height > 0) {
      this.released.scrollTo(scroll, offsetOfMessage(scroll, content, rect, block), behavior);
    } else {
      this.released.waitFor(message, block);
    }
    return true;
  }

  /**
   * Calls `callback` with the first and last message in view, counted as in `scrollToMessage()`: at
   * once, and whenever they change; `null` while no message is in view. Returns the function that ends
   * it. The messages in view are only looked up while somebody observes them.
   */
  observeVisibleRange(callback: (range: { start: number; end: number } | null) => void): () => void {
    return this.visibleRange.observe(callback);
  }

  private readonly visibleRange = new VisibleRange(() => rangeInView(this.virtualListEl, this.scrollEl, this.messageElements));

  private onVirtualRange = (event: CustomEvent<LyraVirtualListRange>): void => {
    if (event.composedPath()[0] === this.listenedVirtualList) this.visibleRange.set(event.detail);
  };

  /** A new scroll target ends what an earlier one or a gesture still wanted. */
  private replaceScroll(): void {
    this.clearKeyboardScrollIntent();
    this.clearUserIntent();
    this.landing = false;
    this.pendingScrollBehavior = undefined;
    this.released.forget();
  }

  private releaseFollow(): void {
    this.replaceScroll();
    this.setReadingAnchor(undefined);
    this.released.hold(this.virtualListEl?.scrollContainer ?? this.scrollEl);
    this.follow = false;
  }

  /** Positions a followed transcript after a layout change: at the end, or at the unread divider
   *  until its opening position is final. */
  private followLayout(): void {
    const el = this.scrollEl;
    if (this.landing && this.contentSizeMeasured && el && !this.listenedVirtualList && this.messageElements.length > 0) {
      this.landed = true;
      if (this.effectiveUnreadStartIndex === null) this.landing = false;
      else if (this.unreadDividerTop !== null) {
        // The style write comes before the scroll and every read, so one layout covers them all.
        this.setReadingAnchor(undefined);
        el.scrollTo({ top: this.unreadDividerTop, behavior: 'auto' });
        this.landingPosition = { top: el.scrollTop, height: el.scrollHeight };
        this.reachedEdges = this.edgesOf(el);
        return;
      }
    }
    if (!this.landAtUnreadRow()) this.performScrollToEnd('auto');
  }

  /** Opens a slotted virtual list at its first unread row. `false` when the end is the place to be. */
  private landAtUnreadRow(): boolean {
    const list = this.listenedVirtualList;
    const count = list ? virtualCount(list) : 0;
    if (!this.landing || !list || count === 0) return false;
    const unread = this.effectiveUnreadStartIndex;
    if (unread === null || unread >= count || (this.landed && this.landingCount !== count)) {
      this.landed = true;
      this.landing = false;
      return false;
    }
    this.landed = true;
    this.landingCount = count;
    this.setReadingAnchor(undefined);
    list.scrollToIndex(unread, { align: 'start', behavior: 'auto' });
    const el = list.scrollContainer;
    if (el) {
      this.landingPosition = { top: el.scrollTop, height: el.scrollHeight };
      this.reachedEdges = this.edgesOf(el);
    }
    return true;
  }

  private edgesOf(el: HTMLElement): { start: boolean; end: boolean } {
    const threshold = this.effectiveBottomThreshold;
    return {
      start: el.scrollTop <= threshold,
      end: el.scrollHeight - el.scrollTop - el.clientHeight <= threshold,
    };
  }

  private setReadingAnchor(anchor: ReadingAnchor | undefined): void {
    const owned = anchor?.owned === true;
    if (owned !== (this.readingAnchor?.owned === true)) {
      this.scrollEl?.style.setProperty('overflow-anchor', owned ? 'none' : '');
    }
    this.readingAnchor = anchor;
    this.correctedTop = undefined;
  }

  /** Remembers the message at the reading position. Native scroll anchoring stays in charge of it
   *  except at offset 0, where it never acts, and in an engine where it was seen not to act. */
  private trackReadingAnchor(): void {
    const el = this.scrollEl;
    const content = this.contentEl;
    if (!el || !content || this.listenedVirtualList) return;
    // An empty transcript has no reading position, so nothing needs a layout.
    if (!this.readingAnchor && this.messageElements.length === 0) return;
    const { scrollTop } = el;
    const contentHeight = content.offsetHeight;
    const anchor = this.readingAnchor;
    const moved = anchor ? scrollTop - anchor.scrollTop : 0;
    if (anchor && Math.abs(moved) < 1) return;
    const view = el.getBoundingClientRect();
    // Measure the full transcript. Rounding the viewport's offsetHeight can compound over many screens.
    const { scale } = layoutAxisExtent(content, 'height');
    if (anchor?.owned && contentHeight !== anchor.contentHeight && this.followUncorrectedScroll(anchor, moved, view, scale)) {
      // Scrolled after a change that is not corrected yet.
      anchor.scrollTop = scrollTop;
      return;
    }
    const reading = findReadingRow(this.messageElements, view);
    this.setReadingAnchor(reading && {
      message: reading.element,
      above: reading.above.map(row => ({ row, height: boundingRectOf(row).height / scale })),
      offset: (boundingRectOf(reading.element).top - view.top) / scale,
      scrollTop,
      contentHeight,
      owned: scrollTop < 1 || this.nativeAnchoringInert,
    });
  }

  /**
   * Takes a scroll into account that arrived together with a change of the transcript; `false` when
   * the remembered message no longer stands for the position. A reader's scroll is relative, so it
   * moves the message's place. The application's own scroll is absolute: one that brought the message
   * back near its old place already is the correction, and one that went elsewhere sets a new place.
   */
  private followUncorrectedScroll(anchor: ReadingAnchor, moved: number, view: DOMRect, scale: number): boolean {
    const left = Math.abs((boundingRectOf(anchor.message).top - view.top) / scale - anchor.offset);
    const length = Math.abs(moved);
    const height = view.height / scale;
    const restored = left < length - 1 && left < height;
    const byReader = this.pendingUserIntent || this.keyboardScrollIntent !== undefined || this.scrollbarDragActive;
    // The momentum of a touch scroll goes on without a gesture, in steps shorter than half the view.
    if (byReader || (!restored && length <= height / 2)) {
      anchor.offset -= moved;
      return true;
    }
    return restored;
  }

  /** Runs after layout and before paint: puts the remembered message back where the reader had it. */
  private keepReadingPosition(): void {
    const el = this.scrollEl;
    const content = this.contentEl;
    const contentHeight = content?.offsetHeight;
    if (!el || !content || !contentHeight) return;
    const anchor = this.readingAnchor;
    const rect = anchor && boundingRectOf(anchor.message);
    const view = el.getBoundingClientRect();
    const { scale } = layoutAxisExtent(content, 'height');
    const before = el.scrollTop;
    const moved = anchor ? before - anchor.scrollTop : 0;
    if (
      !anchor || !rect?.height || !isInTranscript(this.messageElements, anchor.message) ||
      // Native anchoring already corrected this change, or the reader or the application scrolled. The
      // event of such a scroll may still be to come.
      (Math.abs(moved) >= 1 && !(anchor.owned && this.followUncorrectedScroll(anchor, moved, view, scale)))
    ) {
      this.setReadingAnchor(undefined);
      this.trackReadingAnchor();
      return;
    }
    for (const above of anchor.above) {
      const height = isConnectedOf(above.row) ? boundingRectOf(above.row).height / scale : 0;
      if (height > 0) anchor.offset += height - above.height;
      above.height = height;
    }
    const delta = (rect.top - view.top) / scale - anchor.offset;
    if (Math.abs(delta) >= 1) {
      if (!anchor.owned) {
        // Native anchoring may hold a row above the message instead, and is then not to blame.
        if (anchor.above.length === 0) this.nativeAnchoringInert = true;
        this.setReadingAnchor({ ...anchor, owned: true });
        this.keepReadingPosition();
        return;
      }
      el.scrollTo({ top: before + delta, behavior: 'instant' });
      if (el.scrollTop !== before) this.correctedTop = el.scrollTop;
    }
    anchor.scrollTop = el.scrollTop;
    anchor.contentHeight = contentHeight;
  }

  private performScrollToEnd(behavior: ScrollBehavior): void {
    // A followed end is not a reader's arrival.
    this.reachedEdges = { start: false, end: true };
    this.setReadingAnchor(undefined);
    const resolved = motionScrollBehavior(this, behavior);
    const list = this.listenedVirtualList;
    if (list) {
      const count = virtualCount(list);
      if (count > 0) list.scrollToIndex(count - 1, { align: 'end', behavior: resolved });
      return;
    }
    const el = this.scrollEl;
    if (!el) return;
    this.followedHeight = el.scrollHeight;
    el.scrollTo({ top: this.followedHeight, behavior: resolved });
  }

  private get totalCount(): number {
    const list = this.listenedVirtualList;
    return list ? virtualCount(list) : this.messageElements.length;
  }

  private readonly messagesInRow = new WeakMap<HTMLElement, HTMLCollectionOf<Element>>();

  /** Slotted rows that are, or wrap, no `<lr-chat-message>` (a date line, a tool call) are not
   *  counted beside messages. A transcript built from other elements counts every row. */
  private get unreadCount(): number {
    const unreadStartIndex = this.effectiveUnreadStartIndex;
    if (unreadStartIndex == null) return 0;
    if (!this.listenedVirtualList) {
      const message = tag('chat-message');
      // The collection is live: an unchanged row answers from it without another search.
      const isMessage = (row: HTMLElement): boolean => {
        if (localNameOf(row) === message) return true;
        let inside = this.messagesInRow.get(row);
        if (!inside) this.messagesInRow.set(row, inside = elementsByTagNameOf(row, message));
        return inside.item(0) !== null;
      };
      const rows = this.messageElements;
      const unread = rows.slice(unreadStartIndex);
      const messages = unread.filter(isMessage).length;
      return messages > 0 || rows.some(isMessage) ? messages : unread.length;
    }
    return Math.max(0, this.totalCount - unreadStartIndex);
  }

  private pillLabel(count: number): string {
    if (count <= 0) return this.localize('jumpToLatest');
    return this.localize('newMessagesCount', undefined, {
      count: this.formatLocaleNumber(count),
      pluralCount: count,
    });
  }

  private updateUnreadDividerPosition(): void {
    const unreadStartIndex = this.effectiveUnreadStartIndex;
    if (this.listenedVirtualList || unreadStartIndex == null) {
      if (this.unreadDividerTop !== null) this.unreadDividerTop = null;
      if (this.unreadBoundaryEl) this.syncSemanticUnreadBoundary();
      return;
    }
    const content = this.contentEl;
    const children = this.messageElements;
    const target = children[unreadStartIndex];
    if (!target || !content) {
      if (this.unreadDividerTop !== null) this.unreadDividerTop = null;
      if (this.unreadBoundaryEl) this.syncSemanticUnreadBoundary();
      return;
    }
    // Read all geometry before inserting or updating the out-of-flow semantic separator so light-DOM
    // mutations never invalidate layout ahead of the getBoundingClientRect() calls.
    //
    // `offsetTop`/`offsetParent` don't cross the shadow boundary the way this needs: a slotted
    // (light-DOM) row's offsetParent search only walks its light-DOM ancestors, which stops at
    // this host element itself -- it never reaches the shadow-side [part="content"] this divider
    // is actually positioned against, so it can land pixels off depending on the host's own box.
    // A getBoundingClientRect() delta is well-defined regardless of that boundary and, since both
    // rects move together by the same amount when the scroll container scrolls, is unaffected by
    // the current scroll position.
    //
    // With a `--lr-chat-viewport-gap` (or any other space between the rows), the divider is
    // centred in the space above the first unread row rather than straddling that row's own top
    // edge. Rows that touch keep the previous position exactly, since both edges then coincide.
    const targetTop = boundingRectOf(target).top;
    const previous = children[unreadStartIndex - 1];
    const previousBottom = previous && boundingRectOf(previous).bottom;
    const bounds = content.getBoundingClientRect();
    const boundaryTop =
      previousBottom !== undefined && previousBottom < targetTop
        ? finiteMidpoint(previousBottom, targetTop)
        : targetTop;
    const nextTop = (boundaryTop - bounds.top) / layoutAxisExtent(content, 'height', bounds).scale;
    if (this.unreadDividerTop !== nextTop) this.unreadDividerTop = nextTop;
    this.syncSemanticUnreadBoundary(target);
  }

  private syncSemanticUnreadBoundary(target?: HTMLElement): void {
    if (!target || this.listenedVirtualList) {
      this.unreadBoundaryEl?.remove();
      this.unreadBoundaryEl = undefined;
      return;
    }
    const parent = parentNodeOf(target);
    if (!parent) return;
    const boundary = this.unreadBoundaryEl ?? this.ownerDocument.createElement('div');
    if (!boundary.hasAttribute('data-lr-chat-viewport-unread-boundary')) {
      boundary.setAttribute('data-lr-chat-viewport-unread-boundary', '');
    }
    if (boundary.getAttribute('role') !== 'separator') {
      boundary.setAttribute('role', 'separator');
    }
    const label = this.localize('newMessages');
    if (boundary.getAttribute('aria-label') !== label) {
      boundary.setAttribute('aria-label', label);
    }
    const targetSlot = attributeOf(target, 'slot');
    if (targetSlot === null) {
      if (boundary.hasAttribute('slot')) boundary.removeAttribute('slot');
    } else if (attributeOf(boundary, 'slot') !== targetSlot) {
      boundary.setAttribute('slot', targetSlot);
    }
    if (boundary.parentNode !== parent || boundary.nextSibling !== target) parent.insertBefore(boundary, target);
    this.unreadBoundaryEl = boundary;
    this.knownProjectedNodes.add(boundary);
  }

  private markUserIntent = (): void => {
    this.clearKeyboardScrollIntent();
    this.released.end(this.listenedVirtualList?.scrollContainer ?? this.scrollEl);
    this.pendingUserIntent = true;
    this.cancelPendingUserIntentExpiry();
    // A gesture that actually produced a scroll is consumed by onScroll()/onVirtualScroll()
    // well within two animation frames -- slotted mode's own [part="scroll"] fires 'scroll'
    // directly off the native scroll; virtual mode's longest chain is one requestAnimationFrame
    // (the slotted list's own scroll-coalescing) plus a Lit microtask update, both of which land
    // inside the *first* of these two frames with room to spare. A gesture that changed nothing
    // (e.g. wheel-down while already at the bottom, in virtual mode) never fires either handler,
    // so nothing else would ever clear the flag -- proactively dropping it here, rather than
    // waiting out a generous wall-clock timeout, closes the window during which an unrelated
    // event arriving soon after (e.g. the next streamed-token append, which can land far sooner
    // than any timeout long enough to be safe for a genuine gesture) would misattribute itself as
    // user-caused and release `follow`.
    if (!this.isConnected || !this.ownerDocument.defaultView) {
      this.pendingUserIntent = false;
      return;
    }
    this.pendingUserIntentExpiryFrame.schedule(() => {
      this.pendingUserIntentExpiryFrame.schedule(() => {
        this.pendingUserIntent = false;
      });
    });
  };

  private readonly passiveIntent = { handleEvent: () => this.markUserIntent(), passive: true };

  private cancelPendingUserIntentExpiry(): void {
    this.pendingUserIntentExpiryFrame.cancel();
  }

  /** Clears the pending user-intent flag and cancels its proactive expiry, if one is still
   *  scheduled. */
  private clearUserIntent(): void {
    this.pendingUserIntent = false;
    this.cancelPendingUserIntentExpiry();
  }

  /** Consumes the pending user-intent flag, returning whatever it held. Always clears it (and its
   *  proactive expiry, if still pending). */
  private consumeUserIntent(): boolean {
    const wasPending = this.pendingUserIntent;
    this.clearUserIntent();
    return wasPending;
  }

  private onPointerDown = (event: PointerEvent): void => {
    const scroll = this.listenedVirtualList?.scrollContainer ?? this.scrollEl;
    const view = this.ownerDocument.defaultView;
    if (!scroll || !view || event.button !== 0 || event.composedPath()[0] !== scroll) return;
    const computed = view.getComputedStyle(scroll);
    const borderLeft = Number.parseFloat(computed.borderLeftWidth) || 0;
    const borderRight = Number.parseFloat(computed.borderRightWidth) || 0;
    const gutter = scroll.offsetWidth - scroll.clientWidth - borderLeft - borderRight;
    if (gutter <= 0) return;
    const rect = scroll.getBoundingClientRect();
    const inGutter =
      computed.direction === 'rtl'
        ? event.clientX <= rect.left + borderLeft + gutter
        : event.clientX >= rect.right - borderRight - gutter;
    if (!inGutter) return;
    // The drag owns scrolling from here; a key pressed earlier must not claim its movement.
    this.clearKeyboardScrollIntent();
    this.released.end(scroll);
    this.scrollbarDragActive = true;
    const owner = this.ownerDocument.defaultView;
    if (!owner || this.scrollbarDragWindow === owner) return;
    this.releaseScrollbarDragListeners();
    this.scrollbarDragWindow = owner;
    this.scrollbarDragRelease = listenUntilPointerEnd(owner, this.onPointerUp, { lostCapture: true });
  };

  private onPointerUp = (): void => {
    this.scrollbarDragActive = false;
    this.releaseScrollbarDragListeners();
  };

  private releaseScrollbarDragListeners(): void {
    this.scrollbarDragRelease?.();
    this.scrollbarDragRelease = undefined;
    this.scrollbarDragWindow = undefined;
  }

  private clearKeyboardScrollIntent(): void {
    this.keyboardScrollIntent?.cleanup();
    this.keyboardScrollIntent = undefined;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    this.clearKeyboardScrollIntent();
    const owner = this.listenedVirtualList?.scrollContainer ?? this.scrollEl;
    const win = this.ownerDocument.defaultView;
    if (shouldIgnoreNavigationKey(e) || !owner || !win) return;
    if (/^(?:End|PageDown|ArrowDown| )$/.test(e.key) && !keyEventOwnedByInnerControl(e, { container: owner })) this.released.end(owner);
    if (e.key !== 'PageUp' && e.key !== 'ArrowUp' && e.key !== 'Home' && !(e.key === ' ' && e.shiftKey)) return;
    if (keyEventOwnedByInnerControl(e, { container: owner })) return;
    for (const target of e.composedPath()) {
      if (target === owner) break;
      if (isHtmlElement(target) && target.scrollHeight > target.clientHeight && /^(auto|scroll)$/.test(win.getComputedStyle(target).overflowY)) return;
    }
    if (e.isTrusted && owner.scrollTop <= 0) return;
    this.markUserIntent();
    // Synthetic gestures retain only the short wheel/touch lease. Native keyboard motion
    // may start later, then cross the bottom threshold over several animation frames.
    if (!e.isTrusted || owner.scrollTop <= 0) return;
    let settlement: number | undefined;
    let settlingAt: number | undefined;
    let startDeadline: number | undefined;
    const cancelSettlement = (): void => {
      if (settlement !== undefined) win.cancelAnimationFrame(settlement);
      settlement = undefined;
      settlingAt = undefined;
    };
    const finish = (): void => {
      if (this.keyboardScrollIntent !== intent) return;
      this.clearKeyboardScrollIntent();
      if (intent.heldFollow) this.scheduleGrowthTick();
    };
    const stable = (position: number, frames: number): void => {
      settlingAt = position;
      settlement = win.requestAnimationFrame(() => {
        settlement = undefined;
        settlingAt = undefined;
        if (this.keyboardScrollIntent !== intent) return;
        // A position that moved without rearming the quiet timer (back to the start, for example)
        // has no other event left to settle this gesture.
        if (owner.scrollTop !== position) {
          if (startDeadline === undefined) stable(owner.scrollTop, 2);
          return;
        }
        if (frames > 1) stable(position, frames - 1);
        else finish();
      });
    };
    const settled = (): void => {
      if (!intent.moved && owner.scrollTop >= intent.start) return;
      // A previous scroll's queued scrollend can arrive during the first step of the
      // new native animation. Confirm that its position really stopped changing.
      cancelSettlement();
      stable(owner.scrollTop, 2);
    };
    const intent = {
      owner, event: e, start: owner.scrollTop, height: owner.scrollHeight, viewport: owner.clientHeight,
      moved: false, last: owner.scrollTop, heldFollow: false,
      moving: (position: number) => {
        // A virtual list relays its scroll one frame late, so the notification for the final step
        // can arrive after 'scrollend' already started confirming that same position; restarting
        // there would keep the settled gesture attributed to the keyboard for another 200ms.
        if (settlement !== undefined && settlingAt === position) return;
        win.clearTimeout(startDeadline);
        cancelSettlement();
        startDeadline = win.setTimeout(() => {
          startDeadline = undefined;
          cancelSettlement();
          stable(owner.scrollTop, 2);
        }, 200);
      },
      cleanup: () => {
        win.clearTimeout(startDeadline);
        cancelSettlement();
        owner.removeEventListener('scrollend', settled);
        owner.removeEventListener('focusout', finish);
      },
    };
    this.keyboardScrollIntent = intent;
    // Bound a native default that is canceled without producing a scroll event. This
    // is an attribution deadline, not a guarantee about browser animation latency.
    startDeadline = win.setTimeout(finish, 500);
    owner.addEventListener('scrollend', settled);
    owner.addEventListener('focusout', finish);
  };

  private onScroll = (): void => {
    const list = this.listenedVirtualList;
    const el = list ? list.scrollContainer : this.scrollEl;
    if (!el) return;
    if (!list) this.visibleRange.update();
    const keyboard = this.keyboardScrollIntent;
    // A shorter transcript lowers the position by itself; one that grows below the reader never does.
    const sameGeometry = keyboard?.owner === el && !keyboard.event.defaultPrevented && el.scrollHeight >= keyboard.height && keyboard.viewport === el.clientHeight;
    if (keyboard && !sameGeometry) {
      this.clearKeyboardScrollIntent();
      this.clearUserIntent();
    }
    const keyboardCaused = sameGeometry && el.scrollTop < keyboard.start;
    if (keyboardCaused && el.scrollTop !== keyboard.last) {
      keyboard.moved = true;
      keyboard.last = el.scrollTop;
      keyboard.moving(el.scrollTop);
    }
    const edges = this.edgesOf(el);
    const corrected = this.correctedTop !== undefined && Math.abs(el.scrollTop - this.correctedTop) < 1;
    this.correctedTop = undefined;
    const held = this.released.holds(el, corrected);
    const atBottom = edges.end && !held;
    if (corrected) {
      // Keeping the reading position is not a reader's arrival and never re-engages `follow`.
      this.reachedEdges = edges;
      return;
    }
    // Before the reach events: a listener may prepend history synchronously. Skip while actively
    // following at the bottom (and not at the start edge), where the next follow scroll would
    // immediately discard the anchor anyway.
    if (!this.follow || !atBottom || edges.start) this.trackReadingAnchor();
    this.trackReachedEdges(edges.start, edges.end);
    // Any move away from the divider the transcript opened at, without a layout change, is a reader's.
    const landing = this.landing ? this.landingPosition : undefined;
    const leftLanding = landing !== undefined && landing.height === el.scrollHeight && Math.abs(el.scrollTop - landing.top) >= 1;
    if (leftLanding) this.landing = false;
    if (atBottom) {
      this.clearUserIntent();
      if (!this.follow) {
        this.userFollowChange = true;
        this.follow = true;
      }
      return;
    }
    const userCaused = this.consumeUserIntent() || keyboardCaused || this.scrollbarDragActive || leftLanding;
    if (userCaused && this.follow) {
      this.landing = false;
      this.clearKeyboardScrollIntent();
      this.userFollowChange = true;
      this.follow = false;
    }
  };

  /** Emits on arrival only, so a prepend at the start never re-requests itself. */
  private trackReachedEdges(start: boolean, end: boolean): void {
    const previous = this.reachedEdges;
    this.reachedEdges = { start, end };
    if (!previous) return;
    if (start && !previous.start) this.emit('lr-reach-start', null);
    if (end && !previous.end) this.emit('lr-reach-end', null);
  }

  /** A correction by the list can take the view away from an edge. The next arrival there counts again. */
  private leaveCorrectedEdges(list: LyraVirtualList): void {
    const el = list.scrollContainer;
    if (!el || !this.reachedEdges) return;
    const { start, end } = this.edgesOf(el);
    this.reachedEdges = { start: this.reachedEdges.start && start, end: this.reachedEdges.end && end };
  }

  private onJumpClick = (): void => {
    if (!this.follow) this.userFollowChange = true;
    this.scrollToBottom();
  };

  private onVirtualScroll = (e: Event): void => {
    if (e.composedPath()[0] === this.listenedVirtualList) this.onScroll();
  };

  private onSlotChange = (event: Event): void => {
    this.messageElementsCache = null;
    if (this.onlyAddedMessages(event)) return;
    this.announceNewProjectedNodes();
    const wasVirtual = !!this.listenedVirtualList;
    this.armObservers();
    // `[part="base"]`'s `data-virtual` marker and the unread count of the pill are computed in
    // render() from the projected children, and a slot assignment change alone schedules no update.
    if (!!this.listenedVirtualList !== wasVirtual || (!this.follow && this.effectiveUnreadStartIndex !== null)) {
      this.requestUpdate();
    }
  };

  /** Whether this slotchange only reports children that the mutation observer, which runs first, has
   *  handled. Checking every message again would make a growing transcript cost more per message. */
  private onlyAddedMessages(event: Event): boolean {
    const slot = this.contentSlot;
    // The event of a forwarded slot has that slot as its target.
    const only = event.target === slot && this.listenedVirtualList === null && this.hasSeveralMessages &&
      this.sawAddition && !this.sawOtherChange;
    this.sawAddition = false;
    this.sawOtherChange = false;
    return only;
  }

  private scheduleGrowthTick(): void {
    if (this.growthFrame.pending) return;
    this.growthFrame.schedule(() => {
      const list = this.listenedVirtualList;
      this.released.resized(list?.scrollContainer);
      // An empty list has no range to report.
      if (list && virtualCount(list) === 0) this.visibleRange.set(null);
      this.updateUnreadDividerPosition();
      const keyboard = this.keyboardScrollIntent;
      // Following now would pull back a reader whose key press is still scrolling up.
      if (this.follow && keyboard && !keyboard.event.defaultPrevented) keyboard.heldFollow = true;
      else if (this.follow) this.followLayout();
      if (!this.follow || this.effectiveUnreadStartIndex !== null) this.requestUpdate();
    });
  }

  /**
   * A projected node's announcement text. `composedAccessibilityText()` computes an accessible
   * *name*: a subtree rooted at an element that names itself via `aria-label` (e.g.
   * `<lr-chat-message>`'s internal `role="article"` bubble, named after the message author)
   * correctly stops there per ARIA accname semantics and never descends into its own content --
   * exactly right for naming that landmark, but wrong for announcing a new chat message, where the
   * actual composed (slotted) content is what a listener needs to hear alongside the author label.
   * For a node with its own shadow root, also walk its light-DOM content directly -- bypassing the
   * shadow tree's name-bearing landmark entirely -- and append whatever text that surfaces which
   * the name-only pass didn't already include. Plain elements (no shadow root, e.g. the `<details>`
   * and `<img>` cases this same sink announces) are unaffected: `composedAccessibilityText(node)`
   * already walks their own light DOM directly, so there is nothing separate to add.
   */
  private announcementTextFor(node: Node): string {
    const primary = composedAccessibilityText(node);
    if (nodeTypeOf(node) !== Node.ELEMENT_NODE || !shadowRootOf(node)) return primary;
    const content = composedAccessibilityText(childNodesOf(node));
    const normalizedPrimary = primary.replace(/\s+/g, ' ').trim();
    const normalizedContent = content.replace(/\s+/g, ' ').trim();
    if (!normalizedContent || normalizedPrimary.includes(normalizedContent)) return primary;
    return primary ? `${primary} ${content}` : content;
  }

  private onContentMutations = (records: MutationRecord[]): void => {
    let hasContentChange = false;
    for (const record of records) {
      if (record.addedNodes) {
        for (const node of record.addedNodes) {
          if (!isUnreadBoundaryNode(node)) {
            hasContentChange = true;
            break;
          }
        }
      }
      if (!hasContentChange && record.removedNodes) {
        for (const node of record.removedNodes) {
          if (!isUnreadBoundaryNode(node)) {
            hasContentChange = true;
            break;
          }
        }
      }
      if (hasContentChange) break;
    }
    if (hasContentChange) {
      this.messageElementsCache = null;
      if (this.landed) this.landing = false;
      this.scheduleGrowthTick();
    }
    const sink = this.announcementSink;
    const slot = this.contentSlot;
    for (const record of records) {
      if (record.removedNodes?.length) this.sawOtherChange = true;
      for (const node of record.addedNodes ?? []) {
        if (slot && nodeTypeOf(node) === Node.ELEMENT_NODE && assignedSlotOf(node) === slot) {
          this.sawAddition = true;
          if (!sink && !isUnreadBoundaryNode(node)) this.knownProjectedNodes.add(node);
        }
        if (!sink) continue;
        if (this.knownProjectedNodes.has(node) || isUnreadBoundaryNode(node)) {
          continue;
        }
        this.knownProjectedNodes.add(node);
        // A node added and removed again within one observer batch is still listed here.
        if (parentNodeOf(node) !== this) continue;
        this.announceProjectedNode(node, sink);
      }
    }
  };

  /**
   * Announces one newly projected node. A custom-element child observed before its own first
   * render (a message created and appended in one step) exposes no accessible text yet: its
   * slotted content is not part of the composed tree until its shadow root renders a slot. That
   * node is already recorded as known, so retry exactly once after it is defined and has finished
   * its pending update, provided it is still a direct child and announcements are still enabled.
   */
  private announceProjectedNode(node: Node, sink: AnnouncementSink): void {
    if (this.effectiveLiveSettle !== null) {
      this.trackSettlingNode(node);
      return;
    }
    const text = this.announcementTextFor(node).replace(/\s+/g, ' ').trim();
    if (text) {
      sink.announce(text);
      return;
    }
    if (nodeTypeOf(node) === Node.ELEMENT_NODE && localNameOf(node).includes('-')) {
      void this.announceAfterRender(node as Element, sink, this.announcementGeneration);
    }
  }

  private async announceAfterRender(node: Element, sink: AnnouncementSink, generation: number): Promise<void> {
    const current = () =>
      generation === this.announcementGeneration &&
      this.isConnected &&
      (parentNodeOf(node) === this || this.messageElements.includes(node as HTMLElement));
    const registry = ownRegistry(node);
    try {
      if (!matchesOf(node, ':defined') && registry && !registry.get(localNameOf(node))) {
        await registry.whenDefined(localNameOf(node));
        if (!current()) return;
      }
      const pending = (node as Element & { updateComplete?: unknown }).updateComplete;
      if (
        pending === null ||
        (typeof pending !== 'object' && typeof pending !== 'function') ||
        typeof (pending as { then?: unknown }).then !== 'function'
      ) return;
      await (pending as PromiseLike<unknown>);
    } catch {
      return;
    }
    if (!current()) return;
    const text = this.announcementTextFor(node).replace(/\s+/g, ' ').trim();
    if (text) sink.announce(text);
  }

  /** `liveSettle` normalized to a timer delay, or `null` while the settle mode is off. */
  private get effectiveLiveSettle(): number | null {
    return this.liveSettle == null ? null : finiteDuration(this.liveSettle, 1000, 50);
  }

  private trackSettlingNode(node: Node): void {
    const owner = this.ownerDocument.defaultView;
    if (!owner) return;
    const entry = { text: null, owner, handle: 0 };
    this.settlingNodes.set(node, entry);
    this.scheduleSettleSample(node, entry);
  }

  private scheduleSettleSample(node: Node, entry: SettlingNodeEntry): void {
    const delay = this.effectiveLiveSettle;
    if (delay === null) {
      this.settlingNodes.delete(node);
      return;
    }
    entry.handle = entry.owner.setTimeout(() => this.sampleSettlingNode(node), delay);
  }

  /**
   * One settle sample. Polling, rather than a subtree MutationObserver, is what lets this follow
   * text a child renders inside its own shadow root (a streaming-text element's content is a
   * property rendered into shadow DOM, invisible to light-DOM mutation records). The text must
   * match the previous sample exactly, so it has been stable for at least one full delay.
   */
  private sampleSettlingNode(node: Node): void {
    const entry = this.settlingNodes.get(node)!;
    const sink = this.announcementSink;
    if (
      !sink ||
      !this.isConnected ||
      this.ownerDocument.defaultView !== entry.owner ||
      !(parentNodeOf(node) === this || this.messageElements.includes(node as HTMLElement))
    ) {
      this.settlingNodes.delete(node);
      return;
    }
    // `aria-busy` markup that nobody clears must not hold the announcement open indefinitely: after
    // a bounded run of busy samples the current text is announced like any other settled text. A
    // streaming message ends by its status, however long it streams or pauses.
    const streaming = this.reportsStreaming(node);
    entry.busy = !streaming && this.reportsBusy(node) ? (entry.busy ?? 0) + 1 : 0;
    if (streaming || (entry.busy > 0 && entry.busy <= MAX_BUSY_SETTLE_SAMPLES)) {
      entry.empty = 0;
      entry.text = null;
      this.scheduleSettleSample(node, entry);
      return;
    }
    const text = this.announcementTextFor(node).replace(/\s+/g, ' ').trim();
    if (text && text === entry.text) {
      this.settlingNodes.delete(node);
      sink.announce(text);
      return;
    }
    if (text === '') {
      entry.empty = (entry.empty ?? 0) + 1;
      if (entry.empty >= MAX_EMPTY_SETTLE_SAMPLES) {
        this.settlingNodes.delete(node);
        return;
      }
    } else {
      entry.empty = 0;
    }
    entry.text = text || null;
    this.scheduleSettleSample(node, entry);
  }

  private reportsStreaming(node: Node): boolean {
    if (nodeTypeOf(node) !== Node.ELEMENT_NODE) return false;
    return matchesOf(node, '[status="streaming"]') || querySelectorOf(node, '[status="streaming"], [streaming]') !== null;
  }

  private reportsBusy(node: Node): boolean {
    if (nodeTypeOf(node) !== Node.ELEMENT_NODE) return false;
    return matchesOf(node, '[aria-busy="true"]') || querySelectorOf(node, '[aria-busy="true"]') !== null;
  }

  private clearSettlingNodes(): void {
    for (const entry of this.settlingNodes.values()) entry.owner.clearTimeout(entry.handle);
    this.settlingNodes.clear();
  }

  private announceNewProjectedNodes(): void {
    const sink = this.announcementSink;
    for (const node of this.messageElements) {
      if (this.knownProjectedNodes.has(node)) continue;
      this.knownProjectedNodes.add(node);
      if (!sink || !this.hasUpdated) continue;
      this.announceProjectedNode(node, sink);
    }
  }

  private armObservers(): void {
    if (!this.isConnected) return;
    const owner = this.ownerDocument.defaultView;
    const list = this.virtualListEl;
    const only = this.messageElements.length === 1 ? this.messageElements[0]! : undefined;
    // An only child that is defined later can turn out to be a list, and its upgrade fires no slotchange.
    if (this.listUpgrade?.child !== only || this.listUpgrade?.owner !== owner) this.listUpgrade = undefined;
    if (!this.listUpgrade && owner && only && localNameOf(only).includes('-') && !matchesOf(only, ':defined')) {
      this.listUpgrade = { child: only, owner };
      const request = new WeakRef(this.listUpgrade);
      const reference = new WeakRef(this);
      void ownRegistry(only)?.whenDefined(localNameOf(only)).then(() => {
        const viewport = reference.deref();
        const pending = request.deref();
        if (!viewport?.isConnected || !pending || viewport.listUpgrade !== pending || viewport.ownerDocument.defaultView !== pending.owner) return;
        viewport.listUpgrade = undefined;
        viewport.messageElementsCache = null;
        if (viewport.virtualListEl !== pending.child) return;
        // Without its rows the list had no opening position yet.
        viewport.landed = false;
        viewport.armObservers();
        viewport.requestUpdate();
      }, () => {});
    }
    // Re-observing an unchanged target delivers another size baseline.
    if (this.observerWindow === owner && this.listenedVirtualList === list) return;
    for (const node of this.messageElements) this.knownProjectedNodes.add(node);
    this.teardownObservers();
    this.reachedEdges = undefined;
    this.observerWindow = owner ?? undefined;
    this.listenedVirtualList = list;
    const generation = ++this.armGeneration;
    if (list) {
      this.withdrawPositionHold = requestPositionHold(list, () => !this.follow, () => this.leaveCorrectedEdges(list));
      list.addEventListener('lr-virtual-scroll', this.onVirtualScroll);
      list.addEventListener('lr-visible-range-change', this.onVirtualRange);
      // Watch the spacer's style: a ResizeObserver on it would trip the list's row-measurement delivery.
      void Promise.resolve(list.updateComplete).then(() => {
        const spacer = list.scrollContainer?.querySelector('[part="spacer"]');
        if (!spacer || generation !== this.armGeneration) return;
        this.contentMutationObserver.observe(spacer, { attributeFilter: ['style', 'data-item-count'] });
        // Reconnect may have missed a count change while the observer was detached.
        this.requestUpdate();
        if (this.follow) this.followLayout();
      }, () => {});
    } else {
      const content = this.contentEl;
      if (content) this.contentResizeObserver.observe(content);
      this.slotMutationObserver.observe(this, { subtree: true, attributeFilter: ['slot'] });
      this.contentMutationObserver.observe(this, { childList: true });
    }
    const scrollEl = this.scrollEl;
    if (scrollEl) this.scrollResizeObserver.observe(scrollEl);
    queueMicrotask(() => {
      if (!this.isConnected || generation !== this.armGeneration) return;
      this.updateUnreadDividerPosition();
    });
  }

  private teardownObservers(): void {
    this.clearKeyboardScrollIntent();
    this.scrollResizeObserver.clear();
    this.contentResizeObserver.clear();
    this.contentMutationObserver.clear();
    this.slotMutationObserver.clear();
    if (this.landed) this.landing = false;
    this.setReadingAnchor(undefined);
    this.followedHeight = undefined;
    this.scrollSizeMeasured = false;
    this.contentSizeMeasured = false;
    this.withdrawPositionHold?.();
    this.listenedVirtualList?.removeEventListener('lr-virtual-scroll', this.onVirtualScroll);
    this.listenedVirtualList?.removeEventListener('lr-visible-range-change', this.onVirtualRange);
    this.listenedVirtualList = undefined;
    this.observerWindow = undefined;
    this.armGeneration++;
    this.growthFrame.cancel();
  }

  override render(): TemplateResult {
    const fallback =
      this.label === '' ? '' : normalizeLabel(this.label) ?? this.localize('chatViewportLabel');
    const label =
      this.accessibleLabel === '' ? '' : normalizeLabel(this.accessibleLabel) ?? fallback;
    // Virtual mode's own layout rules key off this marker rather than `:host(:has(> lr-virtual-list))`:
    // `:has()` is not supported inside `:host()` (Chromium reports
    // `CSS.supports('selector(:host(:has(> em)))')` as false and drops the whole rule).
    const virtual = this.virtualListEl !== null;
    const unread = this.follow ? 0 : this.unreadCount;
    return html`<div part="base" ?data-virtual=${virtual}>
        <div
          part="scroll"
          role="log"
          aria-live="off"
          aria-label=${label}
          tabindex=${virtual ? nothing : '0'}
          @scroll=${this.onScroll}
          @wheel=${this.passiveIntent}
          @touchmove=${this.passiveIntent}
          @pointerdown=${this.onPointerDown}
          @keydown=${this.onKeyDown}
        ><div part="content"
          ><slot @slotchange=${this.onSlotChange}></slot
          >${this.unreadDividerTop != null
            ? html`<div
                part="unread-divider"
                aria-hidden="true"
                style=${styleMap({ top: `${this.unreadDividerTop}px` })}
              >${this.localize('newMessages')}</div>`
            : nothing}</div
        ></div>
        ${!this.follow
          ? html`<button
              part="jump-pill"
              type="button"
              ?data-icon-only=${this.jumpIconOnly}
              aria-label=${this.jumpIconOnly ? this.localize('jumpToLatest') : nothing}
              aria-description=${this.jumpIconOnly && unread > 0 ? this.pillLabel(unread) : nothing}
              @click=${this.onJumpClick}
            >${this.jumpIconOnly ? html`<span class="jump-icon">${chevronIcon()}</span>` : this.pillLabel(unread)}</button>`
          : nothing}
      </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-chat-viewport': LyraChatViewport;
  }
}
