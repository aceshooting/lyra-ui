export * from './data/kanban/kanban.class.js';
import { LyraKanban } from './data/kanban/kanban.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('kanban', LyraKanban);
