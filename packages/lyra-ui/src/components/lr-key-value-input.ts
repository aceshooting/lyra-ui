export * from './forms/key-value-input/key-value-input.class.js';
import { LyraKeyValueInput } from './forms/key-value-input/key-value-input.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('key-value-input', LyraKeyValueInput);
