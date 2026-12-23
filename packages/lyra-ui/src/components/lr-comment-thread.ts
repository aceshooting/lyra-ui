export * from './conversation/comment-thread/comment-thread.class.js';
import { LyraCommentThread } from './conversation/comment-thread/comment-thread.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('comment-thread', LyraCommentThread);
