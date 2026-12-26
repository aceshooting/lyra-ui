import { normalizeLabel } from '../../../internal/accessible-name.js';
import type { PropertyValues } from 'lit';
import { html, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { literalSetConverter } from '../../../internal/converters.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { requiredSizeConverter, type LyraSize } from '../../../internal/variants.js';
import { srOnly } from '../../../internal/a11y.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { styles } from './typing-indicator.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_thinking } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/**
 * Which decorative animation shape to draw.
 */
export type TypingIndicatorShape = 'dots' | 'pulse' | 'cursor';
/**
 * An alias of the shared {@linkcode LyraSize} ladder, so this component speaks the same size
 * vocabulary as everything else.
 * A presence cue has three usefully distinguishable sizes rather than six, so the ladder renders as
 * three tiers: `2xs`/`xs`/`s`/`small` are compact, `m`/`medium` is the default, and
 * `l`/`large`/`xl` are roomy. Every accepted value matches a rule — none is silently inert.
 */
export type TypingIndicatorSize = LyraSize;

/**
 * Where the accessible label renders, mirroring `<lr-spinner>`'s own `labelPlacement` vocabulary.
 * `'none'` (the default) keeps `label` in the accessibility tree only, screen-reader-only. `'after'` also renders it visibly next
 * to the animated shape.
 */
export type TypingIndicatorLabelPlacement = 'none' | 'after';

const TYPING_INDICATOR_SHAPE = literalSetConverter<TypingIndicatorShape>(
  ['dots', 'pulse', 'cursor'],
  'dots',
);

const TYPING_INDICATOR_LABEL_PLACEMENT = literalSetConverter<TypingIndicatorLabelPlacement>(
  ['none', 'after'],
  'none',
);

/**
 * `<lr-typing-indicator>` — a purely presentational "assistant is
 * responding" presence cue. No events, no interactivity: a consumer mounts
 * it while a response is being generated and removes it (or hides it) once
 * real content has arrived.
 *
 * Three visual shapes share one component rather than three separate tags
 * because callers pick between them along a single axis — how the
 * surrounding surface wants the cue to read — and nothing else about the
 * component differs:
 * - `dots` (default) — three dots with a staggered bounce, the classic
 *   "typing…" affordance for a standalone status line.
 * - `pulse` — a single breathing dot, a quieter cue for a tighter space
 *   (e.g. next to an avatar).
 * - `cursor` — a blinking vertical bar, meant to sit inline at the tail end
 *   of streamed text that is still being appended to.
 *
 * Accessibility: this indicator typically mounts and unmounts around a real
 * generation lifecycle (appears when a response starts, disappears once one
 * arrives), so it announces its label once per mount (and again when `label`
 * changes) through the document's shared polite announcement sink — a live
 * region that already exists before the text arrives, unlike a `role="status"`
 * host that appears together with its own text. The host keeps `role="status"`
 * and an accessible name derived from `label`, set both as an
 * `aria-label` on the host *and* as a visually-hidden text node in the
 * shadow tree, so the name survives even if only one of the two is picked up
 * by a given assistive-tech/browser pairing. An empty or whitespace-only
 * `label` falls back to the localized "Thinking…" copy in
 * both places, rather than leaving the component with no accessible name at
 * all. An `aria-label` set directly on the host element (the idiomatic way to
 * name any custom element) wins over the `label`-derived default, in both
 * places -- the host attribute is never silently clobbered on first render.
 * The animated dots/pulse/cursor
 * shape is `aria-hidden="true"` — it's decorative; `label` is the entire
 * accessible content, so nothing narrates individual animation frames.
 *
 * `labelPlacement="after"` additionally renders `label` (or its localized "Thinking…" fallback)
 * visibly next to the shape, in a `part="label"` element, mirroring `<lr-spinner>`'s own
 * `labelPlacement` vocabulary; the default `"none"` keeps a screen-reader-only rendering,
 * a single sr-only text node with no visible twin. The visible `part="label"` node is itself
 * `aria-hidden="true"`: the host's own `aria-label` (see `accessibleLabel`) already carries the
 * identical string as this element's accessible name, so the visible copy would otherwise be
 * reachable as a second, redundant accessibility-tree node for the same text -- the same
 * duplicate-source-of-truth problem `<lr-gauge>` already avoids by hiding its own `part="label"`.
 *
 * @customElement lr-typing-indicator
 * @csspart base - The decorative (`aria-hidden`) wrapper around the animated shape.
 * @csspart dot - Each of the three dots in the `dots` shape.
 * @csspart pulse - The single pulsing dot in the `pulse` shape.
 * @csspart cursor - The blinking bar in the `cursor` shape.
 * @csspart label - The visible label (`aria-hidden`), rendered only while `label-placement="after"`.
 * @cssprop [--lr-typing-indicator-dot-size=var(--lr-space-s)] - Diameter of each dot in the `dots`
 * and `pulse` variants. The `size` property supplies compact and roomy tier overrides.
 * @cssprop [--lr-typing-indicator-gap=var(--lr-space-xs)] - Gap between dots in the `dots` variant.
 * The `size` property supplies compact and roomy tier overrides.
 * @cssprop [--lr-inline-cursor-width=var(--lr-size-0-125rem)] - Shared inline-cursor width. The
 * `size` property supplies compact and roomy tier fallbacks.
 * @cssprop [--lr-inline-cursor-height=var(--lr-size-1em)] - Shared inline-cursor height.
 * @cssprop [--lr-typing-indicator-duration=var(--lr-transition-ambient)] - Animation duration and
 * timing function for the dot-bounce/pulse/cursor-blink loop, shared by all variants. Aliases the
 * shared `--lr-transition-ambient` token (default `1.8s ease-in-out`) by default, so retiming
 * just this component doesn't affect other ambient-looping components in the library.
 * @cssprop [--lr-typing-indicator-dot-stagger-1=600ms] - Delay for the second dot in the dots
 * variant.
 * @cssprop [--lr-typing-indicator-dot-stagger-2=1200ms] - Delay for the third dot in the dots
 * variant.
 * @status stable
 * @since 4.0.0
 */
export class LyraTypingIndicator extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    thinking: LYRA_DEFAULT_thinking,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, srOnly];

  private _shape: TypingIndicatorShape = 'dots';

  /** Which decorative presentation to render.
   *  @default 'dots' */
  @property({ reflect: true, converter: TYPING_INDICATOR_SHAPE })
  get shape(): TypingIndicatorShape {
    return this._shape;
  }
  set shape(next: TypingIndicatorShape) {
    const normalized = TYPING_INDICATOR_SHAPE.normalizeReflected(this, 'shape', next);
    const previous = this._shape;
    if (previous === normalized) return;
    this._shape = normalized;
    this.requestUpdate('shape', previous);
  }

  /** Accessible name, exposed via `role="status"` and announced through the shared polite sink.
   *  Not re-announced on every animation frame — only mount (and any later change to this
   *  property) produces a new announcement. Removing the attribute restores the localized fallback; an
   *  explicit host aria-label keeps precedence. An empty or whitespace-only value falls
   *  back to the localized "Thinking…" copy (see
   *  `accessibleLabel`) so the component never loses its accessible name. */
  @property() label = '';

  private _size: TypingIndicatorSize = 'm';

  /** Visual size on the shared ladder — drop to `s`/`small` (or below) for dense layouts, e.g.
   *  inline with a message bubble. `'m'` (the default) is the standalone status-line size.
   *  @default 'm' */
  @property({ reflect: true, converter: requiredSizeConverter })
  get size(): TypingIndicatorSize {
    return this._size;
  }
  set size(next: TypingIndicatorSize) {
    const normalized = requiredSizeConverter.normalizeReflected(this, 'size', next);
    const previous = this._size;
    if (previous === normalized) return;
    this._size = normalized;
    this.requestUpdate('size', previous);
  }

  private _labelPlacement: TypingIndicatorLabelPlacement = 'none';

  /** Where the accessible label renders. `'none'` (default) keeps it screen-reader-only. `'after'` also renders it visibly
   *  next to the animated shape -- the same `labelPlacement` vocabulary as `<lr-spinner>`.
   *  @default 'none' */
  @property({ attribute: 'label-placement', reflect: true, converter: TYPING_INDICATOR_LABEL_PLACEMENT })
  get labelPlacement(): TypingIndicatorLabelPlacement {
    return this._labelPlacement;
  }
  set labelPlacement(next: TypingIndicatorLabelPlacement) {
    const normalized = TYPING_INDICATOR_LABEL_PLACEMENT.normalizeReflected(this, 'label-placement', next);
    const previous = this._labelPlacement;
    if (previous === normalized) return;
    this._labelPlacement = normalized;
    this.requestUpdate('labelPlacement', previous);
  }

  constructor() {
    super();
    this.requestUpdate('shape', undefined);
    this.requestUpdate('size', undefined);
    this.requestUpdate('labelPlacement', undefined);
  }

  // Keep the authored override separate from the computed name reflected on the host.
  private appliedAriaLabel: string | null = null;
  private explicitAriaLabel: string | null = null;
  private readonly sink = new AnnouncementSinkController(this, { eager: ['polite'] });
  private announcedLabel?: string;
  private pendingAnnouncementLabel?: string;
  private announcementGeneration = 0;
  private serverRendered = false;

  override connectedCallback(): void {
    // Only parsed server markup can supply a shadow root before the first update.
    this.serverRendered ||= !this.hasUpdated && this.shadowRoot !== null;
    super.connectedCallback();
    if (this.hasUpdated) this.announce();
  }

  override disconnectedCallback(): void {
    this.announcementGeneration += 1;
    this.pendingAnnouncementLabel = undefined;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    this.announcementGeneration += 1;
    this.pendingAnnouncementLabel = undefined;
    super.adoptedCallback();
    this.sink.adopted();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.announce();
  }

  private announce(): void {
    // A detached, hidden, or suppressed update cannot reach the sink; leave the label
    // unannounced so revealing, reconnecting, or updating later says it once.
    if (!this.isConnected) return;
    const label = this.accessibleLabel;
    if (label === this.announcedLabel || label === this.pendingAnnouncementLabel) return;
    const generation = ++this.announcementGeneration;
    this.pendingAnnouncementLabel = label;
    this.sink.announceBatched(
      label,
      'polite',
      (accepted) => {
        if (generation !== this.announcementGeneration) return;
        this.pendingAnnouncementLabel = undefined;
        if (accepted && this.isConnected && this.accessibleLabel === label) {
          this.announcedLabel = label;
        }
      },
      () => generation === this.announcementGeneration && this.isConnected && this.accessibleLabel === label,
    );
  }

  private get accessibleLabel(): string {
    if (this.explicitAriaLabel === '') return '';
    return normalizeLabel(this.explicitAriaLabel) ?? normalizeLabel(this.label) ?? this.localize('thinking');
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.getAttribute('role') !== 'status') this.setAttribute('role', 'status');
    const currentAriaLabel = this.getAttribute('aria-label');
    // A server-rendered name equal to the generated one is this component's own output.
    if (!this.hasUpdated && this.serverRendered &&
      currentAriaLabel === (normalizeLabel(this.label) ?? this.localize('thinking'))) {
      this.appliedAriaLabel = currentAriaLabel;
    }
    if (currentAriaLabel !== this.appliedAriaLabel) {
      this.explicitAriaLabel = currentAriaLabel;
    }
    const nextAriaLabel = this.accessibleLabel;
    if (currentAriaLabel !== nextAriaLabel) this.setAttribute('aria-label', nextAriaLabel);
    this.appliedAriaLabel = nextAriaLabel;
  }

  override render(): TemplateResult {
    return html`
      <span part="base" aria-hidden="true">${this.renderShape()}</span>
      ${this.labelPlacement === 'after'
        ? html`<span part="label" aria-hidden="true">${this.accessibleLabel}</span>`
        : html`<span class="sr-only">${this.accessibleLabel}</span>`}
    `;
  }

  private renderShape(): TemplateResult {
    switch (this.shape) {
      case 'pulse':
        return html`<span part="pulse"></span>`;
      case 'cursor':
        return html`<span part="cursor"></span>`;
      case 'dots':
      default:
        return html`<span part="dot"></span><span part="dot"></span><span part="dot"></span>`;
    }
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-typing-indicator': LyraTypingIndicator;
  }
}
