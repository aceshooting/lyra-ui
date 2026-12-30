export type {} from '../../overlays/overlay/tooltip.class.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { declaredDefaultConverter, literalSetConverter, optionalStringConverter } from '../../../internal/converters.js';
import { FlowCanvasCompanionController } from '../../../internal/flow-companion-controller.js';
import { applyComposedFocusRepair, captureComposedFocusRepair, type ComposedFocusRepairSnapshot } from '../../../internal/focus-navigation.js';
import { isKeyboardFocusEvent } from '../../../internal/focus-modality.js';
import { getNumberFormat, getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { finiteCount } from '../../../internal/numbers.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { OwnedTimeout } from '../../../internal/owned-timer.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraTooltip } from '../../overlays/overlay/tooltip.class.js';
import type { ChatMessageRole } from '../chat-message/chat-message.class.js';
import type { LyraChatViewport } from '../chat-viewport/chat-viewport.class.js';
import { styles } from './transcript-minimap.styles.js';
import { firstTurnOf, tickCount, tickOfTurn, turnsInView } from './turn-ticks.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_transcriptFeedInputLimit } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_navigation } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Edge of the transcript the minimap stands at. */
export type TranscriptMinimapPlacement = 'start' | 'end';

/** One turn of the transcript. */
export interface TranscriptMinimapItem {
  id: string;
  title: string;
  /** Plain text below the title in the preview, cut after three lines. */
  snippet?: string | undefined;
  /** Sets the length of the mark only; say who wrote the turn in `title` where that matters. */
  role?: ChatMessageRole | undefined;
  /** Row of the viewport the turn begins at, counted as in its `scrollToMessage()`. Defaults to the
   *  position in `items`; set it when a turn has several rows or the transcript has other rows. */
  index?: number | undefined;
}

export interface TranscriptMinimapSelectDetail {
  id: string;
  /** Position in the array assigned to `items`. */
  index: number;
}

export interface LyraTranscriptMinimapEventMap {
  'lr-turn-select': CustomEvent<TranscriptMinimapSelectDetail>;
}

type MinimapViewport = HTMLElement & Pick<LyraChatViewport, 'observeVisibleRange' | 'scrollToMessage'>;

const isViewport = (element: HTMLElement): element is MinimapViewport => {
  const candidate = element as Partial<MinimapViewport>;
  return typeof candidate.observeVisibleRange === 'function' && typeof candidate.scrollToMessage === 'function';
};

const PLACEMENT = literalSetConverter<TranscriptMinimapPlacement>(['start', 'end'], 'end');

/** Time to move the pointer from a tick onto its preview, in milliseconds. */
const PREVIEW_LEAVE_MS = 200;

/**
 * `<lr-transcript-minimap>` — a narrow column of marks beside an `<lr-chat-viewport>`, one for each
 * turn of a long conversation. Marks of turns in view are highlighted; pointing at a mark or reaching
 * it with the keyboard previews the turn, and activating it scrolls the viewport there.
 *
 * Place it beside the viewport in a flex or grid row, which gives it its height. When there are more
 * turns than fit, neighbouring turns share a mark, which previews and opens the first of them.
 *
 * The turns come from `items`, in transcript order; replace the array to change them. The viewport
 * keeps the messages and the scroll position; this component reads and moves it through
 * `observeVisibleRange()` and `scrollToMessage()` only.
 *
 * `items` keeps a copy of the newest 10,000 turns, of at most 50,000 values altogether. Earlier turns
 * then have no mark, which the first preview and the description of the toolbar say.
 *
 * Hidden where the primary pointer is a finger, whose touch is larger than a mark, unless
 * `show-on-touch` is set.
 *
 * @customElement lr-transcript-minimap
 * @event lr-turn-select - `detail: { id, index }` — a mark was activated. Cancelable: canceling it
 *   leaves the viewport where it is.
 * @csspart base - The `role="toolbar"` column of marks.
 * @csspart tick - The button of a mark, as wide as the minimap.
 * @csspart mark - The visible line of a mark.
 * @csspart mark-in-view - State alias on `mark` while one of its turns is in view.
 * @csspart mark-user - Alias on `mark` for a turn with `role: 'user'`.
 * @csspart mark-assistant - Alias on `mark` for a turn with `role: 'assistant'`.
 * @csspart mark-system - Alias on `mark` for a turn with `role: 'system'`.
 * @csspart tooltip__base - The surface of the preview.
 * @csspart preview - The content of the preview.
 * @csspart preview-title - The title in the preview.
 * @csspart preview-range - The numbers of the turns that share the mark.
 * @csspart preview-snippet - The snippet in the preview.
 * @csspart limit - In the first preview, how many of the turns have a mark when `items` is over the limit.
 * @cssprop [--lr-transcript-minimap-inline-size=1.5rem] - Width of the minimap.
 * @cssprop [--lr-transcript-minimap-mark-size=var(--lr-border-width-medium)] - Thickness of a mark.
 * @cssprop [--lr-transcript-minimap-mark-color=var(--lr-color-border)] - Color of a mark.
 * @cssprop [--lr-transcript-minimap-in-view-color=var(--lr-color-brand)] - Color of a mark in view.
 * @cssprop [--lr-transcript-minimap-hover-inline-size=100%] - Length of a mark under the pointer or
 *   with keyboard focus.
 * @status experimental
 * @since unreleased
 */
export class LyraTranscriptMinimap extends LyraElement<LyraTranscriptMinimapEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    navigation: LYRA_DEFAULT_navigation,
    transcriptFeedInputLimit: LYRA_DEFAULT_transcriptFeedInputLimit,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['items']);
  protected static readonly appendOrderedCollectionProperties = Object.freeze(['items']);

  static override styles = [LyraElement.styles, srOnly, styles];

  /** Id of the `lr-chat-viewport` in the same document or shadow root. It may be added later. */
  @property({ converter: declaredDefaultConverter('') }) for = '';
  /** The viewport itself, where an id cannot reach it. Wins over `for`. */
  @property({ attribute: false }) viewport: LyraChatViewport | null = null;
  /** The turns, in transcript order. */
  @property({ attribute: false }) items: readonly TranscriptMinimapItem[] = [];
  /** The edge of the transcript the minimap stands at. Marks grow, and the preview opens, away from it. */
  @property({ reflect: true, converter: PLACEMENT }) placement: TranscriptMinimapPlacement = 'end';
  /** Accessible name. Unset uses the localized word for navigation. */
  @property({ converter: optionalStringConverter }) label?: string;
  /** The host's `aria-label`, forwarded to the toolbar. Wins over `label`. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  /** Shows the minimap where the primary pointer is a finger, too. */
  @property({ type: Boolean, reflect: true, attribute: 'show-on-touch' }) showOnTouch = false;

  @state() private height = 0;
  @state() private firstInView = -1;
  @state() private lastInView = -1;
  /** The tick that is the tab stop while it has focus. */
  @state() private focusedTick = -1;
  @state() private previewTick = 0;
  @state() private previewOpen = false;

  /** Set while the focused mark is one that a shorter list no longer has. */
  private focusRepair: ComposedFocusRepairSnapshot | null = null;

  @query('[part="base"]') private baseEl?: HTMLElement;

  /** The usable turns with their position in the assigned array. */
  private turns: readonly { readonly item: TranscriptMinimapItem; readonly position: number }[] = [];
  private renderedItems?: readonly TranscriptMinimapItem[];
  private selection = 0;
  private rows: readonly number[] = [];
  private range: { start: number; end: number } | null = null;
  private attached: MinimapViewport | null = null;
  private unsubscribe?: (() => void) | undefined;
  private readonly leaveTimer = new OwnedTimeout(this);
  private readonly resizeObserver = new OwnedResizeObserver(this, () => { this.height = this.clientHeight; });
  private readonly target = new FlowCanvasCompanionController<MinimapViewport>(
    this, isViewport, () => this.attach(), 'chat-viewport',
  );

  override connectedCallback(): void {
    super.connectedCallback();
    this.target.connect();
    this.attach();
    this.resizeObserver.observe(this);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.resizeObserver.clear();
    this.target.disconnect();
    this.attach();
    this.closePreview();
    this.focusedTick = -1;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.target.adopt();
  }

  private attach(): void {
    const own = this.viewport;
    const next = this.isConnected ? (own && isViewport(own) ? own : this.target.target) : null;
    if (next === this.attached) return;
    this.unsubscribe?.();
    this.attached = next;
    this.range = null;
    this.unsubscribe = next?.observeVisibleRange((range) => {
      this.range = range;
      this.updateTurnsInView();
    });
    this.updateTurnsInView();
  }

  private updateTurnsInView(): void {
    const turns = this.range && turnsInView(this.rows, this.range.start, this.range.end);
    this.firstInView = turns?.first ?? -1;
    this.lastInView = turns?.last ?? -1;
  }

  private get ticks(): number {
    return tickCount(this.turns.length, this.height);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('for')) this.target.syncTargetId();
    if (changed.has('viewport')) this.attach();
    if (changed.has('items')) {
      if (!Array.isArray(this.items)) this.items = [];
      const { items } = this;
      this.renderedItems = items;
      const left = (publicCollectionTruncation(this, 'items')?.source ?? items.length) - items.length;
      // An entry that cannot be copied leaves a hole.
      this.turns = items.flatMap((item, index) => item && typeof item === 'object' ? { item, position: left + index } : []);
      this.rows = this.turns.map(({ item, position }) => finiteCount(item.index ?? position));
      this.updateTurnsInView();
    }
    const last = this.ticks - 1;
    if (this.focusedTick > last) {
      this.focusRepair = captureComposedFocusRepair(this, this.baseEl);
      this.focusedTick = this.focusRepair ? last : -1;
    }
    if (this.previewTick > last) this.closePreview();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const buttons = this.baseEl?.children;
    if (this.focusRepair) {
      applyComposedFocusRepair(this.focusRepair, [buttons?.[this.focusedTick] as HTMLElement | undefined, this.baseEl], { preventScroll: true });
      this.focusRepair = null;
    }
    const tooltip = this.renderRoot.querySelector<LyraTooltip>(tag('tooltip'));
    if (!tooltip) return;
    if (this.previewOpen || !tooltip.anchor?.isConnected) tooltip.anchor = (this.previewOpen && buttons?.[this.previewTick]) || null;
    tooltip.open = this.previewOpen;
  }

  private openPreview(tick: number): void {
    this.leaveTimer.cancel();
    this.previewTick = tick;
    this.previewOpen = true;
  }

  private readonly closePreview = (): void => {
    this.leaveTimer.cancel();
    this.previewOpen = false;
  };

  private tickOf(event: Event): number {
    const button = (event.target as Element).closest('button');
    return button ? Array.prototype.indexOf.call(this.baseEl!.children, button) : -1;
  }

  private readonly onPointerOver = (event: PointerEvent): void => {
    const tick = this.tickOf(event);
    if (event.pointerType !== 'touch' && tick >= 0) this.openPreview(tick);
  };

  private readonly keepPreview = (): void => this.leaveTimer.cancel();

  private readonly onPointerLeave = (): void => {
    if (this.previewOpen) this.leaveTimer.schedule(PREVIEW_LEAVE_MS, this.closePreview);
  };

  private readonly onFocusIn = (event: FocusEvent): void => {
    if (this.focusRepair) return;
    this.focusedTick = this.tickOf(event);
    if (this.focusedTick >= 0 && isKeyboardFocusEvent(event)) this.openPreview(this.focusedTick);
  };

  private readonly onFocusOut = (event: FocusEvent): void => {
    if (this.focusRepair || this.baseEl?.contains(event.relatedTarget as Node | null)) return;
    this.focusedTick = -1;
    this.closePreview();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const next = resolveListMove(event, {
      count: this.ticks, current: this.tickOf(event), orientation: 'vertical', wrap: false, clamp: true,
    });
    if (next === null) return;
    event.preventDefault();
    (this.baseEl!.children[next] as HTMLElement).focus({ preventScroll: true });
  };

  private readonly onClick = (event: MouseEvent): void => {
    const { items } = this;
    if (event.defaultPrevented || this.renderedItems !== items) return;
    const tick = this.tickOf(event);
    if (tick < 0) return;
    const turn = firstTurnOf(tick, this.ticks, this.turns.length);
    const { item, position } = this.turns[turn]!;
    const viewport = this.attached;
    const selection = ++this.selection;
    const allowed = this.emit('lr-turn-select', { id: item.id, index: position }, { cancelable: true });
    // A listener can select another turn or replace the transcript before the next update.
    if (allowed.defaultPrevented || selection !== this.selection || items !== this.items ||
        !viewport?.isConnected || viewport !== this.attached || viewport !== (this.viewport ?? this.target.candidate())) return;
    viewport.scrollToMessage(this.rows[turn]!);
  };

  /** The preview is an internal part: its events are not this component's. */
  private readonly onTooltipEvent = (event: Event): void => {
    event.stopPropagation();
    // Escape closes it without this component.
    if (event.type === 'lr-hide' && this.previewOpen) this.closePreview();
  };

  private turnTitle(turn: number): string {
    const { item, position } = this.turns[turn]!;
    return normalizeLabel(item.title) ?? this.formatLocaleNumber(position + 1);
  }

  private get limitNotice(): string | undefined {
    const loss = publicCollectionTruncation(this, 'items');
    if (!loss) return undefined;
    const format = getNumberFormat(this.effectiveLocale);
    return this.localize('transcriptFeedInputLimit', undefined, { count: format.format(loss.retained), total: format.format(loss.source) });
  }

  /** The numbers of the turns behind a mark that stands for several, for example "12–15". */
  private rangeOf(tick: number): string | undefined {
    const first = firstTurnOf(tick, this.ticks, this.turns.length);
    const end = firstTurnOf(tick + 1, this.ticks, this.turns.length);
    if (end - first < 2) return undefined;
    // Not in the TypeScript library this package compiles against.
    const format = getPlainNumberFormat(this.effectiveLocale) as Intl.NumberFormat & { formatRange(start: number, end: number): string };
    return format.formatRange(this.turns[first]!.position + 1, this.turns[end - 1]!.position + 1);
  }

  private renderTick(tick: number, stop: number, from: number, to: number): TemplateResult {
    const turn = firstTurnOf(tick, this.ticks, this.turns.length);
    const { role, snippet } = this.turns[turn]!.item;
    const range = this.rangeOf(tick);
    const inView = tick >= from && tick <= to;
    const parts = ['mark'];
    if (role === 'user') parts.push('mark-user');
    else if (role === 'assistant') parts.push('mark-assistant');
    else if (role === 'system') parts.push('mark-system');
    if (inView) parts.push('mark-in-view');
    // hit-area-exempt: marks share the height of the column; scrolling the transcript reaches every turn as well.
    return html`<button
      type="button"
      part="tick"
      tabindex=${tick === stop ? '0' : '-1'}
      aria-current=${inView && tick === from ? 'true' : 'false'}
      aria-description=${normalizeLabel(snippet) ?? nothing}
      ><span class="sr-only">${this.turnTitle(turn)}${range ? html` <span>${range}</span>` : nothing}</span
      ><span part=${parts.join(' ')}></span></button>`;
  }

  private renderPreview(): TemplateResult {
    const turn = firstTurnOf(this.previewTick, this.ticks, this.turns.length);
    const snippet = normalizeLabel(this.turns[turn]!.item.snippet);
    const limit = this.previewTick === 0 && this.limitNotice;
    const range = this.rangeOf(this.previewTick);
    return html`<div part="preview" aria-hidden="true"
      ><div part="preview-title">${this.turnTitle(turn)}</div
      >${range ? html`<div part="preview-range">${range}</div>` : nothing
      }${snippet ? html`<div part="preview-snippet">${snippet}</div>` : nothing
      }${limit ? html`<div part="limit">${limit}</div>` : nothing}</div>`;
  }

  override render(): TemplateResult {
    const { ticks } = this;
    const turns = this.turns.length;
    const shown = ticks > 0 && this.firstInView >= 0;
    const from = shown ? tickOfTurn(this.firstInView, ticks, turns) : -1;
    const to = shown ? tickOfTurn(this.lastInView, ticks, turns) : -1;
    const stop = this.focusedTick >= 0 ? this.focusedTick : Math.max(0, from);
    const label = this.accessibleLabel ?? normalizeLabel(this.label) ?? this.localize('navigation');
    return html`<div
        part="base"
        role="toolbar"
        tabindex="-1"
        aria-orientation="vertical"
        aria-label=${label}
        aria-description=${this.limitNotice ?? nothing}
        @pointerover=${this.onPointerOver}
        @pointerleave=${this.onPointerLeave}
        @focusin=${this.onFocusIn}
        @focusout=${this.onFocusOut}
        @keydown=${this.onKeyDown}
        @click=${this.onClick}
      >${Array.from({ length: ticks }, (_, tick) => this.renderTick(tick, stop, from, to))}</div
      ><lr-tooltip
        manual
        top-layer
        without-arrow
        label-mode="none"
        exportparts="base:tooltip__base"
        .strings=${this.strings}
        .placement=${this.placement === 'start' ? 'right' : 'left'}
        @pointerenter=${this.keepPreview}
        @pointerleave=${this.onPointerLeave}
        @lr-show=${this.onTooltipEvent}
        @lr-after-show=${this.onTooltipEvent}
        @lr-hide=${this.onTooltipEvent}
        @lr-after-hide=${this.onTooltipEvent}
        >${ticks > 0 && this.previewTick < ticks ? this.renderPreview() : nothing}</lr-tooltip
      >`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-transcript-minimap': LyraTranscriptMinimap;
  }
}
