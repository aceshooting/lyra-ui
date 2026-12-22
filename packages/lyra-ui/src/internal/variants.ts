import {
  literalSetConverter,
  optionalLiteralSetConverter,
  type LiteralSetConverter,
} from './converters.js';
import { LYRA_SIZE_VALUES, LYRA_VARIANT_VALUES } from './variant-values.js';
export { LYRA_SIZE_VALUES, LYRA_VARIANT_VALUES } from './variant-values.js';

/**
 * The library's shared styling vocabulary.
 *
 * Before 8.0.0 every component declared its own copy of these unions. Ten of them were
 * byte-identical to `LyraVariant`, thirteen more spelled the same container treatment as
 * `appearance="card|plain"` while seven others spelled a *fill* treatment with the same property
 * name, and twenty-two size unions covered four different ladders. The cost was not duplication for
 * its own sake — it was that `variant`, `tone` and `kind` meant the same thing on different
 * components, `appearance` meant two unrelated things, and nothing could be written once and reused.
 *
 * These are exported type ALIASES, never TypeScript `enum`s: an `enum` is nominal, so
 * `el.variant = 'brand'` would stop type-checking, and it emits a runtime object that costs bytes in
 * a library whose whole delivery promise is tree-shaking.
 */

/** Semantic tone. The one meaning of `variant` across the library. */
export type LyraVariant = 'neutral' | 'brand' | 'success' | 'warning' | 'danger';

/**
 * How a control FILLS itself. `appearance` means this and only this; the container treatment it used
 * to double as now lives on {@linkcode LyraFrame}.
 *
 * - `accent` — the loud semantic fill, for the one primary action in a view
 * - `filled` — a quiet tint of the same tone, for secondary actions
 * - `outlined` — a border with no fill
 * - `filled-outlined` — both, for a control that must read as bounded on a busy surface
 * - `plain` — neither; text and icon only
 */
export type LyraAppearance = 'accent' | 'filled' | 'outlined' | 'filled-outlined' | 'plain';

/**
 * Whether a CONTAINER draws itself as a bounded card or dissolves into the surrounding layout.
 */
export type LyraFrame = 'card' | 'plain';

/**
 * Whether a labelled form control renders its `label` on screen. `hidden` keeps the label in the
 * accessibility tree (it remains the accessible name) and removes it from the layout, for compact
 * toolbars and table cells where the surrounding UI already shows what the field is. Hint and error
 * text are unaffected. A closed literal union, never an `enum`.
 */
export type LyraLabelDisplay = 'visible' | 'hidden';

/**
 * Where a form control's label sits: above the field (`top`, the default) or in an inline-start
 * column beside it (`start`), collapsing back above the field in a narrow allocation.
 */
export type LyraLabelPlacement = 'top' | 'start';

/** The canonical six-step size ladder. */
export type LyraSizeStep = '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl';

/**
 * The Web Awesome / Shoelace spellings, accepted anywhere a size is accepted so that migrating from
 * either upstream is a tag rename and nothing more. `small`/`medium`/`large` map onto `s`/`m`/`l`;
 * `sizes.styles.ts` emits both spellings in every selector so no component needs to normalise.
 */
export type LyraSizeAlias = 'small' | 'medium' | 'large';

/** Either spelling of a size. */
export type LyraSize = LyraSizeStep | LyraSizeAlias;

/** Runtime values for {@linkcode LyraAppearance}. */
export const LYRA_APPEARANCE_VALUES: readonly LyraAppearance[] = [
  'accent',
  'filled',
  'outlined',
  'filled-outlined',
  'plain',
] as const;

/** Runtime values for {@linkcode LyraFrame}. */
export const LYRA_FRAME_VALUES: readonly LyraFrame[] = ['card', 'plain'] as const;

/** Runtime values for {@linkcode LyraLabelDisplay}. */
export const LYRA_LABEL_DISPLAY_VALUES: readonly LyraLabelDisplay[] = ['visible', 'hidden'] as const;

/** Runtime values for {@linkcode LyraLabelPlacement}. */
export const LYRA_LABEL_PLACEMENT_VALUES: readonly LyraLabelPlacement[] = ['top', 'start'] as const;

/** The canonical step a size resolves to, for the rare case a component must branch in JS. */
export function normalizeSize(size: LyraSize): LyraSizeStep {
  if (size === 'small') return 's';
  if (size === 'medium') return 'm';
  if (size === 'large') return 'l';
  return size;
}

/** Whether a size resolves to one of the compact/dense steps (`2xs`, `xs`, `s`, or `small`). */
export function isDenseSize(size: LyraSize | undefined): boolean {
  if (!size) return false;
  const step = normalizeSize(size);
  return step === '2xs' || step === 'xs' || step === 's';
}

const sizeConverters = /* @__PURE__ */ new Map<LyraSize, LiteralSetConverter<LyraSize>>();
const appearanceConverters = /* @__PURE__ */ new Map<LyraAppearance, LiteralSetConverter<LyraAppearance>>();
const variantConverters = /* @__PURE__ */ new Map<LyraVariant, LiteralSetConverter<LyraVariant>>();

/** Shared closed-set converter for a required `size` property, cached per fallback. */
export function sizeConverter(fallback: LyraSize = 'm'): LiteralSetConverter<LyraSize> {
  let converter = sizeConverters.get(fallback);
  if (!converter) {
    converter = literalSetConverter<LyraSize>(LYRA_SIZE_VALUES, fallback);
    sizeConverters.set(fallback, converter);
  }
  return converter;
}

/** Shared closed-set converter for a required `size` property defaulting to `'m'`. */
export const requiredSizeConverter = /* @__PURE__ */ sizeConverter('m');

/** Shared closed-set converter for a `frame` property defaulting to `'card'`. */
export const frameConverter = /* @__PURE__ */ literalSetConverter<LyraFrame>(LYRA_FRAME_VALUES, 'card');

/** Shared closed-set converter for a required `appearance` property, cached per fallback. */
export function appearanceConverter(
  fallback: LyraAppearance = 'outlined',
): LiteralSetConverter<LyraAppearance> {
  let converter = appearanceConverters.get(fallback);
  if (!converter) {
    converter = literalSetConverter<LyraAppearance>(LYRA_APPEARANCE_VALUES, fallback);
    appearanceConverters.set(fallback, converter);
  }
  return converter;
}

/** Shared closed-set converter for an opt-in `appearance` property whose unset state is distinct. */
export const optionalAppearanceConverter = /* @__PURE__ */ optionalLiteralSetConverter<LyraAppearance>(
  LYRA_APPEARANCE_VALUES,
);

/** Shared closed-set converter for a required `variant` property, cached per fallback. */
export function variantConverter(fallback: LyraVariant = 'neutral'): LiteralSetConverter<LyraVariant> {
  let converter = variantConverters.get(fallback);
  if (!converter) {
    converter = literalSetConverter<LyraVariant>(LYRA_VARIANT_VALUES, fallback);
    variantConverters.set(fallback, converter);
  }
  return converter;
}

/** Shared closed-set converter for `label-display` defaulting to `'visible'`. */
export const labelDisplayConverter = /* @__PURE__ */ literalSetConverter<LyraLabelDisplay>(
  LYRA_LABEL_DISPLAY_VALUES,
  'visible',
);

/** Shared closed-set converter for `label-placement` defaulting to `'top'`. */
export const labelPlacementConverter = /* @__PURE__ */ literalSetConverter<LyraLabelPlacement>(
  LYRA_LABEL_PLACEMENT_VALUES,
  'top',
);

/**
 * Attribute converter for an OPT-IN `size` — the shape a component adopts when the ladder reaches
 * it after release. An unsupported value must resolve to *absent*, not to a tier: the component
 * renders its original pre-ladder geometry while `size` is unset, so snapping `size="huge"` to `m`
 * would silently restyle markup whose author asked for nothing of the sort. Contrast
 * `literalSetConverter`, which is right for a property that always resolves to a tier.
 *
 * The value list is also the runtime parse guard, so it cannot drift from `LyraSize` above.
 */
export const optionalSizeConverter = /* @__PURE__ */ optionalLiteralSetConverter<LyraSize>(LYRA_SIZE_VALUES);

/**
 * Normalizes a write to an opt-in `size` and keeps an already-present attribute in step with it,
 * so an unsupported value leaves neither a stale attribute for the tier selectors to match nor a
 * bogus property readback. An absent attribute stays absent — reflection is Lit's job, not this
 * helper's. Named for the one attribute it serves so call sites read as a ladder concern; the
 * generic form for any opt-in closed set is `optionalLiteralSetConverter().normalizeReflected`.
 */
export function normalizeReflectedOptionalSize(
  host: Element,
  value: unknown,
): LyraSize | undefined {
  return optionalSizeConverter.normalizeReflected(host, 'size', value);
}

/**
 * Setter body for an opt-in reflected `size`: normalizes `next` (an unsupported value resolves to
 * absent and strips a stale attribute), skips an unchanged write, otherwise hands the result to
 * `store` and requests the update. `store` runs BEFORE `requestUpdate`, which reads the getter.
 */
export function writeOptionalSize(
  host: Element & { requestUpdate(name: string, old: unknown): void },
  previous: LyraSize | undefined,
  next: unknown,
  store: (size: LyraSize | undefined) => void,
): void {
  const normalized = normalizeReflectedOptionalSize(host, next);
  if (previous === normalized) return;
  store(normalized);
  host.requestUpdate('size', previous);
}
