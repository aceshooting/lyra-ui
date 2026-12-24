export * from './layout/bottom-nav/bottom-nav.class.js';
import { LyraBottomNav } from './layout/bottom-nav/bottom-nav.class.js';
import { defineElement } from '../internal/prefix.js';
import './lr-app-rail-item.js';
defineElement('bottom-nav', LyraBottomNav);
