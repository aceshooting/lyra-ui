import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { attributeOf } from '../../../internal/safe-dom-read.js';
import { property, state } from 'lit/decorators.js';
import {
  AnnouncementSinkController,
  type AnnouncementPoliteness,
} from '../../../internal/announcer.js';
import { composedParentElement } from '../../../internal/active-element.js';
import { closeIcon } from '../../../internal/icons.js';
import { isAccessibilityVisible } from '../../../internal/accessibility-exposure.js';
import { isDefaultLabelNode } from '../../../internal/default-label-forwarding.js';
import { fastPlainAnnouncementText, SlottedAnnouncementController } from '../../../internal/announcement-text.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  repairComposedFocus,
} from '../../../internal/focus-navigation.js';
import { nearestExternalFocusTarget } from '../../../internal/focus-traversal.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import {
  resolveHeadingLevel,
  type LyraHeadingLevel,
} from '../../../internal/heading-level.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { slotHoldsHeading, SlottedRoleObserver } from '../../../internal/heading-semantics.js';
import type {
  LyraAppearance,
  LyraSize,
  LyraVariant,
} from '../../../internal/variants.js';
import {
  contextualSizes,
  contextualVariants,
} from '../../../internal/contextual-vocabulary.styles.js';
import { effectiveSemanticVariant, semanticVariantConverter, type SemanticVariant } from '../../../internal/semantic-variant.js';
import { styles } from './callout.styles.js';
import {
  literalSetConverter,
  optionalLiteralSetConverter,
  presenceTrueDefaultBooleanConverter as trueDefaultBooleanConverter,
  declaredDefaultConverter,
} from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_calloutAnnouncementWithContext } from '../../../internal/default-strings/overlays.generated.js';
import { LYRA_DEFAULT_close } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** The library's one semantic-tone vocabulary. */
export type CalloutVariant = SemanticVariant;
/** The library's shared fill/border treatment vocabulary. */
export type CalloutAppearance = LyraAppearance;
/** The library's one size ladder, in either spelling. */
export type CalloutSize = LyraSize;
/** A dismissal requested by the callout close button. */
export interface LyraCalloutCloseDetail {
  reason: 'close-button';
}

export interface LyraCalloutEventMap {
  'lr-close-request': CustomEvent<LyraCalloutCloseDetail>;
  'lr-close': CustomEvent<LyraCalloutCloseDetail>;
}

const CALLOUT_VARIANT = semanticVariantConverter('brand');
const CALLOUT_SIZE = literalSetConverter<CalloutSize>(
  ['2xs', 'xs', 's', 'm', 'l', 'xl', 'small', 'medium', 'large'],
  'm'
);
const CALLOUT_HEADING_LEVEL = literalSetConverter<LyraHeadingLevel>(
  ['1', '2', '3', '4', '5', '6', 'none'],
  '3'
);
const CALLOUT_APPEARANCE = optionalLiteralSetConverter<CalloutAppearance>([
  'accent',
  'filled',
  'outlined',
  'filled-outlined',
  'plain',
]);
/** Host attributes whose change can alter the announced accessible text. */
const ANNOUNCEMENT_HOST_ATTRIBUTES = new Set(['aria-hidden', 'aria-label', 'class', 'hidden', 'inert', 'style']);

/**
 * `<lr-callout>` — an inline message surface for status, warning, and error content.
 * Set `inline` for lightweight reactive status/error text: it removes the panel chrome while
 * preserving the accessible content, optional leading icon, and close action.
 * Initial content is not announced as a new live update unless `announce` opts in; with it set,
 * the content present when the callout first mounts is announced once, at the same urgency the
 * later-update path derives from `variant`, and reconnection or adoption stages that content
 * again instead of replaying the announcement. A host `role="status"`/`role="alert"` hand-added as a workaround should be removed once `announce` is set: leaving both in
 * place announces the same initial text twice, once through the native role and once through the
 * shared sink. Once the first render and slot
 * distribution settle, later content updates are appended to a shared light-DOM polite sink, or
 * an assertive one for `variant="danger"`. Announcements normalize accessible heading/message
 * text, excluding icon and close chrome plus subtree-pruned descendants. A visibility-hidden
 * wrapper omits its own text but may contain a descendant that restores visibility; updates while
 * the host or a composed ancestor is hidden stay silent. A nested forwarding slot contributes its
 * flattened assigned text rather than fallback content, and later assignment or assigned-content
 * mutations are observed. A nonempty host `aria-label` prefixes the visible update as
 * context instead of replacing it; the complete order and punctuation come from the localized
 * `calloutAnnouncementWithContext` message. An explicitly empty host label still leaves visible
 * text live. Property and rich-slot headings default to semantic level 3; set `heading-level`
 * from `1`–`6` to fit the surrounding outline, or `none` for visual-only heading text. A heading
 * element slotted into `heading` (`h1`–`h6` or `role="heading"`) keeps its own level instead: the
 * wrapper then drops its role and `aria-level`, re-checked whenever the slot's content changes.
 *
 * @customElement lr-callout
 * @slot - Message content.
 * @slot heading - Optional rich heading content; its wrapper owns the configured heading level,
 *   unless the slot holds its own heading element (`h1`–`h6` or `role="heading"`).
 * @slot icon - Optional icon.
 * @slot actions - Optional actions (for example a Retry or Clear `<lr-button>`), laid out at the
 *   inline end of the message when the callout is wide and wrapping below it when narrow, with no
 *   container query: the message keeps `--lr-callout-actions-message-min-size` before they wrap.
 *   A one-line message and the icon centre on the actions, with or without a close control.
 * @event lr-close-request - Cancelable proposal before hiding; detail is `{ reason: 'close-button' }`.
 * @event lr-close - Non-cancelable notification after hiding; detail is `{ reason: 'close-button' }`.
 *   The name is not dialog-scoped: a callout nested inside `<lr-dialog>` has its `lr-close`
 *   observed by any listener bound on the dialog too, since library events bubble and are
 *   composed. See `<lr-dialog>`'s own `lr-close` docs for the full list of emitters and the
 *   `event.target !== event.currentTarget` guard.
 * @attr inline - Uses the lightweight inline treatment without border, background, or panel padding.
 * @csspart base - The visible grid wrapper inside the host-owned callout surface.
 * @csspart icon - The icon wrapper.
 * @csspart content - The message content.
 * @csspart heading - The heading wrapper (`role="heading"` at the configured level unless opted
 *   out or the `heading` slot holds its own heading element).
 * @csspart message - The message content wrapper.
 * @csspart body - The flex-wrap row holding the content and the actions.
 * @csspart actions - The actions wrapper (hidden while the `actions` slot is empty).
 * @csspart close-button - The close button, sized to the shared minimum tappable size
 *   (`--lr-icon-button-size`) in both the default panel and the compact `inline` variant. This
 *   is a composed `<lr-icon-button>` host, not a native `<button>`: it still owns the
 *   grid placement, but the painted surface moved one shadow boundary deeper -- style it through
 *   `close-button-control` or the `--lr-icon-button-*` tokens. To resize it, set
 *   `--lr-icon-button-size-scope` (or the application-wide `--lr-theme-icon-button-size`) on this
 *   element or an ancestor -- NOT `--lr-icon-button-size` itself, which every `LyraElement`
 *   re-declares on its own `:host` and so never reaches this composed child.
 * @csspart close-button-control - The composed `<lr-icon-button>`'s own native control, forwarded
 *   because the painted surface (background, radius, hover/press fill, focus ring and hit-area
 *   floor) now sits one shadow boundary deeper than `close-button`.
 * @csspart close-icon - The close button's visible "×" icon, independent of the control's hit
 *   target size -- shrinks in the `inline` variant while the hit target stays full-size.
 * @cssprop [--lr-callout-bg=var(--lr-color-fill-quiet,var(--lr-color-brand-fill-quiet))] -
 *   The host surface's background: an inherited semantic quiet fill, with brand as the standalone
 *   fallback.
 * @cssprop [--lr-callout-border-color=var(--lr-color-fill-loud,var(--lr-color-brand-fill-loud))] - The
 *   host surface's border color.
 * @cssprop [--lr-callout-color=var(--lr-color-fill-loud,var(--lr-color-brand-fill-loud))] - The
 *   host surface's text color.
 * @cssprop [--lr-callout-close-hover-bg=color-mix(in oklab,transparent,var(--lr-color-mix-partner) var(--lr-color-mix-hover))] -
 *   Close-button hover fill. The default translucent fill lets the panel's variant show through.
 * @cssprop [--lr-callout-font-size=var(--lr-form-control-font-size,var(--lr-font-size-m))] - The callout's text size.
 *   Its private default follows the library's shared size ladder; an inherited or direct public
 *   value remains authoritative.
 * @cssprop [--lr-callout-padding=var(--lr-form-control-padding-inline,var(--lr-space-m))] - Padding of the panel, on
 *   both axes. Its private default follows the shared ladder's inline-padding knob: a panel's
 *   block rhythm is generous like a control's inline padding, not tight like its block padding
 *   (which exists to fit text inside a fixed control height). This hook applies to the panel
 *   treatment; `inline` intentionally forces host padding to zero.
 * @cssprop [--lr-callout-gap=var(--lr-space-s)] - Space between the icon, the content, and the
 *   close action. Deliberately does not vary by `size`: it separates three adjacent boxes rather
 *   than setting the panel's density, and shrinking it at the small tiers only crowds them.
 * @cssprop [--lr-callout-align=flex-start] - `align-items` of the row of icon, content and close action.
 * @cssprop [--lr-callout-actions-gap=var(--lr-space-s)] - Space between the actions, and between the
 *   message and the actions when they wrap below it.
 * @cssprop [--lr-callout-actions-message-min-size=14rem] - Width the message keeps beside the
 *   actions before they wrap below it.
 * @status stable
 * @since 4.0.0
 */
export class LyraCallout extends LyraElement<LyraCalloutEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    calloutAnnouncementWithContext: LYRA_DEFAULT_calloutAnnouncementWithContext,
    close: LYRA_DEFAULT_close,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [
    LyraElement.styles,
    contextualVariants,
    contextualSizes,
    styles,
  ];

  private _variant: CalloutVariant = 'brand';

  /** Semantic palette. The property defaults to `brand` without forcing an attribute, allowing an
   *  unset nested callout to inherit its containing semantic context. Explicitly assigning
   *  `brand` reflects it, making the standalone default an intentional local override. Unsupported
   *  values normalize to `brand`. An explicit `neutral` paints its text in `--lr-color-text`, its
   *  border in `--lr-color-neutral-border-normal` and its `accent` solid in the neutral row's normal
   *  fill, never the neutral loud tier, which follows the brand in the default look. */
  @property({ reflect: true, useDefault: true, converter: CALLOUT_VARIANT })
  get variant(): CalloutVariant {
    return this._variant;
  }
  set variant(next: CalloutVariant) {
    // `primary` is an alias: the callout stores and reflects the canonical `brand`.
    const normalized = CALLOUT_VARIANT.normalizeReflected(
      this,
      'variant',
      next === 'primary' ? 'brand' : next
    );
    const old = this._variant;
    if (old === normalized) return;
    this._variant = normalized;
    this.requestUpdate('variant', old);
  }

  /** How much of the active `variant` palette is spent on fill, border, and text. Unset preserves
   *  the established callout treatment; every explicit Web Awesome appearance is reflected and
   *  unsupported values normalize back to the omitted state. */
  @property({ reflect: true, converter: CALLOUT_APPEARANCE })
  appearance?: CalloutAppearance;

  /** Visual density, on the library's shared ladder. The `m` property default is not reflected,
   *  so an unset nested callout inherits its containing size context. Both Web Awesome spellings
   *  are accepted (`s`/`small`, `m`/`medium`, `l`/`large`); unsupported values normalize to `m`. */
  @property({ reflect: true, useDefault: true, converter: CALLOUT_SIZE })
  size: CalloutSize = 'm';

  /** Visible heading text, rendered ahead of the `heading` slot content. */
  @property({ converter: declaredDefaultConverter('') }) heading = '';

  /** Semantic level of the visible property/slotted heading. Use `none` for visual-only text;
   *  invalid attributes and untyped writes normalize to reflected level 3. */
  @property({
    attribute: 'heading-level',
    reflect: true,
    converter: CALLOUT_HEADING_LEVEL,
  })
  headingLevel: LyraHeadingLevel = '3';
  /** Shows a close button that sets `open` to `false`. Reflects to the `closable` attribute. */
  @property({ type: Boolean, reflect: true }) closable = false;
  /** Uses the lightweight inline treatment without border, background or panel padding. Reflects to the `inline` attribute. */
  @property({ type: Boolean, reflect: true }) inline = false;

  /** Opts this callout into announcing the content it already carries when it first mounts,
   *  through the same shared light-DOM sink and the same `variant`-derived urgency the
   *  later-update path uses. Leave unset for a callout that is part of the page a user is
   *  arriving on: its text is read in document order and repeating it is noise. This is read once,
   *  when the callout first mounts -- a later reconnection or adoption stages the existing content
   *  again rather than replaying it, and later content updates are announced either way. Remove any hand-added host `role="status"`/`role="alert"` once it is set -- otherwise the initial text is announced twice, through the native role and again
   *  through the shared sink. */
  @property({ type: Boolean, reflect: true }) announce = false;

  /** Whether the callout is shown. Defaults to `true`; `false` hides it. Reflects to the `open` attribute. */
  @property({
    type: Boolean,
    reflect: true,
    converter: trueDefaultBooleanConverter,
  })
  open = true;
  /** The host `aria-label`: names the grouped panel and prefixes announced updates, winning by
   *  presence. */
  @property({ attribute: 'aria-label' }) private hostAriaLabel: string | null = null;
  private readonly slotPresence = new SlotPresenceController(this, { namedOnly: true });
  /** Set by the first arming, whether or not that mount announced: the opt-in is read once. */
  private initialMountSettled = false;
  private announcementGeneration = 0;
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite', 'assertive'] });
  private readonly contentAnnouncements = new SlottedAnnouncementController(this, {
    feeds: node => this.isAnnouncementSlotNode(node),
    isRelevantMutation: record => this.isAnnouncementMutation(record),
    text: controller => this.announcementText(controller),
    seedText: controller => this.announce
      ? this.announcementText(controller)
      : this.seedAnnouncementText(controller),
    announce: text => this.queueAnnouncement(text),
    canAnnounce: () => this.open && this.ownerDocument.defaultView !== null,
    waitForFrame: true,
    armed: controller => {
      if (this.initialMountSettled) return;
      this.initialMountSettled = true;
      if (this.announce && this.open) controller.announceCurrent(true);
    },
  });

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === 'open' && !this.open) this.announcementGeneration += 1;
    super.requestUpdate(...args);
  }

  override disconnectedCallback(): void {
    this.announcementGeneration += 1;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    this.announcementGeneration += 1;
    super.adoptedCallback();
  }

  private announcementPoliteness(): AnnouncementPoliteness {
    return this.effectiveContextualVariant === 'danger' ? 'assertive' : 'polite';
  }

  private queueAnnouncement(text: string): void {
    const generation = ++this.announcementGeneration;
    if (!text) return;
    const politeness = this.announcementPoliteness();
    const heading = this.normalizedText(this.heading);
    const hostAriaLabel = this.normalizedText(this.hostAriaLabel);
    const sameContext = (): boolean =>
      this.normalizedText(this.heading) === heading &&
      this.normalizedText(this.hostAriaLabel) === hostAriaLabel;
    const live = (): boolean =>
      generation === this.announcementGeneration &&
      this.open &&
      this.isConnected;
    const stillMatches = (): boolean =>
      live() && (sameContext() || this.announcementText(this.contentAnnouncements) === text);
    this.announcements.announceBatched(
      text,
      politeness,
      (accepted) => {
        if (accepted || generation !== this.announcementGeneration) return;
        if (stillMatches() && this.announcementPoliteness() !== politeness) {
          this.queueAnnouncement(text);
        } else if (!this.open || !this.isConnected || !sameContext()) {
          this.contentAnnouncements.forgetLastText(text);
        }
      },
      () => {
        this.contentAnnouncements.flushPending();
        return stillMatches() && this.announcementPoliteness() === politeness;
      },
    );
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (!this.contentAnnouncements.armed || !this.open) return;
    if (
      changed.has('open') ||
      changed.has('heading') ||
      changed.has('hostAriaLabel')
    ) {
      this.contentAnnouncements.announceCurrent(changed.has('open'));
      this.contentAnnouncements.observe();
    }
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('open') && !this.open) {
      const repair = captureComposedFocusRepair(this, () => nearestExternalFocusTarget(this));
      if (repair) applyComposedFocusRepair(repair);
    } else if (changed.has('closable') && !this.closable) {
      // The close control is about to be hidden; hand its focus to the nearest remaining target.
      const closeButton = (this.renderRoot as ParentNode | undefined)?.querySelector<HTMLElement>('[part="close-button"]');
      if (closeButton) repairComposedFocus(closeButton, () => [nearestExternalFocusTarget(closeButton)]);
    }
    if (this.open) this.updateBrowserDerivedState(this.syncSlottedHeadingSemantics);
  }

  private isAnnouncementMutation(record: MutationRecord): boolean {
    if (record.target === this) {
      return (
        record.type === 'childList' ||
        (record.type === 'attributes' && ANNOUNCEMENT_HOST_ATTRIBUTES.has(record.attributeName ?? ''))
      );
    }
    const top = this.contentAnnouncements.topLevel(record.target);
    if (!top) return false;
    if (
      record.type === 'attributes' &&
      record.attributeName === 'slot' &&
      record.target === top
    ) {
      return true;
    }
    return this.isAnnouncementSlotNode(top);
  }

  private isAnnouncementSlotNode(node: Node): boolean {
    return isDefaultLabelNode(node) || attributeOf(node, 'slot') === 'heading';
  }

  private normalizedText(value: string | null | undefined): string {
    return (value ?? '').replace(/\s+/g, ' ').trim();
  }

  private resolvedAccessibleLabel(): string {
    const hostLabel = this.hostAriaLabel;
    return this.normalizedText(hostLabel);
  }

  /** Baseline text for a silent mount (`announce === false`): avoids plain-text
   *  `getComputedStyle()` walks while still entering complex/custom nodes to discover shadow roots
   *  and pending element upgrades. A hidden callout starts from an empty baseline, so revealing it
   *  is announced. */
  private seedAnnouncementText(controller: SlottedAnnouncementController): string {
    controller.resetRoots();
    if (!isAccessibilityVisible(this)) return '';
    // Any element can be hidden by a rule of the page, which only the full walk sees.
    const collectSeed = (nodes: Node[]): string =>
      (nodes.some((node) => node.nodeType === 1) ? undefined : fastPlainAnnouncementText(nodes)) ?? controller.collect(nodes);
    const context = this.normalizedText(this.hostAriaLabel);
    const heading = [
      this.heading,
      ...Array.from(this.childNodes)
        .filter(
          (node) =>
            node.nodeType === 1 &&
            attributeOf(node, 'slot') === 'heading'
        )
        .map((node) => collectSeed([node])),
    ];
    const message = collectSeed(Array.from(this.childNodes).filter(isDefaultLabelNode));
    const content = this.normalizedText([...heading, message].join(' '));
    if (!context || context === content) return content;
    return content
      ? this.localize('calloutAnnouncementWithContext', undefined, {
          context,
          content,
        })
      : context;
  }

  private announcementText(controller: SlottedAnnouncementController): string {
    controller.resetRoots();
    if (!isAccessibilityVisible(this)) return '';
    const hostLabel = this.hostAriaLabel;
    const context = this.normalizedText(hostLabel);
    const heading = [
      this.heading,
      ...Array.from(this.childNodes)
        .filter(
          (node) =>
            node.nodeType === 1 &&
            attributeOf(node, 'slot') === 'heading'
        )
        .map((node) => controller.collect(node)),
    ];
    const message = controller.collect(Array.from(this.childNodes).filter(isDefaultLabelNode));
    const content = this.normalizedText([...heading, message].join(' '));
    if (!context || context === content) return content;
    return content
      ? this.localize('calloutAnnouncementWithContext', undefined, {
          context,
          content,
        })
      : context;
  }

  /** Resolve the same contextual tone that the inherited CSS vocabulary paints. An explicit local
   * attribute wins; otherwise the nearest composed semantic ancestor wins, with brand as the
   * standalone fallback. This remains live across moves, adoption, and reconnects. */
  private get effectiveContextualVariant(): LyraVariant {
    if (this.hasAttribute('variant') || this._variant !== 'brand') return effectiveSemanticVariant(this.variant);
    let ancestor = composedParentElement(this);
    while (ancestor) {
      const candidate = ancestor.getAttribute('variant');
      if (candidate && CALLOUT_VARIANT.normalize(candidate) === candidate) return effectiveSemanticVariant(candidate);
      ancestor = composedParentElement(ancestor);
    }
    return 'brand';
  }
  private close = (): void => {
    if (!this.open || !this.closable || !this.isConnected) return;
    const repair = captureComposedFocusRepair(this, () => nearestExternalFocusTarget(this));
    const event = this.emit('lr-close-request', { reason: 'close-button' }, { cancelable: true });
    if (!event.defaultPrevented && this.isConnected && this.open && this.closable) {
      if (repair) applyComposedFocusRepair(repair);
      this.open = false;
      this.emit('lr-close', { reason: 'close-button' });
    }
  };
  /** Whether the heading slot holds its own heading element. Browser-derived: a server render
   *  sees no light DOM, so a hydrating first render keeps the wrapper semantics the server wrote
   *  and the corrective update drops them. */
  @state() private slottedHeadingSemantics = false;

  private readonly syncSlottedHeadingSemantics = (): void => {
    this.slottedHeadingSemantics = slotHoldsHeading(this, 'heading');
  };

  private readonly onHeadingSlotChange = (): void => {
    this.updateBrowserDerivedState(this.syncSlottedHeadingSemantics);
    this.headingRoles.sync();
  };

  private readonly headingRoles = new SlottedRoleObserver(this, 'heading', this.onHeadingSlotChange);

  override render(): TemplateResult {
    if (!this.open) return html``;
    const label = this.resolvedAccessibleLabel() || undefined;
    // A slotted heading element owns the semantics; wrapping it in a second heading would nest them.
    const headingLevel = this.slottedHeadingSemantics ? undefined : resolveHeadingLevel(this.headingLevel);
    return html`<div
      part="base"
      role=${label ? 'group' : nothing}
      aria-label=${label || nothing}
    >
      <span
        part="icon"
        aria-hidden="true"
        inert
        ?hidden=${!this.slotPresence.has('icon')}
        ><slot name="icon"></slot
      ></span>
      <div part="body">
        <div part="content">
          <div
            part="heading"
            role=${headingLevel ? 'heading' : nothing}
            aria-level=${headingLevel ?? nothing}
            ?hidden=${!this.heading && !this.slotPresence.has('heading')}
          >
            ${this.heading}<slot name="heading" @slotchange=${this.onHeadingSlotChange}></slot>
          </div>
          <div part="message"><slot></slot></div>
        </div>
        <div part="actions" ?hidden=${!this.slotPresence.has('actions')}><slot name="actions"></slot></div>
      </div>
      ${this.closable
        ? html`<lr-icon-button
            .strings=${this.strings}
            part="close-button"
            exportparts="button:close-button-control"
            aria-label=${this.localize('close')}
            @click=${this.close}
          >
            <span part="close-icon" aria-hidden="true" inert>${closeIcon()}</span>
          </lr-icon-button>`
        : nothing}
    </div>`;
  }
}
declare global {
  interface HTMLElementTagNameMap {
    'lr-callout': LyraCallout;
  }
}
