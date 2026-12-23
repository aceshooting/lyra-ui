export * from './forms/tree-select/tree-select.class.js';
import { LyraTreeSelect } from './forms/tree-select/tree-select.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('tree-select', LyraTreeSelect);
