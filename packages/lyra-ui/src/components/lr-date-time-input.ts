import './lr-date-input.js';
import './lr-time-input.js';
export * from './forms/date-time-input/date-time-input.class.js';
import { LyraDateTimeInput } from './forms/date-time-input/date-time-input.class.js';
import { defineElement } from '../internal/prefix.js';
defineElement('date-time-input', LyraDateTimeInput);
