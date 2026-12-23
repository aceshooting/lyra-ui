// Lean entry for conversation shells without optional run, tool, retrieval, grounding or context panels.
// Import those child registration entries when the corresponding data can be supplied.
export * from './agent-workspace.class.js';
import { LyraAgentWorkspace } from './agent-workspace.class.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { defineElement } from '../../../internal/prefix.js';
import '../../lr-chat-viewport.js';
export type {} from '../../lr-chat-message.js';
export type {} from '../../lr-markdown.js';
export type {} from '../../lr-message-parts.js';
export type {} from '../../lr-chat-composer.js';
export type {} from '../../lr-empty.js';

defineLazyChildren('agent-workspace-shell', {
  'chat-message': () => import('../../lr-chat-message.js'),
  markdown: () => import('../../lr-markdown.js'),
  'message-parts': () => import('../../lr-message-parts.js'),
  'chat-composer': () => import('../../lr-chat-composer.js'),
  empty: () => import('../../lr-empty.js'),
});
defineElement('agent-workspace', LyraAgentWorkspace);
