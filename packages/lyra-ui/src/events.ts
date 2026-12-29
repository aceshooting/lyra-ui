// GENERATED FILE — do not edit by hand. Global typed-event surface for this library.
// Regenerate with `pnpm --filter @aceshooting/lyra-ui run events`
// (`node scripts/generate-event-types.mjs`); `scripts/check-event-types.mjs` gates freshness.
// Types only — this module compiles to `export {};` and costs zero runtime bytes.

import type { AutoloaderEventMap } from './autoloader.js';
import type { LyraActivityFeedEventMap } from './components/agent-tools/activity-feed/activity-feed.class.js';
import type { LyraAgentEvalDashboardEventMap } from './components/agent-tools/agent-eval-dashboard/agent-eval-dashboard.class.js';
import type { LyraAgentQuestionEventMap } from './components/agent-tools/agent-question/agent-question.class.js';
import type { LyraAgentRunEventMap } from './components/agent-tools/agent-run/agent-run.class.js';
import type { LyraAgentTraceEventMap } from './components/agent-tools/agent-trace/agent-trace.class.js';
import type { LyraApprovalQueueEventMap } from './components/agent-tools/approval-queue/approval-queue.class.js';
import type { LyraArtifactPanelEventMap } from './components/agent-tools/artifact-panel/artifact-panel.class.js';
import type { LyraBackgroundRunsEventMap } from './components/agent-tools/background-runs/background-runs.class.js';
import type { LyraBrowserFrameEventMap } from './components/agent-tools/browser-frame/browser-frame.class.js';
import type { LyraChangeReviewEventMap } from './components/agent-tools/change-review/change-review.class.js';
import type { LyraCommitCardEventMap } from './components/agent-tools/commit-card/commit-card.class.js';
import type { LyraComparePanelEventMap } from './components/agent-tools/compare-panel/compare-panel.class.js';
import type { LyraConfirmBarEventMap } from './components/agent-tools/confirm-bar/confirm-bar.class.js';
import type { LyraConnectorManagerEventMap } from './components/agent-tools/connector-manager/connector-manager.class.js';
import type { LyraEvalDatasetEventMap } from './components/agent-tools/eval-dataset/eval-dataset.class.js';
import type { LyraEvalResultEventMap } from './components/agent-tools/eval-result/eval-result.class.js';
import type { LyraEvalRunEventMap } from './components/agent-tools/evaluation-run/evaluation-run.class.js';
import type { LyraMcpAppEventMap } from './components/agent-tools/mcp-app/mcp-app.class.js';
import type { LyraPermissionGrantEventMap } from './components/agent-tools/permission-grant/permission-grant.class.js';
import type { LyraPermissionRulesEventMap } from './components/agent-tools/permission-rules/permission-rules.class.js';
import type { LyraPromptStudioEventMap } from './components/agent-tools/prompt-studio/prompt-studio.class.js';
import type { LyraJsonSchemaViewerEventMap } from './components/agent-tools/schema-viewer/schema-viewer.class.js';
import type { LyraSpanWaterfallEventMap } from './components/agent-tools/span-waterfall/span-waterfall.class.js';
import type { LyraStackTraceEventMap } from './components/agent-tools/stack-trace/stack-trace.class.js';
import type { LyraSubagentPanelEventMap } from './components/agent-tools/subagent-panel/subagent-panel.class.js';
import type { LyraTaskListEventMap } from './components/agent-tools/task-list/task-list.class.js';
import type { LyraTerminalEventMap } from './components/agent-tools/terminal/terminal.class.js';
import type { LyraTestResultsEventMap } from './components/agent-tools/test-results/test-results.class.js';
import type { LyraThinkingPanelEventMap } from './components/agent-tools/thinking-panel/thinking-panel.class.js';
import type { LyraToolApprovalDialogEventMap } from './components/agent-tools/tool-approval-dialog/tool-approval-dialog.class.js';
import type { LyraToolCallBlockEventMap } from './components/agent-tools/tool-call-block/tool-call-block.class.js';
import type { LyraToolCallChipEventMap } from './components/agent-tools/tool-call-chip/tool-call-chip.class.js';
import type { LyraToolParamFormEventMap } from './components/agent-tools/tool-param-form/tool-param-form.class.js';
import type { LyraToolResultDialogEventMap } from './components/agent-tools/tool-result-dialog/tool-result-dialog.class.js';
import type { LyraToolResultViewEventMap } from './components/agent-tools/tool-result-view/tool-result-view.class.js';
import type { LyraToolSelectDialogEventMap } from './components/agent-tools/tool-select-dialog/tool-select-dialog.class.js';
import type { LyraToolTimelineEventMap } from './components/agent-tools/tool-timeline/tool-timeline.class.js';
import type { LyraTraceTreeEventMap } from './components/agent-tools/trace-tree/trace-tree.class.js';
import type { LyraChart3dEventMap } from './components/charts/chart-3d/chart-3d.class.js';
import type { LyraBoxPlotEventMap } from './components/charts/chart/box-plot.class.js';
import type { LyraChartEventMap } from './components/charts/chart/chart-host.js';
import type { LyraHistogramCoreEventMap } from './components/charts/chart/histogram-core.class.js';
import type { LyraLiteChartEventMap } from './components/charts/chart/lite-chart-host.js';
import type { LyraAgentWorkspaceEventMap } from './components/conversation/agent-workspace/agent-workspace.class.js';
import type { LyraBranchPickerEventMap } from './components/conversation/branch-picker/branch-picker.class.js';
import type { LyraChatComposerEventMap } from './components/conversation/chat-composer/chat-composer.class.js';
import type { LyraChatMessageEventMap } from './components/conversation/chat-message/chat-message.class.js';
import type { LyraChatViewportEventMap } from './components/conversation/chat-viewport/chat-viewport.class.js';
import type { LyraCheckpointEventMap } from './components/conversation/checkpoint/checkpoint.class.js';
import type { LyraCodeBlockBaseEventMap } from './components/conversation/code-block/code-block-base.class.js';
import type { LyraCommentThreadEventMap } from './components/conversation/comment-thread/comment-thread-model.js';
import type { LyraConversationItemEventMap } from './components/conversation/conversation-item/conversation-item.class.js';
import type { LyraGenerationMetricsEventMap } from './components/conversation/generation-metrics/generation-metrics.class.js';
import type { LyraMarkdownCoreEventMap } from './components/conversation/markdown/markdown-core.class.js';
import type { LyraMarkdownEventMap } from './components/conversation/markdown/markdown.class.js';
import type { LyraMessageActionsEventMap } from './components/conversation/message-actions/message-actions.class.js';
import type { LyraMessageFeedbackEventMap } from './components/conversation/message-feedback/message-feedback.class.js';
import type { LyraMessagePartsEventMap } from './components/conversation/message-parts/message-parts.class.js';
import type { LyraModelSelectEventMap } from './components/conversation/model-select/model-select.class.js';
import type { LyraModelSettingsPanelEventMap } from './components/conversation/model-settings-panel/model-settings-panel.class.js';
import type { LyraPromptInputEventMap } from './components/conversation/prompt-input/prompt-input.class.js';
import type { LyraPromptQueueEventMap } from './components/conversation/prompt-queue/prompt-queue.class.js';
import type { LyraPushToTalkEventMap } from './components/conversation/push-to-talk/push-to-talk.class.js';
import type { LyraRealtimeSessionEventMap } from './components/conversation/realtime-session/realtime-session.class.js';
import type { LyraSelectionToolbarEventMap } from './components/conversation/selection-toolbar/selection-toolbar.class.js';
import type { LyraStreamStatusEventMap } from './components/conversation/stream-status/stream-status.class.js';
import type { LyraStreamingTextEventMap } from './components/conversation/streaming-text/streaming-text-base.class.js';
import type { LyraSuggestionChipsEventMap } from './components/conversation/suggestion-chips/suggestion-chips.class.js';
import type { LyraThreadListEventMap } from './components/conversation/thread-list/thread-list.class.js';
import type { LyraTranscriptFeedEventMap } from './components/conversation/transcript-feed/transcript-feed.class.js';
import type { LyraTranscriptMinimapEventMap } from './components/conversation/transcript-minimap/transcript-minimap.class.js';
import type { LyraVoicePickerEventMap } from './components/conversation/voice-picker/voice-picker.class.js';
import type { LyraWidgetRendererEventMap } from './components/conversation/widget-renderer/widget-renderer.class.js';
import type { LyraBarListEventMap } from './components/data/bar-list/bar-list.class.js';
import type { LyraCalendarEventMap } from './components/data/calendar/calendar.class.js';
import type { LyraChordEventMap } from './components/data/chord/chord.class.js';
import type { LyraChoroplethEventMap } from './components/data/choropleth/choropleth.class.js';
import type { LyraConditionBuilderEventMap } from './components/data/condition-builder/condition-builder.class.js';
import type { LyraContextMeterEventMap } from './components/data/context-meter/context-meter.class.js';
import type { LyraDataGridEventMap } from './components/data/data-grid/data-grid-types.js';
import type { LyraDataViewEventMap } from './components/data/data-view/data-view.class.js';
import type { LyraDocumentLibraryEventMap } from './components/data/document-library/document-library-support.js';
import type { LyraEnvListEventMap } from './components/data/env-list/env-list.class.js';
import type { LyraFileTreeEventMap } from './components/data/file-tree/file-tree.class.js';
import type { LyraFlameGraphEventMap } from './components/data/flame-graph/flame-graph-model.js';
import type { LyraFlowCanvasEventMap } from './components/data/flow-canvas/flow-canvas.class.js';
import type { LyraFlowControlsEventMap } from './components/data/flow-controls/flow-controls.class.js';
import type { LyraGanttEventMap } from './components/data/gantt/gantt.class.js';
import type { LyraGraphQueryBuilderEventMap } from './components/data/graph-query-builder/graph-query-builder.class.js';
import type { LyraHeatmapEventMap } from './components/data/heatmap/heatmap-model.js';
import type { LyraKanbanEventMap } from './components/data/kanban/kanban.class.js';
import type { LyraLogViewerEventMap } from './components/data/log-viewer/log-viewer-model.js';
import type { LyraOrgChartEventMap } from './components/data/org-chart/org-chart-model.js';
import type { LyraPaginationEventMap } from './components/data/pagination/pagination.class.js';
import type { LyraPivotTableEventMap } from './components/data/pivot-table/pivot-table.class.js';
import type { LyraSankeyEventMap } from './components/data/sankey/sankey.class.js';
import type { LyraSchedulerEventMap } from './components/data/scheduler/scheduler.class.js';
import type { LyraSequenceStripEventMap } from './components/data/sequence-strip/sequence-strip.class.js';
import type { LyraTableEventMap } from './components/data/table/table-support.js';
import type { LyraTimelineEventMap } from './components/data/timeline/timeline.class.js';
import type { LyraTodoListEventMap } from './components/data/todo-list/todo-list.class.js';
import type { LyraTreeItemEventMap } from './components/data/tree/tree-item.class.js';
import type { LyraTreeEventMap } from './components/data/tree/tree.class.js';
import type { LyraTreemapEventMap } from './components/data/treemap/treemap.class.js';
import type { LyraWaterfallChartEventMap } from './components/data/waterfall-chart/waterfall-chart-model.js';
import type { LyraWordCloudEventMap } from './components/data/word-cloud/word-cloud.class.js';
import type { LyraButtonEventMap } from './components/forms/button/button.class.js';
import type { LyraCatalogPickerEventMap } from './components/forms/catalog-picker-base.js';
import type { LyraCheckboxGroupEventMap } from './components/forms/checkbox-group/checkbox-group.class.js';
import type { LyraCheckboxEventMap } from './components/forms/checkbox/checkbox.class.js';
import type { LyraCodeEditorEventMap } from './components/forms/code-editor/code-editor.class.js';
import type { LyraColorPickerEventMap } from './components/forms/color-picker/color-picker.class.js';
import type { LyraComboboxEventMap } from './components/forms/combobox/combobox.class.js';
import type { LyraOptionEventMap } from './components/forms/combobox/option.class.js';
import type { LyraDateInputEventMap } from './components/forms/date-picker/date-input.class.js';
import type { LyraDatePickerEventMap } from './components/forms/date-picker/date-picker.class.js';
import type { LyraDateTimeInputEventMap } from './components/forms/date-time-input/date-time-input.class.js';
import type { LyraEditableEventMap } from './components/forms/editable/editable.class.js';
import type { LyraEmojiPickerEventMap } from './components/forms/emoji-picker/emoji-picker.class.js';
import type { LyraDurationInputEventMap } from './components/forms/input/duration-input.class.js';
import type { LyraInputEventMap } from './components/forms/input/input-shared.js';
import type { LyraRecurrenceInputEventMap } from './components/forms/input/recurrence-input.class.js';
import type { LyraTimeInputEventMap } from './components/forms/input/time-input.class.js';
import type { LyraKeyValueInputEventMap } from './components/forms/key-value-input/key-value-model.js';
import type { LyraLocalePickerEventMap } from './components/forms/locale-picker/locale-picker.class.js';
import type { LyraMarkdownEditorEventMap } from './components/forms/markdown-editor/markdown-editor.class.js';
import type { LyraOtpInputEventMap } from './components/forms/otp-input/otp-input.class.js';
import type { LyraPeriodPickerEventMap } from './components/forms/period-picker/period-picker.class.js';
import type { LyraPhoneInputEventMap } from './components/forms/phone-input/phone-input.class.js';
import type { LyraRadioGroupEventMap } from './components/forms/radio/radio-group.class.js';
import type { LyraRadioEventMap } from './components/forms/radio/radio.class.js';
import type { LyraRichTextEditorEventMap } from './components/forms/rich-text-editor/rich-text-editor.class.js';
import type { LyraRubricFormEventMap } from './components/forms/rubric-form/rubric-form.class.js';
import type { LyraSearchQueryInputEventMap } from './components/forms/search-query-input/search-query-input.class.js';
import type { LyraSelectEventMap } from './components/forms/select/select.class.js';
import type { LyraSignaturePadEventMap } from './components/forms/signature-pad/signature-pad.class.js';
import type { LyraSliderEventMap } from './components/forms/slider/slider.class.js';
import type { LyraSwatchPickerEventMap } from './components/forms/swatch-picker/swatch-picker.class.js';
import type { LyraSwitchEventMap } from './components/forms/switch/switch.class.js';
import type { LyraTextareaEventMap } from './components/forms/textarea/textarea.class.js';
import type { LyraTimeRangeEventMap } from './components/forms/time-range/time-range.class.js';
import type { LyraToggleGroupEventMap } from './components/forms/toggle-group/toggle-group.class.js';
import type { LyraToggleEventMap } from './components/forms/toggle/toggle.class.js';
import type { LyraTokenInputEventMap } from './components/forms/token-input/token-input.class.js';
import type { LyraTransferListEventMap } from './components/forms/transfer-list/transfer-list.class.js';
import type { LyraTreeSelectEventMap } from './components/forms/tree-select/tree-select-model.js';
import type { LyraAppRailGroupEventMap } from './components/layout/app-rail-group/app-rail-group.class.js';
import type { LyraAppRailItemEventMap } from './components/layout/app-rail/app-rail-item.class.js';
import type { LyraAppRailEventMap } from './components/layout/app-rail/app-rail.class.js';
import type { LyraCardEventMap } from './components/layout/card/card.class.js';
import type { LyraCarouselEventMap } from './components/layout/carousel/carousel.class.js';
import type { LyraCommandPaletteEventMap } from './components/layout/command-palette/command-palette.class.js';
import type { LyraDashboardGridEventMap } from './components/layout/dashboard-grid/dashboard-grid.class.js';
import type { LyraAccordionEventMap } from './components/layout/details/accordion.class.js';
import type { LyraDetailsEventMap } from './components/layout/details/details.class.js';
import type { LyraDockPanelEventMap } from './components/layout/dock-panel/dock-panel.class.js';
import type { LyraDrilldownPanelEventMap } from './components/layout/drilldown-panel/drilldown-panel.class.js';
import type { LyraFilterBarEventMap } from './components/layout/filter-bar/filter-bar.class.js';
import type { LyraMasonryEventMap } from './components/layout/masonry/masonry.class.js';
import type { LyraMenuItemEventMap } from './components/layout/menu/menu-item.class.js';
import type { LyraMenuEventMap } from './components/layout/menu/menu.class.js';
import type { LyraMenubarItemEventMap } from './components/layout/menubar/menubar-item.class.js';
import type { LyraMenubarEventMap } from './components/layout/menubar/menubar.class.js';
import type { LyraMultiSplitEventMap } from './components/layout/multi-split/multi-split.class.js';
import type { LyraNavigationMenuItemEventMap } from './components/layout/navigation-menu-item/navigation-menu-item.class.js';
import type { LyraNavigationMenuEventMap } from './components/layout/navigation-menu/navigation-menu.class.js';
import type { LyraPageEventMap } from './components/layout/page/page.class.js';
import type { LyraReorderItemEventMap } from './components/layout/reorder-list/reorder-item.class.js';
import type { LyraReorderListEventMap } from './components/layout/reorder-list/reorder-list.class.js';
import type { LyraResponsivePanelEventMap } from './components/layout/responsive-panel/responsive-panel.class.js';
import type { LyraScrollerEventMap } from './components/layout/scroller/scroller.class.js';
import type { LyraSegmentedEventMap } from './components/layout/segmented/segmented.class.js';
import type { LyraSplitPanelEventMap } from './components/layout/split-panel/split-panel.class.js';
import type { LyraStepperEventMap } from './components/layout/stepper/stepper.class.js';
import type { LyraTabGroupEventMap } from './components/layout/tab-group/tab-group.class.js';
import type { LyraTabEventMap } from './components/layout/tab-group/tab.class.js';
import type { LyraVirtualListEventMap } from './components/layout/virtual-list/virtual-list.class.js';
import type { LyraWidgetEventMap } from './components/layout/widget/widget.class.js';
import type { LyraAnimatedImageEventMap } from './components/media/animated-image/animated-image.class.js';
import type { LyraAnimationEventMap } from './components/media/animation/animation.class.js';
import type { LyraAttachmentChipEventMap } from './components/media/attachment-chip/attachment-chip.class.js';
import type { LyraAttachmentTriggerEventMap } from './components/media/attachment-trigger/attachment-trigger.class.js';
import type { LyraAudioPlayerEventMap } from './components/media/audio-player/audio-player-model.js';
import type { LyraAudioWaveformEventMap } from './components/media/audio-waveform/audio-waveform.class.js';
import type { LyraAvPlayerEventMap } from './components/media/av-player/av-player.class.js';
import type { LyraAvatarGroupEventMap } from './components/media/avatar-group/avatar-group.class.js';
import type { LyraAvatarEventMap } from './components/media/avatar/avatar.class.js';
import type { LyraBarcodeScannerEventMap } from './components/media/barcode-scanner/barcode-scanner-decoder.js';
import type { LyraBarcodeEventMap } from './components/media/barcode/barcode.class.js';
import type { LyraDropZoneEventMap } from './components/media/drop-zone/drop-zone.class.js';
import type { LyraFileInputEventMap } from './components/media/file-input/file-input.class.js';
import type { LyraImageComparerEventMap } from './components/media/image-comparer/image-comparer.class.js';
import type { LyraImageEditorEventMap } from './components/media/image-editor/image-editor.class.js';
import type { LyraImageViewerEventMap } from './components/media/image-viewer/image-viewer.class.js';
import type { LyraLightboxEventMap } from './components/media/lightbox/lightbox.class.js';
import type { LyraMapAnchorEventMap } from './components/media/map/map-anchor.class.js';
import type { LyraMapEventMap } from './components/media/map/map.class.js';
import type { LyraMediaCardEventMap } from './components/media/media-card/media-card.class.js';
import type { LyraPanZoomEventMap } from './components/media/pan-zoom/pan-zoom.class.js';
import type { LyraSequencePlaybackEventMap } from './components/media/sequence-playback/sequence-playback.class.js';
import type { LyraVideoPlaylistEventMap } from './components/media/video-playlist/video-playlist.class.js';
import type { LyraVideoEventMap } from './components/media/video/video.class.js';
import type { LyraZoomableFrameEventMap } from './components/media/zoomable-frame/zoomable-frame.class.js';
import type { LyraActionBarEventMap } from './components/overlays/action-bar/action-bar.class.js';
import type { LyraAlertEventMap } from './components/overlays/alert/alert.class.js';
import type { LyraTagEventMap } from './components/overlays/badge/tag.class.js';
import type { LyraCalloutEventMap } from './components/overlays/callout/callout.class.js';
import type { LyraChipGroupEventMap } from './components/overlays/chip/chip-group.class.js';
import type { LyraChipEventMap } from './components/overlays/chip/chip.class.js';
import type { LyraContextMenuEventMap } from './components/overlays/context-menu/context-menu.class.js';
import type { LyraDialogEventMap } from './components/overlays/dialog/dialog.class.js';
import type { LyraHelpEventMap } from './components/overlays/help/help.class.js';
import type { LyraNotificationListEventMap } from './components/overlays/notification-list/notification-list.class.js';
import type { LyraDropdownEventMap } from './components/overlays/overlay/dropdown.class.js';
import type { LyraPopoverEventMap } from './components/overlays/overlay/popover.class.js';
import type { LyraTooltipEventMap } from './components/overlays/overlay/tooltip.class.js';
import type { LyraPopupEventMap } from './components/overlays/popup/popup.class.js';
import type { LyraRatingEventMap } from './components/overlays/rating/rating.class.js';
import type { LyraSheetEventMap } from './components/overlays/sheet/sheet.class.js';
import type { LyraToastItemEventMap } from './components/overlays/toast/toast-item.class.js';
import type { LyraToastEventMap } from './components/overlays/toast/toast.class.js';
import type { LyraChunkInspectorEventMap } from './components/retrieval/chunk-inspector/chunk-inspector.class.js';
import type { LyraCitationBadgeEventMap } from './components/retrieval/citation-badge/citation-badge.class.js';
import type { LyraClaimEvidenceEventMap } from './components/retrieval/claim-evidence/claim-evidence.class.js';
import type { LyraCommunityCardEventMap } from './components/retrieval/community-card/community-card.class.js';
import type { LyraEmbeddingExplorerEventMap } from './components/retrieval/embedding-explorer/embedding-explorer.class.js';
import type { LyraEntityCardEventMap } from './components/retrieval/entity-card/entity-card.class.js';
import type { LyraEntityChipEventMap } from './components/retrieval/entity-chip/entity-chip.class.js';
import type { LyraEntityDossierEventMap } from './components/retrieval/entity-dossier/entity-dossier.class.js';
import type { LyraGraphLegendEventMap } from './components/retrieval/graph-legend/graph-legend.class.js';
import type { LyraGraphEventMap } from './components/retrieval/graph/graph.class.js';
import type { LyraGroundingSummaryEventMap } from './components/retrieval/grounding-summary/grounding-summary.class.js';
import type { LyraIngestionQueueEventMap } from './components/retrieval/ingestion-queue/ingestion-queue.class.js';
import type { LyraKnowledgeBaseAdminEventMap } from './components/retrieval/knowledge-base-admin/knowledge-base-admin.class.js';
import type { LyraKnowledgeBaseEventMap } from './components/retrieval/knowledge-base/knowledge-base.class.js';
import type { LyraKnowledgeGraphExplorerEventMap } from './components/retrieval/knowledge-graph-explorer/knowledge-graph-explorer.class.js';
import type { LyraMemoryPanelEventMap } from './components/retrieval/memory-panel/memory-panel.class.js';
import type { LyraMindMapEventMap } from './components/retrieval/mind-map/mind-map.class.js';
import type { LyraNeighborListEventMap } from './components/retrieval/neighbor-list/neighbor-list.class.js';
import type { LyraNodePaletteEventMap } from './components/retrieval/node-palette/node-palette.class.js';
import type { LyraPathStripEventMap } from './components/retrieval/path-strip/path-strip.class.js';
import type { LyraProvenancePanelEventMap } from './components/retrieval/provenance-panel/provenance-panel.class.js';
import type { LyraRagAnswerEventMap } from './components/retrieval/rag-answer/rag-answer.class.js';
import type { LyraRagEvalDashboardEventMap } from './components/retrieval/rag-eval-dashboard/rag-eval-dashboard.class.js';
import type { LyraRetrievalCompareEventMap } from './components/retrieval/retrieval-compare/retrieval-compare.class.js';
import type { LyraRetrievalResultsEventMap } from './components/retrieval/retrieval-results/retrieval-results.class.js';
import type { LyraRetrievalSearchEventMap } from './components/retrieval/retrieval-search/retrieval-search.class.js';
import type { LyraRetrievalTraceEventMap } from './components/retrieval/retrieval-trace/retrieval-trace.class.js';
import type { LyraSourceCardEventMap } from './components/retrieval/source-card/source-card.class.js';
import type { LyraSourceListEventMap } from './components/retrieval/source-list/source-list.class.js';
import type { LyraSourcePickerEventMap } from './components/retrieval/source-picker/source-picker.class.js';
import type { LyraCopyButtonEventMap } from './components/utility/copy-button/copy-button.class.js';
import type { LyraCounterEventMap } from './components/utility/counter/counter.class.js';
import type { LyraDiffViewEventMap } from './components/utility/diff-view/diff-view.class.js';
import type { LyraElementPickerEventMap } from './components/utility/element-picker/element-picker.class.js';
import type { LyraExportButtonEventMap } from './components/utility/export-button/export-button.class.js';
import type { LyraIconEventMap } from './components/utility/icon/icon.class.js';
import type { LyraIntersectionObserverEventMap } from './components/utility/intersection-observer/intersection-observer.class.js';
import type { LyraJsonViewerEventMap } from './components/utility/json-viewer/json-viewer.class.js';
import type { LyraKnownDateEventMap } from './components/utility/known-date/known-date.class.js';
import type { LyraMentionPopoverEventMap } from './components/utility/mention-popover/mention-popover.class.js';
import type { LyraMutationObserverEventMap } from './components/utility/mutation-observer/mutation-observer.class.js';
import type { LyraNumberTickerEventMap } from './components/utility/number-ticker/number-ticker.class.js';
import type { LyraPollStatusEventMap } from './components/utility/poll-status/poll-status.class.js';
import type { LyraRandomContentEventMap } from './components/utility/random-content/random-content.class.js';
import type { LyraResizeObserverEventMap } from './components/utility/resize-observer/resize-observer.class.js';
import type { LyraStylePanelEventMap } from './components/utility/style-panel/style-panel.class.js';
import type { LyraTourEventMap } from './components/utility/tour/tour.class.js';
import type { LyraTransferManagerEventMap } from './components/utility/transfer-manager/transfer-manager.class.js';
import type { LyraArchiveViewerEventMap } from './components/viewers/archive-viewer/archive-viewer.class.js';
import type { LyraCalendarViewerEventMap } from './components/viewers/calendar-viewer/calendar-viewer.class.js';
import type { LyraContactViewerEventMap } from './components/viewers/contact-viewer/contact-viewer.class.js';
import type { LyraCsvViewerEventMap } from './components/viewers/csv-viewer/csv-viewer.class.js';
import type { LyraDatasetViewerEventMap } from './components/viewers/dataset-viewer/dataset-viewer.class.js';
import type { LyraDiagramViewerEventMap } from './components/viewers/diagram-viewer/diagram-viewer.class.js';
import type { LyraDocumentCompareEventMap } from './components/viewers/document-compare/document-compare.class.js';
import type { LyraDocumentPreviewEventMap } from './components/viewers/document-preview/document-preview.class.js';
import type { LyraDocumentViewerEventMap } from './components/viewers/document-viewer/document-viewer.class.js';
import type { LyraDocxViewerEventMap } from './components/viewers/docx-viewer/docx-viewer.class.js';
import type { LyraEbookViewerEventMap } from './components/viewers/ebook-viewer/ebook-viewer.class.js';
import type { LyraEmailViewerEventMap } from './components/viewers/email-viewer/email-viewer.class.js';
import type { LyraGeoJsonViewerEventMap } from './components/viewers/geojson-view/geojson-viewer.class.js';
import type { LyraHighlightLayerEventMap } from './components/viewers/highlight-layer/highlight-layer.class.js';
import type { LyraHtmlViewerEventMap } from './components/viewers/html-viewer/html-viewer.class.js';
import type { LyraIncludeEventMap } from './components/viewers/include/include.class.js';
import type { LyraModelViewerEventMap } from './components/viewers/model-viewer/model-viewer.class.js';
import type { LyraNotebookViewerEventMap } from './components/viewers/notebook-viewer/notebook-viewer.class.js';
import type { LyraOpenapiViewerEventMap } from './components/viewers/openapi-viewer/openapi-viewer.class.js';
import type { LyraPageRailEventMap } from './components/viewers/page-rail/page-rail.class.js';
import type { LyraPdfViewerEventMap } from './components/viewers/pdf-viewer/pdf-viewer.class.js';
import type { LyraPptxViewerEventMap } from './components/viewers/pptx-viewer/pptx-viewer.class.js';
import type { LyraSpreadsheetViewerEventMap } from './components/viewers/spreadsheet-viewer/spreadsheet-viewer.class.js';
import type { LyraSvgViewerEventMap } from './components/viewers/svg-viewer/svg-viewer.class.js';
import type { LyraXmlViewerEventMap } from './components/viewers/xml-viewer/xml-viewer.class.js';
import type { LyraAnchorTargetEventMap } from './internal/anchor-target-base.js';
import type { LyraTextViewerTargetEventMap } from './internal/text-viewer-target.js';
import type { LyraStyleEventMap } from './theme/theme.js';

/**
 * `lr-action` — dispatched by `<lr-todo-list>`; detail `LyraTodoListEventMap['lr-action']`.
 */
export type LyraActionEvent = LyraTodoListEventMap['lr-action'];

/**
 * `lr-activate` — dispatched by 19 components: `<lr-app-rail-item>`, `<lr-combobox>`,
 * `<lr-country-picker>`, `<lr-currency-picker>`, `<lr-data-grid>`, `<lr-emoji-picker>`,
 * `<lr-knowledge-base-admin>`, `<lr-pagination>`, `<lr-radio-button>`, `<lr-radio-group>`,
 * `<lr-radio>`, `<lr-rating>`, `<lr-segmented>`, `<lr-select>`, `<lr-swatch-picker>`,
 * `<lr-tab-group>`, `<lr-time-zone-picker>`, `<lr-unit-picker>`, `<lr-widget>`; detail union of
 * 14, e.g. `LyraAppRailItemEventMap['lr-activate']`.
 */
export type LyraActivateEvent =
  | LyraAppRailItemEventMap['lr-activate']
  | LyraComboboxEventMap['lr-activate']
  | LyraDataGridEventMap['lr-activate']
  | LyraEmojiPickerEventMap['lr-activate']
  | LyraKnowledgeBaseAdminEventMap['lr-activate']
  | LyraPaginationEventMap['lr-activate']
  | LyraRadioEventMap['lr-activate']
  | LyraRadioGroupEventMap['lr-activate']
  | LyraRatingEventMap['lr-activate']
  | LyraSegmentedEventMap['lr-activate']
  | LyraSelectEventMap['lr-activate']
  | LyraSwatchPickerEventMap['lr-activate']
  | LyraTabGroupEventMap['lr-activate']
  | LyraWidgetEventMap['lr-activate'];

/**
 * `lr-add` — dispatched by `<lr-memory-panel>`; detail `LyraMemoryPanelEventMap['lr-add']`.
 */
export type LyraAddEvent = LyraMemoryPanelEventMap['lr-add'];

/**
 * `lr-add-condition` — dispatched by `<lr-condition-builder>`; detail
 * `LyraConditionBuilderEventMap['lr-add-condition']`.
 */
export type LyraAddConditionEvent = LyraConditionBuilderEventMap['lr-add-condition'];

/**
 * `lr-after-collapse` — dispatched by 3 components: `<lr-accordion>`, `<lr-tree-item>`,
 * `<lr-tree>`; detail union of 3, e.g. `LyraAccordionEventMap['lr-after-collapse']`.
 */
export type LyraAfterCollapseEvent =
  | LyraAccordionEventMap['lr-after-collapse']
  | LyraTreeEventMap['lr-after-collapse']
  | LyraTreeItemEventMap['lr-after-collapse'];

/**
 * `lr-after-expand` — dispatched by 3 components: `<lr-accordion>`, `<lr-tree-item>`, `<lr-tree>`;
 * detail union of 3, e.g. `LyraAccordionEventMap['lr-after-expand']`.
 */
export type LyraAfterExpandEvent =
  | LyraAccordionEventMap['lr-after-expand']
  | LyraTreeEventMap['lr-after-expand']
  | LyraTreeItemEventMap['lr-after-expand'];

/**
 * `lr-after-hide` — dispatched by 28 components: `<lr-action-bar>`, `<lr-alert>`,
 * `<lr-color-picker>`, `<lr-combobox>`, `<lr-command-palette>`, `<lr-context-menu>`,
 * `<lr-country-picker>`, `<lr-currency-picker>`, `<lr-date-input>`, `<lr-details>`, `<lr-dialog>`,
 * `<lr-drawer>`, `<lr-dropdown>`, `<lr-help>`, `<lr-lightbox>`, `<lr-locale-picker>`,
 * `<lr-model-select>`, `<lr-popover>`, `<lr-select>`, `<lr-sheet>`, `<lr-time-input>`,
 * `<lr-time-zone-picker>`, `<lr-toast-item>`, `<lr-tooltip>`, `<lr-tour>`, `<lr-tree-select>`,
 * `<lr-unit-picker>`, `<lr-voice-picker>`; detail union of 22, e.g.
 * `LyraActionBarEventMap['lr-after-hide']`.
 */
export type LyraAfterHideEvent =
  | LyraActionBarEventMap['lr-after-hide']
  | LyraAlertEventMap['lr-after-hide']
  | LyraColorPickerEventMap['lr-after-hide']
  | LyraComboboxEventMap['lr-after-hide']
  | LyraCommandPaletteEventMap['lr-after-hide']
  | LyraContextMenuEventMap['lr-after-hide']
  | LyraDateInputEventMap['lr-after-hide']
  | LyraDetailsEventMap['lr-after-hide']
  | LyraDialogEventMap['lr-after-hide']
  | LyraHelpEventMap['lr-after-hide']
  | LyraLightboxEventMap['lr-after-hide']
  | LyraLocalePickerEventMap['lr-after-hide']
  | LyraModelSelectEventMap['lr-after-hide']
  | LyraPopoverEventMap['lr-after-hide']
  | LyraSelectEventMap['lr-after-hide']
  | LyraSheetEventMap['lr-after-hide']
  | LyraTimeInputEventMap['lr-after-hide']
  | LyraToastItemEventMap['lr-after-hide']
  | LyraTooltipEventMap['lr-after-hide']
  | LyraTourEventMap['lr-after-hide']
  | LyraTreeSelectEventMap['lr-after-hide']
  | LyraVoicePickerEventMap['lr-after-hide'];

/**
 * `lr-after-show` — dispatched by 28 components: `<lr-action-bar>`, `<lr-alert>`,
 * `<lr-color-picker>`, `<lr-combobox>`, `<lr-command-palette>`, `<lr-context-menu>`,
 * `<lr-country-picker>`, `<lr-currency-picker>`, `<lr-date-input>`, `<lr-details>`, `<lr-dialog>`,
 * `<lr-drawer>`, `<lr-dropdown>`, `<lr-help>`, `<lr-lightbox>`, `<lr-locale-picker>`,
 * `<lr-model-select>`, `<lr-popover>`, `<lr-select>`, `<lr-sheet>`, `<lr-time-input>`,
 * `<lr-time-zone-picker>`, `<lr-toast-item>`, `<lr-tooltip>`, `<lr-tour>`, `<lr-tree-select>`,
 * `<lr-unit-picker>`, `<lr-voice-picker>`; detail union of 22, e.g.
 * `LyraActionBarEventMap['lr-after-show']`.
 */
export type LyraAfterShowEvent =
  | LyraActionBarEventMap['lr-after-show']
  | LyraAlertEventMap['lr-after-show']
  | LyraColorPickerEventMap['lr-after-show']
  | LyraComboboxEventMap['lr-after-show']
  | LyraCommandPaletteEventMap['lr-after-show']
  | LyraContextMenuEventMap['lr-after-show']
  | LyraDateInputEventMap['lr-after-show']
  | LyraDetailsEventMap['lr-after-show']
  | LyraDialogEventMap['lr-after-show']
  | LyraHelpEventMap['lr-after-show']
  | LyraLightboxEventMap['lr-after-show']
  | LyraLocalePickerEventMap['lr-after-show']
  | LyraModelSelectEventMap['lr-after-show']
  | LyraPopoverEventMap['lr-after-show']
  | LyraSelectEventMap['lr-after-show']
  | LyraSheetEventMap['lr-after-show']
  | LyraTimeInputEventMap['lr-after-show']
  | LyraToastItemEventMap['lr-after-show']
  | LyraTooltipEventMap['lr-after-show']
  | LyraTourEventMap['lr-after-show']
  | LyraTreeSelectEventMap['lr-after-show']
  | LyraVoicePickerEventMap['lr-after-show'];

/**
 * `lr-anchor-result` — dispatched by 25 components: `<lr-archive-viewer>`, `<lr-av-player>`,
 * `<lr-calendar-viewer>`, `<lr-contact-viewer>`, `<lr-csv-viewer>`, `<lr-dataset-viewer>`,
 * `<lr-diff-view>`, `<lr-document-compare>`, `<lr-document-viewer>`, `<lr-docx-viewer>`,
 * `<lr-ebook-viewer>`, `<lr-email-viewer>`, `<lr-geojson-viewer>`, `<lr-html-viewer>`,
 * `<lr-image-viewer>`, `<lr-include>`, `<lr-markdown-core>`, `<lr-markdown>`,
 * `<lr-message-parts>`, `<lr-notebook-viewer>`, `<lr-pdf-viewer>`, `<lr-pptx-viewer>`,
 * `<lr-spreadsheet-viewer>`, `<lr-svg-viewer>`, `<lr-xml-viewer>`; detail union of 13, e.g.
 * `LyraAnchorTargetEventMap['lr-anchor-result']`.
 */
export type LyraAnchorResultEvent =
  | LyraAnchorTargetEventMap['lr-anchor-result']
  | LyraAvPlayerEventMap['lr-anchor-result']
  | LyraCalendarViewerEventMap['lr-anchor-result']
  | LyraContactViewerEventMap['lr-anchor-result']
  | LyraDiffViewEventMap['lr-anchor-result']
  | LyraDocumentViewerEventMap['lr-anchor-result']
  | LyraEmailViewerEventMap['lr-anchor-result']
  | LyraGeoJsonViewerEventMap['lr-anchor-result']
  | LyraHtmlViewerEventMap['lr-anchor-result']
  | LyraImageViewerEventMap['lr-anchor-result']
  | LyraIncludeEventMap['lr-anchor-result']
  | LyraPptxViewerEventMap['lr-anchor-result']
  | LyraXmlViewerEventMap['lr-anchor-result'];

/**
 * `lr-annotatable-change` — dispatched by `<lr-image-viewer>`; detail
 * `LyraImageViewerEventMap['lr-annotatable-change']`.
 */
export type LyraAnnotatableChangeEvent = LyraImageViewerEventMap['lr-annotatable-change'];

/**
 * `lr-annotation-activate` — dispatched by `<lr-pdf-viewer>`; detail
 * `LyraPdfViewerEventMap['lr-annotation-activate']`.
 */
export type LyraAnnotationActivateEvent = LyraPdfViewerEventMap['lr-annotation-activate'];

/**
 * `lr-annotation-change` — dispatched by 2 components: `<lr-image-editor>`, `<lr-pdf-viewer>`;
 * detail union of 2, e.g. `LyraImageEditorEventMap['lr-annotation-change']`.
 */
export type LyraAnnotationChangeEvent =
  | LyraImageEditorEventMap['lr-annotation-change']
  | LyraPdfViewerEventMap['lr-annotation-change'];

/**
 * `lr-annotation-create` — dispatched by `<lr-image-viewer>`; detail
 * `LyraImageViewerEventMap['lr-annotation-create']`.
 */
export type LyraAnnotationCreateEvent = LyraImageViewerEventMap['lr-annotation-create'];

/**
 * `lr-annotation-create-request` — dispatched by `<lr-pdf-viewer>`; detail
 * `LyraPdfViewerEventMap['lr-annotation-create-request']`.
 */
export type LyraAnnotationCreateRequestEvent = LyraPdfViewerEventMap['lr-annotation-create-request'];

/**
 * `lr-annotation-delete-request` — dispatched by `<lr-pdf-viewer>`; detail
 * `LyraPdfViewerEventMap['lr-annotation-delete-request']`.
 */
export type LyraAnnotationDeleteRequestEvent = LyraPdfViewerEventMap['lr-annotation-delete-request'];

/**
 * `lr-annotation-update-request` — dispatched by `<lr-pdf-viewer>`; detail
 * `LyraPdfViewerEventMap['lr-annotation-update-request']`.
 */
export type LyraAnnotationUpdateRequestEvent = LyraPdfViewerEventMap['lr-annotation-update-request'];

/**
 * `lr-approval-close` — dispatched by 2 components: `<lr-approval-queue>`, `<lr-tool-timeline>`;
 * detail union of 2, e.g. `LyraApprovalQueueEventMap['lr-approval-close']`.
 */
export type LyraApprovalCloseEvent =
  | LyraApprovalQueueEventMap['lr-approval-close']
  | LyraToolTimelineEventMap['lr-approval-close'];

/**
 * `lr-approval-decision-request` — dispatched by 4 components: `<lr-agent-workspace>`,
 * `<lr-approval-queue>`, `<lr-eval-run>`, `<lr-tool-timeline>`; detail union of 4, e.g.
 * `LyraAgentWorkspaceEventMap['lr-approval-decision-request']`.
 */
export type LyraApprovalDecisionRequestEvent =
  | LyraAgentWorkspaceEventMap['lr-approval-decision-request']
  | LyraApprovalQueueEventMap['lr-approval-decision-request']
  | LyraEvalRunEventMap['lr-approval-decision-request']
  | LyraToolTimelineEventMap['lr-approval-decision-request'];

/**
 * `lr-approval-open` — dispatched by 2 components: `<lr-approval-queue>`, `<lr-tool-timeline>`;
 * detail union of 2, e.g. `LyraApprovalQueueEventMap['lr-approval-open']`.
 */
export type LyraApprovalOpenEvent =
  | LyraApprovalQueueEventMap['lr-approval-open']
  | LyraToolTimelineEventMap['lr-approval-open'];

/**
 * `lr-approval-select` — dispatched by `<lr-approval-queue>`; detail
 * `LyraApprovalQueueEventMap['lr-approval-select']`.
 */
export type LyraApprovalSelectEvent = LyraApprovalQueueEventMap['lr-approval-select'];

/**
 * `lr-approve-request` — dispatched by 2 components: `<lr-confirm-bar>`,
 * `<lr-tool-approval-dialog>`; detail union of 2, e.g.
 * `LyraConfirmBarEventMap['lr-approve-request']`.
 */
export type LyraApproveRequestEvent =
  | LyraConfirmBarEventMap['lr-approve-request']
  | LyraToolApprovalDialogEventMap['lr-approve-request'];

/**
 * `lr-artifact-view-change` — dispatched by `<lr-artifact-panel>`; detail
 * `LyraArtifactPanelEventMap['lr-artifact-view-change']`.
 */
export type LyraArtifactViewChangeEvent = LyraArtifactPanelEventMap['lr-artifact-view-change'];

/**
 * `lr-artifact-view-change-request` — dispatched by `<lr-artifact-panel>`; detail
 * `LyraArtifactPanelEventMap['lr-artifact-view-change-request']`.
 */
export type LyraArtifactViewChangeRequestEvent = LyraArtifactPanelEventMap['lr-artifact-view-change-request'];

/**
 * `lr-attachment-open` — dispatched by `<lr-email-viewer>`; detail
 * `LyraEmailViewerEventMap['lr-attachment-open']`.
 */
export type LyraAttachmentOpenEvent = LyraEmailViewerEventMap['lr-attachment-open'];

/**
 * `lr-attachment-preview-request` — dispatched by `<lr-prompt-input>`; detail
 * `LyraPromptInputEventMap['lr-attachment-preview-request']`.
 */
export type LyraAttachmentPreviewRequestEvent = LyraPromptInputEventMap['lr-attachment-preview-request'];

/**
 * `lr-attachment-remove` — dispatched by `<lr-prompt-input>`; detail
 * `LyraPromptInputEventMap['lr-attachment-remove']`.
 */
export type LyraAttachmentRemoveEvent = LyraPromptInputEventMap['lr-attachment-remove'];

/**
 * `lr-attachment-retry` — dispatched by `<lr-prompt-input>`; detail
 * `LyraPromptInputEventMap['lr-attachment-retry']`.
 */
export type LyraAttachmentRetryEvent = LyraPromptInputEventMap['lr-attachment-retry'];

/**
 * `lr-attachments-add` — dispatched by `<lr-prompt-input>`; detail
 * `LyraPromptInputEventMap['lr-attachments-add']`.
 */
export type LyraAttachmentsAddEvent = LyraPromptInputEventMap['lr-attachments-add'];

/**
 * `lr-audio-request` — dispatched by 2 components: `<lr-attachment-trigger>`, `<lr-prompt-input>`;
 * detail union of 2, e.g. `LyraAttachmentTriggerEventMap['lr-audio-request']`.
 */
export type LyraAudioRequestEvent =
  | LyraAttachmentTriggerEventMap['lr-audio-request']
  | LyraPromptInputEventMap['lr-audio-request'];

/**
 * `lr-autoload-error` — dispatched by `AutoloaderEventMap`; detail
 * `AutoloaderEventMap['lr-autoload-error']`.
 */
export type LyraAutoloadErrorEvent = AutoloaderEventMap['lr-autoload-error'];

/**
 * `lr-autoload-loaded` — dispatched by `AutoloaderEventMap`; detail
 * `AutoloaderEventMap['lr-autoload-loaded']`.
 */
export type LyraAutoloadLoadedEvent = AutoloaderEventMap['lr-autoload-loaded'];

/**
 * `lr-autoload-preload` — dispatched by `AutoloaderEventMap`; detail
 * `AutoloaderEventMap['lr-autoload-preload']`.
 */
export type LyraAutoloadPreloadEvent = AutoloaderEventMap['lr-autoload-preload'];

/**
 * `lr-autoload-traversal-error` — dispatched by `AutoloaderEventMap`; detail
 * `AutoloaderEventMap['lr-autoload-traversal-error']`.
 */
export type LyraAutoloadTraversalErrorEvent = AutoloaderEventMap['lr-autoload-traversal-error'];

/**
 * `lr-before-page-change` — dispatched by 3 components: `<lr-data-grid>`, `<lr-pagination>`,
 * `<lr-table>`; detail union of 3, e.g. `LyraDataGridEventMap['lr-before-page-change']`.
 */
export type LyraBeforePageChangeEvent =
  | LyraDataGridEventMap['lr-before-page-change']
  | LyraPaginationEventMap['lr-before-page-change']
  | LyraTableEventMap['lr-before-page-change'];

/**
 * `lr-before-page-size-change` — dispatched by `<lr-pagination>`; detail
 * `LyraPaginationEventMap['lr-before-page-size-change']`.
 */
export type LyraBeforePageSizeChangeEvent = LyraPaginationEventMap['lr-before-page-size-change'];

/**
 * `lr-before-step-change` — dispatched by `<lr-stepper>`; detail
 * `LyraStepperEventMap['lr-before-step-change']`.
 */
export type LyraBeforeStepChangeEvent = LyraStepperEventMap['lr-before-step-change'];

/**
 * `lr-branch-change` — dispatched by `<lr-branch-picker>`; detail
 * `LyraBranchPickerEventMap['lr-branch-change']`.
 */
export type LyraBranchChangeEvent = LyraBranchPickerEventMap['lr-branch-change'];

/**
 * `lr-bulk-toggle` — dispatched by `<lr-tree>`; detail `LyraTreeEventMap['lr-bulk-toggle']`.
 */
export type LyraBulkToggleEvent = LyraTreeEventMap['lr-bulk-toggle'];

/**
 * `lr-calendar-geometry-change` — dispatched by `<lr-heatmap>`; detail
 * `LyraHeatmapEventMap['lr-calendar-geometry-change']`.
 */
export type LyraCalendarGeometryChangeEvent = LyraHeatmapEventMap['lr-calendar-geometry-change'];

/**
 * `lr-camera-change` — dispatched by 5 components: `<lr-barcode-scanner>`, `<lr-chart-3d>`,
 * `<lr-graph>`, `<lr-knowledge-graph-explorer>`, `<lr-model-viewer>`; detail union of 5, e.g.
 * `LyraBarcodeScannerEventMap['lr-camera-change']`.
 */
export type LyraCameraChangeEvent =
  | LyraBarcodeScannerEventMap['lr-camera-change']
  | LyraChart3dEventMap['lr-camera-change']
  | LyraGraphEventMap['lr-camera-change']
  | LyraKnowledgeGraphExplorerEventMap['lr-camera-change']
  | LyraModelViewerEventMap['lr-camera-change'];

/**
 * `lr-camera-request` — dispatched by 2 components: `<lr-attachment-trigger>`,
 * `<lr-prompt-input>`; detail union of 2, e.g.
 * `LyraAttachmentTriggerEventMap['lr-camera-request']`.
 */
export type LyraCameraRequestEvent =
  | LyraAttachmentTriggerEventMap['lr-camera-request']
  | LyraPromptInputEventMap['lr-camera-request'];

/**
 * `lr-cancel` — dispatched by 4 components: `<lr-animation>`, `<lr-editable>`,
 * `<lr-ingestion-queue>`, `<lr-retrieval-search>`; detail union of 4, e.g.
 * `LyraAnimationEventMap['lr-cancel']`.
 */
export type LyraCancelEvent =
  | LyraAnimationEventMap['lr-cancel']
  | LyraEditableEventMap['lr-cancel']
  | LyraIngestionQueueEventMap['lr-cancel']
  | LyraRetrievalSearchEventMap['lr-cancel'];

/**
 * `lr-card-activate` — dispatched by `<lr-card>`; detail `LyraCardEventMap['lr-card-activate']`.
 */
export type LyraCardActivateEvent = LyraCardEventMap['lr-card-activate'];

/**
 * `lr-card-move` — dispatched by `<lr-kanban>`; detail `LyraKanbanEventMap['lr-card-move']`.
 */
export type LyraCardMoveEvent = LyraKanbanEventMap['lr-card-move'];

/**
 * `lr-card-move-request` — dispatched by `<lr-kanban>`; detail
 * `LyraKanbanEventMap['lr-card-move-request']`.
 */
export type LyraCardMoveRequestEvent = LyraKanbanEventMap['lr-card-move-request'];

/**
 * `lr-category-activate` — dispatched by `<lr-lite-chart>`; detail
 * `LyraLiteChartEventMap['lr-category-activate']`.
 */
export type LyraCategoryActivateEvent = LyraLiteChartEventMap['lr-category-activate'];

/**
 * `lr-cell-activate` — dispatched by `<lr-heatmap>`; detail
 * `LyraHeatmapEventMap['lr-cell-activate']`.
 */
export type LyraCellActivateEvent = LyraHeatmapEventMap['lr-cell-activate'];

/**
 * `lr-cell-click` — dispatched by `<lr-data-grid>`; detail
 * `LyraDataGridEventMap['lr-cell-click']`.
 */
export type LyraCellClickEvent = LyraDataGridEventMap['lr-cell-click'];

/**
 * `lr-cell-contextmenu` — dispatched by `<lr-data-grid>`; detail
 * `LyraDataGridEventMap['lr-cell-contextmenu']`.
 */
export type LyraCellContextmenuEvent = LyraDataGridEventMap['lr-cell-contextmenu'];

/**
 * `lr-cell-edit` — dispatched by 2 components: `<lr-data-grid>`, `<lr-table>`; detail union of 2,
 * e.g. `LyraDataGridEventMap['lr-cell-edit']`.
 */
export type LyraCellEditEvent =
  | LyraDataGridEventMap['lr-cell-edit']
  | LyraTableEventMap['lr-cell-edit'];

/**
 * `lr-cell-edit-invalid` — dispatched by `<lr-data-grid>`; detail
 * `LyraDataGridEventMap['lr-cell-edit-invalid']`.
 */
export type LyraCellEditInvalidEvent = LyraDataGridEventMap['lr-cell-edit-invalid'];

/**
 * `lr-cell-edit-request` — dispatched by `<lr-data-grid>`; detail
 * `LyraDataGridEventMap['lr-cell-edit-request']`.
 */
export type LyraCellEditRequestEvent = LyraDataGridEventMap['lr-cell-edit-request'];

/**
 * `lr-cell-input` — dispatched by `<lr-table>`; detail `LyraTableEventMap['lr-cell-input']`.
 */
export type LyraCellInputEvent = LyraTableEventMap['lr-cell-input'];

/**
 * `lr-cell-move` — dispatched by `<lr-dashboard-grid>`; detail
 * `LyraDashboardGridEventMap['lr-cell-move']`.
 */
export type LyraCellMoveEvent = LyraDashboardGridEventMap['lr-cell-move'];

/**
 * `lr-cell-range-change` — dispatched by `<lr-data-grid>`; detail
 * `LyraDataGridEventMap['lr-cell-range-change']`.
 */
export type LyraCellRangeChangeEvent = LyraDataGridEventMap['lr-cell-range-change'];

/**
 * `lr-cell-resize` — dispatched by `<lr-dashboard-grid>`; detail
 * `LyraDashboardGridEventMap['lr-cell-resize']`.
 */
export type LyraCellResizeEvent = LyraDashboardGridEventMap['lr-cell-resize'];

/**
 * `lr-change` — dispatched by 62 components: `<lr-chat-composer>`, `<lr-checkbox-group>`,
 * `<lr-checkbox>`, `<lr-chip-group>`, `<lr-chip>`, `<lr-code-editor>`, `<lr-color-picker>`,
 * `<lr-combobox>`, `<lr-country-picker>`, `<lr-currency-picker>`, `<lr-date-input>`,
 * `<lr-date-picker>`, `<lr-date-time-input>`, `<lr-duration-input>`, `<lr-editable>`,
 * `<lr-emoji-picker>`, `<lr-file-input>`, `<lr-graph-query-builder>`, `<lr-image-comparer>`,
 * `<lr-image-editor>`, `<lr-input>`, `<lr-key-value-input>`, `<lr-known-date>`,
 * `<lr-locale-picker>`, `<lr-markdown-editor>`, `<lr-model-select>`, `<lr-model-settings-panel>`,
 * `<lr-native-time-input>`, `<lr-number-input>`, `<lr-otp-input>`, `<lr-period-picker>`,
 * `<lr-phone-input>`, `<lr-prompt-input>`, `<lr-prompt-studio>`, `<lr-radio-button>`,
 * `<lr-radio-group>`, `<lr-radio>`, `<lr-rating>`, `<lr-recurrence-input>`,
 * `<lr-rich-text-editor>`, `<lr-rubric-form>`, `<lr-search-query-input>`, `<lr-segmented>`,
 * `<lr-select>`, `<lr-signature-pad>`, `<lr-slider>`, `<lr-style-panel>`, `<lr-swatch-picker>`,
 * `<lr-switch>`, `<lr-textarea>`, `<lr-time-input>`, `<lr-time-range>`, `<lr-time-zone-picker>`,
 * `<lr-toggle-group>`, `<lr-toggle>`, `<lr-token-input>`, `<lr-tool-param-form>`,
 * `<lr-tool-select-dialog>`, `<lr-transfer-list>`, `<lr-tree-select>`, `<lr-unit-picker>`,
 * `<lr-voice-picker>`; detail union of 56, e.g. `LyraCatalogPickerEventMap['lr-change']`.
 */
export type LyraChangeEvent =
  | LyraCatalogPickerEventMap['lr-change']
  | LyraChatComposerEventMap['lr-change']
  | LyraCheckboxEventMap['lr-change']
  | LyraCheckboxGroupEventMap['lr-change']
  | LyraChipEventMap['lr-change']
  | LyraChipGroupEventMap['lr-change']
  | LyraCodeEditorEventMap['lr-change']
  | LyraColorPickerEventMap['lr-change']
  | LyraComboboxEventMap['lr-change']
  | LyraDateInputEventMap['lr-change']
  | LyraDatePickerEventMap['lr-change']
  | LyraDateTimeInputEventMap['lr-change']
  | LyraDurationInputEventMap['lr-change']
  | LyraEditableEventMap['lr-change']
  | LyraEmojiPickerEventMap['lr-change']
  | LyraFileInputEventMap['lr-change']
  | LyraGraphQueryBuilderEventMap['lr-change']
  | LyraImageComparerEventMap['lr-change']
  | LyraImageEditorEventMap['lr-change']
  | LyraInputEventMap['lr-change']
  | LyraKeyValueInputEventMap['lr-change']
  | LyraKnownDateEventMap['lr-change']
  | LyraLocalePickerEventMap['lr-change']
  | LyraMarkdownEditorEventMap['lr-change']
  | LyraModelSelectEventMap['lr-change']
  | LyraModelSettingsPanelEventMap['lr-change']
  | LyraOtpInputEventMap['lr-change']
  | LyraPeriodPickerEventMap['lr-change']
  | LyraPhoneInputEventMap['lr-change']
  | LyraPromptInputEventMap['lr-change']
  | LyraPromptStudioEventMap['lr-change']
  | LyraRadioEventMap['lr-change']
  | LyraRadioGroupEventMap['lr-change']
  | LyraRatingEventMap['lr-change']
  | LyraRecurrenceInputEventMap['lr-change']
  | LyraRichTextEditorEventMap['lr-change']
  | LyraRubricFormEventMap['lr-change']
  | LyraSearchQueryInputEventMap['lr-change']
  | LyraSegmentedEventMap['lr-change']
  | LyraSelectEventMap['lr-change']
  | LyraSignaturePadEventMap['lr-change']
  | LyraSliderEventMap['lr-change']
  | LyraStylePanelEventMap['lr-change']
  | LyraSwatchPickerEventMap['lr-change']
  | LyraSwitchEventMap['lr-change']
  | LyraTextareaEventMap['lr-change']
  | LyraTimeInputEventMap['lr-change']
  | LyraTimeRangeEventMap['lr-change']
  | LyraToggleEventMap['lr-change']
  | LyraToggleGroupEventMap['lr-change']
  | LyraTokenInputEventMap['lr-change']
  | LyraToolParamFormEventMap['lr-change']
  | LyraToolSelectDialogEventMap['lr-change']
  | LyraTransferListEventMap['lr-change']
  | LyraTreeSelectEventMap['lr-change']
  | LyraVoicePickerEventMap['lr-change'];

/**
 * `lr-change-decision-request` — dispatched by `<lr-change-review>`; detail
 * `LyraChangeReviewEventMap['lr-change-decision-request']`.
 */
export type LyraChangeDecisionRequestEvent = LyraChangeReviewEventMap['lr-change-decision-request'];

/**
 * `lr-change-request` — dispatched by 30 components: `<lr-checkbox-group>`, `<lr-checkbox>`,
 * `<lr-chip>`, `<lr-color-picker>`, `<lr-combobox>`, `<lr-country-picker>`,
 * `<lr-currency-picker>`, `<lr-date-picker>`, `<lr-input>`, `<lr-locale-picker>`,
 * `<lr-model-select>`, `<lr-native-time-input>`, `<lr-number-input>`, `<lr-period-picker>`,
 * `<lr-prompt-studio>`, `<lr-radio-button>`, `<lr-radio-group>`, `<lr-radio>`, `<lr-rating>`,
 * `<lr-recurrence-input>`, `<lr-segmented>`, `<lr-select>`, `<lr-swatch-picker>`, `<lr-switch>`,
 * `<lr-time-zone-picker>`, `<lr-toggle-group>`, `<lr-toggle>`, `<lr-tool-select-dialog>`,
 * `<lr-unit-picker>`, `<lr-voice-picker>`; detail union of 23, e.g.
 * `LyraCatalogPickerEventMap['lr-change-request']`.
 */
export type LyraChangeRequestEvent =
  | LyraCatalogPickerEventMap['lr-change-request']
  | LyraCheckboxEventMap['lr-change-request']
  | LyraCheckboxGroupEventMap['lr-change-request']
  | LyraChipEventMap['lr-change-request']
  | LyraColorPickerEventMap['lr-change-request']
  | LyraComboboxEventMap['lr-change-request']
  | LyraDatePickerEventMap['lr-change-request']
  | LyraInputEventMap['lr-change-request']
  | LyraLocalePickerEventMap['lr-change-request']
  | LyraModelSelectEventMap['lr-change-request']
  | LyraPeriodPickerEventMap['lr-change-request']
  | LyraPromptStudioEventMap['lr-change-request']
  | LyraRadioEventMap['lr-change-request']
  | LyraRadioGroupEventMap['lr-change-request']
  | LyraRatingEventMap['lr-change-request']
  | LyraSegmentedEventMap['lr-change-request']
  | LyraSelectEventMap['lr-change-request']
  | LyraSwatchPickerEventMap['lr-change-request']
  | LyraSwitchEventMap['lr-change-request']
  | LyraToggleEventMap['lr-change-request']
  | LyraToggleGroupEventMap['lr-change-request']
  | LyraToolSelectDialogEventMap['lr-change-request']
  | LyraVoicePickerEventMap['lr-change-request'];

/**
 * `lr-chart-row-select` — dispatched by `<lr-chart-3d>`; detail
 * `LyraChart3dEventMap['lr-chart-row-select']`.
 */
export type LyraChartRowSelectEvent = LyraChart3dEventMap['lr-chart-row-select'];

/**
 * `lr-chart-row-select-request` — dispatched by `<lr-chart-3d>`; detail
 * `LyraChart3dEventMap['lr-chart-row-select-request']`.
 */
export type LyraChartRowSelectRequestEvent = LyraChart3dEventMap['lr-chart-row-select-request'];

/**
 * `lr-chunk-open` — dispatched by 5 components: `<lr-chunk-inspector>`, `<lr-entity-dossier>`,
 * `<lr-memory-panel>`, `<lr-provenance-panel>`, `<lr-retrieval-results>`; detail union of 3, e.g.
 * `LyraChunkInspectorEventMap['lr-chunk-open']`.
 */
export type LyraChunkOpenEvent =
  | LyraChunkInspectorEventMap['lr-chunk-open']
  | LyraMemoryPanelEventMap['lr-chunk-open']
  | LyraRetrievalResultsEventMap['lr-chunk-open'];

/**
 * `lr-chunk-select` — dispatched by `<lr-retrieval-compare>`; detail
 * `LyraRetrievalCompareEventMap['lr-chunk-select']`.
 */
export type LyraChunkSelectEvent = LyraRetrievalCompareEventMap['lr-chunk-select'];

/**
 * `lr-citation-activate` — dispatched by 2 components: `<lr-citation-badge>`,
 * `<lr-context-inspector>`; detail `LyraCitationBadgeEventMap['lr-citation-activate']`.
 */
export type LyraCitationActivateEvent = LyraCitationBadgeEventMap['lr-citation-activate'];

/**
 * `lr-citation-open` — dispatched by 5 components: `<lr-citation-badge>`, `<lr-claim-evidence>`,
 * `<lr-context-inspector>`, `<lr-grounding-summary>`, `<lr-message-parts>`; detail union of 3,
 * e.g. `LyraCitationBadgeEventMap['lr-citation-open']`.
 */
export type LyraCitationOpenEvent =
  | LyraCitationBadgeEventMap['lr-citation-open']
  | LyraClaimEvidenceEventMap['lr-citation-open']
  | LyraGroundingSummaryEventMap['lr-citation-open'];

/**
 * `lr-citation-select` — dispatched by 5 components: `<lr-agent-workspace>`,
 * `<lr-claim-evidence>`, `<lr-grounding-summary>`, `<lr-message-parts>`, `<lr-rag-answer>`; detail
 * union of 5, e.g. `LyraAgentWorkspaceEventMap['lr-citation-select']`.
 */
export type LyraCitationSelectEvent =
  | LyraAgentWorkspaceEventMap['lr-citation-select']
  | LyraClaimEvidenceEventMap['lr-citation-select']
  | LyraGroundingSummaryEventMap['lr-citation-select']
  | LyraMessagePartsEventMap['lr-citation-select']
  | LyraRagAnswerEventMap['lr-citation-select'];

/**
 * `lr-claim-select` — dispatched by 3 components: `<lr-claim-evidence>`, `<lr-grounding-summary>`,
 * `<lr-rag-answer>`; detail union of 3, e.g. `LyraClaimEvidenceEventMap['lr-claim-select']`.
 */
export type LyraClaimSelectEvent =
  | LyraClaimEvidenceEventMap['lr-claim-select']
  | LyraGroundingSummaryEventMap['lr-claim-select']
  | LyraRagAnswerEventMap['lr-claim-select'];

/**
 * `lr-clear` — dispatched by 19 components: `<lr-action-bar>`, `<lr-combobox>`,
 * `<lr-country-picker>`, `<lr-currency-picker>`, `<lr-date-input>`, `<lr-date-picker>`,
 * `<lr-input>`, `<lr-native-time-input>`, `<lr-number-input>`, `<lr-otp-input>`,
 * `<lr-recurrence-input>`, `<lr-search-query-input>`, `<lr-select>`, `<lr-signature-pad>`,
 * `<lr-time-input>`, `<lr-time-zone-picker>`, `<lr-token-input>`, `<lr-tree-select>`,
 * `<lr-unit-picker>`; detail union of 12, e.g. `LyraActionBarEventMap['lr-clear']`.
 */
export type LyraClearEvent =
  | LyraActionBarEventMap['lr-clear']
  | LyraComboboxEventMap['lr-clear']
  | LyraDateInputEventMap['lr-clear']
  | LyraDatePickerEventMap['lr-clear']
  | LyraInputEventMap['lr-clear']
  | LyraOtpInputEventMap['lr-clear']
  | LyraSearchQueryInputEventMap['lr-clear']
  | LyraSelectEventMap['lr-clear']
  | LyraSignaturePadEventMap['lr-clear']
  | LyraTimeInputEventMap['lr-clear']
  | LyraTokenInputEventMap['lr-clear']
  | LyraTreeSelectEventMap['lr-clear'];

/**
 * `lr-clear-request` — dispatched by `<lr-action-bar>`; detail
 * `LyraActionBarEventMap['lr-clear-request']`.
 */
export type LyraClearRequestEvent = LyraActionBarEventMap['lr-clear-request'];

/**
 * `lr-close` — dispatched by 17 components: `<lr-action-bar>`, `<lr-alert>`, `<lr-audio-player>`,
 * `<lr-callout>`, `<lr-command-palette>`, `<lr-dialog>`, `<lr-document-viewer>`, `<lr-drawer>`,
 * `<lr-lightbox>`, `<lr-responsive-panel>`, `<lr-sheet>`, `<lr-tab>`, `<lr-toast-item>`,
 * `<lr-tool-approval-dialog>`, `<lr-tool-result-dialog>`, `<lr-tool-select-dialog>`, `<lr-tour>`;
 * detail union of 16, e.g. `LyraActionBarEventMap['lr-close']`.
 */
export type LyraCloseEvent =
  | LyraActionBarEventMap['lr-close']
  | LyraAlertEventMap['lr-close']
  | LyraAudioPlayerEventMap['lr-close']
  | LyraCalloutEventMap['lr-close']
  | LyraCommandPaletteEventMap['lr-close']
  | LyraDialogEventMap['lr-close']
  | LyraDocumentViewerEventMap['lr-close']
  | LyraLightboxEventMap['lr-close']
  | LyraResponsivePanelEventMap['lr-close']
  | LyraSheetEventMap['lr-close']
  | LyraTabEventMap['lr-close']
  | LyraToastItemEventMap['lr-close']
  | LyraToolApprovalDialogEventMap['lr-close']
  | LyraToolResultDialogEventMap['lr-close']
  | LyraToolSelectDialogEventMap['lr-close']
  | LyraTourEventMap['lr-close'];

/**
 * `lr-close-request` — dispatched by 14 components: `<lr-action-bar>`, `<lr-alert>`,
 * `<lr-callout>`, `<lr-command-palette>`, `<lr-dialog>`, `<lr-drawer>`, `<lr-lightbox>`,
 * `<lr-responsive-panel>`, `<lr-sheet>`, `<lr-toast-item>`, `<lr-tool-approval-dialog>`,
 * `<lr-tool-result-dialog>`, `<lr-tool-select-dialog>`, `<lr-tour>`; detail union of 13, e.g.
 * `LyraActionBarEventMap['lr-close-request']`.
 */
export type LyraCloseRequestEvent =
  | LyraActionBarEventMap['lr-close-request']
  | LyraAlertEventMap['lr-close-request']
  | LyraCalloutEventMap['lr-close-request']
  | LyraCommandPaletteEventMap['lr-close-request']
  | LyraDialogEventMap['lr-close-request']
  | LyraLightboxEventMap['lr-close-request']
  | LyraResponsivePanelEventMap['lr-close-request']
  | LyraSheetEventMap['lr-close-request']
  | LyraToastItemEventMap['lr-close-request']
  | LyraToolApprovalDialogEventMap['lr-close-request']
  | LyraToolResultDialogEventMap['lr-close-request']
  | LyraToolSelectDialogEventMap['lr-close-request']
  | LyraTourEventMap['lr-close-request'];

/**
 * `lr-cluster-activate` — dispatched by `<lr-timeline>`; detail
 * `LyraTimelineEventMap['lr-cluster-activate']`.
 */
export type LyraClusterActivateEvent = LyraTimelineEventMap['lr-cluster-activate'];

/**
 * `lr-collapse` — dispatched by 4 components: `<lr-accordion>`, `<lr-tree-item>`,
 * `<lr-tree-select>`, `<lr-tree>`; detail union of 4, e.g. `LyraAccordionEventMap['lr-collapse']`.
 */
export type LyraCollapseEvent =
  | LyraAccordionEventMap['lr-collapse']
  | LyraTreeEventMap['lr-collapse']
  | LyraTreeItemEventMap['lr-collapse']
  | LyraTreeSelectEventMap['lr-collapse'];

/**
 * `lr-collision` — dispatched by `<lr-dashboard-grid>`; detail
 * `LyraDashboardGridEventMap['lr-collision']`.
 */
export type LyraCollisionEvent = LyraDashboardGridEventMap['lr-collision'];

/**
 * `lr-column-move` — dispatched by `<lr-data-grid>`; detail
 * `LyraDataGridEventMap['lr-column-move']`.
 */
export type LyraColumnMoveEvent = LyraDataGridEventMap['lr-column-move'];

/**
 * `lr-column-pin` — dispatched by `<lr-data-grid>`; detail
 * `LyraDataGridEventMap['lr-column-pin']`.
 */
export type LyraColumnPinEvent = LyraDataGridEventMap['lr-column-pin'];

/**
 * `lr-column-resize` — dispatched by 2 components: `<lr-data-grid>`, `<lr-table>`; detail union of
 * 2, e.g. `LyraDataGridEventMap['lr-column-resize']`.
 */
export type LyraColumnResizeEvent =
  | LyraDataGridEventMap['lr-column-resize']
  | LyraTableEventMap['lr-column-resize'];

/**
 * `lr-column-resize-request` — dispatched by 2 components: `<lr-data-grid>`, `<lr-table>`; detail
 * union of 2, e.g. `LyraDataGridEventMap['lr-column-resize-request']`.
 */
export type LyraColumnResizeRequestEvent =
  | LyraDataGridEventMap['lr-column-resize-request']
  | LyraTableEventMap['lr-column-resize-request'];

/**
 * `lr-column-visibility-change` — dispatched by `<lr-data-grid>`; detail
 * `LyraDataGridEventMap['lr-column-visibility-change']`.
 */
export type LyraColumnVisibilityChangeEvent = LyraDataGridEventMap['lr-column-visibility-change'];

/**
 * `lr-comment-delete` — dispatched by `<lr-comment-thread>`; detail
 * `LyraCommentThreadEventMap['lr-comment-delete']`.
 */
export type LyraCommentDeleteEvent = LyraCommentThreadEventMap['lr-comment-delete'];

/**
 * `lr-comment-delete-request` — dispatched by `<lr-comment-thread>`; detail
 * `LyraCommentThreadEventMap['lr-comment-delete-request']`.
 */
export type LyraCommentDeleteRequestEvent = LyraCommentThreadEventMap['lr-comment-delete-request'];

/**
 * `lr-comment-edit` — dispatched by `<lr-comment-thread>`; detail
 * `LyraCommentThreadEventMap['lr-comment-edit']`.
 */
export type LyraCommentEditEvent = LyraCommentThreadEventMap['lr-comment-edit'];

/**
 * `lr-comment-edit-request` — dispatched by `<lr-comment-thread>`; detail
 * `LyraCommentThreadEventMap['lr-comment-edit-request']`.
 */
export type LyraCommentEditRequestEvent = LyraCommentThreadEventMap['lr-comment-edit-request'];

/**
 * `lr-comment-react` — dispatched by `<lr-comment-thread>`; detail
 * `LyraCommentThreadEventMap['lr-comment-react']`.
 */
export type LyraCommentReactEvent = LyraCommentThreadEventMap['lr-comment-react'];

/**
 * `lr-comment-submit` — dispatched by `<lr-comment-thread>`; detail
 * `LyraCommentThreadEventMap['lr-comment-submit']`.
 */
export type LyraCommentSubmitEvent = LyraCommentThreadEventMap['lr-comment-submit'];

/**
 * `lr-comment-submit-request` — dispatched by `<lr-comment-thread>`; detail
 * `LyraCommentThreadEventMap['lr-comment-submit-request']`.
 */
export type LyraCommentSubmitRequestEvent = LyraCommentThreadEventMap['lr-comment-submit-request'];

/**
 * `lr-community-activate` — dispatched by 2 components: `<lr-graph>`,
 * `<lr-knowledge-graph-explorer>`; detail union of 2, e.g.
 * `LyraGraphEventMap['lr-community-activate']`.
 */
export type LyraCommunityActivateEvent =
  | LyraGraphEventMap['lr-community-activate']
  | LyraKnowledgeGraphExplorerEventMap['lr-community-activate'];

/**
 * `lr-complete` — dispatched by `<lr-otp-input>`; detail `LyraOtpInputEventMap['lr-complete']`.
 */
export type LyraCompleteEvent = LyraOtpInputEventMap['lr-complete'];

/**
 * `lr-connect` — dispatched by 2 components: `<lr-flow-canvas>`, `<lr-realtime-session>`; detail
 * union of 2, e.g. `LyraFlowCanvasEventMap['lr-connect']`.
 */
export type LyraConnectEvent =
  | LyraFlowCanvasEventMap['lr-connect']
  | LyraRealtimeSessionEventMap['lr-connect'];

/**
 * `lr-connector-action` — dispatched by `<lr-connector-manager>`; detail
 * `LyraConnectorManagerEventMap['lr-connector-action']`.
 */
export type LyraConnectorActionEvent = LyraConnectorManagerEventMap['lr-connector-action'];

/**
 * `lr-content-change` — dispatched by `<lr-random-content>`; detail
 * `LyraRandomContentEventMap['lr-content-change']`.
 */
export type LyraContentChangeEvent = LyraRandomContentEventMap['lr-content-change'];

/**
 * `lr-content-filtered` — dispatched by `<lr-rich-text-editor>`; detail
 * `LyraRichTextEditorEventMap['lr-content-filtered']`.
 */
export type LyraContentFilteredEvent = LyraRichTextEditorEventMap['lr-content-filtered'];

/**
 * `lr-content-settled` — dispatched by 4 components: `<lr-markdown-core>`, `<lr-markdown>`,
 * `<lr-streaming-text-core>`, `<lr-streaming-text>`; detail union of 3, e.g.
 * `LyraMarkdownCoreEventMap['lr-content-settled']`.
 */
export type LyraContentSettledEvent =
  | LyraMarkdownCoreEventMap['lr-content-settled']
  | LyraMarkdownEventMap['lr-content-settled']
  | LyraStreamingTextEventMap['lr-content-settled'];

/**
 * `lr-copy` — dispatched by 25 components: `<lr-artifact-panel>`, `<lr-code-block-core>`,
 * `<lr-code-block>`, `<lr-commit-card>`, `<lr-context-inspector>`, `<lr-copy-button>`,
 * `<lr-data-grid>`, `<lr-diagram-viewer>`, `<lr-diff-view>`, `<lr-document-compare>`,
 * `<lr-env-list>`, `<lr-json-viewer>`, `<lr-log-viewer>`, `<lr-markdown-core>`, `<lr-markdown>`,
 * `<lr-message-actions>`, `<lr-message-parts>`, `<lr-pivot-table>`, `<lr-selection-toolbar>`,
 * `<lr-stack-trace>`, `<lr-streaming-text-core>`, `<lr-streaming-text>`, `<lr-terminal>`,
 * `<lr-tool-call-block>`, `<lr-xml-viewer>`; detail union of 20, e.g.
 * `LyraArtifactPanelEventMap['lr-copy']`.
 */
export type LyraCopyEvent =
  | LyraArtifactPanelEventMap['lr-copy']
  | LyraCodeBlockBaseEventMap['lr-copy']
  | LyraCommitCardEventMap['lr-copy']
  | LyraCopyButtonEventMap['lr-copy']
  | LyraDataGridEventMap['lr-copy']
  | LyraDiagramViewerEventMap['lr-copy']
  | LyraDiffViewEventMap['lr-copy']
  | LyraDocumentCompareEventMap['lr-copy']
  | LyraEnvListEventMap['lr-copy']
  | LyraJsonViewerEventMap['lr-copy']
  | LyraLogViewerEventMap['lr-copy']
  | LyraMarkdownCoreEventMap['lr-copy']
  | LyraMarkdownEventMap['lr-copy']
  | LyraMessageActionsEventMap['lr-copy']
  | LyraPivotTableEventMap['lr-copy']
  | LyraSelectionToolbarEventMap['lr-copy']
  | LyraStackTraceEventMap['lr-copy']
  | LyraStreamingTextEventMap['lr-copy']
  | LyraTerminalEventMap['lr-copy']
  | LyraXmlViewerEventMap['lr-copy'];

/**
 * `lr-copy-error` — dispatched by 26 components: `<lr-artifact-panel>`, `<lr-code-block-core>`,
 * `<lr-code-block>`, `<lr-commit-card>`, `<lr-context-inspector>`, `<lr-copy-button>`,
 * `<lr-data-grid>`, `<lr-diagram-viewer>`, `<lr-diff-view>`, `<lr-document-compare>`,
 * `<lr-env-list>`, `<lr-json-viewer>`, `<lr-log-viewer>`, `<lr-markdown-core>`, `<lr-markdown>`,
 * `<lr-message-actions>`, `<lr-message-parts>`, `<lr-pivot-table>`, `<lr-selection-toolbar>`,
 * `<lr-stack-trace>`, `<lr-streaming-text-core>`, `<lr-streaming-text>`, `<lr-terminal>`,
 * `<lr-tool-call-block>`, `<lr-tool-result-view>`, `<lr-xml-viewer>`; detail union of 21, e.g.
 * `LyraArtifactPanelEventMap['lr-copy-error']`.
 */
export type LyraCopyErrorEvent =
  | LyraArtifactPanelEventMap['lr-copy-error']
  | LyraCodeBlockBaseEventMap['lr-copy-error']
  | LyraCommitCardEventMap['lr-copy-error']
  | LyraCopyButtonEventMap['lr-copy-error']
  | LyraDataGridEventMap['lr-copy-error']
  | LyraDiagramViewerEventMap['lr-copy-error']
  | LyraDiffViewEventMap['lr-copy-error']
  | LyraDocumentCompareEventMap['lr-copy-error']
  | LyraEnvListEventMap['lr-copy-error']
  | LyraJsonViewerEventMap['lr-copy-error']
  | LyraLogViewerEventMap['lr-copy-error']
  | LyraMarkdownCoreEventMap['lr-copy-error']
  | LyraMarkdownEventMap['lr-copy-error']
  | LyraMessageActionsEventMap['lr-copy-error']
  | LyraPivotTableEventMap['lr-copy-error']
  | LyraSelectionToolbarEventMap['lr-copy-error']
  | LyraStackTraceEventMap['lr-copy-error']
  | LyraStreamingTextEventMap['lr-copy-error']
  | LyraTerminalEventMap['lr-copy-error']
  | LyraToolResultViewEventMap['lr-copy-error']
  | LyraXmlViewerEventMap['lr-copy-error'];

/**
 * `lr-create` — dispatched by 2 components: `<lr-combobox>`, `<lr-token-input>`; detail union of
 * 2, e.g. `LyraComboboxEventMap['lr-create']`.
 */
export type LyraCreateEvent =
  | LyraComboboxEventMap['lr-create']
  | LyraTokenInputEventMap['lr-create'];

/**
 * `lr-cue-change` — dispatched by `<lr-av-player>`; detail
 * `LyraAvPlayerEventMap['lr-cue-change']`.
 */
export type LyraCueChangeEvent = LyraAvPlayerEventMap['lr-cue-change'];

/**
 * `lr-data-error` — dispatched by `<lr-data-grid>`; detail
 * `LyraDataGridEventMap['lr-data-error']`.
 */
export type LyraDataErrorEvent = LyraDataGridEventMap['lr-data-error'];

/**
 * `lr-data-view-change` — dispatched by `<lr-data-view>`; detail
 * `LyraDataViewEventMap['lr-data-view-change']`.
 */
export type LyraDataViewChangeEvent = LyraDataViewEventMap['lr-data-view-change'];

/**
 * `lr-data-view-change-request` — dispatched by `<lr-data-view>`; detail
 * `LyraDataViewEventMap['lr-data-view-change-request']`.
 */
export type LyraDataViewChangeRequestEvent = LyraDataViewEventMap['lr-data-view-change-request'];

/**
 * `lr-data-view-column-change` — dispatched by `<lr-data-view>`; detail
 * `LyraDataViewEventMap['lr-data-view-column-change']`.
 */
export type LyraDataViewColumnChangeEvent = LyraDataViewEventMap['lr-data-view-column-change'];

/**
 * `lr-data-view-column-change-request` — dispatched by `<lr-data-view>`; detail
 * `LyraDataViewEventMap['lr-data-view-column-change-request']`.
 */
export type LyraDataViewColumnChangeRequestEvent = LyraDataViewEventMap['lr-data-view-column-change-request'];

/**
 * `lr-date-select` — dispatched by 2 components: `<lr-calendar>`, `<lr-scheduler>`; detail union
 * of 2, e.g. `LyraCalendarEventMap['lr-date-select']`.
 */
export type LyraDateSelectEvent =
  | LyraCalendarEventMap['lr-date-select']
  | LyraSchedulerEventMap['lr-date-select'];

/**
 * `lr-datum-activate` — dispatched by 17 components: `<lr-bar-chart>`, `<lr-box-plot>`,
 * `<lr-bubble-chart>`, `<lr-chart>`, `<lr-chord>`, `<lr-choropleth>`, `<lr-doughnut-chart>`,
 * `<lr-histogram-core>`, `<lr-histogram>`, `<lr-line-chart>`, `<lr-lite-chart>`, `<lr-pie-chart>`,
 * `<lr-polar-area-chart>`, `<lr-radar-chart>`, `<lr-sankey>`, `<lr-scatter-chart>`,
 * `<lr-treemap>`; detail union of 8, e.g. `LyraBoxPlotEventMap['lr-datum-activate']`.
 */
export type LyraDatumActivateEvent =
  | LyraBoxPlotEventMap['lr-datum-activate']
  | LyraChartEventMap['lr-datum-activate']
  | LyraChordEventMap['lr-datum-activate']
  | LyraChoroplethEventMap['lr-datum-activate']
  | LyraHistogramCoreEventMap['lr-datum-activate']
  | LyraLiteChartEventMap['lr-datum-activate']
  | LyraSankeyEventMap['lr-datum-activate']
  | LyraTreemapEventMap['lr-datum-activate'];

/**
 * `lr-datum-visibility-change` — dispatched by 10 components: `<lr-bar-chart>`,
 * `<lr-bubble-chart>`, `<lr-chart>`, `<lr-doughnut-chart>`, `<lr-histogram>`, `<lr-line-chart>`,
 * `<lr-pie-chart>`, `<lr-polar-area-chart>`, `<lr-radar-chart>`, `<lr-scatter-chart>`; detail
 * `LyraChartEventMap['lr-datum-visibility-change']`.
 */
export type LyraDatumVisibilityChangeEvent = LyraChartEventMap['lr-datum-visibility-change'];

/**
 * `lr-datum-visibility-change-request` — dispatched by 10 components: `<lr-bar-chart>`,
 * `<lr-bubble-chart>`, `<lr-chart>`, `<lr-doughnut-chart>`, `<lr-histogram>`, `<lr-line-chart>`,
 * `<lr-pie-chart>`, `<lr-polar-area-chart>`, `<lr-radar-chart>`, `<lr-scatter-chart>`; detail
 * `LyraChartEventMap['lr-datum-visibility-change-request']`.
 */
export type LyraDatumVisibilityChangeRequestEvent = LyraChartEventMap['lr-datum-visibility-change-request'];

/**
 * `lr-decision-settled` — dispatched by 2 components: `<lr-confirm-bar>`,
 * `<lr-tool-approval-dialog>`; detail union of 2, e.g.
 * `LyraConfirmBarEventMap['lr-decision-settled']`.
 */
export type LyraDecisionSettledEvent =
  | LyraConfirmBarEventMap['lr-decision-settled']
  | LyraToolApprovalDialogEventMap['lr-decision-settled'];

/**
 * `lr-deny-request` — dispatched by 2 components: `<lr-confirm-bar>`, `<lr-tool-approval-dialog>`;
 * detail union of 2, e.g. `LyraConfirmBarEventMap['lr-deny-request']`.
 */
export type LyraDenyRequestEvent =
  | LyraConfirmBarEventMap['lr-deny-request']
  | LyraToolApprovalDialogEventMap['lr-deny-request'];

/**
 * `lr-detect` — dispatched by `<lr-barcode-scanner>`; detail
 * `LyraBarcodeScannerEventMap['lr-detect']`.
 */
export type LyraDetectEvent = LyraBarcodeScannerEventMap['lr-detect'];

/**
 * `lr-disconnect` — dispatched by `<lr-realtime-session>`; detail
 * `LyraRealtimeSessionEventMap['lr-disconnect']`.
 */
export type LyraDisconnectEvent = LyraRealtimeSessionEventMap['lr-disconnect'];

/**
 * `lr-dismiss` — dispatched by `<lr-selection-toolbar>`; detail
 * `LyraSelectionToolbarEventMap['lr-dismiss']`.
 */
export type LyraDismissEvent = LyraSelectionToolbarEventMap['lr-dismiss'];

/**
 * `lr-download` — dispatched by 4 components: `<lr-artifact-panel>`, `<lr-document-compare>`,
 * `<lr-document-preview>`, `<lr-document-viewer>`; detail union of 4, e.g.
 * `LyraArtifactPanelEventMap['lr-download']`.
 */
export type LyraDownloadEvent =
  | LyraArtifactPanelEventMap['lr-download']
  | LyraDocumentCompareEventMap['lr-download']
  | LyraDocumentPreviewEventMap['lr-download']
  | LyraDocumentViewerEventMap['lr-download'];

/**
 * `lr-download-request` — dispatched by `<lr-terminal>`; detail
 * `LyraTerminalEventMap['lr-download-request']`.
 */
export type LyraDownloadRequestEvent = LyraTerminalEventMap['lr-download-request'];

/**
 * `lr-drill` — dispatched by 4 components: `<lr-community-card>`, `<lr-entity-dossier>`,
 * `<lr-memory-panel>`, `<lr-provenance-panel>`; detail `LyraCommunityCardEventMap['lr-drill']`.
 */
export type LyraDrillEvent = LyraCommunityCardEventMap['lr-drill'];

/**
 * `lr-drilldown-category-change` — dispatched by `<lr-drilldown-panel>`; detail
 * `LyraDrilldownPanelEventMap['lr-drilldown-category-change']`.
 */
export type LyraDrilldownCategoryChangeEvent = LyraDrilldownPanelEventMap['lr-drilldown-category-change'];

/**
 * `lr-drilldown-document-download` — dispatched by `<lr-drilldown-panel>`; detail
 * `LyraDrilldownPanelEventMap['lr-drilldown-document-download']`.
 */
export type LyraDrilldownDocumentDownloadEvent = LyraDrilldownPanelEventMap['lr-drilldown-document-download'];

/**
 * `lr-drilldown-document-highlight-activate` — dispatched by `<lr-drilldown-panel>`; detail
 * `LyraDrilldownPanelEventMap['lr-drilldown-document-highlight-activate']`.
 */
export type LyraDrilldownDocumentHighlightActivateEvent = LyraDrilldownPanelEventMap['lr-drilldown-document-highlight-activate'];

/**
 * `lr-drilldown-document-render-error` — dispatched by `<lr-drilldown-panel>`; detail
 * `LyraDrilldownPanelEventMap['lr-drilldown-document-render-error']`.
 */
export type LyraDrilldownDocumentRenderErrorEvent = LyraDrilldownPanelEventMap['lr-drilldown-document-render-error'];

/**
 * `lr-drilldown-entity-activate` — dispatched by `<lr-drilldown-panel>`; detail
 * `LyraDrilldownPanelEventMap['lr-drilldown-entity-activate']`.
 */
export type LyraDrilldownEntityActivateEvent = LyraDrilldownPanelEventMap['lr-drilldown-entity-activate'];

/**
 * `lr-drilldown-evidence-expand` — dispatched by `<lr-drilldown-panel>`; detail
 * `LyraDrilldownPanelEventMap['lr-drilldown-evidence-expand']`.
 */
export type LyraDrilldownEvidenceExpandEvent = LyraDrilldownPanelEventMap['lr-drilldown-evidence-expand'];

/**
 * `lr-drilldown-evidence-open` — dispatched by `<lr-drilldown-panel>`; detail
 * `LyraDrilldownPanelEventMap['lr-drilldown-evidence-open']`.
 */
export type LyraDrilldownEvidenceOpenEvent = LyraDrilldownPanelEventMap['lr-drilldown-evidence-open'];

/**
 * `lr-drilldown-navigate` — dispatched by `<lr-drilldown-panel>`; detail
 * `LyraDrilldownPanelEventMap['lr-drilldown-navigate']`.
 */
export type LyraDrilldownNavigateEvent = LyraDrilldownPanelEventMap['lr-drilldown-navigate'];

/**
 * `lr-edge-activate` — dispatched by 3 components: `<lr-flow-canvas>`, `<lr-graph>`,
 * `<lr-knowledge-graph-explorer>`; detail union of 3, e.g.
 * `LyraFlowCanvasEventMap['lr-edge-activate']`.
 */
export type LyraEdgeActivateEvent =
  | LyraFlowCanvasEventMap['lr-edge-activate']
  | LyraGraphEventMap['lr-edge-activate']
  | LyraKnowledgeGraphExplorerEventMap['lr-edge-activate'];

/**
 * `lr-edge-enter` — dispatched by 2 components: `<lr-graph>`, `<lr-knowledge-graph-explorer>`;
 * detail union of 2, e.g. `LyraGraphEventMap['lr-edge-enter']`.
 */
export type LyraEdgeEnterEvent =
  | LyraGraphEventMap['lr-edge-enter']
  | LyraKnowledgeGraphExplorerEventMap['lr-edge-enter'];

/**
 * `lr-edge-leave` — dispatched by 2 components: `<lr-graph>`, `<lr-knowledge-graph-explorer>`;
 * detail union of 2, e.g. `LyraGraphEventMap['lr-edge-leave']`.
 */
export type LyraEdgeLeaveEvent =
  | LyraGraphEventMap['lr-edge-leave']
  | LyraKnowledgeGraphExplorerEventMap['lr-edge-leave'];

/**
 * `lr-edit` — dispatched by `<lr-message-actions>`; detail
 * `LyraMessageActionsEventMap['lr-edit']`.
 */
export type LyraEditEvent = LyraMessageActionsEventMap['lr-edit'];

/**
 * `lr-edit-start` — dispatched by `<lr-editable>`; detail `LyraEditableEventMap['lr-edit-start']`.
 */
export type LyraEditStartEvent = LyraEditableEventMap['lr-edit-start'];

/**
 * `lr-editing-error` — dispatched by `<lr-data-grid>`; detail
 * `LyraDataGridEventMap['lr-editing-error']`.
 */
export type LyraEditingErrorEvent = LyraDataGridEventMap['lr-editing-error'];

/**
 * `lr-editor-error` — dispatched by `<lr-rich-text-editor>`; detail
 * `LyraRichTextEditorEventMap['lr-editor-error']`.
 */
export type LyraEditorErrorEvent = LyraRichTextEditorEventMap['lr-editor-error'];

/**
 * `lr-element-hover` — dispatched by `<lr-element-picker>`; detail
 * `LyraElementPickerEventMap['lr-element-hover']`.
 */
export type LyraElementHoverEvent = LyraElementPickerEventMap['lr-element-hover'];

/**
 * `lr-element-pick` — dispatched by `<lr-element-picker>`; detail
 * `LyraElementPickerEventMap['lr-element-pick']`.
 */
export type LyraElementPickEvent = LyraElementPickerEventMap['lr-element-pick'];

/**
 * `lr-element-pick-cancel` — dispatched by `<lr-element-picker>`; detail
 * `LyraElementPickerEventMap['lr-element-pick-cancel']`.
 */
export type LyraElementPickCancelEvent = LyraElementPickerEventMap['lr-element-pick-cancel'];

/**
 * `lr-ended` — dispatched by `<lr-audio-player>`; detail `LyraAudioPlayerEventMap['lr-ended']`.
 */
export type LyraEndedEvent = LyraAudioPlayerEventMap['lr-ended'];

/**
 * `lr-engine-fallback` — dispatched by 7 components: `<lr-chart-3d>`, `<lr-embedding-explorer>`,
 * `<lr-graph>`, `<lr-image-viewer>`, `<lr-knowledge-graph-explorer>`, `<lr-model-viewer>`,
 * `<lr-video>`; detail union of 7, e.g. `LyraChart3dEventMap['lr-engine-fallback']`.
 */
export type LyraEngineFallbackEvent =
  | LyraChart3dEventMap['lr-engine-fallback']
  | LyraEmbeddingExplorerEventMap['lr-engine-fallback']
  | LyraGraphEventMap['lr-engine-fallback']
  | LyraImageViewerEventMap['lr-engine-fallback']
  | LyraKnowledgeGraphExplorerEventMap['lr-engine-fallback']
  | LyraModelViewerEventMap['lr-engine-fallback']
  | LyraVideoEventMap['lr-engine-fallback'];

/**
 * `lr-entity-open` — dispatched by 4 components: `<lr-entity-chip>`, `<lr-entity-dossier>`,
 * `<lr-memory-panel>`, `<lr-provenance-panel>`; detail `LyraEntityChipEventMap['lr-entity-open']`.
 */
export type LyraEntityOpenEvent = LyraEntityChipEventMap['lr-entity-open'];

/**
 * `lr-entity-select` — dispatched by 8 components: `<lr-community-card>`, `<lr-entity-card>`,
 * `<lr-entity-chip>`, `<lr-entity-dossier>`, `<lr-memory-panel>`, `<lr-neighbor-list>`,
 * `<lr-path-strip>`, `<lr-provenance-panel>`; detail union of 7, e.g.
 * `LyraCommunityCardEventMap['lr-entity-select']`.
 */
export type LyraEntitySelectEvent =
  | LyraCommunityCardEventMap['lr-entity-select']
  | LyraEntityCardEventMap['lr-entity-select']
  | LyraEntityChipEventMap['lr-entity-select']
  | LyraEntityDossierEventMap['lr-entity-select']
  | LyraNeighborListEventMap['lr-entity-select']
  | LyraPathStripEventMap['lr-entity-select']
  | LyraProvenancePanelEventMap['lr-entity-select'];

/**
 * `lr-entry-add` — dispatched by `<lr-key-value-input>`; detail
 * `LyraKeyValueInputEventMap['lr-entry-add']`.
 */
export type LyraEntryAddEvent = LyraKeyValueInputEventMap['lr-entry-add'];

/**
 * `lr-entry-remove` — dispatched by `<lr-key-value-input>`; detail
 * `LyraKeyValueInputEventMap['lr-entry-remove']`.
 */
export type LyraEntryRemoveEvent = LyraKeyValueInputEventMap['lr-entry-remove'];

/**
 * `lr-entry-toggle` — dispatched by `<lr-activity-feed>`; detail
 * `LyraActivityFeedEventMap['lr-entry-toggle']`.
 */
export type LyraEntryToggleEvent = LyraActivityFeedEventMap['lr-entry-toggle'];

/**
 * `lr-error` — dispatched by 11 components: `<lr-animated-image>`, `<lr-avatar>`,
 * `<lr-barcode-scanner>`, `<lr-barcode>`, `<lr-code-block-core>`, `<lr-code-block>`,
 * `<lr-copy-button>`, `<lr-icon>`, `<lr-image-editor>`, `<lr-include>`, `<lr-openapi-viewer>`;
 * detail union of 10, e.g. `LyraAnimatedImageEventMap['lr-error']`.
 */
export type LyraErrorEvent =
  | LyraAnimatedImageEventMap['lr-error']
  | LyraAvatarEventMap['lr-error']
  | LyraBarcodeEventMap['lr-error']
  | LyraBarcodeScannerEventMap['lr-error']
  | LyraCodeBlockBaseEventMap['lr-error']
  | LyraCopyButtonEventMap['lr-error']
  | LyraIconEventMap['lr-error']
  | LyraImageEditorEventMap['lr-error']
  | LyraIncludeEventMap['lr-error']
  | LyraOpenapiViewerEventMap['lr-error'];

/**
 * `lr-event-create-request` — dispatched by `<lr-scheduler>`; detail
 * `LyraSchedulerEventMap['lr-event-create-request']`.
 */
export type LyraEventCreateRequestEvent = LyraSchedulerEventMap['lr-event-create-request'];

/**
 * `lr-event-move-request` — dispatched by `<lr-scheduler>`; detail
 * `LyraSchedulerEventMap['lr-event-move-request']`.
 */
export type LyraEventMoveRequestEvent = LyraSchedulerEventMap['lr-event-move-request'];

/**
 * `lr-event-resize-request` — dispatched by `<lr-scheduler>`; detail
 * `LyraSchedulerEventMap['lr-event-resize-request']`.
 */
export type LyraEventResizeRequestEvent = LyraSchedulerEventMap['lr-event-resize-request'];

/**
 * `lr-event-select` — dispatched by 2 components: `<lr-calendar>`, `<lr-scheduler>`; detail union
 * of 2, e.g. `LyraCalendarEventMap['lr-event-select']`.
 */
export type LyraEventSelectEvent =
  | LyraCalendarEventMap['lr-event-select']
  | LyraSchedulerEventMap['lr-event-select'];

/**
 * `lr-example-add-request` — dispatched by `<lr-eval-dataset>`; detail
 * `LyraEvalDatasetEventMap['lr-example-add-request']`.
 */
export type LyraExampleAddRequestEvent = LyraEvalDatasetEventMap['lr-example-add-request'];

/**
 * `lr-example-citation-open` — dispatched by `<lr-eval-run>`; detail
 * `LyraEvalRunEventMap['lr-example-citation-open']`.
 */
export type LyraExampleCitationOpenEvent = LyraEvalRunEventMap['lr-example-citation-open'];

/**
 * `lr-example-citation-select` — dispatched by `<lr-eval-run>`; detail
 * `LyraEvalRunEventMap['lr-example-citation-select']`.
 */
export type LyraExampleCitationSelectEvent = LyraEvalRunEventMap['lr-example-citation-select'];

/**
 * `lr-example-claim-select` — dispatched by `<lr-eval-run>`; detail
 * `LyraEvalRunEventMap['lr-example-claim-select']`.
 */
export type LyraExampleClaimSelectEvent = LyraEvalRunEventMap['lr-example-claim-select'];

/**
 * `lr-example-remove-request` — dispatched by `<lr-eval-dataset>`; detail
 * `LyraEvalDatasetEventMap['lr-example-remove-request']`.
 */
export type LyraExampleRemoveRequestEvent = LyraEvalDatasetEventMap['lr-example-remove-request'];

/**
 * `lr-example-select` — dispatched by `<lr-eval-dataset>`; detail
 * `LyraEvalDatasetEventMap['lr-example-select']`.
 */
export type LyraExampleSelectEvent = LyraEvalDatasetEventMap['lr-example-select'];

/**
 * `lr-example-select-request` — dispatched by `<lr-eval-dataset>`; detail
 * `LyraEvalDatasetEventMap['lr-example-select-request']`.
 */
export type LyraExampleSelectRequestEvent = LyraEvalDatasetEventMap['lr-example-select-request'];

/**
 * `lr-example-toggle` — dispatched by `<lr-eval-run>`; detail
 * `LyraEvalRunEventMap['lr-example-toggle']`.
 */
export type LyraExampleToggleEvent = LyraEvalRunEventMap['lr-example-toggle'];

/**
 * `lr-example-tool-activate` — dispatched by `<lr-eval-run>`; detail
 * `LyraEvalRunEventMap['lr-example-tool-activate']`.
 */
export type LyraExampleToolActivateEvent = LyraEvalRunEventMap['lr-example-tool-activate'];

/**
 * `lr-example-tool-render-error` — dispatched by `<lr-eval-run>`; detail
 * `LyraEvalRunEventMap['lr-example-tool-render-error']`.
 */
export type LyraExampleToolRenderErrorEvent = LyraEvalRunEventMap['lr-example-tool-render-error'];

/**
 * `lr-expand` — dispatched by 4 components: `<lr-accordion>`, `<lr-tree-item>`,
 * `<lr-tree-select>`, `<lr-tree>`; detail union of 4, e.g. `LyraAccordionEventMap['lr-expand']`.
 */
export type LyraExpandEvent =
  | LyraAccordionEventMap['lr-expand']
  | LyraTreeEventMap['lr-expand']
  | LyraTreeItemEventMap['lr-expand']
  | LyraTreeSelectEventMap['lr-expand'];

/**
 * `lr-export` — dispatched by `<lr-image-editor>`; detail `LyraImageEditorEventMap['lr-export']`.
 */
export type LyraExportEvent = LyraImageEditorEventMap['lr-export'];

/**
 * `lr-export-complete` — dispatched by 3 components: `<lr-context-inspector>`, `<lr-data-view>`,
 * `<lr-export-button>`; detail union of 2, e.g. `LyraDataViewEventMap['lr-export-complete']`.
 */
export type LyraExportCompleteEvent =
  | LyraDataViewEventMap['lr-export-complete']
  | LyraExportButtonEventMap['lr-export-complete'];

/**
 * `lr-export-error` — dispatched by 4 components: `<lr-context-inspector>`, `<lr-data-grid>`,
 * `<lr-data-view>`, `<lr-export-button>`; detail union of 3, e.g.
 * `LyraDataGridEventMap['lr-export-error']`.
 */
export type LyraExportErrorEvent =
  | LyraDataGridEventMap['lr-export-error']
  | LyraDataViewEventMap['lr-export-error']
  | LyraExportButtonEventMap['lr-export-error'];

/**
 * `lr-export-request` — dispatched by 5 components: `<lr-context-inspector>`, `<lr-data-view>`,
 * `<lr-eval-dataset>`, `<lr-export-button>`, `<lr-log-viewer>`; detail union of 4, e.g.
 * `LyraDataViewEventMap['lr-export-request']`.
 */
export type LyraExportRequestEvent =
  | LyraDataViewEventMap['lr-export-request']
  | LyraEvalDatasetEventMap['lr-export-request']
  | LyraExportButtonEventMap['lr-export-request']
  | LyraLogViewerEventMap['lr-export-request'];

/**
 * `lr-feedback-change` — dispatched by 2 components: `<lr-message-actions>`,
 * `<lr-message-feedback>`; detail union of 2, e.g.
 * `LyraMessageActionsEventMap['lr-feedback-change']`.
 */
export type LyraFeedbackChangeEvent =
  | LyraMessageActionsEventMap['lr-feedback-change']
  | LyraMessageFeedbackEventMap['lr-feedback-change'];

/**
 * `lr-feedback-submit-request` — dispatched by 2 components: `<lr-message-actions>`,
 * `<lr-message-feedback>`; detail union of 2, e.g.
 * `LyraMessageActionsEventMap['lr-feedback-submit-request']`.
 */
export type LyraFeedbackSubmitRequestEvent =
  | LyraMessageActionsEventMap['lr-feedback-submit-request']
  | LyraMessageFeedbackEventMap['lr-feedback-submit-request'];

/**
 * `lr-feedback-withdraw-request` — dispatched by 2 components: `<lr-message-actions>`,
 * `<lr-message-feedback>`; detail union of 2, e.g.
 * `LyraMessageActionsEventMap['lr-feedback-withdraw-request']`.
 */
export type LyraFeedbackWithdrawRequestEvent =
  | LyraMessageActionsEventMap['lr-feedback-withdraw-request']
  | LyraMessageFeedbackEventMap['lr-feedback-withdraw-request'];

/**
 * `lr-file-open` — dispatched by `<lr-file-tree>`; detail `LyraFileTreeEventMap['lr-file-open']`.
 */
export type LyraFileOpenEvent = LyraFileTreeEventMap['lr-file-open'];

/**
 * `lr-file-select` — dispatched by 2 components: `<lr-commit-card>`, `<lr-file-tree>`; detail
 * union of 2, e.g. `LyraCommitCardEventMap['lr-file-select']`.
 */
export type LyraFileSelectEvent =
  | LyraCommitCardEventMap['lr-file-select']
  | LyraFileTreeEventMap['lr-file-select'];

/**
 * `lr-files` — dispatched by 3 components: `<lr-attachment-trigger>`, `<lr-drop-zone>`,
 * `<lr-file-input>`; detail union of 3, e.g. `LyraAttachmentTriggerEventMap['lr-files']`.
 */
export type LyraFilesEvent =
  | LyraAttachmentTriggerEventMap['lr-files']
  | LyraDropZoneEventMap['lr-files']
  | LyraFileInputEventMap['lr-files'];

/**
 * `lr-filter` — dispatched by 2 components: `<lr-combobox>`, `<lr-model-select>`; detail union of
 * 2, e.g. `LyraComboboxEventMap['lr-filter']`.
 */
export type LyraFilterEvent =
  | LyraComboboxEventMap['lr-filter']
  | LyraModelSelectEventMap['lr-filter'];

/**
 * `lr-filter-change` — dispatched by 6 components: `<lr-data-grid>`, `<lr-document-library>`,
 * `<lr-log-viewer>`, `<lr-table>`, `<lr-test-results>`, `<lr-thread-list>`; detail union of 6,
 * e.g. `LyraDataGridEventMap['lr-filter-change']`.
 */
export type LyraFilterChangeEvent =
  | LyraDataGridEventMap['lr-filter-change']
  | LyraDocumentLibraryEventMap['lr-filter-change']
  | LyraLogViewerEventMap['lr-filter-change']
  | LyraTableEventMap['lr-filter-change']
  | LyraTestResultsEventMap['lr-filter-change']
  | LyraThreadListEventMap['lr-filter-change'];

/**
 * `lr-filter-request` — dispatched by `<lr-test-results>`; detail
 * `LyraTestResultsEventMap['lr-filter-request']`.
 */
export type LyraFilterRequestEvent = LyraTestResultsEventMap['lr-filter-request'];

/**
 * `lr-filters-change` — dispatched by `<lr-retrieval-search>`; detail
 * `LyraRetrievalSearchEventMap['lr-filters-change']`.
 */
export type LyraFiltersChangeEvent = LyraRetrievalSearchEventMap['lr-filters-change'];

/**
 * `lr-finish` — dispatched by 3 components: `<lr-animation>`, `<lr-counter>`,
 * `<lr-number-ticker>`; detail union of 3, e.g. `LyraAnimationEventMap['lr-finish']`.
 */
export type LyraFinishEvent =
  | LyraAnimationEventMap['lr-finish']
  | LyraCounterEventMap['lr-finish']
  | LyraNumberTickerEventMap['lr-finish'];

/**
 * `lr-fit-change` — dispatched by `<lr-image-viewer>`; detail
 * `LyraImageViewerEventMap['lr-fit-change']`.
 */
export type LyraFitChangeEvent = LyraImageViewerEventMap['lr-fit-change'];

/**
 * `lr-focus-day` — dispatched by `<lr-date-picker>`; detail
 * `LyraDatePickerEventMap['lr-focus-day']`.
 */
export type LyraFocusDayEvent = LyraDatePickerEventMap['lr-focus-day'];

/**
 * `lr-follow-change` — dispatched by 7 components: `<lr-activity-feed>`, `<lr-agent-workspace>`,
 * `<lr-chat-viewport>`, `<lr-log-viewer>`, `<lr-terminal>`, `<lr-thinking-panel>`,
 * `<lr-transcript-feed>`; detail union of 7, e.g. `LyraActivityFeedEventMap['lr-follow-change']`.
 */
export type LyraFollowChangeEvent =
  | LyraActivityFeedEventMap['lr-follow-change']
  | LyraAgentWorkspaceEventMap['lr-follow-change']
  | LyraChatViewportEventMap['lr-follow-change']
  | LyraLogViewerEventMap['lr-follow-change']
  | LyraTerminalEventMap['lr-follow-change']
  | LyraThinkingPanelEventMap['lr-follow-change']
  | LyraTranscriptFeedEventMap['lr-follow-change'];

/**
 * `lr-forget` — dispatched by `<lr-memory-panel>`; detail `LyraMemoryPanelEventMap['lr-forget']`.
 */
export type LyraForgetEvent = LyraMemoryPanelEventMap['lr-forget'];

/**
 * `lr-form-field-change` — dispatched by `<lr-pdf-viewer>`; detail
 * `LyraPdfViewerEventMap['lr-form-field-change']`.
 */
export type LyraFormFieldChangeEvent = LyraPdfViewerEventMap['lr-form-field-change'];

/**
 * `lr-form-field-input` — dispatched by `<lr-pdf-viewer>`; detail
 * `LyraPdfViewerEventMap['lr-form-field-input']`.
 */
export type LyraFormFieldInputEvent = LyraPdfViewerEventMap['lr-form-field-input'];

/**
 * `lr-frame-hover` — dispatched by `<lr-flame-graph>`; detail
 * `LyraFlameGraphEventMap['lr-frame-hover']`.
 */
export type LyraFrameHoverEvent = LyraFlameGraphEventMap['lr-frame-hover'];

/**
 * `lr-frame-select` — dispatched by 2 components: `<lr-flame-graph>`, `<lr-stack-trace>`; detail
 * union of 2, e.g. `LyraFlameGraphEventMap['lr-frame-select']`.
 */
export type LyraFrameSelectEvent =
  | LyraFlameGraphEventMap['lr-frame-select']
  | LyraStackTraceEventMap['lr-frame-select'];

/**
 * `lr-frame-zoom` — dispatched by `<lr-flame-graph>`; detail
 * `LyraFlameGraphEventMap['lr-frame-zoom']`.
 */
export type LyraFrameZoomEvent = LyraFlameGraphEventMap['lr-frame-zoom'];

/**
 * `lr-fullscreen-change` — dispatched by 2 components: `<lr-pptx-viewer>`, `<lr-widget>`; detail
 * union of 2, e.g. `LyraPptxViewerEventMap['lr-fullscreen-change']`.
 */
export type LyraFullscreenChangeEvent =
  | LyraPptxViewerEventMap['lr-fullscreen-change']
  | LyraWidgetEventMap['lr-fullscreen-change'];

/**
 * `lr-fullscreen-request` — dispatched by `<lr-widget>`; detail
 * `LyraWidgetEventMap['lr-fullscreen-request']`.
 */
export type LyraFullscreenRequestEvent = LyraWidgetEventMap['lr-fullscreen-request'];

/**
 * `lr-graph-view-change` — dispatched by 2 components: `<lr-graph>`,
 * `<lr-knowledge-graph-explorer>`; detail union of 2, e.g.
 * `LyraGraphEventMap['lr-graph-view-change']`.
 */
export type LyraGraphViewChangeEvent =
  | LyraGraphEventMap['lr-graph-view-change']
  | LyraKnowledgeGraphExplorerEventMap['lr-graph-view-change'];

/**
 * `lr-group-collapse` — dispatched by `<lr-data-grid>`; detail
 * `LyraDataGridEventMap['lr-group-collapse']`.
 */
export type LyraGroupCollapseEvent = LyraDataGridEventMap['lr-group-collapse'];

/**
 * `lr-group-expand` — dispatched by `<lr-data-grid>`; detail
 * `LyraDataGridEventMap['lr-group-expand']`.
 */
export type LyraGroupExpandEvent = LyraDataGridEventMap['lr-group-expand'];

/**
 * `lr-group-toggle` — dispatched by `<lr-thread-list>`; detail
 * `LyraThreadListEventMap['lr-group-toggle']`.
 */
export type LyraGroupToggleEvent = LyraThreadListEventMap['lr-group-toggle'];

/**
 * `lr-group-toggle-request` — dispatched by `<lr-thread-list>`; detail
 * `LyraThreadListEventMap['lr-group-toggle-request']`.
 */
export type LyraGroupToggleRequestEvent = LyraThreadListEventMap['lr-group-toggle-request'];

/**
 * `lr-hidden-types-change` — dispatched by `<lr-knowledge-graph-explorer>`; detail
 * `LyraKnowledgeGraphExplorerEventMap['lr-hidden-types-change']`.
 */
export type LyraHiddenTypesChangeEvent = LyraKnowledgeGraphExplorerEventMap['lr-hidden-types-change'];

/**
 * `lr-hidden-types-change-request` — dispatched by `<lr-knowledge-graph-explorer>`; detail
 * `LyraKnowledgeGraphExplorerEventMap['lr-hidden-types-change-request']`.
 */
export type LyraHiddenTypesChangeRequestEvent = LyraKnowledgeGraphExplorerEventMap['lr-hidden-types-change-request'];

/**
 * `lr-hide` — dispatched by 33 components: `<lr-action-bar>`, `<lr-alert>`, `<lr-color-picker>`,
 * `<lr-combobox>`, `<lr-command-palette>`, `<lr-context-inspector>`, `<lr-context-menu>`,
 * `<lr-country-picker>`, `<lr-currency-picker>`, `<lr-date-input>`, `<lr-details>`, `<lr-dialog>`,
 * `<lr-drawer>`, `<lr-dropdown-item>`, `<lr-dropdown>`, `<lr-export-button>`, `<lr-help>`,
 * `<lr-lightbox>`, `<lr-locale-picker>`, `<lr-menu-item>`, `<lr-menubar-item>`,
 * `<lr-model-select>`, `<lr-popover>`, `<lr-select>`, `<lr-sheet>`, `<lr-time-input>`,
 * `<lr-time-zone-picker>`, `<lr-toast-item>`, `<lr-tooltip>`, `<lr-tour>`, `<lr-tree-select>`,
 * `<lr-unit-picker>`, `<lr-voice-picker>`; detail union of 25, e.g.
 * `LyraActionBarEventMap['lr-hide']`.
 */
export type LyraHideEvent =
  | LyraActionBarEventMap['lr-hide']
  | LyraAlertEventMap['lr-hide']
  | LyraColorPickerEventMap['lr-hide']
  | LyraComboboxEventMap['lr-hide']
  | LyraCommandPaletteEventMap['lr-hide']
  | LyraContextMenuEventMap['lr-hide']
  | LyraDateInputEventMap['lr-hide']
  | LyraDetailsEventMap['lr-hide']
  | LyraDialogEventMap['lr-hide']
  | LyraExportButtonEventMap['lr-hide']
  | LyraHelpEventMap['lr-hide']
  | LyraLightboxEventMap['lr-hide']
  | LyraLocalePickerEventMap['lr-hide']
  | LyraMenuItemEventMap['lr-hide']
  | LyraMenubarItemEventMap['lr-hide']
  | LyraModelSelectEventMap['lr-hide']
  | LyraPopoverEventMap['lr-hide']
  | LyraSelectEventMap['lr-hide']
  | LyraSheetEventMap['lr-hide']
  | LyraTimeInputEventMap['lr-hide']
  | LyraToastItemEventMap['lr-hide']
  | LyraTooltipEventMap['lr-hide']
  | LyraTourEventMap['lr-hide']
  | LyraTreeSelectEventMap['lr-hide']
  | LyraVoicePickerEventMap['lr-hide'];

/**
 * `lr-highlight-activate` — dispatched by 19 components: `<lr-av-player>`, `<lr-csv-viewer>`,
 * `<lr-dataset-viewer>`, `<lr-diff-view>`, `<lr-document-compare>`, `<lr-document-preview>`,
 * `<lr-document-viewer>`, `<lr-docx-viewer>`, `<lr-ebook-viewer>`, `<lr-highlight-layer>`,
 * `<lr-image-viewer>`, `<lr-markdown-core>`, `<lr-markdown>`, `<lr-message-parts>`,
 * `<lr-pdf-viewer>`, `<lr-spreadsheet-viewer>`, `<lr-svg-viewer>`, `<lr-terminal>`,
 * `<lr-xml-viewer>`; detail union of 10, e.g. `LyraAnchorTargetEventMap['lr-highlight-activate']`.
 */
export type LyraHighlightActivateEvent =
  | LyraAnchorTargetEventMap['lr-highlight-activate']
  | LyraAvPlayerEventMap['lr-highlight-activate']
  | LyraDiffViewEventMap['lr-highlight-activate']
  | LyraDocumentCompareEventMap['lr-highlight-activate']
  | LyraDocumentPreviewEventMap['lr-highlight-activate']
  | LyraDocumentViewerEventMap['lr-highlight-activate']
  | LyraHighlightLayerEventMap['lr-highlight-activate']
  | LyraImageViewerEventMap['lr-highlight-activate']
  | LyraTerminalEventMap['lr-highlight-activate']
  | LyraXmlViewerEventMap['lr-highlight-activate'];

/**
 * `lr-hover` — dispatched by `<lr-rating>`; detail `LyraRatingEventMap['lr-hover']`.
 */
export type LyraHoverEvent = LyraRatingEventMap['lr-hover'];

/**
 * `lr-import-request` — dispatched by `<lr-eval-dataset>`; detail
 * `LyraEvalDatasetEventMap['lr-import-request']`.
 */
export type LyraImportRequestEvent = LyraEvalDatasetEventMap['lr-import-request'];

/**
 * `lr-include-error` — dispatched by `<lr-include>`; detail
 * `LyraIncludeEventMap['lr-include-error']`.
 */
export type LyraIncludeErrorEvent = LyraIncludeEventMap['lr-include-error'];

/**
 * `lr-index-change` — dispatched by `<lr-lightbox>`; detail
 * `LyraLightboxEventMap['lr-index-change']`.
 */
export type LyraIndexChangeEvent = LyraLightboxEventMap['lr-index-change'];

/**
 * `lr-ingestion-cancel` — dispatched by `<lr-knowledge-base-admin>`; detail
 * `LyraKnowledgeBaseAdminEventMap['lr-ingestion-cancel']`.
 */
export type LyraIngestionCancelEvent = LyraKnowledgeBaseAdminEventMap['lr-ingestion-cancel'];

/**
 * `lr-ingestion-item-action` — dispatched by `<lr-knowledge-base-admin>`; detail
 * `LyraKnowledgeBaseAdminEventMap['lr-ingestion-item-action']`.
 */
export type LyraIngestionItemActionEvent = LyraKnowledgeBaseAdminEventMap['lr-ingestion-item-action'];

/**
 * `lr-ingestion-retry` — dispatched by `<lr-knowledge-base-admin>`; detail
 * `LyraKnowledgeBaseAdminEventMap['lr-ingestion-retry']`.
 */
export type LyraIngestionRetryEvent = LyraKnowledgeBaseAdminEventMap['lr-ingestion-retry'];

/**
 * `lr-initial-focus` — dispatched by 2 components: `<lr-dialog>`, `<lr-drawer>`; detail
 * `LyraDialogEventMap['lr-initial-focus']`.
 */
export type LyraInitialFocusEvent = LyraDialogEventMap['lr-initial-focus'];

/**
 * `lr-input` — dispatched by 53 components: `<lr-agent-workspace>`, `<lr-chat-composer>`,
 * `<lr-checkbox-group>`, `<lr-checkbox>`, `<lr-code-editor>`, `<lr-color-picker>`,
 * `<lr-combobox>`, `<lr-condition-builder>`, `<lr-country-picker>`, `<lr-currency-picker>`,
 * `<lr-date-input>`, `<lr-date-picker>`, `<lr-date-time-input>`, `<lr-duration-input>`,
 * `<lr-editable>`, `<lr-emoji-picker>`, `<lr-file-input>`, `<lr-filter-bar>`,
 * `<lr-graph-query-builder>`, `<lr-image-comparer>`, `<lr-input>`, `<lr-key-value-input>`,
 * `<lr-known-date>`, `<lr-locale-picker>`, `<lr-markdown-editor>`, `<lr-model-select>`,
 * `<lr-native-time-input>`, `<lr-number-input>`, `<lr-otp-input>`, `<lr-phone-input>`,
 * `<lr-prompt-input>`, `<lr-radio-button>`, `<lr-radio-group>`, `<lr-radio>`, `<lr-rating>`,
 * `<lr-recurrence-input>`, `<lr-retrieval-search>`, `<lr-rich-text-editor>`, `<lr-rubric-form>`,
 * `<lr-search-query-input>`, `<lr-select>`, `<lr-slider>`, `<lr-switch>`, `<lr-textarea>`,
 * `<lr-time-input>`, `<lr-time-range>`, `<lr-time-zone-picker>`, `<lr-token-input>`,
 * `<lr-tool-param-form>`, `<lr-transfer-list>`, `<lr-tree-select>`, `<lr-unit-picker>`,
 * `<lr-voice-picker>`; detail union of 46, e.g. `LyraAgentWorkspaceEventMap['lr-input']`.
 */
export type LyraInputEvent =
  | LyraAgentWorkspaceEventMap['lr-input']
  | LyraCatalogPickerEventMap['lr-input']
  | LyraChatComposerEventMap['lr-input']
  | LyraCheckboxEventMap['lr-input']
  | LyraCheckboxGroupEventMap['lr-input']
  | LyraCodeEditorEventMap['lr-input']
  | LyraColorPickerEventMap['lr-input']
  | LyraComboboxEventMap['lr-input']
  | LyraConditionBuilderEventMap['lr-input']
  | LyraDateInputEventMap['lr-input']
  | LyraDatePickerEventMap['lr-input']
  | LyraDateTimeInputEventMap['lr-input']
  | LyraDurationInputEventMap['lr-input']
  | LyraEditableEventMap['lr-input']
  | LyraEmojiPickerEventMap['lr-input']
  | LyraFileInputEventMap['lr-input']
  | LyraFilterBarEventMap['lr-input']
  | LyraGraphQueryBuilderEventMap['lr-input']
  | LyraImageComparerEventMap['lr-input']
  | LyraInputEventMap['lr-input']
  | LyraKeyValueInputEventMap['lr-input']
  | LyraKnownDateEventMap['lr-input']
  | LyraLocalePickerEventMap['lr-input']
  | LyraMarkdownEditorEventMap['lr-input']
  | LyraModelSelectEventMap['lr-input']
  | LyraOtpInputEventMap['lr-input']
  | LyraPhoneInputEventMap['lr-input']
  | LyraPromptInputEventMap['lr-input']
  | LyraRadioEventMap['lr-input']
  | LyraRadioGroupEventMap['lr-input']
  | LyraRatingEventMap['lr-input']
  | LyraRetrievalSearchEventMap['lr-input']
  | LyraRichTextEditorEventMap['lr-input']
  | LyraRubricFormEventMap['lr-input']
  | LyraSearchQueryInputEventMap['lr-input']
  | LyraSelectEventMap['lr-input']
  | LyraSliderEventMap['lr-input']
  | LyraSwitchEventMap['lr-input']
  | LyraTextareaEventMap['lr-input']
  | LyraTimeInputEventMap['lr-input']
  | LyraTimeRangeEventMap['lr-input']
  | LyraTokenInputEventMap['lr-input']
  | LyraToolParamFormEventMap['lr-input']
  | LyraTransferListEventMap['lr-input']
  | LyraTreeSelectEventMap['lr-input']
  | LyraVoicePickerEventMap['lr-input'];

/**
 * `lr-input-settled` — dispatched by 5 components: `<lr-input>`, `<lr-native-time-input>`,
 * `<lr-number-input>`, `<lr-recurrence-input>`, `<lr-textarea>`; detail union of 2, e.g.
 * `LyraInputEventMap['lr-input-settled']`.
 */
export type LyraInputSettledEvent =
  | LyraInputEventMap['lr-input-settled']
  | LyraTextareaEventMap['lr-input-settled'];

/**
 * `lr-interrupt` — dispatched by `<lr-realtime-session>`; detail
 * `LyraRealtimeSessionEventMap['lr-interrupt']`.
 */
export type LyraInterruptEvent = LyraRealtimeSessionEventMap['lr-interrupt'];

/**
 * `lr-intersect` — dispatched by `<lr-intersection-observer>`; detail
 * `LyraIntersectionObserverEventMap['lr-intersect']`.
 */
export type LyraIntersectEvent = LyraIntersectionObserverEventMap['lr-intersect'];

/**
 * `lr-intersection` — dispatched by `<lr-intersection-observer>`; detail
 * `LyraIntersectionObserverEventMap['lr-intersection']`.
 */
export type LyraIntersectionEvent = LyraIntersectionObserverEventMap['lr-intersection'];

/**
 * `lr-invalid` — dispatched by 48 components: `<lr-button>`, `<lr-chat-composer>`,
 * `<lr-checkbox-group>`, `<lr-checkbox>`, `<lr-code-editor>`, `<lr-color-picker>`,
 * `<lr-combobox>`, `<lr-country-picker>`, `<lr-currency-picker>`, `<lr-date-input>`,
 * `<lr-date-time-input>`, `<lr-duration-input>`, `<lr-editable>`, `<lr-emoji-picker>`,
 * `<lr-file-input>`, `<lr-graph-query-builder>`, `<lr-input>`, `<lr-key-value-input>`,
 * `<lr-known-date>`, `<lr-locale-picker>`, `<lr-markdown-editor>`, `<lr-model-select>`,
 * `<lr-native-time-input>`, `<lr-number-input>`, `<lr-otp-input>`, `<lr-phone-input>`,
 * `<lr-radio-button>`, `<lr-radio-group>`, `<lr-radio>`, `<lr-rating>`, `<lr-recurrence-input>`,
 * `<lr-rich-text-editor>`, `<lr-rubric-form>`, `<lr-search-query-input>`, `<lr-select>`,
 * `<lr-signature-pad>`, `<lr-slider>`, `<lr-switch>`, `<lr-textarea>`, `<lr-time-input>`,
 * `<lr-time-range>`, `<lr-time-zone-picker>`, `<lr-token-input>`, `<lr-tool-param-form>`,
 * `<lr-transfer-list>`, `<lr-tree-select>`, `<lr-unit-picker>`, `<lr-voice-picker>`; detail union
 * of 41, e.g. `LyraButtonEventMap['lr-invalid']`.
 */
export type LyraInvalidEvent =
  | LyraButtonEventMap['lr-invalid']
  | LyraCatalogPickerEventMap['lr-invalid']
  | LyraChatComposerEventMap['lr-invalid']
  | LyraCheckboxEventMap['lr-invalid']
  | LyraCheckboxGroupEventMap['lr-invalid']
  | LyraCodeEditorEventMap['lr-invalid']
  | LyraColorPickerEventMap['lr-invalid']
  | LyraComboboxEventMap['lr-invalid']
  | LyraDateInputEventMap['lr-invalid']
  | LyraDateTimeInputEventMap['lr-invalid']
  | LyraDurationInputEventMap['lr-invalid']
  | LyraEditableEventMap['lr-invalid']
  | LyraEmojiPickerEventMap['lr-invalid']
  | LyraFileInputEventMap['lr-invalid']
  | LyraGraphQueryBuilderEventMap['lr-invalid']
  | LyraInputEventMap['lr-invalid']
  | LyraKeyValueInputEventMap['lr-invalid']
  | LyraKnownDateEventMap['lr-invalid']
  | LyraLocalePickerEventMap['lr-invalid']
  | LyraMarkdownEditorEventMap['lr-invalid']
  | LyraModelSelectEventMap['lr-invalid']
  | LyraOtpInputEventMap['lr-invalid']
  | LyraPhoneInputEventMap['lr-invalid']
  | LyraRadioEventMap['lr-invalid']
  | LyraRadioGroupEventMap['lr-invalid']
  | LyraRatingEventMap['lr-invalid']
  | LyraRichTextEditorEventMap['lr-invalid']
  | LyraRubricFormEventMap['lr-invalid']
  | LyraSearchQueryInputEventMap['lr-invalid']
  | LyraSelectEventMap['lr-invalid']
  | LyraSignaturePadEventMap['lr-invalid']
  | LyraSliderEventMap['lr-invalid']
  | LyraSwitchEventMap['lr-invalid']
  | LyraTextareaEventMap['lr-invalid']
  | LyraTimeInputEventMap['lr-invalid']
  | LyraTimeRangeEventMap['lr-invalid']
  | LyraTokenInputEventMap['lr-invalid']
  | LyraToolParamFormEventMap['lr-invalid']
  | LyraTransferListEventMap['lr-invalid']
  | LyraTreeSelectEventMap['lr-invalid']
  | LyraVoicePickerEventMap['lr-invalid'];

/**
 * `lr-item-action` — dispatched by `<lr-ingestion-queue>`; detail
 * `LyraIngestionQueueEventMap['lr-item-action']`.
 */
export type LyraItemActionEvent = LyraIngestionQueueEventMap['lr-item-action'];

/**
 * `lr-item-activate` — dispatched by `<lr-sequence-strip>`; detail
 * `LyraSequenceStripEventMap['lr-item-activate']`.
 */
export type LyraItemActivateEvent = LyraSequenceStripEventMap['lr-item-activate'];

/**
 * `lr-item-change` — dispatched by `<lr-lightbox>`; detail
 * `LyraLightboxEventMap['lr-item-change']`.
 */
export type LyraItemChangeEvent = LyraLightboxEventMap['lr-item-change'];

/**
 * `lr-layout` — dispatched by `<lr-masonry>`; detail `LyraMasonryEventMap['lr-layout']`.
 */
export type LyraLayoutEvent = LyraMasonryEventMap['lr-layout'];

/**
 * `lr-layout-change` — dispatched by 2 components: `<lr-dashboard-grid>`, `<lr-flow-canvas>`;
 * detail union of 2, e.g. `LyraDashboardGridEventMap['lr-layout-change']`.
 */
export type LyraLayoutChangeEvent =
  | LyraDashboardGridEventMap['lr-layout-change']
  | LyraFlowCanvasEventMap['lr-layout-change'];

/**
 * `lr-lazy-change` — dispatched by 2 components: `<lr-tree-item>`, `<lr-tree>`; detail union of 2,
 * e.g. `LyraTreeEventMap['lr-lazy-change']`.
 */
export type LyraLazyChangeEvent =
  | LyraTreeEventMap['lr-lazy-change']
  | LyraTreeItemEventMap['lr-lazy-change'];

/**
 * `lr-lazy-load` — dispatched by 2 components: `<lr-tree-item>`, `<lr-tree>`; detail union of 2,
 * e.g. `LyraTreeEventMap['lr-lazy-load']`.
 */
export type LyraLazyLoadEvent =
  | LyraTreeEventMap['lr-lazy-load']
  | LyraTreeItemEventMap['lr-lazy-load'];

/**
 * `lr-legend-visibility-change` — dispatched by 13 components: `<lr-bar-chart>`, `<lr-box-plot>`,
 * `<lr-bubble-chart>`, `<lr-chart>`, `<lr-doughnut-chart>`, `<lr-histogram-core>`,
 * `<lr-histogram>`, `<lr-line-chart>`, `<lr-lite-chart>`, `<lr-pie-chart>`,
 * `<lr-polar-area-chart>`, `<lr-radar-chart>`, `<lr-scatter-chart>`; detail union of 4, e.g.
 * `LyraBoxPlotEventMap['lr-legend-visibility-change']`.
 */
export type LyraLegendVisibilityChangeEvent =
  | LyraBoxPlotEventMap['lr-legend-visibility-change']
  | LyraChartEventMap['lr-legend-visibility-change']
  | LyraHistogramCoreEventMap['lr-legend-visibility-change']
  | LyraLiteChartEventMap['lr-legend-visibility-change'];

/**
 * `lr-legend-visibility-change-request` — dispatched by 13 components: `<lr-bar-chart>`,
 * `<lr-box-plot>`, `<lr-bubble-chart>`, `<lr-chart>`, `<lr-doughnut-chart>`,
 * `<lr-histogram-core>`, `<lr-histogram>`, `<lr-line-chart>`, `<lr-lite-chart>`, `<lr-pie-chart>`,
 * `<lr-polar-area-chart>`, `<lr-radar-chart>`, `<lr-scatter-chart>`; detail union of 4, e.g.
 * `LyraBoxPlotEventMap['lr-legend-visibility-change-request']`.
 */
export type LyraLegendVisibilityChangeRequestEvent =
  | LyraBoxPlotEventMap['lr-legend-visibility-change-request']
  | LyraChartEventMap['lr-legend-visibility-change-request']
  | LyraHistogramCoreEventMap['lr-legend-visibility-change-request']
  | LyraLiteChartEventMap['lr-legend-visibility-change-request'];

/**
 * `lr-level` — dispatched by 2 components: `<lr-push-to-talk>`, `<lr-realtime-session>`; detail
 * `LyraPushToTalkEventMap['lr-level']`.
 */
export type LyraLevelEvent = LyraPushToTalkEventMap['lr-level'];

/**
 * `lr-line-activate` — dispatched by 2 components: `<lr-code-block-core>`, `<lr-code-block>`;
 * detail `LyraCodeBlockBaseEventMap['lr-line-activate']`.
 */
export type LyraLineActivateEvent = LyraCodeBlockBaseEventMap['lr-line-activate'];

/**
 * `lr-link-activate` — dispatched by 14 components: `<lr-document-viewer>`, `<lr-docx-viewer>`,
 * `<lr-ebook-viewer>`, `<lr-email-viewer>`, `<lr-html-viewer>`, `<lr-markdown-core>`,
 * `<lr-markdown>`, `<lr-message-parts>`, `<lr-notebook-viewer>`, `<lr-openapi-viewer>`,
 * `<lr-pdf-viewer>`, `<lr-pptx-viewer>`, `<lr-streaming-text-core>`, `<lr-streaming-text>`; detail
 * union of 12, e.g. `LyraDocumentViewerEventMap['lr-link-activate']`.
 */
export type LyraLinkActivateEvent =
  | LyraDocumentViewerEventMap['lr-link-activate']
  | LyraDocxViewerEventMap['lr-link-activate']
  | LyraEbookViewerEventMap['lr-link-activate']
  | LyraEmailViewerEventMap['lr-link-activate']
  | LyraHtmlViewerEventMap['lr-link-activate']
  | LyraMarkdownCoreEventMap['lr-link-activate']
  | LyraMarkdownEventMap['lr-link-activate']
  | LyraNotebookViewerEventMap['lr-link-activate']
  | LyraOpenapiViewerEventMap['lr-link-activate']
  | LyraPdfViewerEventMap['lr-link-activate']
  | LyraPptxViewerEventMap['lr-link-activate']
  | LyraStreamingTextEventMap['lr-link-activate'];

/**
 * `lr-load` — dispatched by 26 components: `<lr-animated-image>`, `<lr-archive-viewer>`,
 * `<lr-audio-waveform>`, `<lr-av-player>`, `<lr-calendar-viewer>`, `<lr-code-block-core>`,
 * `<lr-code-block>`, `<lr-contact-viewer>`, `<lr-csv-viewer>`, `<lr-dataset-viewer>`,
 * `<lr-diagram-viewer>`, `<lr-document-viewer>`, `<lr-email-viewer>`, `<lr-geojson-viewer>`,
 * `<lr-html-viewer>`, `<lr-icon>`, `<lr-image-editor>`, `<lr-image-viewer>`, `<lr-include>`,
 * `<lr-model-viewer>`, `<lr-notebook-viewer>`, `<lr-pdf-viewer>`, `<lr-pptx-viewer>`,
 * `<lr-spreadsheet-viewer>`, `<lr-svg-viewer>`, `<lr-xml-viewer>`; detail union of 25, e.g.
 * `LyraAnimatedImageEventMap['lr-load']`.
 */
export type LyraLoadEvent =
  | LyraAnimatedImageEventMap['lr-load']
  | LyraArchiveViewerEventMap['lr-load']
  | LyraAudioWaveformEventMap['lr-load']
  | LyraAvPlayerEventMap['lr-load']
  | LyraCalendarViewerEventMap['lr-load']
  | LyraCodeBlockBaseEventMap['lr-load']
  | LyraContactViewerEventMap['lr-load']
  | LyraCsvViewerEventMap['lr-load']
  | LyraDatasetViewerEventMap['lr-load']
  | LyraDiagramViewerEventMap['lr-load']
  | LyraDocumentViewerEventMap['lr-load']
  | LyraEmailViewerEventMap['lr-load']
  | LyraGeoJsonViewerEventMap['lr-load']
  | LyraHtmlViewerEventMap['lr-load']
  | LyraIconEventMap['lr-load']
  | LyraImageEditorEventMap['lr-load']
  | LyraImageViewerEventMap['lr-load']
  | LyraIncludeEventMap['lr-load']
  | LyraModelViewerEventMap['lr-load']
  | LyraNotebookViewerEventMap['lr-load']
  | LyraPdfViewerEventMap['lr-load']
  | LyraPptxViewerEventMap['lr-load']
  | LyraSpreadsheetViewerEventMap['lr-load']
  | LyraSvgViewerEventMap['lr-load']
  | LyraXmlViewerEventMap['lr-load'];

/**
 * `lr-load-children` — dispatched by `<lr-file-tree>`; detail
 * `LyraFileTreeEventMap['lr-load-children']`.
 */
export type LyraLoadChildrenEvent = LyraFileTreeEventMap['lr-load-children'];

/**
 * `lr-load-error` — dispatched by 6 components: `<lr-country-picker>`, `<lr-currency-picker>`,
 * `<lr-emoji-picker>`, `<lr-locale-picker>`, `<lr-time-zone-picker>`, `<lr-unit-picker>`; detail
 * union of 3, e.g. `LyraCatalogPickerEventMap['lr-load-error']`.
 */
export type LyraLoadErrorEvent =
  | LyraCatalogPickerEventMap['lr-load-error']
  | LyraEmojiPickerEventMap['lr-load-error']
  | LyraLocalePickerEventMap['lr-load-error'];

/**
 * `lr-load-more` — dispatched by 3 components: `<lr-retrieval-results>`, `<lr-table>`,
 * `<lr-virtual-list>`; detail union of 3, e.g. `LyraRetrievalResultsEventMap['lr-load-more']`.
 */
export type LyraLoadMoreEvent =
  | LyraRetrievalResultsEventMap['lr-load-more']
  | LyraTableEventMap['lr-load-more']
  | LyraVirtualListEventMap['lr-load-more'];

/**
 * `lr-locale-change` — dispatched by `<lr-style-panel>`; detail
 * `LyraStylePanelEventMap['lr-locale-change']`.
 */
export type LyraLocaleChangeEvent = LyraStylePanelEventMap['lr-locale-change'];

/**
 * `lr-location-change` — dispatched by 2 components: `<lr-document-viewer>`, `<lr-ebook-viewer>`;
 * detail union of 2, e.g. `LyraDocumentViewerEventMap['lr-location-change']`.
 */
export type LyraLocationChangeEvent =
  | LyraDocumentViewerEventMap['lr-location-change']
  | LyraEbookViewerEventMap['lr-location-change'];

/**
 * `lr-log-select` — dispatched by `<lr-log-viewer>`; detail
 * `LyraLogViewerEventMap['lr-log-select']`.
 */
export type LyraLogSelectEvent = LyraLogViewerEventMap['lr-log-select'];

/**
 * `lr-map-anchor-close` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-anchor-close']`.
 */
export type LyraMapAnchorCloseEvent = LyraMapEventMap['lr-map-anchor-close'];

/**
 * `lr-map-anchor-close-request` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-anchor-close-request']`.
 */
export type LyraMapAnchorCloseRequestEvent = LyraMapEventMap['lr-map-anchor-close-request'];

/**
 * `lr-map-anchor-disconnect` — dispatched by 2 components: `<lr-map-anchor>`, `<lr-map>`; detail
 * union of 2, e.g. `LyraMapAnchorEventMap['lr-map-anchor-disconnect']`.
 */
export type LyraMapAnchorDisconnectEvent =
  | LyraMapAnchorEventMap['lr-map-anchor-disconnect']
  | LyraMapEventMap['lr-map-anchor-disconnect'];

/**
 * `lr-map-anchor-dismiss` — dispatched by `<lr-map-anchor>`; detail
 * `LyraMapAnchorEventMap['lr-map-anchor-dismiss']`.
 */
export type LyraMapAnchorDismissEvent = LyraMapAnchorEventMap['lr-map-anchor-dismiss'];

/**
 * `lr-map-anchor-dismiss-request` — dispatched by `<lr-map-anchor>`; detail
 * `LyraMapAnchorEventMap['lr-map-anchor-dismiss-request']`.
 */
export type LyraMapAnchorDismissRequestEvent = LyraMapAnchorEventMap['lr-map-anchor-dismiss-request'];

/**
 * `lr-map-attribution-toggle` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-attribution-toggle']`.
 */
export type LyraMapAttributionToggleEvent = LyraMapEventMap['lr-map-attribution-toggle'];

/**
 * `lr-map-camera-interrupt` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-camera-interrupt']`.
 */
export type LyraMapCameraInterruptEvent = LyraMapEventMap['lr-map-camera-interrupt'];

/**
 * `lr-map-click` — dispatched by `<lr-map>`; detail `LyraMapEventMap['lr-map-click']`.
 */
export type LyraMapClickEvent = LyraMapEventMap['lr-map-click'];

/**
 * `lr-map-contextmenu` — dispatched by `<lr-map>`; detail `LyraMapEventMap['lr-map-contextmenu']`.
 */
export type LyraMapContextmenuEvent = LyraMapEventMap['lr-map-contextmenu'];

/**
 * `lr-map-coordinate-copy` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-coordinate-copy']`.
 */
export type LyraMapCoordinateCopyEvent = LyraMapEventMap['lr-map-coordinate-copy'];

/**
 * `lr-map-draw-cancel` — dispatched by `<lr-map>`; detail `LyraMapEventMap['lr-map-draw-cancel']`.
 */
export type LyraMapDrawCancelEvent = LyraMapEventMap['lr-map-draw-cancel'];

/**
 * `lr-map-draw-change` — dispatched by `<lr-map>`; detail `LyraMapEventMap['lr-map-draw-change']`.
 */
export type LyraMapDrawChangeEvent = LyraMapEventMap['lr-map-draw-change'];

/**
 * `lr-map-draw-complete` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-draw-complete']`.
 */
export type LyraMapDrawCompleteEvent = LyraMapEventMap['lr-map-draw-complete'];

/**
 * `lr-map-draw-start` — dispatched by `<lr-map>`; detail `LyraMapEventMap['lr-map-draw-start']`.
 */
export type LyraMapDrawStartEvent = LyraMapEventMap['lr-map-draw-start'];

/**
 * `lr-map-draw-vertex-end` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-draw-vertex-end']`.
 */
export type LyraMapDrawVertexEndEvent = LyraMapEventMap['lr-map-draw-vertex-end'];

/**
 * `lr-map-export-error` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-export-error']`.
 */
export type LyraMapExportErrorEvent = LyraMapEventMap['lr-map-export-error'];

/**
 * `lr-map-feature-enter` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-feature-enter']`.
 */
export type LyraMapFeatureEnterEvent = LyraMapEventMap['lr-map-feature-enter'];

/**
 * `lr-map-feature-leave` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-feature-leave']`.
 */
export type LyraMapFeatureLeaveEvent = LyraMapEventMap['lr-map-feature-leave'];

/**
 * `lr-map-geolocate` — dispatched by `<lr-map>`; detail `LyraMapEventMap['lr-map-geolocate']`.
 */
export type LyraMapGeolocateEvent = LyraMapEventMap['lr-map-geolocate'];

/**
 * `lr-map-geolocate-error` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-geolocate-error']`.
 */
export type LyraMapGeolocateErrorEvent = LyraMapEventMap['lr-map-geolocate-error'];

/**
 * `lr-map-geolocate-out-of-bounds` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-geolocate-out-of-bounds']`.
 */
export type LyraMapGeolocateOutOfBoundsEvent = LyraMapEventMap['lr-map-geolocate-out-of-bounds'];

/**
 * `lr-map-idle` — dispatched by `<lr-map>`; detail `LyraMapEventMap['lr-map-idle']`.
 */
export type LyraMapIdleEvent = LyraMapEventMap['lr-map-idle'];

/**
 * `lr-map-layer-change` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-layer-change']`.
 */
export type LyraMapLayerChangeEvent = LyraMapEventMap['lr-map-layer-change'];

/**
 * `lr-map-legend-panel-toggle-request` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-legend-panel-toggle-request']`.
 */
export type LyraMapLegendPanelToggleRequestEvent = LyraMapEventMap['lr-map-legend-panel-toggle-request'];

/**
 * `lr-map-legend-toggle-request` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-legend-toggle-request']`.
 */
export type LyraMapLegendToggleRequestEvent = LyraMapEventMap['lr-map-legend-toggle-request'];

/**
 * `lr-map-load` — dispatched by `<lr-map>`; detail `LyraMapEventMap['lr-map-load']`.
 */
export type LyraMapLoadEvent = LyraMapEventMap['lr-map-load'];

/**
 * `lr-map-marker-activate` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-marker-activate']`.
 */
export type LyraMapMarkerActivateEvent = LyraMapEventMap['lr-map-marker-activate'];

/**
 * `lr-map-move` — dispatched by `<lr-map>`; detail `LyraMapEventMap['lr-map-move']`.
 */
export type LyraMapMoveEvent = LyraMapEventMap['lr-map-move'];

/**
 * `lr-map-pick` — dispatched by `<lr-map>`; detail `LyraMapEventMap['lr-map-pick']`.
 */
export type LyraMapPickEvent = LyraMapEventMap['lr-map-pick'];

/**
 * `lr-map-pick-cancel` — dispatched by `<lr-map>`; detail `LyraMapEventMap['lr-map-pick-cancel']`.
 */
export type LyraMapPickCancelEvent = LyraMapEventMap['lr-map-pick-cancel'];

/**
 * `lr-map-pick-cancel-request` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-pick-cancel-request']`.
 */
export type LyraMapPickCancelRequestEvent = LyraMapEventMap['lr-map-pick-cancel-request'];

/**
 * `lr-map-playback-ended` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-playback-ended']`.
 */
export type LyraMapPlaybackEndedEvent = LyraMapEventMap['lr-map-playback-ended'];

/**
 * `lr-map-playback-progress` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-playback-progress']`.
 */
export type LyraMapPlaybackProgressEvent = LyraMapEventMap['lr-map-playback-progress'];

/**
 * `lr-map-pointer-leave` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-pointer-leave']`.
 */
export type LyraMapPointerLeaveEvent = LyraMapEventMap['lr-map-pointer-leave'];

/**
 * `lr-map-pointer-move` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-pointer-move']`.
 */
export type LyraMapPointerMoveEvent = LyraMapEventMap['lr-map-pointer-move'];

/**
 * `lr-map-projection-change` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-projection-change']`.
 */
export type LyraMapProjectionChangeEvent = LyraMapEventMap['lr-map-projection-change'];

/**
 * `lr-map-projection-change-request` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-projection-change-request']`.
 */
export type LyraMapProjectionChangeRequestEvent = LyraMapEventMap['lr-map-projection-change-request'];

/**
 * `lr-map-scene-activate` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-scene-activate']`.
 */
export type LyraMapSceneActivateEvent = LyraMapEventMap['lr-map-scene-activate'];

/**
 * `lr-map-scene-state` — dispatched by `<lr-map>`; detail `LyraMapEventMap['lr-map-scene-state']`.
 */
export type LyraMapSceneStateEvent = LyraMapEventMap['lr-map-scene-state'];

/**
 * `lr-map-style-load` — dispatched by `<lr-map>`; detail `LyraMapEventMap['lr-map-style-load']`.
 */
export type LyraMapStyleLoadEvent = LyraMapEventMap['lr-map-style-load'];

/**
 * `lr-map-terrain-change` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-terrain-change']`.
 */
export type LyraMapTerrainChangeEvent = LyraMapEventMap['lr-map-terrain-change'];

/**
 * `lr-map-terrain-change-request` — dispatched by `<lr-map>`; detail
 * `LyraMapEventMap['lr-map-terrain-change-request']`.
 */
export type LyraMapTerrainChangeRequestEvent = LyraMapEventMap['lr-map-terrain-change-request'];

/**
 * `lr-map-view-change` — dispatched by `<lr-map>`; detail `LyraMapEventMap['lr-map-view-change']`.
 */
export type LyraMapViewChangeEvent = LyraMapEventMap['lr-map-view-change'];

/**
 * `lr-matrix-geometry-change` — dispatched by `<lr-heatmap>`; detail
 * `LyraHeatmapEventMap['lr-matrix-geometry-change']`.
 */
export type LyraMatrixGeometryChangeEvent = LyraHeatmapEventMap['lr-matrix-geometry-change'];

/**
 * `lr-matrix-range-select` — dispatched by `<lr-heatmap>`; detail
 * `LyraHeatmapEventMap['lr-matrix-range-select']`.
 */
export type LyraMatrixRangeSelectEvent = LyraHeatmapEventMap['lr-matrix-range-select'];

/**
 * `lr-maximize-change` — dispatched by `<lr-tool-result-dialog>`; detail
 * `LyraToolResultDialogEventMap['lr-maximize-change']`.
 */
export type LyraMaximizeChangeEvent = LyraToolResultDialogEventMap['lr-maximize-change'];

/**
 * `lr-maximize-change-request` — dispatched by `<lr-tool-result-dialog>`; detail
 * `LyraToolResultDialogEventMap['lr-maximize-change-request']`.
 */
export type LyraMaximizeChangeRequestEvent = LyraToolResultDialogEventMap['lr-maximize-change-request'];

/**
 * `lr-mcp-initialized` — dispatched by `<lr-mcp-app>`; detail
 * `LyraMcpAppEventMap['lr-mcp-initialized']`.
 */
export type LyraMcpInitializedEvent = LyraMcpAppEventMap['lr-mcp-initialized'];

/**
 * `lr-mcp-log` — dispatched by `<lr-mcp-app>`; detail `LyraMcpAppEventMap['lr-mcp-log']`.
 */
export type LyraMcpLogEvent = LyraMcpAppEventMap['lr-mcp-log'];

/**
 * `lr-mcp-open-link` — dispatched by `<lr-mcp-app>`; detail
 * `LyraMcpAppEventMap['lr-mcp-open-link']`.
 */
export type LyraMcpOpenLinkEvent = LyraMcpAppEventMap['lr-mcp-open-link'];

/**
 * `lr-mcp-ready` — dispatched by `<lr-mcp-app>`; detail `LyraMcpAppEventMap['lr-mcp-ready']`.
 */
export type LyraMcpReadyEvent = LyraMcpAppEventMap['lr-mcp-ready'];

/**
 * `lr-mcp-request` — dispatched by `<lr-mcp-app>`; detail `LyraMcpAppEventMap['lr-mcp-request']`.
 */
export type LyraMcpRequestEvent = LyraMcpAppEventMap['lr-mcp-request'];

/**
 * `lr-mcp-resize` — dispatched by `<lr-mcp-app>`; detail `LyraMcpAppEventMap['lr-mcp-resize']`.
 */
export type LyraMcpResizeEvent = LyraMcpAppEventMap['lr-mcp-resize'];

/**
 * `lr-mcp-send-message` — dispatched by `<lr-mcp-app>`; detail
 * `LyraMcpAppEventMap['lr-mcp-send-message']`.
 */
export type LyraMcpSendMessageEvent = LyraMcpAppEventMap['lr-mcp-send-message'];

/**
 * `lr-mcp-tool-call` — dispatched by `<lr-mcp-app>`; detail
 * `LyraMcpAppEventMap['lr-mcp-tool-call']`.
 */
export type LyraMcpToolCallEvent = LyraMcpAppEventMap['lr-mcp-tool-call'];

/**
 * `lr-media-download-request` — dispatched by `<lr-media-card>`; detail
 * `LyraMediaCardEventMap['lr-media-download-request']`.
 */
export type LyraMediaDownloadRequestEvent = LyraMediaCardEventMap['lr-media-download-request'];

/**
 * `lr-media-open` — dispatched by `<lr-media-card>`; detail
 * `LyraMediaCardEventMap['lr-media-open']`.
 */
export type LyraMediaOpenEvent = LyraMediaCardEventMap['lr-media-open'];

/**
 * `lr-mention-close` — dispatched by `<lr-mention-popover>`; detail
 * `LyraMentionPopoverEventMap['lr-mention-close']`.
 */
export type LyraMentionCloseEvent = LyraMentionPopoverEventMap['lr-mention-close'];

/**
 * `lr-mention-select` — dispatched by 2 components: `<lr-mention-popover>`, `<lr-prompt-input>`;
 * detail union of 2, e.g. `LyraMentionPopoverEventMap['lr-mention-select']`.
 */
export type LyraMentionSelectEvent =
  | LyraMentionPopoverEventMap['lr-mention-select']
  | LyraPromptInputEventMap['lr-mention-select'];

/**
 * `lr-menu-item-change-request` — dispatched by 2 components: `<lr-dropdown-item>`,
 * `<lr-menu-item>`; detail `LyraMenuItemEventMap['lr-menu-item-change-request']`.
 */
export type LyraMenuItemChangeRequestEvent = LyraMenuItemEventMap['lr-menu-item-change-request'];

/**
 * `lr-menu-item-state-change` — dispatched by 2 components: `<lr-dropdown-item>`,
 * `<lr-menu-item>`; detail `LyraMenuItemEventMap['lr-menu-item-state-change']`.
 */
export type LyraMenuItemStateChangeEvent = LyraMenuItemEventMap['lr-menu-item-state-change'];

/**
 * `lr-message-reorder-request` — dispatched by `<lr-prompt-studio>`; detail
 * `LyraPromptStudioEventMap['lr-message-reorder-request']`.
 */
export type LyraMessageReorderRequestEvent = LyraPromptStudioEventMap['lr-message-reorder-request'];

/**
 * `lr-message-retry` — dispatched by 2 components: `<lr-agent-workspace>`, `<lr-chat-message>`;
 * detail union of 2, e.g. `LyraAgentWorkspaceEventMap['lr-message-retry']`.
 */
export type LyraMessageRetryEvent =
  | LyraAgentWorkspaceEventMap['lr-message-retry']
  | LyraChatMessageEventMap['lr-message-retry'];

/**
 * `lr-metric-change-request` — dispatched by 2 components: `<lr-agent-eval-dashboard>`,
 * `<lr-rag-eval-dashboard>`; detail union of 2, e.g.
 * `LyraAgentEvalDashboardEventMap['lr-metric-change-request']`.
 */
export type LyraMetricChangeRequestEvent =
  | LyraAgentEvalDashboardEventMap['lr-metric-change-request']
  | LyraRagEvalDashboardEventMap['lr-metric-change-request'];

/**
 * `lr-mode-change` — dispatched by 4 components: `<lr-app-rail>`, `<lr-markdown-editor>`,
 * `<lr-responsive-panel>`, `<lr-retrieval-search>`; detail union of 4, e.g.
 * `LyraAppRailEventMap['lr-mode-change']`.
 */
export type LyraModeChangeEvent =
  | LyraAppRailEventMap['lr-mode-change']
  | LyraMarkdownEditorEventMap['lr-mode-change']
  | LyraResponsivePanelEventMap['lr-mode-change']
  | LyraRetrievalSearchEventMap['lr-mode-change'];

/**
 * `lr-model-change` — dispatched by `<lr-prompt-input>`; detail
 * `LyraPromptInputEventMap['lr-model-change']`.
 */
export type LyraModelChangeEvent = LyraPromptInputEventMap['lr-model-change'];

/**
 * `lr-month-change` — dispatched by `<lr-calendar>`; detail
 * `LyraCalendarEventMap['lr-month-change']`.
 */
export type LyraMonthChangeEvent = LyraCalendarEventMap['lr-month-change'];

/**
 * `lr-month-select` — dispatched by `<lr-calendar>`; detail
 * `LyraCalendarEventMap['lr-month-select']`.
 */
export type LyraMonthSelectEvent = LyraCalendarEventMap['lr-month-select'];

/**
 * `lr-move-request` — dispatched by `<lr-reorder-item>`; detail
 * `LyraReorderItemEventMap['lr-move-request']`.
 */
export type LyraMoveRequestEvent = LyraReorderItemEventMap['lr-move-request'];

/**
 * `lr-multi-split-collapse-change` — dispatched by `<lr-multi-split>`; detail
 * `LyraMultiSplitEventMap['lr-multi-split-collapse-change']`.
 */
export type LyraMultiSplitCollapseChangeEvent = LyraMultiSplitEventMap['lr-multi-split-collapse-change'];

/**
 * `lr-multi-split-constraints-invalid` — dispatched by `<lr-multi-split>`; detail
 * `LyraMultiSplitEventMap['lr-multi-split-constraints-invalid']`.
 */
export type LyraMultiSplitConstraintsInvalidEvent = LyraMultiSplitEventMap['lr-multi-split-constraints-invalid'];

/**
 * `lr-multi-split-orientation-change` — dispatched by `<lr-multi-split>`; detail
 * `LyraMultiSplitEventMap['lr-multi-split-orientation-change']`.
 */
export type LyraMultiSplitOrientationChangeEvent = LyraMultiSplitEventMap['lr-multi-split-orientation-change'];

/**
 * `lr-multi-split-panel-collapse-change` — dispatched by `<lr-multi-split>`; detail
 * `LyraMultiSplitEventMap['lr-multi-split-panel-collapse-change']`.
 */
export type LyraMultiSplitPanelCollapseChangeEvent = LyraMultiSplitEventMap['lr-multi-split-panel-collapse-change'];

/**
 * `lr-mutation` — dispatched by `<lr-mutation-observer>`; detail
 * `LyraMutationObserverEventMap['lr-mutation']`.
 */
export type LyraMutationEvent = LyraMutationObserverEventMap['lr-mutation'];

/**
 * `lr-mute-change` — dispatched by `<lr-realtime-session>`; detail
 * `LyraRealtimeSessionEventMap['lr-mute-change']`.
 */
export type LyraMuteChangeEvent = LyraRealtimeSessionEventMap['lr-mute-change'];

/**
 * `lr-nav-open-change` — dispatched by `<lr-page>`; detail
 * `LyraPageEventMap['lr-nav-open-change']`.
 */
export type LyraNavOpenChangeEvent = LyraPageEventMap['lr-nav-open-change'];

/**
 * `lr-nav-toggle-request` — dispatched by `<lr-page>`; detail
 * `LyraPageEventMap['lr-nav-toggle-request']`.
 */
export type LyraNavToggleRequestEvent = LyraPageEventMap['lr-nav-toggle-request'];

/**
 * `lr-node-activate` — dispatched by 3 components: `<lr-flow-canvas>`, `<lr-graph>`,
 * `<lr-knowledge-graph-explorer>`; detail union of 3, e.g.
 * `LyraFlowCanvasEventMap['lr-node-activate']`.
 */
export type LyraNodeActivateEvent =
  | LyraFlowCanvasEventMap['lr-node-activate']
  | LyraGraphEventMap['lr-node-activate']
  | LyraKnowledgeGraphExplorerEventMap['lr-node-activate'];

/**
 * `lr-node-add` — dispatched by `<lr-flow-canvas>`; detail
 * `LyraFlowCanvasEventMap['lr-node-add']`.
 */
export type LyraNodeAddEvent = LyraFlowCanvasEventMap['lr-node-add'];

/**
 * `lr-node-enter` — dispatched by 2 components: `<lr-graph>`, `<lr-knowledge-graph-explorer>`;
 * detail union of 2, e.g. `LyraGraphEventMap['lr-node-enter']`.
 */
export type LyraNodeEnterEvent =
  | LyraGraphEventMap['lr-node-enter']
  | LyraKnowledgeGraphExplorerEventMap['lr-node-enter'];

/**
 * `lr-node-expand` — dispatched by 4 components: `<lr-entity-dossier>`, `<lr-graph>`,
 * `<lr-knowledge-graph-explorer>`, `<lr-neighbor-list>`; detail union of 3, e.g.
 * `LyraGraphEventMap['lr-node-expand']`.
 */
export type LyraNodeExpandEvent =
  | LyraGraphEventMap['lr-node-expand']
  | LyraKnowledgeGraphExplorerEventMap['lr-node-expand']
  | LyraNeighborListEventMap['lr-node-expand'];

/**
 * `lr-node-leave` — dispatched by 2 components: `<lr-graph>`, `<lr-knowledge-graph-explorer>`;
 * detail union of 2, e.g. `LyraGraphEventMap['lr-node-leave']`.
 */
export type LyraNodeLeaveEvent =
  | LyraGraphEventMap['lr-node-leave']
  | LyraKnowledgeGraphExplorerEventMap['lr-node-leave'];

/**
 * `lr-node-move` — dispatched by `<lr-flow-canvas>`; detail
 * `LyraFlowCanvasEventMap['lr-node-move']`.
 */
export type LyraNodeMoveEvent = LyraFlowCanvasEventMap['lr-node-move'];

/**
 * `lr-node-render-error` — dispatched by 2 components: `<lr-graph>`,
 * `<lr-knowledge-graph-explorer>`; detail union of 2, e.g.
 * `LyraGraphEventMap['lr-node-render-error']`.
 */
export type LyraNodeRenderErrorEvent =
  | LyraGraphEventMap['lr-node-render-error']
  | LyraKnowledgeGraphExplorerEventMap['lr-node-render-error'];

/**
 * `lr-node-select` — dispatched by 2 components: `<lr-tree-item>`, `<lr-tree>`; detail union of 2,
 * e.g. `LyraTreeEventMap['lr-node-select']`.
 */
export type LyraNodeSelectEvent =
  | LyraTreeEventMap['lr-node-select']
  | LyraTreeItemEventMap['lr-node-select'];

/**
 * `lr-node-toggle` — dispatched by 2 components: `<lr-tree-item>`, `<lr-tree>`; detail union of 2,
 * e.g. `LyraTreeEventMap['lr-node-toggle']`.
 */
export type LyraNodeToggleEvent =
  | LyraTreeEventMap['lr-node-toggle']
  | LyraTreeItemEventMap['lr-node-toggle'];

/**
 * `lr-notification-open` — dispatched by `<lr-notification-list>`; detail
 * `LyraNotificationListEventMap['lr-notification-open']`.
 */
export type LyraNotificationOpenEvent = LyraNotificationListEventMap['lr-notification-open'];

/**
 * `lr-notification-read-request` — dispatched by `<lr-notification-list>`; detail
 * `LyraNotificationListEventMap['lr-notification-read-request']`.
 */
export type LyraNotificationReadRequestEvent = LyraNotificationListEventMap['lr-notification-read-request'];

/**
 * `lr-open` — dispatched by 3 components: `<lr-document-library>`, `<lr-rag-answer>`,
 * `<lr-source-card>`; detail union of 3, e.g. `LyraDocumentLibraryEventMap['lr-open']`.
 */
export type LyraOpenEvent =
  | LyraDocumentLibraryEventMap['lr-open']
  | LyraRagAnswerEventMap['lr-open']
  | LyraSourceCardEventMap['lr-open'];

/**
 * `lr-option-change` — dispatched by `<lr-option>`; detail
 * `LyraOptionEventMap['lr-option-change']`.
 */
export type LyraOptionChangeEvent = LyraOptionEventMap['lr-option-change'];

/**
 * `lr-options-error` — dispatched by `<lr-combobox>`; detail
 * `LyraComboboxEventMap['lr-options-error']`.
 */
export type LyraOptionsErrorEvent = LyraComboboxEventMap['lr-options-error'];

/**
 * `lr-options-request` — dispatched by `<lr-combobox>`; detail
 * `LyraComboboxEventMap['lr-options-request']`.
 */
export type LyraOptionsRequestEvent = LyraComboboxEventMap['lr-options-request'];

/**
 * `lr-overflow` — dispatched by `<lr-terminal>`; detail `LyraTerminalEventMap['lr-overflow']`.
 */
export type LyraOverflowEvent = LyraTerminalEventMap['lr-overflow'];

/**
 * `lr-overflow-activate` — dispatched by `<lr-avatar-group>`; detail
 * `LyraAvatarGroupEventMap['lr-overflow-activate']`.
 */
export type LyraOverflowActivateEvent = LyraAvatarGroupEventMap['lr-overflow-activate'];

/**
 * `lr-overflow-toggle` — dispatched by `<lr-chip-group>`; detail
 * `LyraChipGroupEventMap['lr-overflow-toggle']`.
 */
export type LyraOverflowToggleEvent = LyraChipGroupEventMap['lr-overflow-toggle'];

/**
 * `lr-page-change` — dispatched by 7 components: `<lr-data-grid>`, `<lr-document-viewer>`,
 * `<lr-pagination>`, `<lr-pdf-viewer>`, `<lr-pptx-viewer>`, `<lr-table>`, `<lr-transfer-manager>`;
 * detail union of 7, e.g. `LyraDataGridEventMap['lr-page-change']`.
 */
export type LyraPageChangeEvent =
  | LyraDataGridEventMap['lr-page-change']
  | LyraDocumentViewerEventMap['lr-page-change']
  | LyraPaginationEventMap['lr-page-change']
  | LyraPdfViewerEventMap['lr-page-change']
  | LyraPptxViewerEventMap['lr-page-change']
  | LyraTableEventMap['lr-page-change']
  | LyraTransferManagerEventMap['lr-page-change'];

/**
 * `lr-page-select` — dispatched by `<lr-page-rail>`; detail
 * `LyraPageRailEventMap['lr-page-select']`.
 */
export type LyraPageSelectEvent = LyraPageRailEventMap['lr-page-select'];

/**
 * `lr-page-size-change` — dispatched by `<lr-pagination>`; detail
 * `LyraPaginationEventMap['lr-page-size-change']`.
 */
export type LyraPageSizeChangeEvent = LyraPaginationEventMap['lr-page-size-change'];

/**
 * `lr-page-viewer-state-change` — dispatched by 3 components: `<lr-document-viewer>`,
 * `<lr-pdf-viewer>`, `<lr-pptx-viewer>`; detail union of 3, e.g.
 * `LyraDocumentViewerEventMap['lr-page-viewer-state-change']`.
 */
export type LyraPageViewerStateChangeEvent =
  | LyraDocumentViewerEventMap['lr-page-viewer-state-change']
  | LyraPdfViewerEventMap['lr-page-viewer-state-change']
  | LyraPptxViewerEventMap['lr-page-viewer-state-change'];

/**
 * `lr-palette-place` — dispatched by `<lr-node-palette>`; detail
 * `LyraNodePaletteEventMap['lr-palette-place']`.
 */
export type LyraPalettePlaceEvent = LyraNodePaletteEventMap['lr-palette-place'];

/**
 * `lr-panorama-camera-change` — dispatched by 2 components: `<lr-image-viewer>`, `<lr-video>`;
 * detail union of 2, e.g. `LyraImageViewerEventMap['lr-panorama-camera-change']`.
 */
export type LyraPanoramaCameraChangeEvent =
  | LyraImageViewerEventMap['lr-panorama-camera-change']
  | LyraVideoEventMap['lr-panorama-camera-change'];

/**
 * `lr-panorama-hotspot-select` — dispatched by 2 components: `<lr-image-viewer>`, `<lr-video>`;
 * detail union of 2, e.g. `LyraImageViewerEventMap['lr-panorama-hotspot-select']`.
 */
export type LyraPanoramaHotspotSelectEvent =
  | LyraImageViewerEventMap['lr-panorama-hotspot-select']
  | LyraVideoEventMap['lr-panorama-hotspot-select'];

/**
 * `lr-part-resume` — dispatched by `<lr-message-parts>`; detail
 * `LyraMessagePartsEventMap['lr-part-resume']`.
 */
export type LyraPartResumeEvent = LyraMessagePartsEventMap['lr-part-resume'];

/**
 * `lr-part-retry` — dispatched by `<lr-message-parts>`; detail
 * `LyraMessagePartsEventMap['lr-part-retry']`.
 */
export type LyraPartRetryEvent = LyraMessagePartsEventMap['lr-part-retry'];

/**
 * `lr-paste` — dispatched by `<lr-rich-text-editor>`; detail
 * `LyraRichTextEditorEventMap['lr-paste']`.
 */
export type LyraPasteEvent = LyraRichTextEditorEventMap['lr-paste'];

/**
 * `lr-path-request` — dispatched by `<lr-knowledge-graph-explorer>`; detail
 * `LyraKnowledgeGraphExplorerEventMap['lr-path-request']`.
 */
export type LyraPathRequestEvent = LyraKnowledgeGraphExplorerEventMap['lr-path-request'];

/**
 * `lr-pause` — dispatched by 5 components: `<lr-animated-image>`, `<lr-audio-player>`,
 * `<lr-audio-waveform>`, `<lr-av-player>`, `<lr-sequence-playback>`; detail union of 5, e.g.
 * `LyraAnimatedImageEventMap['lr-pause']`.
 */
export type LyraPauseEvent =
  | LyraAnimatedImageEventMap['lr-pause']
  | LyraAudioPlayerEventMap['lr-pause']
  | LyraAudioWaveformEventMap['lr-pause']
  | LyraAvPlayerEventMap['lr-pause']
  | LyraSequencePlaybackEventMap['lr-pause'];

/**
 * `lr-pause-change` — dispatched by 2 components: `<lr-poll-status>`, `<lr-random-content>`;
 * detail union of 2, e.g. `LyraPollStatusEventMap['lr-pause-change']`.
 */
export type LyraPauseChangeEvent =
  | LyraPollStatusEventMap['lr-pause-change']
  | LyraRandomContentEventMap['lr-pause-change'];

/**
 * `lr-peaks-load` — dispatched by `<lr-audio-waveform>`; detail
 * `LyraAudioWaveformEventMap['lr-peaks-load']`.
 */
export type LyraPeaksLoadEvent = LyraAudioWaveformEventMap['lr-peaks-load'];

/**
 * `lr-peek-change` — dispatched by `<lr-app-rail>`; detail
 * `LyraAppRailEventMap['lr-peek-change']`.
 */
export type LyraPeekChangeEvent = LyraAppRailEventMap['lr-peek-change'];

/**
 * `lr-permission-decision` — dispatched by `<lr-permission-grant>`; detail
 * `LyraPermissionGrantEventMap['lr-permission-decision']`.
 */
export type LyraPermissionDecisionEvent = LyraPermissionGrantEventMap['lr-permission-decision'];

/**
 * `lr-permission-rule-change` — dispatched by `<lr-permission-rules>`; detail
 * `LyraPermissionRulesEventMap['lr-permission-rule-change']`.
 */
export type LyraPermissionRuleChangeEvent = LyraPermissionRulesEventMap['lr-permission-rule-change'];

/**
 * `lr-permission-rule-change-request` — dispatched by `<lr-permission-rules>`; detail
 * `LyraPermissionRulesEventMap['lr-permission-rule-change-request']`.
 */
export type LyraPermissionRuleChangeRequestEvent = LyraPermissionRulesEventMap['lr-permission-rule-change-request'];

/**
 * `lr-pin-change` — dispatched by `<lr-knowledge-graph-explorer>`; detail
 * `LyraKnowledgeGraphExplorerEventMap['lr-pin-change']`.
 */
export type LyraPinChangeEvent = LyraKnowledgeGraphExplorerEventMap['lr-pin-change'];

/**
 * `lr-pin-change-request` — dispatched by `<lr-knowledge-graph-explorer>`; detail
 * `LyraKnowledgeGraphExplorerEventMap['lr-pin-change-request']`.
 */
export type LyraPinChangeRequestEvent = LyraKnowledgeGraphExplorerEventMap['lr-pin-change-request'];

/**
 * `lr-pivot-config-change` — dispatched by `<lr-pivot-table>`; detail
 * `LyraPivotTableEventMap['lr-pivot-config-change']`.
 */
export type LyraPivotConfigChangeEvent = LyraPivotTableEventMap['lr-pivot-config-change'];

/**
 * `lr-pivot-config-request` — dispatched by `<lr-pivot-table>`; detail
 * `LyraPivotTableEventMap['lr-pivot-config-request']`.
 */
export type LyraPivotConfigRequestEvent = LyraPivotTableEventMap['lr-pivot-config-request'];

/**
 * `lr-pivot-sort-change` — dispatched by `<lr-pivot-table>`; detail
 * `LyraPivotTableEventMap['lr-pivot-sort-change']`.
 */
export type LyraPivotSortChangeEvent = LyraPivotTableEventMap['lr-pivot-sort-change'];

/**
 * `lr-pivot-sort-request` — dispatched by `<lr-pivot-table>`; detail
 * `LyraPivotTableEventMap['lr-pivot-sort-request']`.
 */
export type LyraPivotSortRequestEvent = LyraPivotTableEventMap['lr-pivot-sort-request'];

/**
 * `lr-pivot-toggle` — dispatched by `<lr-pivot-table>`; detail
 * `LyraPivotTableEventMap['lr-pivot-toggle']`.
 */
export type LyraPivotToggleEvent = LyraPivotTableEventMap['lr-pivot-toggle'];

/**
 * `lr-pivot-toggle-request` — dispatched by `<lr-pivot-table>`; detail
 * `LyraPivotTableEventMap['lr-pivot-toggle-request']`.
 */
export type LyraPivotToggleRequestEvent = LyraPivotTableEventMap['lr-pivot-toggle-request'];

/**
 * `lr-play` — dispatched by 5 components: `<lr-animated-image>`, `<lr-audio-player>`,
 * `<lr-audio-waveform>`, `<lr-av-player>`, `<lr-sequence-playback>`; detail union of 5, e.g.
 * `LyraAnimatedImageEventMap['lr-play']`.
 */
export type LyraPlayEvent =
  | LyraAnimatedImageEventMap['lr-play']
  | LyraAudioPlayerEventMap['lr-play']
  | LyraAudioWaveformEventMap['lr-play']
  | LyraAvPlayerEventMap['lr-play']
  | LyraSequencePlaybackEventMap['lr-play'];

/**
 * `lr-playlist-end` — dispatched by `<lr-audio-player>`; detail
 * `LyraAudioPlayerEventMap['lr-playlist-end']`.
 */
export type LyraPlaylistEndEvent = LyraAudioPlayerEventMap['lr-playlist-end'];

/**
 * `lr-point-select` — dispatched by `<lr-embedding-explorer>`; detail
 * `LyraEmbeddingExplorerEventMap['lr-point-select']`.
 */
export type LyraPointSelectEvent = LyraEmbeddingExplorerEventMap['lr-point-select'];

/**
 * `lr-pointer-reorder` — dispatched by `<lr-tree>`; detail
 * `LyraTreeEventMap['lr-pointer-reorder']`.
 */
export type LyraPointerReorderEvent = LyraTreeEventMap['lr-pointer-reorder'];

/**
 * `lr-poll-due` — dispatched by `<lr-poll-status>`; detail
 * `LyraPollStatusEventMap['lr-poll-due']`.
 */
export type LyraPollDueEvent = LyraPollStatusEventMap['lr-poll-due'];

/**
 * `lr-preview-change` — dispatched by 2 components: `<lr-prompt-input>`, `<lr-voice-picker>`;
 * detail union of 2, e.g. `LyraPromptInputEventMap['lr-preview-change']`.
 */
export type LyraPreviewChangeEvent =
  | LyraPromptInputEventMap['lr-preview-change']
  | LyraVoicePickerEventMap['lr-preview-change'];

/**
 * `lr-preview-error` — dispatched by `<lr-markdown-editor>`; detail
 * `LyraMarkdownEditorEventMap['lr-preview-error']`.
 */
export type LyraPreviewErrorEvent = LyraMarkdownEditorEventMap['lr-preview-error'];

/**
 * `lr-preview-request` — dispatched by 4 components: `<lr-attachment-chip>`, `<lr-message-parts>`,
 * `<lr-prompt-input>`, `<lr-voice-picker>`; detail union of 3, e.g.
 * `LyraAttachmentChipEventMap['lr-preview-request']`.
 */
export type LyraPreviewRequestEvent =
  | LyraAttachmentChipEventMap['lr-preview-request']
  | LyraPromptInputEventMap['lr-preview-request']
  | LyraVoicePickerEventMap['lr-preview-request'];

/**
 * `lr-priority-columns-visibility-change` — dispatched by `<lr-table>`; detail
 * `LyraTableEventMap['lr-priority-columns-visibility-change']`.
 */
export type LyraPriorityColumnsVisibilityChangeEvent = LyraTableEventMap['lr-priority-columns-visibility-change'];

/**
 * `lr-query-change` — dispatched by 3 components: `<lr-command-palette>`, `<lr-document-library>`,
 * `<lr-thread-list>`; detail union of 3, e.g. `LyraCommandPaletteEventMap['lr-query-change']`.
 */
export type LyraQueryChangeEvent =
  | LyraCommandPaletteEventMap['lr-query-change']
  | LyraDocumentLibraryEventMap['lr-query-change']
  | LyraThreadListEventMap['lr-query-change'];

/**
 * `lr-query-delete` — dispatched by `<lr-graph-query-builder>`; detail
 * `LyraGraphQueryBuilderEventMap['lr-query-delete']`.
 */
export type LyraQueryDeleteEvent = LyraGraphQueryBuilderEventMap['lr-query-delete'];

/**
 * `lr-query-delete-request` — dispatched by `<lr-graph-query-builder>`; detail
 * `LyraGraphQueryBuilderEventMap['lr-query-delete-request']`.
 */
export type LyraQueryDeleteRequestEvent = LyraGraphQueryBuilderEventMap['lr-query-delete-request'];

/**
 * `lr-query-load` — dispatched by `<lr-graph-query-builder>`; detail
 * `LyraGraphQueryBuilderEventMap['lr-query-load']`.
 */
export type LyraQueryLoadEvent = LyraGraphQueryBuilderEventMap['lr-query-load'];

/**
 * `lr-query-load-request` — dispatched by `<lr-graph-query-builder>`; detail
 * `LyraGraphQueryBuilderEventMap['lr-query-load-request']`.
 */
export type LyraQueryLoadRequestEvent = LyraGraphQueryBuilderEventMap['lr-query-load-request'];

/**
 * `lr-query-run` — dispatched by `<lr-graph-query-builder>`; detail
 * `LyraGraphQueryBuilderEventMap['lr-query-run']`.
 */
export type LyraQueryRunEvent = LyraGraphQueryBuilderEventMap['lr-query-run'];

/**
 * `lr-query-run-request` — dispatched by `<lr-graph-query-builder>`; detail
 * `LyraGraphQueryBuilderEventMap['lr-query-run-request']`.
 */
export type LyraQueryRunRequestEvent = LyraGraphQueryBuilderEventMap['lr-query-run-request'];

/**
 * `lr-query-save` — dispatched by `<lr-graph-query-builder>`; detail
 * `LyraGraphQueryBuilderEventMap['lr-query-save']`.
 */
export type LyraQuerySaveEvent = LyraGraphQueryBuilderEventMap['lr-query-save'];

/**
 * `lr-query-save-request` — dispatched by `<lr-graph-query-builder>`; detail
 * `LyraGraphQueryBuilderEventMap['lr-query-save-request']`.
 */
export type LyraQuerySaveRequestEvent = LyraGraphQueryBuilderEventMap['lr-query-save-request'];

/**
 * `lr-question-input` — dispatched by `<lr-agent-question>`; detail
 * `LyraAgentQuestionEventMap['lr-question-input']`.
 */
export type LyraQuestionInputEvent = LyraAgentQuestionEventMap['lr-question-input'];

/**
 * `lr-question-response` — dispatched by `<lr-agent-question>`; detail
 * `LyraAgentQuestionEventMap['lr-question-response']`.
 */
export type LyraQuestionResponseEvent = LyraAgentQuestionEventMap['lr-question-response'];

/**
 * `lr-queue-change` — dispatched by 2 components: `<lr-prompt-input>`, `<lr-prompt-queue>`; detail
 * union of 2, e.g. `LyraPromptInputEventMap['lr-queue-change']`.
 */
export type LyraQueueChangeEvent =
  | LyraPromptInputEventMap['lr-queue-change']
  | LyraPromptQueueEventMap['lr-queue-change'];

/**
 * `lr-rail-resize` — dispatched by `<lr-app-rail>`; detail
 * `LyraAppRailEventMap['lr-rail-resize']`.
 */
export type LyraRailResizeEvent = LyraAppRailEventMap['lr-rail-resize'];

/**
 * `lr-rail-resize-request` — dispatched by `<lr-app-rail>`; detail
 * `LyraAppRailEventMap['lr-rail-resize-request']`.
 */
export type LyraRailResizeRequestEvent = LyraAppRailEventMap['lr-rail-resize-request'];

/**
 * `lr-range-change` — dispatched by 2 components: `<lr-gantt>`, `<lr-scheduler>`; detail union of
 * 2, e.g. `LyraGanttEventMap['lr-range-change']`.
 */
export type LyraRangeChangeEvent =
  | LyraGanttEventMap['lr-range-change']
  | LyraSchedulerEventMap['lr-range-change'];

/**
 * `lr-rate-change` — dispatched by 2 components: `<lr-audio-player>`, `<lr-av-player>`; detail
 * union of 2, e.g. `LyraAudioPlayerEventMap['lr-rate-change']`.
 */
export type LyraRateChangeEvent =
  | LyraAudioPlayerEventMap['lr-rate-change']
  | LyraAvPlayerEventMap['lr-rate-change'];

/**
 * `lr-reach-end` — dispatched by `<lr-chat-viewport>`; detail
 * `LyraChatViewportEventMap['lr-reach-end']`.
 */
export type LyraReachEndEvent = LyraChatViewportEventMap['lr-reach-end'];

/**
 * `lr-reach-start` — dispatched by `<lr-chat-viewport>`; detail
 * `LyraChatViewportEventMap['lr-reach-start']`.
 */
export type LyraReachStartEvent = LyraChatViewportEventMap['lr-reach-start'];

/**
 * `lr-readonly-change` — dispatched by `<lr-flow-controls>`; detail
 * `LyraFlowControlsEventMap['lr-readonly-change']`.
 */
export type LyraReadonlyChangeEvent = LyraFlowControlsEventMap['lr-readonly-change'];

/**
 * `lr-record-cancel` — dispatched by 2 components: `<lr-push-to-talk>`, `<lr-realtime-session>`;
 * detail `LyraPushToTalkEventMap['lr-record-cancel']`.
 */
export type LyraRecordCancelEvent = LyraPushToTalkEventMap['lr-record-cancel'];

/**
 * `lr-record-chunk` — dispatched by 2 components: `<lr-push-to-talk>`, `<lr-realtime-session>`;
 * detail `LyraPushToTalkEventMap['lr-record-chunk']`.
 */
export type LyraRecordChunkEvent = LyraPushToTalkEventMap['lr-record-chunk'];

/**
 * `lr-record-error` — dispatched by 2 components: `<lr-push-to-talk>`, `<lr-realtime-session>`;
 * detail `LyraPushToTalkEventMap['lr-record-error']`.
 */
export type LyraRecordErrorEvent = LyraPushToTalkEventMap['lr-record-error'];

/**
 * `lr-record-start` — dispatched by 2 components: `<lr-push-to-talk>`, `<lr-realtime-session>`;
 * detail `LyraPushToTalkEventMap['lr-record-start']`.
 */
export type LyraRecordStartEvent = LyraPushToTalkEventMap['lr-record-start'];

/**
 * `lr-record-state-change` — dispatched by 2 components: `<lr-push-to-talk>`,
 * `<lr-realtime-session>`; detail `LyraPushToTalkEventMap['lr-record-state-change']`.
 */
export type LyraRecordStateChangeEvent = LyraPushToTalkEventMap['lr-record-state-change'];

/**
 * `lr-record-stop` — dispatched by 2 components: `<lr-push-to-talk>`, `<lr-realtime-session>`;
 * detail `LyraPushToTalkEventMap['lr-record-stop']`.
 */
export type LyraRecordStopEvent = LyraPushToTalkEventMap['lr-record-stop'];

/**
 * `lr-recover` — dispatched by `<lr-stream-status>`; detail
 * `LyraStreamStatusEventMap['lr-recover']`.
 */
export type LyraRecoverEvent = LyraStreamStatusEventMap['lr-recover'];

/**
 * `lr-regenerate` — dispatched by `<lr-message-actions>`; detail
 * `LyraMessageActionsEventMap['lr-regenerate']`.
 */
export type LyraRegenerateEvent = LyraMessageActionsEventMap['lr-regenerate'];

/**
 * `lr-relation-activate` — dispatched by 5 components: `<lr-entity-dossier>`,
 * `<lr-knowledge-graph-explorer>`, `<lr-memory-panel>`, `<lr-path-strip>`,
 * `<lr-provenance-panel>`; detail union of 2, e.g.
 * `LyraKnowledgeGraphExplorerEventMap['lr-relation-activate']`.
 */
export type LyraRelationActivateEvent =
  | LyraKnowledgeGraphExplorerEventMap['lr-relation-activate']
  | LyraPathStripEventMap['lr-relation-activate'];

/**
 * `lr-remove` — dispatched by 5 components: `<lr-attachment-chip>`, `<lr-chip>`,
 * `<lr-memory-panel>`, `<lr-message-parts>`, `<lr-tag>`; detail union of 4, e.g.
 * `LyraAttachmentChipEventMap['lr-remove']`.
 */
export type LyraRemoveEvent =
  | LyraAttachmentChipEventMap['lr-remove']
  | LyraChipEventMap['lr-remove']
  | LyraMemoryPanelEventMap['lr-remove']
  | LyraTagEventMap['lr-remove'];

/**
 * `lr-remove-condition` — dispatched by `<lr-condition-builder>`; detail
 * `LyraConditionBuilderEventMap['lr-remove-condition']`.
 */
export type LyraRemoveConditionEvent = LyraConditionBuilderEventMap['lr-remove-condition'];

/**
 * `lr-rename` — dispatched by `<lr-conversation-item>`; detail
 * `LyraConversationItemEventMap['lr-rename']`.
 */
export type LyraRenameEvent = LyraConversationItemEventMap['lr-rename'];

/**
 * `lr-render-error` — dispatched by 37 components: `<lr-agent-workspace>`, `<lr-archive-viewer>`,
 * `<lr-audio-player>`, `<lr-audio-waveform>`, `<lr-av-player>`, `<lr-calendar-viewer>`,
 * `<lr-contact-viewer>`, `<lr-csv-viewer>`, `<lr-dataset-viewer>`, `<lr-diagram-viewer>`,
 * `<lr-document-compare>`, `<lr-document-preview>`, `<lr-document-viewer>`, `<lr-docx-viewer>`,
 * `<lr-ebook-viewer>`, `<lr-email-viewer>`, `<lr-geojson-viewer>`, `<lr-html-viewer>`,
 * `<lr-image-viewer>`, `<lr-markdown-core>`, `<lr-markdown>`, `<lr-media-card>`,
 * `<lr-message-parts>`, `<lr-model-viewer>`, `<lr-notebook-viewer>`, `<lr-pan-zoom>`,
 * `<lr-pdf-viewer>`, `<lr-pptx-viewer>`, `<lr-spreadsheet-viewer>`, `<lr-streaming-text-core>`,
 * `<lr-streaming-text>`, `<lr-svg-viewer>`, `<lr-tool-call-block>`, `<lr-tool-result-view>`,
 * `<lr-video>`, `<lr-widget-renderer>`, `<lr-xml-viewer>`; detail union of 36, e.g.
 * `LyraAgentWorkspaceEventMap['lr-render-error']`.
 */
export type LyraRenderErrorEvent =
  | LyraAgentWorkspaceEventMap['lr-render-error']
  | LyraArchiveViewerEventMap['lr-render-error']
  | LyraAudioPlayerEventMap['lr-render-error']
  | LyraAudioWaveformEventMap['lr-render-error']
  | LyraAvPlayerEventMap['lr-render-error']
  | LyraCalendarViewerEventMap['lr-render-error']
  | LyraContactViewerEventMap['lr-render-error']
  | LyraCsvViewerEventMap['lr-render-error']
  | LyraDatasetViewerEventMap['lr-render-error']
  | LyraDiagramViewerEventMap['lr-render-error']
  | LyraDocumentCompareEventMap['lr-render-error']
  | LyraDocumentPreviewEventMap['lr-render-error']
  | LyraDocumentViewerEventMap['lr-render-error']
  | LyraDocxViewerEventMap['lr-render-error']
  | LyraEbookViewerEventMap['lr-render-error']
  | LyraEmailViewerEventMap['lr-render-error']
  | LyraGeoJsonViewerEventMap['lr-render-error']
  | LyraHtmlViewerEventMap['lr-render-error']
  | LyraImageViewerEventMap['lr-render-error']
  | LyraMarkdownCoreEventMap['lr-render-error']
  | LyraMarkdownEventMap['lr-render-error']
  | LyraMediaCardEventMap['lr-render-error']
  | LyraMessagePartsEventMap['lr-render-error']
  | LyraModelViewerEventMap['lr-render-error']
  | LyraNotebookViewerEventMap['lr-render-error']
  | LyraPanZoomEventMap['lr-render-error']
  | LyraPdfViewerEventMap['lr-render-error']
  | LyraPptxViewerEventMap['lr-render-error']
  | LyraSpreadsheetViewerEventMap['lr-render-error']
  | LyraStreamingTextEventMap['lr-render-error']
  | LyraSvgViewerEventMap['lr-render-error']
  | LyraToolCallBlockEventMap['lr-render-error']
  | LyraToolResultViewEventMap['lr-render-error']
  | LyraVideoEventMap['lr-render-error']
  | LyraWidgetRendererEventMap['lr-render-error']
  | LyraXmlViewerEventMap['lr-render-error'];

/**
 * `lr-reorder` — dispatched by 3 components: `<lr-node-palette>`, `<lr-task-list>`, `<lr-tree>`;
 * detail union of 3, e.g. `LyraNodePaletteEventMap['lr-reorder']`.
 */
export type LyraReorderEvent =
  | LyraNodePaletteEventMap['lr-reorder']
  | LyraTaskListEventMap['lr-reorder']
  | LyraTreeEventMap['lr-reorder'];

/**
 * `lr-reorder-request` — dispatched by `<lr-reorder-list>`; detail
 * `LyraReorderListEventMap['lr-reorder-request']`.
 */
export type LyraReorderRequestEvent = LyraReorderListEventMap['lr-reorder-request'];

/**
 * `lr-reposition` — dispatched by 2 components: `<lr-popup>`, `<lr-split-panel>`; detail union of
 * 2, e.g. `LyraPopupEventMap['lr-reposition']`.
 */
export type LyraRepositionEvent =
  | LyraPopupEventMap['lr-reposition']
  | LyraSplitPanelEventMap['lr-reposition'];

/**
 * `lr-request` — dispatched by `<lr-data-grid>`; detail `LyraDataGridEventMap['lr-request']`.
 */
export type LyraRequestEvent = LyraDataGridEventMap['lr-request'];

/**
 * `lr-reset` — dispatched by 2 components: `<lr-filter-bar>`, `<lr-split-panel>`; detail union of
 * 2, e.g. `LyraFilterBarEventMap['lr-reset']`.
 */
export type LyraResetEvent =
  | LyraFilterBarEventMap['lr-reset']
  | LyraSplitPanelEventMap['lr-reset'];

/**
 * `lr-resize` — dispatched by 4 components: `<lr-dock-panel>`, `<lr-multi-split>`,
 * `<lr-resize-observer>`, `<lr-split-panel>`; detail union of 4, e.g.
 * `LyraDockPanelEventMap['lr-resize']`.
 */
export type LyraResizeEvent =
  | LyraDockPanelEventMap['lr-resize']
  | LyraMultiSplitEventMap['lr-resize']
  | LyraResizeObserverEventMap['lr-resize']
  | LyraSplitPanelEventMap['lr-resize'];

/**
 * `lr-resize-change` — dispatched by 3 components: `<lr-dock-panel>`, `<lr-multi-split>`,
 * `<lr-split-panel>`; detail union of 3, e.g. `LyraDockPanelEventMap['lr-resize-change']`.
 */
export type LyraResizeChangeEvent =
  | LyraDockPanelEventMap['lr-resize-change']
  | LyraMultiSplitEventMap['lr-resize-change']
  | LyraSplitPanelEventMap['lr-resize-change'];

/**
 * `lr-resize-request` — dispatched by 3 components: `<lr-dock-panel>`, `<lr-multi-split>`,
 * `<lr-split-panel>`; detail union of 3, e.g. `LyraDockPanelEventMap['lr-resize-request']`.
 */
export type LyraResizeRequestEvent =
  | LyraDockPanelEventMap['lr-resize-request']
  | LyraMultiSplitEventMap['lr-resize-request']
  | LyraSplitPanelEventMap['lr-resize-request'];

/**
 * `lr-restore` — dispatched by 2 components: `<lr-artifact-panel>`, `<lr-checkpoint>`; detail
 * union of 2, e.g. `LyraArtifactPanelEventMap['lr-restore']`.
 */
export type LyraRestoreEvent =
  | LyraArtifactPanelEventMap['lr-restore']
  | LyraCheckpointEventMap['lr-restore'];

/**
 * `lr-resume` — dispatched by `<lr-stream-status>`; detail
 * `LyraStreamStatusEventMap['lr-resume']`.
 */
export type LyraResumeEvent = LyraStreamStatusEventMap['lr-resume'];

/**
 * `lr-retrieval-disclosure-change` — dispatched by 4 components: `<lr-entity-dossier>`,
 * `<lr-memory-panel>`, `<lr-provenance-panel>`, `<lr-retrieval-trace>`; detail union of 4, e.g.
 * `LyraEntityDossierEventMap['lr-retrieval-disclosure-change']`.
 */
export type LyraRetrievalDisclosureChangeEvent =
  | LyraEntityDossierEventMap['lr-retrieval-disclosure-change']
  | LyraMemoryPanelEventMap['lr-retrieval-disclosure-change']
  | LyraProvenancePanelEventMap['lr-retrieval-disclosure-change']
  | LyraRetrievalTraceEventMap['lr-retrieval-disclosure-change'];

/**
 * `lr-retrieval-select` — dispatched by `<lr-agent-workspace>`; detail
 * `LyraAgentWorkspaceEventMap['lr-retrieval-select']`.
 */
export type LyraRetrievalSelectEvent = LyraAgentWorkspaceEventMap['lr-retrieval-select'];

/**
 * `lr-retry` — dispatched by 4 components: `<lr-attachment-chip>`, `<lr-ingestion-queue>`,
 * `<lr-message-parts>`, `<lr-rag-answer>`; detail union of 3, e.g.
 * `LyraAttachmentChipEventMap['lr-retry']`.
 */
export type LyraRetryEvent =
  | LyraAttachmentChipEventMap['lr-retry']
  | LyraIngestionQueueEventMap['lr-retry']
  | LyraRagAnswerEventMap['lr-retry'];

/**
 * `lr-retry-request` — dispatched by 7 components: `<lr-combobox>`, `<lr-command-palette>`,
 * `<lr-data-grid>`, `<lr-document-library>`, `<lr-knowledge-base>`, `<lr-table>`,
 * `<lr-thread-list>`; detail union of 7, e.g. `LyraComboboxEventMap['lr-retry-request']`.
 */
export type LyraRetryRequestEvent =
  | LyraComboboxEventMap['lr-retry-request']
  | LyraCommandPaletteEventMap['lr-retry-request']
  | LyraDataGridEventMap['lr-retry-request']
  | LyraDocumentLibraryEventMap['lr-retry-request']
  | LyraKnowledgeBaseEventMap['lr-retry-request']
  | LyraTableEventMap['lr-retry-request']
  | LyraThreadListEventMap['lr-retry-request'];

/**
 * `lr-reveal-change` — dispatched by `<lr-env-list>`; detail
 * `LyraEnvListEventMap['lr-reveal-change']`.
 */
export type LyraRevealChangeEvent = LyraEnvListEventMap['lr-reveal-change'];

/**
 * `lr-review-input` — dispatched by `<lr-eval-result>`; detail
 * `LyraEvalResultEventMap['lr-review-input']`.
 */
export type LyraReviewInputEvent = LyraEvalResultEventMap['lr-review-input'];

/**
 * `lr-review-skip` — dispatched by `<lr-eval-result>`; detail
 * `LyraEvalResultEventMap['lr-review-skip']`.
 */
export type LyraReviewSkipEvent = LyraEvalResultEventMap['lr-review-skip'];

/**
 * `lr-review-submit` — dispatched by `<lr-eval-result>`; detail
 * `LyraEvalResultEventMap['lr-review-submit']`.
 */
export type LyraReviewSubmitEvent = LyraEvalResultEventMap['lr-review-submit'];

/**
 * `lr-review-validity-change` — dispatched by `<lr-eval-result>`; detail
 * `LyraEvalResultEventMap['lr-review-validity-change']`.
 */
export type LyraReviewValidityChangeEvent = LyraEvalResultEventMap['lr-review-validity-change'];

/**
 * `lr-rotation-change` — dispatched by `<lr-image-viewer>`; detail
 * `LyraImageViewerEventMap['lr-rotation-change']`.
 */
export type LyraRotationChangeEvent = LyraImageViewerEventMap['lr-rotation-change'];

/**
 * `lr-row-activate` — dispatched by 2 components: `<lr-bar-list>`, `<lr-table>`; detail union of
 * 2, e.g. `LyraBarListEventMap['lr-row-activate']`.
 */
export type LyraRowActivateEvent =
  | LyraBarListEventMap['lr-row-activate']
  | LyraTableEventMap['lr-row-activate'];

/**
 * `lr-row-collapse` — dispatched by `<lr-data-grid>`; detail
 * `LyraDataGridEventMap['lr-row-collapse']`.
 */
export type LyraRowCollapseEvent = LyraDataGridEventMap['lr-row-collapse'];

/**
 * `lr-row-expand` — dispatched by `<lr-data-grid>`; detail
 * `LyraDataGridEventMap['lr-row-expand']`.
 */
export type LyraRowExpandEvent = LyraDataGridEventMap['lr-row-expand'];

/**
 * `lr-row-expand-request` — dispatched by 2 components: `<lr-data-grid>`, `<lr-table>`; detail
 * union of 2, e.g. `LyraDataGridEventMap['lr-row-expand-request']`.
 */
export type LyraRowExpandRequestEvent =
  | LyraDataGridEventMap['lr-row-expand-request']
  | LyraTableEventMap['lr-row-expand-request'];

/**
 * `lr-row-expand-toggle` — dispatched by `<lr-table>`; detail
 * `LyraTableEventMap['lr-row-expand-toggle']`.
 */
export type LyraRowExpandToggleEvent = LyraTableEventMap['lr-row-expand-toggle'];

/**
 * `lr-row-select` — dispatched by `<lr-data-grid>`; detail
 * `LyraDataGridEventMap['lr-row-select']`.
 */
export type LyraRowSelectEvent = LyraDataGridEventMap['lr-row-select'];

/**
 * `lr-row-select-request` — dispatched by `<lr-data-grid>`; detail
 * `LyraDataGridEventMap['lr-row-select-request']`.
 */
export type LyraRowSelectRequestEvent = LyraDataGridEventMap['lr-row-select-request'];

/**
 * `lr-run` — dispatched by `<lr-prompt-studio>`; detail `LyraPromptStudioEventMap['lr-run']`.
 */
export type LyraRunEvent = LyraPromptStudioEventMap['lr-run'];

/**
 * `lr-run-activate` — dispatched by 5 components: `<lr-agent-eval-dashboard>`,
 * `<lr-background-runs>`, `<lr-eval-result>`, `<lr-rag-eval-dashboard>`, `<lr-subagent-panel>`;
 * detail union of 5, e.g. `LyraAgentEvalDashboardEventMap['lr-run-activate']`.
 */
export type LyraRunActivateEvent =
  | LyraAgentEvalDashboardEventMap['lr-run-activate']
  | LyraBackgroundRunsEventMap['lr-run-activate']
  | LyraEvalResultEventMap['lr-run-activate']
  | LyraRagEvalDashboardEventMap['lr-run-activate']
  | LyraSubagentPanelEventMap['lr-run-activate'];

/**
 * `lr-run-cancel` — dispatched by 4 components: `<lr-agent-run>`, `<lr-agent-workspace>`,
 * `<lr-background-runs>`, `<lr-subagent-panel>`; detail union of 4, e.g.
 * `LyraAgentRunEventMap['lr-run-cancel']`.
 */
export type LyraRunCancelEvent =
  | LyraAgentRunEventMap['lr-run-cancel']
  | LyraAgentWorkspaceEventMap['lr-run-cancel']
  | LyraBackgroundRunsEventMap['lr-run-cancel']
  | LyraSubagentPanelEventMap['lr-run-cancel'];

/**
 * `lr-run-retry` — dispatched by 3 components: `<lr-agent-run>`, `<lr-agent-workspace>`,
 * `<lr-subagent-panel>`; detail union of 3, e.g. `LyraAgentRunEventMap['lr-run-retry']`.
 */
export type LyraRunRetryEvent =
  | LyraAgentRunEventMap['lr-run-retry']
  | LyraAgentWorkspaceEventMap['lr-run-retry']
  | LyraSubagentPanelEventMap['lr-run-retry'];

/**
 * `lr-save` — dispatched by `<lr-prompt-studio>`; detail `LyraPromptStudioEventMap['lr-save']`.
 */
export type LyraSaveEvent = LyraPromptStudioEventMap['lr-save'];

/**
 * `lr-scale-change` — dispatched by `<lr-gantt>`; detail `LyraGanttEventMap['lr-scale-change']`.
 */
export type LyraScaleChangeEvent = LyraGanttEventMap['lr-scale-change'];

/**
 * `lr-schema-select` — dispatched by `<lr-json-schema-viewer>`; detail
 * `LyraJsonSchemaViewerEventMap['lr-schema-select']`.
 */
export type LyraSchemaSelectEvent = LyraJsonSchemaViewerEventMap['lr-schema-select'];

/**
 * `lr-scroll` — dispatched by `<lr-scroller>`; detail `LyraScrollerEventMap['lr-scroll']`.
 */
export type LyraScrollEvent = LyraScrollerEventMap['lr-scroll'];

/**
 * `lr-search` — dispatched by 2 components: `<lr-retrieval-search>`, `<lr-search-query-input>`;
 * detail union of 2, e.g. `LyraRetrievalSearchEventMap['lr-search']`.
 */
export type LyraSearchEvent =
  | LyraRetrievalSearchEventMap['lr-search']
  | LyraSearchQueryInputEventMap['lr-search'];

/**
 * `lr-search-change` — dispatched by 27 components: `<lr-archive-viewer>`, `<lr-av-player>`,
 * `<lr-calendar-viewer>`, `<lr-contact-viewer>`, `<lr-csv-viewer>`, `<lr-data-grid>`,
 * `<lr-dataset-viewer>`, `<lr-diff-view>`, `<lr-document-compare>`, `<lr-document-viewer>`,
 * `<lr-docx-viewer>`, `<lr-ebook-viewer>`, `<lr-email-viewer>`, `<lr-geojson-viewer>`,
 * `<lr-html-viewer>`, `<lr-include>`, `<lr-json-viewer>`, `<lr-knowledge-graph-explorer>`,
 * `<lr-message-parts>`, `<lr-notebook-viewer>`, `<lr-org-chart>`, `<lr-pdf-viewer>`,
 * `<lr-pptx-viewer>`, `<lr-spreadsheet-viewer>`, `<lr-terminal>`, `<lr-tool-call-block>`,
 * `<lr-xml-viewer>`; detail union of 25, e.g. `LyraAvPlayerEventMap['lr-search-change']`.
 */
export type LyraSearchChangeEvent =
  | LyraAvPlayerEventMap['lr-search-change']
  | LyraCalendarViewerEventMap['lr-search-change']
  | LyraContactViewerEventMap['lr-search-change']
  | LyraCsvViewerEventMap['lr-search-change']
  | LyraDataGridEventMap['lr-search-change']
  | LyraDatasetViewerEventMap['lr-search-change']
  | LyraDiffViewEventMap['lr-search-change']
  | LyraDocumentCompareEventMap['lr-search-change']
  | LyraDocumentViewerEventMap['lr-search-change']
  | LyraDocxViewerEventMap['lr-search-change']
  | LyraEbookViewerEventMap['lr-search-change']
  | LyraEmailViewerEventMap['lr-search-change']
  | LyraGeoJsonViewerEventMap['lr-search-change']
  | LyraHtmlViewerEventMap['lr-search-change']
  | LyraIncludeEventMap['lr-search-change']
  | LyraJsonViewerEventMap['lr-search-change']
  | LyraKnowledgeGraphExplorerEventMap['lr-search-change']
  | LyraNotebookViewerEventMap['lr-search-change']
  | LyraOrgChartEventMap['lr-search-change']
  | LyraPdfViewerEventMap['lr-search-change']
  | LyraPptxViewerEventMap['lr-search-change']
  | LyraSpreadsheetViewerEventMap['lr-search-change']
  | LyraTerminalEventMap['lr-search-change']
  | LyraTextViewerTargetEventMap['lr-search-change']
  | LyraXmlViewerEventMap['lr-search-change'];

/**
 * `lr-seek` — dispatched by `<lr-audio-player>`; detail `LyraAudioPlayerEventMap['lr-seek']`.
 */
export type LyraSeekEvent = LyraAudioPlayerEventMap['lr-seek'];

/**
 * `lr-seek-request` — dispatched by `<lr-audio-waveform>`; detail
 * `LyraAudioWaveformEventMap['lr-seek-request']`.
 */
export type LyraSeekRequestEvent = LyraAudioWaveformEventMap['lr-seek-request'];

/**
 * `lr-segment-activate-request` — dispatched by `<lr-context-meter>`; detail
 * `LyraContextMeterEventMap['lr-segment-activate-request']`.
 */
export type LyraSegmentActivateRequestEvent = LyraContextMeterEventMap['lr-segment-activate-request'];

/**
 * `lr-segment-selection-change` — dispatched by `<lr-context-meter>`; detail
 * `LyraContextMeterEventMap['lr-segment-selection-change']`.
 */
export type LyraSegmentSelectionChangeEvent = LyraContextMeterEventMap['lr-segment-selection-change'];

/**
 * `lr-select` — dispatched by 10 components: `<lr-combobox>`, `<lr-command-palette>`,
 * `<lr-context-menu>`, `<lr-conversation-item>`, `<lr-dropdown>`, `<lr-menu>`, `<lr-menubar>`,
 * `<lr-node-palette>`, `<lr-org-chart>`, `<lr-thread-list>`; detail union of 10, e.g.
 * `LyraComboboxEventMap['lr-select']`.
 */
export type LyraSelectEvent =
  | LyraComboboxEventMap['lr-select']
  | LyraCommandPaletteEventMap['lr-select']
  | LyraContextMenuEventMap['lr-select']
  | LyraConversationItemEventMap['lr-select']
  | LyraDropdownEventMap['lr-select']
  | LyraMenuEventMap['lr-select']
  | LyraMenubarEventMap['lr-select']
  | LyraNodePaletteEventMap['lr-select']
  | LyraOrgChartEventMap['lr-select']
  | LyraThreadListEventMap['lr-select'];

/**
 * `lr-selection-action` — dispatched by `<lr-selection-toolbar>`; detail
 * `LyraSelectionToolbarEventMap['lr-selection-action']`.
 */
export type LyraSelectionActionEvent = LyraSelectionToolbarEventMap['lr-selection-action'];

/**
 * `lr-selection-change` — dispatched by 12 components: `<lr-bar-list>`, `<lr-document-library>`,
 * `<lr-flow-canvas>`, `<lr-graph>`, `<lr-heatmap>`, `<lr-knowledge-graph-explorer>`,
 * `<lr-markdown-editor>`, `<lr-retrieval-results>`, `<lr-rich-text-editor>`, `<lr-source-picker>`,
 * `<lr-table>`, `<lr-tree>`; detail union of 12, e.g.
 * `LyraBarListEventMap['lr-selection-change']`.
 */
export type LyraSelectionChangeEvent =
  | LyraBarListEventMap['lr-selection-change']
  | LyraDocumentLibraryEventMap['lr-selection-change']
  | LyraFlowCanvasEventMap['lr-selection-change']
  | LyraGraphEventMap['lr-selection-change']
  | LyraHeatmapEventMap['lr-selection-change']
  | LyraKnowledgeGraphExplorerEventMap['lr-selection-change']
  | LyraMarkdownEditorEventMap['lr-selection-change']
  | LyraRetrievalResultsEventMap['lr-selection-change']
  | LyraRichTextEditorEventMap['lr-selection-change']
  | LyraSourcePickerEventMap['lr-selection-change']
  | LyraTableEventMap['lr-selection-change']
  | LyraTreeEventMap['lr-selection-change'];

/**
 * `lr-selection-change-request` — dispatched by 2 components: `<lr-knowledge-graph-explorer>`,
 * `<lr-source-picker>`; detail union of 2, e.g.
 * `LyraKnowledgeGraphExplorerEventMap['lr-selection-change-request']`.
 */
export type LyraSelectionChangeRequestEvent =
  | LyraKnowledgeGraphExplorerEventMap['lr-selection-change-request']
  | LyraSourcePickerEventMap['lr-selection-change-request'];

/**
 * `lr-selection-delete` — dispatched by `<lr-flow-canvas>`; detail
 * `LyraFlowCanvasEventMap['lr-selection-delete']`.
 */
export type LyraSelectionDeleteEvent = LyraFlowCanvasEventMap['lr-selection-delete'];

/**
 * `lr-send-now` — dispatched by 2 components: `<lr-prompt-input>`, `<lr-prompt-queue>`; detail
 * union of 2, e.g. `LyraPromptInputEventMap['lr-send-now']`.
 */
export type LyraSendNowEvent =
  | LyraPromptInputEventMap['lr-send-now']
  | LyraPromptQueueEventMap['lr-send-now'];

/**
 * `lr-sequence-rate` — dispatched by `<lr-sequence-playback>`; detail
 * `LyraSequencePlaybackEventMap['lr-sequence-rate']`.
 */
export type LyraSequenceRateEvent = LyraSequencePlaybackEventMap['lr-sequence-rate'];

/**
 * `lr-sequence-seek` — dispatched by `<lr-sequence-playback>`; detail
 * `LyraSequencePlaybackEventMap['lr-sequence-seek']`.
 */
export type LyraSequenceSeekEvent = LyraSequencePlaybackEventMap['lr-sequence-seek'];

/**
 * `lr-sequence-step` — dispatched by `<lr-sequence-playback>`; detail
 * `LyraSequencePlaybackEventMap['lr-sequence-step']`.
 */
export type LyraSequenceStepEvent = LyraSequencePlaybackEventMap['lr-sequence-step'];

/**
 * `lr-show` — dispatched by 33 components: `<lr-action-bar>`, `<lr-alert>`, `<lr-color-picker>`,
 * `<lr-combobox>`, `<lr-command-palette>`, `<lr-context-inspector>`, `<lr-context-menu>`,
 * `<lr-country-picker>`, `<lr-currency-picker>`, `<lr-date-input>`, `<lr-details>`, `<lr-dialog>`,
 * `<lr-drawer>`, `<lr-dropdown-item>`, `<lr-dropdown>`, `<lr-export-button>`, `<lr-help>`,
 * `<lr-lightbox>`, `<lr-locale-picker>`, `<lr-menu-item>`, `<lr-menubar-item>`,
 * `<lr-model-select>`, `<lr-popover>`, `<lr-select>`, `<lr-sheet>`, `<lr-time-input>`,
 * `<lr-time-zone-picker>`, `<lr-toast-item>`, `<lr-tooltip>`, `<lr-tour>`, `<lr-tree-select>`,
 * `<lr-unit-picker>`, `<lr-voice-picker>`; detail union of 25, e.g.
 * `LyraActionBarEventMap['lr-show']`.
 */
export type LyraShowEvent =
  | LyraActionBarEventMap['lr-show']
  | LyraAlertEventMap['lr-show']
  | LyraColorPickerEventMap['lr-show']
  | LyraComboboxEventMap['lr-show']
  | LyraCommandPaletteEventMap['lr-show']
  | LyraContextMenuEventMap['lr-show']
  | LyraDateInputEventMap['lr-show']
  | LyraDetailsEventMap['lr-show']
  | LyraDialogEventMap['lr-show']
  | LyraExportButtonEventMap['lr-show']
  | LyraHelpEventMap['lr-show']
  | LyraLightboxEventMap['lr-show']
  | LyraLocalePickerEventMap['lr-show']
  | LyraMenuItemEventMap['lr-show']
  | LyraMenubarItemEventMap['lr-show']
  | LyraModelSelectEventMap['lr-show']
  | LyraPopoverEventMap['lr-show']
  | LyraSelectEventMap['lr-show']
  | LyraSheetEventMap['lr-show']
  | LyraTimeInputEventMap['lr-show']
  | LyraToastItemEventMap['lr-show']
  | LyraTooltipEventMap['lr-show']
  | LyraTourEventMap['lr-show']
  | LyraTreeSelectEventMap['lr-show']
  | LyraVoicePickerEventMap['lr-show'];

/**
 * `lr-skip` — dispatched by `<lr-rubric-form>`; detail `LyraRubricFormEventMap['lr-skip']`.
 */
export type LyraSkipEvent = LyraRubricFormEventMap['lr-skip'];

/**
 * `lr-slice-change-request` — dispatched by `<lr-rag-eval-dashboard>`; detail
 * `LyraRagEvalDashboardEventMap['lr-slice-change-request']`.
 */
export type LyraSliceChangeRequestEvent = LyraRagEvalDashboardEventMap['lr-slice-change-request'];

/**
 * `lr-slide-change` — dispatched by 3 components: `<lr-carousel>`, `<lr-document-viewer>`,
 * `<lr-pptx-viewer>`; detail union of 3, e.g. `LyraCarouselEventMap['lr-slide-change']`.
 */
export type LyraSlideChangeEvent =
  | LyraCarouselEventMap['lr-slide-change']
  | LyraDocumentViewerEventMap['lr-slide-change']
  | LyraPptxViewerEventMap['lr-slide-change'];

/**
 * `lr-snap-change` — dispatched by `<lr-sheet>`; detail `LyraSheetEventMap['lr-snap-change']`.
 */
export type LyraSnapChangeEvent = LyraSheetEventMap['lr-snap-change'];

/**
 * `lr-sort` — dispatched by 5 components: `<lr-document-library>`, `<lr-eval-dataset>`,
 * `<lr-eval-result>`, `<lr-knowledge-base>`, `<lr-table>`; detail union of 5, e.g.
 * `LyraDocumentLibraryEventMap['lr-sort']`.
 */
export type LyraSortEvent =
  | LyraDocumentLibraryEventMap['lr-sort']
  | LyraEvalDatasetEventMap['lr-sort']
  | LyraEvalResultEventMap['lr-sort']
  | LyraKnowledgeBaseEventMap['lr-sort']
  | LyraTableEventMap['lr-sort'];

/**
 * `lr-sort-change` — dispatched by `<lr-data-grid>`; detail
 * `LyraDataGridEventMap['lr-sort-change']`.
 */
export type LyraSortChangeEvent = LyraDataGridEventMap['lr-sort-change'];

/**
 * `lr-sort-request` — dispatched by 5 components: `<lr-data-grid>`, `<lr-document-library>`,
 * `<lr-eval-result>`, `<lr-knowledge-base>`, `<lr-table>`; detail union of 5, e.g.
 * `LyraDataGridEventMap['lr-sort-request']`.
 */
export type LyraSortRequestEvent =
  | LyraDataGridEventMap['lr-sort-request']
  | LyraDocumentLibraryEventMap['lr-sort-request']
  | LyraEvalResultEventMap['lr-sort-request']
  | LyraKnowledgeBaseEventMap['lr-sort-request']
  | LyraTableEventMap['lr-sort-request'];

/**
 * `lr-source-category-select` — dispatched by 11 components: `<lr-bar-chart>`,
 * `<lr-bubble-chart>`, `<lr-chart>`, `<lr-doughnut-chart>`, `<lr-histogram>`, `<lr-line-chart>`,
 * `<lr-lite-chart>`, `<lr-pie-chart>`, `<lr-polar-area-chart>`, `<lr-radar-chart>`,
 * `<lr-scatter-chart>`; detail union of 2, e.g. `LyraChartEventMap['lr-source-category-select']`.
 */
export type LyraSourceCategorySelectEvent =
  | LyraChartEventMap['lr-source-category-select']
  | LyraLiteChartEventMap['lr-source-category-select'];

/**
 * `lr-source-create` — dispatched by 2 components: `<lr-knowledge-base-admin>`,
 * `<lr-knowledge-base>`; detail union of 2, e.g.
 * `LyraKnowledgeBaseAdminEventMap['lr-source-create']`.
 */
export type LyraSourceCreateEvent =
  | LyraKnowledgeBaseAdminEventMap['lr-source-create']
  | LyraKnowledgeBaseEventMap['lr-source-create'];

/**
 * `lr-source-delete` — dispatched by 2 components: `<lr-knowledge-base-admin>`,
 * `<lr-knowledge-base>`; detail union of 2, e.g.
 * `LyraKnowledgeBaseAdminEventMap['lr-source-delete']`.
 */
export type LyraSourceDeleteEvent =
  | LyraKnowledgeBaseAdminEventMap['lr-source-delete']
  | LyraKnowledgeBaseEventMap['lr-source-delete'];

/**
 * `lr-source-error` — dispatched by `<lr-combobox>`; detail
 * `LyraComboboxEventMap['lr-source-error']`.
 */
export type LyraSourceErrorEvent = LyraComboboxEventMap['lr-source-error'];

/**
 * `lr-source-page-change` — dispatched by `<lr-thread-list>`; detail
 * `LyraThreadListEventMap['lr-source-page-change']`.
 */
export type LyraSourcePageChangeEvent = LyraThreadListEventMap['lr-source-page-change'];

/**
 * `lr-source-page-change-request` — dispatched by `<lr-thread-list>`; detail
 * `LyraThreadListEventMap['lr-source-page-change-request']`.
 */
export type LyraSourcePageChangeRequestEvent = LyraThreadListEventMap['lr-source-page-change-request'];

/**
 * `lr-source-pause` — dispatched by 2 components: `<lr-knowledge-base-admin>`,
 * `<lr-knowledge-base>`; detail union of 2, e.g.
 * `LyraKnowledgeBaseAdminEventMap['lr-source-pause']`.
 */
export type LyraSourcePauseEvent =
  | LyraKnowledgeBaseAdminEventMap['lr-source-pause']
  | LyraKnowledgeBaseEventMap['lr-source-pause'];

/**
 * `lr-source-point-select` — dispatched by 11 components: `<lr-bar-chart>`, `<lr-bubble-chart>`,
 * `<lr-chart>`, `<lr-doughnut-chart>`, `<lr-histogram>`, `<lr-line-chart>`, `<lr-lite-chart>`,
 * `<lr-pie-chart>`, `<lr-polar-area-chart>`, `<lr-radar-chart>`, `<lr-scatter-chart>`; detail
 * union of 2, e.g. `LyraChartEventMap['lr-source-point-select']`.
 */
export type LyraSourcePointSelectEvent =
  | LyraChartEventMap['lr-source-point-select']
  | LyraLiteChartEventMap['lr-source-point-select'];

/**
 * `lr-source-selection-change` — dispatched by `<lr-tree>`; detail
 * `LyraTreeEventMap['lr-source-selection-change']`.
 */
export type LyraSourceSelectionChangeEvent = LyraTreeEventMap['lr-source-selection-change'];

/**
 * `lr-source-sync` — dispatched by 2 components: `<lr-knowledge-base-admin>`,
 * `<lr-knowledge-base>`; detail union of 2, e.g.
 * `LyraKnowledgeBaseAdminEventMap['lr-source-sync']`.
 */
export type LyraSourceSyncEvent =
  | LyraKnowledgeBaseAdminEventMap['lr-source-sync']
  | LyraKnowledgeBaseEventMap['lr-source-sync'];

/**
 * `lr-sources-change` — dispatched by `<lr-prompt-input>`; detail
 * `LyraPromptInputEventMap['lr-sources-change']`.
 */
export type LyraSourcesChangeEvent = LyraPromptInputEventMap['lr-sources-change'];

/**
 * `lr-span-select` — dispatched by 3 components: `<lr-agent-trace>`, `<lr-span-waterfall>`,
 * `<lr-trace-tree>`; detail union of 3, e.g. `LyraAgentTraceEventMap['lr-span-select']`.
 */
export type LyraSpanSelectEvent =
  | LyraAgentTraceEventMap['lr-span-select']
  | LyraSpanWaterfallEventMap['lr-span-select']
  | LyraTraceTreeEventMap['lr-span-select'];

/**
 * `lr-span-toggle` — dispatched by 2 components: `<lr-agent-trace>`, `<lr-trace-tree>`; detail
 * union of 2, e.g. `LyraAgentTraceEventMap['lr-span-toggle']`.
 */
export type LyraSpanToggleEvent =
  | LyraAgentTraceEventMap['lr-span-toggle']
  | LyraTraceTreeEventMap['lr-span-toggle'];

/**
 * `lr-span-visibility-change` — dispatched by `<lr-agent-trace>`; detail
 * `LyraAgentTraceEventMap['lr-span-visibility-change']`.
 */
export type LyraSpanVisibilityChangeEvent = LyraAgentTraceEventMap['lr-span-visibility-change'];

/**
 * `lr-spatial-bin-select` — dispatched by 11 components: `<lr-bar-chart>`, `<lr-bubble-chart>`,
 * `<lr-chart>`, `<lr-doughnut-chart>`, `<lr-embedding-explorer>`, `<lr-histogram>`,
 * `<lr-line-chart>`, `<lr-pie-chart>`, `<lr-polar-area-chart>`, `<lr-radar-chart>`,
 * `<lr-scatter-chart>`; detail union of 2, e.g. `LyraChartEventMap['lr-spatial-bin-select']`.
 */
export type LyraSpatialBinSelectEvent =
  | LyraChartEventMap['lr-spatial-bin-select']
  | LyraEmbeddingExplorerEventMap['lr-spatial-bin-select'];

/**
 * `lr-spatial-point-select` — dispatched by 10 components: `<lr-bar-chart>`, `<lr-bubble-chart>`,
 * `<lr-chart>`, `<lr-doughnut-chart>`, `<lr-histogram>`, `<lr-line-chart>`, `<lr-pie-chart>`,
 * `<lr-polar-area-chart>`, `<lr-radar-chart>`, `<lr-scatter-chart>`; detail
 * `LyraChartEventMap['lr-spatial-point-select']`.
 */
export type LyraSpatialPointSelectEvent = LyraChartEventMap['lr-spatial-point-select'];

/**
 * `lr-split-panel-stack-change` — dispatched by `<lr-split-panel>`; detail
 * `LyraSplitPanelEventMap['lr-split-panel-stack-change']`.
 */
export type LyraSplitPanelStackChangeEvent = LyraSplitPanelEventMap['lr-split-panel-stack-change'];

/**
 * `lr-stage-chunk-action` — dispatched by `<lr-retrieval-trace>`; detail
 * `LyraRetrievalTraceEventMap['lr-stage-chunk-action']`.
 */
export type LyraStageChunkActionEvent = LyraRetrievalTraceEventMap['lr-stage-chunk-action'];

/**
 * `lr-stage-select` — dispatched by `<lr-retrieval-trace>`; detail
 * `LyraRetrievalTraceEventMap['lr-stage-select']`.
 */
export type LyraStageSelectEvent = LyraRetrievalTraceEventMap['lr-stage-select'];

/**
 * `lr-stall` — dispatched by `<lr-stream-status>`; detail `LyraStreamStatusEventMap['lr-stall']`.
 */
export type LyraStallEvent = LyraStreamStatusEventMap['lr-stall'];

/**
 * `lr-start` — dispatched by `<lr-animation>`; detail `LyraAnimationEventMap['lr-start']`.
 */
export type LyraStartEvent = LyraAnimationEventMap['lr-start'];

/**
 * `lr-state-change` — dispatched by `<lr-barcode-scanner>`; detail
 * `LyraBarcodeScannerEventMap['lr-state-change']`.
 */
export type LyraStateChangeEvent = LyraBarcodeScannerEventMap['lr-state-change'];

/**
 * `lr-status-change` — dispatched by `<lr-tool-result-view>`; detail
 * `LyraToolResultViewEventMap['lr-status-change']`.
 */
export type LyraStatusChangeEvent = LyraToolResultViewEventMap['lr-status-change'];

/**
 * `lr-step-change` — dispatched by `<lr-stepper>`; detail `LyraStepperEventMap['lr-step-change']`.
 */
export type LyraStepChangeEvent = LyraStepperEventMap['lr-step-change'];

/**
 * `lr-step-hover` — dispatched by `<lr-waterfall-chart>`; detail
 * `LyraWaterfallChartEventMap['lr-step-hover']`.
 */
export type LyraStepHoverEvent = LyraWaterfallChartEventMap['lr-step-hover'];

/**
 * `lr-step-select` — dispatched by 2 components: `<lr-stepper>`, `<lr-waterfall-chart>`; detail
 * union of 2, e.g. `LyraStepperEventMap['lr-step-select']`.
 */
export type LyraStepSelectEvent =
  | LyraStepperEventMap['lr-step-select']
  | LyraWaterfallChartEventMap['lr-step-select'];

/**
 * `lr-stepper-orientation-change` — dispatched by `<lr-stepper>`; detail
 * `LyraStepperEventMap['lr-stepper-orientation-change']`.
 */
export type LyraStepperOrientationChangeEvent = LyraStepperEventMap['lr-stepper-orientation-change'];

/**
 * `lr-stop` — dispatched by 5 components: `<lr-agent-workspace>`, `<lr-browser-frame>`,
 * `<lr-chat-composer>`, `<lr-generation-metrics>`, `<lr-prompt-input>`; detail union of 5, e.g.
 * `LyraAgentWorkspaceEventMap['lr-stop']`.
 */
export type LyraStopEvent =
  | LyraAgentWorkspaceEventMap['lr-stop']
  | LyraBrowserFrameEventMap['lr-stop']
  | LyraChatComposerEventMap['lr-stop']
  | LyraGenerationMetricsEventMap['lr-stop']
  | LyraPromptInputEventMap['lr-stop'];

/**
 * `lr-style-change` — dispatched by `LyraStyleEventMap`; detail
 * `LyraStyleEventMap['lr-style-change']`.
 */
export type LyraStyleChangeEvent = LyraStyleEventMap['lr-style-change'];

/**
 * `lr-style-error` — dispatched by `<lr-style-panel>`; detail
 * `LyraStylePanelEventMap['lr-style-error']`.
 */
export type LyraStyleErrorEvent = LyraStylePanelEventMap['lr-style-error'];

/**
 * `lr-style-error-clear` — dispatched by `<lr-style-panel>`; detail
 * `LyraStylePanelEventMap['lr-style-error-clear']`.
 */
export type LyraStyleErrorClearEvent = LyraStylePanelEventMap['lr-style-error-clear'];

/**
 * `lr-style-fallback` — dispatched by `LyraStyleEventMap`; detail
 * `LyraStyleEventMap['lr-style-fallback']`.
 */
export type LyraStyleFallbackEvent = LyraStyleEventMap['lr-style-fallback'];

/**
 * `lr-submit` — dispatched by 5 components: `<lr-agent-workspace>`, `<lr-chat-composer>`,
 * `<lr-editable>`, `<lr-prompt-input>`, `<lr-rubric-form>`; detail union of 5, e.g.
 * `LyraAgentWorkspaceEventMap['lr-submit']`.
 */
export type LyraSubmitEvent =
  | LyraAgentWorkspaceEventMap['lr-submit']
  | LyraChatComposerEventMap['lr-submit']
  | LyraEditableEventMap['lr-submit']
  | LyraPromptInputEventMap['lr-submit']
  | LyraRubricFormEventMap['lr-submit'];

/**
 * `lr-suggestion-select` — dispatched by `<lr-suggestion-chips>`; detail
 * `LyraSuggestionChipsEventMap['lr-suggestion-select']`.
 */
export type LyraSuggestionSelectEvent = LyraSuggestionChipsEventMap['lr-suggestion-select'];

/**
 * `lr-tab-change` — dispatched by `<lr-knowledge-base-admin>`; detail
 * `LyraKnowledgeBaseAdminEventMap['lr-tab-change']`.
 */
export type LyraTabChangeEvent = LyraKnowledgeBaseAdminEventMap['lr-tab-change'];

/**
 * `lr-tab-group-select-request` — dispatched by `<lr-tab-group>`; detail
 * `LyraTabGroupEventMap['lr-tab-group-select-request']`.
 */
export type LyraTabGroupSelectRequestEvent = LyraTabGroupEventMap['lr-tab-group-select-request'];

/**
 * `lr-tab-hide` — dispatched by 2 components: `<lr-entity-dossier>`, `<lr-tab-group>`; detail
 * union of 2, e.g. `LyraEntityDossierEventMap['lr-tab-hide']`.
 */
export type LyraTabHideEvent =
  | LyraEntityDossierEventMap['lr-tab-hide']
  | LyraTabGroupEventMap['lr-tab-hide'];

/**
 * `lr-tab-show` — dispatched by 2 components: `<lr-entity-dossier>`, `<lr-tab-group>`; detail
 * union of 2, e.g. `LyraEntityDossierEventMap['lr-tab-show']`.
 */
export type LyraTabShowEvent =
  | LyraEntityDossierEventMap['lr-tab-show']
  | LyraTabGroupEventMap['lr-tab-show'];

/**
 * `lr-table-resize` — dispatched by `<lr-gantt>`; detail `LyraGanttEventMap['lr-table-resize']`.
 */
export type LyraTableResizeEvent = LyraGanttEventMap['lr-table-resize'];

/**
 * `lr-take-over` — dispatched by `<lr-browser-frame>`; detail
 * `LyraBrowserFrameEventMap['lr-take-over']`.
 */
export type LyraTakeOverEvent = LyraBrowserFrameEventMap['lr-take-over'];

/**
 * `lr-task-move-request` — dispatched by `<lr-gantt>`; detail
 * `LyraGanttEventMap['lr-task-move-request']`.
 */
export type LyraTaskMoveRequestEvent = LyraGanttEventMap['lr-task-move-request'];

/**
 * `lr-task-progress-request` — dispatched by `<lr-gantt>`; detail
 * `LyraGanttEventMap['lr-task-progress-request']`.
 */
export type LyraTaskProgressRequestEvent = LyraGanttEventMap['lr-task-progress-request'];

/**
 * `lr-task-resize-request` — dispatched by `<lr-gantt>`; detail
 * `LyraGanttEventMap['lr-task-resize-request']`.
 */
export type LyraTaskResizeRequestEvent = LyraGanttEventMap['lr-task-resize-request'];

/**
 * `lr-task-select` — dispatched by `<lr-gantt>`; detail `LyraGanttEventMap['lr-task-select']`.
 */
export type LyraTaskSelectEvent = LyraGanttEventMap['lr-task-select'];

/**
 * `lr-task-toggle` — dispatched by `<lr-gantt>`; detail `LyraGanttEventMap['lr-task-toggle']`.
 */
export type LyraTaskToggleEvent = LyraGanttEventMap['lr-task-toggle'];

/**
 * `lr-test-select` — dispatched by `<lr-test-results>`; detail
 * `LyraTestResultsEventMap['lr-test-select']`.
 */
export type LyraTestSelectEvent = LyraTestResultsEventMap['lr-test-select'];

/**
 * `lr-text-select` — dispatched by 18 components: `<lr-archive-viewer>`, `<lr-calendar-viewer>`,
 * `<lr-code-block-core>`, `<lr-code-block>`, `<lr-contact-viewer>`, `<lr-document-viewer>`,
 * `<lr-docx-viewer>`, `<lr-ebook-viewer>`, `<lr-email-viewer>`, `<lr-geojson-viewer>`,
 * `<lr-html-viewer>`, `<lr-include>`, `<lr-markdown-core>`, `<lr-markdown>`, `<lr-message-parts>`,
 * `<lr-pdf-viewer>`, `<lr-pptx-viewer>`, `<lr-terminal>`; detail union of 11, e.g.
 * `LyraAnchorTargetEventMap['lr-text-select']`.
 */
export type LyraTextSelectEvent =
  | LyraAnchorTargetEventMap['lr-text-select']
  | LyraCalendarViewerEventMap['lr-text-select']
  | LyraCodeBlockBaseEventMap['lr-text-select']
  | LyraContactViewerEventMap['lr-text-select']
  | LyraDocumentViewerEventMap['lr-text-select']
  | LyraEmailViewerEventMap['lr-text-select']
  | LyraGeoJsonViewerEventMap['lr-text-select']
  | LyraHtmlViewerEventMap['lr-text-select']
  | LyraIncludeEventMap['lr-text-select']
  | LyraPptxViewerEventMap['lr-text-select']
  | LyraTerminalEventMap['lr-text-select'];

/**
 * `lr-thread-archive` — dispatched by `<lr-thread-list>`; detail
 * `LyraThreadListEventMap['lr-thread-archive']`.
 */
export type LyraThreadArchiveEvent = LyraThreadListEventMap['lr-thread-archive'];

/**
 * `lr-thread-delete` — dispatched by `<lr-thread-list>`; detail
 * `LyraThreadListEventMap['lr-thread-delete']`.
 */
export type LyraThreadDeleteEvent = LyraThreadListEventMap['lr-thread-delete'];

/**
 * `lr-thread-drag-end` — dispatched by `<lr-thread-list>`; detail
 * `LyraThreadListEventMap['lr-thread-drag-end']`.
 */
export type LyraThreadDragEndEvent = LyraThreadListEventMap['lr-thread-drag-end'];

/**
 * `lr-thread-drag-start` — dispatched by `<lr-thread-list>`; detail
 * `LyraThreadListEventMap['lr-thread-drag-start']`.
 */
export type LyraThreadDragStartEvent = LyraThreadListEventMap['lr-thread-drag-start'];

/**
 * `lr-thread-pin` — dispatched by `<lr-thread-list>`; detail
 * `LyraThreadListEventMap['lr-thread-pin']`.
 */
export type LyraThreadPinEvent = LyraThreadListEventMap['lr-thread-pin'];

/**
 * `lr-thread-rename` — dispatched by `<lr-thread-list>`; detail
 * `LyraThreadListEventMap['lr-thread-rename']`.
 */
export type LyraThreadRenameEvent = LyraThreadListEventMap['lr-thread-rename'];

/**
 * `lr-thread-resolve` — dispatched by `<lr-comment-thread>`; detail
 * `LyraCommentThreadEventMap['lr-thread-resolve']`.
 */
export type LyraThreadResolveEvent = LyraCommentThreadEventMap['lr-thread-resolve'];

/**
 * `lr-thread-resolve-request` — dispatched by `<lr-comment-thread>`; detail
 * `LyraCommentThreadEventMap['lr-thread-resolve-request']`.
 */
export type LyraThreadResolveRequestEvent = LyraCommentThreadEventMap['lr-thread-resolve-request'];

/**
 * `lr-time-change` — dispatched by 3 components: `<lr-audio-player>`, `<lr-audio-waveform>`,
 * `<lr-av-player>`; detail union of 3, e.g. `LyraAudioPlayerEventMap['lr-time-change']`.
 */
export type LyraTimeChangeEvent =
  | LyraAudioPlayerEventMap['lr-time-change']
  | LyraAudioWaveformEventMap['lr-time-change']
  | LyraAvPlayerEventMap['lr-time-change'];

/**
 * `lr-toast-overflow` — dispatched by `<lr-toast>`; detail
 * `LyraToastEventMap['lr-toast-overflow']`.
 */
export type LyraToastOverflowEvent = LyraToastEventMap['lr-toast-overflow'];

/**
 * `lr-toggle` — dispatched by 24 components: `<lr-activity-feed>`, `<lr-app-rail-group>`,
 * `<lr-app-rail-item>`, `<lr-app-rail>`, `<lr-chat-message>`, `<lr-chunk-inspector>`,
 * `<lr-code-block-core>`, `<lr-code-block>`, `<lr-commit-card>`, `<lr-details>`,
 * `<lr-dock-panel>`, `<lr-message-parts>`, `<lr-multi-split>`, `<lr-navigation-menu-item>`,
 * `<lr-navigation-menu>`, `<lr-org-chart>`, `<lr-source-card>`, `<lr-source-list>`,
 * `<lr-task-list>`, `<lr-test-results>`, `<lr-thinking-panel>`, `<lr-todo-list>`,
 * `<lr-tool-call-block>`, `<lr-widget>`; detail union of 23, e.g.
 * `LyraActivityFeedEventMap['lr-toggle']`.
 */
export type LyraToggleEvent =
  | LyraActivityFeedEventMap['lr-toggle']
  | LyraAppRailEventMap['lr-toggle']
  | LyraAppRailGroupEventMap['lr-toggle']
  | LyraAppRailItemEventMap['lr-toggle']
  | LyraChatMessageEventMap['lr-toggle']
  | LyraChunkInspectorEventMap['lr-toggle']
  | LyraCodeBlockBaseEventMap['lr-toggle']
  | LyraCommitCardEventMap['lr-toggle']
  | LyraDetailsEventMap['lr-toggle']
  | LyraDockPanelEventMap['lr-toggle']
  | LyraMessagePartsEventMap['lr-toggle']
  | LyraMultiSplitEventMap['lr-toggle']
  | LyraNavigationMenuEventMap['lr-toggle']
  | LyraNavigationMenuItemEventMap['lr-toggle']
  | LyraOrgChartEventMap['lr-toggle']
  | LyraSourceCardEventMap['lr-toggle']
  | LyraSourceListEventMap['lr-toggle']
  | LyraTaskListEventMap['lr-toggle']
  | LyraTestResultsEventMap['lr-toggle']
  | LyraThinkingPanelEventMap['lr-toggle']
  | LyraTodoListEventMap['lr-toggle']
  | LyraToolCallBlockEventMap['lr-toggle']
  | LyraWidgetEventMap['lr-toggle'];

/**
 * `lr-toggle-request` — dispatched by 19 components: `<lr-accordion>`, `<lr-activity-feed>`,
 * `<lr-app-rail-group>`, `<lr-app-rail-item>`, `<lr-app-rail>`, `<lr-chat-message>`,
 * `<lr-code-block-core>`, `<lr-code-block>`, `<lr-commit-card>`, `<lr-dock-panel>`,
 * `<lr-eval-run>`, `<lr-message-parts>`, `<lr-multi-split>`, `<lr-navigation-menu>`,
 * `<lr-task-list>`, `<lr-test-results>`, `<lr-thinking-panel>`, `<lr-tool-call-block>`,
 * `<lr-widget>`; detail union of 18, e.g. `LyraAccordionEventMap['lr-toggle-request']`.
 */
export type LyraToggleRequestEvent =
  | LyraAccordionEventMap['lr-toggle-request']
  | LyraActivityFeedEventMap['lr-toggle-request']
  | LyraAppRailEventMap['lr-toggle-request']
  | LyraAppRailGroupEventMap['lr-toggle-request']
  | LyraAppRailItemEventMap['lr-toggle-request']
  | LyraChatMessageEventMap['lr-toggle-request']
  | LyraCodeBlockBaseEventMap['lr-toggle-request']
  | LyraCommitCardEventMap['lr-toggle-request']
  | LyraDockPanelEventMap['lr-toggle-request']
  | LyraEvalRunEventMap['lr-toggle-request']
  | LyraMessagePartsEventMap['lr-toggle-request']
  | LyraMultiSplitEventMap['lr-toggle-request']
  | LyraNavigationMenuEventMap['lr-toggle-request']
  | LyraTaskListEventMap['lr-toggle-request']
  | LyraTestResultsEventMap['lr-toggle-request']
  | LyraThinkingPanelEventMap['lr-toggle-request']
  | LyraToolCallBlockEventMap['lr-toggle-request']
  | LyraWidgetEventMap['lr-toggle-request'];

/**
 * `lr-token-add-request` — dispatched by `<lr-token-input>`; detail
 * `LyraTokenInputEventMap['lr-token-add-request']`.
 */
export type LyraTokenAddRequestEvent = LyraTokenInputEventMap['lr-token-add-request'];

/**
 * `lr-token-edit-request` — dispatched by `<lr-token-input>`; detail
 * `LyraTokenInputEventMap['lr-token-edit-request']`.
 */
export type LyraTokenEditRequestEvent = LyraTokenInputEventMap['lr-token-edit-request'];

/**
 * `lr-token-remove-request` — dispatched by `<lr-token-input>`; detail
 * `LyraTokenInputEventMap['lr-token-remove-request']`.
 */
export type LyraTokenRemoveRequestEvent = LyraTokenInputEventMap['lr-token-remove-request'];

/**
 * `lr-tool-activate` — dispatched by `<lr-tool-timeline>`; detail
 * `LyraToolTimelineEventMap['lr-tool-activate']`.
 */
export type LyraToolActivateEvent = LyraToolTimelineEventMap['lr-tool-activate'];

/**
 * `lr-tool-call-chip-select` — dispatched by 2 components: `<lr-message-parts>`,
 * `<lr-tool-call-chip>`; detail `LyraToolCallChipEventMap['lr-tool-call-chip-select']`.
 */
export type LyraToolCallChipSelectEvent = LyraToolCallChipEventMap['lr-tool-call-chip-select'];

/**
 * `lr-tool-render-error` — dispatched by `<lr-tool-timeline>`; detail
 * `LyraToolTimelineEventMap['lr-tool-render-error']`.
 */
export type LyraToolRenderErrorEvent = LyraToolTimelineEventMap['lr-tool-render-error'];

/**
 * `lr-toolbar-actions-change` — dispatched by 5 components: `<lr-branch-picker>`,
 * `<lr-context-inspector>`, `<lr-copy-button>`, `<lr-message-feedback>`, `<lr-toggle>`; detail
 * union of 4, e.g. `LyraBranchPickerEventMap['lr-toolbar-actions-change']`.
 */
export type LyraToolbarActionsChangeEvent =
  | LyraBranchPickerEventMap['lr-toolbar-actions-change']
  | LyraCopyButtonEventMap['lr-toolbar-actions-change']
  | LyraMessageFeedbackEventMap['lr-toolbar-actions-change']
  | LyraToggleEventMap['lr-toolbar-actions-change'];

/**
 * `lr-topic-select` — dispatched by `<lr-mind-map>`; detail
 * `LyraMindMapEventMap['lr-topic-select']`.
 */
export type LyraTopicSelectEvent = LyraMindMapEventMap['lr-topic-select'];

/**
 * `lr-topic-toggle` — dispatched by `<lr-mind-map>`; detail
 * `LyraMindMapEventMap['lr-topic-toggle']`.
 */
export type LyraTopicToggleEvent = LyraMindMapEventMap['lr-topic-toggle'];

/**
 * `lr-tour-end` — dispatched by `<lr-tour>`; detail `LyraTourEventMap['lr-tour-end']`.
 */
export type LyraTourEndEvent = LyraTourEventMap['lr-tour-end'];

/**
 * `lr-tour-start` — dispatched by `<lr-tour>`; detail `LyraTourEventMap['lr-tour-start']`.
 */
export type LyraTourStartEvent = LyraTourEventMap['lr-tour-start'];

/**
 * `lr-tour-step-activate` — dispatched by `<lr-tour>`; detail
 * `LyraTourEventMap['lr-tour-step-activate']`.
 */
export type LyraTourStepActivateEvent = LyraTourEventMap['lr-tour-step-activate'];

/**
 * `lr-tour-step-change-request` — dispatched by `<lr-tour>`; detail
 * `LyraTourEventMap['lr-tour-step-change-request']`.
 */
export type LyraTourStepChangeRequestEvent = LyraTourEventMap['lr-tour-step-change-request'];

/**
 * `lr-tour-target-missing` — dispatched by `<lr-tour>`; detail
 * `LyraTourEventMap['lr-tour-target-missing']`.
 */
export type LyraTourTargetMissingEvent = LyraTourEventMap['lr-tour-target-missing'];

/**
 * `lr-track-change` — dispatched by `<lr-audio-player>`; detail
 * `LyraAudioPlayerEventMap['lr-track-change']`.
 */
export type LyraTrackChangeEvent = LyraAudioPlayerEventMap['lr-track-change'];

/**
 * `lr-transfer` — dispatched by `<lr-transfer-list>`; detail
 * `LyraTransferListEventMap['lr-transfer']`.
 */
export type LyraTransferEvent = LyraTransferListEventMap['lr-transfer'];

/**
 * `lr-transfer-action` — dispatched by `<lr-transfer-manager>`; detail
 * `LyraTransferManagerEventMap['lr-transfer-action']`.
 */
export type LyraTransferActionEvent = LyraTransferManagerEventMap['lr-transfer-action'];

/**
 * `lr-transfer-cancel` — dispatched by `<lr-transfer-manager>`; detail
 * `LyraTransferManagerEventMap['lr-transfer-cancel']`.
 */
export type LyraTransferCancelEvent = LyraTransferManagerEventMap['lr-transfer-cancel'];

/**
 * `lr-transfer-clear` — dispatched by `<lr-transfer-manager>`; detail
 * `LyraTransferManagerEventMap['lr-transfer-clear']`.
 */
export type LyraTransferClearEvent = LyraTransferManagerEventMap['lr-transfer-clear'];

/**
 * `lr-transfer-pause` — dispatched by `<lr-transfer-manager>`; detail
 * `LyraTransferManagerEventMap['lr-transfer-pause']`.
 */
export type LyraTransferPauseEvent = LyraTransferManagerEventMap['lr-transfer-pause'];

/**
 * `lr-transfer-resume` — dispatched by `<lr-transfer-manager>`; detail
 * `LyraTransferManagerEventMap['lr-transfer-resume']`.
 */
export type LyraTransferResumeEvent = LyraTransferManagerEventMap['lr-transfer-resume'];

/**
 * `lr-transfer-retry` — dispatched by `<lr-transfer-manager>`; detail
 * `LyraTransferManagerEventMap['lr-transfer-retry']`.
 */
export type LyraTransferRetryEvent = LyraTransferManagerEventMap['lr-transfer-retry'];

/**
 * `lr-trim-change` — dispatched by `<lr-audio-waveform>`; detail
 * `LyraAudioWaveformEventMap['lr-trim-change']`.
 */
export type LyraTrimChangeEvent = LyraAudioWaveformEventMap['lr-trim-change'];

/**
 * `lr-trim-input` — dispatched by `<lr-audio-waveform>`; detail
 * `LyraAudioWaveformEventMap['lr-trim-input']`.
 */
export type LyraTrimInputEvent = LyraAudioWaveformEventMap['lr-trim-input'];

/**
 * `lr-turn-select` — dispatched by `<lr-transcript-minimap>`; detail
 * `LyraTranscriptMinimapEventMap['lr-turn-select']`.
 */
export type LyraTurnSelectEvent = LyraTranscriptMinimapEventMap['lr-turn-select'];

/**
 * `lr-validity-change` — dispatched by 5 components: `<lr-agent-question>`, `<lr-filter-bar>`,
 * `<lr-graph-query-builder>`, `<lr-rubric-form>`, `<lr-tool-param-form>`; detail union of 5, e.g.
 * `LyraAgentQuestionEventMap['lr-validity-change']`.
 */
export type LyraValidityChangeEvent =
  | LyraAgentQuestionEventMap['lr-validity-change']
  | LyraFilterBarEventMap['lr-validity-change']
  | LyraGraphQueryBuilderEventMap['lr-validity-change']
  | LyraRubricFormEventMap['lr-validity-change']
  | LyraToolParamFormEventMap['lr-validity-change'];

/**
 * `lr-version-change` — dispatched by `<lr-artifact-panel>`; detail
 * `LyraArtifactPanelEventMap['lr-version-change']`.
 */
export type LyraVersionChangeEvent = LyraArtifactPanelEventMap['lr-version-change'];

/**
 * `lr-version-select` — dispatched by `<lr-prompt-studio>`; detail
 * `LyraPromptStudioEventMap['lr-version-select']`.
 */
export type LyraVersionSelectEvent = LyraPromptStudioEventMap['lr-version-select'];

/**
 * `lr-video-change` — dispatched by `<lr-video-playlist>`; detail
 * `LyraVideoPlaylistEventMap['lr-video-change']`.
 */
export type LyraVideoChangeEvent = LyraVideoPlaylistEventMap['lr-video-change'];

/**
 * `lr-view-change` — dispatched by `<lr-date-picker>`; detail
 * `LyraDatePickerEventMap['lr-view-change']`.
 */
export type LyraViewChangeEvent = LyraDatePickerEventMap['lr-view-change'];

/**
 * `lr-viewer-diagnostic` — dispatched by 8 components: `<lr-csv-viewer>`, `<lr-dataset-viewer>`,
 * `<lr-document-viewer>`, `<lr-docx-viewer>`, `<lr-geojson-viewer>`, `<lr-notebook-viewer>`,
 * `<lr-pdf-viewer>`, `<lr-pptx-viewer>`; detail union of 8, e.g.
 * `LyraCsvViewerEventMap['lr-viewer-diagnostic']`.
 */
export type LyraViewerDiagnosticEvent =
  | LyraCsvViewerEventMap['lr-viewer-diagnostic']
  | LyraDatasetViewerEventMap['lr-viewer-diagnostic']
  | LyraDocumentViewerEventMap['lr-viewer-diagnostic']
  | LyraDocxViewerEventMap['lr-viewer-diagnostic']
  | LyraGeoJsonViewerEventMap['lr-viewer-diagnostic']
  | LyraNotebookViewerEventMap['lr-viewer-diagnostic']
  | LyraPdfViewerEventMap['lr-viewer-diagnostic']
  | LyraPptxViewerEventMap['lr-viewer-diagnostic'];

/**
 * `lr-viewport-change` — dispatched by 3 components: `<lr-flow-canvas>`, `<lr-graph>`,
 * `<lr-knowledge-graph-explorer>`; detail union of 3, e.g.
 * `LyraFlowCanvasEventMap['lr-viewport-change']`.
 */
export type LyraViewportChangeEvent =
  | LyraFlowCanvasEventMap['lr-viewport-change']
  | LyraGraphEventMap['lr-viewport-change']
  | LyraKnowledgeGraphExplorerEventMap['lr-viewport-change'];

/**
 * `lr-virtual-scroll` — dispatched by `<lr-virtual-list>`; detail
 * `LyraVirtualListEventMap['lr-virtual-scroll']`.
 */
export type LyraVirtualScrollEvent = LyraVirtualListEventMap['lr-virtual-scroll'];

/**
 * `lr-visibility-change` — dispatched by `<lr-graph-legend>`; detail
 * `LyraGraphLegendEventMap['lr-visibility-change']`.
 */
export type LyraVisibilityChangeEvent = LyraGraphLegendEventMap['lr-visibility-change'];

/**
 * `lr-visibility-change-request` — dispatched by `<lr-graph-legend>`; detail
 * `LyraGraphLegendEventMap['lr-visibility-change-request']`.
 */
export type LyraVisibilityChangeRequestEvent = LyraGraphLegendEventMap['lr-visibility-change-request'];

/**
 * `lr-visible-range-change` — dispatched by `<lr-virtual-list>`; detail
 * `LyraVirtualListEventMap['lr-visible-range-change']`.
 */
export type LyraVisibleRangeChangeEvent = LyraVirtualListEventMap['lr-visible-range-change'];

/**
 * `lr-voice-change` — dispatched by `<lr-prompt-input>`; detail
 * `LyraPromptInputEventMap['lr-voice-change']`.
 */
export type LyraVoiceChangeEvent = LyraPromptInputEventMap['lr-voice-change'];

/**
 * `lr-vote-change` — dispatched by `<lr-compare-panel>`; detail
 * `LyraComparePanelEventMap['lr-vote-change']`.
 */
export type LyraVoteChangeEvent = LyraComparePanelEventMap['lr-vote-change'];

/**
 * `lr-vote-request` — dispatched by `<lr-compare-panel>`; detail
 * `LyraComparePanelEventMap['lr-vote-request']`.
 */
export type LyraVoteRequestEvent = LyraComparePanelEventMap['lr-vote-request'];

/**
 * `lr-week-select` — dispatched by `<lr-calendar>`; detail
 * `LyraCalendarEventMap['lr-week-select']`.
 */
export type LyraWeekSelectEvent = LyraCalendarEventMap['lr-week-select'];

/**
 * `lr-widget-action` — dispatched by 2 components: `<lr-message-parts>`, `<lr-widget-renderer>`;
 * detail `LyraWidgetRendererEventMap['lr-widget-action']`.
 */
export type LyraWidgetActionEvent = LyraWidgetRendererEventMap['lr-widget-action'];

/**
 * `lr-widget-state-change` — dispatched by 2 components: `<lr-message-parts>`,
 * `<lr-widget-renderer>`; detail `LyraWidgetRendererEventMap['lr-widget-state-change']`.
 */
export type LyraWidgetStateChangeEvent = LyraWidgetRendererEventMap['lr-widget-state-change'];

/**
 * `lr-widget-view-change` — dispatched by `<lr-widget>`; detail
 * `LyraWidgetEventMap['lr-widget-view-change']`.
 */
export type LyraWidgetViewChangeEvent = LyraWidgetEventMap['lr-widget-view-change'];

/**
 * `lr-widget-view-change-request` — dispatched by `<lr-widget>`; detail
 * `LyraWidgetEventMap['lr-widget-view-change-request']`.
 */
export type LyraWidgetViewChangeRequestEvent = LyraWidgetEventMap['lr-widget-view-change-request'];

/**
 * `lr-word-activate` — dispatched by `<lr-word-cloud>`; detail
 * `LyraWordCloudEventMap['lr-word-activate']`.
 */
export type LyraWordActivateEvent = LyraWordCloudEventMap['lr-word-activate'];

/**
 * `lr-year-change` — dispatched by `<lr-calendar>`; detail
 * `LyraCalendarEventMap['lr-year-change']`.
 */
export type LyraYearChangeEvent = LyraCalendarEventMap['lr-year-change'];

/**
 * `lr-zoom` — dispatched by 11 components: `<lr-bar-chart>`, `<lr-bubble-chart>`, `<lr-chart>`,
 * `<lr-doughnut-chart>`, `<lr-histogram>`, `<lr-line-chart>`, `<lr-lite-chart>`, `<lr-pie-chart>`,
 * `<lr-polar-area-chart>`, `<lr-radar-chart>`, `<lr-scatter-chart>`; detail union of 2, e.g.
 * `LyraChartEventMap['lr-zoom']`.
 */
export type LyraZoomEvent =
  | LyraChartEventMap['lr-zoom']
  | LyraLiteChartEventMap['lr-zoom'];

/**
 * `lr-zoom-change` — dispatched by 8 components: `<lr-diagram-viewer>`, `<lr-document-viewer>`,
 * `<lr-image-viewer>`, `<lr-lightbox>`, `<lr-org-chart>`, `<lr-pan-zoom>`, `<lr-pdf-viewer>`,
 * `<lr-zoomable-frame>`; detail union of 8, e.g. `LyraDiagramViewerEventMap['lr-zoom-change']`.
 */
export type LyraZoomChangeEvent =
  | LyraDiagramViewerEventMap['lr-zoom-change']
  | LyraDocumentViewerEventMap['lr-zoom-change']
  | LyraImageViewerEventMap['lr-zoom-change']
  | LyraLightboxEventMap['lr-zoom-change']
  | LyraOrgChartEventMap['lr-zoom-change']
  | LyraPanZoomEventMap['lr-zoom-change']
  | LyraPdfViewerEventMap['lr-zoom-change']
  | LyraZoomableFrameEventMap['lr-zoom-change'];

/**
 * `lr-zoom-request` — dispatched by `<lr-lite-chart>`; detail
 * `LyraLiteChartEventMap['lr-zoom-request']`.
 */
export type LyraZoomRequestEvent = LyraLiteChartEventMap['lr-zoom-request'];

/**
 * Every `lr-*` event this library dispatches, keyed by event name. Mixed into the global event
 * maps below; also exported so an application can write its own typed helper — e.g. `function on<K
 * extends keyof LyraGlobalEventMap>(target: EventTarget, type: K, listener: (event:
 * LyraGlobalEventMap[K]) => void)`.
 *
 * Component events bubble and are `composed: true`, so they reach ancestors, `document`, and
 * `window` — but a listener attached there has no element type to key off and would otherwise
 * receive a bare `Event`. Augmenting `GlobalEventHandlersEventMap` types all of those in one
 * place.
 *
 * The per-component `Lyra*EventMap` interfaces stay the precise source of truth, and are
 * referenced by indexed access here rather than copied. A lyra element reference resolves its own
 * map first (`LyraElement` overrides `addEventListener`), so
 * `tabGroup.addEventListener('lr-tab-show', …)` is typed by `LyraTabGroupEventMap` and is
 * unaffected by anything here. This global map is the fallback for a delegating ancestor,
 * `document`/`window`, or an untyped `HTMLElement` handle — and because one event name can be
 * dispatched by several components with different details, each entry is the *union* of those
 * components' own entries.
 *
 * Native-named events some form controls re-emit (`beforeinput`, `blur`, `change`, `ended`,
 * `error`, `focus`, `input`, `load`, `loadedmetadata`, `pause`, `play`, `request`, `timeupdate`,
 * `volumechange`) are intentionally absent: they already exist in the DOM's own event maps with
 * their standard types, and redeclaring them globally would either conflict or widen a built-in.
 * Those stay typed per component through the component's own event map.
 */
export interface LyraGlobalEventMap {
  'lr-action': LyraActionEvent;
  'lr-activate': LyraActivateEvent;
  'lr-add': LyraAddEvent;
  'lr-add-condition': LyraAddConditionEvent;
  'lr-after-collapse': LyraAfterCollapseEvent;
  'lr-after-expand': LyraAfterExpandEvent;
  'lr-after-hide': LyraAfterHideEvent;
  'lr-after-show': LyraAfterShowEvent;
  'lr-anchor-result': LyraAnchorResultEvent;
  'lr-annotatable-change': LyraAnnotatableChangeEvent;
  'lr-annotation-activate': LyraAnnotationActivateEvent;
  'lr-annotation-change': LyraAnnotationChangeEvent;
  'lr-annotation-create': LyraAnnotationCreateEvent;
  'lr-annotation-create-request': LyraAnnotationCreateRequestEvent;
  'lr-annotation-delete-request': LyraAnnotationDeleteRequestEvent;
  'lr-annotation-update-request': LyraAnnotationUpdateRequestEvent;
  'lr-approval-close': LyraApprovalCloseEvent;
  'lr-approval-decision-request': LyraApprovalDecisionRequestEvent;
  'lr-approval-open': LyraApprovalOpenEvent;
  'lr-approval-select': LyraApprovalSelectEvent;
  'lr-approve-request': LyraApproveRequestEvent;
  'lr-artifact-view-change': LyraArtifactViewChangeEvent;
  'lr-artifact-view-change-request': LyraArtifactViewChangeRequestEvent;
  'lr-attachment-open': LyraAttachmentOpenEvent;
  'lr-attachment-preview-request': LyraAttachmentPreviewRequestEvent;
  'lr-attachment-remove': LyraAttachmentRemoveEvent;
  'lr-attachment-retry': LyraAttachmentRetryEvent;
  'lr-attachments-add': LyraAttachmentsAddEvent;
  'lr-audio-request': LyraAudioRequestEvent;
  'lr-autoload-error': LyraAutoloadErrorEvent;
  'lr-autoload-loaded': LyraAutoloadLoadedEvent;
  'lr-autoload-preload': LyraAutoloadPreloadEvent;
  'lr-autoload-traversal-error': LyraAutoloadTraversalErrorEvent;
  'lr-before-page-change': LyraBeforePageChangeEvent;
  'lr-before-page-size-change': LyraBeforePageSizeChangeEvent;
  'lr-before-step-change': LyraBeforeStepChangeEvent;
  'lr-branch-change': LyraBranchChangeEvent;
  'lr-bulk-toggle': LyraBulkToggleEvent;
  'lr-calendar-geometry-change': LyraCalendarGeometryChangeEvent;
  'lr-camera-change': LyraCameraChangeEvent;
  'lr-camera-request': LyraCameraRequestEvent;
  'lr-cancel': LyraCancelEvent;
  'lr-card-activate': LyraCardActivateEvent;
  'lr-card-move': LyraCardMoveEvent;
  'lr-card-move-request': LyraCardMoveRequestEvent;
  'lr-category-activate': LyraCategoryActivateEvent;
  'lr-cell-activate': LyraCellActivateEvent;
  'lr-cell-click': LyraCellClickEvent;
  'lr-cell-contextmenu': LyraCellContextmenuEvent;
  'lr-cell-edit': LyraCellEditEvent;
  'lr-cell-edit-invalid': LyraCellEditInvalidEvent;
  'lr-cell-edit-request': LyraCellEditRequestEvent;
  'lr-cell-input': LyraCellInputEvent;
  'lr-cell-move': LyraCellMoveEvent;
  'lr-cell-range-change': LyraCellRangeChangeEvent;
  'lr-cell-resize': LyraCellResizeEvent;
  'lr-change': LyraChangeEvent;
  'lr-change-decision-request': LyraChangeDecisionRequestEvent;
  'lr-change-request': LyraChangeRequestEvent;
  'lr-chart-row-select': LyraChartRowSelectEvent;
  'lr-chart-row-select-request': LyraChartRowSelectRequestEvent;
  'lr-chunk-open': LyraChunkOpenEvent;
  'lr-chunk-select': LyraChunkSelectEvent;
  'lr-citation-activate': LyraCitationActivateEvent;
  'lr-citation-open': LyraCitationOpenEvent;
  'lr-citation-select': LyraCitationSelectEvent;
  'lr-claim-select': LyraClaimSelectEvent;
  'lr-clear': LyraClearEvent;
  'lr-clear-request': LyraClearRequestEvent;
  'lr-close': LyraCloseEvent;
  'lr-close-request': LyraCloseRequestEvent;
  'lr-cluster-activate': LyraClusterActivateEvent;
  'lr-collapse': LyraCollapseEvent;
  'lr-collision': LyraCollisionEvent;
  'lr-column-move': LyraColumnMoveEvent;
  'lr-column-pin': LyraColumnPinEvent;
  'lr-column-resize': LyraColumnResizeEvent;
  'lr-column-resize-request': LyraColumnResizeRequestEvent;
  'lr-column-visibility-change': LyraColumnVisibilityChangeEvent;
  'lr-comment-delete': LyraCommentDeleteEvent;
  'lr-comment-delete-request': LyraCommentDeleteRequestEvent;
  'lr-comment-edit': LyraCommentEditEvent;
  'lr-comment-edit-request': LyraCommentEditRequestEvent;
  'lr-comment-react': LyraCommentReactEvent;
  'lr-comment-submit': LyraCommentSubmitEvent;
  'lr-comment-submit-request': LyraCommentSubmitRequestEvent;
  'lr-community-activate': LyraCommunityActivateEvent;
  'lr-complete': LyraCompleteEvent;
  'lr-connect': LyraConnectEvent;
  'lr-connector-action': LyraConnectorActionEvent;
  'lr-content-change': LyraContentChangeEvent;
  'lr-content-filtered': LyraContentFilteredEvent;
  'lr-content-settled': LyraContentSettledEvent;
  'lr-copy': LyraCopyEvent;
  'lr-copy-error': LyraCopyErrorEvent;
  'lr-create': LyraCreateEvent;
  'lr-cue-change': LyraCueChangeEvent;
  'lr-data-error': LyraDataErrorEvent;
  'lr-data-view-change': LyraDataViewChangeEvent;
  'lr-data-view-change-request': LyraDataViewChangeRequestEvent;
  'lr-data-view-column-change': LyraDataViewColumnChangeEvent;
  'lr-data-view-column-change-request': LyraDataViewColumnChangeRequestEvent;
  'lr-date-select': LyraDateSelectEvent;
  'lr-datum-activate': LyraDatumActivateEvent;
  'lr-datum-visibility-change': LyraDatumVisibilityChangeEvent;
  'lr-datum-visibility-change-request': LyraDatumVisibilityChangeRequestEvent;
  'lr-decision-settled': LyraDecisionSettledEvent;
  'lr-deny-request': LyraDenyRequestEvent;
  'lr-detect': LyraDetectEvent;
  'lr-disconnect': LyraDisconnectEvent;
  'lr-dismiss': LyraDismissEvent;
  'lr-download': LyraDownloadEvent;
  'lr-download-request': LyraDownloadRequestEvent;
  'lr-drill': LyraDrillEvent;
  'lr-drilldown-category-change': LyraDrilldownCategoryChangeEvent;
  'lr-drilldown-document-download': LyraDrilldownDocumentDownloadEvent;
  'lr-drilldown-document-highlight-activate': LyraDrilldownDocumentHighlightActivateEvent;
  'lr-drilldown-document-render-error': LyraDrilldownDocumentRenderErrorEvent;
  'lr-drilldown-entity-activate': LyraDrilldownEntityActivateEvent;
  'lr-drilldown-evidence-expand': LyraDrilldownEvidenceExpandEvent;
  'lr-drilldown-evidence-open': LyraDrilldownEvidenceOpenEvent;
  'lr-drilldown-navigate': LyraDrilldownNavigateEvent;
  'lr-edge-activate': LyraEdgeActivateEvent;
  'lr-edge-enter': LyraEdgeEnterEvent;
  'lr-edge-leave': LyraEdgeLeaveEvent;
  'lr-edit': LyraEditEvent;
  'lr-edit-start': LyraEditStartEvent;
  'lr-editing-error': LyraEditingErrorEvent;
  'lr-editor-error': LyraEditorErrorEvent;
  'lr-element-hover': LyraElementHoverEvent;
  'lr-element-pick': LyraElementPickEvent;
  'lr-element-pick-cancel': LyraElementPickCancelEvent;
  'lr-ended': LyraEndedEvent;
  'lr-engine-fallback': LyraEngineFallbackEvent;
  'lr-entity-open': LyraEntityOpenEvent;
  'lr-entity-select': LyraEntitySelectEvent;
  'lr-entry-add': LyraEntryAddEvent;
  'lr-entry-remove': LyraEntryRemoveEvent;
  'lr-entry-toggle': LyraEntryToggleEvent;
  'lr-error': LyraErrorEvent;
  'lr-event-create-request': LyraEventCreateRequestEvent;
  'lr-event-move-request': LyraEventMoveRequestEvent;
  'lr-event-resize-request': LyraEventResizeRequestEvent;
  'lr-event-select': LyraEventSelectEvent;
  'lr-example-add-request': LyraExampleAddRequestEvent;
  'lr-example-citation-open': LyraExampleCitationOpenEvent;
  'lr-example-citation-select': LyraExampleCitationSelectEvent;
  'lr-example-claim-select': LyraExampleClaimSelectEvent;
  'lr-example-remove-request': LyraExampleRemoveRequestEvent;
  'lr-example-select': LyraExampleSelectEvent;
  'lr-example-select-request': LyraExampleSelectRequestEvent;
  'lr-example-toggle': LyraExampleToggleEvent;
  'lr-example-tool-activate': LyraExampleToolActivateEvent;
  'lr-example-tool-render-error': LyraExampleToolRenderErrorEvent;
  'lr-expand': LyraExpandEvent;
  'lr-export': LyraExportEvent;
  'lr-export-complete': LyraExportCompleteEvent;
  'lr-export-error': LyraExportErrorEvent;
  'lr-export-request': LyraExportRequestEvent;
  'lr-feedback-change': LyraFeedbackChangeEvent;
  'lr-feedback-submit-request': LyraFeedbackSubmitRequestEvent;
  'lr-feedback-withdraw-request': LyraFeedbackWithdrawRequestEvent;
  'lr-file-open': LyraFileOpenEvent;
  'lr-file-select': LyraFileSelectEvent;
  'lr-files': LyraFilesEvent;
  'lr-filter': LyraFilterEvent;
  'lr-filter-change': LyraFilterChangeEvent;
  'lr-filter-request': LyraFilterRequestEvent;
  'lr-filters-change': LyraFiltersChangeEvent;
  'lr-finish': LyraFinishEvent;
  'lr-fit-change': LyraFitChangeEvent;
  'lr-focus-day': LyraFocusDayEvent;
  'lr-follow-change': LyraFollowChangeEvent;
  'lr-forget': LyraForgetEvent;
  'lr-form-field-change': LyraFormFieldChangeEvent;
  'lr-form-field-input': LyraFormFieldInputEvent;
  'lr-frame-hover': LyraFrameHoverEvent;
  'lr-frame-select': LyraFrameSelectEvent;
  'lr-frame-zoom': LyraFrameZoomEvent;
  'lr-fullscreen-change': LyraFullscreenChangeEvent;
  'lr-fullscreen-request': LyraFullscreenRequestEvent;
  'lr-graph-view-change': LyraGraphViewChangeEvent;
  'lr-group-collapse': LyraGroupCollapseEvent;
  'lr-group-expand': LyraGroupExpandEvent;
  'lr-group-toggle': LyraGroupToggleEvent;
  'lr-group-toggle-request': LyraGroupToggleRequestEvent;
  'lr-hidden-types-change': LyraHiddenTypesChangeEvent;
  'lr-hidden-types-change-request': LyraHiddenTypesChangeRequestEvent;
  'lr-hide': LyraHideEvent;
  'lr-highlight-activate': LyraHighlightActivateEvent;
  'lr-hover': LyraHoverEvent;
  'lr-import-request': LyraImportRequestEvent;
  'lr-include-error': LyraIncludeErrorEvent;
  'lr-index-change': LyraIndexChangeEvent;
  'lr-ingestion-cancel': LyraIngestionCancelEvent;
  'lr-ingestion-item-action': LyraIngestionItemActionEvent;
  'lr-ingestion-retry': LyraIngestionRetryEvent;
  'lr-initial-focus': LyraInitialFocusEvent;
  'lr-input': LyraInputEvent;
  'lr-input-settled': LyraInputSettledEvent;
  'lr-interrupt': LyraInterruptEvent;
  'lr-intersect': LyraIntersectEvent;
  'lr-intersection': LyraIntersectionEvent;
  'lr-invalid': LyraInvalidEvent;
  'lr-item-action': LyraItemActionEvent;
  'lr-item-activate': LyraItemActivateEvent;
  'lr-item-change': LyraItemChangeEvent;
  'lr-layout': LyraLayoutEvent;
  'lr-layout-change': LyraLayoutChangeEvent;
  'lr-lazy-change': LyraLazyChangeEvent;
  'lr-lazy-load': LyraLazyLoadEvent;
  'lr-legend-visibility-change': LyraLegendVisibilityChangeEvent;
  'lr-legend-visibility-change-request': LyraLegendVisibilityChangeRequestEvent;
  'lr-level': LyraLevelEvent;
  'lr-line-activate': LyraLineActivateEvent;
  'lr-link-activate': LyraLinkActivateEvent;
  'lr-load': LyraLoadEvent;
  'lr-load-children': LyraLoadChildrenEvent;
  'lr-load-error': LyraLoadErrorEvent;
  'lr-load-more': LyraLoadMoreEvent;
  'lr-locale-change': LyraLocaleChangeEvent;
  'lr-location-change': LyraLocationChangeEvent;
  'lr-log-select': LyraLogSelectEvent;
  'lr-map-anchor-close': LyraMapAnchorCloseEvent;
  'lr-map-anchor-close-request': LyraMapAnchorCloseRequestEvent;
  'lr-map-anchor-disconnect': LyraMapAnchorDisconnectEvent;
  'lr-map-anchor-dismiss': LyraMapAnchorDismissEvent;
  'lr-map-anchor-dismiss-request': LyraMapAnchorDismissRequestEvent;
  'lr-map-attribution-toggle': LyraMapAttributionToggleEvent;
  'lr-map-camera-interrupt': LyraMapCameraInterruptEvent;
  'lr-map-click': LyraMapClickEvent;
  'lr-map-contextmenu': LyraMapContextmenuEvent;
  'lr-map-coordinate-copy': LyraMapCoordinateCopyEvent;
  'lr-map-draw-cancel': LyraMapDrawCancelEvent;
  'lr-map-draw-change': LyraMapDrawChangeEvent;
  'lr-map-draw-complete': LyraMapDrawCompleteEvent;
  'lr-map-draw-start': LyraMapDrawStartEvent;
  'lr-map-draw-vertex-end': LyraMapDrawVertexEndEvent;
  'lr-map-export-error': LyraMapExportErrorEvent;
  'lr-map-feature-enter': LyraMapFeatureEnterEvent;
  'lr-map-feature-leave': LyraMapFeatureLeaveEvent;
  'lr-map-geolocate': LyraMapGeolocateEvent;
  'lr-map-geolocate-error': LyraMapGeolocateErrorEvent;
  'lr-map-geolocate-out-of-bounds': LyraMapGeolocateOutOfBoundsEvent;
  'lr-map-idle': LyraMapIdleEvent;
  'lr-map-layer-change': LyraMapLayerChangeEvent;
  'lr-map-legend-panel-toggle-request': LyraMapLegendPanelToggleRequestEvent;
  'lr-map-legend-toggle-request': LyraMapLegendToggleRequestEvent;
  'lr-map-load': LyraMapLoadEvent;
  'lr-map-marker-activate': LyraMapMarkerActivateEvent;
  'lr-map-move': LyraMapMoveEvent;
  'lr-map-pick': LyraMapPickEvent;
  'lr-map-pick-cancel': LyraMapPickCancelEvent;
  'lr-map-pick-cancel-request': LyraMapPickCancelRequestEvent;
  'lr-map-playback-ended': LyraMapPlaybackEndedEvent;
  'lr-map-playback-progress': LyraMapPlaybackProgressEvent;
  'lr-map-pointer-leave': LyraMapPointerLeaveEvent;
  'lr-map-pointer-move': LyraMapPointerMoveEvent;
  'lr-map-projection-change': LyraMapProjectionChangeEvent;
  'lr-map-projection-change-request': LyraMapProjectionChangeRequestEvent;
  'lr-map-scene-activate': LyraMapSceneActivateEvent;
  'lr-map-scene-state': LyraMapSceneStateEvent;
  'lr-map-style-load': LyraMapStyleLoadEvent;
  'lr-map-terrain-change': LyraMapTerrainChangeEvent;
  'lr-map-terrain-change-request': LyraMapTerrainChangeRequestEvent;
  'lr-map-view-change': LyraMapViewChangeEvent;
  'lr-matrix-geometry-change': LyraMatrixGeometryChangeEvent;
  'lr-matrix-range-select': LyraMatrixRangeSelectEvent;
  'lr-maximize-change': LyraMaximizeChangeEvent;
  'lr-maximize-change-request': LyraMaximizeChangeRequestEvent;
  'lr-mcp-initialized': LyraMcpInitializedEvent;
  'lr-mcp-log': LyraMcpLogEvent;
  'lr-mcp-open-link': LyraMcpOpenLinkEvent;
  'lr-mcp-ready': LyraMcpReadyEvent;
  'lr-mcp-request': LyraMcpRequestEvent;
  'lr-mcp-resize': LyraMcpResizeEvent;
  'lr-mcp-send-message': LyraMcpSendMessageEvent;
  'lr-mcp-tool-call': LyraMcpToolCallEvent;
  'lr-media-download-request': LyraMediaDownloadRequestEvent;
  'lr-media-open': LyraMediaOpenEvent;
  'lr-mention-close': LyraMentionCloseEvent;
  'lr-mention-select': LyraMentionSelectEvent;
  'lr-menu-item-change-request': LyraMenuItemChangeRequestEvent;
  'lr-menu-item-state-change': LyraMenuItemStateChangeEvent;
  'lr-message-reorder-request': LyraMessageReorderRequestEvent;
  'lr-message-retry': LyraMessageRetryEvent;
  'lr-metric-change-request': LyraMetricChangeRequestEvent;
  'lr-mode-change': LyraModeChangeEvent;
  'lr-model-change': LyraModelChangeEvent;
  'lr-month-change': LyraMonthChangeEvent;
  'lr-month-select': LyraMonthSelectEvent;
  'lr-move-request': LyraMoveRequestEvent;
  'lr-multi-split-collapse-change': LyraMultiSplitCollapseChangeEvent;
  'lr-multi-split-constraints-invalid': LyraMultiSplitConstraintsInvalidEvent;
  'lr-multi-split-orientation-change': LyraMultiSplitOrientationChangeEvent;
  'lr-multi-split-panel-collapse-change': LyraMultiSplitPanelCollapseChangeEvent;
  'lr-mutation': LyraMutationEvent;
  'lr-mute-change': LyraMuteChangeEvent;
  'lr-nav-open-change': LyraNavOpenChangeEvent;
  'lr-nav-toggle-request': LyraNavToggleRequestEvent;
  'lr-node-activate': LyraNodeActivateEvent;
  'lr-node-add': LyraNodeAddEvent;
  'lr-node-enter': LyraNodeEnterEvent;
  'lr-node-expand': LyraNodeExpandEvent;
  'lr-node-leave': LyraNodeLeaveEvent;
  'lr-node-move': LyraNodeMoveEvent;
  'lr-node-render-error': LyraNodeRenderErrorEvent;
  'lr-node-select': LyraNodeSelectEvent;
  'lr-node-toggle': LyraNodeToggleEvent;
  'lr-notification-open': LyraNotificationOpenEvent;
  'lr-notification-read-request': LyraNotificationReadRequestEvent;
  'lr-open': LyraOpenEvent;
  'lr-option-change': LyraOptionChangeEvent;
  'lr-options-error': LyraOptionsErrorEvent;
  'lr-options-request': LyraOptionsRequestEvent;
  'lr-overflow': LyraOverflowEvent;
  'lr-overflow-activate': LyraOverflowActivateEvent;
  'lr-overflow-toggle': LyraOverflowToggleEvent;
  'lr-page-change': LyraPageChangeEvent;
  'lr-page-select': LyraPageSelectEvent;
  'lr-page-size-change': LyraPageSizeChangeEvent;
  'lr-page-viewer-state-change': LyraPageViewerStateChangeEvent;
  'lr-palette-place': LyraPalettePlaceEvent;
  'lr-panorama-camera-change': LyraPanoramaCameraChangeEvent;
  'lr-panorama-hotspot-select': LyraPanoramaHotspotSelectEvent;
  'lr-part-resume': LyraPartResumeEvent;
  'lr-part-retry': LyraPartRetryEvent;
  'lr-paste': LyraPasteEvent;
  'lr-path-request': LyraPathRequestEvent;
  'lr-pause': LyraPauseEvent;
  'lr-pause-change': LyraPauseChangeEvent;
  'lr-peaks-load': LyraPeaksLoadEvent;
  'lr-peek-change': LyraPeekChangeEvent;
  'lr-permission-decision': LyraPermissionDecisionEvent;
  'lr-permission-rule-change': LyraPermissionRuleChangeEvent;
  'lr-permission-rule-change-request': LyraPermissionRuleChangeRequestEvent;
  'lr-pin-change': LyraPinChangeEvent;
  'lr-pin-change-request': LyraPinChangeRequestEvent;
  'lr-pivot-config-change': LyraPivotConfigChangeEvent;
  'lr-pivot-config-request': LyraPivotConfigRequestEvent;
  'lr-pivot-sort-change': LyraPivotSortChangeEvent;
  'lr-pivot-sort-request': LyraPivotSortRequestEvent;
  'lr-pivot-toggle': LyraPivotToggleEvent;
  'lr-pivot-toggle-request': LyraPivotToggleRequestEvent;
  'lr-play': LyraPlayEvent;
  'lr-playlist-end': LyraPlaylistEndEvent;
  'lr-point-select': LyraPointSelectEvent;
  'lr-pointer-reorder': LyraPointerReorderEvent;
  'lr-poll-due': LyraPollDueEvent;
  'lr-preview-change': LyraPreviewChangeEvent;
  'lr-preview-error': LyraPreviewErrorEvent;
  'lr-preview-request': LyraPreviewRequestEvent;
  'lr-priority-columns-visibility-change': LyraPriorityColumnsVisibilityChangeEvent;
  'lr-query-change': LyraQueryChangeEvent;
  'lr-query-delete': LyraQueryDeleteEvent;
  'lr-query-delete-request': LyraQueryDeleteRequestEvent;
  'lr-query-load': LyraQueryLoadEvent;
  'lr-query-load-request': LyraQueryLoadRequestEvent;
  'lr-query-run': LyraQueryRunEvent;
  'lr-query-run-request': LyraQueryRunRequestEvent;
  'lr-query-save': LyraQuerySaveEvent;
  'lr-query-save-request': LyraQuerySaveRequestEvent;
  'lr-question-input': LyraQuestionInputEvent;
  'lr-question-response': LyraQuestionResponseEvent;
  'lr-queue-change': LyraQueueChangeEvent;
  'lr-rail-resize': LyraRailResizeEvent;
  'lr-rail-resize-request': LyraRailResizeRequestEvent;
  'lr-range-change': LyraRangeChangeEvent;
  'lr-rate-change': LyraRateChangeEvent;
  'lr-reach-end': LyraReachEndEvent;
  'lr-reach-start': LyraReachStartEvent;
  'lr-readonly-change': LyraReadonlyChangeEvent;
  'lr-record-cancel': LyraRecordCancelEvent;
  'lr-record-chunk': LyraRecordChunkEvent;
  'lr-record-error': LyraRecordErrorEvent;
  'lr-record-start': LyraRecordStartEvent;
  'lr-record-state-change': LyraRecordStateChangeEvent;
  'lr-record-stop': LyraRecordStopEvent;
  'lr-recover': LyraRecoverEvent;
  'lr-regenerate': LyraRegenerateEvent;
  'lr-relation-activate': LyraRelationActivateEvent;
  'lr-remove': LyraRemoveEvent;
  'lr-remove-condition': LyraRemoveConditionEvent;
  'lr-rename': LyraRenameEvent;
  'lr-render-error': LyraRenderErrorEvent;
  'lr-reorder': LyraReorderEvent;
  'lr-reorder-request': LyraReorderRequestEvent;
  'lr-reposition': LyraRepositionEvent;
  'lr-request': LyraRequestEvent;
  'lr-reset': LyraResetEvent;
  'lr-resize': LyraResizeEvent;
  'lr-resize-change': LyraResizeChangeEvent;
  'lr-resize-request': LyraResizeRequestEvent;
  'lr-restore': LyraRestoreEvent;
  'lr-resume': LyraResumeEvent;
  'lr-retrieval-disclosure-change': LyraRetrievalDisclosureChangeEvent;
  'lr-retrieval-select': LyraRetrievalSelectEvent;
  'lr-retry': LyraRetryEvent;
  'lr-retry-request': LyraRetryRequestEvent;
  'lr-reveal-change': LyraRevealChangeEvent;
  'lr-review-input': LyraReviewInputEvent;
  'lr-review-skip': LyraReviewSkipEvent;
  'lr-review-submit': LyraReviewSubmitEvent;
  'lr-review-validity-change': LyraReviewValidityChangeEvent;
  'lr-rotation-change': LyraRotationChangeEvent;
  'lr-row-activate': LyraRowActivateEvent;
  'lr-row-collapse': LyraRowCollapseEvent;
  'lr-row-expand': LyraRowExpandEvent;
  'lr-row-expand-request': LyraRowExpandRequestEvent;
  'lr-row-expand-toggle': LyraRowExpandToggleEvent;
  'lr-row-select': LyraRowSelectEvent;
  'lr-row-select-request': LyraRowSelectRequestEvent;
  'lr-run': LyraRunEvent;
  'lr-run-activate': LyraRunActivateEvent;
  'lr-run-cancel': LyraRunCancelEvent;
  'lr-run-retry': LyraRunRetryEvent;
  'lr-save': LyraSaveEvent;
  'lr-scale-change': LyraScaleChangeEvent;
  'lr-schema-select': LyraSchemaSelectEvent;
  'lr-scroll': LyraScrollEvent;
  'lr-search': LyraSearchEvent;
  'lr-search-change': LyraSearchChangeEvent;
  'lr-seek': LyraSeekEvent;
  'lr-seek-request': LyraSeekRequestEvent;
  'lr-segment-activate-request': LyraSegmentActivateRequestEvent;
  'lr-segment-selection-change': LyraSegmentSelectionChangeEvent;
  'lr-select': LyraSelectEvent;
  'lr-selection-action': LyraSelectionActionEvent;
  'lr-selection-change': LyraSelectionChangeEvent;
  'lr-selection-change-request': LyraSelectionChangeRequestEvent;
  'lr-selection-delete': LyraSelectionDeleteEvent;
  'lr-send-now': LyraSendNowEvent;
  'lr-sequence-rate': LyraSequenceRateEvent;
  'lr-sequence-seek': LyraSequenceSeekEvent;
  'lr-sequence-step': LyraSequenceStepEvent;
  'lr-show': LyraShowEvent;
  'lr-skip': LyraSkipEvent;
  'lr-slice-change-request': LyraSliceChangeRequestEvent;
  'lr-slide-change': LyraSlideChangeEvent;
  'lr-snap-change': LyraSnapChangeEvent;
  'lr-sort': LyraSortEvent;
  'lr-sort-change': LyraSortChangeEvent;
  'lr-sort-request': LyraSortRequestEvent;
  'lr-source-category-select': LyraSourceCategorySelectEvent;
  'lr-source-create': LyraSourceCreateEvent;
  'lr-source-delete': LyraSourceDeleteEvent;
  'lr-source-error': LyraSourceErrorEvent;
  'lr-source-page-change': LyraSourcePageChangeEvent;
  'lr-source-page-change-request': LyraSourcePageChangeRequestEvent;
  'lr-source-pause': LyraSourcePauseEvent;
  'lr-source-point-select': LyraSourcePointSelectEvent;
  'lr-source-selection-change': LyraSourceSelectionChangeEvent;
  'lr-source-sync': LyraSourceSyncEvent;
  'lr-sources-change': LyraSourcesChangeEvent;
  'lr-span-select': LyraSpanSelectEvent;
  'lr-span-toggle': LyraSpanToggleEvent;
  'lr-span-visibility-change': LyraSpanVisibilityChangeEvent;
  'lr-spatial-bin-select': LyraSpatialBinSelectEvent;
  'lr-spatial-point-select': LyraSpatialPointSelectEvent;
  'lr-split-panel-stack-change': LyraSplitPanelStackChangeEvent;
  'lr-stage-chunk-action': LyraStageChunkActionEvent;
  'lr-stage-select': LyraStageSelectEvent;
  'lr-stall': LyraStallEvent;
  'lr-start': LyraStartEvent;
  'lr-state-change': LyraStateChangeEvent;
  'lr-status-change': LyraStatusChangeEvent;
  'lr-step-change': LyraStepChangeEvent;
  'lr-step-hover': LyraStepHoverEvent;
  'lr-step-select': LyraStepSelectEvent;
  'lr-stepper-orientation-change': LyraStepperOrientationChangeEvent;
  'lr-stop': LyraStopEvent;
  'lr-style-change': LyraStyleChangeEvent;
  'lr-style-error': LyraStyleErrorEvent;
  'lr-style-error-clear': LyraStyleErrorClearEvent;
  'lr-style-fallback': LyraStyleFallbackEvent;
  'lr-submit': LyraSubmitEvent;
  'lr-suggestion-select': LyraSuggestionSelectEvent;
  'lr-tab-change': LyraTabChangeEvent;
  'lr-tab-group-select-request': LyraTabGroupSelectRequestEvent;
  'lr-tab-hide': LyraTabHideEvent;
  'lr-tab-show': LyraTabShowEvent;
  'lr-table-resize': LyraTableResizeEvent;
  'lr-take-over': LyraTakeOverEvent;
  'lr-task-move-request': LyraTaskMoveRequestEvent;
  'lr-task-progress-request': LyraTaskProgressRequestEvent;
  'lr-task-resize-request': LyraTaskResizeRequestEvent;
  'lr-task-select': LyraTaskSelectEvent;
  'lr-task-toggle': LyraTaskToggleEvent;
  'lr-test-select': LyraTestSelectEvent;
  'lr-text-select': LyraTextSelectEvent;
  'lr-thread-archive': LyraThreadArchiveEvent;
  'lr-thread-delete': LyraThreadDeleteEvent;
  'lr-thread-drag-end': LyraThreadDragEndEvent;
  'lr-thread-drag-start': LyraThreadDragStartEvent;
  'lr-thread-pin': LyraThreadPinEvent;
  'lr-thread-rename': LyraThreadRenameEvent;
  'lr-thread-resolve': LyraThreadResolveEvent;
  'lr-thread-resolve-request': LyraThreadResolveRequestEvent;
  'lr-time-change': LyraTimeChangeEvent;
  'lr-toast-overflow': LyraToastOverflowEvent;
  'lr-toggle': LyraToggleEvent;
  'lr-toggle-request': LyraToggleRequestEvent;
  'lr-token-add-request': LyraTokenAddRequestEvent;
  'lr-token-edit-request': LyraTokenEditRequestEvent;
  'lr-token-remove-request': LyraTokenRemoveRequestEvent;
  'lr-tool-activate': LyraToolActivateEvent;
  'lr-tool-call-chip-select': LyraToolCallChipSelectEvent;
  'lr-tool-render-error': LyraToolRenderErrorEvent;
  'lr-toolbar-actions-change': LyraToolbarActionsChangeEvent;
  'lr-topic-select': LyraTopicSelectEvent;
  'lr-topic-toggle': LyraTopicToggleEvent;
  'lr-tour-end': LyraTourEndEvent;
  'lr-tour-start': LyraTourStartEvent;
  'lr-tour-step-activate': LyraTourStepActivateEvent;
  'lr-tour-step-change-request': LyraTourStepChangeRequestEvent;
  'lr-tour-target-missing': LyraTourTargetMissingEvent;
  'lr-track-change': LyraTrackChangeEvent;
  'lr-transfer': LyraTransferEvent;
  'lr-transfer-action': LyraTransferActionEvent;
  'lr-transfer-cancel': LyraTransferCancelEvent;
  'lr-transfer-clear': LyraTransferClearEvent;
  'lr-transfer-pause': LyraTransferPauseEvent;
  'lr-transfer-resume': LyraTransferResumeEvent;
  'lr-transfer-retry': LyraTransferRetryEvent;
  'lr-trim-change': LyraTrimChangeEvent;
  'lr-trim-input': LyraTrimInputEvent;
  'lr-turn-select': LyraTurnSelectEvent;
  'lr-validity-change': LyraValidityChangeEvent;
  'lr-version-change': LyraVersionChangeEvent;
  'lr-version-select': LyraVersionSelectEvent;
  'lr-video-change': LyraVideoChangeEvent;
  'lr-view-change': LyraViewChangeEvent;
  'lr-viewer-diagnostic': LyraViewerDiagnosticEvent;
  'lr-viewport-change': LyraViewportChangeEvent;
  'lr-virtual-scroll': LyraVirtualScrollEvent;
  'lr-visibility-change': LyraVisibilityChangeEvent;
  'lr-visibility-change-request': LyraVisibilityChangeRequestEvent;
  'lr-visible-range-change': LyraVisibleRangeChangeEvent;
  'lr-voice-change': LyraVoiceChangeEvent;
  'lr-vote-change': LyraVoteChangeEvent;
  'lr-vote-request': LyraVoteRequestEvent;
  'lr-week-select': LyraWeekSelectEvent;
  'lr-widget-action': LyraWidgetActionEvent;
  'lr-widget-state-change': LyraWidgetStateChangeEvent;
  'lr-widget-view-change': LyraWidgetViewChangeEvent;
  'lr-widget-view-change-request': LyraWidgetViewChangeRequestEvent;
  'lr-word-activate': LyraWordActivateEvent;
  'lr-year-change': LyraYearChangeEvent;
  'lr-zoom': LyraZoomEvent;
  'lr-zoom-change': LyraZoomChangeEvent;
  'lr-zoom-request': LyraZoomRequestEvent;
}

declare global {
  /**
   * Extended rather than re-declared member by member so `LyraGlobalEventMap` remains the one
   * definition. `HTMLElementEventMap`, `DocumentEventMap`, `WindowEventMap`, and
   * `SVGElementEventMap` all extend this interface, so a single augmentation types
   * `element.addEventListener`, `document.addEventListener`, and `window.addEventListener` alike.
   */
  interface GlobalEventHandlersEventMap extends LyraGlobalEventMap {}
}
