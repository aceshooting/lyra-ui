import { defineElement } from '../internal/prefix.js';
import { LyraSheet } from './overlays/sheet/sheet.class.js';

defineElement('sheet', LyraSheet);
export { LyraSheet } from './overlays/sheet/sheet.class.js';
export type {
  LyraSheetCloseSource,
  LyraSheetEventMap,
  LyraSheetPlacement,
  LyraSheetRequestCloseDetail,
  LyraSheetSnapChangeDetail,
} from './overlays/sheet/sheet.class.js';
