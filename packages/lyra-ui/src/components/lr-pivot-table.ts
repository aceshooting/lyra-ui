export * from './data/pivot-table/pivot-table.class.js';
import { LyraPivotTable } from './data/pivot-table/pivot-table.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('pivot-table', LyraPivotTable);
