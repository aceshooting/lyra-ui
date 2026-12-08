export type {} from './lr-icon.js';
export * from './conversation/suggestion-chips/suggestion-chips.class.js';
import { LyraSuggestionChips } from './conversation/suggestion-chips/suggestion-chips.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
import './lr-scroller.js';
defineLazyChildren('suggestion-chips', {
  icon: () => import('./lr-icon.js'),
});
defineElement('suggestion-chips', LyraSuggestionChips);
