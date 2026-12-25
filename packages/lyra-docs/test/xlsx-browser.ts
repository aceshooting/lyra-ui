import '@aceshooting/lyra-ui/theme.css';
import '../src/xlsx/editor.js';
import { registerLyraLocale } from '@aceshooting/lyra-ui';
import { XLSX_EDITOR_STRINGS } from '../src/xlsx/strings.js';
import { editorWorkbook, largeWorkbook, macroWorkbook } from './xlsx-editor-fixtures.js';

const violations: string[] = [];
document.addEventListener('securitypolicyviolation', event => { violations.push(`${event.violatedDirective} ${event.sourceFile ?? ''}`); });

const test = {
  fixture: (name: 'editor' | 'large' | 'macros'): Uint8Array => name === 'large' ? largeWorkbook() : name === 'macros' ? macroWorkbook() : editorWorkbook(),
  violations,
  strings: XLSX_EDITOR_STRINGS,
  registerLyraLocale,
};
declare global { interface Window { __xlsxTest: typeof test } }
window.__xlsxTest = test;
