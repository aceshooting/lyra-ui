import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { LyraComment } from './comment-thread-model.js';
import '../../lr-comment-thread.js';

const sampleComments: readonly LyraComment[] = [
  {
    id: 'c1',
    author: 'Ada Lovelace',
    authorBadge: 'Maintainer',
    timestamp: '2026-04-12T10:15:00Z',
    body: 'Should we guard the cache eviction path against concurrent writes?\nA monotonic generation counter would keep retries idempotent.',
    reactions: [
      { emoji: '👍', label: 'Thumbs up', count: 3, reacted: true },
      { emoji: '👀', label: 'Looking', count: 1, reacted: false },
    ],
    editable: true,
    deletable: true,
  },
  {
    id: 'c2',
    parentId: 'c1',
    author: 'Grace Hopper',
    avatarInitials: 'GH',
    timestamp: '2026-04-12T10:22:00Z',
    body: 'Agreed — I updated the write path and added a regression test.',
    edited: true,
    reactions: [{ emoji: '🎉', label: 'Celebrate', count: 2, reacted: false }],
    editable: true,
  },
  {
    id: 'c3',
    parentId: 'c2',
    author: 'Linus Torvalds',
    timestamp: '2026-04-12T10:30:00Z',
    body: 'Looks clean. Ready to merge once CI is green.',
  },
];

const meta: Meta = {
  title: 'Conversation & Chat/Comment Thread',
  component: 'lr-comment-thread',
  tags: ['autodocs'],
};

export default meta;

export const Default: StoryObj = {
  render: () => html`
    <lr-comment-thread
      allow-resolve
      .comments=${sampleComments}
    >
      <code slot="anchor">src/cache/store.ts:142</code>
    </lr-comment-thread>
  `,
};

export const Resolved: StoryObj = {
  render: () => html`
    <lr-comment-thread
      resolved
      allow-resolve
      .comments=${sampleComments}
    ></lr-comment-thread>
  `,
};

/** Asks before a comment is deleted; "Cancel" keeps it. */
export const ConfirmDelete: StoryObj = {
  render: () => html`
    <lr-comment-thread
      .comments=${sampleComments.map((comment) => ({ ...comment, deletable: true }))}
      @lr-comment-delete-request=${(event: Event) => {
        if (!window.confirm('Delete this comment?')) event.preventDefault();
      }}
    ></lr-comment-thread>
  `,
};

export const Empty: StoryObj = {
  render: () => html`
    <lr-comment-thread placeholder="Start a review thread…"></lr-comment-thread>
  `,
};

export const ReadOnly: StoryObj = {
  render: () => html`
    <lr-comment-thread readonly .comments=${sampleComments}></lr-comment-thread>
  `,
};
