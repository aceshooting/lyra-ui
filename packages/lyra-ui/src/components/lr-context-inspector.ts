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
export type {} from './lr-citation-badge.js';
export type {} from './lr-empty.js';
import { LyraContextInspector } from './agent-tools/context-inspector/context-inspector.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
// Every view with segments shows these, so loading them later would only add requests and a second
// render.
import './lr-context-meter.js';
import './lr-copy-button.js';
import './lr-export-button.js';
// Already here; the names let a scoped registry without one of them report it as missing.
const registered = (): Promise<void> => Promise.resolve();
// The citation and empty-state sub-tags register on first use.
defineLazyChildren('context-inspector', {
  'context-meter': registered,
  'copy-button': registered,
  'export-button': registered,
  'citation-badge': () => import('./lr-citation-badge.js'),
  empty: () => import('./lr-empty.js'),
});
defineElement('context-inspector', LyraContextInspector);
