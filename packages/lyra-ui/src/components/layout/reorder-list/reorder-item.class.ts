import { declaredDefaultConverter } from '../../../internal/converters.js';
import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { nextId } from '../../../internal/a11y.js';
import { composedAccessibilityTextResult } from '../../../internal/accessibility-visibility.js';
import { chevronIcon } from '../../../internal/icons.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { styles } from './reorder-item.styles.js';
import { reorderIdentityChange, reorderOwnerUpdate, type ReorderIdentityOwner, type ReorderOwnerState } from './reorder-owner.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_moveDown, LYRA_DEFAULT_moveUp } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface LyraReorderItemEventMap {
  'lr-move-request': CustomEvent<{ direction: 'up' | 'down' }>;
}

function isReorderOwnerState(value: unknown): value is ReorderOwnerState {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<Record<keyof ReorderOwnerState, unknown>>;
  return (
    typeof candidate.atStart === 'boolean' &&
    typeof candidate.atEnd === 'boolean' &&
    typeof candidate.listDisabled === 'boolean' &&
    typeof candidate.pending === 'boolean' &&
    typeof candidate.busy === 'boolean' &&
    typeof candidate.validIdentity === 'boolean' &&
    typeof candidate.upBlocked === 'boolean' &&
    typeof candidate.downBlocked === 'boolean' &&
    typeof candidate.controlsHidden === 'boolean'
  );
}

/**
 * `<lr-reorder-item>` — one row inside `<lr-reorder-list>`. Renders arbitrary slotted content plus
 * move-up/move-down buttons (none while `locked`). This item alone doesn't know whether it's first
 * or last in the list, so its readonly boundary-disabled state (`atStart`/`atEnd`), list-level cascade
 * (`listDisabled`), and held-move state (`pending`) are resolved by the owning
 * `<lr-reorder-list>`. `focusMoveButton()` moves focus onto one of the two controls
 * programmatically -- the owning list uses it for its own post-move focus restore, and a host
 * running `<lr-reorder-list>` in its `controlled` mode can use it the same way once its own
 * re-render settles, including onto a freshly recreated element instance.
 *
 * @customElement lr-reorder-item
 * @attr {string | null} aria-label - Accessible name for the row, used in place of its content for both move actions.
 * @slot - Arbitrary row content (a label, a mini-form, anything).
 * @event lr-move-request - `detail: { direction: 'up' | 'down' }` — a move button was activated
 * while not disabled. Bubbles (composed) to the owning `<lr-reorder-list>`, which performs the
 * actual move and boundary-state recomputation.
 * @csspart base - The row's root wrapper.
 * @csspart move-up-button - The move-up control, a composed `<lr-icon-button>` as of 16.0.0. It
 *   still owns the accessible name, the activation and the rotation; its background, radius,
 *   hover/press mixes, focus ring and hit-area floor now come from `--lr-icon-button-*`.
 * @csspart move-up-button-control - The move-up control's own native `<button>`, forwarded
 *   because the painted surface sits one shadow boundary deeper than `move-up-button`.
 * @csspart move-down-button - The move-down control, likewise a composed `<lr-icon-button>`.
 * @csspart move-down-button-control - The move-down control's own native `<button>`.
 * @csspart content - Wrapper around the default slot.
 * @cssstate at-start - This is the first valid item in its owning list.
 * @cssstate at-end - This is the last valid item in its owning list.
 * @cssstate list-disabled - The owning list is disabled.
 * @cssstate pending - This item's proposed move is held for host resolution.
 * @cssstate busy - Some move in the owning list is held for host resolution.
 * @cssstate invalid-identity - The required stable value is missing or duplicated in the list.
 * @cssprop [--lr-reorder-item-gap=var(--lr-space-xs)] - Gap between the move buttons and content.
 * @cssprop [--lr-reorder-item-align=center] - `align-items` of the move buttons and the content.
 * @cssprop [--lr-reorder-item-move-button-margin-block-start=0] - Space above the move buttons, to centre them
 *   on the first line of content aligned to `flex-start`.
 * Move-button state properties are resolved as inline fallbacks, so setting one on an item or any
 * ancestor themes only the requested hover or pressed state without replacing shared brand tokens.
 * @cssprop [--lr-reorder-item-move-button-hover-bg=var(--lr-color-brand-quiet)] - Background of a
 *   hovered move button.
 * @cssprop [--lr-reorder-item-move-button-hover-color=var(--lr-icon-button-color, var(--lr-color-brand))] - Text color of a
 *   hovered move button.
 * @cssprop [--lr-reorder-item-move-button-active-bg=color-mix(in oklab, var(--lr-color-brand-quiet), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Background of a pressed move button.
 * @cssprop [--lr-reorder-item-move-button-active-color=var(--lr-reorder-item-move-button-hover-color)] - Text color of a
 *   pressed move button.
 * @status stable
 * @since 6.0.0
 */
export class LyraReorderItem extends LyraElement<LyraReorderItemEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    moveDown: LYRA_DEFAULT_moveDown,
    moveUp: LYRA_DEFAULT_moveUp,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  private readonly reorderInternals = attachInternalsSafely(this);
  private readonly moveUpLabelId = nextId('reorder-move-up');
  private readonly moveDownLabelId = nextId('reorder-move-down');
  private readonly itemLabelId = nextId('reorder-item-label');
  private owner: object | null = null;
  private ownerState: ReorderOwnerState = {
    atStart: false,
    atEnd: false,
    listDisabled: false,
    pending: false,
    busy: false,
    validIdentity: false,
    upBlocked: false,
    downBlocked: false,
    controlsHidden: false,
  };
  private readonly contentObserver = new OwnedMutationObserver(this, () => {
    this.contentLabel = undefined;
    this.requestUpdate();
  });
  private contentLabel?: string;

  /** Required unique, nonempty stable identifier included in the parent list's emitted
   * `lr-reorder-request` order array. An owning list excludes an item with a missing,
   * whitespace-only, or duplicate value from movement until its identity becomes valid. Direct
   * property or attribute edits refresh the owner's movement boundaries. Removed standalone values
   * render as absent. */
  @property({ converter: declaredDefaultConverter('') }) value = '';

  /** The host `aria-label`: names the row and, in place of its content, both move actions. */
  @property({ attribute: 'aria-label' }) private hostAccessibleLabel: string | null = null;

  /** Disables this row's own move-up/move-down buttons without removing it or its slotted content
   *  from the DOM. Does not gate the default slot's own content. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Pins this row at its current index. Default `false`. A locked row renders no
   *  move-up/move-down controls (the row itself stays enabled, focusable and announced normally,
   *  unlike `disabled`), ignores the Ctrl/Cmd+Arrow shortcut, and is never a move target: an
   *  unlocked row moving up or down skips over any locked rows and swaps with the nearest
   *  unlocked row in that direction, so every locked row keeps its index. A neighbour whose only
   *  remaining target in a direction is locked gets that move control disabled. `atStart`/`atEnd`
   *  stay positional. Toggling it refreshes the owning list's move availability. */
  @property({ type: Boolean, reflect: true }) locked = false;

  /** Whether this is the first valid item in the owning list. Readonly. Positional among the
   *  mounted rows: a `controlled` list with `hasPrevious` keeps this row's move-up control enabled
   *  even though it is at the start. */
  get atStart(): boolean {
    return this.ownerState.atStart;
  }

  /** Whether this is the last valid item in the owning list. Readonly. Positional among the
   *  mounted rows, like `atStart` (see the owning list's `hasNext`). */
  get atEnd(): boolean {
    return this.ownerState.atEnd;
  }

  /** Effective owning-list disabled state. Readonly; it never mutates this item's authored
   * `disabled` property. */
  get listDisabled(): boolean {
    return this.ownerState.listDisabled;
  }

  /** Whether this item's proposed move is held pending host resolution. Readonly and exposed as
   * the `:state(pending)` custom state. */
  get pending(): boolean {
    return this.ownerState.pending;
  }

  /** @internal Applies state from the reorder list that currently owns this item. */
  [reorderOwnerUpdate](owner: object, state?: unknown): void {
    // The owning list can push before this item's hydrating first render, which must reproduce
    // the owner-less server markup; the state lands right after that render instead.
    this.updateBrowserDerivedState(() => this.applyOwnerUpdate(owner, state));
  }

  private applyOwnerUpdate(owner: object, state?: unknown): void {
    if (!isReorderOwnerState(state)) {
      if (this.owner === owner) {
        this.owner = null;
        this.setOwnerState({
          atStart: false,
          atEnd: false,
          listDisabled: false,
          pending: false,
          busy: false,
          validIdentity: false,
          upBlocked: false,
          downBlocked: false,
          controlsHidden: false,
        }, true);
      }
      return;
    }
    const ownerChanged = this.owner !== owner;
    this.owner = owner;
    this.setOwnerState(state, ownerChanged);
  }

  /** An owner change always re-syncs: identity validity and move availability come from the item
   *  itself while standalone and from the owner's projection while owned, so an unchanged
   *  projection can still change what renders. */
  private setOwnerState(state: ReorderOwnerState, ownerChanged: boolean): void {
    const previous = this.ownerState;
    if (
      !ownerChanged &&
      previous.atStart === state.atStart &&
      previous.atEnd === state.atEnd &&
      previous.listDisabled === state.listDisabled &&
      previous.pending === state.pending &&
      previous.busy === state.busy &&
      previous.validIdentity === state.validIdentity &&
      previous.upBlocked === state.upBlocked &&
      previous.downBlocked === state.downBlocked &&
      previous.controlsHidden === state.controlsHidden
    )
      return;
    const controlsHiddenChanged = previous.controlsHidden !== state.controlsHidden;
    this.ownerState = state;
    if (controlsHiddenChanged) this.refreshContentObserver();
    setCustomState(this.reorderInternals, 'at-start', state.atStart);
    setCustomState(this.reorderInternals, 'at-end', state.atEnd);
    setCustomState(this.reorderInternals, 'list-disabled', state.listDisabled);
    setCustomState(this.reorderInternals, 'pending', state.pending);
    setCustomState(this.reorderInternals, 'busy', state.busy);
    // Only an owning list judges identity; a standalone row has no list to be missing from.
    setCustomState(
      this.reorderInternals,
      'invalid-identity',
      this.owner !== null && !state.validIdentity
    );
    this.requestUpdate('ownerState', previous);
  }

  private get moveUpDisabled(): boolean {
    const hasValidIdentity =
      this.owner === null
        ? (this.value ?? '').trim().length > 0
        : this.ownerState.validIdentity;
    return (
      this.disabled ||
      this.listDisabled ||
      this.ownerState.busy ||
      this.locked ||
      !hasValidIdentity ||
      this.ownerState.upBlocked
    );
  }

  private get moveDownDisabled(): boolean {
    const hasValidIdentity =
      this.owner === null
        ? (this.value ?? '').trim().length > 0
        : this.ownerState.validIdentity;
    return (
      this.disabled ||
      this.listDisabled ||
      this.ownerState.busy ||
      this.locked ||
      !hasValidIdentity ||
      this.ownerState.downBlocked
    );
  }

  /** Moves focus to this row's move-up or move-down control, mirroring the owning list's own
   *  post-move focus restore. No-ops (returning `false`) when that control is disabled for any
   *  reason -- this item's own `disabled` or `locked`, the owning list's `listDisabled`, a move
   *  held or a controlled reconciliation pending anywhere in the list (`busy`), an invalid
   *  identity, or the requested direction already being this item's boundary or offering only
   *  locked rows (unless the owning `controlled` list has rows outside its window that way).
   *  Returns whether focus moved. The
   *  move controls are composed `<lr-icon-button>`s, which expose `disabled` and `focus()` but are
   *  not `HTMLButtonElement`s; read both structurally. */
  focusMoveButton(direction: 'up' | 'down'): boolean {
    const disabled = direction === 'up' ? this.moveUpDisabled : this.moveDownDisabled;
    if (disabled) return false;
    const part = direction === 'up' ? 'move-up-button' : 'move-down-button';
    const button = this.shadowRoot?.querySelector(`[part='${part}']`) as
      | (HTMLElement & { disabled?: boolean })
      | null;
    if (!button || button.disabled) return false;
    button.focus();
    return true;
  }

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined) this.contentLabel = undefined;
    super.requestUpdate(...args);
  }

  /** The host `aria-label` as an authored name: an explicitly empty value is the opt-out from row
   *  context, while a blank or whitespace-only one names nothing and counts as absent. */
  private get authoredItemLabel(): string | null {
    const authored = this.hostAccessibleLabel;
    if (authored === null) return null;
    return authored === '' || authored.trim() !== '' ? authored : null;
  }

  private get resolvedItemLabel(): string {
    // A blank or whitespace-only aria-label is no name; an explicitly empty one is the opt-out.
    const authored = this.authoredItemLabel;
    if (authored !== null) return authored;
    return this.contentLabel ??= composedAccessibilityTextResult(this.childNodes, {
      ancestorBoundary: this,
      maxCharacters: 256,
      maxDepth: 16,
      maxNodes: 128,
      requireRendered: false,
      skipRootAncestorValidation: true,
    }).text;
  }

  private refreshContentObserver(): void {
    this.contentLabel = undefined;
    this.contentObserver.clear();
    // A locked or auto-hidden row renders no move controls, so nothing reads the content label until it reveals them.
    if (this.authoredItemLabel !== null || this.locked || this.ownerState.controlsHidden || !this.isConnected) return;
    this.contentObserver.observe(this, {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
      attributeFilter: [
        'alt',
        'aria-hidden',
        'aria-label',
        'aria-labelledby',
        'hidden',
        'inert',
        'open',
        'title',
      ],
    });
  }

  private onContentSlotChange = (): void => {
    this.refreshContentObserver();
    if (!this.locked && !this.ownerState.controlsHidden) this.requestUpdate();
  };

  override connectedCallback(): void {
    super.connectedCallback();
    this.refreshContentObserver();
  }

  override disconnectedCallback(): void {
    this.contentObserver.clear();
    super.disconnectedCallback();
  }

  private onMoveUpClick = (): void => {
    if (this.moveUpDisabled) return;
    this.emit('lr-move-request', { direction: 'up' });
  };

  private onMoveDownClick = (): void => {
    if (this.moveDownDisabled) return;
    this.emit('lr-move-request', { direction: 'down' });
  };

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('hostAccessibleLabel') || changed.has('locked')) this.refreshContentObserver();
    // `disabled` can invalidate a move the owning list is holding on this row.
    if (changed.has('value') || changed.has('locked') || changed.has('disabled')) {
      (this.owner as Partial<ReorderIdentityOwner> | null)?.[reorderIdentityChange]?.(this);
    }
    if (this.getAttribute('role') !== 'listitem') this.setAttribute('role', 'listitem');
    // The item label is read from light DOM, which the server never sees: a hydrating first render
    // keeps the server's empty label, and this re-reads it right after that render.
    this.seedFirstRenderState(this.resetContentLabel);
  }

  private readonly resetContentLabel = (): void => {
    this.contentLabel = undefined;
  };

  override render(): TemplateResult {
    if (this.locked || this.ownerState.controlsHidden) {
      return html`<div part="base">
        <span part="content"><slot @slotchange=${this.onContentSlotChange}></slot></span>
      </div>`;
    }
    // `nothing` rather than '' when empty: a hydrated empty text binding has no text node to update,
    // so the label read after hydration would otherwise never reach the DOM.
    const itemLabel = this.renderSlotPresence(false) ? this.authoredItemLabel ?? '' : this.resolvedItemLabel;
    return html`
      <div part="base">
        <span id=${this.moveUpLabelId} hidden>${this.localize('moveUp')}</span>
        <span id=${this.moveDownLabelId} hidden
          >${this.localize('moveDown')}</span
        >
        <span id=${this.itemLabelId} hidden>${itemLabel || nothing}</span>
        <lr-icon-button
          .strings=${this.strings}
          part="move-up-button"
          exportparts="button:move-up-button-control"
          .label=${this.localize('moveUp')}
          aria-labelledby=${`${this.moveUpLabelId} ${this.itemLabelId}`}
          ?disabled=${this.moveUpDisabled}
          @click=${this.onMoveUpClick}
        >
          ${chevronIcon()}
        </lr-icon-button>
        <lr-icon-button
          .strings=${this.strings}
          part="move-down-button"
          exportparts="button:move-down-button-control"
          .label=${this.localize('moveDown')}
          aria-labelledby=${`${this.moveDownLabelId} ${this.itemLabelId}`}
          ?disabled=${this.moveDownDisabled}
          @click=${this.onMoveDownClick}
        >
          ${chevronIcon()}
        </lr-icon-button>
        <span part="content"
          ><slot @slotchange=${this.onContentSlotChange}></slot
        ></span>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-reorder-item': LyraReorderItem;
  }
}
