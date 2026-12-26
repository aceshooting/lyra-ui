export * from './media/barcode-scanner/barcode-scanner.class.js';
import { LyraBarcodeScanner } from './media/barcode-scanner/barcode-scanner.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('barcode-scanner', LyraBarcodeScanner);
