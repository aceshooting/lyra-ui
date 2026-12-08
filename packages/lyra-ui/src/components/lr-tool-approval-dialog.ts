export type {} from './lr-json-viewer.js';
export type { ApprovalAction, ApprovalDecision } from './agent-tools/approval-state.js';
export type { ApprovalWaitUntil } from '../internal/approval-wait-until.js';
export * from './agent-tools/tool-approval-dialog/tool-approval-dialog.class.js';
import { LyraToolApprovalDialog } from './agent-tools/tool-approval-dialog/tool-approval-dialog.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
import './lr-button.js';
defineLazyChildren('tool-approval-dialog', {
  'json-viewer': () => import('./lr-json-viewer.js'),
});
defineElement('tool-approval-dialog', LyraToolApprovalDialog);
