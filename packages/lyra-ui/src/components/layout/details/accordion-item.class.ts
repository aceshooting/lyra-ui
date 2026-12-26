import { html, noChange, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { declaredDefaultConverter, literalSetConverter } from '../../../internal/converters.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { renderInertPresentation } from '../../../internal/inert-presentation.js';
import { resolveHeadingLevel, type LyraResolvedHeadingLevel } from '../../../internal/heading-level.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { OverlayTransitionGate } from '../../../internal/overlay-shared.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { tag } from '../../../internal/prefix.js';
import { serverSlotOwner } from '../../../internal/server-ancestor.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { styles } from './accordion-item.styles.js';
import { DisclosureMotionController } from './disclosure-motion.js';
import { repairComposedFocus } from '../../../internal/focus-navigation.js';
import {
  accordionItemOwnerContext,
  notifyAccordionItemStateChanged,
  notifyAccordionItemTransitionSettled,
  registerAccordionItemStateController,
  requestAccordionItemTransition,
} from './accordion-owner.js';
import type {
  AccordionItemTransitionSource,
  LyraAccordionAppearance,
  LyraAccordionHeadingLevel,
  LyraAccordionIconPlacement,
} from './accordion-types.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_details } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type {
  LyraAccordionAppearance,
  LyraAccordionHeadingLevel,
  LyraAccordionIconPlacement,
} from './accordion-types.js';

const ACCORDION_ITEM_ICON_PLACEMENT = literalSetConverter<LyraAccordionIconPlacement>(['start', 'end'], 'end');

const ACCORDION_APPEARANCE = literalSetConverter<LyraAccordionAppearance>(
  ['filled', 'outlined', 'filled-outlined', 'plain'],
  'outlined'
);

interface ServerAccordionOwner extends Element {
  readonly appearance?: LyraAccordionAppearance;
  readonly headingLevel?: LyraAccordionHeadingLevel;
  readonly iconPlacement?: LyraAccordionIconPlacement;
}

/** Tracks which server-rendered direct item in an `<lr-accordion>` owns the initial tab stop. */
const serverAccordionRoving = new WeakMap<Element, { assigned: WeakMap<Element, boolean>; hasTabStop: boolean }>();

function servedHeadingLevel(heading: Element | null): LyraResolvedHeadingLevel | null {
  const match = heading ? /^h([1-6])$/i.exec(heading.localName) : null;
  return (match?.[1] as LyraResolvedHeadingLevel | undefined) ?? null;
}

/**
 * `<lr-accordion-item>` — an accessible expandable section for `<lr-accordion>`.
 *
 * The item deliberately owns only Web Awesome's accordion-item vocabulary. Use `expanded`,
 * `label`, and `expand()`/`collapse()`/`toggle()` here; the independent `open`, `summary`, and
 * `show()`/`hide()` disclosure vocabulary belongs to `<lr-details>`.
 *
 * A present host `aria-label`, including an explicitly empty value, names the trigger button.
 * When absent, the trigger retains its native name-from-content behavior.
 *
 * Collapsed content stays findable by browser find-in-page (`hidden="until-found"`); a match expands
 * the item through the owning group's request. Collapsing while focus is inside the content moves
 * focus to the trigger.
 *
 * @customElement lr-accordion-item
 * @slot - Panel content.
 * @slot label - Visible header label; takes priority over the `label` property. Its flattened
 *   subtree is inert and hidden from assistive technology, while its accessibility-visible text
 *   names the sole trigger button.
 * @slot icon - Optional decorative expand/collapse icon. Its flattened subtree remains visible
 *   but is inert and hidden from assistive technology; the trigger button is the sole action.
 * @csspart accordion-item - The outer wrapper.
 * @csspart heading - Heading around the trigger; omitted for `heading-level="none"`.
 * @csspart button - The trigger button.
 * @csspart label - Label container.
 * @csspart icon - Expand/collapse icon container.
 * @csspart panel - Expandable panel.
 * @csspart content - Content container inside the panel.
 * @cssprop [--lr-accordion-item-font-size=var(--lr-form-control-font-size)] - Base text size.
 * @cssprop [--lr-accordion-item-outlined-bg=var(--lr-color-surface)] - Outlined item background.
 * @cssprop [--lr-accordion-item-filled-bg=var(--lr-color-surface-raised)] - Filled item background.
 * @cssprop [--lr-accordion-item-filled-outlined-bg=var(--lr-color-surface-raised)] -
 *   Filled-outlined item background.
 * @cssprop [--lr-accordion-item-button-hover-bg=var(--lr-color-brand-quiet)] - Trigger hover
 *   background.
 * @cssprop [--lr-accordion-item-button-active-bg=color-mix(...)] - Trigger pressed background;
 *   unset, it mixes from `--lr-accordion-item-button-hover-bg`.
 * @cssprop [--lr-accordion-item-spacing=var(--lr-form-control-padding-inline)] - Header/content
 *   spacing.
 * @cssprop [--lr-accordion-item-summary-padding-block=var(--lr-accordion-item-spacing)] - Trigger
 *   button block padding (top/bottom), independently tunable from the panel content's own padding.
 *   Falls through to `--lr-accordion-item-spacing` (and its private default) when unset.
 * @cssprop [--lr-accordion-item-summary-padding-inline=var(--lr-accordion-item-spacing)] - Trigger
 *   button inline padding (start/end), independently tunable from the panel content's own padding.
 *   Same fallback chain as `--lr-accordion-item-summary-padding-block`.
 * @cssprop [--lr-accordion-item-summary-font-weight=var(--lr-font-weight-semibold)] - Trigger font
 *   weight.
 * @cssprop [--lr-accordion-item-summary-color=inherit] - Trigger text colour.
 * @cssprop [--lr-accordion-item-summary-font-size=inherit] - Trigger text size; unset it follows
 *   `--lr-accordion-item-font-size`.
 * @cssprop [--lr-accordion-item-summary-min-block-size=min(var(--lr-icon-button-size),var(--lr-form-control-height))] -
 *   Trigger minimum block size. The 24px pointer-target minimum still applies, so a smaller value
 *   is clamped to it.
 * @cssprop [--lr-accordion-item-content-padding-block-end=var(--lr-accordion-item-spacing)] - Panel
 *   content's trailing block padding, independently tunable from the trigger button's own padding.
 *   Same fallback chain as `--lr-accordion-item-summary-padding-block`.
 * @cssprop [--lr-accordion-item-content-padding-inline=var(--lr-accordion-item-spacing)] - Panel
 *   content's inline padding, independently tunable from the trigger button's own padding. Same
 *   fallback chain as `--lr-accordion-item-summary-padding-block`.
 * @cssprop [--lr-accordion-item-show-duration=var(--lr-duration-base)] - Expand transition
 *   duration.
 * @cssprop [--lr-accordion-item-hide-duration=var(--lr-duration-base)] - Collapse transition
 *   duration.
 * @cssprop [--lr-accordion-item-easing=var(--lr-easing-standard)] - Expand/collapse easing.
 * @cssprop [--spacing] - Upstream-compatible alias for `--lr-accordion-item-spacing`.
 * @cssprop [--show-duration] - Upstream-compatible alias for
 *   `--lr-accordion-item-show-duration`.
 * @cssprop [--hide-duration] - Upstream-compatible alias for
 *   `--lr-accordion-item-hide-duration`.
 * @cssprop [--easing] - Upstream-compatible alias for `--lr-accordion-item-easing`.
 * @cssstate animating - Present while an expand/collapse transition is settling.
 * @status stable
 * @since 4.0.0
 */
export class LyraAccordionItem extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    details: LYRA_DEFAULT_details,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, sizes, styles];

  private readonly itemInternals = attachInternalsSafely(this);
  private readonly disclosureMotion = new DisclosureMotionController(
    this,
    this.itemInternals,
    () => this.renderRoot,
    '[part~="accordion-item"]'
  );
  private readonly transitionGate = new OverlayTransitionGate();
  /** Projects the host `aria-describedby` onto the trigger, following late ids and adoption.
   *  Installed only while the host names description targets, so an undescribed item (the
   *  common case in a long accordion) stays observer-free. */
  private hostDescription?: HostDescriptionController;
  private readonly slots = new SlotPresenceController(this);
  private _expanded = false;
  /** The `<lr-accordion>` owning this item during server rendering, where no light-DOM query exists. */
  private serverAccordion: ServerAccordionOwner | null = null;
  private serverTabbable = true;

  /** True once a collapse has finished, so closed content sits behind `hidden="until-found"`. */
  @state() private settledClosed = true;

  constructor() {
    super();
    registerAccordionItemStateController(this, (expanded, announce, preflight) =>
      this.transitionTo(expanded, 'programmatic', preflight ?? (() => true), announce)
    );
  }

  /** Text shown in the trigger. Rich content belongs in the `label` slot. Removing the attribute
   *  restores the empty default. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /**
   * Whether the panel is expanded. Assigning it uses the owning accordion's cancelable lifecycle.
   * @default false
   */
  @property({ type: Boolean, reflect: true })
  get expanded(): boolean {
    return this._expanded;
  }
  set expanded(next: boolean) {
    const normalized = Boolean(next);
    if (normalized === this._expanded) return;
    if (!this.hasUpdated) {
      this.applyExpandedState(normalized);
      // Nothing has rendered to animate out of, so a pre-render collapse is already settled.
      if (!normalized) this.settledClosed = true;
      return;
    }
    void this.transitionTo(normalized, 'programmatic');
  }

  /** Disables the item so it cannot be toggled. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Heading level from 1–6, or `none`; every other value uses h3, and removing the attribute
   *  restores `'3'`. */
  @property({ attribute: 'heading-level', reflect: true, converter: declaredDefaultConverter('3') })
  headingLevel: LyraAccordionHeadingLevel = '3';

  /** Whether the icon appears before or after the label. An unsupported value, or removing the
   *  attribute, normalizes to `'end'`.
   *  @default 'end' */
  @property({ attribute: 'icon-placement', reflect: true, converter: ACCORDION_ITEM_ICON_PLACEMENT })
  get iconPlacement(): LyraAccordionIconPlacement {
    return this._iconPlacement;
  }
  set iconPlacement(next: LyraAccordionIconPlacement) {
    const value = ACCORDION_ITEM_ICON_PLACEMENT.normalizeReflected(this, 'icon-placement', next);
    const old = this._iconPlacement;
    if (value === old) return;
    this._iconPlacement = value;
    this.requestUpdate('iconPlacement', old);
  }
  private _iconPlacement: LyraAccordionIconPlacement = 'end';

  /** Visual treatment inherited non-destructively from the owning accordion. */
  @property({ reflect: true, converter: ACCORDION_APPEARANCE })
  appearance: LyraAccordionAppearance = 'outlined';

  /** Space-separated ids that describe the item; forwarded to the inner trigger button instead of the host. */
  @property({ attribute: 'aria-describedby' }) private hostDescribedBy: string | null = null;

  /** @internal Roving-tabindex state controlled by the owning accordion; ignored without one. */
  @property({ attribute: false }) isTabbable = true;

  override disconnectedCallback(): void {
    this.disclosureMotion.cancelIfDetached();
    this.settledClosed = !this._expanded;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.disclosureMotion.cancel();
    this.hostDescription?.adopted();
  }

  private syncHostDescription(): void {
    if (this.hostDescribedBy === null) {
      if (!this.hostDescription) return;
      this.hostDescription.hostDisconnected();
      this.removeController(this.hostDescription);
      this.hostDescription = undefined;
      return;
    }
    this.hostDescription ??= new HostDescriptionController(this, () => this.button);
  }

  private normalizingAppearance = false;

  override attributeChangedCallback(
    name: string,
    old: string | null,
    value: string | null,
  ): void {
    super.attributeChangedCallback(name, old, value);
    if (name === 'appearance' && value !== null && !this.normalizingAppearance) {
      this.normalizingAppearance = true;
      try {
        ACCORDION_APPEARANCE.normalizeReflected(this, 'appearance', value);
      } finally {
        this.normalizingAppearance = false;
      }
    }
  }

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (this.normalizingAppearance) return;
    if (args[0] === 'appearance') {
      this.normalizingAppearance = true;
      let normalized: LyraAccordionAppearance;
      try {
        normalized = ACCORDION_APPEARANCE.normalizeReflected(this, 'appearance', this.appearance);
        if (normalized !== this.appearance) this.appearance = normalized;
      } finally {
        this.normalizingAppearance = false;
      }
      if (args[1] === normalized) return;
    }
    super.requestUpdate(...args);
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (typeof Node === 'undefined') {
      const owner = serverSlotOwner(this, tag('accordion')) as ServerAccordionOwner | null;
      this.serverAccordion = owner;
      if (owner) {
        let tracker = serverAccordionRoving.get(owner);
        if (!tracker) {
          tracker = { assigned: new WeakMap(), hasTabStop: false };
          serverAccordionRoving.set(owner, tracker);
        }
        let tabbable = tracker.assigned.get(this);
        if (tabbable === undefined) {
          const navigable =
            !this.disabled &&
            !this.hasAttribute('hidden') &&
            !this.hasAttribute('inert') &&
            this.getAttribute('aria-hidden') !== 'true' &&
            this.getAttribute('aria-disabled') !== 'true';
          tabbable = navigable && !tracker.hasTabStop;
          if (tabbable) tracker.hasTabStop = true;
          tracker.assigned.set(this, tabbable);
        }
        this.serverTabbable = tabbable;
      } else {
        this.serverTabbable = true;
      }
    }
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    // Not gated on `changed`: an engine may deliver the attribute callback for an element-reference
    // write while the first update is already rendering, and Lit drops that change record.
    this.syncHostDescription();
    if (changed.has('disabled')) notifyAccordionItemStateChanged(this);
  }

  private applyExpandedState(next: boolean): void {
    const old = this._expanded;
    const panel = this.renderRoot?.querySelector('#panel');
    if (next) this.settledClosed = false;
    else if (panel) repairComposedFocus(panel, this.button);
    this._expanded = next;
    this.requestUpdate('expanded', old);
  }

  private syncExpandedAttribute(): void {
    this.toggleAttribute('expanded', this._expanded);
  }

  private transitionTo(
    expanded: boolean,
    source: AccordionItemTransitionSource,
    ownerPreflight?: () => boolean,
    announceOwner = true
  ): Promise<void> {
    return this.transitionGate.request(expanded, async () => {
      if (expanded === this._expanded) return;
      const parent = this.parentNode;
      const accepted = ownerPreflight
        ? ownerPreflight()
        : !this.disabled && requestAccordionItemTransition(this, expanded, source) !== false && !this.disabled;
      if (!accepted || this.parentNode !== parent) {
        this.syncExpandedAttribute();
        return;
      }

      this.applyExpandedState(expanded);
      if (!(await this.disclosureMotion.settle())) return;
      // The item's own settled state holds even when it was detached or moved meanwhile; only
      // the owner notification is scoped to the parent that accepted the transition.
      this.settledClosed = !this._expanded;
      if (!this.isConnected || this.parentNode !== parent) return;
      if (announceOwner) notifyAccordionItemTransitionSettled(this, expanded);
    });
  }

  /** Expands the accordion item with animation. Disabled or expanded items are unchanged. */
  expand(): Promise<void> {
    return this.transitionTo(true, 'programmatic');
  }

  /** Collapses the accordion item with animation. Disabled or collapsed items are unchanged. */
  collapse(): Promise<void> {
    return this.transitionTo(false, 'programmatic');
  }

  /** Toggles the accordion item's expanded state. */
  toggle(): Promise<void> {
    return this.transitionTo(!this.expanded, 'programmatic');
  }

  /** Focus the internal trigger. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.button?.focus(options);
  }

  /** Remove focus from the internal trigger. */
  override blur(): void {
    this.button?.blur();
  }

  /** Activate the internal trigger. */
  override click(): void {
    const trigger = this.button;
    if (trigger) trigger.click();
    else super.click();
  }

  private get button(): HTMLButtonElement | null {
    return this.renderRoot?.querySelector<HTMLButtonElement>('[part~="button"]') ?? null;
  }

  private onTrigger = (): void => {
    if (this.disabled) return;
    void this.transitionTo(!this.expanded, 'user');
  };

  private heading(level: LyraResolvedHeadingLevel, button: TemplateResult): TemplateResult {
    switch (level) {
      case '1':
        return html`<h1 part="heading">${button}</h1>`;
      case '2':
        return html`<h2 part="heading">${button}</h2>`;
      case '4':
        return html`<h4 part="heading">${button}</h4>`;
      case '5':
        return html`<h5 part="heading">${button}</h5>`;
      case '6':
        return html`<h6 part="heading">${button}</h6>`;
      default:
        return html`<h3 part="heading">${button}</h3>`;
    }
  }

  /** Find-in-page matched closed content: open through the owner's request; a veto re-arms findability. */
  private onBeforeMatch = (event: Event): void => {
    const clip = event.currentTarget as HTMLElement;
    void this.transitionTo(true, 'user');
    queueMicrotask(() => {
      if (!this._expanded && this.settledClosed) clip.setAttribute('hidden', 'until-found');
    });
  };

  private get effectiveAppearance(): LyraAccordionAppearance {
    return ACCORDION_APPEARANCE.normalize(
      accordionItemOwnerContext(this)?.appearance ?? this.serverAccordion?.appearance ?? this.appearance
    );
  }

  private get effectiveHeadingLevel(): LyraAccordionHeadingLevel {
    return accordionItemOwnerContext(this)?.headingLevel ?? this.serverAccordion?.headingLevel ?? this.headingLevel;
  }

  private get effectiveIconPlacement(): LyraAccordionIconPlacement {
    return ACCORDION_ITEM_ICON_PLACEMENT.normalize(
      accordionItemOwnerContext(this)?.iconPlacement ?? this.serverAccordion?.iconPlacement ?? this.iconPlacement
    );
  }

  override render(): TemplateResult {
    const servedRoot = this.hydratingRender ? this.renderRoot.querySelector('[part="accordion-item"]') : null;
    const servedButton = servedRoot ? servedRoot.querySelector('[part~="button"]') : null;
    const state = <T>(value: T): T | typeof noChange => (servedButton ? noChange : value);
    const authoredLabel = normalizeLabel(this.label);
    const fallbackLabel = authoredLabel ?? this.localize('details');
    const hostLabel = hostAriaLabel(this);
    const hasResolvedLabel = this.slots.hasResolved('label');
    const showLabelSlot = this.slots.has('label');
    const showFallbackLabel = !hasResolvedLabel && (authoredLabel !== null || !showLabelSlot);
    const liveLevel = resolveHeadingLevel(this.effectiveHeadingLevel);
    const renderedLevel = servedRoot ? servedHeadingLevel(servedRoot.querySelector('[part="heading"]')) : liveLevel;
    const liveAppearance = this.effectiveAppearance;
    const liveIconPlacement = this.effectiveIconPlacement;
    const owned = Boolean(accordionItemOwnerContext(this) || this.serverAccordion);
    const tabbable = this.serverAccordion ? this.serverTabbable : this.isTabbable;
    const liveTabIndex = this.disabled || (!tabbable && owned) ? '-1' : '0';
    if (
      servedRoot &&
      servedButton &&
      (renderedLevel !== liveLevel ||
        servedRoot.getAttribute('data-appearance') !== liveAppearance ||
        servedRoot.getAttribute('data-icon-placement') !== liveIconPlacement ||
        servedButton.getAttribute('tabindex') !== liveTabIndex)
    ) {
      this.updateBrowserDerivedState(() => this.requestUpdate());
    }
    const button = html`<button
      id="trigger"
      part="button"
      type="button"
      aria-label=${hostLabel ?? nothing}
      aria-labelledby=${hostLabel === null && hasResolvedLabel ? 'label' : nothing}
      aria-expanded=${this.expanded ? 'true' : 'false'}
      aria-controls="panel"
      aria-disabled=${this.disabled ? 'true' : 'false'}
      tabindex=${state(liveTabIndex)}
      ?disabled=${this.disabled}
      @click=${this.onTrigger}
    ><span part="label"
        ><span
          id="label"
          aria-hidden=${hasResolvedLabel ? 'true' : nothing}
          ?inert=${hasResolvedLabel}
          ?hidden=${!showLabelSlot}
          ><slot name="label"></slot
        ></span
        >${showFallbackLabel ? fallbackLabel : ''}</span
      >${renderInertPresentation(
        html`<slot name="icon"><span class="default-icon"></span></slot>`,
        { part: 'icon' }
      )}</button>`;

    // Bound flush: an inherited preserving `white-space` would otherwise render the template's own
    // line breaks inside the wrapper and the trigger label.
    return html`<div
      part="accordion-item"
      data-appearance=${state(liveAppearance)}
      data-icon-placement=${state(liveIconPlacement)}
    >${renderedLevel ? this.heading(renderedLevel, button) : button}<div
        id="panel"
        part="panel"
        role="region"
        aria-labelledby="trigger"
        aria-hidden=${this.expanded ? 'false' : 'true'}
        ?inert=${!this.expanded && !this.settledClosed}
      ><div
          class="panel-clip"
          hidden=${this.settledClosed ? 'until-found' : nothing}
          @beforematch=${this.onBeforeMatch}
        ><slot part="content"></slot></div
      ></div
    ></div>`;
  }
}
declare global {
  interface HTMLElementTagNameMap {
    'lr-accordion-item': LyraAccordionItem;
  }
}
