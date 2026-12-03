export * from './forms/input/duration-input.class.js';
import { LyraDurationInput } from './forms/input/duration-input.class.js';
import { defineElement } from '../internal/prefix.js';
defineElement('duration-input', LyraDurationInput);
