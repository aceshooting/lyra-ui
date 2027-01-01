import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { attributeOf } from '../../../internal/safe-dom-read.js';
import { property, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import { literalSetConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { tag } from '../../../internal/prefix.js';
import { activeFocusFromHost, captureFocusContinuity, deepActiveElementIn } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { collectFocusableElements } from '../../../internal/focus-traversal.js';
import { BUILDER_CHILD_EVENTS, BUILDER_CHILD_FOCUS_EVENTS, containShadowChildEvents } from '../../../internal/child-event-containment.js';
import { getDisplayNames, getNumberFormat } from '../../../internal/intl-cache.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import { styleMap } from '../../../internal/style-map.js';
import { OverlayAnchorIdentity } from '../../../internal/overlay-shared.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { PUBLIC_COLLECTION_ENTRY_LIMIT } from '../../../internal/collection-policy.js';
import { SnapshotProperty } from '../../../internal/collection-source-tracker.js';
import { projectFrozenRows, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import type { LyraMessageKey } from '../../../internal/localization-types.js';
import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { monitorIcon, moonIcon, paletteIcon, sunIcon } from '../../../internal/icons.js';
import { GEMSTONE_LABEL_KEYS } from '../../../internal/gemstone-labels.js';
import { renderGemstoneGlyph } from '../../../internal/gemstone-glyph.js';
import {
  LYRA_LOOKS,
  getLyraStyle,
  parseLyraStyleRecord,
  selectLyraLookChange,
  selectLyraStyleChange,
  setLyraStyle,
  type LyraLookEntry,
  type LyraStyle,
  type LyraStyleChangeDetail,
  type LyraStyleChoices,
  type LyraStyleField,
} from '../../../theme/theme.js';
import { GEMSTONE_KEYS, GEMSTONES, type GemstoneKey } from '../../../theme/gemstones-data.js';
import type { LyraTypographyPresetName } from '../../../theme/options/typography.js';
import type { LyraSegmentedItem } from '../../layout/segmented/segmented.class.js';
import type { SwatchPickerItem } from '../../forms/swatch-picker/swatch-picker.class.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';
import type { LyraLocaleChangeDetail } from '../../forms/locale-picker/locale-picker.class.js';
import { styles } from './style-panel.styles.js';
import { StylePanelLauncherController, type LauncherPopoverKind } from './style-panel-launcher-controller.js';
import {
  setOwnerDocumentStyle,
  isForeignStyleDocument,
  readOwnerDocumentStyle,
  rememberOwnerDocumentStyle,
  selectOwnerDocumentLookChange,
  selectOwnerDocumentStyleChange,
} from './style-panel-owner-document.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_collapse, LYRA_DEFAULT_copy, LYRA_DEFAULT_date, LYRA_DEFAULT_loading, LYRA_DEFAULT_map, LYRA_DEFAULT_navigation, LYRA_DEFAULT_popover, LYRA_DEFAULT_search, LYRA_DEFAULT_select, LYRA_DEFAULT_styleAccentAmethyst, LYRA_DEFAULT_styleAccentAquamarine, LYRA_DEFAULT_styleAccentEmerald, LYRA_DEFAULT_styleAccentHematite, LYRA_DEFAULT_styleAccentPeridot, LYRA_DEFAULT_styleAccentRuby, LYRA_DEFAULT_styleAccentSapphire, LYRA_DEFAULT_styleAccentTopaz, LYRA_DEFAULT_styleAccentTourmaline } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_styleLookData, LYRA_DEFAULT_styleLookHighContrast, LYRA_DEFAULT_styleLookLyra, LYRA_DEFAULT_styleLookMaterial, LYRA_DEFAULT_styleLookShadcn, LYRA_DEFAULT_styleLookTerminal, LYRA_DEFAULT_stylePanelAccent, LYRA_DEFAULT_stylePanelAutomatic, LYRA_DEFAULT_stylePanelChartPalette, LYRA_DEFAULT_stylePanelContrast, LYRA_DEFAULT_stylePanelContrastMore, LYRA_DEFAULT_stylePanelCustomAccent, LYRA_DEFAULT_stylePanelDensity, LYRA_DEFAULT_stylePanelDensityComfortable, LYRA_DEFAULT_stylePanelDensityCompact, LYRA_DEFAULT_stylePanelDensityTouch, LYRA_DEFAULT_stylePanelElevation, LYRA_DEFAULT_stylePanelElevationFlat, LYRA_DEFAULT_stylePanelElevationRaised, LYRA_DEFAULT_stylePanelElevationTonal, LYRA_DEFAULT_stylePanelLabel, LYRA_DEFAULT_stylePanelLook, LYRA_DEFAULT_stylePanelLookDefault, LYRA_DEFAULT_stylePanelMode, LYRA_DEFAULT_stylePanelModeDark, LYRA_DEFAULT_stylePanelModeLight, LYRA_DEFAULT_stylePanelModeSystem, LYRA_DEFAULT_stylePanelMotion, LYRA_DEFAULT_stylePanelMotionReduce, LYRA_DEFAULT_stylePanelNoAccent, LYRA_DEFAULT_stylePanelReset, LYRA_DEFAULT_stylePanelShape, LYRA_DEFAULT_stylePanelShapeRounded, LYRA_DEFAULT_stylePanelShapeSquare, LYRA_DEFAULT_stylePanelSurface, LYRA_DEFAULT_stylePanelSurfaceGlass, LYRA_DEFAULT_stylePanelSurfaceOpacity, LYRA_DEFAULT_stylePanelSurfaceSolid, LYRA_DEFAULT_stylePanelTypography, LYRA_DEFAULT_styleSelectedAccent } from '../../../internal/default-strings/utility.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/** The axes whose optional stylesheet can fail to load. */
export type LyraStylePanelFailureAxis = 'look' | 'surface' | 'density' | 'accent';

/** Presentation of the appearance controls. */
export type LyraStylePanelLayout = 'panel' | 'launcher';

/** How the colour-mode launcher control behaves in `layout="launcher"`. */
export type LyraStylePanelModeLauncher = 'toggle' | 'menu';

/** Whether the built-in appearance launchers stay separate (`none`) or collapse into one button (`compact`). */
export type LyraStylePanelLauncherCollapse = 'none' | 'compact';

/** Trigger control rendered for the collapsed design launcher when `launcher-collapse="compact"`. */
export type LyraStylePanelLauncherTrigger = 'icon' | 'button';

/** One topbar slot or built-in control group ordered by `launcher-order`. */
export type LyraStylePanelLauncherItem = 'language' | 'mode' | 'accent' | 'design' | 'end';

const STYLE_PANEL_LAYOUT = literalSetConverter<LyraStylePanelLayout>(['panel', 'launcher'], 'panel');
const STYLE_PANEL_MODE_LAUNCHER = literalSetConverter<LyraStylePanelModeLauncher>(['toggle', 'menu'], 'toggle');
const STYLE_PANEL_LAUNCHER_COLLAPSE = literalSetConverter<LyraStylePanelLauncherCollapse>(['none', 'compact'], 'none');
const STYLE_PANEL_LAUNCHER_TRIGGER = literalSetConverter<LyraStylePanelLauncherTrigger>(['icon', 'button'], 'icon');
const DEFAULT_LAUNCHER_ORDER: readonly LyraStylePanelLauncherItem[] = [
  'language', 'mode', 'accent', 'design', 'end',
];

/** One control the panel can render; `surface-opacity` is the glass opacity slider. */
export type LyraStylePanelAxis =
  | 'mode' | 'look' | 'surface' | 'surface-opacity' | 'density' | 'accent'
  | 'contrast' | 'motion' | 'shape' | 'elevation' | 'typography' | 'chart-palette' | 'custom-accent';

const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)';

const DEFAULT_STYLE_PANEL_AXES: readonly LyraStylePanelAxis[] = [
  'mode', 'look', 'surface', 'surface-opacity', 'density', 'accent',
];
const STYLE_PANEL_AXES: readonly LyraStylePanelAxis[] = [
  ...DEFAULT_STYLE_PANEL_AXES, 'contrast', 'motion', 'shape', 'elevation', 'typography', 'chart-palette', 'custom-accent',
];

/** The style fields each axis owns, which is what its reset restores. */
const AXIS_FIELDS: Readonly<Record<LyraStylePanelAxis, readonly LyraStyleField[]>> = {
  mode: ['mode'],
  look: ['look'],
  surface: ['surface'],
  'surface-opacity': ['surfaceOpacity'],
  density: ['density'],
  accent: ['accent', 'accentBackground'],
  contrast: ['contrast'],
  motion: ['motion'],
  shape: ['shape'],
  elevation: ['elevation'],
  typography: ['typography'],
  'chart-palette': ['chartPalette'],
  'custom-accent': ['accent', 'accentBackground'],
};

const STYLE_PANEL_CHILDREN = {
  'color-picker': () => import('../../lr-color-picker.js'),
  'icon-button': () => import('../../forms/icon-button/icon-button-register.js'),
  'locale-picker': () => import('../../lr-locale-picker.js'),
  popover: () => import('../../lr-popover.js'),
  tooltip: () => import('../../lr-tooltip.js'),
};
const TYPOGRAPHY_LANGUAGES: Readonly<Record<Exclude<LyraTypographyPresetName, 'system' | 'devanagari'>, string>> = {
  arabic: 'ar',
  hebrew: 'he',
  japanese: 'ja',
  korean: 'ko',
  'simplified-chinese': 'zh-Hans',
  thai: 'th',
  'traditional-chinese': 'zh-Hant',
  urdu: 'ur',
};
const CHART_SERIES_INDICES = [1, 2, 3, 4, 5, 6, 7, 8] as const;

function selectedValue(event: Event): string {
  return (event.currentTarget as HTMLElement & { value: string }).value;
}

/** Keeps known axes in author order and restores the default six when none are recognized. */
function parseAxes(value: string): readonly LyraStylePanelAxis[] {
  const axes: LyraStylePanelAxis[] = [];
  for (const token of String(value ?? '').toLowerCase().split(/\s+/)) {
    const axis = token as LyraStylePanelAxis;
    if (STYLE_PANEL_AXES.includes(axis) && !axes.includes(axis)) axes.push(axis);
  }
  return axes.length > 0 ? axes : DEFAULT_STYLE_PANEL_AXES;
}

/** Keeps known launcher items in author order and appends omitted items in default order. */
function parseLauncherOrder(value: string): readonly LyraStylePanelLauncherItem[] {
  const items: LyraStylePanelLauncherItem[] = [];
  for (const token of String(value ?? '').toLowerCase().split(/\s+/)) {
    const item = token as LyraStylePanelLauncherItem;
    if (DEFAULT_LAUNCHER_ORDER.includes(item) && !items.includes(item)) items.push(item);
  }
  if (items.length === 0) return DEFAULT_LAUNCHER_ORDER;
  for (const item of DEFAULT_LAUNCHER_ORDER) {
    if (!items.includes(item)) items.push(item);
  }
  return items;
}

/** `lr-style-error`'s detail: the pick whose optional stylesheet failed to load. */
export interface LyraStylePanelErrorDetail {
  readonly axis: LyraStylePanelFailureAxis;
  /** The picked value (empty for a reset). */
  readonly value: string;
  readonly error: unknown;
}

/**
 * `lr-style-error-clear`'s detail: the axes whose failed pick no longer applies, because the panel
 * discarded its remembered failure or the user confirmed the current choice of that axis.
 */
export interface LyraStylePanelErrorClearDetail {
  readonly axes: readonly LyraStylePanelFailureAxis[];
}

export interface LyraStylePanelEventMap {
  'lr-change': CustomEvent<LyraStyleChangeDetail>;
  'lr-style-error': CustomEvent<LyraStylePanelErrorDetail>;
  'lr-style-error-clear': CustomEvent<LyraStylePanelErrorClearDetail>;
  'lr-locale-change': CustomEvent<LyraLocaleChangeDetail>;
}

/** Unprefixed tags of the panel's own controls; focus delegation tries them in document order. */
const FOCUSABLE_CONTROL_TAGS = [
  'segmented', 'select', 'slider', 'swatch-picker', 'color-picker', 'button', 'icon-button', 'locale-picker',
] as const;
const FAILURE_AXES: readonly LyraStylePanelFailureAxis[] = ['look', 'surface', 'density', 'accent'];
const SELECT_AXES: ReadonlySet<LyraStylePanelAxis> = new Set([
  'look', 'contrast', 'motion', 'shape', 'elevation', 'typography', 'chart-palette',
]);

function isFailureAxis(value: unknown): value is LyraStylePanelFailureAxis {
  return FAILURE_AXES.includes(value as LyraStylePanelFailureAxis);
}

function projectLookEntry(entry: unknown): LyraLookEntry | undefined {
  if (!isSafeNonArrayObject(entry)) return undefined;
  const id = readOwnDataValue(entry, 'id');
  const name = readOwnDataValue(entry, 'name');
  if (typeof id !== 'string' || !id.trim() || typeof name !== 'string' || !name.trim()) return undefined;
  const labelKey = readOwnDataValue(entry, 'labelKey');
  const optional = readOwnDataValue(entry, 'optional');
  const stylesheet = readOwnDataValue(entry, 'stylesheet');
  return Object.freeze({
    id,
    name,
    ...(typeof labelKey === 'string' && labelKey.trim() ? { labelKey: labelKey as LyraMessageKey } : {}),
    optional: optional === true,
    stylesheet: typeof stylesheet === 'string' ? stylesheet : null,
  });
}

function snapshotLooks(value: unknown): readonly LyraLookEntry[] {
  if (value === LYRA_LOOKS) return LYRA_LOOKS;
  return projectFrozenRows(value, projectLookEntry, PUBLIC_COLLECTION_ENTRY_LIMIT, LYRA_LOOKS);
}

/** A promise from any window: a callable `then`, not just a property of that name. */
function isThenable<T>(value: T | PromiseLike<T> | null): value is PromiseLike<T> {
  return value !== null && typeof value === 'object' && typeof (value as { then?: unknown }).then === 'function';
}

/**
 * `<lr-style-panel>` — ready-made appearance controls bound to the document style runtime
 * (`setLyraStyle()`/`getLyraStyle()` from `theme.js`): colour mode, look, surface, glass
 * opacity, density, accent and a reset button, composed from `lr-segmented`, `lr-select`,
 * `lr-slider`, `lr-swatch-picker` and `lr-button`.
 *
 * Each control writes its own axis through `setLyraStyle()` (persisted like every other caller)
 * and the panel re-reads the style on every window `lr-style-change`, so it stays in step with
 * changes made elsewhere, including another panel or an operating-system mode flip. `axes`
 * chooses which controls render and in what order. `looks` lists the looks offered, defaulting
 * to the built-in `LYRA_LOOKS` with localized names; append an application's own entries to
 * offer them too. The reset button restores only the axes the panel shows. The glass opacity
 * slider is disabled while the surface is solid. Look, surface, density and named accent choices go
 * through `selectLyraLook()`/`selectLyraStyle()`, and reset through `selectLyraStyleDefaults()`, so
 * a page using the theme bootstrap's optional sheets loads the needed stylesheet first; a failed
 * load keeps the previous choice and the newest pick wins. Picking an axis again, including
 * re-picking its current choice, discards that axis's failed pick, as does `discardFailed()`.
 * The accessibility and design presets are opt-in axes. Typographic presets use the locale to
 * name their writing systems. Select a chart palette to preview the current series colors.
 *
 * Every label goes through the localization catalog. The child controls' own events stay inside
 * the panel; it reports user changes through one `lr-change`. A language picked in the built-in
 * launcher locale picker is reported as `lr-locale-change`.
 *
 * In `layout="launcher"` the built-in buttons (accent, light/dark and the design dialog launcher) are `lr-icon-button`s, so the `--lr-icon-button-*` colour, border and radius tokens and
 * `--lr-icon-size` set on the host reach them. Their minimum size follows `--lr-style-panel-launcher-size`,
 * falling back to any host/ancestor `--lr-icon-button-size-scope`, and then the touch-target minimum.
 *
 * The accent and light/dark popups and the design dialog build their controls when they first open
 * and keep them from then on, so a launcher that is never opened renders only its buttons.
 * @slot language - Optional language control in launcher layout. Defaults to a locale picker.
 * @slot end - Application controls after the built-in launchers. Inert while the panel is disabled.
 * @slot design-actions - Application actions at the end of the launcher's design dialog, after the
 *   reset button, such as preset export and import. Hidden when empty, inert while the panel is
 *   disabled, and not rendered in panel layout or when the launcher has no design dialog.
 * @slot axis-actions-{axis} - Optional per-axis controls (such as an inline reset or retry action)
 *   rendered immediately after the named axis control (for example `axis-actions-look` or
 *   `axis-actions-accent`). Hidden when empty and inert while the panel is disabled.
 * @method openAccentPicker - `openAccentPicker(anchor?: HTMLElement | null): Promise<boolean>` — opens the
 *   launcher's accent popover, at `anchor` when given, and returns focus to it on close.
 * @customElement lr-style-panel
 * @event lr-change - The user changed the style through this panel. `detail: LyraStyleChangeDetail`
 *   (`{ style, changed }`), the same detail as the window `lr-style-change` that change caused.
 * @event lr-style-error - An optional look, surface, density or accent stylesheet the user picked failed
 *   to load, so the control returned to the previous choice. `detail: { axis, value, error }`, non-cancelable;
 *   `value` is the picked value (empty for a reset). Call `retry()` to try the failed picks again.
 * @event lr-style-error-clear - A failed pick on these axes no longer applies, so `retry()` no longer
 *   replays it and the host can remove its error and Retry UI and drop any retry it keeps itself.
 *   `detail: { axes }`, non-cancelable. Fires when a newer pick on that axis starts, on a reset and on
 *   `discardFailed()` (each only for failures the panel remembers), and always when the user
 *   activates the current choice of that axis again, even with no remembered failure: that confirms
 *   the current choice, writes nothing and emits no `lr-change`. A retried pick that fails again
 *   reports a new `lr-style-error`.
 * @event lr-locale-change - The user picked a language in the built-in launcher locale picker, which
 *   has applied it through `setLyraLocale()`. `detail: LyraLocaleChangeDetail` (`{ value, previousValue,
 *   direction }`), so the host can set the document `lang` and `dir`. A control in `slot="language"`
 *   keeps its own events instead.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart base - The `role="group"` container holding every control.
 * @csspart mode - The colour mode `lr-segmented`.
 * @csspart look - The look `lr-select`.
 * @csspart surface - The surface `lr-segmented`.
 * @csspart surface-opacity - The glass opacity `lr-slider`, valued 0 to 1 like `surfaceOpacity` and shown
 *   as a percentage.
 * @csspart density - The density `lr-segmented`.
 * @csspart accent - The accent row, holding its caption and swatches.
 * @csspart accent-label - The accent caption.
 * @csspart accent-picker - The accent `lr-swatch-picker`.
 * @csspart contrast - The contrast preference control.
 * @csspart motion - The motion preference control.
 * @csspart shape - The shape preset control.
 * @csspart elevation - The elevation preset control.
 * @csspart typography - The typography preset control.
 * @csspart chart-palette - The chart palette control.
 * @csspart chart-palette-preview - The current categorical chart swatches.
 * @csspart custom-accent - The custom accent color picker.
 * @csspart clear-accent - The button that removes the current accent.
 * @csspart compact-trigger - The labeled `lr-button` trigger rendered when
 *   `launcher-collapse="compact"` and `launcher-trigger="button"`.
 * @csspart reset - The reset `lr-button`.
 * @cssprop [--lr-style-panel-gap=var(--lr-space-m)] - Space between the controls.
 * @cssprop [--lr-style-panel-columns=1] - Most columns the panel layout and the launcher's design
 *   dialog place their controls in; the accent row, the reset button and the design actions span
 *   them all. Unset, both keep one column.
 * @cssprop [--lr-style-panel-column-min-inline-size=var(--lr-size-12rem)] - Narrowest column: as the
 *   panel or design dialog narrows it drops columns, down to one, rather than shrink one below this.
 * @cssprop [--lr-style-panel-accent-max-inline-size=100vi] - Maximum inline size of the launcher's
 *   accent popover. Unset, the popover fits every gemstone on one row within the available space.
 * @cssprop [--lr-style-panel-dialog-max-inline-size=var(--lr-size-20rem)] -
 *   Maximum inline size of the launcher's design dialog. Raise it with `--lr-style-panel-columns` so
 *   the columns fit; an explicit `--lr-overlay-max-inline-size` on the launcher still takes
 *   precedence, and the available space still caps the dialog on narrow screens.
 * @cssprop --lr-style-panel-launcher-size - Minimum size of the built-in launcher icon buttons and
 *   locale picker trigger. When unset, preserves any host/ancestor `--lr-icon-button-size-scope`,
 *   otherwise defaulting to the touch-target minimum.
 * @cssprop [--lr-style-panel-launcher-justify=flex-start] - Main-axis alignment (`justify-content`)
 *   of the launcher row in `layout="launcher"`.
 * @cssprop [--lr-icon-size] - Inherited by the launcher glyphs: sets the size of the built-in accent, light/dark and design icons (default `1em`).
 * @status experimental
 * @since 32.0.0
 */
export class LyraStylePanel extends LyraElement<LyraStylePanelEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    collapse: LYRA_DEFAULT_collapse,
    copy: LYRA_DEFAULT_copy,
    date: LYRA_DEFAULT_date,
    loading: LYRA_DEFAULT_loading,
    map: LYRA_DEFAULT_map,
    navigation: LYRA_DEFAULT_navigation,
    popover: LYRA_DEFAULT_popover,
    search: LYRA_DEFAULT_search,
    select: LYRA_DEFAULT_select,
    styleAccentAmethyst: LYRA_DEFAULT_styleAccentAmethyst,
    styleAccentAquamarine: LYRA_DEFAULT_styleAccentAquamarine,
    styleAccentEmerald: LYRA_DEFAULT_styleAccentEmerald,
    styleAccentHematite: LYRA_DEFAULT_styleAccentHematite,
    styleAccentPeridot: LYRA_DEFAULT_styleAccentPeridot,
    styleAccentRuby: LYRA_DEFAULT_styleAccentRuby,
    styleAccentSapphire: LYRA_DEFAULT_styleAccentSapphire,
    styleAccentTopaz: LYRA_DEFAULT_styleAccentTopaz,
    styleAccentTourmaline: LYRA_DEFAULT_styleAccentTourmaline,
    styleLookData: LYRA_DEFAULT_styleLookData,
    styleLookHighContrast: LYRA_DEFAULT_styleLookHighContrast,
    styleLookLyra: LYRA_DEFAULT_styleLookLyra,
    styleLookMaterial: LYRA_DEFAULT_styleLookMaterial,
    styleLookShadcn: LYRA_DEFAULT_styleLookShadcn,
    styleLookTerminal: LYRA_DEFAULT_styleLookTerminal,
    stylePanelAccent: LYRA_DEFAULT_stylePanelAccent,
    stylePanelAutomatic: LYRA_DEFAULT_stylePanelAutomatic,
    stylePanelChartPalette: LYRA_DEFAULT_stylePanelChartPalette,
    stylePanelContrast: LYRA_DEFAULT_stylePanelContrast,
    stylePanelContrastMore: LYRA_DEFAULT_stylePanelContrastMore,
    stylePanelCustomAccent: LYRA_DEFAULT_stylePanelCustomAccent,
    stylePanelDensity: LYRA_DEFAULT_stylePanelDensity,
    stylePanelDensityComfortable: LYRA_DEFAULT_stylePanelDensityComfortable,
    stylePanelDensityCompact: LYRA_DEFAULT_stylePanelDensityCompact,
    stylePanelDensityTouch: LYRA_DEFAULT_stylePanelDensityTouch,
    stylePanelElevation: LYRA_DEFAULT_stylePanelElevation,
    stylePanelElevationFlat: LYRA_DEFAULT_stylePanelElevationFlat,
    stylePanelElevationRaised: LYRA_DEFAULT_stylePanelElevationRaised,
    stylePanelElevationTonal: LYRA_DEFAULT_stylePanelElevationTonal,
    stylePanelLabel: LYRA_DEFAULT_stylePanelLabel,
    stylePanelLook: LYRA_DEFAULT_stylePanelLook,
    stylePanelLookDefault: LYRA_DEFAULT_stylePanelLookDefault,
    stylePanelMode: LYRA_DEFAULT_stylePanelMode,
    stylePanelModeDark: LYRA_DEFAULT_stylePanelModeDark,
    stylePanelModeLight: LYRA_DEFAULT_stylePanelModeLight,
    stylePanelModeSystem: LYRA_DEFAULT_stylePanelModeSystem,
    stylePanelMotion: LYRA_DEFAULT_stylePanelMotion,
    stylePanelMotionReduce: LYRA_DEFAULT_stylePanelMotionReduce,
    stylePanelNoAccent: LYRA_DEFAULT_stylePanelNoAccent,
    stylePanelReset: LYRA_DEFAULT_stylePanelReset,
    stylePanelShape: LYRA_DEFAULT_stylePanelShape,
    stylePanelShapeRounded: LYRA_DEFAULT_stylePanelShapeRounded,
    stylePanelShapeSquare: LYRA_DEFAULT_stylePanelShapeSquare,
    stylePanelSurface: LYRA_DEFAULT_stylePanelSurface,
    stylePanelSurfaceGlass: LYRA_DEFAULT_stylePanelSurfaceGlass,
    stylePanelSurfaceOpacity: LYRA_DEFAULT_stylePanelSurfaceOpacity,
    stylePanelSurfaceSolid: LYRA_DEFAULT_stylePanelSurfaceSolid,
    stylePanelTypography: LYRA_DEFAULT_stylePanelTypography,
    styleSelectedAccent: LYRA_DEFAULT_styleSelectedAccent,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = eventCollectionSupport;

  /** Event details (including the `changed` list) are detached and frozen before dispatch. */
  protected static override readonly immutableEventDetails = Object.freeze(['lr-change', 'lr-locale-change', 'lr-style-error-clear']);

  static override styles = [LyraElement.styles, missingNoticeStyles, styles];

  /** Child value requests and change events stay inside the panel, which reports its own. */
  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    const root = super.createRenderRoot();
    containShadowChildEvents(root, [
      ...BUILDER_CHILD_EVENTS,
      ...BUILDER_CHILD_FOCUS_EVENTS,
      'lr-change-request',
      'lr-load-error',
    ]);
    return root;
  }

  /**
   * Space-separated controls to render in author order. Opt-in controls are `contrast`, `motion`,
   * `shape`, `elevation`, `typography`, `chart-palette`, and `custom-accent`. Omitting the list
   * or providing no recognized names renders the six default controls.
   * @default 'mode look surface surface-opacity density accent'
   */
  @property({ converter: declaredDefaultConverter(DEFAULT_STYLE_PANEL_AXES.join(' ')) }) axes: string = DEFAULT_STYLE_PANEL_AXES.join(' ');

  /**
   * Groups the controls in a compact topbar when set to launcher, in this order: a language picker
   * (omit it with `without-language`), a light/dark toggle, an accent popover and a design dialog
   * for the remaining axes.
   */
  @property({ reflect: true, converter: STYLE_PANEL_LAYOUT })
  layout: LyraStylePanelLayout = 'panel';

  /**
   * How the colour-mode launcher renders in `layout="launcher"`. `'toggle'` (the default) flips
   * between light and dark directly; `'menu'` opens a popover with the full Light / Dark / System
   * segmented selector so System mode remains reachable even with `axes="accent mode"`.
   */
  @property({ attribute: 'mode-launcher', reflect: true, converter: STYLE_PANEL_MODE_LAUNCHER })
  modeLauncher: LyraStylePanelModeLauncher = 'toggle';

  /**
   * Collapses the built-in appearance launchers (`mode`, `accent`, and design controls) into a
   * single trigger button opening the design popover when set to `'compact'`. `'none'` (the
   * default) keeps the separate launcher buttons.
   */
  @property({ attribute: 'launcher-collapse', reflect: true, converter: STYLE_PANEL_LAUNCHER_COLLAPSE })
  launcherCollapse: LyraStylePanelLauncherCollapse = 'none';

  /**
   * Trigger control rendered for the collapsed design launcher when `launcher-collapse="compact"`.
   * `'icon'` (the default) renders an `lr-icon-button` with a keyboard-accessible tooltip;
   * `'button'` renders a labeled `lr-button` with the palette glyph and visible label.
   */
  @property({ attribute: 'launcher-trigger', reflect: true, converter: STYLE_PANEL_LAUNCHER_TRIGGER })
  launcherTrigger: LyraStylePanelLauncherTrigger = 'icon';

  /**
   * Space-separated order of the launcher topbar items (`language`, `mode`, `accent`, `design`,
   * `end`) in `layout="launcher"`. Unlisted items follow in their default order; unknown tokens
   * and duplicates are ignored.
   * @default 'language mode accent design end'
   */
  @property({ attribute: 'launcher-order', converter: declaredDefaultConverter(DEFAULT_LAUNCHER_ORDER.join(' ')) }) launcherOrder: string = DEFAULT_LAUNCHER_ORDER.join(' ');

  /**
   * Opts the launcher's accent gemstone trigger glyph into the shared selected-gemstone halo and
   * single shine (`data-lr-gemstone-selected`) while an accent is active. Off by default.
   */
  @property({ type: Boolean, attribute: 'accent-glow', reflect: true }) accentGlow = false;

  private readonly looksSnapshot = new SnapshotProperty<readonly LyraLookEntry[]>(
    LYRA_LOOKS,
    snapshotLooks,
  );

  /** The looks the look control offers, in order. Assignment retains a bounded, frozen snapshot
   *  omitting malformed entries; non-array or unreadable inputs fall back to `LYRA_LOOKS`, while
   *  an explicit `[]` stays empty. Built-in entries show their localized name and application
   *  entries without a `labelKey` show `name`. */
  @property({ attribute: false })
  get looks(): readonly LyraLookEntry[] {
    return this.looksSnapshot.read();
  }
  set looks(value: readonly LyraLookEntry[]) {
    this.looksSnapshot.assign(this, 'looks', value);
  }

  /** Accessible name of the group. Omitted, it is the localized "Appearance". A non-blank host
   *  `aria-label` takes precedence. */
  @property({ converter: optionalStringConverter }) label?: string;

  /** Hides the reset button. */
  @property({ type: Boolean, attribute: 'without-reset', reflect: true }) withoutReset = false;

  /** Omits the launcher language slot and its default picker. */
  @property({ type: Boolean, attribute: 'without-language', reflect: true }) withoutLanguage = false;

  /** Disables every control. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** The shown style. In a browser it starts as the defaults a server renders; connecting reads the
   *  saved style, after hydration has adopted the server markup. */
  @state() private current: Readonly<LyraStyle> =
    typeof window === 'undefined' ? getLyraStyle() : parseLyraStyleRecord(null);
  /** Whether each launcher popover has opened, which builds its controls on demand. */
  @state() private modeBuilt = false;
  @state() private accentBuilt = false;
  @state() private designBuilt = false;
  /** Select axes whose full `<lr-option>` list has been hydrated on first interaction. */
  @state() private hydratedSelects: ReadonlySet<LyraStylePanelAxis> = new Set();
  private readonly slotPresence = new SlotPresenceController(this, { namedOnly: true });
  private readonly launcherPopovers = new StylePanelLauncherController(this, {
    ownChildren: STYLE_PANEL_CHILDREN,
    axes: () => parseAxes(this.axes),
    isBuilt: (kind: LauncherPopoverKind) =>
      kind === 'design' ? this.designBuilt : kind === 'mode' ? this.modeBuilt : this.accentBuilt,
    markBuilt: (kind: LauncherPopoverKind) => {
      if (kind === 'design') this.designBuilt = true;
      else if (kind === 'mode') this.modeBuilt = true;
      else this.accentBuilt = true;
    },
    hideTooltip: (triggerId: string) => this.hideLauncherTooltip(triggerId),
    renderComplete: () => super.getUpdateComplete(),
  });
  /** The popover that `openAccentPicker(anchor)` opened at an element outside this panel. */
  private anchoredPopover?: LyraPopover | undefined;
  private readonly accentAnchor = new OverlayAnchorIdentity();
  private lightDomObserver?: MutationObserver;
  private lightDomObserverSubtree = false;
  private styleChangeView?: Window;
  private gemstoneStyleDocument?: Document;
  private gemstoneStylesLoading = false;

  private readonly onStyleChange = (event: Event): void => {
    const style = (event as CustomEvent<LyraStyleChangeDetail>).detail?.style;
    if (!style) return;
    if (isForeignStyleDocument(this.ownerDocument)) rememberOwnerDocumentStyle(this.ownerDocument, style);
    this.countWrites((event as CustomEvent<LyraStyleChangeDetail>).detail.changed);
    this.current = style;
  };

  /** The owner window's operating-system scheme, which an unset mode follows without a style event. */
  private systemScheme?: MediaQueryList | undefined;

  private readonly onSystemSchemeChange = (): void => {
    if (this.current.resolvedMode === null) this.requestUpdate();
    // No style event follows in another document: the runtime that sends it serves its own only.
    else if (isForeignStyleDocument(this.ownerDocument)) this.current = this.readCurrentStyle();
  };

  private readCurrentStyle(): Readonly<LyraStyle> {
    return isForeignStyleDocument(this.ownerDocument)
      ? readOwnerDocumentStyle(this.ownerDocument)
      : getLyraStyle();
  }

  private bindOwnerStyleListeners(): void {
    this.unbindOwnerStyleListeners();
    const ownerView = this.ownerDocument.defaultView;
    if (!ownerView) return;
    this.styleChangeView = ownerView;
    ownerView.addEventListener('lr-style-change', this.onStyleChange);
    this.systemScheme = ownerView.matchMedia?.(SYSTEM_DARK_QUERY);
    this.systemScheme?.addEventListener?.('change', this.onSystemSchemeChange);
  }

  private unbindOwnerStyleListeners(): void {
    this.styleChangeView?.removeEventListener('lr-style-change', this.onStyleChange);
    this.styleChangeView = undefined;
    this.systemScheme?.removeEventListener?.('change', this.onSystemSchemeChange);
    this.systemScheme = undefined;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.syncLightDomObserver();
    // A move between documents disconnects first, so this always binds the current owner view.
    this.bindOwnerStyleListeners();
    this.updateBrowserDerivedState(() => { this.current = this.readCurrentStyle(); });
    if (this.hasUpdated) {
      this.loadOptionalControls();
      this.ensureGemstoneGlowStyles();
    }
  }

  override disconnectedCallback(): void {
    this.launcherPopovers.cancel();
    this.lightDomObserver?.disconnect();
    this.lightDomObserver = undefined;
    this.lightDomObserverSubtree = false;
    this.unbindOwnerStyleListeners();
    const popover = this.anchoredPopover;
    this.releaseAnchoredPopover();
    void popover?.hide({ focusTrigger: false });
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.launcherPopovers.cancel();
    // A pick that is loading or failed belongs to the document it was made in.
    this.discardFailed();
    if (this.isConnected) {
      this.bindOwnerStyleListeners();
      this.current = this.readCurrentStyle();
    } else {
      this.unbindOwnerStyleListeners();
    }
  }

  /** Observes only direct child additions while empty; upgrades to subtree slot watching once a child exists. */
  private syncLightDomObserver(): void {
    if (!this.isConnected) return;
    const Observer = this.ownerDocument.defaultView?.MutationObserver ?? globalThis.MutationObserver;
    if (!Observer) return;
    const hasChildren = this.firstChild !== null;
    if (this.lightDomObserver && this.lightDomObserverSubtree === hasChildren) return;
    this.lightDomObserver?.disconnect();
    this.lightDomObserver ??= new Observer(() => {
      this.syncLightDomObserver();
      this.slotPresence.invalidate();
      this.requestUpdate();
    });
    this.lightDomObserverSubtree = hasChildren;
    this.lightDomObserver.observe(
      this,
      hasChildren ? { childList: true, subtree: true, attributes: true, attributeFilter: ['slot'] } : { childList: true },
    );
  }

  protected override update(changed: PropertyValues): void {
    const focused = changed.has('axes') ? deepActiveElementIn(this.shadowRoot) : null;
    const mayRestore = isHtmlElement(focused) ? captureFocusContinuity(this) : undefined;
    super.update(changed);
    if (isHtmlElement(focused) && focused.isConnected && mayRestore?.() &&
        deepActiveElementIn(this.shadowRoot) !== focused) {
      focused.focus({ preventScroll: true });
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.disabled || this.layout !== 'launcher' || !this.launcherPopovers.isPendingConnected()) {
      this.launcherPopovers.cancel();
    }
    if (this.anchoredPopover && !this.anchoredPopover.isConnected) this.releaseAnchoredPopover();
    this.loadOptionalControls();
    this.ensureGemstoneGlowStyles();
  }

  private ensureGemstoneGlowStyles(): void {
    if (!this.accentGlow || !this.isConnected || this.gemstoneStyleDocument === this.ownerDocument || this.gemstoneStylesLoading) return;
    this.gemstoneStylesLoading = true;
    void import('../../../theme/gemstones.js').then(({ gemstoneSelectedGlyphStyles }) => {
      this.gemstoneStylesLoading = false;
      if (!this.isConnected || !this.accentGlow) return;
      if (adoptStyles(this.renderRoot as ShadowRoot, gemstoneSelectedGlyphStyles.cssText)) {
        this.gemstoneStyleDocument = this.ownerDocument;
      }
    }, () => {
      this.gemstoneStylesLoading = false;
    });
  }

  /**
   * Focuses the first enabled control in the panel's own order. Before the first render has
   * produced controls it waits for the update and then focuses, so `[autofocus]` on the panel or a
   * `focus()` call right after insertion still lands on a control.
   */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    const target = this.firstControl();
    const waitsForDefinition = target?.matches(':defined') === false;
    if (target && !waitsForDefinition) target.focus(options);
    else if (this.isUpdatePending || waitsForDefinition) {
      // Focus that moves elsewhere, or a disconnect, before the pending render or lazy upgrade
      // settles is a newer intent.
      const mayFocus = captureFocusContinuity(this);
      void this.updateComplete.then(() => {
        if (mayFocus()) this.firstControl()?.focus(options);
      });
    }
  }

  /** Removes focus from the active control inside the style panel, if any. */
  override blur(): void {
    const active = activeFocusFromHost(this);
    if (isHtmlElement(active) && composedContains(this, active)) {
      active.blur();
    }
    super.blur();
  }

  private firstControl(): HTMLElement | null {
    if (this.disabled) return null;
    const popover = tag('popover');
    const controlTags = FOCUSABLE_CONTROL_TAGS.map(name => tag(name));
    const controlSelector = controlTags.join(', ');
    const candidates = this.renderRoot?.querySelectorAll<HTMLElement>(
      `${controlSelector}, slot[name="language"], slot[name="end"]`,
    );
    for (const candidate of candidates ?? []) {
      if (candidate.closest('[inert]')) continue;
      // A closed launcher popover keeps its controls out of reach; only its trigger takes focus.
      const owner = candidate.closest<HTMLElement & { open?: boolean }>(popover);
      if (owner && !owner.open && attributeOf(candidate, 'slot') !== 'trigger') continue;
      if (candidate.localName === 'slot') {
        const assigned = (candidate as HTMLSlotElement).assignedElements({ flatten: true });
        for (const element of assigned) {
          if (!isHtmlElement(element) || element.hidden || element.closest('[inert]')) continue;
          if ((element as HTMLElement & { disabled?: boolean }).disabled) continue;
          const focusable = collectFocusableElements(element)[0];
          if (focusable) return focusable;
          if (controlTags.includes(element.localName)) return element;
        }
        continue;
      }
      if ((candidate as HTMLElement & { disabled?: boolean }).disabled) continue;
      // Fallback content of a slot the application filled is not rendered.
      const slot = candidate.closest('slot');
      if (slot && slot.assignedNodes().length > 0) continue;
      return candidate;
    }
    return null;
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  private loadOptionalControls(): void {
    if (!this.isConnected) return;
    if (this.launcherPopovers.isPreparing) return;
    if (
      this.layout !== 'launcher' ||
      this.designBuilt ||
      this.modeBuilt ||
      this.accentBuilt ||
      (this.launcherCollapse === 'compact' && this.launcherTrigger === 'button')
    ) {
      ensureLazyChildren(this, 'style-panel', true);
    }
    if (this.layout === 'launcher' || parseAxes(this.axes).includes('custom-accent')) {
      ensureLazyChildren(this, STYLE_PANEL_CHILDREN, true);
    }
  }

  /** Runs one style write and re-emits the owner-view change it caused as this panel's `lr-change`. */
  private commit(write: () => void): void {
    if (this.disabled) return;
    let detail: LyraStyleChangeDetail | undefined;
    const capture = (event: Event): void => {
      detail = (event as CustomEvent<LyraStyleChangeDetail>).detail;
    };
    const ownerView = this.ownerDocument.defaultView;
    ownerView?.addEventListener('lr-style-change', capture);
    try {
      write();
    } finally {
      ownerView?.removeEventListener('lr-style-change', capture);
    }
    if (detail && detail.changed.length > 0 && this.isConnected) this.emit('lr-change', detail);
  }

  /** Per failure axis, the generation of its newest pick; a rejection from an older one is stale. */
  private readonly pickGenerations = new Map<LyraStylePanelFailureAxis, number>();

  /** Per style field, how often it was written or picked, so a retried reset can spare newer choices. */
  private readonly fieldWrites = new Map<string, number>();

  private countWrites(fields: Iterable<string>): void {
    for (const field of fields) this.fieldWrites.set(field, (this.fieldWrites.get(field) ?? 0) + 1);
  }

  private timesDisabled = 0;

  // Counted at the write: a pick made after the panel is enabled again in the same task is a new one.
  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === 'disabled' && args[1] === false && this.disabled) this.timesDisabled += 1;
    super.requestUpdate(...args);
  }

  /** For a new pick: whether it still counts. One whose stylesheet arrives after the panel was disabled is
   *  dropped, also if the panel is enabled again by then. */
  private pickCheck(): () => boolean {
    const { timesDisabled } = this;
    return () => timesDisabled === this.timesDisabled;
  }

  /** Starts a pick of `axes` and returns a check that it is still the newest pick of `axis`. */
  private startPick(axes: readonly string[]): (axis: LyraStylePanelFailureAxis) => boolean {
    this.countWrites(axes);
    const wanted = this.pickCheck();
    const started = new Map<LyraStylePanelFailureAxis, number>();
    for (const axis of axes) {
      if (!isFailureAxis(axis)) continue;
      const generation = (this.pickGenerations.get(axis) ?? 0) + 1;
      this.pickGenerations.set(axis, generation);
      started.set(axis, generation);
    }
    return axis => wanted() && started.get(axis) === this.pickGenerations.get(axis);
  }

  private set(choices: LyraStyleChoices): void {
    if (this.disabled) return;
    this.startPick(Object.keys(choices));
    // A direct write (the custom accent controls) is a newer pick of the failure axes it names.
    this.forgetFailures(Object.keys(choices));
    if (isForeignStyleDocument(this.ownerDocument)) {
      const detail = setOwnerDocumentStyle(this.ownerDocument, choices);
      this.current = detail.style;
      if (detail.changed.length > 0 && this.isConnected) this.emit('lr-change', detail);
      return;
    }
    this.commit(() => setLyraStyle(choices));
  }

  /**
   * Writes axes that may need an optional stylesheet through `selectLyraStyle()`, which loads it
   * first. A failed or superseded load leaves the previous choice and re-renders the control.
   */
  private select(selection: Parameters<typeof selectLyraStyleChange>[0]): void {
    if (this.disabled) return;
    const fields = 'choices' in selection ? Object.keys(selection.choices) : selection.fields;
    const axes = fields.filter(isFailureAxis);
    const newest = this.startPick(fields);
    const writes = new Map(this.fieldWrites);
    this.forgetFailures(axes);
    const startDocument = this.ownerDocument;
    const finish = (detail: LyraStyleChangeDetail | null): void => {
      if (this.ownerDocument !== startDocument) return;
      if (detail) this.current = detail.style;
      if (detail?.changed.length && this.isConnected) this.emit('lr-change', detail);
      else this.requestUpdate();
    };
    const result = isForeignStyleDocument(this.ownerDocument)
      ? selectOwnerDocumentStyleChange(this.ownerDocument, selection, this.pickCheck())
      : selectLyraStyleChange(selection, this.pickCheck());
    if (isThenable(result)) {
      void result.then(finish, (error: unknown) => {
        const named = (error as { axis?: unknown } | null)?.axis;
        const axis = isFailureAxis(named) ? named : axes[0];
        const picked = 'choices' in selection && axis ? (selection.choices as Record<string, unknown>)[axis] : undefined;
        if (axis && newest(axis)) {
          this.reportFailure(axis, typeof picked === 'string' ? picked : '', error, () => this.select('choices' in selection
            ? selection
            // A field chosen since the failed reset keeps its newer value.
            : { fields: selection.fields.filter(field => field === axis || writes.get(field) === this.fieldWrites.get(field)) }));
        }
        finish(null);
      });
    } else finish(result);
  }

  private readonly failures = new Map<LyraStylePanelFailureAxis, () => void>();

  private reportFailure(axis: LyraStylePanelFailureAxis, value: string, error: unknown, retry: () => void): void {
    // Nobody hears of a failure while the panel is out of the page, so none is kept for retry().
    if (!this.isConnected) return;
    this.failures.set(axis, retry);
    this.emit('lr-style-error', { axis, value, error });
  }

  /**
   * Tries again the picks whose optional stylesheet failed to load (all of them, or just `axis`).
   * A pick that now loads is applied and reported through `lr-change`; one that fails again
   * reports `lr-style-error` again.
   */
  retry(axis?: LyraStylePanelFailureAxis): void {
    for (const [failed, again] of [...this.failures]) {
      if (axis === undefined || axis === failed) again();
    }
  }

  /**
   * Forgets the picks whose optional stylesheet failed to load (all of them, or just `axis`), so
   * `retry()` no longer replays them, and reports the forgotten axes through `lr-style-error-clear`.
   * The current style is left as it is. Does nothing when no such pick is remembered.
   */
  discardFailed(axis?: LyraStylePanelFailureAxis): void {
    this.startPick(axis === undefined ? FAILURE_AXES : [axis]);
    this.forgetFailures(axis === undefined ? [...this.failures.keys()] : [axis]);
  }

  /** Drops the remembered failures of `axes` (other names are ignored) and reports the ones it dropped. */
  private forgetFailures(axes: readonly string[]): void {
    const cleared = axes.filter((axis) => this.failures.delete(axis as LyraStylePanelFailureAxis)) as LyraStylePanelFailureAxis[];
    if (cleared.length > 0 && this.isConnected) this.emit('lr-style-error-clear', { axes: cleared });
  }

  /**
   * An activation of `value` on an axis control that leaves the selection where it was (a click,
   * or Enter/Space, on the current choice) is an explicit pick of that choice, so it discards the
   * axis's failed pick. A moving pick already did so through its change.
   */
  private onAxisActivate(axis: LyraStylePanelFailureAxis, current: string | null, event: CustomEvent<{ value: string }>): void {
    // Re-picking the current choice confirms it, whoever owns a failed pick for that axis: the panel
    // forgets its own, and the event always fires so a host can drop the retries it keeps itself.
    if (this.disabled || event.detail.value !== current) return;
    this.startPick([axis]);
    this.failures.delete(axis);
    if (this.isConnected) this.emit('lr-style-error-clear', { axes: [axis] });
  }

  private readonly onModeChange = (event: CustomEvent<{ value: string }>): void => {
    this.set({ mode: event.detail.value as LyraStyle['mode'] });
  };

  private readonly onLookChange = (event: Event): void => {
    if (this.disabled) return;
    const value = (event.target as HTMLElement & { value: string }).value;
    if (value) this.selectLook(value);
  };

  private selectLook(value: string): void {
    if (this.disabled) return;
    const startDocument = this.ownerDocument;
    const notify = (detail: LyraStyleChangeDetail | null) => {
      if (this.ownerDocument !== startDocument) return;
      if (detail && this.isConnected) this.emit('lr-change', detail);
      else this.requestUpdate();
    };
    const newest = this.startPick(['look']);
    this.forgetFailures(['look']);
    const fail = (error: unknown): void => {
      if (newest('look')) this.reportFailure('look', value, error, () => this.selectLook(value));
    };
    const failed = (): void => fail(new Error('Could not load the look stylesheet.'));
    const result = isForeignStyleDocument(this.ownerDocument)
      ? selectOwnerDocumentLookChange(this.ownerDocument, value, failed, this.pickCheck())
      : selectLyraLookChange(value, failed, this.pickCheck());
    if (isThenable(result)) {
      void result.then(notify, (error: unknown) => {
        fail(error);
        notify(null);
      });
    } else notify(result);
  }

  private readonly onSurfaceChange = (event: CustomEvent<{ value: string }>): void => {
    const surface = event.detail.value as LyraStyle['surface'];
    this.select({ choices: { surface } });
  };

  private readonly onOpacityChange = (event: Event): void => {
    this.set({ surfaceOpacity: (event.target as HTMLElement & { valueAsNumber: number }).valueAsNumber });
  };

  private readonly onDensityChange = (event: CustomEvent<{ value: string }>): void => {
    const density = event.detail.value as LyraStyle['density'];
    this.select({ choices: { density } });
  };

  private readonly onAccentChange = (event: CustomEvent<{ value: string }>): void => {
    const accent = event.detail.value as GemstoneKey;
    this.select({ choices: { accent } });
  };

  private readonly onLanguageChange = (event: CustomEvent<LyraLocaleChangeDetail>): void => {
    const { value, previousValue, direction } = event.detail;
    this.emit('lr-locale-change', { value, previousValue, direction });
  };

  private readonly onReset = (): void => {
    const fields = parseAxes(this.axes).flatMap((axis) => AXIS_FIELDS[axis]);
    // Profile defaults can name an optional sheet (Glass, a named accent), so load it first.
    this.select({ fields });
  };

  private readonly onClearAccent = (): void => {
    this.set({ accent: null });
  };

  private readonly onModeToggleClick = (): void => {
    this.launcherPopovers.cancel();
    const { resolvedMode } = this.current;
    const dark = resolvedMode === 'dark' || (resolvedMode === null && this.systemPrefersDark());
    this.set({ mode: dark ? 'light' : 'dark' });
  };

  private readonly onCustomAccentChange = (event: CustomEvent<{ value: string }>): void => {
    this.set({ accent: event.detail.value || null });
  };

  private readonly onContrastChange = (event: Event): void => {
    this.set({ contrast: selectedValue(event) as LyraStyle['contrast'] });
  };

  private readonly onMotionChange = (event: Event): void => {
    this.set({ motion: selectedValue(event) as LyraStyle['motion'] });
  };

  private readonly onShapeChange = (event: Event): void => {
    const value = selectedValue(event);
    this.set({ shape: value === 'default' ? null : value as LyraStyle['shape'] });
  };

  private readonly onElevationChange = (event: Event): void => {
    const value = selectedValue(event);
    this.set({ elevation: value === 'default' ? null : value as LyraStyle['elevation'] });
  };

  private readonly onTypographyChange = (event: Event): void => {
    this.set({ typography: selectedValue(event) as LyraStyle['typography'] });
  };

  private readonly onChartPaletteChange = (event: Event): void => {
    this.set({ chartPalette: selectedValue(event) as LyraStyle['chartPalette'] });
  };

  private readonly onAxisActivateDelegated = (event: CustomEvent<{ value: string }>): void => {
    const part = (event.target as Element | null)?.getAttribute('part');
    if (part === 'look') this.onAxisActivate('look', this.current.look, event);
    else if (part === 'surface') this.onAxisActivate('surface', this.current.surface, event);
    else if (part === 'density') this.onAxisActivate('density', this.current.density, event);
    else if (part === 'accent-picker') this.onAxisActivate('accent', this.current.accentName, event);
  };

  private hydrateSelectAxis(axis: LyraStylePanelAxis): void {
    if (this.hydratedSelects.has(axis)) return;
    const next = new Set(this.hydratedSelects);
    next.add(axis);
    this.hydratedSelects = next;
  }

  private readonly onSelectInteraction = (event: Event): void => {
    const target = event.target as Element | null;
    const select = target?.closest?.<HTMLElement>(tag('select'));
    const axis = select?.getAttribute('part') as LyraStylePanelAxis | null;
    if (axis && SELECT_AXES.has(axis)) this.hydrateSelectAxis(axis);
  };

  private renderDeferredSelectOptions(
    axis: LyraStylePanelAxis,
    selected: string,
    entries: readonly (readonly [string, string])[],
  ): TemplateResult[] {
    const visible = this.hydratedSelects.has(axis)
      ? entries
      : entries.filter(([value]) => value === selected);
    return visible.map(([value, label]) => html`<lr-option value=${value}>${label}</lr-option>`);
  }

  private readonly formatOpacity = (value: number): string =>
    getNumberFormat(this.effectiveLocale, { style: 'percent', maximumFractionDigits: 0 }).format(value);

  private lookLabel(entry: LyraLookEntry): string {
    return entry.labelKey ? this.localize(entry.labelKey) : entry.name;
  }

  private gemstoneName(key: GemstoneKey): string {
    return this.localize(GEMSTONE_LABEL_KEYS[key]);
  }

  private accentLabel(): string {
    const { accent, accentName } = this.current;
    if (this.layout !== 'launcher') return this.localize('stylePanelAccent');
    const name = accentName
      ? this.gemstoneName(accentName)
      : typeof accent === 'string' && accent.trim()
        ? this.localize('stylePanelCustomAccent')
        : this.localize('stylePanelNoAccent');
    return this.localize('styleSelectedAccent', undefined, { name });
  }

  private readonly itemCache = new Map<string, { readonly signature: string; readonly items: readonly object[] }>();

  /**
   * The items of a segmented or swatch control, reused while their labels are unchanged: those
   * controls skip re-snapshotting and re-rendering an identical array, so an unrelated write (a
   * slider drag) does not rebuild every sibling control.
   */
  private cachedItems<T extends object>(key: string, labels: readonly string[], build: (labels: readonly string[]) => T[]): T[] {
    const signature = labels.join('\u0000');
    const hit = this.itemCache.get(key);
    if (hit?.signature === signature) return hit.items as T[];
    const items = build(labels);
    this.itemCache.set(key, { signature, items });
    return items;
  }

  private renderTypographyOptions(selected: string): TemplateResult {
    const hydrated = this.hydratedSelects.has('typography');
    const entries: Array<readonly [string, string]> = [];
    if (hydrated || selected === 'automatic') entries.push(['automatic', this.localize('stylePanelAutomatic')]);
    if (hydrated || selected === 'system') entries.push(['system', this.localize('stylePanelModeSystem')]);
    if (hydrated || selected === 'devanagari') {
      const scripts = getDisplayNames(this.effectiveLocale, { type: 'script' });
      entries.push(['devanagari', scripts.of('Deva') ?? 'Deva']);
    }
    if (hydrated || Object.hasOwn(TYPOGRAPHY_LANGUAGES, selected)) {
      const names = getDisplayNames(this.effectiveLocale, { type: 'language' });
      for (const [id, language] of Object.entries(TYPOGRAPHY_LANGUAGES)) {
        if (hydrated || id === selected) entries.push([id, names.of(language) ?? id]);
      }
    }
    return html`${entries.map(([value, label]) => html`<lr-option value=${value}>${label}</lr-option>`)}`;
  }

  private renderAxisActionsSlot(axis: LyraStylePanelAxis): TemplateResult | typeof nothing {
    const slotName = `axis-actions-${axis}`;
    if (!this.slotPresence.has(slotName)) return nothing;
    return html`<div class="axis-actions" ?inert=${this.disabled}><slot name=${slotName}></slot></div>`;
  }

  private renderAxis(axis: LyraStylePanelAxis, axes: readonly LyraStylePanelAxis[]): TemplateResult {
    const style = this.current;
    const topLayer = this.layout === 'launcher';
    const control = this.renderAxisControl(axis, axes, style, topLayer);
    if (axis === 'accent') return control;
    return html`${control}${this.renderAxisActionsSlot(axis)}`;
  }

  private renderAxisControl(
    axis: LyraStylePanelAxis,
    axes: readonly LyraStylePanelAxis[],
    style: Readonly<LyraStyle>,
    topLayer: boolean,
  ): TemplateResult {
    switch (axis) {
      case 'mode': {
        const items = this.cachedItems<LyraSegmentedItem>('mode', [
          this.localize('stylePanelModeLight'), this.localize('stylePanelModeDark'), this.localize('stylePanelModeSystem'),
        ], ([light, dark, system]) => [
          { value: 'light', label: light!, icon: sunIcon() },
          { value: 'dark', label: dark!, icon: moonIcon() },
          { value: 'system', label: system!, icon: monitorIcon() },
        ]);
        return html`<lr-segmented .strings=${this.strings} part="mode" label-display="visible" .label=${this.localize('stylePanelMode')}
          .items=${items} .value=${live(style.mode === 'unset' ? '' : style.mode)} .disabled=${this.disabled}
          @lr-change=${this.onModeChange}></lr-segmented>`;
      }
      case 'look':
        return html`<lr-select .strings=${this.strings} part="look" .label=${this.localize('stylePanelLook')} .value=${live(style.look)}
          ?top-layer=${topLayer} .disabled=${this.disabled} @lr-change=${this.onLookChange}
        >${this.renderDeferredSelectOptions('look', style.look, this.looks.map((entry) => [entry.id, this.lookLabel(entry)] as const))}</lr-select>`;
      case 'surface': {
        const items = this.cachedItems<LyraSegmentedItem>('surface', [
          this.localize('stylePanelSurfaceSolid'), this.localize('stylePanelSurfaceGlass'),
        ], ([solid, glass]) => [
          { value: 'solid', label: solid! },
          { value: 'glass', label: glass! },
        ]);
        return html`<lr-segmented .strings=${this.strings} part="surface" label-display="visible" .label=${this.localize('stylePanelSurface')}
          .items=${items} .value=${live(style.surface)} .disabled=${this.disabled}
          @lr-change=${this.onSurfaceChange}></lr-segmented>`;
      }
      case 'surface-opacity':
        return html`<lr-slider .strings=${this.strings} part="surface-opacity" .label=${this.localize('stylePanelSurfaceOpacity')}
          .min=${0} .max=${1} .step=${0.01} .value=${live(style.surfaceOpacity)}
          .valueFormatter=${this.formatOpacity} .withValue=${true} value-display="formatted" value-placement="label"
          .disabled=${this.disabled || style.surface !== 'glass'}
          @lr-change=${this.onOpacityChange}></lr-slider>`;
      case 'density': {
        const items = this.cachedItems<LyraSegmentedItem>('density', [
          this.localize('stylePanelDensityCompact'), this.localize('stylePanelDensityComfortable'),
          this.localize('stylePanelDensityTouch'),
        ], ([compact, comfortable, touch]) => [
          { value: 'compact', label: compact! },
          { value: 'comfortable', label: comfortable! },
          { value: 'touch', label: touch! },
        ]);
        return html`<lr-segmented .strings=${this.strings} part="density" label-display="visible" .label=${this.localize('stylePanelDensity')}
          .items=${items} .value=${live(style.density)} .disabled=${this.disabled}
          @lr-change=${this.onDensityChange}></lr-segmented>`;
      }
      case 'accent': {
        const label = this.accentLabel();
        const items = this.cachedItems<SwatchPickerItem>('accent', GEMSTONE_KEYS.map(key => this.gemstoneName(key)),
          names => GEMSTONE_KEYS.map((key, index) => ({
            value: key, color: GEMSTONES[key].fill, label: names[index]!, gemstone: key,
          })));
        const showClear = !axes.includes('custom-accent') || (this.layout === 'launcher' && this.launcherCollapse !== 'compact');
        return html`<div part="accent"><div class="accent-header"><span part="accent-label" aria-hidden="true">${label}</span>${showClear
          ? html`<lr-button .strings=${this.strings} part="clear-accent" size="s" appearance="plain" .disabled=${this.disabled}
              @click=${this.onClearAccent}>${this.localize('stylePanelNoAccent')}</lr-button>`
          : nothing}</div><lr-swatch-picker
          .strings=${this.strings} part="accent-picker" mode="gemstone" aria-label=${label} .items=${items}
          .value=${live(style.accentName)} .disabled=${this.disabled}
          @lr-change=${this.onAccentChange}></lr-swatch-picker>${this.renderAxisActionsSlot('accent')}</div>`;
      }
      case 'contrast': {
        const selected = style.contrast ?? 'system';
        return html`<lr-select .strings=${this.strings} part="contrast" ?top-layer=${topLayer}
          .label=${this.localize('stylePanelContrast')} .value=${live(selected)} .disabled=${this.disabled}
          @lr-change=${this.onContrastChange}
        >${this.renderDeferredSelectOptions('contrast', selected, [
          ['system', this.localize('stylePanelModeSystem')],
          ['more', this.localize('stylePanelContrastMore')],
        ])}</lr-select>`;
      }
      case 'motion': {
        const selected = style.motion ?? 'system';
        return html`<lr-select .strings=${this.strings} part="motion" ?top-layer=${topLayer}
          .label=${this.localize('stylePanelMotion')} .value=${live(selected)} .disabled=${this.disabled}
          @lr-change=${this.onMotionChange}
        >${this.renderDeferredSelectOptions('motion', selected, [
          ['system', this.localize('stylePanelModeSystem')],
          ['reduce', this.localize('stylePanelMotionReduce')],
        ])}</lr-select>`;
      }
      case 'shape': {
        const selected = style.shape ?? 'default';
        return html`<lr-select .strings=${this.strings} part="shape" ?top-layer=${topLayer}
          .label=${this.localize('stylePanelShape')} .value=${live(selected)} .disabled=${this.disabled}
          @lr-change=${this.onShapeChange}
        >${this.renderDeferredSelectOptions('shape', selected, [
          ['default', this.localize('stylePanelLookDefault')],
          ['rounded', this.localize('stylePanelShapeRounded')],
          ['square', this.localize('stylePanelShapeSquare')],
        ])}</lr-select>`;
      }
      case 'elevation': {
        const selected = style.elevation ?? 'default';
        return html`<lr-select .strings=${this.strings} part="elevation" ?top-layer=${topLayer}
          .label=${this.localize('stylePanelElevation')} .value=${live(selected)} .disabled=${this.disabled}
          @lr-change=${this.onElevationChange}
        >${this.renderDeferredSelectOptions('elevation', selected, [
          ['default', this.localize('stylePanelLookDefault')],
          ['flat', this.localize('stylePanelElevationFlat')],
          ['raised', this.localize('stylePanelElevationRaised')],
          ['tonal', this.localize('stylePanelElevationTonal')],
        ])}</lr-select>`;
      }
      case 'typography': {
        const selected = style.typography ?? 'automatic';
        return html`<lr-select .strings=${this.strings} part="typography" ?top-layer=${topLayer}
          .label=${this.localize('stylePanelTypography')} .value=${live(selected)} .disabled=${this.disabled}
          @lr-change=${this.onTypographyChange}
        >${this.renderTypographyOptions(selected)}</lr-select>`;
      }
      case 'chart-palette': {
        const selected = style.chartPalette ?? 'automatic';
        return html`<div class="palette-control"><lr-select .strings=${this.strings} part="chart-palette" ?top-layer=${topLayer}
          .label=${this.localize('stylePanelChartPalette')} .value=${live(selected)} .disabled=${this.disabled}
          @lr-change=${this.onChartPaletteChange}
        >${this.renderDeferredSelectOptions('chart-palette', selected, [
          ['automatic', this.localize('stylePanelAutomatic')],
          ['lyra', this.localize('styleLookLyra')],
          ['shadcn', this.localize('styleLookShadcn')],
          ['material', this.localize('styleLookMaterial')],
        ])}</lr-select><div part="chart-palette-preview" aria-hidden="true">${CHART_SERIES_INDICES.map(index => html`<span style=${styleMap({
          '--_lr-style-panel-series-color': `var(--lr-color-chart-${index})`,
        })}></span>`)}</div></div>`;
      }
      case 'custom-accent': {
        const accent = style.accentName
          ? GEMSTONES[style.accentName].fill
          : typeof style.accent === 'string' ? style.accent : '';
        return html`<div class="custom-accent"><lr-color-picker .strings=${this.strings} part="custom-accent" ?top-layer=${topLayer} with-label
          .label=${this.localize('stylePanelCustomAccent')} .value=${live(accent)} .disabled=${this.disabled}
          @lr-change=${this.onCustomAccentChange}></lr-color-picker><lr-button .strings=${this.strings} part="clear-accent" .disabled=${this.disabled}
          @click=${this.onClearAccent}>${this.localize('stylePanelNoAccent')}</lr-button></div>`;
      }
    }
  }

  /** The operating-system scheme, except while hydrating server markup: a server cannot read it,
   *  so that render reproduces the server's light launcher and the corrective render after
   *  hydration reads the browser. */
  private systemPrefersDark(): boolean {
    if (this.renderSlotPresence(false)) return false;
    return Boolean(this.ownerDocument.defaultView?.matchMedia?.(SYSTEM_DARK_QUERY).matches);
  }

  private hideLauncherTooltip(triggerId: string): void {
    const tooltip = this.renderRoot.querySelector<HTMLElement & { open?: boolean }>(
      `${tag('tooltip')}[for="${triggerId}"]`,
    );
    if (tooltip?.open) tooltip.open = false;
  }

  private renderLaunchers(axes: readonly LyraStylePanelAxis[], groupName: string): TemplateResult {
    const { accent, accentName, mode, resolvedMode } = this.current;
    const dark = resolvedMode === 'dark' ||
      (resolvedMode === null && this.systemPrefersDark());
    const nextMode = dark ? 'light' : 'dark';
    const nextModeLabel = nextMode === 'dark' ? this.localize('stylePanelModeDark') : this.localize('stylePanelModeLight');
    const designLabel = this.label?.trim() ? this.label : this.localize('stylePanelLabel');
    const compact = this.launcherCollapse === 'compact';
    const labeledCompactTrigger = compact && this.launcherTrigger === 'button';
    // Accent and mode have their own launchers unless collapsed into one compact trigger.
    // The dialog keeps the mode selector for System when mode uses the direct toggle, and is
    // omitted when it would hold nothing the separate launchers do not already offer.
    const designAxes = compact
      ? axes
      : axes.filter(axis => axis !== 'accent' && (this.modeLauncher !== 'menu' || axis !== 'mode'));
    const withDesign = compact
      ? axes.length > 0
      : designAxes.some(axis => axis !== 'mode');
    const reset = this.withoutReset ? nothing : this.renderReset();
    const tooltips: Array<{ id: string; label: string }> = [];
    const popup = (
      id: string,
      label: string,
      icon: TemplateResult,
      content: unknown,
      kind = '',
      labeledButton = false,
    ) => {
      if (!labeledButton) tooltips.push({ id, label });
      const loading = this.launcherPopovers.loadingTriggerId === id;
      return html`<lr-popover
        class=${kind} data-trigger-id=${id} .strings=${this.strings} trigger="manual" top-layer placement="bottom-end" popup-role="dialog" aria-label=${label} .disabled=${this.disabled}
        @lr-show=${this.launcherPopovers.onPopoverShow} @lr-after-hide=${this.onLauncherPopoverHidden}
      >${labeledButton
        ? html`<lr-button .strings=${this.strings} id=${id} part="compact-trigger" slot="trigger" appearance="plain" .disabled=${this.disabled} aria-busy=${loading ? 'true' : 'false'} ?data-loading=${loading} @click=${this.launcherPopovers.onTriggerClick} @keydown=${this.launcherPopovers.onTriggerKeyDown} @pointerenter=${this.launcherPopovers.onTriggerIntent} @focusin=${this.launcherPopovers.onTriggerIntent}><span class="trigger-icon" slot="start" aria-hidden="true">${icon}</span>${label}</lr-button>`
        : html`<lr-icon-button .strings=${this.strings} id=${id} slot="trigger" label=${label} .disabled=${this.disabled} aria-busy=${loading ? 'true' : 'false'} ?data-loading=${loading} @click=${this.launcherPopovers.onTriggerClick} @keydown=${this.launcherPopovers.onTriggerKeyDown} @pointerenter=${this.launcherPopovers.onTriggerIntent} @focusin=${this.launcherPopovers.onTriggerIntent}>${icon}</lr-icon-button>`}<div class="controls">${content}</div></lr-popover>`;
    };
    const modeIcon = mode === 'system' || mode === 'unset'
      ? monitorIcon()
      : dark
        ? moonIcon()
        : sunIcon();
    const accentFill = accentName
      ? GEMSTONES[accentName].fill
      : typeof accent === 'string' && accent.trim() ? accent : undefined;
    const glowActive = this.accentGlow && Boolean(accentFill);
    const items: Record<LyraStylePanelLauncherItem, () => unknown> = {
      language: () => this.withoutLanguage ? nothing : html`<span ?inert=${this.disabled}><slot name="language"><lr-locale-picker
        locale=${this.locale} .strings=${this.strings} top-layer appearance="plain" trigger-display="flag" option-display="label"
        .value=${this.effectiveLocale} .disabled=${this.disabled}
        @lr-change=${this.onLanguageChange}></lr-locale-picker></slot></span>`,
      mode: () => {
        if (compact || !axes.includes('mode')) return nothing;
        if (this.modeLauncher === 'menu') {
          return popup(
            'mode-trigger',
            this.localize('stylePanelMode'),
            modeIcon,
            this.modeBuilt ? this.renderAxis('mode', axes) : nothing,
            'mode-popover',
          );
        }
        tooltips.push({ id: 'mode-trigger', label: nextModeLabel });
        return html`<lr-icon-button
          .strings=${this.strings}
          id="mode-trigger" label=${nextModeLabel}
          .disabled=${this.disabled} @click=${this.onModeToggleClick}
        >${nextMode === 'dark' ? moonIcon() : sunIcon()}</lr-icon-button>`;
      },
      accent: () => (!compact && axes.includes('accent')
        ? popup(
            'accent-trigger',
            this.accentLabel(),
            html`<span class="accent-glyph" ?data-lr-gemstone-selected=${glowActive}>${renderGemstoneGlyph(accentFill)}</span>`,
            this.accentBuilt ? this.renderAxis('accent', axes) : nothing,
            'accent-popover',
          )
        : nothing),
      design: () => (withDesign
        ? popup(
            'design-trigger',
            designLabel,
            paletteIcon(),
            html`${this.designBuilt ? html`${repeat(designAxes, axis => axis, axis => this.renderAxis(axis, axes))}${reset}` : nothing}<div
              class="design-actions" ?hidden=${!this.slotPresence.has('design-actions')} ?inert=${this.disabled}
            ><slot name="design-actions"></slot></div>`,
            'design-popover',
            labeledCompactTrigger,
          )
        : nothing),
      end: () => html`<span class="launcher-end" ?inert=${this.disabled}><slot name="end"></slot></span>`,
    };
    const rendered = parseLauncherOrder(this.launcherOrder).map(item => items[item]());
    return html`<div part="base" class="launchers" role="group"
      aria-label=${groupName}
      @pointerdown=${this.onSelectInteraction}
      @focusin=${this.onSelectInteraction}
      @keydown=${this.onSelectInteraction}
      @lr-show=${this.onSelectInteraction}
      @lr-activate=${this.onAxisActivateDelegated}>${rendered}${renderMissingNotice(this)}</div>${tooltips.map(({ id, label }) =>
      html`<lr-tooltip class="launcher-tooltip" for=${id} content=${label} label-mode="none" top-layer .disabled=${this.disabled} .strings=${this.strings}></lr-tooltip>`)}`;
  }

  private readonly onLauncherPopoverHidden = (event: Event): void => {
    if (event.target === this.anchoredPopover) this.releaseAnchoredPopover();
  };

  /** Gives a popover opened at an outside element back to its own launcher button. */
  private releaseAnchoredPopover(): void {
    const popover = this.anchoredPopover;
    this.anchoredPopover = undefined;
    this.accentAnchor.stop();
    this.removeAttribute('data-accent-only');
    if (!popover) return;
    popover.removeAttribute('data-anchored');
    popover.anchor = null;
  }

  /**
   * Opens the accent popover of `layout="launcher"` and moves focus to the gemstones; with
   * `launcher-collapse="compact"` it opens the design dialog that holds them. With `anchor`, an
   * element such as the trigger of an overflow menu, the popover opens beside that element, also while
   * the panel itself is hidden, and closing returns focus there. The popover closes when the panel or
   * the anchor leaves the document. The panel must not sit in a hidden ancestor. Resolves to whether the
   * popover opened: `false` while disabled, in the panel layout, without the `accent` axis, and when the
   * anchor, or without one the panel's own button, is not visible.
   */
  async openAccentPicker(anchor?: HTMLElement | null): Promise<boolean> {
    await this.updateComplete;
    const popover = this.renderRoot.querySelector<LyraPopover>(
      this.launcherCollapse === 'compact' ? '.design-popover' : '.accent-popover',
    );
    if (!popover || this.disabled || !this.isConnected || !parseAxes(this.axes).includes('accent')) return false;
    const target = anchor ?? popover.querySelector<HTMLElement>('[slot="trigger"]');
    // An element without a box would put the popover in the corner of the window.
    if (!target?.isConnected || !target.getClientRects().length ||
        getComputedStyle(target).visibility !== 'visible') return false;
    const prepared = await this.launcherPopovers.prepareForOpen(popover, anchor == null);
    if (!prepared || this.disabled || !this.isConnected || !this.renderRoot.contains(popover) ||
        !parseAxes(this.axes).includes('accent') || !target.isConnected || !target.getClientRects().length ||
        getComputedStyle(target).visibility !== 'visible') return false;
    if (anchor) {
      if (this.anchoredPopover !== popover) this.releaseAnchoredPopover();
      this.anchoredPopover = popover;
      popover.anchor = anchor;
      popover.toggleAttribute('data-anchored', true);
      this.accentAnchor.observe(this, anchor, '', () => popover.anchor, (removed) => {
        if (!removed) return;
        // A disabled popover closes without a veto: nothing is left to open beside.
        const { disabled } = popover;
        popover.disabled = true;
        popover.disabled = disabled;
      });
      if (!this.hasAttribute('data-accent-only')) {
        const { display, visibility } = getComputedStyle(this);
        if (display === 'none') this.setAttribute('data-accent-only', 'undisplayed');
        else if (visibility !== 'visible') this.setAttribute('data-accent-only', 'invisible');
      }
    } else this.releaseAnchoredPopover();
    await this.launcherPopovers.showPrepared(popover, () => popover.show({ returnFocusTo: target }));
    if (!popover.open) {
      if (this.anchoredPopover === popover) this.releaseAnchoredPopover();
      return false;
    }
    await this.updateComplete;
    this.renderRoot.querySelector<HTMLElement>('[part="accent-picker"]')?.focus();
    return true;
  }

  private renderReset(): TemplateResult {
    return html`<lr-button .strings=${this.strings} part="reset" .disabled=${this.disabled} @click=${this.onReset}>${this.localize('stylePanelReset')}</lr-button>`;
  }

  override render(): TemplateResult {
    const name = hostAriaLabel(this) ?? this.label ?? this.localize('stylePanelLabel');
    const axes = parseAxes(this.axes);
    if (this.layout === 'launcher') return this.renderLaunchers(axes, name);
    return html`<div part="base" role="group" aria-label=${name}
      @pointerdown=${this.onSelectInteraction}
      @focusin=${this.onSelectInteraction}
      @keydown=${this.onSelectInteraction}
      @lr-show=${this.onSelectInteraction}
      @lr-activate=${this.onAxisActivateDelegated}>${renderMissingNotice(this)}${repeat(axes, axis => axis, axis => this.renderAxis(axis, axes))}${this.withoutReset
      ? nothing
      : this.renderReset()}</div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-style-panel': LyraStylePanel;
  }
}
