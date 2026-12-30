import {
  html,
  nothing,
  type TemplateResult,
  type PropertyValues,
} from 'lit';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { property, query, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { isKeyboardFocusEvent } from '../../../internal/focus-modality.js';
import {
  deferredPlace as place,
  syncTopLayerRelease,
  topLayerPlacement,
} from '../../../internal/anchored-overlay-runtime.js';
import { activatePassiveOverlay, type PassiveOverlayHandle } from '../../../internal/passive-overlay.js';
import { resolveEffectivePositioningStrategy } from '../../../internal/positioning-strategy.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { hasSlotContent } from '../../../internal/slot-content.js';
import { SlotTextObserver } from '../../../internal/slot-text-observer.js';
import { formatShortDuration, safeDurationMs } from '../../../internal/duration.js';

import { TOOL_CALL_STATUSES, TOOL_STATUS_LABEL_KEY, toolStatusIcon, type ToolStatus } from '../tool-status.js';
import { literalSetConverter, blankNumberConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { styles } from './tool-call-chip.styles.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_toolCall } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_accessibleLabelSeparator, LYRA_DEFAULT_details, LYRA_DEFAULT_durationMilliseconds, LYRA_DEFAULT_durationSeconds, LYRA_DEFAULT_map, LYRA_DEFAULT_open, LYRA_DEFAULT_popover, LYRA_DEFAULT_statusDenied, LYRA_DEFAULT_statusError, LYRA_DEFAULT_statusIncomplete, LYRA_DEFAULT_statusPending, LYRA_DEFAULT_statusRunning, LYRA_DEFAULT_statusSuccess } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface ToolChipSelectDetail {
  name: string;
  callId: string;
  invocationId: string;
}

export interface LyraToolCallChipEventMap {
  'lr-tool-call-chip-select': CustomEvent<ToolChipSelectDetail>;
}

// The status glyphs and label keys are shared with `<lr-tool-result-dialog>`,
// `<lr-tool-timeline>` and `<lr-tool-call-block>` (../tool-status.ts), so a
// call reads identically wherever it is shown.
const STATUS_ICON = toolStatusIcon;

const TOOL_CALL_CHIP_STATUS = literalSetConverter<ToolStatus>(TOOL_CALL_STATUSES, 'pending');

/**
 * `<lr-tool-call-chip>` — a compact inline pill representing one tool/
 * function call an agent made mid-conversation, e.g.
 * `web_search: Searching web…` with a `running` spinner. It owns no detail
 * surface of its own: clicking (or Enter/Space-activating) it only fires
 * `lr-tool-call-chip-select` — a consumer wires that to opening a
 * `<lr-tool-result-dialog>` (or anything else) at the call site. Keeping
 * the two decoupled means a chip can be reused wherever a compact call
 * summary is useful, with or without a detail surface behind it.
 *
 * The default slot is *not* the chip's visible content — the chip's own
 * label is always built from `name` (or `display-name`)/`summary`/`status`/
 * `duration-ms`. `display-name` is the application's own, already-translated
 * label for the tool: it replaces only the visible and announced name, while
 * `lr-tool-call-chip-select` keeps reporting the raw `name`. It's
 * reserved for optional read-only preview content (e.g. the tool's raw
 * arguments or a short formatted summary) shown in a floating tooltip on hover or keyboard focus
 * (the focused control matches `:focus-visible` and no pointer press preceded it), positioned
 * with `internal/positioner.js`'s `place()` the same way `<lr-combobox>`
 * positions its listbox. No tooltip is shown at all when the slot carries no
 * content — hovering an empty chip does nothing. Hover and keyboard focus are
 * tracked as independent reasons to keep the tooltip open (mirrors
 * `<lr-citation-badge>`'s popover), so releasing one modality while the
 * other is still active doesn't close it, and the trigger button's
 * `aria-describedby` points at the tooltip's id whenever it's open or focused (focus of any
 * kind describes the chip) and has content, so the association reaches assistive tech too; a host-authored `aria-describedby` is
 * projected onto the same button and merged with that id, since idrefs never cross the shadow
 * boundary on their own. The tooltip is an
 * explicitly noninteractive preview: its flattened subtree is inert, so a
 * consumer must put actions in the detail surface opened from
 * `lr-tool-call-chip-select`, not links or controls in this description slot.
 *
 * The `status-icon` slot overrides the built-in per-status glyph entirely via the
 * platform's own slot-fallback-content mechanism (`<slot
 * name="status-icon">${fallback}</slot>` — the same pattern `<lr-stat>`'s
 * `caption` slot and `<lr-file-input>`'s default slot already use):
 * whatever is assigned to `slot="status-icon"` wins; otherwise
 * the `icon` prop is rendered as a literal hint (e.g. an emoji); otherwise the built-in glyph
 * for the current `status` is used.
 *
 * @customElement lr-tool-call-chip
 * @slot - Noninteractive tooltip preview text or formatting, shown on hover or keyboard focus. Interactive
 * descendants are inert; put actions in the detail surface opened from
 * `lr-tool-call-chip-select`. Nothing renders when this slot is empty. An open tooltip
 * participates in shared Escape ordering even while only hovered, deferring to a genuinely
 * topmost overlay opened on top of it.
 * @slot status-icon - Overrides the built-in status glyph entirely.
 * @event lr-tool-call-chip-select - The chip was activated (click or
 * Enter/Space while focused). `detail: { name, callId, invocationId }`.
 * @csspart base - The clickable pill (`<button>`).
 * @csspart icon - Wrapper around the status glyph / `status-icon` slot.
 * @csspart label - Wrapper around `category`, `name` and `summary`.
 * @csspart category - The optional grouping label.
 * @csspart name - The tool/function name, or `display-name` when set.
 * @csspart summary - The short status text.
 * @csspart meta - Wrapper around `status-text` and `duration`.
 * @csspart status-text - The visible text twin of the status glyph/color — carries the state in text, not just color.
 * @csspart duration - The formatted `duration-ms`, when set.
 * @csspart tooltip - The floating detail popup (only meaningful while open).
 * @cssprop [--lr-tool-call-chip-spin=var(--lr-duration-ambient) linear] - Running-icon animation
 *   duration and timing.
 * @cssprop [--lr-transition-ambient=1.8s ease-in-out] - Pending-icon pulse duration and timing.
 * @cssprop [--lr-tool-call-chip-accent=var(--lr-color-text-quiet)] - Accent color for the status
 * glyph and text. Its private default follows `status` (`running` → brand, `success` → success,
 * `error` → danger, `denied` → warning; `pending` and `incomplete` stay neutral); an inherited or
 * direct public override always wins.
 * @cssprop [--lr-tool-call-chip-bg=var(--lr-color-surface)] - Chip background. Its private default
 * follows the same `status` rules using each status's `-quiet` tint; a public override wins.
 * @cssprop [--lr-tool-call-chip-border=var(--lr-color-border)] - Chip border color. Its private
 * default becomes transparent for every tinted status (all but `pending` and `incomplete`); a
 * public override wins.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-high)] - Shared floating-surface fill,
 * on the anchored detail tooltip.
 * @cssprop [--lr-overlay-border=var(--lr-color-border-subtle)] - Shared floating-surface edge
 * colour, on the anchored detail tooltip.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Shared floating-surface corner radius, on the
 * anchored detail tooltip.
 * @cssprop [--lr-overlay-shadow-anchored=var(--lr-shadow-m)] - Elevation of the anchored surface.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override for the detail
 *   tooltip's `fixed` default, read from computed style when it is (re)positioned. Set it once on
 *   `:root`, a theme, or one clipping ancestor to change every unset tool call chip beneath it; an
 *   unrecognized value falls back to `fixed`.
 * @cssprop [--lr-tool-call-chip-hover-border-color=var(--lr-color-brand)] - Border color of the hovered chip.
 * @status stable
 * @since 4.0.0
 */
export class LyraToolCallChip extends LyraElement<LyraToolCallChipEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    accessibleLabelSeparator: LYRA_DEFAULT_accessibleLabelSeparator,
    details: LYRA_DEFAULT_details,
    durationMilliseconds: LYRA_DEFAULT_durationMilliseconds,
    durationSeconds: LYRA_DEFAULT_durationSeconds,
    map: LYRA_DEFAULT_map,
    open: LYRA_DEFAULT_open,
    popover: LYRA_DEFAULT_popover,
    statusDenied: LYRA_DEFAULT_statusDenied,
    statusError: LYRA_DEFAULT_statusError,
    statusIncomplete: LYRA_DEFAULT_statusIncomplete,
    statusPending: LYRA_DEFAULT_statusPending,
    statusRunning: LYRA_DEFAULT_statusRunning,
    statusSuccess: LYRA_DEFAULT_statusSuccess,
    toolCall: LYRA_DEFAULT_toolCall,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** The tool/function name, e.g. `web_search`. */
  @property({ converter: declaredDefaultConverter('') }) name = '';
  /** Names the chip's button in place of its computed name (category, name, summary, status and
   *  duration). Reads from the host `aria-label` attribute; an empty or whitespace-only value keeps
   *  the computed name, since the button must stay named. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  /** The tool's display label, e.g. an application-translated `Lecture d’un fichier`. Replaces
   *  `name` in the visible chip and its accessible name only; `lr-tool-call-chip-select` still
   *  reports `name`. Unset or empty shows `name`. */
  @property({ attribute: 'display-name', converter: optionalStringConverter }) displayName?: string;

  /** Optional grouping label, e.g. `research`. Removing the attribute clears its displayed text. */
  @property({ converter: declaredDefaultConverter('') }) category = '';

  /**
   * The call's current lifecycle state — drives the glyph, color, and
   * `status-text`. `incomplete` is a call that ended without a result; it
   * keeps the neutral tone with its own static glyph and text. Unknown values
   * normalize and reflect as `pending`.
   */
  @property({ reflect: true, converter: TOOL_CALL_CHIP_STATUS })
  status: ToolStatus = 'pending';

  /** Short human-readable status text, e.g. `Searching web…`. Removing the attribute clears its displayed text. */
  @property({ converter: declaredDefaultConverter('') }) summary = '';

  /** How long the call took, in milliseconds. Omitted from the chip entirely when unset. */
  // numeric-guard-exempt: safeDurationMs() in internal/duration.ts rejects non-finite values and clamps negatives.
  @property({ converter: blankNumberConverter(undefined), attribute: 'duration-ms' }) durationMs?: number;

  /** Literal icon hint (e.g. an emoji) used when the `status-icon` slot is empty — see the class doc's
   *  icon-precedence note. Ignored once anything is assigned to `slot="status-icon"`. */
  @property({ converter: declaredDefaultConverter('') }) icon = '';

  /** Unique identifier for this specific invocation — echoed back in `lr-tool-call-chip-select`'s
   *  detail so a listener can correlate the click with the call it fired for. */
  @property({ attribute: 'call-id', converter: declaredDefaultConverter('') }) callId = '';

  /**
   * Shows the open detail tooltip in the browser top layer wherever the native Popover API exists,
   * so it paints above every page layer whatever the stacking contexts around it. Use it for a chip
   * inside a fixed or sticky header, toolbar or rail with its own `z-index` that a sibling surface
   * stacked higher would otherwise cover: such an ancestor is only a stacking context, not a
   * containing block, so the automatic top-layer escape never applies, and no `z-index` on the
   * tooltip can lift it out of that ancestor's context. While set, the tooltip is placed with the
   * `fixed` strategy whatever `--lr-positioning-strategy` resolves to; no DOM node moves, so
   * anchoring, hover, focus and Escape are unchanged. It leaves the top layer once it closes.
   * Stacking contexts are deliberately not detected automatically. Without native Popover API
   * support the tooltip keeps its ordinary `z-index` stacking. Same contract as `<lr-popover>`'s
   * `top-layer`. Changes apply live while open.
   * @default false
   */
  @property({ type: Boolean, attribute: 'top-layer', reflect: true }) topLayer = false;
  /** Whether the last placement forced the top layer, so turning `topLayer` off demotes. */
  private placedTopLayer?: boolean;

  // Same fix lr-stat's hasIcon/lr-combobox's hasHintSlot etc. already
  // establish: a `[part]` always contains a literal `<slot>` child regardless
  // of assigned content, so `:empty` never matches -- real emptiness is
  // tracked in JS instead. Text nodes count too: this slot's primary contract
  // is a noninteractive textual description, and requiring a wrapper element
  // merely to make a bare preview visible would contradict that contract.
  @state() private hasDetailSlot = false;
  @state() private tooltipOpen = false;

  private readonly tooltipId = nextId('tool-call-chip-tooltip');
  private readonly description = new HostDescriptionController(this, () => this.baseEl ?? null);
  private cleanupPositioner?: () => void;
  private tooltipOverlay?: PassiveOverlayHandle;
  // Either hover or keyboard focus can hold the preview open.
  private hovering = false;
  private focused = false;
  /** Any focus on the trigger describes it, whether or not keyboard focus opened the tooltip. */
  @state() private focusDescribed = false;

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hasUpdated) {
      this.seedFirstRenderState(() => {
        this.hasDetailSlot = hasSlotContent(this);
      });
    }
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.description.adopted();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('tooltipOpen')) {
      this.cleanupPositioner?.();
      this.cleanupPositioner = undefined;
      this.tooltipOverlay?.deactivate({ restoreFocus: false });
      this.tooltipOverlay = undefined;
      if (this.tooltipOpen) {
        const anchor = this.renderRoot.querySelector(
          '[part="base"]'
        ) as HTMLElement | null;
        const tooltip = this.renderRoot.querySelector(
          '[part="tooltip"]'
        ) as HTMLElement | null;
        if (anchor && tooltip) {
          this.placeTooltip(anchor, tooltip);
          this.tooltipOverlay = activatePassiveOverlay({
            host: this,
            panel: () => tooltip,
            onEscape: () => this.hideTooltip(),
          });
        }
      }
    } else if (changed.has('topLayer') && this.tooltipOpen && this.cleanupPositioner) {
      const anchor = this.renderRoot.querySelector<HTMLElement>('[part="base"]');
      const tooltip = this.renderRoot.querySelector<HTMLElement>('[part="tooltip"]');
      if (anchor && tooltip) {
        this.cleanupPositioner();
        this.placeTooltip(anchor, tooltip);
      }
    }
  }

  private placeTooltip(anchor: HTMLElement, tooltip: HTMLElement): void {
    this.placedTopLayer = syncTopLayerRelease(tooltip, this.placedTopLayer, this.topLayer);
    this.cleanupPositioner = place(anchor, tooltip, {
      placement: 'top-start',
      ...topLayerPlacement(this.topLayer, resolveEffectivePositioningStrategy(this, undefined, 'fixed')),
    }, () => this.hideTooltip());
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.cleanupPositioner?.();
    this.cleanupPositioner = undefined;
    this.tooltipOverlay?.deactivate({ restoreFocus: false });
    this.tooltipOverlay = undefined;
    // Reconnect must start with a closed preview because its positioner is gone.
    this.tooltipOpen = false;
    this.hovering = false;
    this.focused = false;
    this.focusDescribed = false;
  }

  private onDetailSlotChange = (): void => {
    this.updateBrowserDerivedState(() => {
      this.hasDetailSlot = hasSlotContent(this);
      if (!this.hasDetailSlot) this.hideTooltip();
    });
  };

  constructor() {
    super();
    new SlotTextObserver(this, [''], this.onDetailSlotChange);
  }

  private showTooltip(): void {
    if (!this.hasDetailSlot || this.tooltipOpen) return;
    this.tooltipOpen = true;
  }

  private hideTooltip(): void {
    if (!this.tooltipOpen) return;
    this.tooltipOpen = false;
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

  private onClick = (): void => {
    const invocationId = this.callId;
    this.emit('lr-tool-call-chip-select', {
      name: this.name,
      callId: invocationId,
      invocationId,
    });
  };

  @query('[part="base"]') private baseEl?: HTMLButtonElement;

  /** Moves focus to the currently rendered chip button. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.baseEl?.focus(options);
  }

  /** Removes focus from the currently rendered chip button. */
  override blur(): void {
    this.baseEl?.blur();
  }

  /** Forwards host activation to the internal base button, mirroring `<lr-button>`'s `click()`
   *  override. */
  override click(): void {
    if (deferClick(this)) return;
    this.baseEl?.click();
  }

  /** `durationMs` normalized to a finite, non-negative value, or `null` -- `null`/`undefined`
   *  and a non-finite raw value (e.g. a stray `NaN` assignment) both mean "no duration to show,"
   *  matching this property's own "omitted from the chip entirely when unset" contract, rather
   *  than rendering a literal "NaN ms". A finite negative value clamps to `0` instead of
   *  rendering a nonsensical negative duration. */
  private get safeDurationMs(): number | null {
    return safeDurationMs(this.durationMs);
  }

  /** The visible tool name: the display label when set, else `name`, else the localized
   *  generic label. */
  private get shownName(): string {
    return normalizeLabel(this.displayName) ?? normalizeLabel(this.name) ?? this.localize('toolCall');
  }

  private computedLabel(name: string, status: string, duration: string | null): string {
    const parts = this.category ? [this.category, name] : [name];
    if (this.summary) parts.push(this.summary);
    parts.push(status);
    if (duration !== null) parts.push(duration);
    return parts.join(this.localize('accessibleLabelSeparator'));
  }

  private localizedDuration(ms: number): string {
    return formatShortDuration(this.localize.bind(this), this.effectiveLocale, ms);
  }

  override render(): TemplateResult {
    const hasCategory = (this.category ?? '').length > 0;
    const hasSummary = (this.summary ?? '').length > 0;
    const durationMs = this.safeDurationMs;
    const duration = durationMs === null ? null : this.localizedDuration(durationMs);
    const status = this.status;
    const statusText = this.localize(TOOL_STATUS_LABEL_KEY[status]);
    const name = this.shownName;

    return html`
      <button
        part="base"
        type="button"
        aria-label=${normalizeLabel(hostAriaLabel(this)) ?? normalizeLabel(this.accessibleLabel) ?? this.computedLabel(name, statusText, duration)}
        aria-describedby=${this.hasDetailSlot && (this.tooltipOpen || this.focusDescribed)
          ? this.tooltipId
          : nothing}
        @click=${this.onClick}
        @mouseenter=${this.onMouseEnter}
        @mouseleave=${this.onMouseLeave}
        @focus=${this.onFocus}
        @blur=${this.onBlur}
      >
        <span part="icon" aria-hidden="true" inert>
          <slot name="status-icon">${this.icon ? this.icon : STATUS_ICON(status)}</slot>
        </span>
        <span part="label">
          <span part="category" ?hidden=${!hasCategory}>${this.category}</span>
          ${hasCategory ? html`<span aria-hidden="true">·</span>` : nothing}
          <span part="name">${name}</span>
          ${hasSummary ? html`<span aria-hidden="true">:</span>` : nothing}
          <span part="summary" ?hidden=${!hasSummary}>${this.summary}</span>
        </span>
        <span part="meta">
          <span part="status-text">${statusText}</span>
          <span part="duration" ?hidden=${duration === null}>${duration ?? nothing}</span>
        </span>
      </button>
      <div
        part="tooltip"
        id=${this.tooltipId}
        role="tooltip"
        inert
        ?hidden=${!this.tooltipOpen}
      >
        <slot @slotchange=${this.onDetailSlotChange}></slot>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-tool-call-chip': LyraToolCallChip;
  }
}
