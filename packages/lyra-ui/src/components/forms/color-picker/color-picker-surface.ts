import { html, type TemplateResult } from 'lit';
import { listenUntilPointerEnd } from '../../../internal/document-pointer.js';
import { finiteRange } from '../../../internal/numbers.js';
import { capturePointer } from '../../../internal/pointer-capture.js';
import { styleMap } from '../../../internal/style-map.js';
import { cssColor, hsva, type LyraColorHsva } from './color-core.js';

export type ColorSurfaceTrack = 'grid' | 'hue' | 'alpha';

interface ColorValueCheckpoint {
  readonly value: string;
  readonly dirty: boolean;
}

interface ColorPickerDrag {
  pointerId: number;
  track: ColorSurfaceTrack;
  rect: DOMRect;
  rtl: boolean;
  startColor: LyraColorHsva;
  startValue: ColorValueCheckpoint;
}

/** Arrow-key step, in percent/degrees. Shift or PageUp/PageDown multiplies it by
 *  {@link LARGE_STEP_MULTIPLIER}. */
const SMALL_STEP = 1;
const LARGE_STEP_MULTIPLIER = 10;
const PAGE_KEYS: Readonly<Record<string, string>> = { PageUp: 'ArrowUp', PageDown: 'ArrowDown' };

export interface ColorSurfaceDragHost {
  readonly isConnected: () => boolean;
  readonly isBlocked: () => boolean;
  readonly isRtl: () => boolean;
  readonly getColor: () => LyraColorHsva;
  readonly captureCheckpoint: () => ColorValueCheckpoint;
  readonly applyColor: (next: LyraColorHsva) => boolean;
  readonly commitDrag: (previousValue: string) => void;
  readonly restoreCheckpoint: (color: LyraColorHsva, checkpoint: ColorValueCheckpoint) => void;
}

/** Manages pointer-captured drag previews on the grid, hue, and opacity sliders. */
export class ColorSurfaceDragController {
  private drag?: ColorPickerDrag;
  private dragChanged = false;
  private releaseDragListeners?: () => void;

  constructor(private readonly host: ColorSurfaceDragHost) {}

  get active(): boolean {
    return this.drag !== undefined;
  }

  begin(event: PointerEvent, track: ColorSurfaceTrack, box: HTMLElement): void {
    const dragWindow = box.ownerDocument.defaultView;
    if (
      !this.host.isConnected() ||
      !dragWindow ||
      this.host.isBlocked() ||
      this.drag !== undefined ||
      (event.pointerType === 'mouse' && event.button !== 0)
    ) {
      return;
    }
    const rect = box.getBoundingClientRect();
    this.drag = {
      pointerId: event.pointerId,
      track,
      rect,
      rtl: this.host.isRtl(),
      startColor: { ...this.host.getColor() },
      startValue: this.host.captureCheckpoint(),
    };
    this.dragChanged = false;
    capturePointer(box, event.pointerId);
    this.releaseDragListeners = listenUntilPointerEnd(
      dragWindow,
      (end) => (end.type === 'pointerup' ? this.onPointerUp(end) : this.onPointerCancel(end)),
      { lostCapture: true, extra: { pointermove: (move) => this.onPointerMove(move as PointerEvent) } },
    );
    this.applyPointer(event);
  }

  cancel(): void {
    const drag = this.drag;
    if (!drag) return;
    this.end();
    this.host.restoreCheckpoint(drag.startColor, drag.startValue);
  }

  end(): void {
    this.drag = undefined;
    this.dragChanged = false;
    this.releaseDragListeners?.();
    this.releaseDragListeners = undefined;
  }

  private applyPointer(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag) return;
    const current = this.host.getColor();
    const { rect, rtl, track } = drag;
    const rawX = rect.width === 0 ? 0 : (event.clientX - rect.left) / rect.width;
    const ratioX = finiteRange(rtl ? 1 - rawX : rawX, 0, 0, 1);
    let next: LyraColorHsva;
    if (track === 'grid') {
      const rawY = rect.height === 0 ? 0 : (event.clientY - rect.top) / rect.height;
      const ratioY = finiteRange(rawY, 0, 0, 1);
      next = hsva(current.h, ratioX * 100, (1 - ratioY) * 100, current.a);
    } else if (track === 'hue') {
      next = hsva(ratioX * 360, current.s, current.v, current.a);
    } else {
      next = hsva(current.h, current.s, current.v, ratioX);
    }
    const changed = this.host.applyColor(next);
    // A synchronous `input` listener can retire the drag; never mark a gesture that ended.
    if (this.drag === drag) this.dragChanged = changed || this.dragChanged;
  }

  private onPointerMove = (event: PointerEvent): void => {
    if (this.drag?.pointerId !== event.pointerId) return;
    if (this.host.isBlocked()) {
      // Window listeners outlive disabled and readonly reflection during pointer capture.
      this.cancel();
      return;
    }
    this.applyPointer(event);
  };

  private onPointerUp = (event: PointerEvent): void => {
    const drag = this.drag;
    if (drag?.pointerId !== event.pointerId) return;
    if (this.host.isBlocked()) {
      this.cancel();
      return;
    }
    const previousValue = drag.startValue.value;
    this.applyPointer(event);
    // A retired gesture commits nothing after an input listener supersedes it.
    if (this.drag !== drag || !this.host.isConnected() || this.host.isBlocked()) return;
    const changed = this.dragChanged;
    this.end();
    if (changed) this.host.commitDrag(previousValue);
  };

  // Pointer cancellation and capture loss end the drag without a commit.
  private onPointerCancel = (event: PointerEvent): void => {
    if (this.drag?.pointerId !== event.pointerId) return;
    this.cancel();
  };
}

function inlineStep(event: KeyboardEvent, rtl: boolean): number | null {
  const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
  const backward = rtl ? 'ArrowRight' : 'ArrowLeft';
  const step = SMALL_STEP * (event.shiftKey ? LARGE_STEP_MULTIPLIER : 1);
  if (event.key === forward) return step;
  if (event.key === backward) return -step;
  return null;
}

export function stepGridColor(
  event: KeyboardEvent,
  rtl: boolean,
  color: LyraColorHsva,
): LyraColorHsva | undefined {
  const key = PAGE_KEYS[event.key] ?? event.key;
  const step = SMALL_STEP * (event.shiftKey || key !== event.key ? LARGE_STEP_MULTIPLIER : 1);
  const inline = inlineStep(event, rtl);
  if (inline !== null) return hsva(color.h, color.s + inline, color.v, color.a);
  if (key === 'ArrowUp') return hsva(color.h, color.s, color.v + step, color.a);
  if (key === 'ArrowDown') return hsva(color.h, color.s, color.v - step, color.a);
  if (event.key === 'Home') return hsva(color.h, 0, color.v, color.a);
  if (event.key === 'End') return hsva(color.h, 100, color.v, color.a);
  return undefined;
}

export function stepHueColor(
  event: KeyboardEvent,
  rtl: boolean,
  color: LyraColorHsva,
): LyraColorHsva | undefined {
  const key = PAGE_KEYS[event.key] ?? event.key;
  const step = SMALL_STEP * (event.shiftKey || key !== event.key ? LARGE_STEP_MULTIPLIER : 1);
  const inline = inlineStep(event, rtl);
  let hue: number | undefined;
  if (inline !== null) hue = color.h + inline;
  else if (key === 'ArrowUp') hue = color.h + step;
  else if (key === 'ArrowDown') hue = color.h - step;
  else if (event.key === 'Home') hue = 0;
  else if (event.key === 'End') hue = 360;
  if (hue === undefined) return undefined;
  return hsva(finiteRange(hue, 0, 0, 360), color.s, color.v, color.a);
}

export function stepAlphaColor(
  event: KeyboardEvent,
  rtl: boolean,
  color: LyraColorHsva,
): LyraColorHsva | undefined {
  const key = PAGE_KEYS[event.key] ?? event.key;
  const step = (SMALL_STEP * (event.shiftKey || key !== event.key ? LARGE_STEP_MULTIPLIER : 1)) / 100;
  const inline = inlineStep(event, rtl);
  let alpha: number | undefined;
  if (inline !== null) alpha = color.a + inline / 100;
  else if (key === 'ArrowUp') alpha = color.a + step;
  else if (key === 'ArrowDown') alpha = color.a - step;
  else if (event.key === 'Home') alpha = 0;
  else if (event.key === 'End') alpha = 1;
  if (alpha === undefined) return undefined;
  return hsva(color.h, color.s, color.v, alpha);
}

/** The messages of the grid and the two sliders. */
export type ColorSurfaceMessageKey =
  | 'colorPickerHue'
  | 'colorPickerHueValue'
  | 'colorPickerOpacity'
  | 'colorPickerOpacityValue'
  | 'colorPickerSaturationBrightness'
  | 'colorPickerSaturationBrightnessValue';

export interface RenderColorSurfaceOptions {
  readonly color: LyraColorHsva;
  readonly disabled: boolean;
  readonly readonly: boolean;
  readonly direction: 'ltr' | 'rtl';
  readonly formatNumber: (value: number) => string;
  readonly localize: (key: ColorSurfaceMessageKey, fallback?: string, values?: Record<string, string>) => string;
  readonly onPointerDown: (event: PointerEvent, track: ColorSurfaceTrack, box: HTMLElement) => void;
  readonly onGridKeyDown: (event: KeyboardEvent) => void;
  readonly onHueKeyDown: (event: KeyboardEvent) => void;
  readonly onAlphaKeyDown: (event: KeyboardEvent) => void;
  readonly onControlKeyUp: () => void;
}

export function renderColorGrid(options: RenderColorSurfaceOptions): TemplateResult {
  const { color, disabled, readonly, formatNumber, localize, onPointerDown, onGridKeyDown, onControlKeyUp } = options;
  const saturation = Math.round(color.s);
  const brightness = Math.round(color.v);
  // hit-area-exempt: the pointer target is the whole grid box, which is far larger than the icon-button
  // floor; this handle is the visual thumb drawn at the current point and is reached by keyboard through its
  // own role="slider" contract.
  return html`<div
    part="grid"
    style=${styleMap({ '--lr-color-picker-grid-hue': cssColor(hsva(color.h, 100, 100, 1)) })}
    @pointerdown=${(event: PointerEvent) => onPointerDown(event, 'grid', event.currentTarget as HTMLElement)}
  >
    <div
      part="grid-handle"
      role="slider"
      tabindex=${disabled ? '-1' : '0'}
      aria-label=${localize('colorPickerSaturationBrightness')}
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow=${saturation}
      aria-valuetext=${localize('colorPickerSaturationBrightnessValue', undefined, {
        saturation: formatNumber(saturation),
        brightness: formatNumber(brightness),
      })}
      aria-readonly=${readonly ? 'true' : 'false'}
      aria-disabled=${disabled ? 'true' : 'false'}
      style=${styleMap({
        insetInlineStart: `${saturation}%`,
        insetBlockStart: `${100 - brightness}%`,
      })}
      @keydown=${onGridKeyDown}
      @keyup=${onControlKeyUp}
    ></div>
  </div>`;
}

export function renderHueSlider(options: RenderColorSurfaceOptions): TemplateResult {
  const { color, disabled, readonly, formatNumber, localize, onPointerDown, onHueKeyDown, onControlKeyUp } = options;
  const hue = Math.round(color.h);
  // hit-area-exempt: the pointer target is the full-width slider track; the handle is its visual thumb,
  // keyboard-reachable through its own role="slider" contract.
  return html`<div
    part="slider hue-slider"
    @pointerdown=${(event: PointerEvent) => onPointerDown(event, 'hue', event.currentTarget as HTMLElement)}
  >
    <div
      part="slider-handle hue-slider-handle"
      role="slider"
      tabindex=${disabled ? '-1' : '0'}
      aria-label=${localize('colorPickerHue')}
      aria-valuemin="0"
      aria-valuemax="360"
      aria-valuenow=${hue}
      aria-valuetext=${localize('colorPickerHueValue', undefined, { hue: formatNumber(hue) })}
      aria-readonly=${readonly ? 'true' : 'false'}
      aria-disabled=${disabled ? 'true' : 'false'}
      style=${styleMap({
        insetInlineStart: `${(hue / 360) * 100}%`,
        '--lr-color-picker-swatch-color': cssColor(color),
      })}
      @keydown=${onHueKeyDown}
      @keyup=${onControlKeyUp}
    ></div>
  </div>`;
}

export function renderOpacitySlider(options: RenderColorSurfaceOptions): TemplateResult {
  const { color, disabled, readonly, direction, formatNumber, localize, onPointerDown, onAlphaKeyDown, onControlKeyUp } = options;
  const percent = Math.round(color.a * 100);
  const opaque = cssColor(hsva(color.h, color.s, color.v, 1));
  const clear = cssColor(hsva(color.h, color.s, color.v, 0));
  const toEnd = direction === 'rtl' ? 'left' : 'right';
  // hit-area-exempt: same track-versus-thumb split as the hue slider above.
  return html`<div
    part="slider opacity-slider"
    style=${styleMap({
      '--lr-color-picker-opacity-gradient': `linear-gradient(to ${toEnd}, ${clear}, ${opaque})`,
    })}
    @pointerdown=${(event: PointerEvent) => onPointerDown(event, 'alpha', event.currentTarget as HTMLElement)}
  >
    <div
      part="slider-handle opacity-slider-handle"
      role="slider"
      tabindex=${disabled ? '-1' : '0'}
      aria-label=${localize('colorPickerOpacity')}
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow=${percent}
      aria-valuetext=${localize('colorPickerOpacityValue', undefined, {
        opacity: formatNumber(percent),
      })}
      aria-readonly=${readonly ? 'true' : 'false'}
      aria-disabled=${disabled ? 'true' : 'false'}
      style=${styleMap({
        insetInlineStart: `${percent}%`,
        '--lr-color-picker-swatch-color': cssColor(color),
      })}
      @keydown=${onAlphaKeyDown}
      @keyup=${onControlKeyUp}
    ></div>
  </div>`;
}
