export type {} from './lr-markdown.js';
export * from './forms/markdown-editor/markdown-editor.class.js';
import { LyraMarkdownEditor } from './forms/markdown-editor/markdown-editor.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
// The preview renderer registers on the first preview, so a write-only editor never loads it.
defineLazyChildren('markdown-editor', {
  markdown: () => import('./lr-markdown.js'),
});
defineElement('markdown-editor', LyraMarkdownEditor);
