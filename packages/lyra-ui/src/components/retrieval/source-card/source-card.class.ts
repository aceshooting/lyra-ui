import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import {
  frameConverter,
  requiredSizeConverter,
  type LyraFrame,
  type LyraSize,
} from '../../../internal/variants.js';
import { nextId } from '../../../internal/a11y.js';
import { boundedAccessibleContext, contextualActionName, normalizeLabel } from '../../../internal/accessible-name.js';
import { hasSlotContent } from '../../../internal/slot-content.js';
import { styles } from './source-card.styles.js';
import { bdi } from '../../../internal/bidi.js';
import { declaredDefaultConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_retrievalShowLessWithContext, LYRA_DEFAULT_retrievalShowMoreWithContext, LYRA_DEFAULT_sourcePageSuffix, LYRA_DEFAULT_untitledSource } from '../../../internal/default-strings/retrieval.generated.js';
import { LYRA_DEFAULT_showLess, LYRA_DEFAULT_showMore } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface SourceCardExpandDetail {
  sourceId: string;
  expanded: boolean;
}

export interface SourceCardOpenDetail {
  sourceId: string;
  href?: string;
}

export interface LyraSourceCardEventMap {
  'lr-toggle': CustomEvent<{ expanded: boolean; itemId: string }>;
  'lr-open': CustomEvent<SourceCardOpenDetail>;
}

class LyraSourceCardBase extends LyraElement<LyraSourceCardEventMap> {}

/**
 * `<lr-source-card>` — one citation/source entry, meant to be a direct
 * light-DOM child of `<lr-source-list>` (though it renders and functions
 * fine standalone). Shows a title/page heading, an always-visible `excerpt`
 * slot, and an optional `full` slot revealed behind its own independent
 * "Show more" toggle — unrelated to the parent `<lr-source-list>`'s own
 * expand/collapse, which only ever hides/shows the *set* of cards, never a
 * single card's own content.
 *
 * `source-id` is this card's stable identity, meant to match a
 * `<lr-citation-badge>` (a sibling component) elsewhere on the page. This
 * component doesn't implement any scroll-to/highlight behavior itself — that
 * lives at the app level, wiring a citation badge's activation event to this
 * card's `id`/`source-id`. Let the browser's default scroll behavior apply,
 * or add application motion that respects reduced-motion preferences. See the
 * `@example` below.
 *
 * @customElement lr-source-card
 * @slot excerpt - A short preview. When left empty, the `excerpt` part
 * collapses away entirely rather than leaving an empty gap in the card.
 * @slot full - The complete source text/chunk, hidden behind the "Show
 * more"/"Show less" toggle. When left empty, no toggle renders at all — a
 * card with no `full` content simply has no expand affordance. Removing all
 * `full`-slotted content while expanded automatically collapses it back, and
 * announces that collapse through `lr-toggle` like any other state change. A forwarded
 * `<slot slot="full">` counts only for the content actually assigned to it, never its fallback.
 * @event lr-toggle - The card's expanded state changed — either the per-card
 * "Show more"/"Show less" toggle was activated, or all `full`-slotted content
 * was removed while expanded, collapsing the card automatically.
 * `detail: { expanded, itemId }`; `itemId` is always a string (`''` when no
 * source id is set).
 * @event lr-open - The title was activated. `detail: { sourceId, href }` —
 * `sourceId` is always a string and `href` may be `undefined` (a removed
 * `href` attribute reports `undefined`, never `null`). This component never navigates on its own
 * (staying a controlled component, the same convention
 * `<lr-tool-call-chip>`'s `lr-tool-call-chip-select` follows); a listener
 * decides what "open" means (open `href` in a new tab, open an in-app
 * viewer, etc).
 * @csspart base - The outer container.
 * @csspart title - The clickable title/page heading (`<button>`).
 * @csspart excerpt - The wrapper around the `excerpt` slot, `hidden` when the slot has no assigned content.
 * @csspart full - The wrapper around the `full` slot, `hidden` while collapsed.
 * @csspart toggle - The "Show more"/"Show less" button. Only rendered when the `full` slot has content.
 * @attr aria-pressed - Toggle state forwarded reactively onto the `title` button: `true`, `false`
 * or `mixed`. Anything else is ignored rather than passed through, so a typo never reaches the
 * accessibility tree. The `toggle` button never receives it -- it already owns `aria-expanded`
 * for its own disclosure state, and two conflicting state claims on one control is worse than one.
 * @attr aria-current - Current-item state forwarded reactively onto the `title` button: `page`,
 * `step`, `location`, `date`, `time`, `true` or `false`.
 * @cssprop [--lr-source-card-bg=var(--lr-color-surface)] - Background of the RESTING
 * `frame="card"` chrome, the companion to the dense `size` tier's existing padding/gap levers.
 * `frame="plain"` still drops the fill entirely.
 * @cssprop [--lr-source-card-compact-padding=var(--lr-space-xs)] - `[part="base"]` padding while
 * `size` is `s` or smaller.
 * @cssprop [--lr-source-card-compact-gap=var(--lr-space-2xs)] - Gap between `[part="base"]`'s rows
 * while `size` is `s` or smaller.
 *
 * @example
 * ```html
 * <lr-source-list label-plural="2 sources">
 *   <lr-source-card source-id="doc-1" heading="annual_report.pdf" page="12">
 *     <span slot="excerpt">Revenue grew 12% year over year...</span>
 *     <span slot="full">Revenue grew 12% year over year, driven primarily by...</span>
 *   </lr-source-card>
 * </lr-source-list>
 * ```
 * ```js
 * // Elsewhere, a <lr-citation-badge>'s activation handler can scroll to
 * // and highlight the matching card -- this component needs no extra API
 * // surface for that, only its existing source-id to be targeted by:
 * document.addEventListener('lr-citation-activate', (e) => {
 *   const card = document.querySelector(`lr-source-card[source-id="${e.detail.sourceId}"]`);
 *   card?.scrollIntoView({ block: 'center' });
 *   card?.classList.add('is-highlighted'); // consumer-defined CSS, e.g. a brief background flash
 *   setTimeout(() => card?.classList.remove('is-highlighted'), 2000);
 * });
 * ```
 * @status stable
 * @since 4.0.0
 */
export class LyraSourceCard extends LyraSourceCardBase {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    retrievalShowLessWithContext: LYRA_DEFAULT_retrievalShowLessWithContext,
    retrievalShowMoreWithContext: LYRA_DEFAULT_retrievalShowMoreWithContext,
    showLess: LYRA_DEFAULT_showLess,
    showMore: LYRA_DEFAULT_showMore,
    sourcePageSuffix: LYRA_DEFAULT_sourcePageSuffix,
    untitledSource: LYRA_DEFAULT_untitledSource,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  constructor() {
    super();
    repairControlFocusOnUpdate(this, () => [
      ...this.renderRoot.querySelectorAll<HTMLElement>('button'),
      this.renderRoot.querySelector<HTMLElement>('[part="base"]'),
    ]);
  }

  static override styles = [LyraElement.styles, styles];

  /** Stable identifier matching a `<lr-citation-badge>` elsewhere on the page. Removing the
   *  attribute restores the empty default. */
  @property({ attribute: 'source-id', converter: declaredDefaultConverter('') }) sourceId = '';

  /** The source's display title, e.g. a filename, rendered as the `title` button's own text. */
  @property() heading = '';


  /** Optional page reference, e.g. `12` or `"iv"` — rendered as-is (never
   *  parsed/validated as a number), so a non-numeric page label works too. A blank string or a
   *  non-finite number adds no page reference. */
  @property() page?: string | number;

  /** Optional URL, echoed back (unopened) in `lr-open`'s detail. */
  @property() href?: string;

  private _size: LyraSize = 'm';
  /**
   * Density on the shared size scale. `s` (and the smaller `xs`/`2xs`) tightens the root padding
   * and row gap, for the dense citation lists these cards usually render in. `m` (the default) and
   * larger keep the full card padding. Purely a density knob: the border and background stay, so
   * use `frame="plain"` to drop the chrome entirely.
   * @default 'm'
   */
  @property({ reflect: true, converter: requiredSizeConverter })
  get size(): LyraSize { return this._size; }
  set size(next: LyraSize) {
    const normalized = requiredSizeConverter.normalizeReflected(this, 'size', next);
    const old = this._size;
    if (old === normalized) return;
    this._size = normalized;
    this.requestUpdate('size', old);
  }

  /** Turns off this card's OWN controls: the `title` button and the "Show more"/"Show less"
   *  `toggle` both render `disabled`, so neither one can emit `lr-open` or `lr-toggle` and neither
   *  remains in the tab order, and the card paints at `--lr-opacity-disabled` with a
   *  `not-allowed` cursor on both. The one `lr-toggle` a disabled card can still emit is the
   *  automatic collapse when the `full` slot empties while expanded -- that reports a state change
   *  the card genuinely made, exactly as it does when enabled, and swallowing it would desync a
   *  host tracking expansion off the event stream.
   *
   *  Every self-rendered sub-control is gated, not just the primary one: a card whose title is
   *  inert but whose disclosure toggle still expands reads as half-broken rather than disabled.
   *  Slotted `excerpt`/`full` content stays the consumer's own -- a card is a container, and
   *  silently disabling somebody else's controls is not a state this component can honestly own.
   *
   *  Like `<lr-icon-button>`, this component is not form-associated, so an ancestor
   *  `<fieldset disabled>` does not cascade here -- disable each card explicitly. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  // Host-attribute forwarding onto the one native control that carries this card's action,
  // identical in shape to `<lr-button>`/`<lr-icon-button>`: a `role`-less host cannot express a
  // toggle or current-item state itself.
  @property({ attribute: 'aria-pressed' }) private triggerPressed: string | null = null;
  @property({ attribute: 'aria-current' }) private triggerCurrent: string | null = null;

  private _frame: LyraFrame = 'card';
  /** Container treatment, in the shared `LyraFrame` vocabulary. `'card'` (the default) keeps the
   *  bordered, filled, padded box. `'plain'` removes the border, background, padding and corner
   *  radius, so a card inside a `<lr-source-list>` (or any container already drawing its own
   *  border/dividers) doesn't double the frame. `plain` wins over the dense `size` tier when both
   *  are set (nothing left to tighten); the title and toggle keep their brand color and hover
   *  underline, which never depended on the card chrome.
   * @default 'card' */
  @property({ reflect: true, converter: frameConverter })
  get frame(): LyraFrame { return this._frame; }
  set frame(next: LyraFrame) {
    const normalized = frameConverter.normalizeReflected(this, 'frame', next);
    const old = this._frame;
    if (old === normalized) return;
    this._frame = normalized;
    this.requestUpdate('frame', old);
  }

  // A `[part]` always contains a literal
  // `<slot>` child regardless of assigned content, so CSS `:empty` never
  // matches; real emptiness is tracked in JS instead.
  @state() private hasFullSlot = false;
  @state() private hasExcerptSlot = false;
  @state() private fullExpanded = false;

  private fullId = nextId('source-card-full');

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // Deferred past a hydrating first render: `full` switches the toggle button in and out, and
    // the server, which sees no light DOM, rendered it out.
    // Presence resolves through forwarding slots, so a wrapper's empty <slot slot="full"> offers no
    // dead toggle.
    this.seedFirstRenderState(() => {
      this.hasFullSlot = hasSlotContent(this, 'full');
      this.hasExcerptSlot = hasSlotContent(this, 'excerpt');
    });
  }

  override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // Hydration adopts the server's `full` region with the server's generated id and never
    // rewrites it, so a toggle rendered after hydration must reference that id, not this one.
    const full = this.renderRoot.querySelector<HTMLElement>('[part="full"]');
    if (full?.id) this.fullId = full.id;
  }

  private onFullSlotChange = (): void => {
    this.updateBrowserDerivedState(() => {
      const present = hasSlotContent(this, 'full');
      this.hasFullSlot = present;
      // Losing the slotted content collapses the card, which changes aria-expanded and the toggle
      // label exactly as a click would. A host tracking expansion off the event stream would silently
      // desync if only the manual toggle announced itself, so the automatic path emits too.
      if (!present && this.fullExpanded) {
        this.fullExpanded = false;
        this.emit('lr-toggle', { itemId: this.eventSourceId, expanded: false });
      }
    });
  };

  private onExcerptSlotChange = (): void => {
    this.updateBrowserDerivedState(() => {
      this.hasExcerptSlot = hasSlotContent(this, 'excerpt');
    });
  };

  private get titleText(): string {
    const base = normalizeLabel(this.heading) ?? this.localize('untitledSource');
    // A blank label, a non-finite number or a non-text value is no page reference at all.
    const page = typeof this.page === 'number'
      ? (Number.isFinite(this.page) ? this.page : undefined)
      : normalizeLabel(this.page);
    return page === undefined
      ? base
      : this.localize('sourcePageSuffix', undefined, { base, page });
  }

  /** The id every event reports: a programmatic non-string value is no id. */
  private get eventSourceId(): string {
    return typeof this.sourceId === 'string' ? this.sourceId : '';
  }

  private onTitleClick = (): void => {
    // A removed `href` attribute leaves `null`; the documented detail field is optional text.
    this.emit('lr-open', {
      sourceId: this.eventSourceId,
      href: typeof this.href === 'string' ? this.href : undefined,
    });
  };

  private toggleFull = (): void => {
    this.fullExpanded = !this.fullExpanded;
    this.emit('lr-toggle', { itemId: this.eventSourceId, expanded: this.fullExpanded });
  };

  private get titleButton(): HTMLButtonElement | null {
    return this.renderRoot?.querySelector<HTMLButtonElement>('[part="title"]') ?? null;
  }

  /** Focuses the title button. Before the first render the focus waits for it; a disabled card
   *  takes no focus. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!this.disabled) this.titleButton?.focus(options);
  }

  /** Removes focus from the title button. */
  override blur(): void {
    this.titleButton?.blur();
  }

  /** Activates the title, as a click on it does (`lr-open`); a disabled card does nothing. */
  override click(): void {
    if (!this.disabled) this.titleButton?.click();
  }

  override render(): TemplateResult {
    // Same closed vocabularies `<lr-button>` validates against, for the same reason: an
    // unrecognized token on a real control is worse than no token at all.
    const pressed = ['true', 'false', 'mixed'].includes(this.triggerPressed ?? '')
      ? this.triggerPressed : nothing;
    const current = ['page', 'step', 'location', 'date', 'time', 'true', 'false'].includes(this.triggerCurrent ?? '')
      ? this.triggerCurrent : nothing;
    const toggleText = this.localize(this.fullExpanded ? 'showLess' : 'showMore');
    return html`
      <div part="base" tabindex="-1" ?data-disabled=${this.disabled}>
        <button
          part="title"
          type="button"
          aria-pressed=${pressed}
          aria-current=${current}
          ?disabled=${this.disabled}
          @click=${this.onTitleClick}
        >${bdi(this.titleText)}</button>
        <div part="excerpt" ?hidden=${!this.renderSlotPresence(this.hasExcerptSlot)}
          ><slot name="excerpt" @slotchange=${this.onExcerptSlotChange}></slot
        ></div>
        ${this.hasFullSlot
          ? html`<button
              part="toggle"
              type="button"
              aria-expanded=${this.fullExpanded ? 'true' : 'false'}
              aria-controls=${this.fullId}
              aria-label=${contextualActionName(toggleText, this.localize(this.fullExpanded ? 'retrievalShowLessWithContext' : 'retrievalShowMoreWithContext', undefined, { label: boundedAccessibleContext(this.titleText) }))}
              ?disabled=${this.disabled}
              @click=${this.toggleFull}
            >${toggleText}</button>`
          : nothing}
        <div part="full" id=${this.fullId} ?hidden=${!this.fullExpanded}
          ><slot name="full" @slotchange=${this.onFullSlotChange}></slot
        ></div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-source-card': LyraSourceCard;
  }
}
