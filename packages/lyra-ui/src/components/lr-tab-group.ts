// policy-allow(component-dependency: lr-icon): The optional navigation drawer slots its close SVG into the lean icon button.
import { defineLazyChildren } from '../internal/lazy-children.js';
export * from './layout/tab-group/tab-group.class.js';
import { LyraTabGroup } from './layout/tab-group/tab-group.class.js';
import { defineElement } from '../internal/prefix.js';
defineLazyChildren('tab-group', { drawer: () => import('./lr-drawer.js') });
defineElement('tab-group', LyraTabGroup);
