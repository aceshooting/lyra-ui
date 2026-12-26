// The package root is registration-free: importing it defines no custom element, so a bundler
// can drop every component a consumer never names. `@aceshooting/lyra-ui/all.js` is the explicit
// entry that registers the whole root-included set.
//
// Component constructors are available from their canonical registration-free `*.class.js`
// subpaths. This curated root contains shared helpers and types without registering custom elements.
export type {
  LyraSourceRevision, LyraSourceContext, LyraCursorRecord, LyraCursorRequest, LyraCursorResult,
  LyraCursorSource, LyraCursorSourceStatus, LyraCursorNavigationState, LyraSourceRecord,
  LyraSourceSearchRequest, LyraSourceSearchResult, LyraSourceRangeRequest, LyraRangeSource,
  LyraIndexedView, LyraHierarchyView, LyraSourceSummary, LyraSourceCell, LyraTabularColumn,
  LyraTabularHit, LyraTabularReadRequest, LyraTabularSourceBase, LyraTabularSource, LyraWorkbookHit,
  LyraWorkbookSource, LyraSourceFacet, LyraSourceGroup, LyraPageRequest, LyraPageResult, LyraPageSource,
  LyraHierarchyRow, LyraHierarchyAction, LyraHierarchyRequest, LyraHierarchyProjection,
  LyraHierarchySource, LyraInspectionNode, LyraHierarchyQuery, LyraTraceSourceSummary,
  LyraTaskSourceSummary, LyraSourceBounds, LyraGraphSourceQuery, LyraGraphRecord, LyraGraphSourceSummary,
  LyraGraphSceneRequest, LyraGraphScene, LyraGraphOverview, LyraGraphSource,
} from './data-sources.js';
export {
  prepareLyraSeriesData,
  prepareLyraCategoryData,
  prepareLyraHistogram,
  prepareLyraWordCloud,
  prepareLyraWaveform,
} from './utilities/data-preparation.js';
export type {
  LyraSourceValue, LyraSourceRequest, LyraIndexedInput, LyraPreparationOptions, LyraObservationCounts,
  LyraNumericDomain, LyraSeriesObservation, LyraSeriesSample, LyraPreparedSeries, LyraSeriesRangeRequest,
  LyraSeriesPointRef, LyraPreparedSeriesData, LyraPreparedCategoryData, LyraHistogramDistribution,
  LyraWeightedWord, LyraPreparedWordCloud, LyraPreparedWaveform,
} from './utilities/data-preparation.js';
export type {
  LyraSpatialBounds, LyraSpatialPoint, LyraSpatialBin, LyraSpatialQuery, LyraSpatialPointSource,
  LyraSpatialBinSelectDetail, LyraSpatialChartSeries, LyraSpatialChartPoint, LyraSpatialChartSource,
  LyraChartSpatialPointSelectDetail,
} from './utilities/data-spatial.js';
export { isLyraToolbarActionProvider } from './internal/toolbar-actions.js';
export type { LyraToolbarAction, LyraToolbarActionProvider } from './internal/toolbar-actions.js';

export {
  MAX_RENDERED_LYRA_SPANS,
  normalizeLyraSpanKind,
  normalizeLyraSpans,
  normalizeLyraSpanStatus,
} from './components/agent-tools/trace-tree/span.js';
export type {
  LyraSpanProjection, LyraSpanKind, LyraSpanStatus,
} from './components/agent-tools/trace-tree/span.js';
export {
  agentStatusKind,
  agentStatusLabel,
  agentStatusMessage,
  agentStatusVariant,
  isAgentStatusActive,
  isAgentStatusTerminal,
} from './components/agent-tools/agent-status-presentation.js';
export type {
  AgentStatusPresentation, AgentStatusValue,
} from './components/agent-tools/agent-status-presentation.js';
export {
  approvalAction,
  approvalDecision,
} from './components/agent-tools/approval-state.js';
export type { ApprovalAction, ApprovalDecision } from './components/agent-tools/approval-state.js';
export type { AgentRunActivateDetail } from './components/agent-tools/run-events.js';
export { toast } from './components/overlays/toast/toaster.js';
export type { ToastHandle } from './components/overlays/toast/toaster.js';
export type { LyraPickerDetailValue, LyraPickerValue } from './internal/picker-value.js';

export {
  animations,
  getAnimationNames,
  getEasingNames,
  LYRA_ANIMATION_NAMES,
  LYRA_EASINGS,
} from './components/media/animation/animation-catalog.js';

export {
  getAnimation,
  setAnimation,
  setDefaultAnimation,
} from './utilities/animation-registry.js';
export type {
  LyraAnimationCleanup, LyraElementAnimation, LyraGetAnimationOptions, LyraResolvedElementAnimation,
} from './utilities/animation-registry.js';
export { invalidateLyraTheme } from './utilities/theme.js';
export type { LyraThemeRoot } from './utilities/theme.js';
export { adoptLyraTokens } from './utilities/tokens.js';
export { bridgeLyraLocale } from './localization.js';
export { subscribeLyraLocale } from './internal/localization-runtime.js';
export type {
  LyraLocaleBridgeCleanup, LyraLocaleBridgeOptions, LyraLocaleDirection, LyraLocaleMeta,
  LyraLocaleStrings, LyraMessageKey,
} from './localization.js';

export {
  setFlagUrlResolver,
} from './components/media/flag/flag-url-resolver.js';

export {
  LANGUAGE_TO_COUNTRY,
  languageToCountry,
  localeNativeName,
} from './components/media/flag/language-map.js';
export {
  escapeCsvField,
  buildCsv,
  downloadBlob,
} from './components/utility/export-button/csv.js';
export type { LyraCsvColumn, LyraCsvDecimal } from './components/utility/export-button/csv.js';
export {
  SNAP_NONE,
} from './components/layout/split-panel/split-panel-snap.js';
export type { HeatmapSourceCell } from './components/data/heatmap/heatmap-matrix-source.js';
export {
  linearAlpha,
  sqrtStep,
} from './components/data/heatmap/heatmap-scale.js';
export {
  parseStackTrace,
  DEFAULT_INTERNAL_PATTERNS,
  STACK_TRACE_LIMITS,
} from './components/agent-tools/stack-trace/stack-trace-parse.js';
export type {
  StackFrame, StackGroup, StackTraceParseOptions, StackTraceParseResult,
} from './components/agent-tools/stack-trace/stack-trace-parse.js';
export {
  testResultDetailSlotName,
} from './components/agent-tools/test-results/test-results-slots.js';
export { binValues } from './components/charts/chart/histogram-bin.js';
export type { ChartHit, RuntimeChart } from './components/charts/chart/chart-types.js';
export type { HistogramBucket } from './components/charts/chart/histogram-bin.js';
export type { LyraScatterColorScale } from './components/charts/chart/scatter-color-scale.js';
export { preloadCharts } from './components/charts/chart/chart-preload.js';
export type {
  LyraChartPreloadOptions, LyraChartPreloadResult,
} from './components/charts/chart/chart-preload.js';
export type {
  LyraChartDatumVisibilityChangeDetail, LyraChartLegendKey, LyraChartLegendVisibilityChangeDetail,
} from './components/charts/chart/chart-legend-visibility.js';
export type { LyraChartChromeLegendPosition } from './components/charts/chart/chart-chrome.js';

export type { LyraNodeTypeStyle } from './internal/node-type-style.js';
export type { LyraMapCameraOptions } from './components/media/map/map-camera.js';
export type {
  LyraMapModelFormat, LyraMapModelSource, LyraMapPosition, LyraMapQuaternion, LyraMapScene,
  LyraMapSceneActivateDetail, LyraMapSceneArc, LyraMapSceneErrorCode, LyraMapSceneMarker,
  LyraMapSceneModel, LyraMapSceneObject, LyraMapSceneObjectBase, LyraMapScenePath,
  LyraMapSceneStateDetail,
} from './components/media/map/map-scene-types.js';

export { LyraMapImageExportError } from './components/media/map/map-image-export.js';
export { LYRA_MAP_EMPTY_STYLE } from './components/media/map/map-empty-style.js';
export type {
  LyraMapLegendAvoidRect, LyraMapLegendAvoidTarget,
} from './components/media/map/map-anchor-avoid.js';
export type { MapLibreSourceDataDiff } from './components/media/map/map.class.js';
export {
  DEFAULT_MAX_FILE_SIZE_BYTES,
} from './internal/file-intake.js';

export {
  loadLibphonenumberAdapter,
} from './components/forms/phone-input/phone-number-adapter.js';
export type {
  LyraPhoneNumberStatus, LyraPhoneCountry, LyraPhoneNumberParseResult, LyraPhoneNumberAdapter,
  LibphonenumberModuleLike,
} from './components/forms/phone-input/phone-number-adapter.js';

export type { CalendarDay } from './components/data/heatmap/calendar-grid.js';
export { confirm } from './components/overlays/dialog/confirm.js';
export type { ConfirmOptions } from './components/overlays/dialog/confirm.js';
export { Announcer, acquireAnnouncementSink } from './internal/announcer.js';
export type {
  AnnounceOptions, AnnouncementSink, AnnouncementSinkOptions, AnnouncerOptions, AnnouncerTimerHost,
} from './internal/announcer.js';
export type { LyraAliasMapping, LyraDeprecatedAliases } from './internal/deprecated-aliases.js';
export type {
  LyraEmitOptions, LyraEventMap, LyraEventDetailSnapshot, LyraEmitArgs, LyraEmittedEvent,
} from './internal/lyra-element.js';

export type { LyraMatchTarget } from './internal/match-constraint.js';

export {
  getLyraLocale,
  getLyraLocaleDirection,
  registerLyraLocale,
  setLyraLocale,
  getRegisteredLyraLocales,
  getRegisteredLyraLocaleKeys,
  subscribeLyraLocaleRegistry,
  resolveLyraDirection,
  resolveLyraLocale,
  resolveLyraString,
  LYRA_DEFAULT_STRINGS,
} from './localization.js';

export type {
  CheckedFormAssociatedInterface, FormAssociatedInterface, FormOwnerValue, FormSubmissionValue,
  FormValueAdapter,
} from './internal/form-associated.js';
export type { IntrinsicValidityMessage } from './internal/anchored-validity.js';
export type { LyraFormValidator, LyraFormValidatorResult } from './components/forms/form-validator.js';
export { loadMarkdownDeps as preloadMarkdown } from './components/conversation/markdown/markdown-loader.js';
export type { MarkdownDeps, MarkedModule } from './components/conversation/markdown/markdown-loader.js';
export type { ChartJsModule } from './components/charts/chart/box-plot.class.js';
export type {
  MarkdownFence, MarkdownFenceContent, MarkdownFenceRenderer, MarkdownFenceRenderers,
  MarkdownHtmlMode, MarkdownKatexState, MarkdownMathFilter, MarkdownStreamingRender, PendingHighlight,
} from './components/conversation/markdown/markdown-shared.js';
export type { ToolStatus } from './components/agent-tools/tool-status.js';
export {
  registerToolRenderer,
  getDefaultToolRendererRegistry,
  findToolRenderer,
  loadToolRenderer,
} from './components/agent-tools/tool-result-view/registry.js';
export type {
  DirectToolRendererDefinition, LazyToolRendererDefinition, ToolRendererDefinition, ToolRendererRegistry,
  ToolRenderContext,
} from './components/agent-tools/tool-result-view/registry.js';
export {
  formatFileSize,
} from './internal/bytes.js';

export type { LyraStreamPhase } from './internal/shared-unions.js';
export type { SemanticVariant } from './internal/semantic-variant.js';
export type { ApprovalWaitUntil } from './internal/approval-wait-until.js';
export {
  VIRTUAL_LIST_ROW_ATTRIBUTE,
  VIRTUAL_LIST_STICKY_ATTRIBUTE,
} from './components/layout/virtual-list/virtual-list-attributes.js';
export type { LyraTimestamp } from './components/conversation/timestamp.js';
export type { LyraCatalog, LyraCatalogEntry } from './utilities/catalog.js';

export {
  computeAppRailMode,
} from './components/layout/app-rail/app-rail-mode.js';
export {
  resolveResponsivePanelEffectiveMode,
} from './components/layout/responsive-panel/responsive-panel-mode.js';
export { attachMentionTrigger, type LyraMentionField, type LyraMentionTextSurface, type LyraMentionTriggerOptions } from './components/utility/mention-popover/mention-trigger.js';
export {
  looksLikeMarkdown,
} from './components/conversation/streaming-text/markdown-detection.js';
export type {
  LyraCodeBlockCopyAppearance, LyraCodeBlockToggleDetail,
} from './components/conversation/code-block/code-block-shared.js';

export { resolveCssLength } from './utilities/css-length.js';
export type { ResolveCssLengthOptions } from './utilities/css-length.js';

export {
  adaptDocumentRenderer,
  createDocumentRendererAdapter,
  createDocumentRendererRegistry,
  registerDocumentRenderer,
  getDefaultDocumentRendererRegistry,
  findDocumentRenderer,
  loadDocumentRenderer,
  snapshotLyraDocumentRendererPayload,
} from './components/viewers/document-viewer/registry.js';

export type {
  DirectDocumentRendererDefinition, DocumentRendererRegistry, LazyAdaptedDocumentRendererDefinition,
  LazyDocumentRendererDefinition, LyraAdaptedDocumentRenderer, LyraAdaptedDocumentRendererDefinition,
  LyraAvDocumentRendererPayload, LyraDocumentFile, LyraDocumentRendererAdapter,
  LyraDocumentRendererAdapterDefinition, LyraDocumentRendererDefinition, LyraDocumentRendererPayload,
  LyraDocumentRendererPayloadInput, LyraDocumentRendererPayloadFor, LyraDocumentRendererPayloadKind,
  LyraGenericDocumentRendererPayload, LyraModelDocumentRendererPayload,
  LyraResolvedDocumentRendererDefinition,
} from './components/viewers/document-viewer/registry.js';

export {
  createFileTypeMetadataRegistry,
  defaultFileTypeMetadataRegistry,
  getFileTypeMetadata,
} from './components/media/file-icon/file-type-metadata.js';

export type {
  LyraFileTypeIcon, LyraFileTypeCategory, LyraFileTypeMetadata, LyraFileTypeMetadataEntry,
  LyraFileTypeMetadataRegistry, LyraResolvedFileTypeMetadata,
} from './components/media/file-icon/file-type-metadata.js';
export type { TableViewerScrollMode } from './components/viewers/table-viewer-shared.js';

export type {
  VCardAddress, VCardContact, VCardName, VCardTypedValue,
} from './components/viewers/contact-viewer/vcard.js';

export {
  shortcutTokenLabel,
  parseShortcut,
} from './components/overlays/kbd/kbd-shortcut.js';
export { groupByRecency } from './internal/group-by-recency.js';
export type { RecencyLabels, GroupByRecencyOptions, RecencyBucket } from './internal/group-by-recency.js';

export { DEFAULT_GEMSTONE, GEMSTONE_KEYS, GEMSTONES } from './theme/gemstones-data.js';
export { gemstoneGlyph } from './theme/gemstones.js';
export type { LyraContrastPreference, LyraMotionPreference } from './theme/preferences.js';
export type { LyraChartPaletteName } from './theme/options/charts.js';
export type { LyraElevationPresetName } from './theme/options/elevation.js';
export type { LyraShapePresetName } from './theme/options/shape.js';
export type { LyraTypographyPresetName } from './theme/options/typography.js';
export type { GemstoneAccent, GemstoneKey } from './theme/gemstones-data.js';
export type {
  LyraAccent, LyraAccentBackground, LyraAccentName, LyraDensity, LyraLookEntry, LyraLookId, LyraMode,
  LyraStyle, LyraStyleAxis, LyraStyleChangeDetail, LyraStyleField, LyraStyleOptions, LyraStyleRestore,
  LyraStyleStartOptions, LyraSurface, LyraThemeColorMeta, LyraThemeAccent, LyraThemeAccentValue,
  LyraThemeSemanticRole, LyraThemeTokenName, LyraThemeTokens, LyraThemeTokenValue,
} from './theme/theme.js';
export { computeLineDiff } from './components/utility/diff-view/diff-line-diff.js';
export type { LyraDiffOp } from './components/utility/diff-view/diff-line-diff.js';

export type { LyraCounterUnit } from './components/utility/counter/counter-time.js';
export type { LyraSiPrefix } from './utilities/format.js';
export {
  registerCodeGrammar,
  unregisterCodeGrammar,
  getCodeGrammar,
} from './components/conversation/code-block/code-grammar-registry.js';
export type {
  LyraCodeGrammarOptions,
} from './components/conversation/code-block/code-grammar-registry.js';
export {
  registerIconLibrary,
  unregisterIconLibrary,
  getIconLibrary,
  setDefaultIconFamily,
  getDefaultIconFamily,
  getDefaultIconVariant,
} from './components/utility/icon/icon-library.js';
export type {
  LyraIconLibrary, LyraIconLibraryOptions, LyraIconLibraryResolver, LyraIconLibraryMutator,
} from './components/utility/icon/icon-library.js';
export type { LyraTextResize, SafeCssResize } from './internal/safe-css.js';

export type {
  SeriesColorScale, SeriesColorScaleOptions,
} from './components/charts/chart/chart-colors.js';

export type {
  LyraClipboardWriteFailure, LyraClipboardWriteOutcome, LyraClipboardWriteSuccess,
} from './internal/clipboard.js';

export type {
  AnchorResultDetail, AnchorTargetCapabilities, HighlightActivateDetail, LyraAnchor, LyraAnchorKind,
  LyraHighlight, LyraHighlightTone, TextSelectDetail, TextSelectRect,
} from './internal/document-anchors.js';

export { IMAGE_VIEWER_HIGHLIGHT_LIMIT } from './components/media/image-viewer/image-viewer-limits.js';

export { createWidgetDocument } from './components/conversation/widget-renderer/resolve.js';
export type {
  LyraWidgetBinding, LyraWidgetDocument, LyraWidgetNode,
} from './components/conversation/widget-renderer/resolve.js';
export {
  createWidgetTypeRegistry,
  isWidgetTypeRegistry,
} from './components/conversation/widget-renderer/registry.js';
export type {
  LyraWidgetInteraction, LyraWidgetPropType, LyraWidgetTypeDefinition, LyraWidgetTypeRegistry,
} from './components/conversation/widget-renderer/registry.js';
export { DEFAULT_WIDGET_TYPE_REGISTRY } from './components/conversation/widget-renderer/default-registry.js';
export { FLOW_PALETTE_MIME_TYPE } from './internal/flow-palette-mime.js';

export { resolveLyraDashboardPlacement } from './components/layout/dashboard-grid/layout.js';
export type {
  LyraDashboardCell, LyraDashboardCollisionPolicy, LyraDashboardPlacementResult,
} from './components/layout/dashboard-grid/layout.js';

export {
  clearSheetJsCache,
  loadSheetJs,
  loadSheetJsCached,
} from './components/viewers/spreadsheet-viewer/spreadsheet-loader.js';
export type { SheetJsApi } from './components/viewers/spreadsheet-viewer/spreadsheet-loader.js';

export {
  clearDocxDepsCache,
  getDocxDepsIfLoaded,
  loadDocxDeps,
  loadMammothAndSanitizer,
} from './components/viewers/docx-viewer/docx-loader.js';
export type { DocxDeps, MammothApi } from './components/viewers/docx-viewer/docx-loader.js';

export {
  clearEmailDepsCache,
  getEmailDepsIfLoaded,
  loadEmailAndSanitizer,
  loadEmailDeps,
} from './components/viewers/email-viewer/email-loader.js';
export type {
  EmailDeps, PostalAddressApi, PostalAttachmentApi, PostalMessageApi, PostalMimeApi,
} from './components/viewers/email-viewer/email-loader.js';

export {
  clearIcalCache,
  loadIcal,
  loadIcalDeps,
} from './components/viewers/calendar-viewer/calendar-loader.js';
export type { IcalTimeApi } from './components/viewers/calendar-viewer/calendar-loader.js';

export type { FileIntakeDetail } from './internal/file-intake.js';
export type { FileIntakeRejected } from './internal/file-accept.js';

export type {
  LyraGraphNodeRenderContext, LyraGraphNodeMesh, LyraGraphNodeRenderer, LyraGraphNodeRenderErrorDetail,
} from './components/retrieval/graph/graph-node-renderer.js';

export { describeRecurrence } from './components/forms/input/recurrence.js';

export type {
  LyraMarkedParser, MarkedExtension, MarkedParserContext, MarkedRenderer,
} from './components/conversation/markdown/markdown.class.js';
export type { KatexApi } from './components/conversation/markdown/katex-loader.js';

export type {
  ShikiLanguageInput, ShikiLanguageLoader, ShikiLanguageRegistration, ShikiLanguageSource,
  ShikiHighlighter,
} from './internal/shiki/core.js';

export type { LyraHelpEventMap } from './components/overlays/help/help.class.js';

export type { NotificationDismissReason } from './internal/toast-region-protocol.js';

export { LyraElement } from './internal/lyra-element.js';
export { FormAssociated } from './internal/form-associated.js';
export { LYRA_PREFIX, tag, defineElement } from './internal/prefix.js';
export type { LyraAnchorTarget, LyraAnchorTargetEventMap } from './utilities/anchor-target.js';

// Public support types reached by component class signatures. Keep this list type-only: these
// modules contain implementation helpers, while the contracts themselves are semver-covered by
// the registration-free root. `check:event-barrel` derives this closure from the source graph and
// fails if a newly exposed support type is not reachable here.
export type { AnsiStyles } from './internal/ansi.js';
export type { BreakpointBasis } from './internal/orientation-breakpoint.js';

export type {
  LyraAppearance, LyraFrame, LyraLabelDisplay, LyraLabelPlacement, LyraSize, LyraSizeAlias, LyraSizeStep,
  LyraVariant,
} from './internal/variants.js';

export type {
  LyraSelectionDirection, LyraOrientation, LyraTextWrap, LyraToolStatus, LyraTranscriptMode,
} from './internal/shared-unions.js';
export type {
  LyraSearchChangeDetail, LyraTextViewerTarget, LyraTextViewerTargetEventMap,
} from './internal/text-viewer-target.js';
export type { TextOffsetMapping, TextQuoteScope } from './internal/text-quote.js';
export type { LyraViewerSource } from './components/viewers/viewer-source.js';
export type { FocusReturnTarget } from './internal/deferred-focus-return.js';
export type { OverlayDeactivateOptions } from './internal/overlay-manager.js';
export type { RegisteredAnimationSpec } from './internal/registered-animation.js';
export type { LyraHeadingLevel } from './internal/heading-level.js';
export type { CalendarMode, WeekdayFormat } from './components/forms/date-picker/calendar-core.js';
export type { LyraDateFirstDayOfWeek } from './components/forms/date-picker/date-selection-period.js';
export type { TimeHourFormat } from './components/forms/input/time-input-shared.js';
export type {
  LyraFormatCurrencyDisplay, LyraFormatDateHour, LyraFormatDateMonth, LyraFormatDateNumeric,
  LyraFormatDateStyle, LyraFormatDateText, LyraFormatDateTimeZoneName, LyraFormatNumberNotation,
  LyraFormatNumberType, LyraRelativeTimeNumeric,
} from './components/utility/format/format-options.js';

export type { LyraLocaleLoader, LyraLocaleLoaderOptions } from './locale-loader.js';

export type * from './ai/types.js';

// Global typed-event surface (generated; see scripts/generate-event-types.mjs). Type-only, so it
// adds zero runtime bytes to the barrel -- but it pulls the `declare global` augmentation into any
// program that imports the package root, which is what types `document.addEventListener('lr-...')`.
export type { LyraGlobalEventMap } from './events.js';

export { CURRENCY_CODES, getCurrencyCatalog, normalizeCurrencyRates, loadCurrencyRates, convertCurrency } from './currency.js';
export type {
  LyraCurrencyCode, LyraCurrencyDisplayEntry, LyraCurrencyRateSnapshot, LyraCurrencyRateLoader,
  LyraCurrencyRateLoadOptions, LyraCurrencyRateSource,
} from './currency.js';
export { COUNTRY_CODES, resolveCountryNames } from './countries.js';
export type { LyraCountryCode, LyraCountryEntry, LyraCountryCatalog } from './countries.js';
export { getTimeZoneCodes, instantToZonedDate, zonedDateToInstant } from './time-zones.js';
export type { LyraTimeZoneEntry, LyraTimeZoneCatalog } from './time-zones.js';
export { UNIT_CODES, resolveUnitNames } from './units.js';
export type { LyraUnitCode, LyraUnitEntry, LyraUnitCatalog } from './units.js';
export type { SelectionCatalogEntry, SelectionCatalogRow } from './internal/selection-catalog.js';
export type { DisplayCatalogEntry } from './internal/catalog-picker.js';
export type {
  LyraCatalogPickerChangeDetail, LyraCatalogPickerEventMap,
} from './components/forms/catalog-picker-base.js';

// Shared optional-renderer preferences and public typed-column inputs.
export type {
  Engine3dPreference, Engine3dRenderer, Engine3dFallbackReason, Engine3dFallbackDetail,
} from './internal/engine-3d.js';
export type { LyraGraphColumns, LyraPointColumns } from './internal/typed-columns.js';
export type {
  LyraMediaProjection, LyraPanoramaCamera, LyraPanoramaHotspot, LyraPanoramaHotspotSelectDetail,
} from './components/media/image-viewer/image-viewer-panorama.js';

export { createSimulationClock, SimulationClockError } from './simulation-clock.js';
export type {
  SimulationClock, SimulationClockOptions, SimulationClockCapabilities, ClockScheduler, ClockSnapshot,
  SimulationClockMode, SimulationClockReason, SimulationClockErrorCode,
} from './simulation-clock.js';
export { createTimeIndex, TimeIndexError } from './time-index.js';
export type { TimeIndex, TimeLocation, TimeIndexErrorCode } from './time-index.js';
export { bindSequencePlayback, SequenceTimeBindingError } from './sequence-time-binding.js';
export type {
  SequenceTimeBindingOptions, SequenceTimeBindingErrorCode,
} from './sequence-time-binding.js';
export { createMapCameraSession, MapCameraSessionError } from './map-camera-session.js';
export type {
  MapViewpoint, MapCameraTransition, MapCameraKeyframe, MapCameraTour, MapCameraFollowOptions,
  MapCameraSession, MapCameraSessionOptions, MapCameraSessionSnapshot, MapCameraSessionMode,
  MapCameraSessionReason, MapCameraSessionErrorCode, MapCameraTrackingStatus, MapCameraTrackingIssue,
} from './map-camera-session.js';

// Component public types split across two type-only modules so the root barrel stays concise.
export type * from './lyra-component-types.js';
export type * from './lyra-domain-types.js';
