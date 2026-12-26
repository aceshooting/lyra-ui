export type {} from './lr-copy-button.js';
export type {} from './lr-message-feedback.js';
export type { MessageFeedbackSubmitDetail, MessageFeedbackValue } from './conversation/message-feedback/message-feedback.class.js';
export type { LyraClipboardWriteFailure, LyraClipboardWriteSuccess } from '../internal/clipboard.js';
export * from './conversation/message-actions/message-actions.class.js';
export * from '../internal/toolbar-actions.js';
import { LyraMessageActions } from './conversation/message-actions/message-actions.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
// The lean icon-button entry: the built-in actions slot this component's own glyphs, so they must
// not drag lr-icon (and its unreachable sanitizer chunk) into a consumer's graph.
// policy-allow(component-dependency: lr-icon): this entry composes <lr-icon-button> through its
// LEAN registration entry, which deliberately registers only that tag. <lr-icon> is reachable from
// lr-icon-button's class module only when its `icon`/`src` attribute is set, and this component
// never sets either -- it slots the regenerate/edit glyphs instead. Registering <lr-icon>
// here would put the icon implementation plus its unreachable sanitizer chunk back into every
// consumer's graph, which is exactly what the lean entry exists to avoid -- see
// icon-button-register.ts's own header comment for the full trade.
import './forms/icon-button/icon-button-register.js';
defineLazyChildren('message-actions', {
  'copy-button': () => import('./lr-copy-button.js'),
  'message-feedback': () => import('./lr-message-feedback.js'),
});
defineElement('message-actions', LyraMessageActions);
