export * from './media/barcode/barcode.class.js';
import { LyraBarcode } from './media/barcode/barcode.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('barcode', LyraBarcode);
