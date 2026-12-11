export * from './data/scheduler/scheduler.class.js';
import { LyraScheduler } from './data/scheduler/scheduler.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('scheduler', LyraScheduler);
