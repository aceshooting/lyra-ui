export type {} from './lr-icon.js';
export type {} from './lr-pagination.js';
export * from './utility/transfer-manager/transfer-manager.class.js';
import { LyraTransferManager } from './utility/transfer-manager/transfer-manager.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';

defineLazyChildren('transfer-manager', {
  icon: () => import('./lr-icon.js'),
  pagination: () => import('./lr-pagination.js'),
});
defineElement('transfer-manager', LyraTransferManager);
