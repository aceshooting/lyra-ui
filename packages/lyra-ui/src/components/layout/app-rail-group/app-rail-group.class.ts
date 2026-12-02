import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { nextId } from '../../../internal/a11y.js';
import { repairComposedFocus } from '../../../internal/focus-navigation.js';
import { chevronIcon } from '../../../internal/icons.js';
import { collectInitialSlotAssignment } from '../../../internal/initial-slot-collection.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import { slotHoldsHeading } from '../../../internal/heading-semantics.js';
import { tag } from '../../../internal/prefix.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { styles } from './app-rail-group.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_appRailGroupToggle } from '../../../internal/default-strings/layout.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface LyraAppRailGroupToggleDetail {
  /** Whether the group's content is (or, on the request, would be) shown. */
  expanded: boolean;
}

/** Which element paints a collapsible group's hover, focus and press fills. */
export type LyraAppRailGroupHighlight = 'toggle' | 'header';

/** When `[part="header-actions"]` is shown. */
export type LyraAppRailGroupHeaderActionsReveal = 'always' | 'hover';

export interface LyraAppRailGroupEventMap {
  'lr-toggle-request': CustomEvent<LyraAppRailGroupToggleDetail>;
  'lr-toggle': CustomEvent<LyraAppRailGroupToggleDetail>;
}

/**
 * `<lr-app-rail-group>` — a titled section of navigation items inside `<lr-app-rail>`.
 *
 * Grouping is by COMPOSITION: a group holds whatever it is given (`<lr-app-rail-item>`s, nested
 * groups, anything else a consumer slots), and has no items array, no renderer callback and no
 * model of its own. Nothing about its contents is described twice, so a group can never disagree
 * with what is actually rendered inside it.
 *
 * The group names itself with a real heading landmark (`role="heading"` plus a settable
 * `aria-level`, not a hard-wired `<h3>` whose level would be wrong in half the pages that embed a
 * rail), and labels its own `role="group"` container from that same heading — so a screen-reader
 * user reaches "Workspaces, group" instead of an unnamed run of links.
 *
 * `collapsible` opts in the standard disclosure shape: the heading's own text becomes a button
 * carrying `aria-expanded` and `aria-controls`, exactly as the accordion pattern prescribes,
 * rather than a separate unlabeled chevron next to an inert title. Collapsing goes through the
 * library's request/commit pair, so a consumer can veto it (`preventDefault()`) or resolve it
 * itself by assigning `collapsed` from the request listener.
 *
 * The owning rail marks a slotted group `icon-only` the same way it marks a slotted item, and the
 * group forwards that to the items and nested groups it DIRECTLY owns — including ones appended
 * later — so composition survives the rail's icon-only presentation without the rail having to
 * reach through it. A nested group re-forwards in turn, so exactly one element ever writes
 * `icon-only` onto any given node and a nested group clips its own heading too.
 *
 * @attribute icon-only - Presents the group in icon-only form, clipping its heading text and
 *   forwarding the state to the items and nested groups it owns. The owning rail sets it.
 * @customElement lr-app-rail-group
 * @slot - The group's navigation items. `<lr-app-rail-item>` and nested `<lr-app-rail-group>`
 *   children mirror the group's `icon-only` state automatically; anything else is rendered as
 *   given.
 * @slot heading - Rich heading content, replacing the `heading` property. Becomes the collapse
 *   control's own accessible name while `collapsible` is set. A heading element slotted here
 *   (`h1`–`h6` or `role="heading"`) keeps its own level: the `heading` part then drops its role and
 *   `aria-level`, re-checked whenever the slot's content changes.
 * @slot header-actions - Controls rendered beside the heading — an "add" button, an overflow menu.
 *   A SIBLING of the heading (and so of the collapse control inside it), matching `<lr-details>`'s
 *   header-actions shape, so activating one never toggles the group or closes the rail's mobile overlay.
 * @event lr-toggle-request - Cancelable proposal emitted before `collapsed` changes from the
 *   built-in collapse control. Call `preventDefault()` to keep the current state, or assign
 *   `collapsed` from the listener to resolve it yourself — a write during the dispatch suppresses
 *   the default commit even when it assigns the value the property already held. Not emitted for
 *   a direct `collapsed` write. `detail: LyraAppRailGroupToggleDetail` — `expanded` is the proposed state.
 * A listener handling only this disclosure can filter on `event.target === event.currentTarget`.
 * @event lr-toggle - The group finished expanding or collapsing. Non-cancelable, emitted after
 *   `collapsed` is written, and never emitted for a vetoed or listener-resolved request.
 *   `detail: LyraAppRailGroupToggleDetail` — `expanded` is the settled state.
 * @csspart base - The `role="group"` container.
 * @csspart header - The row holding the heading and any header actions. With `collapsible` and
 *   `highlight="header"` it paints the hover, focus and press fills behind both.
 * @csspart heading - The heading landmark. Carries `role="heading"` and `aria-level`, unless the
 *   `heading` slot holds its own heading element.
 * @csspart heading-text - The wrapper around the heading text/slot; visually clipped while
 *   `icon-only`, keeping the group's accessible name intact.
 * @csspart toggle - The collapse control, only rendered while `collapsible` is set. Renders
 *   `aria-expanded` in both states and takes its accessible name from the heading text. Resolves
 *   to a square hit target (matching the icon-button footprint used elsewhere in this library)
 *   while `icon-only`, instead of stretching across the header row.
 * @csspart toggle-icon - The wrapper around the collapse chevron. Direction-aware through this
 *   wrapper's own `transform`, never a second mirrored glyph.
 * @csspart header-actions - The wrapper around the `header-actions` slot. Hidden while empty.
 * @csspart content - The collapsible region holding the default slot.
 * @cssprop [--lr-app-rail-group-gap=var(--lr-space-xs)] - Gap between the group's own items.
 * @cssprop [--lr-app-rail-group-padding-block=var(--lr-space-xs)] - Block padding around
 *   `[part="base"]`.
 * @cssprop [--lr-app-rail-group-heading-color=var(--lr-color-text-quiet)] - Heading text color.
 * @cssprop [--lr-app-rail-group-heading-font-weight=var(--lr-font-weight-semibold)] - Heading weight.
 * @cssprop [--lr-app-rail-group-heading-gap=var(--lr-app-rail-group-gap)] - Space between the
 *   header and visible items. Falls back to the item gap when unset.
 * @cssprop [--lr-app-rail-group-heading-font-size=var(--lr-font-size-sm)] - Heading font size.
 * @cssprop [--lr-app-rail-group-hover-bg=var(--lr-color-brand-quiet)] - Collapse-control hover
 *   background.
 * @cssprop [--lr-app-rail-group-hover-color=var(--lr-color-brand)] - Collapse-control hover
 *   foreground.
 * @cssprop --lr-app-rail-group-active-bg - Collapse-control pressed background; defaults to the
 *   same brand-quiet active mix the rest of the rail uses.
 * @cssprop [--lr-app-rail-group-active-color=var(--lr-color-brand)] - Collapse-control pressed
 *   foreground.
 * @cssprop [--lr-app-rail-group-header-hover-bg=var(--lr-app-rail-group-hover-bg)] - `[part="header"]`'s
 *   fill while hovered or holding focus, with `collapsible` and `highlight="header"`.
 * @cssprop [--lr-app-rail-group-header-active-bg=var(--lr-app-rail-group-active-bg)] - `[part="header"]`'s
 *   fill while the collapse control is pressed, with `collapsible` and `highlight="header"`.
 *
 * @example
 * ```html
 * <lr-app-rail>
 *   <lr-app-rail-group heading="Workspaces" collapsible>
 *     <lr-app-rail-item href="/one">One</lr-app-rail-item>
 *     <lr-app-rail-item href="/two">Two</lr-app-rail-item>
 *   </lr-app-rail-group>
 * </lr-app-rail>
 * ```
 * @status experimental
 * @since 16.0.0
 */
export class LyraAppRailGroup extends LyraElement<LyraAppRailGroupEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    appRailGroupToggle: LYRA_DEFAULT_appRailGroupToggle,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** Projects a host-authored `aria-describedby` onto the shadow element that owns the role. */
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot?.querySelector<HTMLElement>('[part="base"]') ?? null,
  );

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
  }

  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, 'icon-only'];
  }

  /** The group's heading text. The `heading` slot replaces it when populated. */
  @property() heading = '';

  /** Heading semantic level. `none` keeps the title visible without a heading landmark. */
  @property({ attribute: 'heading-level' }) headingLevel: LyraHeadingLevel = '3';

  /** Opts in the built-in collapse control. `false` (the default) renders the heading as inert
   *  text, exactly as a plain section title. `collapsed` still governs whether the content
   *  renders, so a consumer can drive collapse entirely from its own chrome without opting in
   *  here. */
  @property({ type: Boolean, reflect: true }) collapsible = false;

  /** Which element paints a collapsible group's hover, focus and press fills. `toggle` (the
   *  default) paints only the collapse control. `header` paints `[part="header"]` instead, so one
   *  fill covers the collapse control and `header-actions` alike while the header is hovered or
   *  holds focus; the actions stay outside the collapse button. No effect without `collapsible`.
   *  An unrecognized value behaves as `toggle`. */
  @property({ reflect: true }) highlight: LyraAppRailGroupHighlight = 'toggle';

  /** When `[part="header-actions"]` is shown. `always` (the default) keeps it visible. `hover`
   *  fades it in only while the header is hovered or holds focus; it keeps its space and stays in
   *  the focus order, so a keyboard user tabbing to an action reveals it. Devices without a
   *  hovering pointer always show it. An unrecognized value behaves as `always`. */
  @property({ attribute: 'header-actions-reveal', reflect: true })
  headerActionsReveal: LyraAppRailGroupHeaderActionsReveal = 'always';

  /** Whether the group's content is hidden. `false` by default — a nav section that hid itself on
   *  first paint would be the surprising default.
   *  @default false */
  @property({ type: Boolean, reflect: true })
  get collapsed(): boolean {
    return this._collapsed;
  }
  set collapsed(next: boolean) {
    const old = this._collapsed;
    this._collapsed = next;
    // Unconditional, including for a write of the value already held: the guard records that a
    // write HAPPENED, which is the only question a synchronous listener's self-resolution can be
    // answered by (a value compare reports "unchanged" for exactly that case).
    markVetoGuardWrite(this.toggleGuard);
    this.requestUpdate('collapsed', old);
  }
  private _collapsed = false;

  private readonly toggleGuard = new VetoWriteGuard();

  @state() private hasHeadingSlot = false;
  @state() private hasHeaderActionsSlot = false;
  // happy-dom never fires a slot's INITIAL `slotchange` (only a later mutation), so these two are
  // also collected once from `firstUpdated()` -- see `collectInitialSlotAssignment`'s doc.
  @query('slot[name="heading"]') private headingSlot?: HTMLSlotElement;
  @query('slot[name="header-actions"]') private headerActionsSlot?: HTMLSlotElement;

  private readonly headingId = nextId('app-rail-group-heading');
  private readonly contentId = nextId('app-rail-group-content');

  private get safeHeadingLevel() {
    return resolveHeadingLevel(this.headingLevel);
  }

  /** Focuses the collapse button when collapsible, or the host for a plain group. */
  override focus(options?: FocusOptions): void {
    if (this.collapsible && this.deferFocusUntilRendered(options)) return;
    const toggle = this.toggleButton;
    if (toggle) toggle.focus(options);
    else super.focus(options);
  }

  /** Removes focus from the collapse button when rendered, or from the host. */
  override blur(): void {
    const toggle = this.toggleButton;
    if (toggle) toggle.blur();
    else super.blur();
  }

  /** Activates the collapse button when rendered, or dispatches the native host click. */
  override click(): void {
    const toggle = this.toggleButton;
    if (toggle) toggle.click();
    else super.click();
  }

  private get toggleButton(): HTMLButtonElement | null {
    if (!this.collapsible) return null;
    return this.renderRoot?.querySelector<HTMLButtonElement>('[part="toggle"]') ?? null;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.syncOwnedItems();
  }

  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    super.attributeChangedCallback(name, oldValue, newValue);
    if (name !== 'icon-only' || oldValue === newValue) return;
    this.syncOwnedItems();
    this.requestUpdate();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const content = this.renderRoot?.querySelector('[part="content"]');
    if (changed.has('collapsed') && this._collapsed && content) {
      repairComposedFocus(content, () => this.renderRoot.querySelector('[part="toggle"]'));
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.syncOwnedItems();
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // happy-dom (through at least 20.14.5) never fires a slot's INITIAL `slotchange` -- only a
    // later mutation to an already-connected slot -- so `hasHeadingSlot`/`hasHeaderActionsSlot`
    // would otherwise stay `false` forever for a group whose `heading`/`header-actions` children
    // already exist at connect. Collect once here too, from each slot's current assignment;
    // `applyHeadingSlotPresence()`/`applyHeaderActionsSlotPresence()` recompute the same boolean
    // from scratch every time, so a real browser also firing the initial event contributes no
    // duplicate side effect. Deferred a microtask for the same reason `select.class.ts`'s own
    // `firstUpdated()` defers: `hasHeadingSlot`/`hasHeaderActionsSlot` are reactive `@state()`, and
    // writing one synchronously here -- after this same update has already been marked complete --
    // would trip Lit's "scheduled an update after an update completed" dev warning.
    const headingSlot = this.headingSlot;
    const headerActionsSlot = this.headerActionsSlot;
    queueMicrotask(() => {
      collectInitialSlotAssignment(headingSlot, (s) => this.applyHeadingSlotPresence(s));
      collectInitialSlotAssignment(headerActionsSlot, (s) => this.applyHeaderActionsSlotPresence(s));
    });
  }

  /** Mirrors this group's `icon-only` state onto every `<lr-app-rail-item>` and nested
   *  `<lr-app-rail-group>` it DIRECTLY owns. The rail cannot reach these itself:
   *  `assignedElements({ flatten: true })` expands nested `<slot>` elements, not element children,
   *  so a group's contents never appear in the rail's own assignment list.
   *
   *  One owner per node, exactly as the rail already treats its own top level. A deep
   *  `querySelectorAll` would let an outer group write `icon-only` onto items a nested group also
   *  writes -- and because that selector matched only items, the nested group never received
   *  `icon-only` itself, so its own next sync (it runs from `connectedCallback`, `updated` and the
   *  default slot's `slotchange`) read `false` and stripped the attribute the outer group had just
   *  set, unclipping every label inside it in a narrow rail. Marking the nested group instead
   *  cascades through that group's own `attributeChangedCallback`, which also gets its heading
   *  clipped -- something the item-only selector could never do.
   *
   *  Gated on `isConnected` so a detached group stops claiming ownership of nodes appended to it
   *  afterwards. */
  private syncOwnedItems(): void {
    if (!this.isConnected) return;
    const iconOnly = this.hasAttribute('icon-only');
    const groupTag = tag('app-rail-group');
    for (const node of this.querySelectorAll(`${tag('app-rail-item')}, ${groupTag}`)) {
      // Resolved from the PARENT, never the node: `closest()` matches the node itself first, so a
      // nested group asked directly would always answer "I own myself" and never be marked.
      if ((node.parentElement?.closest(groupTag) ?? null) !== this) continue;
      node.toggleAttribute('icon-only', iconOnly);
    }
  }

  /** `assignedNodes({ flatten: true })` returns a slot's FALLBACK content when nothing is assigned
   *  to it -- and this slot's fallback IS `this.heading`. Reading only the flattened list made the
   *  state oscillate: fallback present -> `hasHeadingSlot` -> render `nothing` as the fallback ->
   *  list empty -> `hasHeadingSlot` false -> render the heading again, forever. WebKit fires
   *  `slotchange` for a fallback-content mutation where Chromium and Firefox do not, so the first
   *  `heading` write after mount hung the page outright there (a microtask loop, so no timer ever
   *  ran again). Gate on the UNFLATTENED list first -- it never contains fallback -- and flatten
   *  only once something really is assigned, which still resolves a consumer's forwarding
   *  `<slot>` down to its own (possibly empty) content. */
  private onHeadingSlotChange = (event: Event): void => {
    this.applyHeadingSlotPresence(event.target as HTMLSlotElement);
  };

  private applyHeadingSlotPresence(slot: HTMLSlotElement): void {
    this.hasHeadingSlot =
      slot.assignedNodes().length > 0 && slot.assignedNodes({ flatten: true }).length > 0;
    if (slotHoldsHeading(this, 'heading') !== this.slottedHeadingSemantics) this.requestUpdate();
  }

  /** Whether the last render saw a heading element in the heading slot. */
  private slottedHeadingSemantics = false;

  private onHeaderActionsSlotChange = (event: Event): void => {
    this.applyHeaderActionsSlotPresence(event.target as HTMLSlotElement);
  };

  private applyHeaderActionsSlotPresence(slot: HTMLSlotElement): void {
    this.hasHeaderActionsSlot = slot
      .assignedNodes({ flatten: true })
      .some((node) => node.nodeType !== 3 || (node.textContent ?? '').trim() !== '');
  }

  private onContentSlotChange = (): void => {
    this.syncOwnedItems();
  };

  private onToggleClick = (): void => {
    const expanded = this._collapsed;
    requestThenCommit({
      requestDetail: { expanded },
      emitRequest: (detail, init: { cancelable: true }) =>
        this.emit('lr-toggle-request', detail, init),
      guard: this.toggleGuard,
      commit: () => {
        this.collapsed = !expanded;
        this.emit('lr-toggle', { expanded });
      },
    });
  };

  override render(): TemplateResult {
    const named = this.hasHeadingSlot || (this.heading?.trim() ?? '') !== '';
    this.slottedHeadingSemantics = slotHoldsHeading(this, 'heading');
    // A slotted heading element owns the semantics; wrapping it in a second heading would nest them.
    const headingLevel = named && !this.slottedHeadingSemantics ? this.safeHeadingLevel : undefined;
    const headingContent = html`<span part="heading-text"
      ><slot name="heading" @slotchange=${this.onHeadingSlotChange}
        >${this.hasHeadingSlot ? nothing : this.heading}</slot
      ></span
    >`;
    return html`
      <div part="base" role="group" aria-labelledby=${named ? this.headingId : nothing}>
        <div part="header">
          <div
            part="heading"
            id=${this.headingId}
            role=${headingLevel ? 'heading' : nothing}
            aria-level=${headingLevel ?? nothing}
          >
            ${this.collapsible
              ? html`<button
                  part="toggle"
                  type="button"
                  aria-expanded=${this._collapsed ? 'false' : 'true'}
                  aria-controls=${this.contentId}
                  aria-label=${named
                    ? nothing
                    : this.localize('appRailGroupToggle')}
                  @click=${this.onToggleClick}
                >
                  <span part="toggle-icon" aria-hidden="true">${chevronIcon()}</span>${headingContent}
                </button>`
              : headingContent}
          </div>
          <span part="header-actions" ?hidden=${!this.hasHeaderActionsSlot}
            ><slot
              name="header-actions"
              @slotchange=${this.onHeaderActionsSlotChange}
            ></slot
          ></span>
        </div>
        <div part="content" id=${this.contentId} ?hidden=${this._collapsed}>
          <slot @slotchange=${this.onContentSlotChange}></slot>
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-app-rail-group': LyraAppRailGroup;
  }
}
