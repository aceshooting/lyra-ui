// policy-allow(component-dependency: lr-icon): the composed <lr-icon-button> reaches this graph
// through its LEAN registration entry, which deliberately registers only that tag. <lr-icon> is
// reachable from lr-icon-button's class module only when its `icon`/`src` attribute is set, and
// nothing here sets either -- every composed icon button slots its own SVG. Registering <lr-icon>
// here would put the icon implementation plus its unreachable sanitizer chunk back into every
// consumer's graph, which is exactly what the lean entry exists to avoid -- see
// icon-button-register.ts's own header comment for the full trade.
export type { ContextMeterTone } from './data/context-meter/context-meter.class.js';
export type { LyraCitationBadgeEventMap } from './retrieval/citation-badge/citation-badge.class.js';
export type { LyraCopyButtonEventMap } from './utility/copy-button/copy-button.class.js';
export type { LyraExportButtonEventMap, LyraExportFormatOption } from './utility/export-button/export-button.class.js';
export * from './agent-tools/context-inspector/context-inspector.class.js';
export type {} from './lr-context-meter.js';
export type {} from './lr-copy-button.js';
export type {} from './lr-export-button.js';
export type {} from './lr-citation-badge.js';
export type {} from './lr-empty.js';
import { LyraContextInspector } from './agent-tools/context-inspector/context-inspector.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
// Register the empty-state, meter/toolbar, and citation sub-tags on first use.
defineLazyChildren('context-inspector', {
  'context-meter': () => import('./lr-context-meter.js'),
  'copy-button': () => import('./lr-copy-button.js'),
  'export-button': () => import('./lr-export-button.js'),
  'citation-badge': () => import('./lr-citation-badge.js'),
  empty: () => import('./lr-empty.js'),
});
defineElement('context-inspector', LyraContextInspector);
