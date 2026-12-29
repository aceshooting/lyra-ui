import { html, nothing, type TemplateResult } from 'lit';
import { guard } from 'lit/directives/guard.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  readOwnArrayLength,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { checkIcon } from '../../../internal/icons.js';
import { renderInertPresentation } from '../../../internal/inert-presentation.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { styleMap } from '../../../internal/style-map.js';
import {
  cssColor,
  formatColor,
  hsva,
  parseColor,
  type LyraColorHsva,
} from './color-core.js';

/** A predefined palette entry. `label` becomes the swatch's accessible name; without one the
 *  raw colour string is announced instead. */
export interface LyraColorPickerSwatch {
  color: string;
  label?: string | undefined;
  /**
   * Marks this swatch non-actionable: it renders a genuinely disabled `<button>` (no tab stop, no
   * hover/press affordance) and clicking it commits nothing. Independent of the whole control's own
   * `disabled`/`effectiveDisabled` -- this swatch alone stays inert even while every other swatch
   * remains pickable. Omitted or `false` leaves the swatch fully actionable.
   */
  disabled?: boolean | undefined;
  /** Optional decorative custom shape rendered in place of the plain filled circle -- e.g. a gem
   *  or a status glyph. Its rendered subtree is inert and aria-hidden, matching
   *  `<lr-swatch-picker>`'s identical `SwatchPickerItem.icon` field. */
  icon?: unknown;
}

/** A palette entry with its colour parsed once, so rendering never re-parses it. */
export interface ProjectedSwatch extends LyraColorPickerSwatch {
  readonly parsed: LyraColorHsva | null;
  /** The paint value, and the opaque one for a picker without `opacity`. */
  readonly css: string;
  readonly opaqueCss: string;
  readonly hexa: string;
}

const MAX_COLOR_PICKER_SWATCHES = 512;
export const EMPTY_COLOR_PICKER_SWATCHES: readonly ProjectedSwatch[] = Object.freeze([]);

/** Unparseable swatches cannot commit a colour, so they are treated as unavailable alongside
 *  explicitly disabled swatches across rendering, clicking, and keyboard navigation. */
export function isSwatchUnavailable(entry: ProjectedSwatch): boolean {
  return entry.disabled === true || entry.parsed === null;
}

/** Whether `entry` is the color in use. Without `opacity` a pick is opaque, so alpha does not count. */
function swatchMatches(entry: ProjectedSwatch, color: LyraColorHsva, opacity: boolean): boolean {
  return opacity
    ? entry.hexa === formatColor(color, 'hexa')
    : entry.hexa.slice(0, 7) === formatColor(color, 'hex');
}

/** Selection and keyboard focus prefer the last accepted pick among matching colors. */
export function pickableSwatchIndex(
  entries: readonly ProjectedSwatch[], color: LyraColorHsva, opacity: boolean, pickedIndex: number,
): number {
  const isPickable = (entry: ProjectedSwatch | undefined): boolean =>
    entry !== undefined && !isSwatchUnavailable(entry) && swatchMatches(entry, color, opacity);
  return isPickable(entries[pickedIndex]) ? pickedIndex : entries.findIndex(isPickable);
}

/** Whether a press means the same in both entries: the same color, and pickable in both or in neither. */
export function sameSwatch(left: ProjectedSwatch, right: ProjectedSwatch): boolean {
  return left.hexa === right.hexa && isSwatchUnavailable(left) === isSwatchUnavailable(right);
}

function projectedSwatch(entry: LyraColorPickerSwatch, ownerDocument?: Document): ProjectedSwatch {
  const parsed = parseColor(entry.color, ownerDocument);
  return Object.freeze({
    ...entry,
    parsed,
    css: parsed ? cssColor(parsed) : '',
    opaqueCss: parsed ? cssColor(hsva(parsed.h, parsed.s, parsed.v)) : '',
    hexa: parsed ? formatColor(parsed, 'hexa') : '',
  });
}

export function projectColorPickerSwatches(
  value: unknown,
  ownerDocument?: Document,
): readonly ProjectedSwatch[] {
  try {
    if (typeof value === 'string') {
      return Object.freeze(
        value
          .split(';')
          .slice(0, MAX_COLOR_PICKER_SWATCHES)
          .flatMap((entry) => {
            const color = entry.trim();
            return color ? [projectedSwatch({ color }, ownerDocument)] : [];
          }),
      );
    }
    if (!Array.isArray(value)) return EMPTY_COLOR_PICKER_SWATCHES;
    const length = readOwnArrayLength(value);
    if (length === undefined) return EMPTY_COLOR_PICKER_SWATCHES;
    const swatches: ProjectedSwatch[] = [];
    for (let index = 0; index < Math.min(length, MAX_COLOR_PICKER_SWATCHES); index += 1) {
      const entry = getOwnDataDescriptor(value, String(index));
      if (entry === MISSING_OWN_DATA_DESCRIPTOR || entry === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
      if (typeof entry.value === 'string') {
        const color = entry.value.trim();
        if (color) swatches.push(projectedSwatch({ color }, ownerDocument));
        continue;
      }
      if (entry.value === null || typeof entry.value !== 'object' || Array.isArray(entry.value)) continue;
      const color = getOwnDataDescriptor(entry.value, 'color');
      const label = getOwnDataDescriptor(entry.value, 'label');
      const disabled = getOwnDataDescriptor(entry.value, 'disabled');
      const icon = getOwnDataDescriptor(entry.value, 'icon');
      if (
        color === MISSING_OWN_DATA_DESCRIPTOR ||
        color === UNSAFE_OWN_DATA_DESCRIPTOR ||
        typeof color.value !== 'string' ||
        color.value.trim() === ''
      ) {
        continue;
      }
      const labelValue = label === MISSING_OWN_DATA_DESCRIPTOR || label === UNSAFE_OWN_DATA_DESCRIPTOR
        ? undefined
        : typeof label.value === 'string' && label.value.trim()
          ? label.value
          : undefined;
      // Read optional disabled only from a correctly typed own data descriptor.
      const disabledValue =
        disabled === MISSING_OWN_DATA_DESCRIPTOR ||
        disabled === UNSAFE_OWN_DATA_DESCRIPTOR ||
        typeof disabled.value !== 'boolean'
          ? undefined
          : disabled.value;
      // Accept arbitrary Lit icon content from an own data descriptor to avoid invoking accessors.
      const iconValue =
        icon === MISSING_OWN_DATA_DESCRIPTOR || icon === UNSAFE_OWN_DATA_DESCRIPTOR
          ? undefined
          : icon.value;
      swatches.push(projectedSwatch({
        color: color.value.trim(),
        ...(labelValue === undefined ? {} : { label: labelValue }),
        ...(disabledValue === undefined ? {} : { disabled: disabledValue }),
        ...(iconValue === undefined ? {} : { icon: iconValue }),
      }, ownerDocument));
    }
    return Object.freeze(swatches);
  } catch {
    return EMPTY_COLOR_PICKER_SWATCHES;
  }
}

export function resolveSwatchKeyTarget(
  key: string,
  originIndex: number,
  entries: readonly ProjectedSwatch[],
  rtl: boolean,
): number {
  return resolveListMove(key, {
    count: entries.length,
    current: originIndex,
    orientation: 'both',
    direction: rtl ? 'rtl' : 'ltr',
    isAvailable: (index) => !isSwatchUnavailable(entries[index]!),
  }) ?? -1;
}

export interface RenderSwatchesOptions {
  readonly entries: readonly ProjectedSwatch[];
  readonly currentColor: LyraColorHsva;
  /** The entry picked last, which stays the selected one among several of the current color. */
  readonly pickedIndex: number;
  readonly opacity: boolean;
  readonly disabled: boolean;
  readonly readonly: boolean;
  readonly locale: string;
  readonly strings: unknown;
  readonly localize: (key: string, fallback?: string, values?: Record<string, string>) => string;
  readonly onKeyDown: (event: KeyboardEvent) => void;
  readonly onPointerDown: (event: PointerEvent) => void;
  readonly onClick: (event: MouseEvent) => void;
}

export function renderColorPickerSwatches(options: RenderSwatchesOptions): TemplateResult {
  const { entries, currentColor, pickedIndex, opacity, disabled, readonly, locale, strings, localize, onKeyDown, onPointerDown, onClick } = options;
  const pickable = pickableSwatchIndex(entries, currentColor, opacity, pickedIndex);
  const selected = pickable >= 0 ? pickable : entries.findIndex(entry => swatchMatches(entry, currentColor, opacity));
  const tabbable = pickable >= 0
    ? pickable
    : entries.findIndex((entry) => !isSwatchUnavailable(entry));
  return html`<div
    part="swatches"
    role="radiogroup"
    aria-label=${localize('colorPickerSwatches')}
    @keydown=${onKeyDown}
    @pointerdown=${onPointerDown}
    @click=${onClick}
  >
    ${guard([
      entries,
      selected,
      tabbable,
      opacity,
      disabled,
      readonly,
      locale,
      strings,
      // The resolved message itself, so a catalog registered for the active locale relabels.
      localize('colorPickerSwatch', undefined, { color: '' }),
    ], () =>
      entries.map((entry, index) => {
        const name = entry.label ?? localize('colorPickerSwatch', undefined, { color: entry.color });
        // hit-area-exempt: palette swatches are 24px targets separated by at least 4px, so adjacent
        // centres stay 28px apart -- WCAG 2.5.8's target-spacing exception.
        return html`
        <button
          type="button"
          role="radio"
          part=${index === selected ? 'swatch swatch-selected' : 'swatch'}
          data-index=${index}
          aria-checked=${index === selected ? 'true' : 'false'}
          aria-label=${name}
          tabindex=${index === tabbable ? '0' : '-1'}
          ?disabled=${disabled || readonly || isSwatchUnavailable(entry)}
          ?data-unavailable=${isSwatchUnavailable(entry)}
          style=${styleMap(entry.parsed ? { '--lr-color-picker-swatch-color': opacity ? entry.css : entry.opaqueCss } : {})}
        >${entry.icon == null ? nothing : renderInertPresentation(entry.icon, { part: 'swatch-icon' })}${
          index === selected ? html`<span part="swatch-check" aria-hidden="true">${checkIcon()}</span>` : nothing
        }</button>
      `;
      }))}
  </div>`;
}
