import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { declaredDefaultConverter, literalSetConverter } from '../../../internal/converters.js';
import { LYRA_SIZE_VALUES } from '../../../internal/variants.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { chevronIcon } from '../../../internal/icons.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { ModalOpenRequest } from '../../../internal/modal-open-request.js';
import { OverlayTransitionGate } from '../../../internal/overlay-shared.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { trackScrollRegions, type ScrollRegionTarget } from '../../../internal/scroll-region.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { nestedInteractiveTarget } from '../../../internal/nested-interactive.js';
import type { LyraAppearance, LyraSize } from '../../../internal/variants.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { DisclosureMotionController } from './disclosure-motion.js';
import { repairComposedFocus } from '../../../internal/focus-navigation.js';
import { styles } from './details.styles.js';
import { booleanProperty } from '../../../internal/native-boolean-property.js';
import { attributeOf, parentElementOf } from '../../../internal/safe-dom-read.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_details } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** The library's one size ladder, in either spelling. */
export type LyraDetailsSize = LyraSize;
/** Web Awesome's disclosure appearances. */
export type LyraDetailsAppearance = Exclude<LyraAppearance, 'accent'>;
/** Logical position of the disclosure icon. */
export type LyraDetailsIconPlacement = 'start' | 'end';
/** How an accepted disclosure transition began. */
export type LyraDetailsToggleSource = 'user' | 'programmatic' | 'peer';

const DETAILS_APPEARANCE = literalSetConverter<LyraDetailsAppearance>(
  ['filled', 'outlined', 'filled-outlined', 'plain'],
  'outlined'
);
const DETAILS_ICON_PLACEMENT = literalSetConverter<LyraDetailsIconPlacement>(['start', 'end'], 'end');
const DETAILS_SIZE = literalSetConverter<LyraDetailsSize>(LYRA_SIZE_VALUES, 'm');
type ContentGateMode = 'open' | 'until-found' | 'ordinary-hidden';
/** Payload emitted with `lr-toggle` after an accepted disclosure transition renders. */
export interface LyraDetailsToggleDetail {
  /** Whether the disclosure is now open. */
  expanded: boolean;
  source: LyraDetailsToggleSource;
}

export interface LyraDetailsEventMap {
  'lr-show': CustomEvent<null>;
  'lr-after-show': CustomEvent<null>;
  'lr-hide': CustomEvent<null>;
  'lr-after-hide': CustomEvent<null>;
  'lr-toggle': CustomEvent<LyraDetailsToggleDetail>;
}

/**
 * `<lr-details>` — an accessible disclosure panel.
 *
 * Unsized panels follow their content; a definite containing block caps long content to an internal
 * scrollport. Explicit host sizing or grid/flex allocation fills the assigned space. Use
 * `block-size: 100%` on the host to make short content fill an ordinary bounded block parent.
 *
 * Lifecycle: opening emits `lr-show` (cancelable), then `lr-toggle`, then `lr-after-show`;
 * closing emits `lr-hide` (cancelable), then `lr-toggle`, then `lr-after-hide`. `show()`,
 * `hide()` and assigning `open` all run the same sequence, as does clicking (or activating with
 * the keyboard) the summary — the native `<details>` toggle is intercepted so a vetoed `lr-show`
 * cannot leave the panel visually expanded. Markup that renders open from the start emits
 * nothing.
 *
 * `lazy` defers the panel body: until the panel first opens, the default slot is not rendered, so
 * its content is neither assigned, laid out, painted nor exposed to assistive technology, and
 * components inside it do not measure or draw. The first accepted open renders it and it stays
 * rendered afterwards, so a page needs no opened-state bookkeeping and no `lr-show` target guard
 * for nested disclosures. The light-DOM content still exists (and custom elements in it still
 * upgrade), so for content that is expensive to create, add it from the first `lr-show` whose
 * `event.target === event.currentTarget` instead. A deferred body is not searchable with
 * find-in-page until it has opened once; navigating to a fragment inside it still opens the panel.
 *
 * A present host `aria-label`, including an explicitly empty value, names the native summary
 * trigger. When absent, the summary retains its native name-from-content behavior. Closing while
 * focus is inside the content moves focus to the summary.
 *
 * @customElement lr-details
 * @slot summary - Summary content. Takes priority over `summary` when any light-DOM child
 *   carries `slot="summary"` — the fallback localized "Details" text only appears when neither
 *   is set.
 * @slot header-actions - Extra controls rendered as a sibling of the native summary in the
 *   complete header row (e.g. a trailing "add" button). They remain enabled and do not toggle
 *   the panel, including while the disclosure itself is disabled.
 * @slot expand-icon - Icon shown while the panel is closed.
 * @slot collapse-icon - Icon shown while the panel is open.
 * @slot - Panel content.
 * @event lr-show - The panel is about to open. Cancelable. Nested disclosures emit the same name;
 *   handle it as this panel's event only when `event.target === event.currentTarget` (see
 *   `lr-toggle`).
 * @event lr-after-show - The panel is open and its marker transition has finished. Nested
 *   disclosures emit the same name; handle it as this panel's event only when
 *   `event.target === event.currentTarget` (see `lr-toggle`).
 * @event lr-hide - The panel is about to close. Cancelable. Nested disclosures emit the same name;
 *   handle it as this panel's event only when `event.target === event.currentTarget` (see
 *   `lr-toggle`).
 * @event lr-after-hide - The panel is closed and its marker transition has finished. Nested
 *   disclosures emit the same name; handle it as this panel's event only when
 *   `event.target === event.currentTarget` (see `lr-toggle`).
 * @event lr-toggle - The disclosure state changed. `detail: { expanded, source }`, where
 *   `expanded` is the new state and `source` is
 *   `user` for summary activation, `programmatic` for `show()`/`hide()`/`open`, or `peer` when a
 *   named disclosure closes this panel. Reports the direction and source of an accepted state
 *   change. `<lr-accordion>` coordinates its direct `<lr-accordion-item>` children; Details
 *   disclosures manage their own state and optional named-peer grouping.
 *
 *   **A nested disclosure's events are not scoped to it, so filter by target.** Every Details
 *   event bubbles and is composed, with no exception for this component. A `<lr-details>` nested
 *   inside another one — as ordinary slotted content, in the default panel or in
 *   `header-actions` — sends its own `lr-show`, `lr-hide`, `lr-toggle`, `lr-after-show` and
 *   `lr-after-hide` straight through the outer panel, so a listener bound directly on the outer
 *   `<lr-details>` also receives the inner one's, and an inner disclosure opening or closing looks
 *   identical to the outer one doing the same. This is deliberate rather than a bug to fix: non-bubbling
 *   disclosure events would be a breaking change, and `event.target`/`event.currentTarget`
 *   already give every listener what it needs to tell the two apart. Guard on the target:
 *
 *   ```html
 *   <lr-details id="outer" summary="Outer">
 *     Some outer content.
 *     <lr-details id="inner" summary="Inner">Inner content.</lr-details>
 *   </lr-details>
 *   <script type="module">
 *     const outer = document.querySelector('#outer');
 *     outer.addEventListener('lr-toggle', (event) => {
 *       if (event.target !== event.currentTarget) return; // the inner details toggled, not this one
 *       // ...
 *     });
 *   </script>
 *   ```
 * @csspart base - Compatibility name for the outer disclosure container; use `details`.
 * @csspart details - The outer disclosure container. It is the same node as `base`.
 * @csspart header - The complete row containing the native summary and any header actions.
 * @csspart summary - The summary control.
 * @csspart icon - The expand/collapse icon wrapper.
 * @csspart summary-icon - Shoelace-compatible alias for `icon`; both names are on the same node.
 * @csspart header-actions - The wrapper around the `header-actions` slot, following the private
 *   native details element in `header`.
 * @csspart content - The panel content inside a private findable closed-state gate.
 * @cssprop [--lr-details-font-size=var(--lr-form-control-font-size)] - Text size of the summary
 *   and the panel. Its private default follows the library's shared size ladder; an inherited or
 *   direct public value remains authoritative.
 * @cssprop [--lr-details-spacing=var(--lr-form-control-padding-inline)] - Block rhythm: the
 *   summary's block padding and the panel's trailing padding, kept equal so a stack of
 *   disclosures reads evenly. Its private default follows the shared ladder's inline-padding
 *   knob, whose values suit a stacked panel. An inherited or direct public value remains authoritative.
 * @cssprop [--lr-details-summary-padding-block=var(--lr-details-spacing)] - Summary block padding
 *   (top/bottom), independently tunable from the panel content's own padding. The minimum hit area
 *   includes this padding. Falls through to `--lr-details-spacing` and its private ladder default.
 * @cssprop [--lr-details-summary-padding-inline=var(--lr-details-spacing)] - Summary inline padding
 *   (start/end), independently tunable from the panel content's own padding. Same fallback chain as
 *   `--lr-details-summary-padding-block`.
 * @cssprop [--lr-details-content-padding-block-start=0] - Panel content's leading block padding.
 * @cssprop [--lr-details-content-padding-block-end=var(--lr-details-spacing)] - Panel content's
 *   trailing block padding, independently tunable from the summary's own padding. Same fallback
 *   chain as `--lr-details-summary-padding-block`.
 * @cssprop [--lr-details-content-padding-inline=var(--lr-details-spacing)] - Panel content's inline
 *   padding, independently tunable from the summary's own padding. Same fallback chain as
 *   `--lr-details-summary-padding-block`.
 * @cssprop [--lr-details-content-display=block] - `display` of `[part="content"]`. Set `flex` (a column) or
 *   `grid` to space the content with `--lr-details-content-gap`.
 * @cssprop [--lr-details-content-gap=normal] - Gap between the slotted content elements, once
 *   `--lr-details-content-display` is `flex` or `grid`.
 * @cssprop [--lr-details-content-overflow=auto] - `overflow` of `[part="content"]`, for example `hidden auto`.
 * @cssprop [--lr-details-header-bg=transparent] - Background of `[part="header"]`.
 * @cssprop [--lr-details-header-border=none] - Border shorthand of `[part="header"]`.
 * @cssprop [--lr-details-header-border-block-start=var(--lr-details-header-border, none)] - Logical block-start border of `[part="header"]`.
 * @cssprop [--lr-details-header-border-block-end=var(--lr-details-header-border, none)] - Logical block-end border of `[part="header"]`.
 * @cssprop [--lr-details-header-border-inline-start=var(--lr-details-header-border, none)] - Logical inline-start border of `[part="header"]`.
 * @cssprop [--lr-details-header-border-inline-end=var(--lr-details-header-border, none)] - Logical inline-end border of `[part="header"]`.
 * @cssprop [--lr-details-disabled-summary-display=flex] - `display` applied to `[part="summary"]` (and its internal wrapper, which defaults to `block`) while `disabled` is set; set `none` to hide the disabled summary and let `header-actions` span the header.
 * @cssprop [--lr-details-header-actions-flex=0 1 auto] - `flex` shorthand of `[part="header-actions"]`; set `1 1 auto` to grow header actions into remaining space.
 * @cssprop [--lr-details-header-actions-align=center] - `align-items` of `[part="header-actions"]`.
 * @cssprop [--lr-details-header-actions-justify=normal] - `justify-content` of `[part="header-actions"]`.
 * @cssprop [--lr-details-header-actions-padding-inline=0] - Inline padding of `[part="header-actions"]`; two values set the start and the end.
 * @cssprop [--lr-details-summary-flex=1 1 auto] - `flex` shorthand of the summary's share of the header; set `0 1 auto` to size the summary to its content.
 * @cssprop [--lr-details-summary-margin-inline-start=0] - Space before the summary in the header; with a content-sized summary, set `auto` to align it to the inline end.
 * @cssprop [--lr-details-summary-margin-block-end=0] - Space below the summary inside the header, open or closed; `--lr-details-content-padding-block-start` adds space only while open.
 * @cssprop [--lr-details-header-actions-order=0] - Flex `order` of `[part="header-actions"]`; set `-1` to place header actions before the summary.
 * @cssprop [--lr-details-gap=var(--lr-space-s)] - Gap between summary content and its icon.
 * @cssprop [--lr-details-icon-color=inherit] - Color of the expand/collapse icon in every state;
 *   unset, it follows the summary text, including its hover colour.
 * @cssprop [--lr-details-icon-size=var(--lr-size-1rem)] - Size of the built-in chevron. A slotted
 *   `expand-icon`/`collapse-icon` keeps its own size.
 * @cssprop [--lr-details-radius=var(--lr-radius-container)] - Disclosure surface corner radius.
 * @cssprop [--lr-details-outlined-bg=var(--lr-color-surface)] - Outlined surface background.
 * @cssprop [--lr-details-outlined-border-color=var(--lr-color-border)] - Outlined border color.
 * @cssprop [--lr-details-filled-bg=var(--lr-color-brand-quiet)] - Filled surface background.
 * @cssprop [--lr-details-filled-border-color=transparent] - Filled border color.
 * @cssprop [--lr-details-filled-outlined-bg=var(--lr-color-brand-quiet)] - Filled-outlined
 *   surface background.
 * @cssprop [--lr-details-filled-outlined-border-color=var(--lr-color-border)] - Filled-outlined
 *   border color.
 * @cssprop [--lr-details-summary-radius=var(--lr-details-radius,var(--lr-radius-container))] -
 *   Corner radius of the summary row's hover, pressed, and focus treatments.
 * @cssprop [--lr-details-summary-bg=transparent] - Resting background of `[part="summary"]`.
 * @cssprop [--lr-details-summary-font-family=inherit] - Font family of `[part="summary"]`.
 * @cssprop [--lr-details-summary-font-weight=var(--lr-font-weight-semibold)] - Summary font weight.
 * @cssprop [--lr-details-summary-color=var(--lr-color-text)] - Summary text colour.
 * @cssprop [--lr-details-summary-font-size=inherit] - Summary text size; unset it follows
 *   `--lr-details-font-size`.
 * @cssprop [--lr-details-summary-min-block-size=min(var(--lr-icon-button-size),var(--lr-form-control-height))] -
 *   Summary minimum block size. The 24px pointer-target minimum still applies, so a smaller value
 *   is clamped to it.
 * @cssprop [--lr-details-summary-hover-bg=var(--lr-color-brand-quiet)] - Summary hover background.
 * @cssprop [--lr-details-summary-active-bg=color-mix(...)] - Summary pressed background;
 *   unset, it mixes from `--lr-details-summary-hover-bg`.
 * @cssprop [--lr-details-summary-hover-color=var(--lr-details-summary-color)] - Summary text colour
 *   while hovered or pressed.
 * @cssprop --spacing - Upstream-compatible spacing override for the summary and content.
 * @cssprop [--show-duration=var(--lr-duration-base)] - Expand-icon transition duration.
 * @cssprop [--hide-duration=var(--lr-duration-base)] - Collapse-icon transition duration.
 * @cssstate animating - Present while an expand/collapse transition is settling.
 * @status stable
 * @since 4.0.0
 */
export class LyraDetails extends LyraElement<LyraDetailsEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    details: LYRA_DEFAULT_details,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, sizes, styles];

  private readonly detailsInternals = attachInternalsSafely(this);
  private readonly disclosureMotion = new DisclosureMotionController(
    this,
    this.detailsInternals,
    () => this.renderRoot,
    '[part~="base"]'
  );
  private readonly transitionGate = new OverlayTransitionGate();
  private readonly preflight = new ModalOpenRequest();
  private _open = false;
  private readonly contentId = nextId('details-content');
  private contentGateMode: ContentGateMode = 'until-found';
  private contentGateGeneration = 0;
  private fragmentListenerWindow?: Window;
  private fragmentNavigationGeneration = 0;

  /** Whether the panel is expanded. Assigning it runs the full `lr-show`/`lr-hide` lifecycle and
   *  can be vetoed the same way, so the property, the reflected attribute and `show()`/`hide()`
   *  can never disagree. */
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    return this._open;
  }
  set open(next: boolean) {
    const normalized = Boolean(next);
    // A listener can reverse or veto a request even before the initial render.
    if (this.preflight.coalesce(normalized) || normalized === this._open) return;
    // Before the first render this is initial markup state, not a transition.
    if (!this.hasUpdated) {
      this.applyOpenState(normalized);
      return;
    }
    if (normalized) void this.show();
    else void this.hide();
  }

  /** Disables activation and removes the native summary from sequential keyboard navigation,
   * matching the disabled trigger behavior of `lr-accordion-item`. Programmatic focus remains a
   * native `<summary>` capability. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Groups disclosures in the same document or shadow root. Opening one closes its open peers; a
   *  peer that vetoes its `lr-hide` keeps the group single-open by keeping the newcomer closed.
   *  Removing the attribute leaves the disclosure ungrouped. */
  @property({ reflect: true, converter: declaredDefaultConverter('') }) name = '';

  /** Visual surface treatment. An unsupported value, or removing the attribute, normalizes to
   *  `'outlined'`.
   *  @default 'outlined' */
  @property({ reflect: true, converter: DETAILS_APPEARANCE })
  appearance: LyraDetailsAppearance = 'outlined';

  /** Logical side of the expand/collapse icon. An unsupported value, or removing the attribute,
   *  normalizes to `'end'`.
   *  @default 'end' */
  @property({ attribute: 'icon-placement', reflect: true, converter: DETAILS_ICON_PLACEMENT })
  iconPlacement: LyraDetailsIconPlacement = 'end';

  /** Visual density, on the library's shared ladder. Both spellings of every tier are accepted
   *  (`s`/`small`, `m`/`medium`, `l`/`large`), so markup migrated from Web Awesome or Shoelace
   *  needs no attribute rewrite. `m` is the default tier; an unsupported value, or removing the
   *  attribute, normalizes to it.
   *  @default 'm' */
  @property({ reflect: true, converter: DETAILS_SIZE })
  size: LyraDetailsSize = 'm';

  /** Accessible name of the summary. A present host aria-label takes precedence. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  /** Space-separated ids that describe the details; forwarded to the native summary element instead of the host. */
  @property({ attribute: 'aria-describedby' }) private hostDescribedBy: string | null = null;
  /** Projects the host `aria-describedby` onto the native summary, following ids that appear,
   *  change or leave later and the host's adoption. Installed only while the host names targets,
   *  as `lr-accordion-item` does. */
  private hostDescription?: HostDescriptionController;

  private syncHostDescription(): void {
    if (this.hostDescribedBy === null) {
      if (!this.hostDescription) return;
      this.hostDescription.hostDisconnected();
      this.removeController(this.hostDescription);
      this.hostDescription = undefined;
      return;
    }
    this.hostDescription ??= new HostDescriptionController(this, () => this.summaryElement);
  }

  /** Summary text shown in the header; the `summary` slot overrides it, and an empty value falls back to the localized default.
   *  Removing the attribute restores the empty default. */
  @property({ converter: declaredDefaultConverter('') }) summary = '';

  /** Defers rendering the panel body (the default slot) until the panel first opens; it then stays
   *  rendered. Off by default. */
  @property({ type: Boolean, reflect: true }) lazy = false;

  /** Whether the panel has been open at least once, which releases a `lazy` body. */
  private bodyReleased = false;

  /** Summary and header-action presence, seeded before the first render. Header actions stay
   *  visible while presence is unresolved (server and no-JS output), and the localized summary
   *  fallback stays rendered until the browser has resolved the summary slot. */
  private readonly slots = new SlotPresenceController(this);

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (this._open) this.bodyReleased = true;
    if (
      this.hasUpdated &&
      changed.has('name') &&
      this._open &&
      !this.closeNamedPeers()
    ) {
      // A live rename has the same winner semantics as opening the renamed disclosure: this
      // disclosure wins only when every conflicting peer accepts its close. A veto rejects the
      // rename so the root never contains two open members of one named group.
      this.name = changed.get('name') ?? '';
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // A rejected beforematch briefly uses ordinary `hidden` until its microtask rearms
    // findability. Reconnection invalidates that microtask, so the live gate must normalize here.
    this.setContentGateMode(this._open ? 'open' : 'until-found');
    this.armFragmentNavigation();
    if (!this.hasUpdated || !this._open) return;
    queueMicrotask(() => {
      // A peer that refuses to close keeps the group single-open: the returning member yields.
      if (this.isConnected && this._open && !this.closeNamedPeers()) void this.hideWithSource('peer');
    });
  }

  override disconnectedCallback(): void {
    this.disclosureMotion.cancelIfDetached();
    this.disarmFragmentNavigation();
    this.contentGateGeneration += 1;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.disclosureMotion.cancel();
    this.hostDescription?.adopted();
    this.disarmFragmentNavigation();
    this.contentGateGeneration += 1;
    this.setContentGateMode(this._open ? 'open' : 'until-found');
    if (this.isConnected) this.armFragmentNavigation();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // Not gated on `changed`: an engine may deliver the attribute callback for an element-reference
    // write while the first update is already rendering, and Lit drops that change record.
    this.syncHostDescription();
  }

  override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // Reconcile initially-open markup after every sibling has had a chance to upgrade. The last
    // open disclosure in document order wins, matching native named details grouping. A peer that
    // refuses to close keeps the group single-open instead: initial markup emits nothing, so this
    // member closes silently, in a microtask because the close re-renders and this update is done.
    if (this._open && !this.closeNamedPeers()) {
      queueMicrotask(() => {
        if (this._open) this.applyOpenState(false);
      });
    }
  }

  /** Focuses the native summary, which remains programmatically focusable while disabled. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.summaryElement?.focus(options);
  }

  /** Removes focus from the native summary. */
  override blur(): void {
    this.summaryElement?.blur();
  }

  /** Activates the native summary. A disabled disclosure ignores activation. */
  override click(): void {
    if (this.disabled || deferClick(this)) return;
    const summary = this.summaryElement;
    if (summary) summary.click();
    else super.click();
  }

  /** Expand the panel. The promise resolves after `lr-after-show`; vetoed or disabled requests
   *  resolve without changing state. */
  show(): Promise<void> {
    return this.showWithSource('programmatic');
  }

  protected showWithSource(
    source: LyraDetailsToggleSource
  ): Promise<void> {
    this.preflight.coalesce(true);
    return this.transitionGate.request(true, () => {
      return this.beginShow() ? this.settleTransition('lr-after-show', source) : undefined;
    });
  }

  private beginShow(): boolean {
    if (this._open) return false;
    if (this.disabled) {
      // A caller may have toggled the private native element directly. Restore every owned
      // representation before returning so disabled never leaves it visually or semantically open.
      this.syncOpenAttribute();
      return false;
    }
    // `lr-show` is the veto point and opening is the default action, so this runs through the
    // library's one request/commit helper rather than a hand-written `defaultPrevented` branch.
    // No write-tracking guard is passed: an `open` write towards the running transition is not a
    // veto. `preflight` records the last request of a listener, and only an opposite one abandons
    // this transition.
    let opened = false;
    const detached = this.detachWatch();
    this.preflight.begin(true);
    requestThenCommit({
      requestDetail: null,
      emitRequest: (detail, init: { cancelable: true }) =>
        this.emit('lr-show', detail, init),
      commit: () => {
        // A listener that detached or adopted the host abandoned this disclosure.
        if (detached() || this.preflight.superseded(true)) return;
        // A named group's peers get their own veto before this panel opens; a peer that refuses
        // to close rejects this request too, so the root never holds two open group members.
        if (this.disabled) return;
        if (!this.closeNamedPeers() || this.disabled) return;
        // A peer's own lr-hide listener can detach this host or ask it to stay closed, just as an
        // lr-show listener can.
        if (detached() || this.preflight.superseded(true)) return;
        this.applyOpenState(true);
        opened = true;
      },
    });
    this.preflight.finish();
    if (!opened) this.syncOpenAttribute();
    return opened;
  }

  /** Collapse the panel. The promise resolves after `lr-after-hide`; vetoed requests resolve
   *  without changing state. */
  hide(): Promise<void> {
    return this.hideWithSource('programmatic');
  }

  protected hideWithSource(
    source: LyraDetailsToggleSource
  ): Promise<void> {
    this.preflight.coalesce(false);
    return this.transitionGate.request(false, () => {
      return this.beginHide() ? this.settleTransition('lr-after-hide', source) : undefined;
    });
  }

  private beginHide(): boolean {
    if (!this._open) return false;
    // Same request/commit shape as `beginShow()`, in the closing direction -- including how the
    // outcome is read. A flag set inside `commit` is the only reading that stays correct if this
    // pair ever gains a `guard`: `requestThenCommit()` suppresses `commit` for a listener write
    // as well as for `preventDefault()`, and in that first case `defaultPrevented` is still
    // `false`, so branching on it would announce `lr-after-hide` for a transition that never ran.
    let closed = false;
    const detached = this.detachWatch();
    this.preflight.begin(false);
    requestThenCommit({
      requestDetail: null,
      emitRequest: (detail, init: { cancelable: true }) =>
        this.emit('lr-hide', detail, init),
      commit: () => {
        if (detached() || this.preflight.superseded(false)) return;
        this.applyOpenState(false);
        closed = true;
      },
    });
    this.preflight.finish();
    if (!closed) this.syncOpenAttribute();
    return closed;
  }

  /** Reports whether a request listener has since disconnected the host or moved it to another
   *  document; a transition it abandoned must not commit or announce on a detached element. */
  private detachWatch(): () => boolean {
    const connected = this.isConnected;
    const document = this.ownerDocument;
    return () => this.isConnected !== connected || this.ownerDocument !== document;
  }

  /** Close open peers that share this non-empty name. A custom element's internal native
   * `<details>` lives in its own shadow root, so the platform's native `name` grouping cannot
   * coordinate separate hosts; the hosts do that work here. */
  private closeNamedPeers(): boolean {
    if (!this.name) return true;
    const root = this.getRootNode() as ParentNode;
    if (typeof root.querySelectorAll !== 'function') return true;
    let allClosed = true;
    for (const element of root.querySelectorAll(this.localName)) {
      // Structural rather than instanceof: a disclosure adopted from another realm carries that
      // realm's class, and it still belongs to this root's group.
      const candidate = element as LyraDetails;
      if (
        candidate !== this &&
        typeof candidate.hideWithSource === 'function' &&
        candidate.name === this.name &&
        candidate.open
      ) {
        void candidate.hideWithSource('peer');
        // hide() applies accepted state synchronously before its Promise waits for motion. If a
        // peer vetoes lr-hide it is still open here, so this disclosure must not create a
        // two-open group behind the consumer's back.
        if (candidate.open) allClosed = false;
      }
    }
    return allClosed;
  }

  private applyOpenState(next: boolean): void {
    const old = this._open;
    const gate = this.contentGate;
    // A collapse hides the content; focus inside it moves to the summary.
    if (!next && gate) repairComposedFocus(gate, this.summaryElement);
    this._open = next;
    this.contentGateGeneration += 1;
    this.setContentGateMode(next ? 'open' : 'until-found');
    this.syncNativeDetailsState();
    this.syncSummaryState();
    this.requestUpdate('open', old);
  }

  /** A vetoed transition must leave the reflected attribute agreeing with the property; Lit only
   *  reflects properties it saw change. */
  private syncOpenAttribute(): void {
    this.toggleAttribute('open', this._open);
    this.contentGateGeneration += 1;
    this.setContentGateMode(this._open ? 'open' : 'until-found');
    this.syncNativeDetailsState();
    this.syncSummaryState();
  }

  private get nativeDetails(): HTMLDetailsElement | null {
    return this.renderRoot?.querySelector<HTMLDetailsElement>('details') ?? null;
  }

  private get summaryElement(): HTMLElement | null {
    return this.renderRoot?.querySelector<HTMLElement>('[part="summary"]') ?? null;
  }

  private get contentGate(): HTMLElement | null {
    return (
      this.renderRoot?.querySelector<HTMLElement>('[part="content"]')?.parentElement ?? null
    );
  }

  private setContentGateMode(
    mode: ContentGateMode,
    gate = this.contentGate
  ): void {
    this.contentGateMode = mode;
    if (!gate) return;
    if (mode === 'open') gate.removeAttribute('hidden');
    else gate.setAttribute('hidden', mode === 'until-found' ? 'until-found' : '');
  }

  private syncNativeDetailsState(): void {
    const nativeDetails = this.nativeDetails;
    if (nativeDetails && nativeDetails.open !== this._open) {
      nativeDetails.open = this._open;
    }
  }

  private syncSummaryState(): void {
    this.summaryElement?.setAttribute(
      'aria-expanded',
      this._open ? 'true' : 'false'
    );
  }

  private rearmContentGate(gate: HTMLElement): void {
    const generation = ++this.contentGateGeneration;
    this.setContentGateMode('ordinary-hidden', gate);
    queueMicrotask(() => {
      if (
        generation !== this.contentGateGeneration ||
        !this.isConnected ||
        this._open ||
        gate !== this.contentGate
      ) {
        return;
      }
      this.setContentGateMode('until-found', gate);
      this.requestUpdate();
    });
  }

  private onBeforeMatch = (event: Event): void => {
    const gate = event.currentTarget as HTMLElement;
    if (this._open) {
      this.setContentGateMode('open', gate);
      return;
    }
    void this.showWithSource('programmatic');
    if (this._open) return;
    // beforematch itself cannot be vetoed. An ordinary hidden attribute is the synchronous
    // closed fallback that survives the UA's pending reveal until this generation can re-arm
    // findability in the next microtask.
    this.rearmContentGate(gate);
  };

  private armFragmentNavigation(): void {
    const view = this.ownerDocument.defaultView;
    if (!view) return;
    if (this.fragmentListenerWindow !== view) {
      this.disarmFragmentNavigation();
      this.fragmentListenerWindow = view;
      view.addEventListener('hashchange', this.onHashChange);
    }
    this.queueFragmentReveal();
  }

  private disarmFragmentNavigation(): void {
    this.fragmentNavigationGeneration += 1;
    this.fragmentListenerWindow?.removeEventListener('hashchange', this.onHashChange);
    this.fragmentListenerWindow = undefined;
  }

  private onHashChange = (): void => {
    this.revealFragmentTarget();
  };

  private queueFragmentReveal(): void {
    const generation = ++this.fragmentNavigationGeneration;
    queueMicrotask(() => {
      if (
        generation !== this.fragmentNavigationGeneration ||
        !this.isConnected ||
        this.ownerDocument.defaultView !== this.fragmentListenerWindow
      ) {
        return;
      }
      this.revealFragmentTarget();
    });
  }

  private revealFragmentTarget(): void {
    if (this._open) return;
    const hash = this.ownerDocument.defaultView?.location.hash;
    if (!hash || hash.length < 2) return;
    let targetId: string;
    try {
      targetId = decodeURIComponent(hash.slice(1));
    } catch {
      return;
    }
    const target = this.ownerDocument.getElementById(targetId);
    if (!target || !this.isDefaultContentTarget(target)) return;
    void this.showWithSource('programmatic');
  }

  private isDefaultContentTarget(target: Element): boolean {
    if (target === this || !this.contains(target)) return false;
    let topLevel = target;
    let parent = parentElementOf(topLevel);
    while (parent && parent !== this) parent = parentElementOf((topLevel = parent));
    return parent === this && (attributeOf(topLevel, 'slot') ?? '') === '';
  }

  private async settleTransition(
    event: 'lr-after-show' | 'lr-after-hide',
    source: LyraDetailsToggleSource
  ): Promise<void> {
    const settled = await this.disclosureMotion.settle(() => {
      // Template bindings can set open during a consumer's render.
      this.emit('lr-toggle', { expanded: this._open, source });
    });
    if (settled) this.emit(event, null);
  }

  // The native <details> toggle is a click default action, so cancelling the click is the only way
  // to keep a vetoed lr-show from visually expanding the panel before the veto is known. State is
  // driven entirely from show()/hide() instead, and the native element follows the property.
  private onClick = (event: Event): void => {
    if (event.defaultPrevented) return;
    // Links and controls inside the summary slot, native or ARIA, retain their own behavior.
    // Native <summary> already exempts such controls from disclosure activation, so leaving their
    // click alone is both the platform contract and the only way a slotted link can navigate.
    // Header actions are a sibling of the native details element and never reach this listener.
    if (nestedInteractiveTarget(event, (target) => target === event.currentTarget) !== null) return;
    event.preventDefault();
    if (this.disabled) {
      event.stopPropagation();
      return;
    }
    if (this._open) void this.hideWithSource('user');
    else void this.showWithSource('user');
  };

  // Safety net only: the click default action is cancelled above, so the native element toggles
  // exclusively from the property binding below and this observes a state that already matches.
  // It still runs for anything that writes `details.open` directly.
  private onToggle = (event: Event): void => {
    const details = event.currentTarget as HTMLDetailsElement;
    if (details.open === this._open) return;
    if (details.open) void this.show();
    else void this.hide();
  };

  /** The visible summary text in rendering order: slotted summary content wins over `summary`. */
  private summaryText(): string {
    // Only read once the content part exists, so the summary slot has rendered too; slotted nodes
    // are elements and text, whose textContent is never null.
    const slot = this.renderRoot.querySelector<HTMLSlotElement>('slot[name="summary"]')!;
    const slotted = slot.assignedNodes({ flatten: true })
      .map((node) => node.textContent!)
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
    return slotted || (typeof this.summary === 'string' ? this.summary.trim() : '');
  }

  /** A closed panel has nothing to scroll, so only the open content is observed. */
  private contentScrollRegion(): ScrollRegionTarget | null {
    if (!this._open) return null;
    const el = this.renderRoot.querySelector<HTMLElement>('[part="content"]');
    return el && { el, name: hostAriaLabel(this) ?? (this.summaryText() || this.localize('details')) };
  }

  constructor() {
    super();
    // Once a size-limited host makes the content scroll, prose inside has no tab stop of its own.
    trackScrollRegions(this, () => [this.contentScrollRegion()]);
  }

  override render(): TemplateResult {
    const gateHidden =
      this.contentGateMode === 'open'
        ? nothing
        : this.contentGateMode === 'until-found'
          ? 'until-found'
          : '';
    return html`
      <div part="base details">
        <div part="header">
          <details
            class="native-details"
            .open=${booleanProperty(this.open)}
            name=${this.name || nothing}
            @toggle=${this.onToggle}
          ><summary
              part="summary"
              aria-controls=${this.contentId}
              aria-label=${hostAriaLabel(this) ?? nothing}
              aria-expanded=${this.open ? 'true' : 'false'}
              aria-disabled=${this.disabled ? 'true' : 'false'}
              tabindex=${this.disabled ? '-1' : nothing}
              @click=${this.onClick}
            ><span class="summary-content"
                >${this.slots.hasResolved('summary') || this.summary
                  ? ''
                  : this.localize('details')}<slot name="summary"
                  >${this.summary}</slot
                ></span
              ><span part="icon summary-icon" aria-hidden="true" inert
                ><slot name=${this.open ? 'collapse-icon' : 'expand-icon'}
                  ><span class="icon-fallback">${chevronIcon()}</span></slot
                ></span
              ></summary
            ></details
          ><span part="header-actions" ?hidden=${!this.slots.has('header-actions')}
            ><slot name="header-actions"></slot
          ></span>
        </div>
        <div
          class="content-gate"
          id=${this.contentId}
          hidden=${gateHidden}
          @beforematch=${this.onBeforeMatch}
        ><div part="content">${!this.lazy || this.bodyReleased ? html`<slot></slot>` : nothing}</div></div>
      </div>
    `;
  }
}
declare global {
  interface HTMLElementTagNameMap {
    'lr-details': LyraDetails;
  }
}
