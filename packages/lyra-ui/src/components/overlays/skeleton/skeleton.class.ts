import { html, type TemplateResult, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import type { AnnouncementSinkController } from '../../../internal/announcer.js';
import { declaredDefaultConverter, literalSetConverter } from '../../../internal/converters.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import { styles } from './skeleton.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_loading } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type LyraSkeletonShape = 'text' | 'circle' | 'rect';
export type LyraSkeletonEffect = 'pulse' | 'sheen' | 'none';

const SKELETON_SHAPE = literalSetConverter<LyraSkeletonShape>(['text', 'circle', 'rect'], 'text');

/**
 * `<lr-skeleton>` — a loading placeholder mirroring the public Web Awesome/Shoelace skeleton
 * surface under the `lr-` prefix. It is decorative by default like both upstreams; `announce`
 * opts one placeholder into a localized polite announcement through the shared light-DOM sink,
 * like `lr-callout` and `lr-empty`. The component never adds a host role; an author-supplied one
 * stays authoritative. Geometry is exposed as `shape`.
 *
 * @customElement lr-skeleton
 * @csspart base - Compatibility name for the placeholder shape.
 * @csspart indicator - The placeholder shape and animation surface. It is the same node as `base`.
 * @cssprop [--lr-transition-ambient=1.8s ease-in-out] - Animation duration and timing function
 *   shared by the pulse and sheen effects.
 * @cssprop [--lr-skeleton-w=100%] - Inline size of the placeholder.
 * @cssprop [--lr-skeleton-h=var(--lr-size-1em)] - Block size of the placeholder.
 * @cssprop [--lr-skeleton-color=var(--lr-color-neutral-fill-normal)] - Placeholder color.
 * @cssprop [--lr-skeleton-sheen-color=var(--lr-color-surface)] - Sheen highlight color.
 * @cssprop [--lr-skeleton-border-radius=var(--lr-radius)] - Text/rectangle corner radius.
 * @cssprop [--color=var(--lr-skeleton-color)] - Upstream-compatible placeholder color.
 * @cssprop [--sheen-color=var(--lr-skeleton-sheen-color)] - Upstream-compatible sheen color.
 * @cssprop [--border-radius=var(--lr-skeleton-border-radius)] - Shoelace-compatible corner radius.
 * @status stable
 * @since 4.0.0
 */
export class LyraSkeleton extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    loading: LYRA_DEFAULT_loading,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  private _shape: LyraSkeletonShape = 'text';

  /** Placeholder geometry. This is named `shape` so it cannot be confused with semantic tone. */
  @property({ reflect: true, useDefault: true, converter: SKELETON_SHAPE })
  get shape(): LyraSkeletonShape {
    return this._shape;
  }
  set shape(next: LyraSkeletonShape) {
    const normalized = SKELETON_SHAPE.normalizeReflected(this, 'shape', next);
    const old = this._shape;
    if (old === normalized) return;
    this._shape = normalized;
    this.requestUpdate('shape', old);
  }
  /** Loading animation: `pulse`, `sheen` or `none` (default). */
  @property({ converter: declaredDefaultConverter('none') }) effect: LyraSkeletonEffect = 'none';
  /** Placeholder width as a CSS length. Unset uses the shape's default size. */
  @property() width?: string;
  /** Placeholder height as a CSS length. Unset uses the shape's default size. */
  @property() height?: string;

  /** Opts this placeholder into announcing its `label` through the shared polite sink once it
   *  mounts (and again when `label` changes). Leave unset for decorative skeletons, including
   *  repeated members of a group whose loading state is announced once. */
  @property({ type: Boolean, reflect: true }) announce = false;

  /** Text announced when `announce` is set. Absence uses the localized loading string; every
   *  supplied value, including the English fallback, remains literal. */
  @property() label?: string;

  /** Created on the first announcement, after the announcer module loads. */
  private sink?: AnnouncementSinkController;
  private readonly announcementFrame = new OwnedFrame(this);
  private announceGeneration = 0;

  override disconnectedCallback(): void {
    this.announceGeneration += 1;
    this.announcementFrame.cancel();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announceGeneration += 1;
    this.announcementFrame.cancel();
    this.sink?.adopted();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (!this.announce) {
      this.announceGeneration += 1;
      this.announcementFrame.cancel();
      // Clearing the exclusive channel also keeps a later reconnect from re-mounting the region.
      this.sink?.setExclusiveChannel(undefined);
    } else if (changed.has('announce') || changed.has('label')) {
      this.scheduleAnnouncement();
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated && this.announce) this.scheduleAnnouncement();
  }

  private scheduleAnnouncement(): void {
    const generation = ++this.announceGeneration;
    // Decorative skeletons do not load the announcer.
    void import('../../../internal/announcer.js').then(({ AnnouncementSinkController: Controller }) => {
      if (generation !== this.announceGeneration || !this.announce || !this.isConnected) return;
      const sink = (this.sink ??= new Controller(this));
      // The polite region mounts now, and stays pre-mounted across reconnects while `announce`
      // holds. Text follows a frame later so assistive technology is already watching it.
      sink.setExclusiveChannel('polite');
      this.announcementFrame.schedule(() => {
        sink.announcePolite(this.label ?? this.localize('loading'));
      });
    }, () => undefined); // A failed chunk drops this announcement; the next label or announce change retries it.
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('width')) this.applySize('--lr-skeleton-w', this.width);
    if (changed.has('height')) this.applySize('--lr-skeleton-h', this.height);
  }

  /** `willUpdate` runs in SSR (no CSSOM there), so the server writes plain lengths into `style`.
   *  Both paths admit only a CSS length (`sanitizeCssLength()`): never a `url()`, an image function
   *  or a declaration breakout. */
  private applySize(name: string, value?: string): void {
    const length = sanitizeCssLength(value, 'height');
    if (typeof document === 'undefined') {
      // Each update replaces this property's declaration rather than appending another one.
      const kept = (this.getAttribute('style') ?? '').split(';').filter((part) => {
        const declared = part.trim();
        return declared !== '' && declared.split(':')[0]!.trim() !== name;
      });
      const text = [...kept, ...(length ? [`${name}:${length}`] : [])].join(';');
      // policy-allow(inline-style): server-only branch (no document, no CSSOM); the client's first
      // update re-applies the size through style.setProperty() on hydration.
      if (text) this.setAttribute('style', text);
      else this.removeAttribute('style');
    } else if (length) {
      this.style.setProperty(name, length);
    } else {
      this.style.removeProperty(name);
    }
  }

  override render(): TemplateResult {
    return html`<span part="base indicator" data-effect=${this.effect}></span>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-skeleton': LyraSkeleton;
  }
}
