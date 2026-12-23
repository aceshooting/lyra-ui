export * from './overlays/action-bar/action-bar.class.js';
import { LyraActionBar } from './overlays/action-bar/action-bar.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('action-bar', LyraActionBar);
