export * from './data/gantt/gantt.class.js';
import { LyraGantt } from './data/gantt/gantt.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('gantt', LyraGantt);
