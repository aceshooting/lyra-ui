// Generated from scripts/fixtures/component-inventory.json by generate-autoloader-manifest.mjs.
// Do not edit by hand.

import type { AutoloadableTagName } from './autoloader-tags.js';

/** Optional-peer packages each autoloadable tag needs; a tag absent from this table needs none. */
export const AUTOLOADER_OPTIONAL_PEERS: Readonly<Partial<Record<AutoloadableTagName, readonly string[]>>> = {
  'lr-agent-workspace': ['dompurify', 'katex', 'marked', 'shiki'],
  'lr-bar-chart': ['chart.js', 'chartjs-plugin-annotation', 'chartjs-plugin-datalabels', 'chartjs-plugin-zoom'],
  'lr-box-plot': ['@sgratzl/chartjs-chart-boxplot', 'chart.js'],
  'lr-bubble-chart': ['chart.js', 'chartjs-plugin-annotation', 'chartjs-plugin-datalabels', 'chartjs-plugin-zoom'],
  'lr-calendar-viewer': ['ical.js'],
  'lr-change-review': ['shiki'],
  'lr-chart': ['chart.js', 'chartjs-plugin-annotation', 'chartjs-plugin-datalabels', 'chartjs-plugin-zoom'],
  'lr-chart-3d': ['@aceshooting/lyra-3d'],
  'lr-code-block': ['shiki'],
  'lr-code-block-core': ['shiki'],
  'lr-code-editor': ['shiki'],
  'lr-combobox': ['dompurify'],
  'lr-csv-viewer': ['papaparse'],
  'lr-dashboard-grid': ['dompurify', 'katex', 'marked', 'shiki'],
  'lr-data-view': ['xlsx'],
  'lr-dataset-viewer': ['papaparse'],
  'lr-description-list': ['dompurify'],
  'lr-diff-view': ['shiki'],
  'lr-document-compare': ['shiki'],
  'lr-docx-viewer': ['dompurify', 'mammoth'],
  'lr-doughnut-chart': ['chart.js', 'chartjs-plugin-annotation', 'chartjs-plugin-datalabels', 'chartjs-plugin-zoom'],
  'lr-ebook-viewer': ['epubjs'],
  'lr-email-viewer': ['dompurify', 'postal-mime'],
  'lr-embedding-explorer': ['@aceshooting/lyra-3d'],
  'lr-emoji-picker': ['emoji-picker-element-data'],
  'lr-eval-result': ['shiki'],
  'lr-eval-run': ['dompurify', 'katex', 'marked', 'shiki'],
  'lr-geojson-viewer': ['@aceshooting/lyra-map', 'dompurify', 'maplibre-gl'],
  'lr-graph': ['@aceshooting/lyra-3d', 'd3-drag', 'd3-force', 'd3-selection', 'd3-zoom'],
  'lr-help': ['dompurify'],
  'lr-histogram': ['chart.js', 'chartjs-plugin-annotation', 'chartjs-plugin-datalabels', 'chartjs-plugin-zoom'],
  'lr-html-viewer': ['dompurify'],
  'lr-icon': ['dompurify'],
  'lr-icon-button': ['dompurify'],
  'lr-image-viewer': ['@aceshooting/lyra-3d'],
  'lr-include': ['dompurify'],
  'lr-knowledge-graph-explorer': ['@aceshooting/lyra-3d', 'd3-drag', 'd3-force', 'd3-selection', 'd3-zoom'],
  'lr-line-chart': ['chart.js', 'chartjs-plugin-annotation', 'chartjs-plugin-datalabels', 'chartjs-plugin-zoom'],
  'lr-map': ['@aceshooting/lyra-map', 'dompurify', 'maplibre-gl'],
  'lr-markdown': ['dompurify', 'katex', 'marked', 'shiki'],
  'lr-markdown-core': ['dompurify', 'katex', 'marked', 'shiki'],
  'lr-markdown-editor': ['dompurify', 'katex', 'marked', 'shiki'],
  'lr-message-parts': ['dompurify', 'katex', 'marked', 'shiki'],
  'lr-model-viewer': ['@aceshooting/lyra-3d'],
  'lr-notebook-viewer': ['dompurify', 'katex', 'marked', 'shiki'],
  'lr-openapi-viewer': ['shiki'],
  'lr-pdf-viewer': ['pdfjs-dist'],
  'lr-pie-chart': ['chart.js', 'chartjs-plugin-annotation', 'chartjs-plugin-datalabels', 'chartjs-plugin-zoom'],
  'lr-polar-area-chart': ['chart.js', 'chartjs-plugin-annotation', 'chartjs-plugin-datalabels', 'chartjs-plugin-zoom'],
  'lr-pptx-viewer': ['@aiden0z/pptx-renderer'],
  'lr-qr-code': ['qrcode'],
  'lr-radar-chart': ['chart.js', 'chartjs-plugin-annotation', 'chartjs-plugin-datalabels', 'chartjs-plugin-zoom'],
  'lr-rag-answer': ['dompurify', 'katex', 'marked', 'shiki'],
  'lr-rich-text-editor': ['dompurify', 'prosemirror-commands', 'prosemirror-history', 'prosemirror-inputrules', 'prosemirror-keymap', 'prosemirror-model', 'prosemirror-schema-list', 'prosemirror-state', 'prosemirror-view'],
  'lr-scatter-chart': ['chart.js', 'chartjs-plugin-annotation', 'chartjs-plugin-datalabels', 'chartjs-plugin-zoom'],
  'lr-spreadsheet-viewer': ['fflate', 'saxes', 'xlsx'],
  'lr-streaming-text': ['dompurify', 'katex', 'marked', 'shiki'],
  'lr-streaming-text-core': ['dompurify', 'katex', 'marked', 'shiki'],
  'lr-svg-viewer': ['dompurify'],
  'lr-video': ['@aceshooting/lyra-3d', 'dompurify'],
  'lr-video-playlist': ['dompurify'],
  'lr-widget-renderer': ['dompurify', 'katex', 'marked', 'shiki'],
};

/**
 * Interchangeable optional-peer groups: a tag listed here is satisfied by any one group, instead of
 * by every peer in `AUTOLOADER_OPTIONAL_PEERS`.
 */
export const AUTOLOADER_OPTIONAL_PEER_ALTERNATIVES: Readonly<Partial<Record<AutoloadableTagName, readonly (readonly string[])[]>>> = {
  'lr-spreadsheet-viewer': [['fflate', 'saxes'], ['xlsx']],
};
