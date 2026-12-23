export * from './forms/editable/editable.class.js';
import { LyraEditable } from './forms/editable/editable.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('editable', LyraEditable);
