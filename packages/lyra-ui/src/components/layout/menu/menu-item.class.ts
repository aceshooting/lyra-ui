import { acquireAriaDescription, type AriaDescriptionLease } from '../../../internal/aria-controls.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import {
  html,
  nothing,
  type PropertyValues,
  type TemplateResult,
} from 'lit';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { property, query, state } from 'lit/decorators.js';
import {
  composedAccessibilityText,
  composedAccessibilityTextResult,
  observeAccessibleTextReferences,
  releaseAccessibleTextReferences,
  type AccessibleTextReferences,
  type ComposedAccessibilityTextResult,
} from '../../../internal/accessibility-visibility.js';
import { AccessibleTextController } from '../../../internal/accessible-text-controller.js';
import { collectInitialSlotAssignment } from '../../../internal/initial-slot-collection.js';
import { defaultLabelForwardingSlots, isDefaultLabelNode } from '../../../internal/default-label-forwarding.js';
import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { hasSlotContent, isSlotElement } from '../../../internal/slot-content.js';
import { resolveGuardedRel } from '../../../internal/link-rel.js';
import { isModifiedLinkClick } from '../../../internal/key-guards.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { checkIcon, chevronIcon, spinnerIcon } from '../../../internal/icons.js';
import { ownRegistry } from '../../../internal/definition-registry.js';
import { tag } from '../../../internal/prefix.js';
import { safeDownloadHref, safeLinkHref } from '../../../internal/safe-url.js';
import { sizes } from '../../../internal/sizes.styles.js';
import type { LyraSize, LyraVariant } from '../../../internal/variants.js';
import { LYRA_SIZE_VALUES } from '../../../internal/variant-values.js';
import { declaredDefaultConverter, literalSetConverter, optionalStringConverter, viewAccessors } from '../../../internal/converters.js';
import {
  menuItemOwner,
  submenuPanelController,
  syncOwnedAriaLabel,
  DRILLED,
  type OwnedAriaLabel,
  type MenuFocusTarget,
  type MenuItemOwner,
  type SubmenuPanel,
} from '../../../internal/menu-shared.js';
import { styles } from './menu-item.styles.js';
import { assignedSubmenu } from './menu-submenu-assignment.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { deferClick } from '../../../internal/deferred-click.js';

export type MenuItemType = 'normal' | 'checkbox' | 'radio';
export type MenuItemVariant = Extract<LyraVariant, 'neutral' | 'danger'>;

const MENU_ITEM_SIZE = literalSetConverter<LyraSize>(LYRA_SIZE_VALUES, 'm');
const MENU_ITEM_VARIANT = literalSetConverter<MenuItemVariant>(['neutral', 'danger'], 'neutral');
const MENU_ITEM_TYPE = literalSetConverter<MenuItemType>(['normal', 'checkbox', 'radio'], 'normal');

const menuTag = unsafeStatic(tag('menu'));
export interface MenuItemChangeDetail {
  value: string;
  checked: boolean;
}

/** The navigability flags `<lr-menu>` re-checks its roving tabindex against. */
export interface MenuItemStateChangeDetail {
  /** `disabled || loading` — the item's effective `interactionDisabled`. */
  disabled: boolean;
  hidden: boolean;
  inert: boolean;
}

export interface LyraMenuItemEventMap {
  'lr-show': CustomEvent<null>;
  'lr-hide': CustomEvent<null>;
  'lr-menu-item-state-change': CustomEvent<MenuItemStateChangeDetail>;
  /** Cancelable proposed next `checked` value of a checkbox or radio item. */
  'lr-menu-item-change-request': CustomEvent<MenuItemChangeDetail>;
}
/**
 * `<lr-menu-item>` — a single action row inside `<lr-menu>`'s default
 * slot. Not meaningful on its own (there is no standalone "click a menu item"
 * use case) — it exists purely as `<lr-menu>`'s light-DOM child, the same
 * relationship `<lr-option>` has to `<lr-combobox>`/`<lr-select>`.
 *
 * `role="menuitem"` and the roving `tabindex` both live on *this host
 * element*, not an internal shadow-DOM button — mirroring `<lr-tree-item>`'s
 * identical choice (see that class's doc). `<lr-menu>` is the sole owner of
 * this element's `tabIndex`: it flips exactly one navigable item's `tabIndex`
 * to `0` (the rest sit at `-1`) as its roving-tabindex highlight moves, and
 * calls `.focus()` directly on this host to move real DOM focus there.
 * `[part="base"]` is purely a visual box with no interactive semantics of its
 * own.
 *
 * Enter/Space activation is handled by `<lr-menu>`'s own delegated
 * `keydown` listener calling `select()` on whichever item is currently
 * roving-focused (mirrors `<lr-tree>` calling `current.select()` from its
 * own keydown handler). The visual row wires the pointer `click` listener,
 * and the host's `click()` forwards to that same row, so `select()` fires
 * identically whether the item was reached by mouse, keyboard, or a
 * programmatic host click.
 *
 * A `<lr-menu>` or one or more direct mapped items assigned to the `submenu` slot turns this row
 * into a submenu parent: the host gains `aria-haspopup="menu"` plus an `aria-expanded` that
 * renders `"true"` *and* `"false"` (never omitted — the attribute is part of
 * the role's state, so a Lit `?aria-expanded=` directive would be wrong), a
 * chevron renders in `[part="submenu-icon"]`, and activation opens the
 * submenu instead of selecting. The parent `<lr-menu>` owns the interaction
 * policy — the arrow keys (mirrored under RTL), pointer intent, and the
 * one-submenu-per-level rule — and drives it through `openSubmenu()` /
 * `closeSubmenu()`; this element owns the ARIA, the naming, and the panel
 * wiring. Because a submenu parent is a disclosure rather than an action, it
 * never activates the menu, and neither `type="checkbox"` nor `type="radio"` has any effect on
 * one. A submenu selection is
 * the same single `lr-select` event bubbling through the outer menu — there is no separate nested
 * selection event or public child-to-menu event.
 *
 * The default label slot's flattened subtree is visual-only: it is inert and
 * hidden from assistive technology so the focusable host remains the row's
 * sole action. Its accessible text names both this item and its submenu's
 * `role="menu"`, without allowing an open submenu to leak into the item's
 * name. Direct and flattened, forwarded default-slot labels are observed live
 * so in-place text edits, reassignments, and relevant visibility changes
 * update type-ahead and both computed names. Accessibility-hidden branches are
 * omitted; a real forwarding-slot assignment remains authoritative even when
 * hidden, while fallback contributes once no assignment remains. A host-level
 * `aria-label` or `aria-labelledby` remains authoritative; a `label`/
 * `aria-label`/`aria-labelledby` on the submenu itself does too. An explicitly empty
 * `aria-label` and a value supplied after the initial computed name both win. Unless the submenu
 * names itself, it repeats the row's name: referenced `aria-labelledby` text, else a non-empty
 * host `aria-label`, else the visible label. Disabling or loading a submenu parent closes its
 * submenu.
 *
 * `type="checkbox"` (mirroring `wa-dropdown-item`'s identical `type` option)
 * renders `role="menuitemcheckbox"` in place of `role="menuitem"`, with
 * `aria-checked` reflecting `checked` and a checkmark glyph shown once
 * `checked` is `true`. Activating a `checkbox`-type item (click, or the
 * parent's Enter/Space handling via `select()`) first fires a cancelable
 * `lr-menu-item-change-request` with the proposed next `checked` value, then mutates
 * `checked` unless a listener prevents the event or writes `checked` during dispatch. It fires
 * the owning menu's canonical `lr-select` afterwards either way. `type="normal"` (the default) renders and
 * behaves as a plain action item — no checked role, checked state, or change-request event.
 *
 * `type="radio"` renders `role="menuitemradio"` instead, reusing the same
 * `aria-checked` reflection and checkmark glyph as `checkbox`, but with
 * exclusive-choice group semantics layered on top: activating an already-
 * `checked` radio is a no-op on `checked` itself — no `lr-menu-item-change-request`
 * proposal, no state change, matching native `<input type="radio">`
 * semantics — though it still falls through to the owning menu's usual
 * selection, exactly like re-activating any other item. Activating an
 * *unchecked* radio fires the same cancelable `lr-menu-item-change-request` with
 * `checked: true`. When the proposal commits, this item becomes `checked`
 * and every other `type="radio"` item the *same owning `<lr-menu>`* owns
 * directly (never one owned by a nested submenu, which has its own owning
 * menu) whose `group` matches this item's `group` is unchecked directly —
 * without an `lr-menu-item-change-request` of its own. `group` defaults to `undefined`,
 * so every ungrouped radio row beneath one menu shares a single exclusive
 * scope unless narrowed by giving each subset its own `group` string.
 *
 * Assigned details and suffix elements contribute to the item's accessible description alongside
 * authored description references. The visual label supplies its accessible name.
 *
 * @event lr-show - The assigned menu opened.
 * @event lr-hide - The assigned menu closed.
 * @customElement lr-menu-item
 * @slot - The item's visual label content. Its flattened subtree is inert and hidden from assistive
 *   technology; its accessible text names the host menu item.
 * @slot start - Canonical decorative leading content (icon or prefix). Its flattened subtree is
 *   inert and hidden from assistive technology.
 * @slot icon - Optional decorative leading icon alias. Its flattened subtree is inert and hidden
 *   from assistive technology.
 * @slot prefix - Shoelace-compatible decorative alias for leading content. Its flattened subtree is
 *   inert and hidden from assistive technology.
 * @slot details - Decorative secondary WA-compatible detail content after the label. Any assigned
 *   element counts as content, including a shadow-rendered `<lr-kbd keys>` chip. Its flattened
 *   subtree is inert and hidden from assistive technology.
 * @slot end - Canonical decorative trailing content. Its flattened subtree is inert and hidden from
 *   assistive technology.
 * @slot suffix - Shoelace-compatible decorative trailing content alias. Its flattened subtree is
 *   inert and hidden from assistive technology.
 * @slot submenu - A nested `<lr-menu>` or direct mapped menu items that open beside this row.
 * @event lr-menu-item-change-request - A `type="checkbox"` item was activated, or a `type="radio"`
 * item was activated while unchecked (an already-checked radio never fires this).
 * `detail: { value, checked }` contains the item's own `value` and the
 * proposed next `checked` value, before the property mutates. Cancelable:
 * prevent it or assign `checked` during dispatch to resolve the request. In both cases
 * the parent menu's `lr-select` still follows, so selection and close
 * behavior are unchanged. Never fired for `type="normal"`. Unchecking a radio's group siblings
 * once this event commits fires no event of its own.
 * @event lr-menu-item-state-change - Something that decides whether this item is navigable changed:
 *   `disabled`, `loading`, `hidden`, `inert`, or `aria-hidden`. `detail: { disabled, hidden, inert }`,
 *   where `disabled` is the effective `disabled || loading`. `<lr-menu>` consumes this to repair its
 *   roving-tabindex state immediately. The last three are plain native attributes rather than
 *   reactive properties, so they are watched with the item's own `MutationObserver`; `aria-hidden`
 *   fires the event without appearing in the detail, which carries only the item's own state flags.
 * @csspart base - The row (`role` lives on the host — see the class doc).
 * @csspart start - Canonical wrapper around leading content (`start`, `icon`, `prefix` slots).
 *   Hidden while none of those slots has content.
 * @csspart icon - Alias on the leading content wrapper (`part="start icon"`).
 * @csspart prefix - Wrapper around the `prefix` slot.
 * @csspart label - Wrapper around the default slot.
 * @csspart checkmark - The checkmark glyph shown when a `type="checkbox"`/`type="radio"` item is
 *   `checked`. Not rendered at all for `type="normal"`.
 * @csspart checked-icon - Shoelace-compatible wrapper around the checked glyph.
 * @csspart details - Wrapper around the `details` slot.
 * @csspart end - Canonical wrapper around trailing content (`end` and `suffix` slots).
 * @csspart suffix - Alias on the trailing content wrapper (`part="end suffix"`).
 * @csspart spinner - Loading spinner.
 * @csspart spinner__base - Shoelace-compatible alias on the loading spinner.
 * @csspart submenu-icon - Wrapper around the chevron shown on a submenu parent. Not rendered at all without a `submenu` slot. Mirrors under RTL through this wrapper, never by swapping the glyph.
 * @csspart submenu - The submenu panel/wrapper.
 * @cssprop [--submenu-offset=-2px] - Final signed distance between a submenu and its parent row.
 * Negative values overlap the parent menu; positive values add separation. Mirrors under RTL.
 * @cssprop [--lr-menu-item-gap=var(--lr-space-xs)] - Gap between the visual parts of
 * `[part="base"]`, including its leading content, label, trailing details, and state glyphs.
 * Declared as an inline `var()` fallback (never on `:host`), so an item or any ancestor can retune
 * it without a `::part(base)` rule. It is constant across the shared size ladder.
 * @cssprop [--lr-menu-item-radius=var(--lr-form-control-radius)] - Corner radius of the visual row
 * and focusable host. Its fallback follows the active shared size tier. Declared as an inline
 * `var()` fallback (never on `:host`), so an item or any ancestor can retune it without a
 * `::part(base)` rule.
 * Danger-state hooks are also inline fallbacks, so a menu can retheme only its dangerous rows
 * without replacing the shared danger palette elsewhere.
 * @cssprop [--lr-menu-item-danger-color=var(--lr-color-danger)] - Foreground of a
 * `variant="danger"` row.
 * @cssprop [--lr-menu-item-danger-hover-bg=var(--lr-color-danger-quiet)] - Background of an enabled
 * danger row while hovered.
 * @cssprop [--lr-menu-item-danger-active-bg=color-mix(in oklab, var(--lr-menu-item-danger-hover-bg, var(--lr-color-danger-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Background of an enabled danger row while pressed.
 * Left unset, it mixes from `--lr-menu-item-danger-hover-bg`, so a retuned danger hover fill keeps
 * its pressed step.
 * Checked-state hooks are also inline fallbacks, matching `<lr-option>`/`<lr-select>`/
 * `<lr-combobox>`/`<lr-tree-item>`'s equivalent row-chrome hooks; all three default to no visual
 * change, so a `type="checkbox"`/`type="radio"` item's checked row paints with no extra chrome
 * unless a consumer sets one.
 * @cssprop [--lr-menu-item-checked-bg=transparent] - Background of a checked (`type="checkbox"
 * checked` or `type="radio" checked`) row.
 * @cssprop [--lr-menu-item-color=inherit] - Foreground of a resting row; danger, disabled and
 *   checked rows keep their own colors.
 * @cssprop [--lr-menu-item-checked-color=inherit] - Foreground of a checked row.
 * @cssprop [--lr-menu-item-checked-font-weight=inherit] - Font weight of a checked row.
 * @cssprop [--lr-menu-item-hover-bg=var(--lr-color-brand-quiet)] - Background of an enabled row
 * under the pointer. The pressed state mixes from this same value, so a retuned hover fill keeps
 * its pressed step instead of snapping back to the brand default.
 * @cssprop [--lr-menu-item-active-bg=color-mix(in oklab,var(--lr-menu-item-hover-bg,var(--lr-color-brand-quiet)),var(--lr-color-mix-partner) var(--lr-color-mix-active))] -
 * Background of an enabled row while pressed, matching `--lr-option-active-bg`'s equivalent hook.
 * Left unset, the pressed fill keeps mixing from `--lr-menu-item-hover-bg`.
 * @cssprop [--lr-menu-item-icon-color=inherit] - Foreground of the leading icon wrapper. Unset it
 * inherits the row's colour, including the danger variant's.
 * @cssprop [--lr-menu-item-min-height=max(var(--lr-form-control-height),var(--lr-size-24px))] -
 * Minimum block size of the visual row. Unset it is the shared form-control ladder floored at the
 * WCAG 2.2 SC 2.5.8 minimum.
 * @cssprop [--lr-menu-item-padding-block=var(--lr-form-control-padding-block)] - Block padding of
 * the visual row. Unset it follows the shared form-control size tier.
 * @cssprop [--lr-menu-item-padding-inline=var(--lr-form-control-padding-inline)] - Inline padding of
 * the visual row. Unset it follows the shared form-control size tier.
 * @cssprop [--lr-menu-item-font-size=var(--lr-form-control-font-size)] - Font size of the visual row.
 * @cssprop [--lr-menu-item-font-weight=inherit] - Font weight of a resting row; a checked row's
 *   `--lr-menu-item-checked-font-weight` still wins.
 * @cssprop [--lr-menu-item-letter-spacing=normal] - Letter spacing of the visual row.
 * @cssprop [--lr-menu-item-details-font-size=var(--lr-font-size-sm)] - Font size of `[part="details"]`.
 * @cssprop [--lr-menu-item-details-font-family=inherit] - Font family of `[part="details"]`.
 * @cssprop [--lr-menu-item-details-font-weight=inherit] - Font weight of `[part="details"]`.
 * @cssprop [--lr-menu-item-details-line-height=inherit] - Line height of `[part="details"]`.
 * @cssprop [--lr-menu-item-details-white-space=nowrap] - White-space wrapping of `[part="details"]` and its slotted content.
 * @cssprop [--lr-menu-item-details-color=var(--lr-color-text-quiet)] - Text color of `[part="details"]`.
 * @cssprop [--lr-menu-item-icon-size=inherit] - Size of `[part="icon"]` (font size plus fixed inline/block box dimensions when set), sizing a slotted `lr-icon` or any `1em` glyph and aligning leading icons to a consistent width. Unset, `font-size` inherits and dimensions remain `auto`.
 * @cssprop [--lr-menu-item-icon-inline-size=var(--lr-menu-item-icon-size, auto)] - Inline size of the icon column, apart from the glyph size; the glyph is centred in it.
 * @method click - Activates the visual row, including checkbox and submenu behavior; no-op while
 * disabled or loading.
 * @method select - Activates a selectable item; no-op while disabled/loading and opens submenu parents.
 * @method openSubmenu - Opens the submenu and resolves after its open state settles.
 * @method closeSubmenu - Closes the submenu and resolves after its closed state settles.
 * @method getTextLabel - Returns the visible label used by type-ahead.
 * @status stable
 * @since 4.0.0
 */
export class LyraMenuItem extends LyraElement<LyraMenuItemEventMap> {
  /** Reflected from `submenuExpanded` as a styling hook. The parent `<lr-menu>` owns submenu
   *  state through `openSubmenu()`/`closeSubmenu()`, so this is output rather than input and is
   *  not observed. `<lr-dropdown-item>` inherits this and adds the `submenuopen` spelling to its
   *  own `observedAttributes`, where it genuinely is settable. */
  protected static readonly knownUnobservedAttributes: readonly string[] = ['submenu-open'];

  static override properties = {
    ...viewAccessors('submenuOpen'),
  };

  // The shared ladder sits before this component's own sheet so the per-tier `--lr-form-control-*`
  // knobs are already declared by the time `[part='base']` reads them.
  static override styles = [LyraElement.styles, sizes, styles];

  /** An id/value available on the item carried by the parent `<lr-menu>`'s `lr-select` detail.
   *  Removing the attribute restores `''`. */
  @property({ converter: declaredDefaultConverter('') }) value = '';

  /** Row density, on the library's shared six-step ladder — `'m'` by default. Scales the row's
   *  height, inline/block padding, font size and corner radius together; `'small'`/`'medium'`/
   *  `'large'` are accepted as synonyms of `'s'`/`'m'`/`'l'`. Every tier still resolves to at
   *  least the 24px pointer-target floor, so even `'2xs'` stays tappable. Each item carries its
   *  own size rather than inheriting one from `<lr-menu>`, so a single compact row inside an
   *  otherwise default menu needs no wrapper. Unsupported values, and removing the attribute,
   *  normalize to `'m'`.
   * @default 'm' */
  @property({ reflect: true, converter: MENU_ITEM_SIZE }) size: LyraSize = 'm';

  /** Disables selection and excludes this item from `<lr-menu>`'s roving-tabindex nav entirely. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Semantic treatment. `'neutral'` is the canonical normal action and `'danger'` is the
   * destructive action treatment. Legacy `'default'`, unsupported values, and removing the
   * attribute normalize to `'neutral'`.
   * @default 'neutral' */
  @property({ reflect: true, converter: MENU_ITEM_VARIANT }) variant: MenuItemVariant = 'neutral';

  /** `'checkbox'` renders `role="menuitemcheckbox"` with a toggleable `checked` state and a
   *  checkmark glyph, mirroring `wa-dropdown-item`'s identical `type` option. `'radio'` renders
   *  `role="menuitemradio"` with exclusive-choice group semantics — see the class doc for both.
   *  Unsupported values, and removing the attribute, normalize to `'normal'`.
   * @default 'normal' */
  @property({ reflect: true, converter: MENU_ITEM_TYPE }) type: MenuItemType = 'normal';

  /** Whether a `type="checkbox"`/`type="radio"` item is checked. Meaningless (ignored) for
   *  `type="normal"`.
   * @default false */
  @property({ type: Boolean, reflect: true })
  get checked(): boolean { return this._checked; }
  set checked(value: boolean) {
    markVetoGuardWrite(this.checkedGuard);
    this._checked = value;
  }
  private _checked = false;
  private readonly checkedGuard = new VetoWriteGuard();

  /** Narrows a `type="radio"` item's exclusive-choice scope to only the other radio items sharing
   *  this same string. Unset (the default), the scope is every `type="radio"` item the same
   *  owning `<lr-menu>` owns directly — a nested submenu's radio items already belong to that
   *  submenu's own `<lr-menu>` instead, so they're never in scope regardless of `group`. Meaningless
   *  (ignored) for `type="normal"`/`"checkbox"`. */
  @property({ converter: optionalStringConverter }) group?: string;

  /** Shows progress and makes the row interaction-disabled while an action is pending. */
  @property({ type: Boolean, reflect: true }) loading = false;

  /** When set to a safe link URL (`http:`/`https:`/`blob:`/`mailto:`/relative — see
   *  `safeLinkHref`, or `safeDownloadHref` which drops `mailto:` when `download` is set),
   *  `[part="base"]` renders as a real `<a href=…>` instead of a `<span>`, and activation (click,
   *  or the parent's Enter/Space handling, which forwards through `click()` for a link item so the
   *  anchor's own native default action runs) navigates there in addition to firing the usual
   *  `select()`/`lr-select` contract. The anchor carries the row's accessible name as its own
   *  `aria-label` (the text a host `aria-labelledby` references, else a non-empty host
   *  `aria-label`, otherwise the visible label) and keeps it live when either changes, because its
   *  visible label sits behind the decorative label wrapper. A disabled or loading row, and a
   *  submenu parent, keep the anchor without its `href`, so no click navigates from them.
   *  An unsafe/unparseable `href` falls back to the plain `<span>`, matching `lr-button`'s
   *  identical fallback. Mirrors `wa-dropdown-item`'s link-item support. */
  @property({ reflect: true, converter: optionalStringConverter }) href?: string;

  /** Native anchor `target`, used only while `href` resolves to a link. Setting this to `'_blank'`
   *  (or any other target) always contributes `noopener noreferrer` to the rendered anchor's `rel`
   *  — matching `lr-button`'s identical pattern. */
  @property({ converter: optionalStringConverter }) target?: string;

  /** Independently settable author relationship tokens for the rendered link (no default).
   *  `opener` is always stripped, and any `target` force-adds the non-removable
   *  `noopener noreferrer` guard — see `target`. */
  @property({ converter: optionalStringConverter }) rel?: string;

  /** Native anchor `download` attribute, used only while `href` resolves to a link. Narrows the
   *  safe-URL allowlist to `safeDownloadHref`'s, which drops `mailto:` — a mail handoff names no
   *  retrievable bytes, so it cannot be a download target. */
  @property({ converter: optionalStringConverter }) download?: string;

  /** Resolved `rel` for the rendered anchor: de-duplicated author tokens minus `opener` (in any
   *  letter case), plus the `noopener noreferrer` guard whenever `target` is set. `undefined` when
   *  nothing remains, so the attribute is omitted entirely rather than rendered empty. */
  private get resolvedRel(): string | undefined {
    return resolveGuardedRel(this.rel, this.target);
  }

  /** Resolved, safety-checked `href` for the rendered anchor, or `undefined` when `href` is unset
   *  or fails the allowlist for its sink (`download` present narrows to `safeDownloadHref`). */
  private get resolvedHref(): string | undefined {
    // A removed `download` attribute reads back as null: no download.
    const hasDownload = this.download != null;
    const href = hasDownload
      ? safeDownloadHref(this.href)
      : safeLinkHref(this.href);
    return href ?? undefined;
  }

  /** @internal Whether this item is currently a navigable link — used by `<lr-menu>`'s Enter/Space
   *  handling to forward through `click()` (so the anchor's native default action can run) instead
   *  of calling `select()` directly. */
  get isLinkItem(): boolean {
    return this.resolvedHref !== undefined;
  }

  // [part='icon'] never matches a bare :empty selector -- see menu-item.styles.ts's
  // own comment on that part. Same fix as lr-tool-call-chip's hasDetailSlot.
  @state() private hasIconSlot = false;
  @state() private hasDetailsSlot = false;
  @state() private hasSuffixSlot = false;

  // The details slot's own rendered element -- read once from `firstUpdated()` in addition to its
  // `@slotchange` listener; see `collectInitialSlotAssignment`'s doc. `hasIconSlot`/`hasSuffixSlot`
  // read light-DOM children directly (no dependency on the rendered slot), so they need no
  // `@query` field of their own.
  @query('slot[name="details"]') private detailsSlot?: HTMLSlotElement;

  // Reactive because the host's aria-haspopup/aria-expanded and the chevron all key off them.
  @state() private submenuAssigned = false;
  @state() private submenuExpanded = false;
  @state() private submenuKind: 'panel' | 'items' | undefined;
  // The default slot's text, kept apart from `textContent` -- which, for a submenu parent, also
  // contains every label inside the submenu.
  private slottedLabel = '';

  private submenuPanel: SubmenuPanel | null = null;
  private submenuPanelAttached = false;
  /** Increments whenever the owned submenu identity becomes stale, so async show/hide continuations
   * cannot write disclosure state or popup ownership back onto a replacement panel. */
  private submenuPanelGeneration = 0;
  /** `hidden`/`inert`/`aria-hidden` are native attributes, not reactive properties: assigning
   *  `item.inert = true` schedules no Lit update, so `willUpdate()` can never announce them. This
   *  observer is what makes the item — rather than every parent that has to care — the authority on
   *  its own navigability. */
  private readonly nativeStateObserver = new OwnedMutationObserver(this, () => this.onNativeStateMutation());
  private hasElementLabelChild(): boolean {
    return Array.from(this.children).some((child) => isDefaultLabelNode(child));
  }

  private readonly labelTextObserver = new AccessibleTextController(
    this, [], () => this.syncSlottedLabel(), ['data-hidden', 'label', 'slot'], true, false,
    // Page styles can hide an element of the label from further up. Plain text is named by itself.
    () => this.hasAttribute('aria-labelledby') || this.hasElementLabelChild(),
  );
  private labelReferences?: AccessibleTextReferences;
  private referenceObserver?: OwnedMutationObserver;
  private labelObservationGeneration = 0;
  private announcedNativeState = '';
  private owningMenu: MenuItemOwner | null = null;
  /** A click has waited for a menu that never came. */
  private menuWaitOver = false;
  // A consumer-authored name always wins; these record that the computed one was ours to update.
  private readonly ownedName: OwnedAriaLabel = { owns: false, value: null };
  private writingComputedName = false;
  private panelName: OwnedAriaLabel = { owns: false, value: null };
  /** The `aria-label` last rendered onto the link anchor, so label edits re-render only on change. */
  private renderedLinkName: string | undefined;

  /** Whether a nested `<lr-menu>` or direct mapped items are assigned to this item's `submenu`
   * slot, making it a submenu parent. */
  get hasSubmenu(): boolean {
    return this.submenuAssigned;
  }

  /** Whether this item's submenu is currently open. Tracks the panel's own state, however it
   *  changed — the parent menu's keyboard/pointer handling, a dismissal, or a direct write. */
  get submenuOpen(): boolean {
    return this.submenuExpanded;
  }

  /** @internal Installs the private item-to-menu activation bridge. A stale former owner can only
   * release its own lease, so same-task reparenting cannot disconnect the new menu. */
  [menuItemOwner](
    owner: MenuItemOwner | null,
    expectedOwner?: MenuItemOwner
  ): void {
    if (owner === null && expectedOwner && this.owningMenu !== expectedOwner)
      return;
    this.owningMenu = owner;
  }

  /** The menu whose slot holds this row now. After a move, the last one keeps its lease until its `slotchange`. */
  private get menu(): MenuItemOwner | null {
    return this.owningMenu?.ownsItem(this) ? this.owningMenu : null;
  }

  /** The element to wait for while the menu that will own this row is not rendered yet. A rendered menu
   *  takes this row on at once, before its `slotchange`. */
  private pendingMenu(): Partial<LyraElement> | undefined {
    let node: Element = this;
    for (let slot = this.assignedSlot; slot && !this.menu; slot = slot.assignedSlot) {
      const { host } = slot.getRootNode() as ShadowRoot;
      if (submenuPanelController in host) (host as SubmenuPanel)[submenuPanelController].collectItems();
      // The row that owns this slot renders a menu around it next.
      else if (slot.name === 'submenu' && !slot.assignedSlot && !slot.parentElement) return host as LyraElement;
      node = slot;
    }
    const holder = node.parentElement as Partial<LyraElement> | null;
    return !this.menu && holder?.hasUpdated === false ? holder : undefined;
  }

  /** Bounded, as an item in a page without its menu still answers a click. */
  private async menuSettled(generation: number): Promise<boolean> {
    for (let turn = 0; generation === this.labelObservationGeneration; turn++) {
      const pending = this.pendingMenu();
      if (!pending) break;
      if (turn === 10) {
        this.menuWaitOver = true;
        break;
      }
      await pending.updateComplete;
    }
    return true;
  }

  set submenuOpen(next: boolean) {
    if (Boolean(next) === this.submenuExpanded) return;
    if (next) void this.openSubmenu('none');
    else void this.closeSubmenu();
  }

  /** @internal The effective navigation/activation state used by the parent menu. */
  get interactionDisabled(): boolean {
    return this.disabled || this.loading;
  }

  constructor() {
    super();
    // The accessor-backed defaults still reflect, as they did as plain reflected fields.
    this.requestUpdate('size', undefined);
    this.requestUpdate('variant', undefined);
    this.requestUpdate('type', undefined);
    // A press on a disabled row must not focus it and make it the roving stop.
    this.addEventListener('mousedown', (event) => {
      if (this.interactionDisabled) event.preventDefault();
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // Seed the host's accessible name before the first visual slotchange. The rendered wrapper is
    // intentionally inert, so later reads skip that presentation fence while still respecting the
    // author-owned label branch and its composed ancestors.
    const initialLabel = this.readSlottedLabel(null, false);
    if (initialLabel !== this.slottedLabel) this.slottedLabel = initialLabel;
    this.applyComputedName();
    // A safe, focusable-but-out-of-tab-order baseline before <lr-menu> ever
    // gets a chance to assign roving-tabindex state (e.g. a standalone
    // fixture in a test, or the brief window before the parent's own
    // slotchange handler runs). <lr-menu> is the sole subsequent owner of
    // this property -- see the class doc.
    if (this.tabIndex !== 0) this.tabIndex = -1;
    this.announcedNativeState = this.nativeStateSignature();
    this.nativeStateObserver.observe(this, {
      attributes: true,
      attributeFilter: ['hidden', 'inert', 'aria-hidden', 'class', 'style'],
    });
    this.addEventListener('slotchange', this.onForwardedLabelSlotChange);
    const labelGeneration = ++this.labelObservationGeneration;
    void this.updateComplete.then(() => {
      if (
        !this.isConnected ||
        labelGeneration !== this.labelObservationGeneration
      )
        return;
      this.labelTextObserver.bind();
      this.syncDetailDescription();
      this.syncSlottedLabel();
      const submenuSlot = this.renderRoot.querySelector<HTMLSlotElement>(
        'slot[name="submenu"]'
      );
      if (submenuSlot) this.syncSubmenuSlot(submenuSlot);
    });
  }

  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    value: string | null
  ): void {
    // The computed name belongs to the host role and is already updated. It does not feed the
    // shadow template; only author changes need the base class's reactive ARIA invalidation.
    if (name === 'aria-label' && this.writingComputedName) return;
    super.attributeChangedCallback(name, oldValue, value);
  }

  override disconnectedCallback(): void {
    this.detailDescription?.release();
    this.detailDescription = undefined;
    super.disconnectedCallback();
    this.submenuPanelGeneration += 1;
    // Transient open state never survives a detach: the panel is a child, so it tears its own
    // `open` down at the same moment, and a reconnect must not resume with a stale aria-expanded.
    this.submenuExpanded = false;
    this.nativeStateObserver.disconnect();
    this.clearLabelReferences();
    this.labelObservationGeneration += 1;
    this.menuWaitOver = false;
    this.removeEventListener('slotchange', this.onForwardedLabelSlotChange);
    if (this.submenuPanel && this.submenuPanelAttached) {
      this.submenuPanel[submenuPanelController].detach(this);
      this.submenuPanelAttached = false;
    }
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.labelTextObserver.adopted();
  }

  /** Every flag a parent's navigability predicate reads, in one comparable string. The class and the
   *  inline style can hide the row too. */
  private nativeStateSignature(): string {
    return ['aria-hidden', 'class', 'style'].map((name) => this.getAttribute(name)).concat(`${this.hidden}`, `${this.inert}`).join('|');
  }

  /** A `MutationObserver` re-fires for a write that changes nothing (`item.hidden = item.hidden`),
   *  so the signature comparison is what keeps a no-op write from waking every parent menu. */
  private onNativeStateMutation = (): void => {
    const signature = this.nativeStateSignature();
    if (signature === this.announcedNativeState) return;
    this.announcedNativeState = signature;
    this.emitStateChange();
  };

  private emitStateChange(): void {
    this.emit('lr-menu-item-state-change', {
      disabled: this.interactionDisabled,
      // `hidden` is `boolean | 'until-found'`, and `until-found` hides the row just as completely.
      hidden: Boolean(this.hidden),
      inert: this.inert,
    });
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hasUpdated) {
      // On SSR and hydrating first render, named slot wrappers stay unhidden and the label fence
      // stays transparent so static markup exposes slotted text and chrome; reconcile after hydration.
      this.seedFirstRenderState(() => {
        this.onIconSlotChange();
        this.onSuffixSlotChange();
        this.requestUpdate();
      });
    }
    // A row that stops being interactive cannot keep a branch open beneath it: the open submenu
    // would stay operable under a parent announced as disabled. Closing first lets this same
    // update write the settled aria-expanded and submenu-open state.
    if (
      (changed.has('disabled') || changed.has('loading')) &&
      this.interactionDisabled &&
      this.submenuExpanded
    ) {
      void this.closeSubmenu();
    }
    // role/aria-disabled/aria-checked live on the host (see the class doc),
    // so they're plain imperative attribute writes here rather than part of
    // render()'s shadow-DOM template -- mirrors lr-tree-item's identical
    // willUpdate.
    // A submenu parent is a disclosure, never simultaneously a checked action. Keep the author
    // property intact so removing the submenu restores its requested checkbox/radio mode.
    const isCheckbox = this.type === 'checkbox' && !this.submenuAssigned;
    const isRadio = this.type === 'radio' && !this.submenuAssigned;
    this.setAttribute(
      'role',
      isCheckbox ? 'menuitemcheckbox' : isRadio ? 'menuitemradio' : 'menuitem'
    );
    if (isCheckbox || isRadio) {
      this.setAttribute('aria-checked', this.checked ? 'true' : 'false');
    } else {
      // Kept absent entirely for type="normal".
      this.removeAttribute('aria-checked');
    }
    if (this.submenuAssigned) {
      this.setAttribute('aria-haspopup', 'menu');
      // Both states render: an omitted aria-expanded is a different, weaker statement than
      // aria-expanded="false", and this role is stateful.
      this.setAttribute(
        'aria-expanded',
        this.submenuExpanded ? 'true' : 'false'
      );
    } else {
      this.removeAttribute('aria-haspopup');
      this.removeAttribute('aria-expanded');
    }
    this.applyComputedName();
    // A host aria-label can change without any label edit; the submenu follows the row's name.
    this.applyPanelName();
    this.toggleAttribute('submenu-open', this.submenuExpanded);
    this.setAttribute('aria-disabled', String(this.interactionDisabled));
    if (this.hasAttribute(DRILLED)) {
      // Its own submenu covers this row and is the only level that assistive technology meets.
      for (const name of ['role', 'aria-haspopup', 'aria-expanded', 'aria-disabled']) this.removeAttribute(name);
    }
    if (this.interactionDisabled) {
      // Defense-in-depth mirroring connectedCallback's baseline above:
      // <lr-menu>'s roving-tabindex bookkeeping (activeIndex) only gets a
      // chance to resync once real focus actually moves (via its own
      // focusin listener), so a `disabled` flip must proactively strip this
      // item out of the roving target and drop any focus it's currently
      // holding right here -- regardless of what the parent's activeIndex
      // still thinks -- so a disabled item can never remain the roving
      // target or retain focus.
      if (changed.has('disabled') || changed.has('loading')) {
        this.tabIndex = -1;
        if (activeFocusFromHost(this) === this) this.blur();
      }
    }
    if (changed.has('disabled') || changed.has('loading')) {
      this.emitStateChange();
    }
  }

  /** Activates the visual row, matching a consumer click on this focusable host. This preserves the
   *  row's native click event path and its normal, checkbox, radio, and submenu branches. Disabled
   *  and loading items remain inert. */
  override click(): void {
    if (this.interactionDisabled) return;
    const settled = () => this.menuWaitOver || !this.pendingMenu();
    const connection = this.labelObservationGeneration;
    const settle = () => this.menuSettled(connection);
    if (deferClick(this, { get hasUpdated() { return settled(); }, get updateComplete() { return settle(); } })) return;
    this.renderRoot?.querySelector<HTMLElement>('[part~="base"]')?.click();
  }

  /** Activates this item through its owning menu (no-op while `disabled` or `loading`). Called by
   *  this element's own click handler, and by `<lr-menu>`'s Enter/Space keydown handling.
   *  For `type="checkbox"`, first emits the cancelable proposed `lr-menu-item-change-request`
   *  and commits
   *  that proposed `checked` state only when the event is not prevented, then fires selection --
   *  see the class doc. For `type="radio"`, an already-`checked` item skips the proposal entirely
   *  (no event, no state change -- native radio semantics) and simply falls through to selection;
   *  an unchecked item proposes the same cancelable event with `checked: true` and, once
   *  committed, unchecks every other radio row in its `group` beneath the owning menu.
   *
   *  A submenu parent is a disclosure rather than an action: it opens its submenu (without
   *  moving focus, since this path is the pointer one -- `<lr-menu>`'s own Enter/Space handling
   *  calls `openSubmenu('first')` directly instead) and fires neither event. */
  select(): void {
    if (this.interactionDisabled) return;
    this.pendingMenu(); // Joins a menu that has rendered but not heard of this row yet.
    // Assigned submenu content makes this row a disclosure even before its panel has attached.
    if (assignedSubmenu(this)) {
      void this.openSubmenu('none');
      return;
    }
    const type = this.type;
    if (type === 'checkbox' || (type === 'radio' && !this.checked)) {
      const owner = this.menu;
      const connected = this.isConnected;
      const checked = !this.checked;
      const stillOwned = () => this.isConnected === connected && this.menu === owner &&
        !this.interactionDisabled && this.type === type && !assignedSubmenu(this);
      requestThenCommit({
        guard: this.checkedGuard,
        requestDetail: { value: this.value, checked },
        emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-menu-item-change-request', detail, init),
        commit: () => {
          if (!stillOwned()) return;
          this.checked = checked;
          if (type === 'radio') owner?.uncheckRadioGroup(this, this.group);
        },
      });
      if (!stillOwned()) return;
    }
    this.menu?.activate(this);
  }

  /** Opens this item's submenu. A no-op without one, or while `disabled`/`loading`. `focus` uses
   *  `'first'` for keyboard activation and `'none'` for
   *  pointer intent, which must not pull focus out from under the keyboard. Re-opening an
   *  already-open submenu still applies the focus target, so ArrowRight moves into a submenu the
   *  pointer opened a moment earlier. */
  async openSubmenu(focus: MenuFocusTarget = 'first'): Promise<void> {
    const panel = this.submenuPanel;
    const generation = this.submenuPanelGeneration;
    if (
      !panel ||
      !this.submenuPanelAttached ||
      this.interactionDisabled ||
      !this.isCurrentSubmenuPanel(panel, generation)
    )
      return;
    const controller = panel[submenuPanelController];
    const shown = controller.show(focus);
    // Read back rather than assume: `open` settles synchronously, so `aria-expanded` lands in
    // this same update instead of one tick behind the panel render.
    if (!this.isCurrentSubmenuPanel(panel, generation)) return;
    this.submenuExpanded = controller.open;
    await shown;
    if (!this.isCurrentSubmenuPanel(panel, generation)) return;
    if (panel.updateComplete) await panel.updateComplete;
    if (!this.isCurrentSubmenuPanel(panel, generation)) return;
    this.submenuExpanded = controller.open;
    await this.updateComplete;
  }

  /** Closes this item's submenu (and, through it, any of its own descendants). A no-op without
   *  one. Focus is left alone — the caller that moved it knows where it belongs. */
  async closeSubmenu(): Promise<void> {
    const panel = this.submenuPanel;
    const generation = this.submenuPanelGeneration;
    if (
      !panel ||
      !this.submenuPanelAttached ||
      !this.isCurrentSubmenuPanel(panel, generation)
    )
      return;
    const controller = panel[submenuPanelController];
    const hidden = controller.hide();
    if (!this.isCurrentSubmenuPanel(panel, generation)) return;
    this.submenuExpanded = controller.open;
    await hidden;
    if (!this.isCurrentSubmenuPanel(panel, generation)) return;
    if (panel.updateComplete) await panel.updateComplete;
    if (!this.isCurrentSubmenuPanel(panel, generation)) return;
    this.submenuExpanded = controller.open;
    await this.updateComplete;
  }

  // Reads the light-DOM `slot` attribute directly rather than a rendered slot's live
  // `assignedElements()` snapshot: WebKit has been observed reporting the latter transiently
  // empty for an unrelated forwarding-slot chain nested inside the assigned element (see
  // `<lr-switch>`'s equivalent fix), even though the assigned child's own `slot` attribute never
  // changed. A forwarding slot counts only for what is really assigned to it, so an empty one
  // leaves the part hidden instead of reserving a gap.
  private onIconSlotChange = (): void => {
    this.hasIconSlot =
      hasSlotContent(this, 'start') ||
      hasSlotContent(this, 'icon') ||
      hasSlotContent(this, 'prefix');
  };

  // `hasDetailsSlot` counts assigned elements or non-whitespace text, not a plain
  // presence flag, so it stays on the live assigned-nodes snapshot rather than the light-DOM
  // attribute -- a light-DOM check cannot see text forwarded through a nested `<slot>` inside the
  // assigned element. Split into a thin event wrapper plus a slot-taking method so `firstUpdated()`
  // can call the latter directly against the `@query`-bound slot -- see `collectInitialSlotAssignment`.
  private onDetailsSlotChange = (e: Event): void => {
    this.syncDetailsSlot(e.currentTarget as HTMLSlotElement);
  };

  private syncDetailsSlot(slot: HTMLSlotElement): void {
    const meaningful = (node: Node): boolean => {
      if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').trim() !== '';
      if (node.nodeType !== Node.ELEMENT_NODE) return false;
      if ((node as Element).localName === 'slot') {
        return (node as HTMLSlotElement).assignedNodes({ flatten: true }).some(meaningful);
      }
      return true;
    };
    this.syncDetailDescription();
    this.hasDetailsSlot = slot.assignedNodes({ flatten: true }).some(meaningful);
  }

  private detailDescription?: AriaDescriptionLease;

  /** The details/suffix content describing this row. A forwarding slot contributes the elements
   *  really assigned through it, never the slot element itself. */
  private detailElements(): Element[] {
    // Each forwarding step moves into a more deeply nested shadow tree, so this always ends.
    const resolve = (element: Element): Element[] =>
      isSlotElement(element) ? element.assignedElements().flatMap(resolve) : [element];
    return Array.from(this.children)
      .filter((child) => child.slot === 'details' || child.slot === 'end' || child.slot === 'suffix')
      .flatMap(resolve);
  }

  private syncDetailDescription(): void {
    if (!this.isConnected) return;
    const details = this.detailElements();
    if (details.length) {
      if (this.detailDescription) this.detailDescription.update(details);
      else this.detailDescription = acquireAriaDescription(this, details);
    } else {
      this.detailDescription?.release();
      this.detailDescription = undefined;
    }
  }

  private onSuffixSlotChange = (): void => {
    this.syncDetailDescription();
    this.hasSuffixSlot = hasSlotContent(this, 'end') || hasSlotContent(this, 'suffix');
  };

  private defaultLabelSlot(): HTMLSlotElement | null {
    const renderRoot = this.renderRoot as ParentNode | undefined;
    return (
      renderRoot?.querySelector<HTMLSlotElement>('slot:not([name])') ?? null
    );
  }

  private isLabelSubtreeExcluded(element: Element, excluded: boolean): boolean {
    const presentationFence =
      element.getRootNode() === this.renderRoot &&
      element.matches(
        '[part~="label"][aria-hidden="true"][inert]:not([hidden])'
      );
    return !presentationFence && excluded;
  }

  private readSlottedLabel(
    slot: HTMLSlotElement | null = this.defaultLabelSlot(),
    requireRendered = true,
  ): string {
    // Not flattened: a wrapper's forwarding slot can itself be hidden.
    const nodes = slot
      ? slot.assignedNodes()
      : Array.from(this.childNodes).filter(isDefaultLabelNode);
    return composedAccessibilityText(nodes, {
      ancestorBoundary: this,
      isSubtreeExcluded: (element, excluded) => this.isLabelSubtreeExcluded(element, excluded),
      requireRendered,
      // A row's name comes from its own label, not from whether the menu is currently displayed.
      // An overlay popup is `visibility: hidden` while closed, which otherwise zeroes every name
      // computed before it first opens. Plain-text rows also skip host display checks, matching
      // lr-option, so an item mounted hidden by ancestor CSS keeps its name when revealed.
      ignoreInheritedVisibility: true,
      skipRootAncestorValidation: !this.hasElementLabelChild(),
    })
      .replace(/\s+/g, ' ')
      .trim();
  }

  private syncSlottedLabel(
    slot: HTMLSlotElement | null = this.defaultLabelSlot()
  ): void {
    const next = this.readSlottedLabel(slot);
    if (next !== this.slottedLabel) this.slottedLabel = next;
    this.applyComputedName();
    this.syncLabelReferences();
    this.applyPanelName();
    // The back row repeats the parent's text even when the panel has a name of its own.
    if (this.hasAttribute(DRILLED)) this.submenuPanel?.requestUpdate?.();
    // The label text is not reactive state, so a link item's rendered anchor name is refreshed here.
    if (this.linkActive && this.linkName !== this.renderedLinkName) this.requestUpdate();
  }

  private clearLabelReferences(): void {
    this.referenceObserver?.clear();
    if (this.labelReferences) releaseAccessibleTextReferences(this.labelReferences);
    this.labelReferences = undefined;
  }

  // The slot observer follows the row's children. Its own aria-labelledby can point outside them.
  private syncLabelReferences(): void {
    this.clearLabelReferences();
    if (!this.isConnected || !this.hasAttribute('aria-labelledby')) return;
    const changed = () => this.syncSlottedLabel();
    this.referenceObserver ??= new OwnedMutationObserver(this, changed);
    this.labelReferences = { releases: [], changed };
    observeAccessibleTextReferences(this.referenceObserver, this, this.referencedName(), this.labelReferences);
  }

  private referencedName(): ComposedAccessibilityTextResult {
    // A dangling reference must not fall through into the contents of an open submenu.
    return composedAccessibilityTextResult(this, {
      shouldPrune: element => element.getRootNode() === this.renderRoot,
    });
  }

  /** @internal The row's accessible name as its submenu and link anchor repeat it: the text an author
   *  `aria-labelledby` references, then a non-empty host `aria-label` (authored or computed), then
   *  the visible label. An explicitly empty `aria-label` falls through to the visible label. */
  get rowName(): string {
    if (this.hasAttribute('aria-labelledby')) {
      const referenced = this.referencedName().text.replace(/\s+/g, ' ').trim();
      if (referenced) return referenced;
    }
    return this.getAttribute('aria-label')?.trim() || this.slottedLabel;
  }

  /** The rendered link anchor's own accessible name. The visible label sits behind the inert,
   *  aria-hidden `[part="label"]` fence, so the anchor cannot derive a name from its subtree. It
   *  mirrors the row's name (see `rowName`). `undefined` omits the attribute rather than rendering
   *  it empty. */
  private get linkName(): string | undefined {
    return this.rowName || undefined;
  }

  /** Whether `[part="base"]` currently navigates. A disabled or loading row, and a submenu parent
   *  (a disclosure whose activation opens its branch), keep the anchor element without its `href`,
   *  so neither a plain, modified nor middle click can follow the link. */
  private get linkActive(): boolean {
    return this.isLinkItem && !this.interactionDisabled && !this.submenuAssigned;
  }

  private onLabelSlotChange = (event: Event): void => {
    this.labelTextObserver.bind();
    this.syncSlottedLabel(event.currentTarget as HTMLSlotElement);
  };

  private onForwardedLabelSlotChange = (event: Event): void => {
    const slot = event.target as HTMLSlotElement;
    if (!defaultLabelForwardingSlots(this).includes(slot)) return;
    this.labelTextObserver.bind();
    this.syncSlottedLabel();
  };

  private onSubmenuSlotChange = (e: Event): void => {
    this.syncSubmenuSlot(e.currentTarget as HTMLSlotElement);
  };

  private syncSubmenuSlot(submenuSlot: HTMLSlotElement): void {
    // Switching from the initial bare slot to the panel/items wrapper removes the old slot.
    // Chromium can deliver that retired slot's final empty `slotchange` after the replacement is
    // already live; treating it as authored removal disconnects and reconnects the same panel and
    // loses ownership of the computed panel name.
    if (
      !submenuSlot.isConnected ||
      submenuSlot.getRootNode() !== this.renderRoot
    )
      return;
    const assignment = assignedSubmenu(this, submenuSlot);
    this.submenuKind = assignment?.kind;
    this.submenuAssigned = assignment !== undefined;
    if (assignment?.kind === 'items') {
      // On first assignment the generated panel arrives in the next render; on reconnect it
      // already exists and must reacquire its private controller even when no slotchange fires.
      const generated = this.renderRoot.querySelector(
        `[data-generated-submenu]`
      ) as SubmenuPanel | null;
      if (generated) this.connectSubmenuPanel(generated);
      return;
    }
    this.connectSubmenuPanel(assignment?.panel ?? null);
  }

  private connectSubmenuPanel(next: SubmenuPanel | null): void {
    const samePanel = next === this.submenuPanel;
    if (samePanel && (next === null || this.submenuPanelAttached)) return;
    const previous = this.submenuPanel;
    ++this.submenuPanelGeneration;
    if (previous && this.submenuPanelAttached) {
      previous[submenuPanelController].detach(this);
    }
    this.submenuPanelAttached = false;
    if (!samePanel) {
      this.submenuPanel = next;
      this.panelName = { owns: false, value: null };
    }
    if (!this.submenuPanel) {
      this.submenuExpanded = false;
      return;
    }
    const panel = this.submenuPanel;
    if (!(submenuPanelController in panel)) {
      // The assigned or generated menu has not upgraded yet, so it has no controller to attach.
      // Connect it once the menu is defined, unless the panel was replaced in the meantime.
      this.submenuExpanded = false;
      const generation = this.submenuPanelGeneration;
      void ownRegistry(panel)?.whenDefined(tag('menu')).then(() => {
        if (this.isCurrentSubmenuPanel(panel, generation) && submenuPanelController in panel) {
          this.connectSubmenuPanel(panel);
        }
      });
      return;
    }
    const controller = panel[submenuPanelController];
    controller.attach(this, this.onPanelStateChange);
    this.submenuPanelAttached = true;
    this.submenuExpanded = controller.open;
    this.applyPanelName();
  }

  /** Whether an async submenu operation still owns this item after an awaited panel transition. */
  private isCurrentSubmenuPanel(
    panel: SubmenuPanel,
    generation: number
  ): boolean {
    return (
      this.isConnected &&
      this.submenuPanel === panel &&
      this.submenuPanelGeneration === generation
    );
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const previous = changed.get('submenuExpanded');
    if (this.isConnected && typeof previous === 'boolean' && this.submenuExpanded !== previous) {
      this.emit(this.submenuExpanded ? 'lr-show' : 'lr-hide', null);
    }
    if (changed.has('submenuKind') && this.submenuKind === 'items') {
      const generated = this.renderRoot.querySelector(
        `[data-generated-submenu]`
      ) as SubmenuPanel | null;
      this.connectSubmenuPanel(generated);
    }
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // happy-dom (through at least 20.14.5) never fires a slot's INITIAL `slotchange` -- see
    // `collectInitialSlotAssignment`'s own doc -- so an item whose icon/prefix, details, or suffix
    // children already exist at connect (the ordinary "render once data is ready" Lit pattern)
    // would otherwise keep those parts hidden forever under it. Collect once here too.
    // `hasIconSlot`/`hasSuffixSlot` read light-DOM children directly, independent of the rendered
    // slot, so they run unconditionally; `hasDetailsSlot` needs the details slot's own assigned
    // nodes (see `syncDetailsSlot`'s doc), via `collectInitialSlotAssignment`. A real browser firing
    // the initial event as well contributes no duplicate side effect: each of the three simply
    // recomputes the same boolean.
    // Deferred a microtask, mirroring `select.class.ts`'s identical `firstUpdated()`: these are
    // reactive `@state` fields, and writing them synchronously here -- after this same update has
    // already been marked complete -- trips Lit's dev "scheduled an update after an update
    // completed" warning.
    const detailsSlot = this.detailsSlot;
    queueMicrotask(() => {
      if (!this.isConnected) return;
      this.onIconSlotChange();
      this.onSuffixSlotChange();
      collectInitialSlotAssignment(detailsSlot, (s) => this.syncDetailsSlot(s));
    });
  }

  /** The private submenu controller reports every state transition, including Escape, outside
   * dismissal, selection, ancestor teardown, and panel replacement. */
  private onPanelStateChange = (open: boolean): void => {
    this.submenuExpanded = open;
  };

  /** Names the focusable host from its visual-only label text. This also prevents a submenu from
   *  leaking its open content into the parent item's name. */
  private applyComputedName(): void {
    this.writingComputedName = true;
    try {
      // A covered row has no role, so it needs no computed name either.
      syncOwnedAriaLabel(this, this.slottedLabel, this.ownedName, this.hasAttribute('aria-labelledby') || this.hasAttribute(DRILLED));
    } finally {
      this.writingComputedName = false;
    }
  }

  /** Names the submenu after its row without replacing an author's explicit panel name. */
  private applyPanelName(): void {
    const panel = this.submenuPanel;
    if (!panel) return;
    syncOwnedAriaLabel(
      panel,
      this.rowName,
      this.panelName,
      panel.hasAttribute('label') || panel.hasAttribute('aria-labelledby'),
    );
  }

  /** Text label used by type-ahead and Shoelace-compatible integrations. Kept live by the label
   *  observer, so a read right after a label edit may lag it by one microtask. */
  getTextLabel(): string {
    return this.slottedLabel;
  }

  /** @internal The loading spinner's part tokens. A subclass registered under another tag may add
   *  its own name for the same node. */
  protected get spinnerParts(): string {
    return 'spinner spinner__base';
  }

  override render(): TemplateResult {
    // Keep the label slot accessible during static SSR and hydrating first render while the host
    // cannot compute `aria-label` from light DOM; enable the presentation fence once hydrated.
    const fenceLabel = !this.renderSlotPresence(false);
    const baseContent = html`
      <span
        part="start icon"
        aria-hidden="true"
        inert
        ?hidden=${!this.renderSlotPresence(this.hasIconSlot)}
      >
        <slot name="start" @slotchange=${this.onIconSlotChange}></slot>
        <slot name="icon" @slotchange=${this.onIconSlotChange}></slot>
        <span part="prefix"
          ><slot name="prefix" @slotchange=${this.onIconSlotChange}></slot
        ></span>
      </span>
      <span part="label" aria-hidden=${fenceLabel ? 'true' : nothing} ?inert=${fenceLabel}
        ><slot @slotchange=${this.onLabelSlotChange}></slot
      ></span>
      <span
        part="details"
        aria-hidden="true"
        inert
        ?hidden=${!this.renderSlotPresence(this.hasDetailsSlot)}
      >
        <slot name="details" @slotchange=${this.onDetailsSlotChange}></slot>
      </span>
      <span
        part="end suffix"
        aria-hidden="true"
        inert
        ?hidden=${!this.renderSlotPresence(this.hasSuffixSlot)}
      >
        <slot name="end" @slotchange=${this.onSuffixSlotChange}></slot>
        <slot name="suffix" @slotchange=${this.onSuffixSlotChange}></slot>
      </span>
      ${this.loading
        ? html`<span part=${this.spinnerParts} aria-hidden="true"
            >${spinnerIcon()}</span
          >`
        : nothing}
      ${(this.type === 'checkbox' || this.type === 'radio') && this.checked && !this.submenuAssigned
        ? html`<span part="checked-icon"><span part="checkmark">${checkIcon()}</span></span>`
        : nothing}
      ${this.submenuAssigned
        ? html`<span part="submenu-icon" aria-hidden="true"
            >${chevronIcon()}</span
          >`
        : nothing}
    `;
    // A resolved, safety-checked href renders [part='base'] as a real anchor so a link item
    // navigates on click (and, via click()'s DOM-click forwarding, on the parent menu's
    // Enter/Space handling too) -- see the class doc and `resolvedHref`/`isLinkItem`. tabindex="-1"
    // keeps the anchor out of sequential focus navigation: the host remains the sole roving-
    // tabindex target, exactly as for the plain [part='base'] span.
    // The anchor is named explicitly (see `linkName`): its label subtree is a presentation fence.
    const href = this.resolvedHref;
    const linkActive = this.linkActive;
    const linkName = linkActive ? this.linkName : undefined;
    this.renderedLinkName = linkName;
    const base =
      href !== undefined
        ? html`<a
            part="base"
            href=${linkActive ? href : nothing}
            target=${this.target || nothing}
            rel=${this.resolvedRel ?? nothing}
            download=${this.download ?? nothing}
            aria-label=${linkName ?? nothing}
            tabindex="-1"
            @click=${(event: MouseEvent) => {
              if (this.interactionDisabled) {
                event.preventDefault();
                event.stopPropagation();
                return;
              }
              if (!linkActive || !isModifiedLinkClick(event)) this.select();
            }}
          >
            ${baseContent}
          </a>`
        : html`<span
            part="base"
            @click=${(event: MouseEvent) => {
              if (this.interactionDisabled) {
                event.preventDefault();
                event.stopPropagation();
                return;
              }
              this.select();
            }}
          >${baseContent}</span>`;
    return html`
      ${base}
      <!-- Outside [part='base'] on purpose: a click inside the submenu must not read as an
           activation of the row that owns it. -->
      ${this.submenuKind === 'items'
        ? staticHtml`
            <${menuTag} part="submenu" data-generated-submenu>
              <slot name="submenu" @slotchange=${this.onSubmenuSlotChange}></slot>
            </${menuTag}>
          `
        : this.submenuKind === 'panel'
        ? html`<span part="submenu"
            ><slot name="submenu" @slotchange=${this.onSubmenuSlotChange}></slot
          ></span>`
        : html`<slot
            name="submenu"
            @slotchange=${this.onSubmenuSlotChange}
          ></slot>`}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-menu-item': LyraMenuItem;
  }
}
