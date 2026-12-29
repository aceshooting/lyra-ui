import { declaredDefaultConverter } from '../../../internal/converters.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { renderInertPresentation } from '../../../internal/inert-presentation.js';
import { hasHeadingSemantics, slotHoldsHeading, SlottedRoleObserver, slottedElements } from '../../../internal/heading-semantics.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { composedAccessibilityText } from '../../../internal/accessibility-visibility.js';
import { isAccessibilityVisible } from '../../../internal/accessibility-exposure.js';
import { afterFrameOrHidden } from '../../../internal/owner-animation-frame.js';
import { fastPlainAnnouncementText } from '../../../internal/announcement-text.js';
import { AccessibleTextController } from '../../../internal/accessible-text-controller.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { headingLevelConverter, resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import {
  optionalSizeConverter,
  type LyraSize,
} from '../../../internal/variants.js';
import { styles } from './empty.styles.js';

const EMPTY_HEADING_LEVEL = headingLevelConverter('3');

/**
 * `<lr-empty>` — a generic empty/no-data state. First-party invention (no
 * Web Awesome equivalent); fills a gap common to dashboard-style apps.
 * Initial and reconnect content are not announced as new live updates unless `announce` opts in;
 * with it set, the heading/description present when the empty state first mounts is announced once
 * through the same polite sink, while reconnection and adoption still stage the existing content
 * instead of replaying it. Later meaningful heading
 * or description changes are appended to Lyra's shared light-DOM polite announcement sink;
 * decorative icon and action slots, hidden/inert content, and unchanged accessible text are not.
 * A visibility-hidden wrapper omits its own text but can contain a visible override descendant.
 * Nested forwarding slots contribute flattened assigned heading/description text rather than
 * fallback content; later assignment and assigned-content mutations are observed without making
 * initial distribution live. Updates while the host or a composed ancestor is not
 * rendered/accessibility-visible stay silent. A host `aria-label` names the host only and does not
 * replace visible heading/description text in the announcement sink. Property and rich-slot
 * headings default to semantic level 3; set `heading-level` from `1`–`6` to fit the surrounding
 * outline, or `none` for visual-only heading text. The heading wrapper is a neutral `<div>`: it
 * carries `role="heading"` at that level, and drops it for `none` or when the `heading` slot holds
 * its own heading element (`h1`–`h6` or `role="heading"`), so the slotted heading is never nested
 * inside another heading or a paragraph. `focusHeading()` moves focus to the rendered heading, for
 * a router or view swap that focuses the new screen's heading.
 *
 * Removing heading or description safely omits that text; explicit empty values remain empty and later values restore the corresponding content.
 *
 * @customElement lr-empty
 * @slot - Custom icon or illustration (defaults to none).
 * @slot heading - Rich heading content (overrides the `heading` attribute) inside the configured
 *   semantic heading wrapper.
 * @slot description - Rich description content (overrides the `description` attribute).
 * @slot actions - Buttons/links shown below the description.
 * @csspart base - The outer container.
 * @csspart icon - The wrapper around the default-slotted icon/illustration.
 * @csspart heading - The heading wrapper (`role="heading"` at the configured level unless opted out
 *   or the `heading` slot holds its own heading element). Programmatic focus from `focusHeading()`
 *   shows no outline on it.
 * @csspart description - The description paragraph.
 * @csspart actions - The wrapper around the `actions`-slotted content.
 * @cssprop [--lr-empty-padding=var(--lr-space-l)] - Padding used at the default density; accepts any
 * padding shorthand.
 * @cssprop [--lr-empty-gap=var(--lr-space-s)] - Gap between the icon, heading, and description at the
 * default density.
 * @cssprop [--lr-empty-icon-size=var(--lr-font-size-3xl)] - Font size of the icon/illustration
 * wrapper at the default density.
 * @cssprop [--lr-empty-icon-color=var(--lr-color-text-quiet)] - Color of the icon/illustration glyph.
 * @cssprop [--lr-empty-compact-icon-size=var(--lr-font-size-m)] - Font size of the
 * icon/illustration wrapper at the compact density (`size="s"` and below).
 * @cssprop --lr-empty-compact-align - Cross-axis and text alignment used at the compact density
 * (`size="s"` and below); set to `center` for dense but centered empty states.
 * @cssprop [--lr-empty-compact-padding=var(--lr-space-xs)] - Padding used at the compact density;
 * accepts any padding shorthand (e.g. `8px 2px`).
 * @cssprop [--lr-empty-compact-gap=var(--lr-space-2xs)] - Gap between the icon, title, and
 * description at the compact density.
 * @cssprop --lr-empty-compact-font-size - Heading font size used at the compact density. Unset by
 * default, so it falls back to `--lr-empty-heading-font-size` and then to the ordinary inherited
 * font size.
 * @cssprop --lr-empty-heading-font-size - Heading font size at every density. Unset by default (no
 * fallback), so the heading inherits its font size; `--lr-empty-compact-font-size` wins at the
 * compact density.
 * @cssprop [--lr-empty-heading-font-weight=var(--lr-font-weight-semibold)] - Heading font weight at
 * every density. Unset, the default density is semibold and the compact density (`size="s"` and
 * below) is `var(--lr-font-weight-normal)`.
 * @cssprop [--lr-empty-heading-color=var(--lr-color-text)] - Heading colour at every density.
 * @cssprop [--lr-empty-description-color=var(--lr-color-text-quiet)] - Description colour at every
 * density.
 * @cssprop [--lr-empty-description-font-size=var(--lr-font-size-md-sm)] - Description font size.
 * @cssprop [--lr-empty-description-line-height=inherit] - Description line height.
 * @cssprop [--lr-empty-description-max-inline-size=100%] - Maximum inline size of the description.
 * @status stable
 * @since 4.0.0
 */
export class LyraEmpty extends LyraElement {
  static override styles = [LyraElement.styles, styles];

  /** Short heading, e.g. "No results". */
  @property({ converter: declaredDefaultConverter('') }) heading = '';

  /** Semantic level of the visible property/slotted heading. Use `none` for visual-only text;
   *  invalid untyped values use level 3. */
  @property({ attribute: 'heading-level', reflect: true, converter: EMPTY_HEADING_LEVEL })
  headingLevel: LyraHeadingLevel = '3';

  /** Supporting copy, e.g. "Try a different search." */
  @property({ converter: declaredDefaultConverter('') }) description = '';

  /** Density on the library's one size ladder, in either spelling — `2xs`/`xs`/`s`/`m`/`l`/`xl`,
   *  or `small`/`medium`/`large`. `s` and the steps below it select the compact density, for use
   *  inside a constrained space (e.g. a widget body or table cell) rather than as a full-page
   *  state: left-aligned, tighter padding, and a lighter heading weight instead of the
   *  centered/spacious default. `m` and the steps above it keep the default density. Opt-in: with
   *  no size the empty state renders at the default density. Unsupported values normalize to the
   *  omitted state and remove the attribute. */
  @property({ reflect: true, converter: optionalSizeConverter }) size?: LyraSize;

  /** Opts this empty state into announcing the heading/description it already carries when it
   *  first mounts, through the same shared light-DOM polite sink later changes use. Leave unset
   *  for an empty state that is part of the page a user is arriving on: its text is read in
   *  document order and repeating it is noise. Set it where the empty state replaces a result set
   *  the user just asked for. This is read once, when the component first mounts -- a later
   *  reconnection or adoption stages the existing content again rather than replaying it, and
   *  later heading/description changes are announced either way. Remove any hand-added host `role="status"`/`role="alert"` once it is set --
   *  otherwise the initial text is announced twice, through the native role and again through the
   *  shared sink. */
  @property({ type: Boolean, reflect: true }) announce = false;

  // `[part='icon']:empty` never matches because the part always contains a
  // `<slot>` element (CSS `:empty` only ignores text/comment nodes). Track
  // real slot assignment in JS instead and key the CSS off these instead.
  private readonly slotPresence = new SlotPresenceController(this);
  private readonly contentText = new AccessibleTextController(
    this, ['heading', 'description'], () => this.announceCurrentContent(), [], false, false, false,
  );
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private announcementsArmed = false;
  private initialContentAnnounced = false;
  private announcementGeneration = 0;
  private lastAnnouncementText = '';
  private slottedHeadingSemantics = false;

  override connectedCallback(): void {
    super.connectedCallback();
    this.announcementsArmed = false;
    this.lastAnnouncementText = '';
    const generation = ++this.announcementGeneration;
    // A property written while detached can leave a Lit update pending until reconnection. Wait
    // for that update and seed it as the new baseline before treating later mutations as live.
    void this.updateComplete.then(() => {
      if (!this.isConnected || generation !== this.announcementGeneration) return;
      this.syncContentTextObserver();
      this.lastAnnouncementText = this.seedAnnouncementText();
      this.announcementsArmed = true;
      // Opted-in initial content goes through the one existing announcement path, so accessibility
      // visibility and slot-flattened text resolve exactly as they do for a later change. `force`
      // is required: the arming line above already recorded this exact text as the baseline, which
      // the deduplicating path would otherwise treat as a repeat.
      if (!this.initialContentAnnounced) {
        this.initialContentAnnounced = true;
        if (this.announce) this.announceCurrentContent(true);
      }
      // Reading the host's own visibility needs its style, so a silent mount does it after a paint.
      void afterFrameOrHidden(this.ownerDocument).then(() => {
        if (!this.isConnected || generation !== this.announcementGeneration) return;
        if (isAccessibilityVisible(this)) {
          // The seed cannot see what a rule of the page hides, so its later reveal needs this one.
          if (this.hasSlottedAnnouncementContent()) this.lastAnnouncementText = this.announcementText();
          return;
        }
        this.lastAnnouncementText = '';
        this.syncContentTextObserver(true);
      });
    });
  }

  override disconnectedCallback(): void {
    this.announcementGeneration += 1;
    this.announcementsArmed = false;
    this.lastAnnouncementText = '';
    this.contentText.setEnabled(false);
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.contentText.adopted();
    this.announcements.adopted();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('heading') || changed.has('description')) {
      this.announceCurrentContent();
    }
  }

  private hasSlottedAnnouncementContent(): boolean {
    const root = this.shadowRoot;
    if (!root) return false;
    const heading = root.querySelector<HTMLSlotElement>('slot[name="heading"]');
    if (heading && heading.assignedNodes().length > 0) return true;
    const description = root.querySelector<HTMLSlotElement>('slot[name="description"]');
    return Boolean(description && description.assignedNodes().length > 0);
  }

  /** Slotted content is observed for changes, a hidden host for its reveal. */
  private syncContentTextObserver(hidden = false): void {
    this.contentText.setEnabled(hidden || this.hasSlottedAnnouncementContent());
  }

  private slotContent(name: 'heading' | 'description', allowStyleFreeFastPath = false): { assigned: boolean; text: string } {
    const selector = `slot[name="${name}"]`;
    const slot = this.shadowRoot?.querySelector<HTMLSlotElement>(selector);
    const direct = slot?.assignedNodes() ?? [];
    if (direct.length === 0) return { assigned: false, text: '' };
    if (allowStyleFreeFastPath) {
      const fast = fastPlainAnnouncementText(direct);
      if (fast !== undefined) return { assigned: true, text: fast };
    }
    return {
      // Native slot fallback is suppressed by direct assignment, even when the assigned branch is
      // empty or accessibility-hidden. Keep that fact separate from the text extractor.
      assigned: true,
      // The wrapper's `hidden` lags the slot assignment by a render, so it must not gate the text.
      text: composedAccessibilityText(direct, {
        ancestorBoundary: slot ?? this,
        skipRootAncestorValidation: true,
        requireRendered: false,
      }),
    };
  }

  /** Baseline text for a silent mount (`announce === false`): skips ancestor computed-style walks
   *  and reads plain slotted content without forcing `getComputedStyle()`. */
  private seedAnnouncementText(): string {
    const headingSlot = this.slotContent('heading', true);
    const descriptionSlot = this.slotContent('description', true);
    return [
      headingSlot.assigned ? headingSlot.text : this.heading,
      descriptionSlot.assigned ? descriptionSlot.text : this.description,
    ].join(' ').replace(/\s+/g, ' ').trim();
  }

  private announcementText(): string {
    const headingSlot = this.slotContent('heading');
    const descriptionSlot = this.slotContent('description');
    return [
      headingSlot.assigned ? headingSlot.text : this.heading,
      descriptionSlot.assigned ? descriptionSlot.text : this.description,
    ].join(' ').replace(/\s+/g, ' ').trim();
  }

  private announceCurrentContent(force = false): void {
    if (!this.announcementsArmed || !this.isConnected) return;
    const visible = isAccessibilityVisible(this);
    this.syncContentTextObserver(!visible);
    const text = visible ? this.announcementText() : '';
    if (!force && text === this.lastAnnouncementText) return;
    this.lastAnnouncementText = text;
    if (text) this.announcements.announcePolite(text);
  }

  private readonly syncHeadingSemantics = (): void => {
    if (slotHoldsHeading(this, 'heading') !== this.slottedHeadingSemantics) this.requestUpdate();
  };
  private readonly headingRoles = new SlottedRoleObserver(this, 'heading', this.syncHeadingSemantics);

  private readonly onHeadingSlotChange = (): void => {
    this.syncHeadingSemantics();
    this.headingRoles.sync();
    this.syncContentTextObserver();
    this.announceCurrentContent();
  };

  private readonly onDescriptionSlotChange = (): void => {
    this.syncContentTextObserver();
    this.announceCurrentContent();
  };

  /**
   * Moves focus to the rendered heading, for an app that focuses a new view's main heading after
   * replacing a screen. A slotted heading element (`h1`–`h6` or `role="heading"`) receives focus
   * itself; it gains `tabindex="-1"` only when it carries no `tabindex` and is not natively
   * focusable. Otherwise the shadow heading wrapper (`part="heading"`) is focused, gaining a kept
   * `tabindex="-1"` on the first call -- it never joins sequential Tab navigation, and its
   * programmatic focus paints no outline. Returns `false`, moving no focus, when no heading is
   * rendered or focus could not land (for example under an `inert` ancestor).
   * @param options - Forwarded to `HTMLElement.focus()`, e.g. `{ preventScroll: true }`.
   */
  focusHeading(options?: FocusOptions): boolean {
    const wrapper = this.shadowRoot?.querySelector<HTMLElement>('[part="heading"]');
    if (!wrapper || wrapper.hidden) return false;
    const slotted = slottedElements(this, 'heading').find(hasHeadingSemantics);
    // Realm-neutral: a heading created in another document is still an HTML element.
    if (isHtmlElement(slotted)) {
      if (!slotted.hasAttribute('tabindex') && slotted.tabIndex < 0) slotted.setAttribute('tabindex', '-1');
      slotted.focus(options);
      return slotted.matches(':focus');
    }
    if (!wrapper.hasAttribute('tabindex')) wrapper.setAttribute('tabindex', '-1');
    wrapper.focus(options);
    return shadowFocusTarget(this) === wrapper;
  }

  override render(): TemplateResult {
    const hasHeading = this.slotPresence.has('heading') || (this.heading ?? '').length > 0;
    const hasDescription = this.slotPresence.has('description') || (this.description ?? '').length > 0;
    this.slottedHeadingSemantics = slotHoldsHeading(this, 'heading');
    // A slotted heading element owns the semantics; wrapping it in a second heading would nest them.
    const headingLevel = this.slottedHeadingSemantics ? undefined : resolveHeadingLevel(this.headingLevel);
    // The text-bearing parts bind their slots flush, so an inherited white-space that preserves
    // breaks never renders the template's own indentation.
    return html`
      <div part="base">
        ${renderInertPresentation(html`<slot></slot>`, {
          part: 'icon',
          hidden: !this.slotPresence.has(),
        })}
        <div
          part="heading"
          role=${headingLevel ? 'heading' : nothing}
          aria-level=${headingLevel ?? nothing}
          ?hidden=${!hasHeading}
          ><slot name="heading" @slotchange=${this.onHeadingSlotChange}>${this.heading}</slot></div
        >
        <p part="description" ?hidden=${!hasDescription}
          ><slot name="description" @slotchange=${this.onDescriptionSlotChange}>${this.description}</slot></p
        >
        <div part="actions" ?hidden=${!this.slotPresence.has('actions')}
          ><slot name="actions"></slot></div
        >
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-empty': LyraEmpty;
  }
}
