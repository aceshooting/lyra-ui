import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { assignedConsumerNodes, hasSlotContent } from '../../../internal/slot-content.js';
import { isHandledOrComposingKey } from '../../../internal/key-guards.js';
import { isKeyboardFocusEvent } from '../../../internal/focus-modality.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { bdi } from '../../../internal/bidi.js';
import { composedAccessibilityText } from '../../../internal/accessibility-visibility.js';
import { AccessibleTextController } from '../../../internal/accessible-text-controller.js';
import { reserveOverlayOrder, type OverlayOrderReservation } from '../../../internal/overlay-order.js';
import type { UsageBadgeOverlayHandle } from './usage-badge-overlay-runtime.js';
import { finiteCount } from '../../../internal/numbers.js';
import { styles } from './usage-badge.styles.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { formatShortDuration, safeDurationMs } from '../../../internal/duration.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { callerFormattedText } from '../../../internal/caller-format.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_usageBadgeCostLabel, LYRA_DEFAULT_usageBadgeLabel, LYRA_DEFAULT_usageBadgeLatencyLabel, LYRA_DEFAULT_usageBadgeTokensIn, LYRA_DEFAULT_usageBadgeTokensInLabel, LYRA_DEFAULT_usageBadgeTokensOut, LYRA_DEFAULT_usageBadgeTokensOutLabel, LYRA_DEFAULT_usageBadgeTotalTokensLabel } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_collapse, LYRA_DEFAULT_details, LYRA_DEFAULT_durationMilliseconds, LYRA_DEFAULT_durationSeconds, LYRA_DEFAULT_map, LYRA_DEFAULT_open, LYRA_DEFAULT_popover, LYRA_DEFAULT_tokensIn, LYRA_DEFAULT_tokensOut } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/**
 * `<lr-usage-badge>` — a compact, static resource strip for one message or run: tokens in/out,
 * cost, latency, with a hover or keyboard-focus tooltip breakdown. Purely formatting — this component computes
 * no counts, rates, or prices; every segment is independently optional, and with nothing set,
 * nothing renders at all (not even a focusable/interactive shell).
 *
 * The tooltip reuses `<lr-tool-call-chip>`'s hover/keyboard-focus/Escape/`aria-describedby`
 * contract wholesale: hover and keyboard focus are tracked as independent "keep it open" reasons,
 * so releasing one modality while the other still holds doesn't close it; focus of any kind
 * describes the badge. Keyboard focus means the focused control matches `:focus-visible` and no
 * pointer press preceded it.
 *
 * The built-in latency formatting has no minutes/hours tier (`'{ms}ms'`, or one-decimal seconds
 * above 1000ms) — a host whose latencies commonly exceed a minute sets `formatLatency` to render
 * its own scale instead, in both the visible strip and the tooltip row.
 *
 * An `aria-label` set on the host element (the idiomatic way to name any custom element) wins
 * over the localized default accessible name, same convention as `<lr-tool-call-chip>`'s own
 * `aria-label` precedence.
 *
 * Number abbreviation is `abbreviate`, not `compact`. This badge has no density mode; `compact`
 * (removed in 9.0.0) selected `Intl.NumberFormat`'s `notation: 'compact'` here while meaning
 * visual density on every other component that spells it, so the name was moved to what it
 * actually does. A stale `compact` attribute is inert.
 *
 * Removing cost-text or summary safely omits that content; explicit empty values remain empty and later values restore it. An open tooltip participates in shared Escape ordering even while only hovered, and dismissal preserves focus elsewhere.
 *
 * @customElement lr-usage-badge
 * @slot summary - Visible summary shown when no built-in segment is set. The `summary` property is
 *   its text fallback. A details-only badge without either form of summary remains non-focusable.
 * @slot details - Extra rows appended below the built-in tooltip breakdown (e.g. cache-read
 *   tokens). Interactive descendants are intentionally inert because this is a tooltip, not a
 *   dialog; their accessible text is mirrored into the trigger's tooltip description.
 * @csspart base - The root inline strip (a focusable non-button `role="group"`, only while at
 *   least one segment, or a visible summary with details, has content).
 * @csspart summary - The visible fallback shown when no built-in segment is set.
 * @csspart tokens-in - The `'{count} in'` segment. Only rendered when `tokensIn` is a finite
 *   number.
 * @csspart tokens-out - The `'{count} out'` segment. Only rendered when `tokensOut` is a finite
 *   number.
 * @csspart cost - The verbatim `costText`. Only rendered when set.
 * @csspart latency - The formatted `latencyMs`. Only rendered when it's a finite number.
 * @csspart tooltip - The floating detail breakdown, only meaningful while open.
 * @cssprop [--lr-usage-badge-hover-bg=var(--lr-color-surface-raised)] - Background of the hovered
 *   badge while it is focusable (it reveals a breakdown tooltip).
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-high)] - Shared floating-surface fill,
 * on the anchored breakdown tooltip.
 * @cssprop [--lr-overlay-border=var(--lr-color-border-subtle)] - Shared floating-surface edge
 * colour, on the anchored breakdown tooltip.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Shared floating-surface corner radius, on the
 * anchored breakdown tooltip.
 * @cssprop [--lr-overlay-shadow-anchored=var(--lr-shadow-m)] - Elevation of the anchored surface.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override for the breakdown
 *   tooltip's `fixed` default, read from computed style when it is (re)positioned. Set it once on
 *   `:root`, a theme, or one clipping ancestor to change every unset usage badge beneath it; an
 *   unrecognized value falls back to `fixed`.
 * @status stable
 * @since 4.0.0
 */
export class LyraUsageBadge extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    collapse: LYRA_DEFAULT_collapse,
    details: LYRA_DEFAULT_details,
    durationMilliseconds: LYRA_DEFAULT_durationMilliseconds,
    durationSeconds: LYRA_DEFAULT_durationSeconds,
    map: LYRA_DEFAULT_map,
    open: LYRA_DEFAULT_open,
    popover: LYRA_DEFAULT_popover,
    tokensIn: LYRA_DEFAULT_tokensIn,
    tokensOut: LYRA_DEFAULT_tokensOut,
    usageBadgeCostLabel: LYRA_DEFAULT_usageBadgeCostLabel,
    usageBadgeLabel: LYRA_DEFAULT_usageBadgeLabel,
    usageBadgeLatencyLabel: LYRA_DEFAULT_usageBadgeLatencyLabel,
    usageBadgeTokensIn: LYRA_DEFAULT_usageBadgeTokensIn,
    usageBadgeTokensInLabel: LYRA_DEFAULT_usageBadgeTokensInLabel,
    usageBadgeTokensOut: LYRA_DEFAULT_usageBadgeTokensOut,
    usageBadgeTokensOutLabel: LYRA_DEFAULT_usageBadgeTokensOutLabel,
    usageBadgeTotalTokensLabel: LYRA_DEFAULT_usageBadgeTotalTokensLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, srOnly];

  /** Input tokens. Normalized to a non-negative integer, locale-formatted. Segment omitted
   *  entirely while unset or non-finite. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'tokens-in' }) tokensIn?: number;

  /** Output tokens. Same rules as `tokensIn`. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'tokens-out' }) tokensOut?: number;

  /** Pre-formatted cost (e.g. `"$0.012"`), rendered verbatim. Currency formatting is host domain. */
  @property({ attribute: 'cost-text', converter: declaredDefaultConverter('') }) costText = '';

  /** Latency in milliseconds, formatted with the shared duration algorithm (or `formatLatency`,
   *  when set). */
  // numeric-guard-exempt: safeDurationMs() in internal/duration.ts rejects non-finite values and clamps negatives.
  @property({ converter: blankNumberConverter(undefined), attribute: 'latency-ms' }) latencyMs?: number;

  /** Visible text used when there are no built-in token/cost/latency segments. Required to make a
   *  details-only badge into a discoverable tooltip trigger; the `summary` slot takes precedence. */
  @property({ converter: declaredDefaultConverter('') }) summary = '';

  /** Overrides the shared short-duration rendering of `latencyMs` (`'{ms}ms'`, or one-decimal
   *  seconds above 1000ms — no minutes/hours tier) in both the visible strip and the tooltip row.
   *  Mirrors `<lr-activity-feed>`'s `formatTimestamp` convention. A formatter that throws, or
   *  returns `null`/`undefined`, falls back to the default. */
  @property({ attribute: false }) formatLatency?: (ms: number) => string;

  /** Token counts render via `Intl.NumberFormat` `notation: 'compact'` (e.g. `12345 -> "12K"`)
   *  when set; the tooltip always shows full grouped figures regardless. Named for the number
   *  formatting it selects, not for density: `compact` means visual density on twenty other
   *  components in this library, and this one has no density mode at all. */
  @property({ type: Boolean, reflect: true }) abbreviate = false;

  /**
   * Shows the open breakdown tooltip in the browser top layer wherever the native Popover API
   * exists, so it paints above every page layer whatever the stacking contexts around it. Use it
   * for a badge inside a fixed or sticky header, toolbar or rail with its own `z-index` that a
   * sibling surface stacked higher would otherwise cover: such an ancestor is only a stacking
   * context, not a containing block, so the automatic top-layer escape never applies, and no
   * `z-index` on the tooltip can lift it out of that ancestor's context. While set, the tooltip is
   * placed with the `fixed` strategy whatever `--lr-positioning-strategy` resolves to; no DOM node
   * moves, so anchoring, hover, focus and Escape are unchanged. It leaves the top layer once it
   * closes. Stacking contexts are deliberately not detected automatically. Without native Popover
   * API support the tooltip keeps its ordinary `z-index` stacking. Same contract as
   * `<lr-popover>`'s `top-layer`. Changes apply live while open.
   * @default false
   */
  @property({ type: Boolean, attribute: 'top-layer', reflect: true }) topLayer = false;

  @state() private tooltipOpen = false;
  /** Any focus on the badge describes it, whether or not keyboard focus opened the tooltip. */
  @state() private focusDescribed = false;
  @state() private hasDetailsSlot = false;
  @state() private hasSummarySlot = false;
  @state() private detailsText = '';

  private readonly tooltipId = nextId('usage-badge-tooltip');
  private tooltipOverlay?: UsageBadgeOverlayHandle;
  // Host references (attribute or element reflection) describe only the focusable group.
  private readonly description = new HostDescriptionController(
    this,
    () => (this.hasInteractiveTooltip ? this.renderRoot.querySelector<HTMLElement>('[part="base"]') : null),
  );
  private tooltipRuntime?: typeof import('./usage-badge-overlay-runtime.js');
  private tooltipOrder?: OverlayOrderReservation;
  private tooltipOpening?: { readonly ready: Promise<void>; readonly cancel: () => void };
  private hovering = false;
  private focused = false;
  // Slotted detail rows sit in an inert, usually hidden wrapper, so their accessible text is
  // projected explicitly and refreshed on in-place edits that raise no slotchange.
  private readonly detailsTextObserver = new AccessibleTextController(
    this, ['details'], () => this.syncDetailsText(), [], true, false, false,
  );

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    // A server render sees no light-DOM children at all, so a hydrating badge reproduces the
    // server's slot-less rendering first and picks the slotted content up one update later.
    this.seedFirstRenderState(() => {
      this.hasDetailsSlot = hasSlotContent(this, 'details');
      this.hasSummarySlot = hasSlotContent(this, 'summary');
    });
    if (
      this.hasUpdated &&
      (changed.has('tokensIn') ||
        changed.has('tokensOut') ||
        changed.has('costText') ||
        changed.has('latencyMs') ||
        changed.has('summary')) &&
      !this.hasInteractiveTooltip
    ) {
      this.closeTooltipLifecycle();
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('tooltipOpen')) {
      this.tooltipOverlay?.deactivate({ restoreFocus: false });
      this.tooltipOverlay = undefined;
      if (this.tooltipOpen && this.isConnected) {
        this.tooltipOverlay = this.tooltipRuntime?.activateUsageBadgeOverlay(
          this, () => this.hideTooltip(), this.tooltipOrder, this.topLayer,
        );
        this.tooltipOrder = undefined;
      }
    } else if (changed.has('topLayer') && this.tooltipOpen) {
      this.tooltipOverlay?.setTopLayer(this.topLayer);
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) {
      this.syncSlottedContent();
      this.description.refresh();
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    // Reset so a reconnect (e.g. a drag-drop reparent or a list re-render that detaches and
    // reattaches this node) re-triggers `updated()`'s `tooltipOpen`-driven branch -- without
    // this, `tooltipOpen` stays `true` across the disconnect/reconnect and
    // `changed.has('tooltipOpen')` never fires again, leaving the tooltip rendered open at a
    // stale, frozen position with no live positioner attached. Mirrors `<lr-tool-call-chip>`'s
    // own disconnectedCallback.
    this.closeTooltipLifecycle();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.closeTooltipLifecycle();
    if (this.hasUpdated) this.syncSlottedContent();
    this.description.adopted();
    this.detailsTextObserver.adopted();
  }

  private syncSlottedContent(): void {
    this.hasDetailsSlot = hasSlotContent(this, 'details');
    this.hasSummarySlot = hasSlotContent(this, 'summary');
    this.syncDetailsText();
    if (!this.hasInteractiveTooltip) this.closeTooltipLifecycle();
  }

  private onDetailsSlotChange = (): void => {
    // Presence comes from the light DOM (stable across WebKit's transiently empty assignment
    // snapshots); `detailsText` needs the assigned nodes' accessible text.
    this.hasDetailsSlot = hasSlotContent(this, 'details');
    this.syncDetailsText();
    if (!this.hasInteractiveTooltip) this.closeTooltipLifecycle();
  };

  /** Projects the assigned rows' accessible text (hidden descendants excluded, `aria-label` and
   *  `alt` honored) independently of the closed tooltip around them. Breadth and output are bounded
   *  so arbitrary light-DOM content cannot turn a compact badge update into unbounded work. */
  private syncDetailsText(): void {
    const slot = this.renderRoot?.querySelector<HTMLSlotElement>('slot[name="details"]');
    const assigned = slot ? assignedConsumerNodes(slot).slice(0, 64) : [];
    this.detailsText = composedAccessibilityText(assigned, {
      ancestorBoundary: slot ?? this,
      skipRootAncestorValidation: true,
      requireRendered: false,
      maxCharacters: 4096,
    })
      .replace(/\s+/g, ' ')
      .trim();
  }

  private onSummarySlotChange = (): void => {
    this.hasSummarySlot = hasSlotContent(this, 'summary');
    if (!this.hasInteractiveTooltip) this.closeTooltipLifecycle();
  };

  private get hasTokensIn(): boolean {
    return this.tokensIn != null && Number.isFinite(this.tokensIn);
  }
  private get hasTokensOut(): boolean {
    return this.tokensOut != null && Number.isFinite(this.tokensOut);
  }
  private get hasCost(): boolean {
    return (this.costText ?? '').length > 0;
  }
  /** `latencyMs` normalized to a finite, non-negative duration -- `undefined` while unset or
   *  non-finite (the `latency` segment/tooltip row is omitted entirely). */
  private get validLatencyMs(): number | undefined {
    return safeDurationMs(this.latencyMs) ?? undefined;
  }

  private get hasLatency(): boolean {
    return this.validLatencyMs !== undefined;
  }
  private get hasVisibleContent(): boolean {
    return this.hasTokensIn || this.hasTokensOut || this.hasCost || this.hasLatency;
  }
  private get hasVisibleSummary(): boolean {
    return (this.summary ?? '').trim().length > 0 || this.hasSummarySlot;
  }
  private get hasDisplayContent(): boolean {
    return this.hasVisibleContent || this.hasVisibleSummary;
  }
  private get hasTooltipContent(): boolean {
    return this.hasVisibleContent || this.hasDetailsSlot;
  }
  private get hasInteractiveTooltip(): boolean {
    return this.hasDisplayContent && this.hasTooltipContent;
  }

  private formatTokenCount(n: number): string {
    return getNumberFormat(this.effectiveLocale, this.abbreviate ? { notation: 'compact' } : {}).format(n);
  }
  private formatTokenCountFull(n: number | bigint): string {
    return getNumberFormat(this.effectiveLocale).format(n);
  }
  private localizedDuration(ms: number): string {
    return callerFormattedText(this.formatLatency, [ms], () =>
      formatShortDuration(this.localize.bind(this), this.effectiveLocale, ms));
  }

  private loadTooltipOverlayRuntime(): Promise<typeof import('./usage-badge-overlay-runtime.js')> {
    return import('./usage-badge-overlay-runtime.js');
  }

  protected override getUpdateComplete(): Promise<boolean> {
    if (!this.tooltipOpening) return super.getUpdateComplete();
    return this.waitForTooltipOpening();
  }

  private async waitForTooltipOpening(): Promise<boolean> {
    let complete = await super.getUpdateComplete();
    while (this.tooltipOpening) {
      await this.tooltipOpening.ready;
      complete = await super.getUpdateComplete();
    }
    return complete;
  }

  private cancelTooltipOpening(): void {
    this.tooltipOpening?.cancel();
    this.tooltipOpening = undefined;
    this.tooltipOrder = undefined;
  }

  private showTooltip(): void {
    if (!this.hasInteractiveTooltip || this.tooltipOpen || this.tooltipOpening || !this.isConnected) return;
    const document = this.ownerDocument;
    const order = reserveOverlayOrder(document);
    if (this.tooltipRuntime) {
      this.tooltipOrder = order;
      this.tooltipOpen = true;
      return;
    }
    let settle!: () => void;
    const ready = new Promise<void>((resolve) => { settle = resolve; });
    const opening = { ready, cancel: settle };
    this.tooltipOpening = opening;
    void this.loadTooltipOverlayRuntime().then((runtime) => {
      if (
        this.tooltipOpening !== opening || !this.isConnected || this.ownerDocument !== document ||
        !this.hasInteractiveTooltip || (!this.hovering && !this.focused) ||
        !this.renderRoot.querySelector<HTMLElement>('[part="base"]')?.getClientRects().length
      ) return;
      this.tooltipRuntime = runtime;
      this.tooltipOrder = order;
      this.tooltipOpen = true;
    }, () => undefined).finally(() => {
      if (this.tooltipOpening === opening) this.tooltipOpening = undefined;
      settle();
    });
  }
  private hideTooltip(): void {
    this.cancelTooltipOpening();
    this.tooltipOpen = false;
    this.tooltipOverlay?.deactivate({ restoreFocus: false });
    this.tooltipOverlay = undefined;
  }

  private closeTooltipLifecycle(): void {
    this.hideTooltip();
    this.hovering = false;
    this.focused = false;
    this.focusDescribed = false;
  }

  private onMouseEnter = (): void => {
    this.hovering = true;
    this.showTooltip();
  };
  private onMouseLeave = (): void => {
    this.hovering = false;
    if (this.focused) return;
    this.hideTooltip();
  };
  private onFocus = (event: FocusEvent): void => {
    this.focusDescribed = true;
    if (!isKeyboardFocusEvent(event)) return;
    this.focused = true;
    this.showTooltip();
  };
  private onBlur = (): void => {
    this.focused = false;
    this.focusDescribed = false;
    if (this.hovering) return;
    this.hideTooltip();
  };
  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || isHandledOrComposingKey(e)) return;
    if (this.tooltipOpening) this.cancelTooltipOpening();
    if (this.tooltipOpen && this.tooltipOverlay?.isTopmost()) {
      e.preventDefault();
      this.hideTooltip();
    }
  };

  private get describesTooltip(): boolean {
    return this.hasInteractiveTooltip && (this.tooltipOpen || this.focusDescribed);
  }

  override render(): TemplateResult {
    // Nothing to show or describe remains an inert shell (no tabindex, role, or aria-label), while
    // the named slots remain mounted so later light-DOM additions are observed. A details-only
    // badge also stays out of the tab order until the host supplies its required visible summary.
    const interactive = this.hasInteractiveTooltip;
    const tokensIn = this.hasTokensIn ? finiteCount(this.tokensIn!) : undefined;
    const tokensOut = this.hasTokensOut ? finiteCount(this.tokensOut!) : undefined;
    const hasBoth = tokensIn !== undefined && tokensOut !== undefined;

    return html`<div
      part="base"
      role=${interactive ? 'group' : nothing}
      tabindex=${interactive ? '0' : nothing}
      aria-label=${!interactive
        ? nothing
        : hostAriaLabel(this) ?? this.localize('usageBadgeLabel')}
      aria-describedby=${this.describesTooltip ? this.tooltipId : nothing}
      @mouseenter=${this.onMouseEnter}
      @mouseleave=${this.onMouseLeave}
      @focus=${this.onFocus}
      @blur=${this.onBlur}
      @keydown=${this.onKeyDown}
    >${this.renderBadgeContent(tokensIn, tokensOut, hasBoth)}</div>`;
  }

  private renderBadgeContent(
    tokensIn: number | undefined,
    tokensOut: number | undefined,
    hasBoth: boolean,
  ): TemplateResult {
    // One formatter call serves both the strip and the tooltip row.
    const latency = this.hasLatency ? this.localizedDuration(this.validLatencyMs!) : undefined;
    return html`${tokensIn !== undefined
      ? html`<span part="tokens-in">${this.localize('usageBadgeTokensIn', undefined, { count: this.formatTokenCount(tokensIn) })}</span>`
      : nothing}${tokensOut !== undefined
      ? html`<span part="tokens-out">${this.localize('usageBadgeTokensOut', undefined, { count: this.formatTokenCount(tokensOut) })}</span>`
      : nothing}${this.hasCost ? html`<span part="cost">${bdi(this.costText)}</span>` : nothing}${latency !== undefined ? html`<span part="latency">${bdi(latency)}</span>` : nothing}<span part="summary" ?hidden=${this.hasVisibleContent}><slot name="summary" @slotchange=${this.onSummarySlotChange}>${this.summary}</slot></span>${this.hasTooltipContent
      ? html`<div part="tooltip" id=${this.tooltipId} role="tooltip" ?hidden=${!this.tooltipOpen}>${tokensIn !== undefined
        ? html`<div class="row"><span>${this.localize('usageBadgeTokensInLabel')}</span><span>${bdi(this.formatTokenCountFull(tokensIn))}</span></div>`
        : nothing}${tokensOut !== undefined
        ? html`<div class="row"><span>${this.localize('usageBadgeTokensOutLabel')}</span><span>${bdi(this.formatTokenCountFull(tokensOut))}</span></div>`
        : nothing}${hasBoth
        ? html`<div class="row"><span>${this.localize('usageBadgeTotalTokensLabel')}</span><span>${bdi(this.formatTokenCountFull(BigInt(tokensIn!) + BigInt(tokensOut!)))}</span></div>`
        : nothing}${this.hasCost
        ? html`<div class="row"><span>${this.localize('usageBadgeCostLabel')}</span><span>${bdi(this.costText)}</span></div>`
        : nothing}${latency !== undefined
        ? html`<div class="row"><span>${this.localize('usageBadgeLatencyLabel')}</span><span>${bdi(latency)}</span></div>`
        : nothing}<span class="slot-content" inert><slot name="details" @slotchange=${this.onDetailsSlotChange}></slot></span>${this.detailsText ? html`<span class="sr-only">${this.detailsText}</span>` : nothing}</div>`
      : html`<span hidden><slot name="details" @slotchange=${this.onDetailsSlotChange}></slot></span>`}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-usage-badge': LyraUsageBadge;
  }
}
