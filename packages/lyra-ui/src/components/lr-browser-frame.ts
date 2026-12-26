export type { LyraStreamPhase } from '../internal/shared-unions.js';
export * from './agent-tools/browser-frame/browser-frame.class.js';
import { LyraBrowserFrame } from './agent-tools/browser-frame/browser-frame.class.js';
import { defineElement } from '../internal/prefix.js';
defineElement('browser-frame', LyraBrowserFrame);
