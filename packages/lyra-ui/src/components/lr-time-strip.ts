export * from './data/time-strip/time-strip.class.js';
import { LyraTimeStrip } from './data/time-strip/time-strip.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('time-strip', LyraTimeStrip);
