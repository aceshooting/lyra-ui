export * from './forms/transfer-list/transfer-list.class.js';
import { LyraTransferList } from './forms/transfer-list/transfer-list.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('transfer-list', LyraTransferList);
