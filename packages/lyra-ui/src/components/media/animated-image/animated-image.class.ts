import { declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { observeReducedMotion } from '../../../internal/motion-observer.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { playIcon, pauseIcon } from '../../../internal/icons.js';
import { safeMediaSrcFor } from '../../../internal/safe-url.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { styles } from './animated-image.styles.js';
import { resolveBoundedCanvasAllocation } from '../../../internal/canvas.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_animatedImageDefaultAlt, LYRA_DEFAULT_pauseWithContext, LYRA_DEFAULT_playWithContext } from '../../../internal/default-strings/media.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const MAX_FROZEN_FRAME_DIMENSION = 8192;
const MAX_FROZEN_FRAME_PIXELS = 16_777_216;

export interface LyraAnimatedImageEventMap {
  'lr-load': CustomEvent<null>;
  'lr-error': CustomEvent<null>;
  'lr-play': CustomEvent<null>;
  'lr-pause': CustomEvent<null>;
  blur: FocusEvent;
  focus: FocusEvent;
}

/**
 * `<lr-animated-image>` -- displays an animated GIF/APNG/WebP with a
 * play/pause control, defaulting to a frozen first frame both at rest and
 * automatically under `prefers-reduced-motion: reduce` (unless the page
 * author explicitly opts back in via `ignore-reduced-motion`), so
 * motion is never forced on a user who asked for less of it.
 *
 * **Freeze-frame mechanism.** The live `<img>`'s `load` event handler
 * synchronously draws the just-loaded image to `[part="canvas"]` at its natural size
 * (never scaled up by the device pixel ratio, which a raster image cannot use) before any
 * animation frames have had a chance to advance.
 * That captured frame is what pausing always reverts to -- it is not
 * re-captured on every pause, only once per successful `src` load. An image
 * with no natural size has no frame to capture, so the live image stays
 * exposed while paused. Both
 * `[part="image"]` and `[part="canvas"]` stay mounted at all times (never
 * `display: none`/removed) so the browser's native decode loop keeps running
 * even while visually covered by the frozen canvas; only opacity and
 * `aria-hidden` swap between them, driven by the effective `playing` state.
 *
 * **`play` vs. `playing`.** `play` is the caller's intent (settable and
 * reflected). `playing` is the read-only, reflected effect
 * after reduced-motion arbitration: `play && (ignoreReducedMotion || a play-button press ||
 * !<OS prefers-reduced-motion: reduce>)`. A page can set `.play = true` while
 * reduced motion still keeps the visual frozen -- `lr-play`/`lr-pause`
 * only fire on a real transition of the resolved `playing` value, never on a
 * `play` assignment that reduced motion blocks from taking visible effect. The user's own
 * press of the play button always plays, even under reduced motion.
 *
 * **Safety.** `src` is re-validated through `safeMediaSrc()` (the same
 * allowlist `<lr-media-card>` uses) before it is ever assigned to the real
 * `<img src>`. An empty `src` renders no `src` attribute and is not an
 * error; a non-empty `src` that fails the check is treated exactly like a
 * native image decode failure -- `lr-error` fires and no request is ever
 * attempted.
 *
 * **Alternative text follows native image presence semantics.** An absent or explicitly empty
 * `alt` keeps the image and frozen canvas decorative, matching the mirrored components, and a
 * whitespace-only one leaves the canvas decorative too. A
 * nonempty value names whichever of those two mutually-exclusive visual owners is exposed. The
 * play/pause button remains independently named with localized action text.
 *
 * Lyra deliberately adds a reduced-motion safety policy and a bounded `--lr-animated-image-max-height`
 * default beyond the mirrored components. Set `ignore-reduced-motion` when preserving
 * upstream playback under a reduced-motion preference is required, and override the max-height
 * hook with `none` when the upstream unconstrained block-size is required.
 *
 * Deliberately no label/hint/error chrome -- this is not a form-associated
 * control (nothing resembling a value the user submits).
 *
 * @customElement lr-animated-image
 * @slot play-icon - Decorative custom play glyph shown while frozen/paused. Rendered in an inert,
 *   aria-hidden, pointer-transparent sibling layer over the play/pause button.
 * @slot pause-icon - Decorative custom pause glyph shown while playing. Rendered through the same
 *   inert sibling layer.
 * @event lr-load - The live `<img>` finished loading. Fires again on every successful subsequent `src` change.
 * @event lr-error - The live `<img>` failed to load, or `src` was non-empty but failed the safe-URL check. Never fires for an empty `src`.
 * @event lr-play - The effective `playing` state transitioned `false` -> `true`.
 * @event lr-pause - The effective `playing` state transitioned `true` -> `false` (including a reduced-motion change forcing a freeze while `play` stays `true`).
 * @event {FocusEvent} blur - Relayed once from the internal play/pause button as a bubbling,
 *   composed native event.
 * @event {FocusEvent} focus - Relayed once from the internal play/pause button as a bubbling,
 *   composed native event.
 * @csspart base - Root wrapper; positioning context for `control-box`.
 * @csspart image - The live `<img>`.
 * @csspart canvas - The frozen-frame `<canvas>`, shown in place of `image` while not playing.
 * @csspart control-box - The container that surrounds and backgrounds the play/pause button. Only rendered once loaded and error-free.
 * @csspart play-button - The `<button type="button">` inside `control-box` that toggles `play`.
 * @cssprop --lr-animated-image-control-box-size - The size of `control-box`. Defaults to `var(--lr-icon-button-size)`.
 * @cssprop [--lr-animated-image-control-box-bg=color-mix(in srgb, var(--lr-color-surface) 78%, transparent)] - Resting scrim behind the play/pause button.
 * @cssprop [--lr-animated-image-play-button-hover-bg=color-mix(in srgb, var(--lr-color-surface) 100%, transparent)] - Hovered play/pause button background.
 * @cssprop [--lr-animated-image-play-button-active-bg=color-mix(in oklab, var(--lr-animated-image-play-button-hover-bg, var(--lr-color-surface)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed play/pause button background.
 * @cssprop --lr-animated-image-icon-size - The size of the play/pause icons. Defaults to `calc(var(--lr-icon-button-size) * 0.35)`.
 * @cssprop --control-box-size - Upstream-compatible alias for `--lr-animated-image-control-box-size`.
 * @cssprop --icon-size - Upstream-compatible alias for `--lr-animated-image-icon-size`.
 * @cssprop --lr-animated-image-max-height - Caps the rendered media's block-size. Defaults to `var(--lr-size-20rem)`.
 * @status stable
 * @since 4.0.0
 */
export class LyraAnimatedImage extends LyraElement<LyraAnimatedImageEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    animatedImageDefaultAlt: LYRA_DEFAULT_animatedImageDefaultAlt,
    pauseWithContext: LYRA_DEFAULT_pauseWithContext,
    playWithContext: LYRA_DEFAULT_playWithContext,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  /** `playing` is the read-only live playback state this component reflects itself; `play` is
   *  the settable request. Authoring `playing` means nothing, so it is not observed. */
  protected static readonly knownUnobservedAttributes: readonly string[] = ['playing'];

  static override styles = [LyraElement.styles, styles];

  /** The path to the image to load. Always re-validated against a
   *  safe-scheme allowlist before use -- see the class doc. Every assignment loads it again, the same
   *  value too, so a failed image can be retried. */
  @property({ converter: declaredDefaultConverter(''), hasChanged: () => true }) src = '';

  /** A description of the image used by assistive devices. Absent/empty means decorative. */
  @property({ converter: optionalStringConverter }) alt?: string;

  /** Requests animated playback. Distinct from the read-only `playing`
   *  effect -- see the class doc's "`play` vs. `playing`" section. */
  @property({ type: Boolean, reflect: true }) play = false;

  /** Lets `play` take effect even when the platform reports `prefers-reduced-motion: reduce` -- a
   *  deliberate, page-author-level override. Unset (the default), a reduced-motion preference
   *  keeps playback frozen regardless of `play` until the user presses `[part="play-button"]`. */
  @property({ type: Boolean, reflect: true, attribute: 'ignore-reduced-motion' })
  ignoreReducedMotion = false;

  /** Accessible-name override for `[part="play-button"]`. Maps to the
   *  host's `aria-label` attribute and, once set, wins verbatim over the
   *  computed per-state Play/Pause label in both play and pause states --
   *  it does not itself vary by state. Never touches `[part="image"]`'s
   *  `alt` / `[part="canvas"]`'s `aria-label`, which stay independently
   *  sourced from `alt`. A consumer wanting state-sensitive custom wording
   *  without losing the Play/Pause distinction should override the
   *  `playWithContext`/`pauseWithContext`/`animatedImageDefaultAlt` strings
   *  instead. */
  @property({ attribute: 'aria-label', converter: declaredDefaultConverter('') }) accessibleLabel = '';

  @state() private hasLoaded = false;
  @state() private hasError = false;

  private _playing = false;
  /** An explicit press of the play button overrides a reduced-motion freeze until it is paused. */
  private userPlay = false;
  private stopMotionWatch?: () => void;
  /** Set when the play button held focus as a new `src` removed it: it takes focus back once it
   *  returns, unless focus has since moved on to another control. */
  private controlFocusPending?: () => boolean;
  /** A frame was drawn for the current `src`. Without one (no natural size), pausing keeps showing
   *  the live image instead of a blank canvas. */
  @state() private hasFrame = false;
  /**
   * Each connection starts from state, not from an observable transition. Keep this armed until
   * the first connected update commits so a property write made while detached cannot emit merely
   * because Lit happened to flush it after reattachment. Updates that do flush while detached also
   * leave the guard armed for the reconnect baseline.
   */
  private connectionEventBaselinePending = true;

  /** Bumped by every `src` write, including one that resolves to the same URL; it keys the
   *  rendered `<img>`, so each write gets a fresh element whose load and error events belong to it. */
  private loadGeneration = 0;
  /** The generation whose image already settled, so a load observed twice settles once. */
  private settledGeneration = -1;

  @query('[part="image"]') private imageEl?: HTMLImageElement;
  @query('[part="canvas"]') private canvasEl?: HTMLCanvasElement;
  @query('[part="play-button"]') private playButtonEl?: HTMLButtonElement;

  /** The effective playing state after reduced-motion arbitration -- also
   *  reflected as a `playing` host attribute. Read-only; control playback
   *  via `play`. */
  get playing(): boolean {
    return this._playing;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.connectionEventBaselinePending = true;
    this.stopMotionWatch?.();
    this.stopMotionWatch = observeReducedMotion(this, this.onMotionPreferenceChange);
    // A preference change while detached cannot deliver an event to this instance. Re-run the
    // same arbitration on every connection so `playing` never reflects the stale pre-detach
    // preference after a reparent/reinsert.
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    this.connectionEventBaselinePending = true;
    this.stopMotionWatch?.();
    this.stopMotionWatch = undefined;
    this.controlFocusPending = undefined;
    super.disconnectedCallback();
  }

  private onMotionPreferenceChange = (): void => {
    // Picks up a live scoped or OS-level preference change while already connected --
    // recomputed in willUpdate() below, not read directly off this event.
    this.requestUpdate();
  };

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const mayEmitConnectionTransition = this.isConnected && !this.connectionEventBaselinePending;
    if (changed.has('src')) {
      if (this.hasLoaded && shadowFocusTarget(this) === this.playButtonEl) this.controlFocusPending = captureFocusContinuity(this);
      this.loadGeneration++;
      this.hasLoaded = false;
      this.hasFrame = false;
      this.hasError = false;
      this.releaseFrame();
      const trimmed = this.authoredSrc;
      // An empty src never loads, so no control returns to take focus back.
      if (trimmed === '') this.controlFocusPending = undefined;
      // An empty src never asked for anything to load -- not an error. A
      // non-empty src that fails the safe-URL check never reaches the real
      // <img src> sink, so its failure has to be reported here instead of
      // waiting on a native `error` event that will never fire.
      if (trimmed !== '' && this.safeSrc() === null) {
        this.hasError = true;
        this.controlFocusPending = undefined;
        if (mayEmitConnectionTransition) this.emit('lr-error', null);
      }
    }

    if (!this.play) this.userPlay = false;
    const nextPlaying = this.play && (
      this.ignoreReducedMotion || this.userPlay || !prefersReducedMotion(this)
    );
    if (nextPlaying !== this._playing) {
      this._playing = nextPlaying;
      this.toggleAttribute('playing', nextPlaying);
      if (mayEmitConnectionTransition) this.emit(nextPlaying ? 'lr-play' : 'lr-pause', null);
    }
    // Private CSS-only hook (see the stylesheet) -- keeps the live <img>
    // visible while still loading or after a decode failure, independent of
    // the `playing` attribute above.
    this.toggleAttribute('data-loaded', this.hasLoaded && this.hasFrame);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // Settling writes reactive state, so it runs after this update rather than inside it.
    if (!this.hasLoaded && !this.hasError && this.settledGeneration !== this.loadGeneration)
      this.scheduleAfterUpdate(() => this.settleCompletedImage(), 'animated-image-settle');
    if (this.isConnected) this.connectionEventBaselinePending = false;
    const pending = this.controlFocusPending;
    if (pending && this.playButtonEl) {
      this.controlFocusPending = undefined;
      if (pending()) this.playButtonEl.focus();
    }
  }

  /** The authored source, trimmed; a non-string value is no source at all. */
  private get authoredSrc(): string {
    return typeof this.src === 'string' ? this.src.trim() : '';
  }

  /** Validated against this element's own document, which can differ from the module's realm. */
  private safeSrc(): string | null {
    const src = this.authoredSrc;
    return src ? safeMediaSrcFor(this, src) : null;
  }

  /** Drops the frozen frame's backing store (up to the 16-megapixel ceiling) once it is no longer shown. */
  private releaseFrame(): void {
    const canvas = this.canvasEl;
    if (canvas && (canvas.width !== 0 || canvas.height !== 0)) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  /**
   * An image can finish before a load listener could observe it (a server-rendered image that
   * loaded before hydration); neither event fires again. Once rendered, an image that already
   * completed settles from its own state. A broken image and one without natural dimensions both
   * report a zero natural size, so only `decode()` tells those two apart.
   */
  private settleCompletedImage(): void {
    const image = this.imageEl;
    const generation = this.loadGeneration;
    if (!image || this.hasLoaded || this.hasError || this.settledGeneration === generation) return;
    if (!image.complete || !image.getAttribute('src')) return;
    if (image.naturalWidth > 0 || image.naturalHeight > 0) {
      this.settleLoad(image);
      return;
    }
    void image.decode().then(
      () => { if (generation === this.loadGeneration && image === this.imageEl) this.settleLoad(image); },
      () => { if (generation === this.loadGeneration && image === this.imageEl) this.settleError(); },
    );
  }

  private get effectiveAlt(): string {
    return this.alt ?? '';
  }

  private get toggleLabel(): string {
    // A non-blank host aria-label (attribute or accessibleLabel) wins verbatim; a blank one is absent.
    const authoredLabel = hostAriaLabel(this);
    if (authoredLabel) return authoredLabel;
    const name = normalizeLabel(this.effectiveAlt) ?? this.localize('animatedImageDefaultAlt');
    return this.playing
      ? this.localize('pauseWithContext', undefined, { name })
      : this.localize('playWithContext', undefined, { name });
  }

  private onImageLoad = (event: Event): void => {
    const image = event.currentTarget;
    if (!isElementNode(image) || image !== this.imageEl) return;
    this.settleLoad(image as HTMLImageElement);
  };

  private settleLoad(img: HTMLImageElement): void {
    if (this.settledGeneration === this.loadGeneration) return;
    this.settledGeneration = this.loadGeneration;
    this.hasError = false;
    this.hasLoaded = true;
    const canvas = this.canvasEl;
    if (canvas) {
      const width = img.naturalWidth;
      const height = img.naturalHeight;
      const allocation = resolveBoundedCanvasAllocation({
        cssWidth: width,
        cssHeight: height,
        desiredScale: 1,
        maxDimension: MAX_FROZEN_FRAME_DIMENSION,
        maxPixels: MAX_FROZEN_FRAME_PIXELS,
      });
      // Setting width/height resets any prior transform, so a fresh
      // ctx.scale() below is always relative to an untransformed canvas --
      // safe to call again on every subsequent src's own load.
      canvas.width = allocation.pixelWidth;
      canvas.height = allocation.pixelHeight;
      const ctx = canvas.getContext('2d');
      // An image without a natural size (an SVG with none) has no frame to capture, and some
      // engines throw drawing one; the live image then stays visible while paused.
      if (ctx && width > 0 && height > 0) {
        try {
          ctx.scale(allocation.scaleX, allocation.scaleY);
          ctx.drawImage(img, 0, 0, width, height);
          this.hasFrame = true;
        } catch {
          this.hasFrame = false;
        }
      }
    }
    if (this.isConnected) this.emit('lr-load', null);
  }

  private onImageError = (event: Event): void => {
    if (event.currentTarget !== this.imageEl) return;
    this.settleError();
  };

  private settleError(): void {
    if (this.settledGeneration === this.loadGeneration) return;
    this.settledGeneration = this.loadGeneration;
    this.hasLoaded = false;
    this.hasFrame = false;
    this.hasError = true;
    this.controlFocusPending = undefined;
    this.releaseFrame();
    if (this.isConnected) this.emit('lr-error', null);
  }

  private onToggleClick = (): void => {
    // Toggle the effective state: a `play` held frozen by reduced motion must start on the first press.
    if (this.playing) {
      this.play = false;
      return;
    }
    this.userPlay = true;
    this.play = true;
    this.requestUpdate();
  };

  /** Focus the play/pause control. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.playButtonEl?.focus(options);
  }

  /** Blur the play/pause control. */
  override blur(): void {
    this.playButtonEl?.blur();
  }

  /** Activate the play/pause control. */
  override click(): void {
    if (deferClick(this)) return;
    this.playButtonEl?.click();
  }

  private onControlFocus = (event: FocusEvent): void => {
    relayNativeEvent(this, event);
  };

  private onControlBlur = (event: FocusEvent): void => {
    relayNativeEvent(this, event);
  };

  override render(): TemplateResult {
    const src = this.safeSrc();
    const alt = this.effectiveAlt;
    const canvasName = normalizeLabel(alt);
    // The single condition both the stylesheet's [data-loaded]:not([playing])
    // rule and the aria-hidden bindings below key off of -- kept as one
    // local so the two never drift out of sync with each other.
    const frozen = this.hasLoaded && this.hasFrame && !this.playing;
    const showControls = this.hasLoaded && !this.hasError;

    return html`
      <div part="base">
        ${keyed(this.loadGeneration, html`<img
          part="image"
          src=${src ?? nothing}
          alt=${alt}
          aria-hidden=${frozen ? 'true' : nothing}
          @load=${this.onImageLoad}
          @error=${this.onImageError}
        />`)}
        <canvas
          part="canvas"
          width="0"
          height="0"
          role=${canvasName ? 'img' : 'presentation'}
          aria-label=${canvasName ?? nothing}
          tabindex="-1"
          aria-hidden=${frozen ? nothing : 'true'}
        ></canvas>
        ${showControls
          ? html`
              <div part="control-box">
                <button
                  part="play-button"
                  type="button"
                  aria-label=${this.toggleLabel}
                  @click=${this.onToggleClick}
                  @focus=${this.onControlFocus}
                  @blur=${this.onControlBlur}
                ></button>
                <span class="icon" aria-hidden="true" inert ?hidden=${this.playing}>
                  <slot name="play-icon">${playIcon()}</slot>
                </span>
                <span class="icon" aria-hidden="true" inert ?hidden=${!this.playing}>
                  <slot name="pause-icon">${pauseIcon()}</slot>
                </span>
              </div>
            `
          : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-animated-image': LyraAnimatedImage;
  }
}
