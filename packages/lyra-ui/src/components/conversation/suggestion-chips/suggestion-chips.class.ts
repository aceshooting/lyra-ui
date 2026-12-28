import { normalizeLabel } from '../../../internal/accessible-name.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { tag } from '../../../internal/prefix.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { styles } from './suggestion-chips.styles.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { RovingToolbarController } from '../../../internal/roving-toolbar.js';
import { nearestEnabledIndex } from '../../../internal/numbers.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { optionalStringConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_suggestionsLabel } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END



export interface LyraChatSuggestion {
  suggestionId: string;
  /** Nonblank text used as the chip button's visible and accessible name. */
  label: string;
  /** Optional literal icon hint (for example, an emoji). Rendered decoratively before the text, as
   *  text: markup in it is shown verbatim, never parsed. `iconName` and a slotted icon win over it. */
  icon?: string;
  /** Optional `<lr-icon>` name rendered decoratively before the text, for a vector icon instead of
   *  literal text. Wins over `icon`; a slotted `icon-<suggestionId>` element wins over both. */
  iconName?: string;
  /** Optional registered `<lr-icon>` library resolving `iconName`. Omitted uses the default set. */
  iconLibrary?: string;
  /** An optional secondary line (Perplexity-style related questions). */
  detail?: string;
  /**
   * Marks this suggestion non-actionable: its chip renders a genuinely disabled `<button>` (no
   * roving tab stop, no hover/press affordance, no `lr-suggestion-select`), and arrow-key/Home/End
   * roving navigation steps past it instead of landing on it. Omitted or `false` renders the chip enabled.
   */
  disabled?: boolean;
}

export interface LyraSuggestionChipsEventMap {
  'lr-suggestion-select': CustomEvent<{ suggestionId: string; label: string }>;
}

interface PendingSuggestionFocus {
  suggestionId: string;
  index: number;
  repair: ComposedFocusRepairSnapshot;
  generation: number;
}

/**
 * `<lr-suggestion-chips>` — starter prompts (empty thread) and follow-up suggestions (after a
 * response) as a horizontally scrollable chip row; activation hands the prompt to the host, which
 * decides whether to compose it into an input or send it directly. Never writes into a composer or
 * sends anything itself.
 *
 * Streaming-friendly: chips render through a keyed `repeat()` on `suggestionId`, so replacing
 * follow-ups mid-conversation preserves focus on any chip whose identifier survives. Identifiers
 * must be nonempty and unique; invalid and later duplicate entries are omitted deterministically.
 * Suggestions are a clone-owned, bounded readonly snapshot; create and reassign a new array after
 * changing the sequence or a row.
 *
 * A suggestion may also set `disabled`, marking it non-actionable: its chip renders a genuinely
 * disabled `<button>` (no roving tab stop, no hover/press affordance) and activating it -- by click
 * or keyboard -- emits nothing and changes no state. Arrow-key/Home/End roving navigation steps
 * past it instead of landing on it. Omitted or `false` renders the chip enabled.
 *
 * Each chip can show a decorative icon before its text, in increasing precedence: `icon` (literal
 * text such as an emoji), `iconName` (+ optional `iconLibrary`, rendered as an `<lr-icon>`), or a
 * light-DOM element assigned to the per-suggestion `icon-<suggestionId>` slot, such as an inline
 * `<svg>` or `<lr-icon>`. Icons are always hidden from assistive technology; the chip's accessible
 * name is its `label` followed by its visible `detail`. No icon field is ever parsed as markup.
 *
 * @customElement lr-suggestion-chips
 * @event lr-suggestion-select - `detail: { suggestionId, label }`.
 * @slot icon-<suggestionId> - Decorative icon for the suggestion with that `suggestionId` (for
 *   example `slot="icon-a"` for `suggestionId: 'a'`); replaces its `iconName`/`icon`.
 * @csspart base - The labeled group.
 * @csspart row - The flex container holding the chips, in both the wrapping and the scrolling
 *   layout. Style this to change how chip lines pack (`justify-content`, `row-gap`).
 * @csspart chip - Each suggestion button.
 * @csspart chip-icon - Optional decorative icon wrapper (literal `icon`, `iconName` icon or slotted icon).
 * @csspart chip-label - The primary text.
 * @csspart chip-detail - The secondary line (only rendered when `detail` is set).
 * @cssprop [--lr-suggestion-chips-justify=flex-start] - Main-axis packing of the chip row. `center`
 *   centers every line, the wrapped final one included — what `::part(base)` alone cannot do.
 * @cssprop [--lr-suggestion-chips-hover-bg=var(--lr-color-brand-quiet)] - Background of a hovered chip.
 * @cssprop [--lr-suggestion-chips-hover-border-color=var(--lr-color-brand)] - Border color of a hovered chip.
 * @cssprop [--lr-suggestion-chips-hover-color=var(--lr-suggestion-chips-chip-color)] - Text color of a hovered or pressed chip.
 * @cssprop [--lr-suggestion-chips-disabled-opacity=var(--lr-opacity-disabled)] - Opacity of a chip whose suggestion sets `disabled`.
 * @cssprop [--lr-suggestion-chips-label-lines=1] - Maximum lines of each `chip-label` before it is
 *   clamped with an ellipsis. Unset, the scrolling row shows one line and a `wrap` row shows up to
 *   3, so full-question starter prompts stay readable in a narrow chat column.
 * @cssprop [--lr-suggestion-chips-chip-max-inline-size=var(--lr-size-16rem)] - Maximum inline size of
 *   each chip. In a `wrap` row it is further clamped to the row's inline size, so a chip never
 *   overflows its container.
 * @cssprop [--lr-suggestion-chips-gap=var(--lr-space-xs)] - Gap between items.
 * @cssprop [--lr-suggestion-chips-chip-bg=var(--lr-color-surface)] - Resting background.
 * @cssprop [--lr-suggestion-chips-chip-color=var(--lr-color-text)] - Resting text color.
 * @cssprop [--lr-suggestion-chips-chip-border-color=var(--lr-color-border)] - Resting border color.
 * @cssprop [--lr-suggestion-chips-chip-radius=var(--lr-radius-pill)] - Corner radius.
 * @cssprop [--lr-suggestion-chips-chip-padding-inline=var(--lr-space-m)] - Inline padding.
 * @status stable
 * @since 4.0.0
 */
export class LyraSuggestionChips extends LyraElement<LyraSuggestionChipsEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    suggestionsLabel: LYRA_DEFAULT_suggestionsLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['suggestions']);

  static override styles = [LyraElement.styles, styles];
  private readonly hostDescription = new HostDescriptionController(
    this, () => this.renderRoot.querySelector<HTMLElement>('[part="base"][role="group"]'),
  );

  /** The clone-owned suggestions to render, in order. `suggestionId` must be unique and nonempty;
   *  the first valid occurrence wins. Empty renders nothing at all. Reassign a new array after
   *  changes. */
  @property({ attribute: false }) suggestions: readonly LyraChatSuggestion[] = [];

  /** Wraps into multiple rows instead of a single horizontally scrollable line. */
  @property({ type: Boolean, reflect: true }) wrap = false;

  /** Disables every suggestion while preserving individual disabled states. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Accessible name for the group. Optional. Omitting it localizes the default `suggestionsLabel`
   *  message; an explicit empty string renders no visible/accessible label. */
  @property({ converter: optionalStringConverter }) label?: string;

  @state() private activeIndex = 0;
  private readonly rovingToolbar = new RovingToolbarController();
  private readonly slots = new SlotPresenceController(this, { observeLightDom: true });
  private pendingFocus?: PendingSuggestionFocus;
  private focusRepairGeneration = 0;

  private suggestionsMemo?: { readonly source: unknown; readonly value: readonly LyraChatSuggestion[] };

  private normalizeSuggestions(items: unknown): readonly LyraChatSuggestion[] {
    if (!Array.isArray(items)) return [];
    const seen = new Set<string>();
    const normalized: LyraChatSuggestion[] = [];
    for (const suggestion of items as readonly unknown[]) {
      if (suggestion === null || (typeof suggestion !== 'object' && typeof suggestion !== 'function')) continue;
      const candidate = suggestion as Record<string, unknown>;
      try {
        const suggestionId = candidate['suggestionId'];
        const label = candidate['label'];
        if (
          typeof suggestionId !== 'string' ||
          suggestionId.trim() === '' ||
          typeof label !== 'string' ||
          label.trim() === '' ||
          seen.has(suggestionId)
        ) continue;
        const detail = candidate['detail'];
        const icon = candidate['icon'];
        const iconName = candidate['iconName'];
        const iconLibrary = candidate['iconLibrary'];
        const disabled = candidate['disabled'];
        const record: LyraChatSuggestion = { suggestionId, label };
        if (typeof detail === 'string' && detail !== '') record.detail = detail;
        if (typeof icon === 'string' && icon !== '') record.icon = icon;
        if (typeof iconName === 'string' && iconName.trim() !== '') record.iconName = iconName;
        if (typeof iconLibrary === 'string' && iconLibrary !== '') record.iconLibrary = iconLibrary;
        if (disabled === true) record.disabled = true;
        seen.add(suggestionId);
        normalized.push(Object.freeze(record));
      } catch {
        continue;
      }
    }
    return Object.freeze(normalized);
  }

  /** The normalized list for one assigned snapshot, reused until a new array is assigned. */
  private normalizedSuggestions(items: unknown): readonly LyraChatSuggestion[] {
    const memo = this.suggestionsMemo;
    if (memo && memo.source === items) return memo.value;
    const value = this.normalizeSuggestions(items);
    this.suggestionsMemo = { source: items, value };
    return value;
  }

  private get effectiveSuggestions(): readonly LyraChatSuggestion[] {
    return this.normalizedSuggestions(this.suggestions);
  }

  override disconnectedCallback(): void {
    this.focusRepairGeneration++;
    this.pendingFocus = undefined;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.focusRepairGeneration++;
    this.pendingFocus = undefined;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('suggestions') || changed.has('wrap')) {
      const active = activeFocusFromHost(this);
      const activeElement = active?.nodeType === 1 && 'dataset' in active ? active as HTMLElement : null;
      const suggestionId = activeElement?.dataset['suggestionId'];
      const repair = activeElement ? captureComposedFocusRepair(this, activeElement) : null;
      const generation = ++this.focusRepairGeneration;
      this.pendingFocus = suggestionId && repair
        ? { suggestionId, index: this.activeIndex, repair, generation }
        : undefined;
    }
    if (changed.has('suggestions')) {
      const previous = this.normalizedSuggestions(changed.get('suggestions'));
      const current = this.effectiveSuggestions;
      const activeId = this.pendingFocus?.suggestionId ?? previous[this.activeIndex]?.suggestionId;
      const remapped = activeId
        ? current.findIndex((suggestion) => suggestion.suggestionId === activeId)
        : -1;
      this.activeIndex =
        remapped >= 0 ? remapped : Math.min(this.activeIndex, Math.max(0, current.length - 1));
    }
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    ensureLazyChildren(this, 'suggestion-chips');
    const pending = this.pendingFocus;
    this.pendingFocus = undefined;
    if (!pending) return;
    void this.restorePendingFocus(pending);
  }

  private async restorePendingFocus(pending: PendingSuggestionFocus): Promise<void> {
    const scroller = this.renderRoot.querySelector<Element & { updateComplete?: Promise<unknown> }>(tag('scroller'));
    await scroller?.updateComplete;
    await Promise.resolve();
    if (pending.generation !== this.focusRepairGeneration || !this.isConnected) return;
    const buttons = this.chipButtons();
    const surviving = buttons.find((button) => button.dataset['suggestionId'] === pending.suggestionId);
    const target = surviving ?? buttons[Math.min(pending.index, Math.max(0, buttons.length - 1))] ?? null;
    applyComposedFocusRepair(pending.repair, target?.disabled
      ? buttons[this.effectiveActiveIndex(this.effectiveSuggestions)]
      : target);
  }

  /** A `disabled` suggestion cannot be activated -- by click or keyboard -- and emits nothing and
   *  changes no state, matching every other declared-non-actionable entry in this library. */
  private select(suggestion: LyraChatSuggestion): void {
    if (!this.isConnected || this.isSuggestionDisabled(suggestion)) return;
    const current = this.effectiveSuggestions.find(item => item.suggestionId === suggestion.suggestionId);
    if (!current || current.label !== suggestion.label || this.isSuggestionDisabled(current)) return;
    this.emit('lr-suggestion-select', {
      suggestionId: suggestion.suggestionId,
      label: suggestion.label,
    });
  }

  private chipButtons(): HTMLButtonElement[] {
    return [...this.renderRoot.querySelectorAll<HTMLButtonElement>('[part~="chip"]')];
  }

  /** Focuses the enabled roving chip, falling back to the first enabled chip. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options) || !this.isConnected || this.disabled) return;
    const buttons = this.chipButtons();
    const target = buttons.find(button => button.tabIndex === 0 && !button.disabled)
      ?? buttons.find(button => !button.disabled);
    target?.focus(options);
  }

  private focusChip(index: number): void {
    this.chipButtons()[index]?.focus();
  }

  private onChipFocus(index: number): void {
    this.activeIndex = index;
  }

  private isSuggestionDisabled(suggestion: LyraChatSuggestion | undefined): boolean {
    return this.disabled || suggestion?.disabled === true;
  }

  /** Degrades `this.activeIndex` off a disabled suggestion to the nearest enabled one (forward
   *  first, then backward), so the `tabindex="0"` resting stop this drives is never one a keyboard
   *  user cannot reach. Returns `-1` only when every suggestion is disabled. */
  private effectiveActiveIndex(suggestions: readonly LyraChatSuggestion[]): number {
    return nearestEnabledIndex(this.activeIndex, suggestions.length, (at) => this.isSuggestionDisabled(suggestions[at]));
  }

  private stopEvent = (e: Event): void => e.stopPropagation();

  private onKeyDown = (e: KeyboardEvent): void => {
    const suggestions = this.effectiveSuggestions;
    const target = this.rovingToolbar.move(
      e,
      suggestions.length,
      this.effectiveActiveIndex(suggestions),
      this.effectiveDirection,
      (index) => !this.isSuggestionDisabled(suggestions[index]),
    );
    if (target === null) {
      const navigationKey = e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End';
      if (
        navigationKey &&
        !shouldIgnoreNavigationKey(e) &&
        suggestions.length > 0 &&
        suggestions.every((item) => this.isSuggestionDisabled(item))
      ) {
        e.preventDefault();
      }
      return;
    }
    e.preventDefault();
    this.activeIndex = target;
    this.focusChip(target);
  };

  private renderChip(suggestion: LyraChatSuggestion, index: number, activeIndex: number): TemplateResult {
    return html`
      <button
        type="button"
        part="chip"
        data-suggestion-id=${suggestion.suggestionId}
        tabindex=${index === activeIndex ? '0' : '-1'}
        ?disabled=${this.isSuggestionDisabled(suggestion)}
        @click=${() => this.select(suggestion)}
        @focus=${() => this.onChipFocus(index)}
      >
        ${this.renderChipIcon(suggestion)}
        <span class="content">
          <span part="chip-label">${suggestion.label}</span>
          ${suggestion.detail ? html`<span part="chip-detail">${suggestion.detail}</span>` : nothing}
        </span>
      </button>
    `;
  }

  /** Slot, then `iconName`, then literal `icon`; renders no wrapper when none applies. */
  private renderChipIcon(suggestion: LyraChatSuggestion): TemplateResult | typeof nothing {
    const slotName = `icon-${suggestion.suggestionId}`;
    const iconName = suggestion.iconName;
    const literal = suggestion.icon;
    if (!this.slots.has(slotName) && !iconName && !literal) return nothing;
    const fallback = iconName
      ? html`<lr-icon .strings=${this.strings} name=${iconName} library=${ifDefined(suggestion.iconLibrary)}></lr-icon>`
      : literal ?? nothing;
    return html`<span part="chip-icon" aria-hidden="true"><slot name=${slotName}>${fallback}</slot></span>`;
  }

  override render(): TemplateResult {
    const suggestions = this.effectiveSuggestions;
    if (suggestions.length === 0) return html``;
    const label = hostAriaLabel(this) ?? this.label;
    const ariaLabel = label === '' ? '' : normalizeLabel(label) ?? this.localize('suggestionsLabel');
    const activeIndex = this.effectiveActiveIndex(suggestions);
    const chips = repeat(
      suggestions,
      (s) => s.suggestionId,
      (s, i) => this.renderChip(s, i, activeIndex),
    );
    return html`
      <div part="base" role="group" aria-label=${ariaLabel} @keydown=${this.onKeyDown}>
        ${this.wrap
          ? html`<div part="row" class="row">${chips}</div>`
          : html`<lr-scroller .strings=${this.strings} orientation="horizontal" without-scrollbar @lr-scroll=${this.stopEvent}><div part="row" class="row">${chips}</div></lr-scroller>`}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-suggestion-chips': LyraSuggestionChips;
  }
}
