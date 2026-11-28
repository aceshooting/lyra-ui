import { emitValueEvents } from '../../../internal/value-events.js';
import { html, type PropertyValues, type TemplateResult } from 'lit';
import { property, query } from 'lit/decorators.js';
import { syncAriaDescribedByElements } from '../../../internal/aria-controls.js';
import { capturePointer } from '../../../internal/pointer-capture.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { chevronIcon } from '../../../internal/icons.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { styleMap } from '../../../internal/style-map.js';
import { formatProgressPercent } from '../../../internal/progress-value.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { finiteRange, isSliderKey } from '../../../internal/numbers.js';
import { preserveRangeKeyboardShortcut } from '../../../internal/range-keyboard-shortcut.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';
import { styles } from './image-comparer.styles.js';
import { blankNumberConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_imageComparerLabel } from '../../../internal/default-strings/media.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type LyraImageComparerOrientation = LyraOrientation;

export interface LyraImageComparerEventMap {
  'lr-input': CustomEvent<{ value: number }>;
  'lr-change': CustomEvent<{ value: number }>;
  input: Event;
  change: Event;
  blur: FocusEvent;
  focus: FocusEvent;
}

const IMAGE_COMPARER_ORIENTATIONS = new Set<LyraImageComparerOrientation>([
  'horizontal',
  'vertical',
]);

function normalizeOrientation(value: unknown): LyraImageComparerOrientation {
  return IMAGE_COMPARER_ORIENTATIONS.has(value as LyraImageComparerOrientation)
    ? (value as LyraImageComparerOrientation)
    : 'horizontal';
}

/**
 * `<lr-image-comparer>` — compares two slotted surfaces with a keyboard-
 * accessible range divider.
 *
 * @customElement lr-image-comparer
 * @slot before - The before-state image or content.
 * @slot after - The after-state image or content.
 * @slot handle - Custom decorative content inside the draggable handle. The flattened slot
 *   subtree is inert and hidden from assistive technology; the native range remains the only
 *   interaction target.
 * @event lr-input - Typed value edit notification; detail includes `value`.
 * @event lr-change - Typed value commit notification; detail includes `value`.
 * @event {Event} input - Bubbling, composed native input event emitted after the divider's
 *   live position has been committed.
 * @event {Event} change - Bubbling, composed native change event emitted when the range gesture
 *   commits a new position.
 * @event {FocusEvent} focus - Relayed once from the native range handle as a bubbling, composed
 *   native event.
 * @event {FocusEvent} blur - Relayed once from the native range handle as a bubbling, composed
 *   native event.
 * @csspart base - Compatibility name for the comparison viewport; use `comparison`.
 * @csspart comparison - The comparison viewport. It is the same node as `base`.
 * @csspart before - The clipped before-state layer.
 * @csspart after - The after-state layer.
 * @csspart divider - The visible divider line.
 * @csspart handle - Wrapper around the native range interaction surface and visible handle.
 * @csspart input - The transparent native range input.
 * @cssprop [--lr-image-comparer-divider-width=var(--divider-width, var(--lr-size-1px))] -
 *   Width of the dividing line. The canonical, namespaced override; prefer it over the bare compat
 *   name, which inherits and so retunes every element in the subtree reading that generic name.
 * @cssprop [--lr-image-comparer-handle-size=var(--handle-size, var(--lr-icon-button-size))] - Inline
 *   and block size of the visible compare handle. Canonical, namespaced override.
 * @cssprop [--divider-width=var(--lr-size-1px)] - Retained Shoelace-compat source for
 *   `--lr-image-comparer-divider-width`.
 * @cssprop [--handle-size=var(--lr-icon-button-size)] - Retained Shoelace-compat source for
 *   `--lr-image-comparer-handle-size`.
 * @cssprop [--lr-image-comparer-divider-color=var(--lr-color-surface)] - Fill of the dividing line.
 * @cssprop [--lr-image-comparer-divider-hover-color=var(--lr-color-brand)] - Fill of the dividing
 *   line while the drag surface is hovered.
 * @cssprop --lr-image-comparer-divider-active-color - Fill of the dividing line mid-drag. Defaults
 *   to the hover fill mixed by the press step.
 * @cssprop [--lr-image-comparer-handle-bg=var(--lr-color-surface)] - Fill of the visible handle.
 * @cssprop [--lr-image-comparer-handle-color=var(--lr-color-text)] - Glyph color of the visible handle.
 * @cssprop [--lr-image-comparer-handle-border-color=var(--lr-color-border)] - Border color of the visible handle.
 * @cssstate dragging - Present while a pointer gesture is active on the range input.
 * @status stable
 * @since 4.0.0
 */
export class LyraImageComparer extends LyraElement<LyraImageComparerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    imageComparerLabel: LYRA_DEFAULT_imageComparerLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  private readonly internals = attachInternalsSafely(this);

  private _position = 50;
  /** Divider position as a percentage from 0 to 100 (default 50); out-of-range values are clamped and non-finite values read as 50. Reflects to the `position` attribute. */
  @property({ converter: blankNumberConverter(50), reflect: true })
  get position(): number {
    return this._position;
  }
  set position(value: number) {
    const old = this._position;
    this._position = finiteRange(value, 50, 0, 100);
    this.requestUpdate('position', old);
  }

  private _orientation: LyraImageComparerOrientation = 'horizontal';
  /** Divider axis: `horizontal` (default) or `vertical`; other values read as `horizontal`. Reflects to the `orientation` attribute. */
  @property({ reflect: true })
  get orientation(): LyraImageComparerOrientation {
    return this._orientation;
  }
  set orientation(value: LyraImageComparerOrientation) {
    const old = this._orientation;
    this._orientation = normalizeOrientation(value);
    this.requestUpdate('orientation', old);
  }
  /** Text shown for the before side when the `before` slot is empty. */
  @property({ attribute: 'before-label' }) beforeLabel = '';
  /** Text shown for the after side when the `after` slot is empty. */
  @property({ attribute: 'after-label' }) afterLabel = '';
  /** A nonblank host label names the comparison and its range. Blank labels use the localized default. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  @query('[part="input"]') private handleEl?: HTMLInputElement;
  private hasSyncedDescribedByElements = false;
  private activePointerId?: number;
  private keyboardDirty = false;

  private get normalizedPosition(): number {
    return finiteRange(this.position, 50, 0, 100);
  }

  private onInput = (event: Event): void => {
    const input = event.currentTarget as HTMLInputElement;
    this.position = Number(input.value);
    const value = this.position;
    relayNativeEvent(this, event);
    this.emit('lr-input', { value });
  };

  private onChange = (event: Event): void => {
    this.position = Number((event.currentTarget as HTMLInputElement).value);
    const value = this.position;
    relayNativeEvent(this, event);
    this.emit('lr-change', { value });
  };

  private onPointerDown = (event: PointerEvent): void => {
    if (!event.isPrimary || event.button !== 0 || this.activePointerId !== undefined) return;
    this.activePointerId = event.pointerId;
    setCustomState(this.internals, 'dragging', true);
    capturePointer(event.currentTarget as HTMLElement, event.pointerId);
  };

  private onPointerEnd = (event?: PointerEvent): void => {
    if (
      event
      && this.activePointerId !== undefined
      && event.pointerId !== this.activePointerId
    ) return;
    this.activePointerId = undefined;
    setCustomState(this.internals, 'dragging', false);
  };

  private keyboardPosition(key: string): number | undefined {
    if (key === 'Home') return 0;
    if (key === 'End') return 100;
    if (key === 'PageUp') return this.normalizedPosition + 10;
    if (key === 'PageDown') return this.normalizedPosition - 10;
    const rtl = this.effectiveDirection === 'rtl';
    if (this.orientation === 'vertical') {
      if (key === 'ArrowUp' || key === 'ArrowLeft') return this.normalizedPosition - 1;
      if (key === 'ArrowDown' || key === 'ArrowRight') return this.normalizedPosition + 1;
      return undefined;
    }
    if (key === 'ArrowLeft') return this.normalizedPosition + (rtl ? 1 : -1);
    if (key === 'ArrowRight') return this.normalizedPosition + (rtl ? -1 : 1);
    if (key === 'ArrowUp') return this.normalizedPosition + 1;
    if (key === 'ArrowDown') return this.normalizedPosition - 1;
    return undefined;
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (!isSliderKey(event.key)) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      preserveRangeKeyboardShortcut(event);
      return;
    }
    const next = this.keyboardPosition(event.key);
    if (next === undefined) return;
    event.preventDefault();
    const normalized = finiteRange(next, this.normalizedPosition, 0, 100);
    if (normalized === this.normalizedPosition) return;
    this.position = normalized;
    this.keyboardDirty = true;
    emitValueEvents(this, 'input', { value: this.position }, detail => this.emit('lr-input', detail));
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    if (!isSliderKey(event.key) || !this.keyboardDirty) return;
    // A modifier pressed after keydown still lets the earlier value change commit.
    if (!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) event.preventDefault();
    this.keyboardDirty = false;
    emitValueEvents(this, 'change', { value: this.position }, detail => this.emit('lr-change', detail));
  };

  private onFocus = (event: FocusEvent): void => {
    relayNativeEvent(this, event);
  };

  private onBlur = (event: FocusEvent): void => {
    this.onPointerEnd();
    if (this.keyboardDirty) {
      this.keyboardDirty = false;
      emitValueEvents(this, 'change', { value: this.position }, detail => this.emit('lr-change', detail));
    }
    relayNativeEvent(this, event);
  };

  override disconnectedCallback(): void {
    this.onPointerEnd();
    this.keyboardDirty = false;
    super.disconnectedCallback();
  }

  // Merges a consumer-set host `aria-describedby` onto the internal `type="range"` handle -- the
  // sole semantic owner -- since idrefs never cross the shadow boundary on their own.
  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    const hostDescribedBy = this.getAttribute('aria-describedby');
    if (hostDescribedBy || this.hasSyncedDescribedByElements) {
      this.hasSyncedDescribedByElements = syncAriaDescribedByElements(
        this,
        this.handleEl,
        hostDescribedBy,
      );
    }
  }

  /** Focus the internal native range handle; a call before the first render is applied once it renders. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.handleEl?.focus(options);
  }

  /** Blur the internal native range handle; a pre-render call is a no-op. */
  override blur(): void {
    this.handleEl?.blur();
  }

  /** Activate the internal native range handle; a pre-render call is a no-op. */
  override click(): void {
    this.handleEl?.click();
  }

  override render(): TemplateResult {
    const position = `${this.normalizedPosition}%`;
    const label = this.accessibleLabel?.trim() ? this.accessibleLabel : this.localize('imageComparerLabel');
    return html`<div
      part="base comparison"
      data-orientation=${this.orientation}
      style=${styleMap({ '--lr-comparer-position': position })}
      role="group"
      aria-label=${label}
    >
      <div part="after"><slot name="after">${this.afterLabel}</slot></div>
      <div part="before"><slot name="before">${this.beforeLabel}</slot></div>
      <div part="divider" aria-hidden="true"></div>
      <div part="handle">
        <input
          part="input"
          type="range"
          min="0"
          max="100"
          step="1"
          .value=${String(this.normalizedPosition)}
          aria-label=${label}
          aria-valuetext=${formatProgressPercent(this.effectiveLocale, this.normalizedPosition)}
          aria-orientation=${this.orientation}
          @input=${this.onInput}
          @change=${this.onChange}
          @focus=${this.onFocus}
          @blur=${this.onBlur}
          @pointerdown=${this.onPointerDown}
          @pointerup=${this.onPointerEnd}
          @pointercancel=${this.onPointerEnd}
          @lostpointercapture=${this.onPointerEnd}
          @keydown=${this.onKeyDown}
          @keyup=${this.onKeyUp}
        />
        <span class="handle-visual" aria-hidden="true" inert>
          <slot name="handle"
            ><span class="handle-fallback">${chevronIcon()}${chevronIcon()}</span></slot
          >
        </span>
      </div>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-image-comparer': LyraImageComparer;
  }
}
