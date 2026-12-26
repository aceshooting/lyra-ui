import { html, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import type { ChatMessage } from '../../../ai/types.js';
import { firstByIdentity } from '../../../internal/collection-identity.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { defineElement } from '../../../internal/prefix.js';
import { LyraAgentWorkspace as Workspace } from './agent-workspace.class.js';
import './agent-workspace-panels.js';
import '../../lr-chat-viewport.js';
export type {} from '../../lr-chat-message.js';
export type {} from '../../lr-chat-composer.js';
export type {} from '../../lr-empty.js';
export type {} from '../../lr-markdown-core.js';

/** Registers the workspace with Markdown Core for text messages and ordered text parts. */
export class LyraAgentWorkspace extends Workspace {
  protected override renderMessageBody(message: ChatMessage): TemplateResult {
    const texts = firstByIdentity(message.parts ?? [], part => part.id)
      .flatMap(part => part.type === 'text' && typeof part.text === 'string' ? [{ id: part.id, text: part.text, streaming: part.state === 'streaming' }] : []);
    const contents = texts.length ? texts : [{ id: '', text: message.text ?? '', streaming: message.status === 'streaming' }];
    return html`${repeat(contents, content => content.id, content => html`<lr-markdown-core
      .content=${content.text}
      .streaming=${content.streaming}
      .strings=${this.strings}
      .streamingRender=${this.streamingRender}
      .withoutImages=${this.withoutImages}
      .fenceRenderers=${this.fenceRenderers}
      @lr-highlight-activate=${this.stopOwnedEvent}
      @lr-text-select=${this.stopOwnedEvent}
      @lr-anchor-result=${this.stopOwnedEvent}
    ></lr-markdown-core>`)}`;
  }
}
defineLazyChildren('agent-workspace-shell', {
  'chat-message': () => import('../../lr-chat-message.js'),
  'chat-composer': () => import('../../lr-chat-composer.js'),
  empty: () => import('../../lr-empty.js'),
  'markdown-core': () => import('../../lr-markdown-core.js'),
});
defineElement('agent-workspace', LyraAgentWorkspace);
