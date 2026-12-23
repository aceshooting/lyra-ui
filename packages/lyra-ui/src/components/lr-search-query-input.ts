export * from './forms/search-query-input/search-query-input.class.js';
import { LyraSearchQueryInput } from './forms/search-query-input/search-query-input.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('search-query-input', LyraSearchQueryInput);
