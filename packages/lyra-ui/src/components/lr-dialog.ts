export * from './overlays/dialog/dialog.class.js';
import { LyraDialog } from './overlays/dialog/dialog.class.js';
import { defineElement } from '../internal/prefix.js';
defineElement('dialog', LyraDialog);
