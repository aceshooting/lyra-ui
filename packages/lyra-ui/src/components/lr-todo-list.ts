import './lr-icon.js';
export * from './data/todo-list/todo-list.class.js';
import { LyraTodoList } from './data/todo-list/todo-list.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('todo-list', LyraTodoList);
