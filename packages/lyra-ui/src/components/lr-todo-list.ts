export type {} from './lr-icon.js';
export * from './data/todo-list/todo-list.class.js';
import { LyraTodoList } from './data/todo-list/todo-list.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';

defineLazyChildren('todo-list', {
  icon: () => import('./lr-icon.js'),
});
defineElement('todo-list', LyraTodoList);
