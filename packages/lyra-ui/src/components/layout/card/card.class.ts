import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { composedAccessibilityText } from '../../../internal/accessibility-visibility.js';
import { AccessibleTextController } from '../../../internal/accessible-text-controller.js';
import { containsNestedInteractive } from '../../../internal/nested-interactive.js';
import { resolveGuardedRel } from '../../../internal/link-rel.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { capturePointer, releasePointer } from '../../../internal/pointer-capture.js';
import { safeLinkHref } from '../../../internal/safe-url.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { verticalOrientationConverter, type LyraOrientation } from '../../../internal/shared-unions.js';
import { appearanceConverter, type LyraAppearance } from '../../../internal/variants.js';
import { styles } from './card.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_open } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface LyraCardEventMap {
  'lr-card-activate': CustomEvent<null>;
}

/** Every slot whose assigned content feeds the content-derived activation name. */
const CARD_NAME_SLOTS = [
  '', 'header', 'label-end', 'media', 'image', 'footer', 'actions', 'header-actions', 'footer-actions',
] as const;

const CARD_APPEARANCE = appearanceConverter('outlined');

/**
 * `<lr-card>` — a generic, styled bordered content container: the "small bordered surface with
 * padding" idiom common to hero highlights, clickable grid tiles, and management-list items. A
 * direct `<lr-*>` counterpart to `<wa-card>`'s contract, staying slot-compatible with
 * `lr-result-card` where they overlap.
 *
 * The header is allocation-responsive: long or translated header content can shrink and wrap,
 * and the actions group moves onto another line when both no longer fit side by side.
 *
 * **Overflow is clipped, deliberately, and the card never picks a scroll owner for you.**
 * `[part='base']` stretches to the host's allocated block-size and clips its overflow — that clip
 * is what keeps a full-bleed `media`/`image` child inside the rounded border. So a card given a
 * *definite* allocation (a fixed grid row, an explicit `block-size`) clips body content taller
 * than that allocation rather than growing or scrolling; in an auto-sized row it simply grows and
 * nothing is clipped. Neither upstream card exposes an overflow, block-size, or scroll hook, and
 * this one deliberately adds none either: the public `body` part already carries the whole
 * decision, and a `::part()` rule from the consumer's tree wins over the shadow stylesheet
 * regardless of specificity. A fixed-height tile whose body must hold more content therefore says
 * so itself — `lr-card::part(body) { overflow: auto; }` — which also leaves `max-block-size`,
 * `scrollbar-gutter`, and `overscroll-behavior` in the consumer's hands.
 *
 * The semantic owner (the activation button, the linked anchor, or the passive base) receives the
 * host's `aria-describedby` references, including targets inserted later.
 *
 * @customElement lr-card
 * @slot - The card body.
 * @slot header - Header row content, rendered above the body.
 * @slot label-end - Inline content right after the `header` content (a help icon or a badge),
 *   before the header actions. Opens the header on its own; not shown in the horizontal orientation.
 * @slot media - Media content, rendered above the header or at logical start when horizontal.
 * @slot image - Shoelace-compatible alias for `media`.
 * @slot footer - Footer content, rendered below the body.
 * @slot actions - Horizontal-card actions; retained as the legacy header-actions alias vertically.
 * @slot header-actions - Controls rendered alongside the vertical header.
 * @slot footer-actions - Controls rendered alongside the vertical footer.
 * @csspart base - The outer container (a `<div>`, or a stretched `<a>` behind the consumer slots
 *   when `href` is set).
 * @csspart activation-button - The native whole-card action, rendered while `actionable`
 *   without `href`. It is a sibling of slotted controls, so actionable descendants are never
 *   nested inside another actionable role.
 * @csspart media - Wrapper around the `media` and `image` slots. Hidden entirely when empty.
 * @csspart image - Shoelace-compatible alias on the same wrapper as `media`.
 * @csspart header - Wrapper around the `header` and `label-end` slots and `actions`. Hidden entirely
 *   when all of them are empty.
 * @csspart label-end - Wrapper around the `label-end` slot. Hidden entirely when empty.
 * @csspart actions - Wrapper around the `actions` and `header-actions` slots. Hidden entirely
 *   when both are empty; a horizontal card shows only `actions` there.
 * @csspart body - Wrapper around the default slot.
 * @csspart footer - Wrapper around the `footer` and `footer-actions` slots. Hidden entirely when
 *   both are empty.
 * @attr aria-pressed - Toggle state forwarded reactively onto the native `activation-button`:
 *   `true`, `false` or `mixed`. Anything else is ignored rather than passed through, so a typo
 *   never reaches the accessibility tree. A LINKED card does not receive it -- `link` has no
 *   pressed state, and asserting one there is an ARIA conformance failure, not a nicety.
 * @attr aria-current - Current-item state forwarded reactively onto whichever control the card
 *   renders, the activation button OR the stretched link (`aria-current` is global, and a
 *   current-page link is its commonest use): `page`, `step`, `location`, `date`, `time`, `true`
 *   or `false`.
 * @event lr-card-activate - The whole card was activated (click, or Enter/Space on the native
 * `activation-button`). No detail. Only fired while `actionable` is set **without** `href`
 * -- with `href` the stretched native `<a>` is the activation. Never fired for an interaction that
 * originated in a slotted control (a button, link, input, or anything else focusable), so a card
 * can keep its own action buttons. A text selection inside the card suppresses only the pointer
 * click that ends a drag-selection; Enter/Space and `click()` still activate.
 * @cssprop [--spacing=var(--padding,var(--lr-space-m))] - Space around and between card sections.
 * @cssprop [--padding=var(--lr-space-m)] - Shoelace-compatible section padding and gap, used where
 *   `--spacing` is unset.
 * @cssprop [--border-color=var(--lr-color-border-subtle)] - Shoelace-compatible border color. Also
 *   recolours the header and footer dividers, and inherits into slotted content such as a nested
 *   `lr-data-grid`; use `--lr-card-border-color` to colour the outer border alone.
 * @cssprop [--lr-card-label-end-gap=var(--lr-space-xs)] - Gap between the header content and the `label-end` slot.
 * @cssprop [--lr-card-body-padding=var(--spacing,var(--padding,var(--lr-space-m)))] - Padding of the body
 *   only; `--spacing` also moves the header, footer and the gaps.
 * @cssprop [--lr-card-border-color=var(--border-color,var(--lr-color-border-subtle))] - Colour of the
 *   card's outer border only (the control-grade `--lr-color-border` while `actionable` or linked).
 *   Does not touch the header/footer dividers and does not inherit into slotted content. Wins over
 *   `--border-color`; the transparent `filled`, `accent` and `plain` edges and the interactive
 *   hover/pressed colours still apply.
 *   Unset, an `actionable` or linked (`href`) card's outer edge falls back to `--lr-color-border`
 *   instead: that edge is then the whole-card control's only visible boundary.
 * @cssprop [--border-radius=var(--lr-radius-container)] - Shoelace-compatible corner radius.
 * @cssprop [--border-width=var(--lr-border-width-thin)] - Shoelace-compatible border width.
 * @cssprop [--lr-card-outlined-bg=var(--lr-color-surface-container-low)] - Background of the DEFAULT
 *   (`outlined`) appearance, and of `accent`, which adds a stripe without restating a surface.
 *   Mirrors `<lr-details>`'s `--lr-details-outlined-bg`.
 * @cssprop [--lr-card-filled-bg=var(--lr-color-brand-quiet)] - Filled appearance background.
 * @cssprop [--lr-card-filled-outlined-bg=var(--lr-color-brand-quiet)] - Filled-outlined background.
 * @cssprop [--lr-card-filled-quiet-text-mix=40%] - How far `--lr-color-text-quiet` is mixed toward the body text colour inside `filled` and `filled-outlined` cards, so quiet text keeps AA on the tinted ground.
 * @cssprop [--lr-card-accent-border-color=var(--lr-color-brand)] - Accent stripe color.
 * @cssprop [--lr-card-interactive-hover-border-color=var(--lr-color-brand)] - Interactive hover border.
 * @cssprop [--lr-card-interactive-active-border-color=var(--lr-color-brand)] - Interactive pressed border.
 * @cssprop --lr-card-interactive-active-overlay - Interactive pressed overlay; unset, it is a
 *   transparent active mix.
 * @cssprop --lr-card-shadow - Box shadow of the card surface. **Undeclared by default**, so
 *   `box-shadow` falls back to `none`. Set it
 *   (e.g. a raised card in a flat layout) without a `::part(base)` rule.
 * @cssprop [--lr-card-interactive-hover-shadow=var(--lr-card-shadow, none)] - Box shadow of an
 *   `actionable`/linked card's base while hovered. Falls back to `--lr-card-shadow` itself, so a
 *   card given only a resting shadow keeps that exact shadow on hover; set this independently to
 *   lift an actionable card a further step on hover.
 * @cssprop [--lr-card-interactive-hover-transform=none] - Transform of an `actionable`/linked
 *   card while hovered, such as `translateY(-2px)` for a lift. Suppressed under
 *   `prefers-reduced-motion: reduce` and `data-lr-motion="reduce"`.
 * @cssprop [--lr-card-transition=border-color var(--lr-transition-fast), box-shadow var(--lr-transition-fast), transform var(--lr-transition-fast)] -
 *   Transition of an `actionable`/linked card's hover paint. Suppressed under
 *   `prefers-reduced-motion: reduce` and `data-lr-motion="reduce"`, including a custom value.
 * @cssprop [--lr-card-body-display=block] - `display` of `[part="body"]` (defaults to `flex` while
 *   `fill-body` is set). Set `flex` or `grid` to lay body content out horizontally or in columns.
 * @cssprop [--lr-card-body-direction=column] - `flex-direction` of `[part="body"]` when its display
 *   is flex (for example `row` for horizontal body content).
 * @cssprop [--lr-card-body-grid-template-columns=none] - `grid-template-columns` of `[part="body"]`
 *   when `--lr-card-body-display` is `grid`.
 * @cssprop [--lr-card-body-gap=0] - Gap between the body's slotted children in flex or grid body layouts (including `fill-body`).
 * @cssprop [--lr-card-body-justify=normal] - `justify-content` of `[part="body"]` in flex or grid
 *   layouts (including `fill-body`), for example `center` to centre short content in an equal-height grid.
 * @cssprop [--lr-card-body-align=normal] - `align-items` of `[part="body"]` in flex or grid layouts
 *   (including `fill-body`); `normal` stretches children across the body.
 * @cssprop [--lr-card-min-block-size=auto] - Minimum block size of the card surface.
 * @status stable
 * @since 4.0.0
 */
export class LyraCard extends LyraElement<LyraCardEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    open: LYRA_DEFAULT_open,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  private _appearance: LyraAppearance = 'outlined';
  private _orientation: LyraOrientation = 'vertical';

  constructor() {
    super();
    this.requestUpdate('appearance', undefined);
    this.requestUpdate('orientation', undefined);
  }

  /** Visual treatment, mirroring `wa-card`'s `appearance` vocabulary. `'outlined'` (the default)
   *  is a bordered surface -- the common "small bordered surface with padding" idiom. */
  @property({ reflect: true, converter: CARD_APPEARANCE })
  get appearance(): LyraAppearance {
    return this._appearance;
  }
  set appearance(value: LyraAppearance) {
    const previous = this._appearance;
    const next = CARD_APPEARANCE.normalizeReflected(this, 'appearance', value);
    this._appearance = next;
    this.requestUpdate('appearance', previous);
  }

  /** Section flow, using the shared `LyraOrientation` vocabulary. Horizontal cards arrange
   * media, body, and `actions` side by side. */
  @property({ reflect: true, converter: verticalOrientationConverter })
  get orientation(): LyraOrientation {
    return this._orientation;
  }
  set orientation(value: LyraOrientation) {
    const previous = this._orientation;
    const next = verticalOrientationConverter.normalizeReflected(this, 'orientation', value);
    this._orientation = next;
    this.requestUpdate('orientation', previous);
  }

  /** SSR presence hints. Hydrated cards also detect populated slots automatically. */
  @property({ type: Boolean, attribute: 'with-header', reflect: true })
  withHeader = false;
  /** SSR presence hint that the `header-actions` slot is populated. */
  @property({ type: Boolean, attribute: 'with-header-actions', reflect: true })
  withHeaderActions = false;
  /** SSR presence hint that the `media` slot is populated. */
  @property({ type: Boolean, attribute: 'with-media', reflect: true })
  withMedia = false;
  /** SSR presence hint that the `footer` slot is populated. */
  @property({ type: Boolean, attribute: 'with-footer', reflect: true })
  withFooter = false;
  /** SSR presence hint that the `footer-actions` slot is populated. */
  @property({ type: Boolean, attribute: 'with-footer-actions', reflect: true })
  withFooterActions = false;

  /** Opt-in no-link whole-card action behavior: the hover/focus-visible treatment (border-color shift,
   *  `cursor: pointer`) plus, when `href` is **not** also set, real activation semantics --
   *  `[part='activation-button']` becomes the focusable native button, responds to Enter/Space,
   *  and emits `lr-card-activate`. With `href` set the stretched native `<a>` owns navigation and
   *  `lr-card-activate` is never fired. `false` (the default) renders static output: no button, no listeners, no events. */
  @property({ type: Boolean, reflect: true }) actionable = false;

  /** Lays the body out as a column flex box that fills the card's spare height, so its slotted
   *  children stack with `--lr-card-body-gap` and one can pin itself to the bottom with
   *  `margin-block-start: auto` in an equal-height card grid. Reflects as `fill-body`. */
  @property({ type: Boolean, attribute: 'fill-body', reflect: true }) fillBody = false;

  /** Turns the card's OWN activation off: the native `activation-button` renders `disabled`, a
   *  linked card's stretched `<a>` loses its `href` (so it genuinely cannot navigate rather than
   *  merely claiming `aria-disabled` on a live link, matching `<lr-button>`/`<lr-icon-button>`)
   *  and leaves the tab order, `lr-card-activate` stops firing from every path including
   *  `click()`, and the card paints at `--lr-opacity-disabled` with a `not-allowed` cursor.
   *
   *  Scoped to the card's own action: a passive card (no `actionable`, no `href`) has nothing to
   *  turn off, so `disabled` leaves it byte-identical rather than dimming inert content into a
   *  claim the card cannot back with behavior. Slotted controls stay the consumer's own to
   *  disable -- a card is a container, and silently disabling somebody else's buttons is not a
   *  state this component can honestly own.
   *
   *  Like `<lr-icon-button>`, a card is deliberately NOT form-associated (it is a layout
   *  container, not a form control, and enrolling every card in `form.elements` would be a far
   *  larger change than the state it buys), so an ancestor `<fieldset disabled>` does not cascade
   *  here -- disable each card explicitly. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Accessible name forwarded to the native activation owner. The `aria-label` attribute/property
   *  applies by presence to the interactive button or linked anchor, including an explicitly empty
   *  value. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  // The native activation control owns the card's interactive ARIA state.
  @property({ attribute: 'aria-pressed' }) private triggerPressed: string | null = null;
  @property({ attribute: 'aria-current' }) private triggerCurrent: string | null = null;
  /** Space-separated ids that describe the card; forwarded to the inner interactive element instead of the host. */
  @property({ attribute: 'aria-describedby' }) private hostDescribedBy: string | null = null;

  /** When set, a real stretched `<a href=...>` renders behind the card's consumer slots for a
   *  whole-card link (e.g. a wide CTA tile). Slotted controls remain independent actions; clicks
   *  in noninteractive card content retain their native button and modifier keys. Unset (the default) renders a plain
   *  `<div>`. */
  @property() href?: string | undefined;

  /** Native anchor target, used only while `href` resolves to a link. Any target forces the
   *  `noopener noreferrer` security floor while preserving safe author `rel` tokens. */
  @property() target?: string | undefined;

  /** Author-settable relationship tokens. `opener` is always stripped; whenever `target` is set,
   *  the rendered link force-adds `noopener noreferrer` without discarding other tokens. */
  @property() rel?: string;

  private get resolvedRel(): string | undefined {
    return resolveGuardedRel(this.rel, this.target);
  }

  private readonly slotPresence = new SlotPresenceController(this);
  @state() private accessibleContentText = '';
  private readonly contentTextObserver = new AccessibleTextController(
    this, CARD_NAME_SLOTS, () => {
      if (this.needsAccessibleContentText()) this.recomputeAccessibleContentText();
    }, ['alt', 'aria-labelledby', 'slot'],
  );
  private semanticFocusOrigin?: Element;
  /** Installed only while the host names description targets, so a card without one stays
   *  observer-free; it follows the semantic owner across mode changes and late targets. */
  private hostDescription?: HostDescriptionController;

  private syncHostDescription(): void {
    if (this.hostDescribedBy === null) {
      if (!this.hostDescription) return;
      this.hostDescription.hostDisconnected();
      this.removeController(this.hostDescription);
      this.hostDescription = undefined;
      return;
    }
    this.hostDescription ??= new HostDescriptionController(this, () => this.semanticOwner());
  }

  private semanticOwner(): HTMLElement | null {
    const root = this.renderRoot;
    if (!root) return null;
    return (
      root.querySelector<HTMLElement>('a[part="base"]') ??
      root.querySelector<HTMLElement>('button[part="activation-button"]') ??
      root.querySelector<HTMLElement>('div[part="base"]')
    );
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('href') || changed.has('actionable')) {
      const previous = this.semanticOwner();
      const nextKind = safeLinkHref(this.href)
        ? 'a'
        : this.actionable
          ? 'button'
          : 'div';
      this.semanticFocusOrigin =
        previous !== null &&
        previous.localName !== nextKind &&
        shadowFocusTarget(this) === previous
          ? previous
          : undefined;
    }
    this.syncAccessibleContentText();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // Not gated on `changed`: an engine may deliver the attribute callback for an element-reference
    // write while the first update is already rendering, and Lit drops that change record.
    this.syncHostDescription();
    const focusOrigin = this.semanticFocusOrigin;
    this.semanticFocusOrigin = undefined;
    if (!focusOrigin) return;
    this.scheduleAfterUpdate(() => {
      if (!mayRestoreHostFocus(this, focusOrigin)) return;
      const target = this.semanticOwner();
      target?.focus();
    }, 'card-owner-focus');
  }

  /** True when the user drag-selected text inside this card: that mouseup also fires a click. */
  private hasSelectionInside(): boolean {
    const root = this.getRootNode() as Partial<Document>;
    // The owner document's selection, not the script realm's: a card adopted into another frame
    // must read that frame's selection when its shadow root has no getSelection() of its own.
    const selection = root.getSelection?.() ?? this.ownerDocument.getSelection?.();
    return Boolean(selection && !selection.isCollapsed && selection.containsNode(this, true));
  }

  /**
   * A card is a *container*, so it cannot forbid focusable children the way `<lr-chip>`'s
   * `toggleable` mode does -- which is exactly why `[part='base']` deliberately carries no
   * `role="button"` (axe-core's `nested-interactive` rule, which this library's own a11y gate
   * enforces, forbids a focusable descendant of a `role="button"` ancestor). The trade-off is that
   * "did the user aim at the card, or at a control inside it?" has to be answered at event time
   * instead: walk `composedPath()` from the original target up to the current card interaction
   * region and bail out if anything along the way is itself a control. `composedPath()` (rather
   * than `e.target`) is what makes this work through a slotted component's own shadow root -- a
   * click on `<lr-button>` retargets to the host, but its composed path still contains the
   * internal native `<button>`.
   */
  private onBaseClick = (e: Event): void => {
    // The activation button is `pointer-events: none`, so a pointer press lands on the card
    // content and reaches this listener instead -- native `disabled` alone therefore closes only
    // the keyboard path, and this guard is what closes the pointer one.
    if (this.disabled || e.defaultPrevented) return;
    const origin = e.composedPath()[0];
    // A click on the activation button itself comes from the keyboard or click(), never from a
    // pointer drag (the button takes no pointer events), so a text selection does not veto it.
    if (
      isElementNode(origin) &&
      origin.getAttribute('part') === 'activation-button'
    ) {
      this.emit('lr-card-activate', null);
      return;
    }
    if (this.hasSelectionInside() || containsNestedInteractive(e, e.currentTarget)) return;
    this.emit('lr-card-activate', null);
  };

  private usesLinkedPointerCapture(event: MouseEvent): boolean {
    return event.button === 1 || (event.button === 0 && (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey));
  }

  private onLinkedContentPress = (event: PointerEvent): void => {
    if (!event.isTrusted || this.disabled || event.defaultPrevented || this.hasSelectionInside()) return;
    if (!this.usesLinkedPointerCapture(event)) return;
    if (containsNestedInteractive(event, event.currentTarget)) return;
    // A captured pointer releases on the real link, so the browser receives the trusted click
    // or auxclick and applies its own tab/window policy for this gesture.
    const link = this.renderRoot.querySelector<HTMLAnchorElement>('a[part~="base"][href]');
    if (link) capturePointer(link, event.pointerId);
  };

  private onLinkedPointerActivation = (event: MouseEvent): void => {
    if (!event.isTrusted || event.detail === 0 || !this.usesLinkedPointerCapture(event)) return;
    if (this.outsideLink(event)) event.preventDefault();
  };

  private outsideLink(event: MouseEvent): boolean {
    const rect = (event.currentTarget as HTMLAnchorElement).getBoundingClientRect();
    return event.clientX < rect.left || event.clientX >= rect.right || event.clientY < rect.top || event.clientY >= rect.bottom;
  }

  private onLinkedPointerMove = (event: PointerEvent): void => {
    const link = event.currentTarget as HTMLAnchorElement;
    if (!link.hasPointerCapture(event.pointerId)) return;
    if (this.outsideLink(event)) releasePointer(link, event.pointerId);
  };

  private onLinkedContentClick = (e: MouseEvent): void => {
    if (e.type === 'auxclick' && e.button !== 1) return;
    // Returning BEFORE the stopPropagation() below is deliberate: a disabled card swallows its own
    // navigation proxy, not the consumer's click event.
    if (this.disabled) return;
    if (e.defaultPrevented || this.hasSelectionInside() || containsNestedInteractive(e, e.currentTarget)) return;
    // Replace the proxy source click with the native anchor click. Without containment, both
    // composed events escape the card and one physical activation looks like two application
    // clicks even though navigation happens only once.
    const anchor = this.renderRoot.querySelector<HTMLAnchorElement>('a[part~="base"][href]');
    if (!anchor) return;
    e.stopPropagation();
    const Mouse = this.ownerDocument.defaultView?.MouseEvent ?? MouseEvent;
    const activation = new Mouse(e.type, {
      bubbles: true, cancelable: true, composed: true, view: this.ownerDocument.defaultView,
      button: e.button, buttons: e.buttons, detail: e.detail,
      ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey,
      clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY,
    });
    if (!anchor.dispatchEvent(activation)) e.preventDefault();
  };

  override connectedCallback(): void {
    this.contentTextObserver.setEnabled(this.needsAccessibleContentText());
    super.connectedCallback();
    // The first connection seeds from willUpdate(); a reconnect re-reads content that may have
    // changed while detached, which schedules a render only when the name actually changed.
    if (this.hasUpdated && this.needsAccessibleContentText()) this.recomputeAccessibleContentText();
  }

  /** The authored whole-card name: a host `aria-label` (whitespace-only counts as absent), or an
   *  explicitly empty `accessibleLabel`; `null` lets card or linked content name the control. */
  private authoredAccessibleLabel(): string | null {
    const authored = hostAriaLabel(this);
    if (authored !== null) return authored;
    return this.accessibleLabel === '' ? '' : null;
  }

  private needsAccessibleContentText(): boolean {
    return this.actionable && !safeLinkHref(this.href) && this.authoredAccessibleLabel() === null;
  }

  private syncAccessibleContentText(): void {
    this.contentTextObserver.setEnabled(this.needsAccessibleContentText());
    if (!this.needsAccessibleContentText()) {
      this.accessibleContentText = '';
      return;
    }
    // A hydrating first render must reproduce the server's fallback name, so the browser-only
    // content read is deferred past it; a client-only mount still seeds synchronously.
    if (!this.hasUpdated) this.seedFirstRenderState(() => this.recomputeAccessibleContentText());
    else if (this.accessibleContentText === '') this.recomputeAccessibleContentText();
  }

  private recomputeAccessibleContentText(): void {
    this.accessibleContentText = composedAccessibilityText(this.childNodes, { requireRendered: false })
      .replace(/\s+/g, ' ')
      .trim();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.semanticFocusOrigin = undefined;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.contentTextObserver.adopted();
    this.hostDescription?.adopted();
  }

  /** Moves focus to the native whole-card owner (the linked anchor or the activation button).
   *  A passive card has no focus target. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.renderRoot
      ?.querySelector<HTMLElement>('a[part~="base"], button[part~="activation-button"]')
      ?.focus(options);
  }

  /** Removes focus from the native whole-card owner. */
  override blur(): void {
    this.renderRoot
      ?.querySelector<HTMLElement>('a[part~="base"], button[part~="activation-button"]')
      ?.blur();
  }

  /** Activates the native whole-card owner: the linked anchor when `href` is safe, or the
   *  activation button while `actionable` is set without a link. Passive and `disabled` cards
   *  remain inert. */
  override click(): void {
    if (this.disabled) return;
    this.renderRoot
      ?.querySelector<HTMLAnchorElement | HTMLButtonElement>(
        'a[part~="base"], button[part~="activation-button"]'
      )
      ?.click();
  }

  override render(): TemplateResult {
    const has = (name: string): boolean => this.slotPresence.has(name);
    const hasMedia = this.withMedia || has('media') || has('image');
    // A horizontal card hides the vertical-only header-actions slot, so it alone must not open
    // an empty, padded actions box beside the body.
    const horizontal = this.orientation === 'horizontal';
    const hasHeaderActions = this.withHeaderActions || has('actions') || (!horizontal && has('header-actions'));
    const hasLabelEnd = has('label-end');
    const hasHeading = this.withHeader || has('header') || hasLabelEnd;
    const hasHeader = hasHeading || hasHeaderActions;
    const hasFooterActions = this.withFooterActions || has('footer-actions');
    const hasFooter = this.withFooter || has('footer') || hasFooterActions;
    const href = safeLinkHref(this.href);
    const activatable = this.actionable && !href;
    // Only an activation owner can be disabled; a passive card has nothing to turn off.
    const disabled = this.disabled && (activatable || Boolean(href));
    // Same closed vocabularies `<lr-button>` validates against, for the same reason: an
    // unrecognized token on a real control is worse than no token at all.
    const pressed = ['true', 'false', 'mixed'].includes(this.triggerPressed ?? '')
      ? this.triggerPressed : nothing;
    const current = ['page', 'step', 'location', 'date', 'time', 'true', 'false'].includes(this.triggerCurrent ?? '')
      ? this.triggerCurrent : nothing;
    const accessibleLabel = this.authoredAccessibleLabel();
    // Non-text content (an image-only or chart tile with no `alt`) leaves `accessibleContentText`
    // empty -- an activation control must still get a non-empty accessible name (axe `button-name`/
    // `link-name`), so a generic localized fallback closes the gap the same way the composed-text
    // computation cannot.
    const fallbackAccessibleLabel = this.accessibleContentText || this.localize('open');
    // Bound flush: under an inherited preserving white-space, indentation between these block
    // parts would render as blank lines.
    const body = html`${activatable
        ? html`<button
            part="activation-button"
            type="button"
            tabindex="0"
            aria-label=${accessibleLabel ?? fallbackAccessibleLabel}
            aria-pressed=${pressed}
            aria-current=${current}
            ?disabled=${disabled}
          ></button>`
        : nothing}<div part="media image" ?hidden=${!hasMedia}
        ><slot name="media"></slot><slot name="image"></slot></div
      ><div part="header" ?hidden=${!hasHeader} ?data-label-end=${hasLabelEnd}
        ><span class="heading" ?hidden=${!hasHeading}
          ><slot name="header"></slot><span part="label-end" ?hidden=${!hasLabelEnd}><slot name="label-end"></slot></span></span
        ><div part="actions" ?hidden=${!hasHeaderActions}
          ><slot name="actions"></slot><slot name="header-actions"></slot></div
      ></div
      ><div part="body"><slot></slot></div
      ><div part="footer" ?hidden=${!hasFooter}
        ><slot name="footer"></slot><span class="footer-actions" ?hidden=${!hasFooterActions}
          ><slot name="footer-actions"></slot></span
      ></div>`;
    // With `href`, the `<a>` is already focusable and Enter-activated natively -- layering the
    // synthetic activation on top would double-fire.
    // Two deliberate departures from a literal copy of `<lr-button>`'s forwarding, both because an
    // anchor is not a button:
    //   1. `aria-pressed` reaches the activation BUTTON only. `link` does not support it (only a
    //      button can be a toggle), so forwarding it onto the anchor makes axe's
    //      `aria-allowed-attr` fail the card outright. `aria-current` is global, so it forwards to
    //      both -- and a current-page link is its single most common use.
    //   2. A disabled link gets an explicit `role="link"`. Dropping `href` is the only way a link
    //      genuinely stops navigating, but it also drops the implicit role, and `aria-label`/
    //      `aria-current` are prohibited on the resulting generic element.
    return href
      ? html`<div class="linked-shell"
          ><a
            part="base"
            href=${disabled ? nothing : href}
            @pointermove=${this.onLinkedPointerMove}
            @click=${this.onLinkedPointerActivation}
            @auxclick=${this.onLinkedPointerActivation}
            target=${this.target || nothing}
            rel=${this.resolvedRel ?? nothing}
            data-actionable="true"
            ?data-disabled=${disabled}
            role=${disabled ? 'link' : nothing}
            aria-label=${accessibleLabel ?? nothing}
            aria-labelledby=${accessibleLabel === null ? 'linked-content' : nothing}
            aria-current=${current}
            aria-disabled=${disabled ? 'true' : 'false'}
            tabindex=${disabled ? '-1' : nothing}
          ></a
          ><div
            id="linked-content"
            class="linked-content"
            ?data-disabled=${disabled}
            @pointerdown=${this.onLinkedContentPress}
            @click=${this.onLinkedContentClick}
            @auxclick=${this.onLinkedContentClick}
          >${body}</div
        ></div>`
      : html`<div
          part="base"
          data-actionable=${activatable ? 'true' : nothing}
          ?data-disabled=${disabled}
          tabindex=${!activatable && this.semanticFocusOrigin ? '-1' : nothing}
          @click=${activatable ? this.onBaseClick : nothing}
        >${body}</div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-card': LyraCard;
  }
}
