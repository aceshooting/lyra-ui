import { defineElement } from '../internal/prefix.js';
import { LyraDrawer } from './overlays/drawer/drawer.class.js';

defineElement('drawer', LyraDrawer);
export { LyraDrawer } from './overlays/drawer/drawer.class.js';
export type { LyraDrawerPlacement } from './overlays/drawer/drawer.class.js';
