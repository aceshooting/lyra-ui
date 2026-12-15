export * from './forms/rich-text-editor/rich-text-editor.class.js';
import { LyraRichTextEditor } from './forms/rich-text-editor/rich-text-editor.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('rich-text-editor', LyraRichTextEditor);
