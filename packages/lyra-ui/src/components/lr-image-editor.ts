import { defineLazyChildren } from '../internal/lazy-children.js';
export * from './media/image-editor/image-editor.class.js';
import { LyraImageEditor } from './media/image-editor/image-editor.class.js';
import { defineElement } from '../internal/prefix.js';

defineLazyChildren('image-editor', { 'number-input': () => import('./lr-number-input.js') });
defineElement('image-editor', LyraImageEditor);
