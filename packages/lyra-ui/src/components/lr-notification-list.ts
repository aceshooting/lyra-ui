export * from './overlays/notification-list/notification-list.class.js';
import './lr-badge.js';
import './lr-button.js';
import './lr-relative-time.js';
import { LyraNotificationList } from './overlays/notification-list/notification-list.class.js';
import { defineElement } from '../internal/prefix.js';
defineElement('notification-list', LyraNotificationList);
