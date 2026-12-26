import { nothing, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { formatNumber } from '@aceshooting/lyra-ui/utilities/format.js';
import { createControlLoader } from '../shared/lazy-controls.js';
import { buttonTag, iconTag, tooltipTag } from './editor-tags.js';
import { XLSX_LIMITS } from './limits.js';
import type { XlsxEditorMessage } from './strings.js';
import type { XlsxRefusalCode, XlsxSnapshot } from './types.js';

const spreadsheetControls = createControlLoader();
export const provideSpreadsheetControls = spreadsheetControls.provide;
export const loadSpreadsheetControls = spreadsheetControls.load;

export type Localize = (key: XlsxEditorMessage, values?: Record<string, string | number>) => string;

const fileTools = ['open', 'save', 'download'] as const;
export type XlsxFileTool = typeof fileTools[number];
/** Space-separated tokens, in toolbar order. Unknown ones are ignored. */
export function requestedFileTools(tokens: unknown): readonly XlsxFileTool[] {
  const requested = typeof tokens === 'string' ? tokens.split(/\s+/u) : [];
  return fileTools.filter(name => requested.includes(name));
}

const tools = {
  open: { path: 'M3 7V4h6l3 3h9v3 M3 7v13h16l3-10H7L3 20', label: 'xlsxEditorOpen' },
  save: { path: 'M3 3h15l3 3v15H3z M7 3v6h10V3 M7 21v-8h10v8', label: 'xlsxEditorSave' },
  download: { path: 'M12 3v12 M7 10l5 5 5-5 M4 20h16', label: 'xlsxEditorDownload' },
  undo: { path: 'M9 5 4 10l5 5 M4 10h10a6 6 0 0 1 6 6v3', label: 'xlsxEditorUndo' },
  redo: { path: 'm15 5 5 5-5 5 M20 10H10a6 6 0 0 0-6 6v3', label: 'xlsxEditorRedo' },
} as const satisfies Record<string, { path: string; label: XlsxEditorMessage }>;
export type XlsxTool = keyof typeof tools;

export function renderTool(name: XlsxTool, options: { readonly disabled: boolean; readonly localize: Localize; readonly shortcut?: string; readonly run: () => void }): TemplateResult {
  const label = options.localize(tools[name].label);
  return staticHtml`<${buttonTag} part=${`tool ${name}-button`} id=${`tool-${name}`} size="s" appearance="quiet" aria-label=${label}
      aria-keyshortcuts=${options.shortcut ?? nothing} ?disabled=${options.disabled} @click=${options.run}>
      <span class=${name === 'undo' || name === 'redo' ? 'glyph directional' : 'glyph'} aria-hidden="true"><slot name=${`${name}-icon`}><${iconTag} .path=${tools[name].path}></${iconTag}></slot></span>
    </${buttonTag}><${tooltipTag} for=${`tool-${name}`} content=${label} top-layer></${tooltipTag}>`;
}

/** Why a cell or a change was refused. */
const refusals: Partial<Record<XlsxRefusalCode, XlsxEditorMessage>> = {
  'read-only': 'xlsxEditorReadOnly', signed: 'xlsxEditorSigned', 'strict-format': 'xlsxEditorStrictFormat', 'unsupported-markup': 'xlsxEditorUnsupportedMarkup',
  'merged-cell': 'xlsxEditorMergedCell', 'array-formula': 'xlsxEditorArrayFormula', 'table-cell': 'xlsxEditorTableCell', 'pivot-cell': 'xlsxEditorPivotCell',
  'locked-cell': 'xlsxEditorLockedCell', 'invalid-formula': 'xlsxEditorInvalidFormula', 'unsafe-formula': 'xlsxEditorUnsafeFormula',
  'unsupported-formula': 'xlsxEditorUnsupportedFormula', 'resource-limit': 'xlsxEditorTooMuch', busy: 'xlsxEditorSaving',
  'nothing-to-undo': 'xlsxEditorNothingToUndo', 'nothing-to-redo': 'xlsxEditorNothingToRedo',
};
export function refusalText(code: XlsxRefusalCode, locale: string, localize: Localize): string {
  return localize(refusals[code] ?? 'xlsxEditorRefused', { cells: formatNumber(XLSX_LIMITS.edits, locale), characters: formatNumber(XLSX_LIMITS.text, locale) });
}

/** Why a workbook could not be opened or saved. */
const errors: Partial<Record<XlsxRefusalCode, XlsxEditorMessage>> = {
  'resource-limit': 'xlsxEditorErrorTooLarge', 'unsupported-format': 'xlsxEditorErrorFormat', 'invalid-document': 'xlsxEditorErrorInvalid',
  'fetch-failed': 'xlsxEditorErrorFetch', destroyed: 'xlsxEditorDisconnected',
};
export interface XlsxCeilings { readonly bytes: number; readonly cells: number; readonly rows: number }
export function errorText(code: XlsxRefusalCode, limits: XlsxCeilings, locale: string, localize: Localize): string {
  return localize(errors[code] ?? 'xlsxEditorError', {
    size: formatNumber(limits.bytes / 1_048_576, locale, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 1 }),
    cells: formatNumber(limits.cells, locale), rows: formatNumber(limits.rows, locale),
  });
}

export function stateText(snapshot: Readonly<XlsxSnapshot> | null, state: { readonly opening: boolean; readonly failed: boolean; readonly disconnected: boolean }, localize: Localize): string {
  if (state.opening || snapshot?.status === 'opening') return localize('xlsxEditorOpening');
  if (snapshot?.activity === 'saving') return localize('xlsxEditorSaving');
  if (snapshot?.status === 'destroyed') return localize('xlsxEditorDisconnected');
  if (snapshot?.status === 'error' || (state.failed && !snapshot)) return localize('xlsxEditorError');
  if (snapshot?.dirty) return localize('xlsxEditorUnsaved');
  if (snapshot?.status === 'ready') return localize('xlsxEditorReady');
  return state.disconnected ? localize('xlsxEditorDisconnected') : '';
}
