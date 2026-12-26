export { LyraDocxEditor } from './docx-editor.class.js';
export type {
  DocxDocumentToolsPlacement,
  DocxEditorZoom,
  DocxFileRequestDetail,
  DocxToolbarDensity,
  DocxToolbarLayout,
  DocxToolbarPlacement,
} from './docx-editor.class.js';
import { LyraDocxEditor } from './docx-editor.class.js';
import { defineElement } from '@aceshooting/lyra-ui/utilities/prefix.js';
import { provideDocumentControls } from './editor-controls.js';
import '@aceshooting/lyra-ui/components/lr-button.js';
import '@aceshooting/lyra-ui/components/lr-icon.js';
import '@aceshooting/lyra-ui/components/lr-tooltip.js';

provideDocumentControls({
  checkbox: () => import('@aceshooting/lyra-ui/components/lr-checkbox.js'),
  'color-picker': () => import('@aceshooting/lyra-ui/components/lr-color-picker.js'),
  combobox: () => import('@aceshooting/lyra-ui/components/lr-combobox.js'),
  'command-palette': () => import('@aceshooting/lyra-ui/components/lr-command-palette.js'),
  input: () => import('@aceshooting/lyra-ui/components/lr-input.js'),
  'lite-chart': () => import('@aceshooting/lyra-ui/components/lr-lite-chart.js'),
  'number-input': () => import('@aceshooting/lyra-ui/components/lr-number-input.js'),
  option: () => import('@aceshooting/lyra-ui/components/lr-option.js'),
  popover: () => import('@aceshooting/lyra-ui/components/lr-popover.js'),
  select: () => import('@aceshooting/lyra-ui/components/lr-select.js'),
  'swatch-picker': () => import('@aceshooting/lyra-ui/components/lr-swatch-picker.js'),
  textarea: () => import('@aceshooting/lyra-ui/components/lr-textarea.js'),
});
defineElement('docx-editor', LyraDocxEditor);
