export * from './data/log-viewer/log-viewer.class.js';
import { LyraLogViewer } from './data/log-viewer/log-viewer.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('log-viewer', LyraLogViewer);
