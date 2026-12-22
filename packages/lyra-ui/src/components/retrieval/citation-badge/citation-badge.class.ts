import { html, nothing, type TemplateResult } from 'lit';
import { property, state, query } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { createPreviewDisclosure } from '../../../internal/preview-disclosure-controller.js';
import { nextId } from '../../../internal/a11y.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { finiteInteger } from '../../../internal/numbers.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { styles } from './citation-badge.styles.js';
import { blankNumberConverter, literalSetConverter } from '../../../internal/converters.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_citation, LYRA_DEFAULT_citationHighConfidence, LYRA_DEFAULT_citationLowConfidence, LYRA_DEFAULT_citationMediumConfidence, LYRA_DEFAULT_citationUnverified, LYRA_DEFAULT_citationVerified, LYRA_DEFAULT_citationWithCustomLabel, LYRA_DEFAULT_citationWithStatus } from '../../../internal/default-strings/retrieval.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type CitationBadgeStatus =
  | 'default'
  | 'high'
  | 'medium'
  | 'low'
  | 'verified'
  | 'unverified';

const CITATION_BADGE_STATUS = literalSetConverter<CitationBadgeStatus>(
  ['default', 'high', 'medium', 'low', 'verified', 'unverified'],
  'default',
);

export interface CitationActivateDetail {
  sourceId: string;
  index: number;
}

export interface CitationOpenDetail {
  sourceId: string;
  index: number;
  href?: string;
}

export interface LyraCitationBadgeEventMap {
  'lr-citation-activate': CustomEvent<CitationActivateDetail>;
  'lr-citation-open': CustomEvent<CitationOpenDetail>;
}

/** Localization key for the visible (not just color-coded) status word,
 *  folded into the computed accessible name — `null` for `default` omits the
 *  status clause entirely rather than announcing a meaningless
 *  "Citation 3, Default". */
const STATUS_MESSAGE_KEY: Record<CitationBadgeStatus, string | null> = {
  default: null,
  high: 'citationHighConfidence',
  medium: 'citationMediumConfidence',
  low: 'citationLowConfidence',
  verified: 'citationVerified',
  unverified: 'citationUnverified',
};

// A short grace period before the popover actually hides on pointer-leave/
// focus-out, so moving the pointer from the badge onto the popover to keep
// reading it doesn't make it vanish mid-move (the panel is inert, so its text
// is for reading, not selecting). Cancelled outright
// if hover or keyboard focus returns before it fires. No delay on Escape or explicit
// keyboard blur — those are intentional dismissals, not transient pointer
// travel, so they close immediately.
const HIDE_DELAY_MS = 200;

/**
 * `<lr-citation-badge>` — an inline `[n]` citation marker with a hover/
 * focus preview popover and confidence/verification-status coloring. Used
 * for an agent response's inline citations, each carrying a `source-id`
 * that matches a corresponding `<lr-source-card>` shown elsewhere on the
 * page (a sibling component in this same family — this component doesn't
 * import or know anything about it, only carries the id through its
 * events).
 *
 * The default slot is *not* the badge's visible content — the badge always
 * renders `[index]` — it's reserved for optional rich preview content (e.g.
 * a filename + short excerpt) shown in a floating popover on hover or keyboard focus (the
 * focused control matches `:focus-visible` and no pointer press preceded it),
 * positioned with `internal/positioner.js`'s `place()` the same way
 * `<lr-tool-call-chip>` positions its own detail tooltip. No popover shows
 * at all when the slot carries no content, and the popover never traps
 * focus — it's supplementary preview content, not a modal, so Tab continues
 * past the badge normally even while it happens to be visible from a mouse
 * hover. When preview content exists, the button keeps a stable
 * `aria-describedby` relationship to the `role="tooltip"` panel while it is
 * both hidden and visible, so assistive technology can resolve the preview
 * as soon as focus causes it to open. An open popover participates in shared
 * Escape ordering even while only hovered, deferring to a genuinely topmost
 * overlay opened on top of it.
 *
 * An authored host `aria-label` deliberately names only the custom-element boundary; it is not
 * copied onto the internal button. Host naming does not cross the shadow boundary, so the button
 * retains its localized citation/index/status name as the interactive control's own name.
 *
 * Two distinct signals fire from the same badge: `lr-citation-activate`
 * (click, or Enter while focused — native `<button>` behavior, no listener
 * needed for the Enter case) is the lightweight "jump to this source"
 * signal a host wires to scrolling/highlighting the matching
 * `<lr-source-card>`. `lr-citation-open` (dblclick, or Space while
 * focused) is a distinct "full preview" signal — `href` in its detail is
 * `undefined` when the `href` prop isn't set; the consumer decides what
 * "open" means (a new tab, a dialog, etc). A double-click still fires two
 * `lr-citation-activate` events (one per constituent click — standard
 * browser `dblclick` behavior) in addition to the one `lr-citation-open`;
 * a consumer that only cares about the richer signal on a double-click
 * should ignore the paired activate events in that case.
 *
 * Status coloring: `verified`/`high` use the success tones (a claim that's
 * been checked out, or the model is confident in). `medium`/`low` use
 * warning (progressively less certain, but still a real citation).
 * `unverified` uses danger — deliberately distinct from `low`: "hasn't been
 * checked at all" is a different (arguably riskier) claim than "checked but
 * uncertain". `default` renders as plain neutral text with no background
 * tint, for citations that carry no confidence/verification signal at all.
 *
 * @customElement lr-citation-badge
 * @slot - Rich preview/tooltip content (e.g. a filename + excerpt), shown in
 * a floating popover on hover or keyboard focus. Nothing renders (no hover affordance at
 * all) when this slot is empty.
 * @event lr-citation-activate - The badge was activated (click, or Enter
 * while focused). `detail: { sourceId, index }`.
 * @event lr-citation-open - The badge's "full preview" affordance was
 * triggered (dblclick, or Space while focused).
 * `detail: { sourceId, index, href }`.
 * @csspart base - The clickable badge (`<button>`).
 * @csspart bracket - Each of the two literal `[`/`]` glyphs.
 * @csspart index - The citation number.
 * @csspart popover - The floating preview panel (only meaningful while open).
 * @cssprop [--lr-citation-badge-accent=var(--lr-color-text-quiet)] - Text color of `base`, and its
 * hover border color. Its private default follows the reflected `status`: success for
 * `high`/`verified`, warning for `medium`/`low`, and danger for `unverified`; a public value wins.
 * @cssprop [--lr-citation-badge-bg=transparent] - Background of `base`. Its private default follows
 * `status` to the matching `-quiet` tone (`success`/`warning`/`danger`); a public value wins.
 * @cssprop [--lr-citation-badge-border=transparent] - Resting border color of `base`; no `status`
 * changes it, so it stays transparent unless a host overrides it.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-high)] - Shared floating-surface fill,
 * on the anchored source-preview popover.
 * @cssprop [--lr-overlay-border=var(--lr-color-border-subtle)] - Shared floating-surface edge
 * colour, on the anchored source-preview popover.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Shared floating-surface corner radius, on the
 * anchored source-preview popover.
 * @cssprop [--lr-overlay-shadow-anchored=var(--lr-shadow-m)] - Elevation of the anchored surface.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override for the preview
 *   popover's `fixed` default, read from computed style when it is (re)positioned. Set it once on
 *   `:root`, a theme, or one clipping ancestor to change every unset citation badge beneath it; an
 *   unrecognized value falls back to `fixed`.
 * @status stable
 * @since 4.0.0
 */
export class LyraCitationBadge extends LyraElement<LyraCitationBadgeEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    citation: LYRA_DEFAULT_citation,
    citationHighConfidence: LYRA_DEFAULT_citationHighConfidence,
    citationLowConfidence: LYRA_DEFAULT_citationLowConfidence,
    citationMediumConfidence: LYRA_DEFAULT_citationMediumConfidence,
    citationUnverified: LYRA_DEFAULT_citationUnverified,
    citationVerified: LYRA_DEFAULT_citationVerified,
    citationWithCustomLabel: LYRA_DEFAULT_citationWithCustomLabel,
    citationWithStatus: LYRA_DEFAULT_citationWithStatus,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  private _index = 1;
  /** The citation number shown, e.g. `3` renders as `[3]`. Renders directly as visible text (and
   *  feeds `lr-citation-activate`/`lr-citation-open`'s `detail.index`), so a NaN/non-integer
   *  value would be a real user-facing rendering bug — clamped to a finite, 1-indexed integer
   *  (citation numbers are conventionally 1-indexed, matching this property's own default). */
  @property({ converter: blankNumberConverter(1) })
  get index(): number {
    return this._index;
  }
  set index(value: number) {
    const old = this._index;
    this._index = finiteInteger(value, 1, 1);
    this.requestUpdate('index', old);
  }

  private _status: CitationBadgeStatus = 'default';
  /** Confidence/verification state — drives the badge's color and (unless
   *  `label` is set) part of its accessible name.
   * @default 'default' */
  @property({ reflect: true, converter: CITATION_BADGE_STATUS })
  get status(): CitationBadgeStatus { return this._status; }
  set status(next: CitationBadgeStatus) {
    const normalized = CITATION_BADGE_STATUS.normalizeReflected(this, 'status', next);
    const old = this._status;
    if (old === normalized) return;
    this._status = normalized;
    this.requestUpdate('status', old);
  }

  /** Id of a corresponding `<lr-source-card>` elsewhere on the page —
   *  echoed back verbatim in both events, never read or validated here. */
  @property({ attribute: 'source-id' }) sourceId = '';

  /** Optional direct link target for the citation's source. Carried into
   *  `lr-citation-open`'s detail as-is; this component never navigates. */
  @property() href = '';

  /** Adds source context to the accessible name while retaining the visible citation index
   *  (`"Citation {index}, {label}"`). Trimmed; a blank or whitespace-only label is absent, so
   *  the localized status name applies. */
  @property() label = '';

  /** Optional tab index for the internal citation button when a parent owns a roving list. */
  @property({ attribute: false }) rovingTabIndex?: number;

  @state() private popoverOpen = false;

  @query('[part="base"]') private buttonEl?: HTMLButtonElement;
  @query('[part="popover"]') private popoverEl?: HTMLElement;

  readonly #popoverId = nextId('citation-badge-popover');
  // A rendered slot is never empty because the slot node itself is present;
  // the shared controller also counts bare, non-whitespace text content.
  readonly #slotPresence = new SlotPresenceController(this);
  readonly #preview = createPreviewDisclosure(this, {
    button: () => this.buttonEl,
    panel: () => this.popoverEl,
    hasContent: () => this.#slotPresence.has(),
    isOpen: () => this.popoverOpen,
    setOpen: (open) => { this.popoverOpen = open; },
    hideDelayMs: HIDE_DELAY_MS,
  });

  /** Focuses the citation button. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.buttonEl?.focus(options);
  }

  /** Removes focus from the citation button. */
  override blur(): void {
    this.buttonEl?.blur();
  }

  /** Activates the rendered citation button and emits `lr-citation-activate`. */
  override click(): void {
    const button = this.buttonEl;
    if (button) button.click();
    else super.click();
  }

  #accessibleLabel(index: string): string {
    // A blank or whitespace-only label adds no context, so the status name still applies.
    const label = normalizeLabel(this.label);
    if (label !== undefined) {
      return this.localize('citationWithCustomLabel', undefined, {
        index,
        label,
      });
    }
    // An own-key lookup: an arbitrary runtime status (`toString`, `constructor`) must not resolve
    // to an inherited Object.prototype member and reach localize() as a message key.
    const key = Object.hasOwn(STATUS_MESSAGE_KEY, this.status)
      ? STATUS_MESSAGE_KEY[this.status]
      : null;
    return key
      ? this.localize('citationWithStatus', undefined, {
          index,
          status: this.localize(key),
        })
      : this.localize('citation', undefined, { index });
  }

  #onKeyDown(e: KeyboardEvent): void {
    if (e.key !== ' ' || shouldIgnoreNavigationKey(e) || e.target !== this.buttonEl) return;
    // Suppress the native click because Space opens the source without activating the badge. A
    // held Space's auto-repeats are suppressed too, or the button would click on key-up; only the
    // first press opens.
    e.preventDefault();
    if (!isRepeatedActivationKey(e)) this.#emitOpen();
  }

  // Removing the `source-id` attribute makes Lit write `null`; event details keep their string type.
  #onClick(): void {
    this.emit('lr-citation-activate', {
      sourceId: this.sourceId ?? '',
      index: this.index,
    });
  }

  #emitOpen(): void {
    this.emit('lr-citation-open', {
      sourceId: this.sourceId ?? '',
      index: this.index,
      href: this.href || undefined,
    });
  }

  override render(): TemplateResult {
    const formattedIndex = getNumberFormat(this.effectiveLocale).format(
      this.index
    );
    return html`
      <span
        class="wrapper"
        @pointerenter=${() => this.#preview.pointerEnter()}
        @pointerleave=${() => this.#preview.pointerLeave()}
        @focusin=${(event: FocusEvent) => this.#preview.focusIn(event)}
        @focusout=${() => this.#preview.focusOut()}
        @keydown=${this.#onKeyDown}
      >
        <button
          part="base"
          type="button"
          tabindex=${finiteInteger(this.rovingTabIndex ?? 0, 0)}
          aria-label=${this.#accessibleLabel(formattedIndex)}
          aria-describedby=${this.#slotPresence.has() ? this.#popoverId : nothing}
          @click=${this.#onClick}
          @dblclick=${this.#emitOpen}
        >
          <span part="bracket" aria-hidden="true">[</span
          ><span part="index">${formattedIndex}</span
          ><span part="bracket" aria-hidden="true">]</span>
        </button>
        <div
          part="popover"
          id=${this.#popoverId}
          role="tooltip"
          inert
          ?hidden=${!this.popoverOpen}
        >
          <slot></slot>
        </div>
      </span>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-citation-badge': LyraCitationBadge;
  }
}
