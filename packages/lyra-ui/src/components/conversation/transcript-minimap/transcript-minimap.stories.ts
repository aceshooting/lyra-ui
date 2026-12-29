import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html, type TemplateResult } from 'lit';
import '../../lr-chat-viewport.js';
import '../../lr-chat-message.js';
import '../../lr-transcript-minimap.js';
import type { TranscriptMinimapItem, TranscriptMinimapPlacement } from './transcript-minimap.class.js';

const meta: Meta = {
  title: 'Conversation/Transcript Minimap',
  component: 'lr-transcript-minimap',
  tags: ['autodocs'],
};

export default meta;

const turns = (count: number): TranscriptMinimapItem[] => Array.from({ length: count }, (_, index) => ({
  id: `turn-${index}`,
  title: index % 2 ? `Answer ${(index + 1) / 2}` : `Question ${index / 2 + 1}`,
  snippet: index % 2 ? 'The answer explains the steps one by one and ends with a short summary.' : 'What comes next?',
  role: index % 2 ? 'assistant' : 'user',
}));

const conversation = (count: number, placement: TranscriptMinimapPlacement = 'end'): TemplateResult => {
  const items = turns(count);
  return html`
    <div style=${`display:flex;flex-direction:${placement === 'end' ? 'row' : 'row-reverse'};block-size:360px`}>
      <lr-chat-viewport id="story-viewport" style="flex:1;min-inline-size:0;--lr-chat-viewport-gap:var(--lr-space-m)">
        ${items.map(item => html`<lr-chat-message message-role=${item.role!}><strong>${item.title}</strong><p>${item.snippet}</p></lr-chat-message>`)}
      </lr-chat-viewport>
      <lr-transcript-minimap for="story-viewport" show-on-touch placement=${placement} .items=${items}></lr-transcript-minimap>
    </div>
  `;
};

export const Default: StoryObj = { render: () => conversation(24) };

export const AtTheStart: StoryObj = { render: () => conversation(24, 'start') };

/** More turns than fit: neighbouring turns share a mark. */
export const SharedMarks: StoryObj = { render: () => conversation(300) };
