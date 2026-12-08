export type { ApprovalAction, ApprovalDecision } from './agent-tools/approval-state.js';
export type { ApprovalWaitUntil } from '../internal/approval-wait-until.js';
export * from './agent-tools/confirm-bar/confirm-bar.class.js';
import { LyraConfirmBar } from './agent-tools/confirm-bar/confirm-bar.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
import './lr-live-region.js';
import './lr-button.js';
defineLazyChildren('confirm-bar', {
  details: () => import('./lr-details.js'),
  'json-viewer': () => import('./lr-json-viewer.js'),
});
defineElement('confirm-bar', LyraConfirmBar);
