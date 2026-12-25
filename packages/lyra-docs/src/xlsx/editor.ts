export { LyraXlsxEditor } from './xlsx-editor.class.js';
export type { XlsxCellChange, XlsxCellEditDetail, XlsxCellEditSource, XlsxEditorEvents } from './xlsx-editor.class.js';
import { LyraXlsxEditor } from './xlsx-editor.class.js';
import { defineElement } from '@aceshooting/lyra-ui/utilities/prefix.js';
import '@aceshooting/lyra-ui/components/lr-button.js';
import '@aceshooting/lyra-ui/components/lr-data-grid.js';
import '@aceshooting/lyra-ui/components/lr-icon.js';
import '@aceshooting/lyra-ui/components/lr-tab-group.js';
import '@aceshooting/lyra-ui/components/lr-tab.js';
import '@aceshooting/lyra-ui/components/lr-textarea.js';
import '@aceshooting/lyra-ui/components/lr-tooltip.js';

defineElement('xlsx-editor', LyraXlsxEditor);
