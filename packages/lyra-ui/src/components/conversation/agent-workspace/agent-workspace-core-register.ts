import { html, type TemplateResult } from 'lit';
import type { ChatMessage } from '../../../ai/types.js';
import { firstByIdentity } from '../../../internal/collection-identity.js';
import { defineElement } from '../../../internal/prefix.js';
import { LyraAgentWorkspace as Workspace } from './agent-workspace.class.js';
import './agent-workspace-panels.js';
import '../../lr-chat-viewport.js';
import '../../lr-chat-message.js';
import '../../lr-chat-composer.js';
import '../../lr-empty.js';
import '../../lr-markdown-core.js';

/** Registers the workspace with Markdown Core for text messages and ordered text parts. */
export class LyraAgentWorkspace extends Workspace {
  protected override renderMessageBody(message: ChatMessage): TemplateResult {
    const texts = firstByIdentity(message.parts ?? [], part => part.id)
      .flatMap(part => part.type === 'text' && typeof part.text === 'string' ? [part.text] : []);
    const contents = texts.length ? texts : [message.text ?? ''];
    return html`${contents.map(content => html`<lr-markdown-core
      .content=${content}
      .streamingRender=${this.streamingRender}
      @lr-render-error=${this.stopOwnedEvent}
      @lr-highlight-activate=${this.stopOwnedEvent}
      @lr-text-select=${this.stopOwnedEvent}
      @lr-anchor-result=${this.stopOwnedEvent}
    ></lr-markdown-core>`)}`;
  }
}
defineElement('agent-workspace', LyraAgentWorkspace);
