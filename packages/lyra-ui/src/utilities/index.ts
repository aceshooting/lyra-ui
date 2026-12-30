// The curated public helper surface. Everything re-exported here is supported and semver-covered;
// `src/internal/**` is not, and is not a published subpath.
//
// Import a single helper (`@aceshooting/lyra-ui/utilities/positioner.js`) rather than this barrel when
// you only need one -- the barrel reaches every module it names.
export { LyraElement } from './lyra-element.js';
export { installDeprecatedAliases } from './deprecated-aliases.js';
export type { LyraAliasMapping, LyraDeprecatedAliases } from './deprecated-aliases.js';
export type {
  LyraEmitArgs,
  LyraEmittedEvent,
  LyraEmitOptions,
  LyraEventMap,
} from './lyra-element.js';
export { defineElement, LYRA_PREFIX, tag } from './prefix.js';
export { nextId, srOnly } from './a11y.js';
export {
  calendarIcon,
  chevronIcon,
  closeIcon,
  expandIcon,
  eyeIcon,
  eyeOffIcon,
  fileIcon,
  folderIcon,
  pauseIcon,
  pencilIcon,
  playIcon,
  spinnerIcon,
} from './icons.js';
export { place, trackRect, virtualAnchorFromRect } from './positioner.js';
export type {
  PlacementResult,
  PlaceAutoSize,
  PlaceBoundary,
  PlaceFlipFallbackStrategy,
  PlaceOptions,
  PlaceStrategy,
  PlaceSync,
  VirtualAnchor,
} from './positioner.js';
export { activateOverlay, suspendLyraModalsFor } from './overlay-manager.js';
export type {
  OverlayActivationOptions,
  OverlayDeactivateOptions,
  OverlayHandle,
  OverlayRestoreFocusTarget,
} from './overlay-manager.js';
export { adoptStyles } from './adopted-styles.js';
export { styleMap, type StyleInfo } from './style-map.js';
export { lockScroll } from './scroll-lock.js';
export {
  acquireAnnouncementSink,
  ANNOUNCEMENT_SINK_ATTRIBUTE,
  Announcer,
  AnnouncementSinkController,
} from './announcer.js';
export { downloadBlob } from './download.js';
export type {
  AnnounceOptions,
  AnnouncementPoliteness,
  AnnouncementSink,
  AnnouncementSinkOptions,
  AnnouncerOptions,
  AnnouncerTimerHost,
} from './announcer.js';
export { layeredLayout } from './layered-layout.js';
export type {
  LayeredLayoutEdge,
  LayeredLayoutNode,
  LayeredLayoutOptions,
  LayeredLayoutResult,
} from './layered-layout.js';
export {
  attachInternalsSafely,
  createFallbackInternals,
  createStringArrayFormDataState,
  FormAssociated,
  isEmptyFormValue,
  readStringArrayFormDataState,
  stringFormValueAdapter,
} from './form-associated.js';
export type {
  FormAssociatedInterface,
  FormAssociatedSubclassInterface,
  FormOwnerValue,
  FormSubmissionValue,
  FormValueAdapter,
} from './form-associated.js';
export { groupByRecency } from './group-by-recency.js';
export type {
  GroupByRecencyOptions,
  RecencyBucket,
  RecencyLabels,
} from './group-by-recency.js';
export { bridgeLyraLocale, resolveLyraScopedString } from '../localization.js';
export { subscribeLyraLocale } from '../internal/localization-runtime.js';
export type {
  LyraLocaleBridgeCleanup,
  LyraLocaleBridgeOptions,
} from '../localization.js';
export { getAnimation, setAnimation, setDefaultAnimation } from './animation-registry.js';
export type {
  LyraAnimationCleanup,
  LyraElementAnimation,
  LyraGetAnimationOptions,
  LyraResolvedElementAnimation,
} from './animation-registry.js';
export { allDefined } from './defined.js';
export type { AllDefinedOptions, AllDefinedWaitOptions, LyraDefinitionRoot } from './defined.js';
export { getLyraEventTarget } from './event-target.js';
export { serialize, serializeFormData } from './form.js';
export {
  collectFormErrors,
  DEFAULT_FORM_SUMMARY_MAX_CONTROLS,
  focusFormError,
  FormErrorSummaryController,
} from './form-summary.js';
export type {
  CollectFormErrorsOptions,
  FocusFormErrorOptions,
  FormErrorSummaryControllerOptions,
  FormErrorSummaryEntry,
} from './form-summary.js';
export { resolveCssLength } from './css-length.js';
export { isPlainPrimaryClick } from './plain-click.js';
export type { LyraPlainClickInput } from './plain-click.js';
export { composedParentElement, deepElementFromPoint } from './element-from-point.js';
export type { LyraDeepElementFromPointOptions, LyraDeepHitExclude } from './element-from-point.js';
export type { ResolveCssLengthOptions } from './css-length.js';
export {
  formatBytes,
  formatDate,
  formatDuration,
  formatNumber,
  formatRelativeTime,
  formatScaledUnit,
} from './format.js';
export type {
  LyraDurationUnit,
  LyraFormatBytesOptions,
  LyraFormatDurationOptions,
  LyraFormatNumberOptions,
  LyraFormatRelativeTimeOptions,
  LyraFormattableNumber,
  LyraScaledUnitOptions,
  LyraSiPrefix,
} from './format.js';
export { invalidateLyraTheme } from './theme.js';
export type { LyraThemeRoot } from './theme.js';
export { adoptLyraTokens } from './tokens.js';
export { findUnscopedThemeInputs } from './theme-scopes.js';
export type { LyraCatalog, LyraCatalogEntry } from './catalog.js';
export type {
  LyraAnchorTarget,
  LyraAnchorTargetEventMap,
} from './anchor-target.js';
export {
  countPreparedSeriesEntries,
  prepareLyraSeriesData,
  prepareLyraCategoryData,
  prepareLyraHistogram,
  prepareLyraWordCloud,
  prepareLyraWaveform,
} from './data-preparation.js';
export type {
  LyraSourceValue,
  LyraSourceRequest,
  LyraIndexedInput,
  LyraPreparationOptions,
  LyraObservationCounts,
  LyraNumericDomain,
  LyraSeriesObservation,
  LyraSeriesSample,
  LyraPreparedSeries,
  LyraSeriesRangeRequest,
  LyraSeriesPointRef,
  LyraPreparedSeriesData,
  LyraPreparedCategoryData,
  LyraHistogramDistribution,
  LyraWeightedWord,
  LyraPreparedWordCloud,
  LyraPreparedWaveform,
} from './data-preparation.js';
