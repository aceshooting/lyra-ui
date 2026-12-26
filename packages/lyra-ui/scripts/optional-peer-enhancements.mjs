const CHART_PLUGINS = ['chartjs-plugin-annotation', 'chartjs-plugin-datalabels', 'chartjs-plugin-zoom'];
const MARKDOWN_EXTRAS = ['katex', 'shiki'];
const WEBGL_ENGINE = ['@aceshooting/lyra-3d'];
const CODE_HIGHLIGHTER = ['shiki'];
const SANITIZER = ['dompurify'];

/**
 * Optional peers a tag can load but does its documented job without: an opted-in renderer, plugin or
 * export format, or a highlighter with a plain-text fallback. Every other discovered peer is part of
 * the tag's minimum, so a new peer is required until it is reviewed here, and an entry for a peer the
 * tag no longer loads fails inventory generation.
 *
 * Kept dependency-free so both the contributor inventory analyzer and the published `lyra-ui` CLI
 * share one authoritative table without pulling parser dependencies into the shipped CLI bundle.
 */
export const OPTIONAL_PEER_ENHANCEMENTS = Object.freeze({
  ...Object.fromEntries([
    'lr-bar-chart', 'lr-bubble-chart', 'lr-chart', 'lr-doughnut-chart', 'lr-histogram',
    'lr-line-chart', 'lr-pie-chart', 'lr-polar-area-chart', 'lr-radar-chart', 'lr-scatter-chart',
  ].map((tag) => [tag, CHART_PLUGINS])),
  ...Object.fromEntries([
    'lr-agent-workspace', 'lr-eval-run', 'lr-markdown', 'lr-markdown-core', 'lr-markdown-editor',
    'lr-message-parts', 'lr-notebook-viewer', 'lr-rag-answer', 'lr-streaming-text',
    'lr-streaming-text-core',
  ].map((tag) => [tag, MARKDOWN_EXTRAS])),
  // Only a Markdown widget, one of many widget types, reaches these.
  'lr-dashboard-grid': [...SANITIZER, 'marked', ...MARKDOWN_EXTRAS],
  'lr-widget-renderer': [...SANITIZER, 'marked', ...MARKDOWN_EXTRAS],
  ...Object.fromEntries([
    'lr-change-review', 'lr-code-block', 'lr-code-block-core', 'lr-code-editor', 'lr-diff-view',
    'lr-document-compare', 'lr-eval-result', 'lr-openapi-viewer',
  ].map((tag) => [tag, CODE_HIGHLIGHTER])),
  // `engine="webgl"` or a spherical `projection` asks for the 3D engine; the default renders without it.
  ...Object.fromEntries([
    'lr-chart-3d', 'lr-embedding-explorer', 'lr-graph', 'lr-image-viewer', 'lr-knowledge-graph-explorer',
  ].map((tag) => [tag, WEBGL_ENGINE])),
  'lr-video': [...WEBGL_ENGINE, ...SANITIZER],
  // Only an icon fetched from `src` or a library, or option html returned by a `source`, is sanitized.
  ...Object.fromEntries([
    'lr-combobox', 'lr-description-list', 'lr-help', 'lr-icon', 'lr-icon-button', 'lr-video-playlist',
  ].map((tag) => [tag, SANITIZER])),
  // SVG map images and exported attribution.
  'lr-map': SANITIZER,
  // `.xlsx` export only.
  'lr-data-view': ['xlsx'],
});
