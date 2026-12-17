import type { TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { iconTag } from './editor-tags.js';

export const toolIcons = {
  new: { path: 'M14 2H5v20h14V7z M14 2v6h5 M8 14h8 M12 10v8', label: 'docxEditorNew' },
  open: { path: 'M3 7V4h6l3 3h9v3 M3 7v13h16l3-10H7L3 20', label: 'docxEditorOpen' },
  save: { path: 'M3 3h15l3 3v15H3z M7 3v6h10V3 M7 21v-8h10v8', label: 'docxEditorSave' },
  commands: { path: 'M4 5h16v14H4z M7 9l3 3-3 3 M13 15h4', label: 'docxEditorCommands' },
  outline: { path: 'M4 5h3 M11 5h9 M4 12h3 M11 12h9 M4 19h3 M11 19h9', label: 'docxEditorOutline' },
  checks: { path: 'M4 4h16v16H4z M7 12l3 3 7-7', label: 'docxEditorChecks' },
  review: { path: 'M3 4h18v13H9l-6 4z M7 8h10 M7 12h7', label: 'docxEditorReview' },
  'table-format': { path: 'M3 3h18v18H3z M3 9h18 M3 15h18 M9 3v18 M15 3v18', label: 'docxEditorTableFormat' },
  'image-replace': { path: 'M3 3h18v18H3z M3 16l5-5 5 5 M15 7h5 M18 4l3 3-3 3', label: 'docxEditorReplaceImage' },
  'bold': { path: 'M6 4h7a4 4 0 0 1 0 8H6z M6 12h8a4 4 0 0 1 0 8H6z', label: 'docxEditorBold' },
  'italic': { path: 'M11 4h8 M5 20h8 M15 4 9 20', label: 'docxEditorItalic' },
  'underline': { path: 'M6 3v7a6 6 0 0 0 12 0V3 M4 21h16', label: 'docxEditorUnderline' },
  'undo': { path: 'M9 5 4 10l5 5 M4 10h10a6 6 0 0 1 6 6v3', label: 'docxEditorUndo' },
  'redo': { path: 'm15 5 5 5-5 5 M20 10H10a6 6 0 0 0-6 6v3', label: 'docxEditorRedo' },
  'strikethrough': { path: 'M4 12h16 M16 6.5C15 5 13.5 4 11.5 4 9 4 7 5.5 7 7.5c0 1.6 1 2.7 3 3.5 M8 17c1 2 2.6 3 4.8 3 2.5 0 4.2-1.4 4.2-3.4 0-1-.4-1.9-1.2-2.6', label: 'docxEditorStrikethrough' },
  'superscript': { path: 'M4 7l9 11 M13 7l-9 11 M16 4.5a2 2 0 1 1 3.6 1.2L16 10h4', label: 'docxEditorSuperscript' },
  'subscript': { path: 'M4 5l9 11 M13 5l-9 11 M16 14.5a2 2 0 1 1 3.6 1.2L16 20h4', label: 'docxEditorSubscript' },
  'clear-formatting': { path: 'M6 4h12 M12 4l-3 16 M15 13l6 6 M21 13l-6 6', label: 'docxEditorClearFormatting' },
  'text-color': { path: 'M6 16 12 3l6 13 M8.5 11h7', label: 'docxEditorTextColor' },
  'highlight': { path: 'M14 4l6 6-8 8H8v-4z M8 14l-4 4h5', label: 'docxEditorHighlight' },
  'indent-increase': { path: 'M3 5h18 M11 10h10 M11 14h10 M3 19h18 M3 9l4 3-4 3', label: 'docxEditorIndentIncrease' },
  'indent-decrease': { path: 'M3 5h18 M11 10h10 M11 14h10 M3 19h18 M7 9l-4 3 4 3', label: 'docxEditorIndentDecrease' },
  'line-spacing': { path: 'M11 6h10 M11 12h10 M11 18h10 M5 4v16 M2.5 6.5 5 4l2.5 2.5 M2.5 17.5 5 20l2.5-2.5', label: 'docxEditorLineSpacing' },
  'page-break': { path: 'M6 2v6h12V2 M6 22v-6h12v6 M2 12h3 M8 12h3 M13 12h3 M19 12h3', label: 'docxEditorPageBreak' },
  'alignment-left': { path: 'M4 5h16 M4 10h10 M4 15h16 M4 20h10', label: 'docxEditorAlignLeft' },
  'alignment-center': { path: 'M4 5h16 M7 10h10 M4 15h16 M7 20h10', label: 'docxEditorAlignCenter' },
  'alignment-right': { path: 'M4 5h16 M10 10h10 M4 15h16 M10 20h10', label: 'docxEditorAlignRight' },
  'alignment-justify': { path: 'M4 5h16 M4 10h16 M4 15h16 M4 20h16', label: 'docxEditorAlignJustify' },
  'list-bullet': { path: 'M9 6h12 M9 12h12 M9 18h12 M3 6h.01 M3 12h.01 M3 18h.01', label: 'docxEditorBullets' },
  'list-numbered': { path: 'M10 6h11 M10 12h11 M10 18h11 M3 3h1v6 M2 9h4 M2 14a2 2 0 1 1 4 0c0 1-4 3-4 5h4', label: 'docxEditorNumbering' },
  'link': { path: 'm10 13 4-4 M8 16l-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0 M14 8l2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0', label: 'docxEditorLink' },
  'find': { path: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M15 15l6 6', label: 'docxEditorFind' },
  'image-insert': { path: 'M3 3h18v18H3z M3 16l5-5 5 5 3-3 5 5 M16 7h.01', label: 'docxEditorInsertImage' },
  'table-insert': { path: 'M3 3h18v18H3z M3 9h18 M3 15h18 M9 3v18 M15 3v18', label: 'docxEditorInsertTable' },
  'image-previous': { path: 'M5 5h14v14H5z M5 15l4-4 5 5 M16 9h.01 M3 12H0 M2 10l-2 2 2 2', label: 'docxEditorPreviousImage' },
  'image-next': { path: 'M5 5h14v14H5z M5 15l4-4 5 5 M16 9h.01 M21 12h3 M22 10l2 2-2 2', label: 'docxEditorNextImage' },
  'image-resize': { path: 'M14 3h7v7 M10 21H3v-7 M21 3l-7 7 M3 21l7-7', label: 'docxEditorResizeImage' },
  'image-description': { path: 'M3 4h18v16H3z M7 9h10 M7 13h10 M7 17h6', label: 'docxEditorDescribeImage' },
  'image-delete': { path: 'M4 7h16 M9 7V4h6v3 M6 7l1 14h10l1-14 M10 11v6 M14 11v6', label: 'docxEditorDeleteImage' },
  'table-row-above': { path: 'M3 13h18v8H3z M12 3v7 M8.5 6.5h7', label: 'docxEditorTableRowAbove' },
  'table-row-below': { path: 'M3 3h18v8H3z M12 14v7 M8.5 17.5h7', label: 'docxEditorTableRowBelow' },
  'table-column-left': { path: 'M13 3h8v18h-8z M3 12h7 M6.5 8.5v7', label: 'docxEditorTableColumnLeft' },
  'table-column-right': { path: 'M3 3h8v18H3z M14 12h7 M17.5 8.5v7', label: 'docxEditorTableColumnRight' },
  'table-delete-row': { path: 'M3 8h18v8H3z M10 10l4 4 M14 10l-4 4', label: 'docxEditorTableDeleteRow' },
  'table-delete-column': { path: 'M8 3h8v18H8z M10 10l4 4 M14 10l-4 4', label: 'docxEditorTableDeleteColumn' },
  'table-delete-table': { path: 'M3 3h18v18H3z M3 9h18 M9 3v18 M13 13l6 6 M19 13l-6 6', label: 'docxEditorTableDelete' },
} as const;
/** Tools rendered only in a matching context own their tooltip next to the trigger. */
const contextualToolIcons = new Set<string>(['table-format', 'image-resize', 'image-description', 'image-delete', 'table-row-above',
  'table-row-below', 'table-column-left', 'table-column-right', 'table-delete-row', 'table-delete-column', 'table-delete-table']);
export type ToolIcon = keyof typeof toolIcons;
export const fileToolNames = ['new', 'open', 'save'] as const;
export type FileTool = typeof fileToolNames[number];
export const defaultFileActions = fileToolNames.join(' ');
export const permanentTooltipNames = (Object.keys(toolIcons) as ToolIcon[])
  .filter(name => !contextualToolIcons.has(name) && !fileToolNames.some(fileTool => fileTool === name));

export function renderToolIcon(name: ToolIcon): TemplateResult {
  return staticHtml`<span class="tool-icon" aria-hidden="true"><slot name=${`${name}-icon`}><${iconTag} .path=${toolIcons[name].path}></${iconTag}></slot></span>`;
}
