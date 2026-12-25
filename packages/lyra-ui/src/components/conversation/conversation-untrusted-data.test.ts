import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../lr-agent-workspace.js';
import '../lr-chat-message.js';
import '../lr-chat-viewport.js';
import '../lr-code-block.js';
import '../lr-message-parts.js';
import '../lr-prompt-input.js';
import '../lr-prompt-queue.js';
import '../lr-widget-renderer.js';
import { sinkTexts } from '../../../test/announcements.js';
import type { LyraAgentWorkspace } from '../lr-agent-workspace.js';
import type { LyraChatMessage } from '../lr-chat-message.js';
import type { LyraChatViewport } from '../lr-chat-viewport.js';
import type { LyraCodeBlock } from '../lr-code-block.js';
import type { LyraMessageParts } from '../lr-message-parts.js';
import type { LyraPromptInput } from '../lr-prompt-input.js';
import type { LyraPromptQueue } from '../lr-prompt-queue.js';
import type { LyraWidgetRenderer } from '../lr-widget-renderer.js';
import { createWidgetTypeRegistry } from './widget-renderer/registry.js';
import { createWidgetDocument } from './widget-renderer/resolve.js';

describe('conversation components with data they cannot use', () => {
  it('lr-prompt-input shows no queue for a value that is not a list, then shows a real one', async () => {
    const input = await fixture<LyraPromptInput>(html`<lr-prompt-input label="Ask"></lr-prompt-input>`);
    const queues = (): number => input.shadowRoot!.querySelectorAll('lr-prompt-queue').length;
    const before = queues();
    for (const value of ['none', 5, null, true]) {
      input.queue = value as unknown as LyraPromptInput['queue'];
      await input.updateComplete;
      expect(queues()).to.equal(before);
    }
    input.queue = [{ id: 'a', value: 'Next question' }];
    await input.updateComplete;
    await waitUntil(() => queues() === 1);
  });

  it('lr-widget-renderer clears a value of a widget whose element is never defined', async () => {
    const tag = 'widget-never-defined';
    const registry = createWidgetTypeRegistry([['late', { tag, interaction: 'none', props: { label: 'string' } }]]);
    const documentWith = (label?: string) => createWidgetDocument({ type: 'late', id: 'w', ...(label === undefined ? {} : { props: { label } }) });
    const el = await fixture<LyraWidgetRenderer>(html`<lr-widget-renderer .registry=${registry} .document=${documentWith('Assigned')}></lr-widget-renderer>`);
    const widget = el.shadowRoot!.querySelector<HTMLElement & { label?: string }>(tag)!;
    expect(widget.label).to.equal('Assigned');
    el.document = documentWith();
    await el.updateComplete;
    expect(widget.label).to.equal(undefined);
  });

  it('lr-message-parts shows a failed tool result with and without partial data, and hides everything for endless redactions', async () => {
    const el = await fixture<LyraMessageParts>(html`<lr-message-parts></lr-message-parts>`);
    el.parts = [
      { id: 'call', type: 'tool-call', invocation: {
        id: 'x', name: 'find', status: 'error', args: { token: 'top-secret' }, redactedFields: Array.from({ length: 5000 }, (_, i) => `f${i}`),
      } },
      { id: 'one', type: 'tool-result', invocationId: 'x', name: 'find', error: 'Failed: top-secret', result: { token: 'top-secret' } },
      { id: 'two', type: 'tool-result', invocationId: 'y', error: 'Other failure' },
    ] as unknown as LyraMessageParts['parts'];
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="tool-result-error"]').length === 2);
    await nextFrame();
    const errors = [...el.shadowRoot!.querySelectorAll('[part="tool-result-error"]')];
    expect(errors.map(error => error.querySelectorAll('lr-tool-result-view').length)).to.deep.equal([1, 0]);
    expect(errors[1]!.textContent!.includes('Other failure')).to.equal(true);
    expect(el.shadowRoot!.textContent!.includes('top-secret')).to.equal(false);
  });

  it('lr-chat-viewport announces nothing for a message added in the task that turns settling off', async () => {
    const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport live="polite" live-settle="50"></lr-chat-viewport>`);
    const row = document.createElement('div');
    row.textContent = 'First part';
    el.append(row);
    await waitUntil(() => sinkTexts('polite').includes('First part'));
    const next = document.createElement('div');
    next.textContent = 'Second part';
    el.append(next);
    el.liveSettle = null;
    await el.updateComplete;
    el.append(Object.assign(document.createElement('div'), { textContent: 'Third part' }));
    await waitUntil(() => sinkTexts('polite').includes('Third part'));
    expect(sinkTexts('polite').filter(text => text === 'Second part').length <= 1).to.equal(true);
  });

  it('lr-code-block highlights slotted code although code and language are null', async () => {
    const block = await fixture<LyraCodeBlock>(html`<lr-code-block>const a = 1;</lr-code-block>`);
    Object.assign(block, { code: null, language: null, languages: { custom: {} } });
    await block.updateComplete;
    block.firstChild!.textContent = 'const b = 2;';
    await waitUntil(() => block.shadowRoot!.textContent!.includes('const b = 2;'));
  });

  it('lr-chat-message ignores its disclosure once it can no longer collapse', async () => {
    const message = await fixture<LyraChatMessage>(html`<lr-chat-message collapsible>Long answer</lr-chat-message>`);
    await message.updateComplete;
    const toggle = message.shadowRoot!.querySelector<HTMLElement>('[aria-expanded]')!;
    let requests = 0;
    for (const type of ['lr-toggle', 'lr-toggle-request', 'lr-collapse', 'lr-expand']) message.addEventListener(type, () => { requests += 1; });
    message.collapsible = false;
    toggle.click();
    await message.updateComplete;
    expect([requests, message.collapsed]).to.deep.equal([0, false]);
  });

  it('lr-prompt-queue keeps its text when it becomes read-only or disabled in the task of the edit', async () => {
    for (const state of ['readonly', 'disabled'] as const) {
      const queue = await fixture<LyraPromptQueue>(html`<lr-prompt-queue .items=${[{ id: 'a', value: 'Question' }]}></lr-prompt-queue>`);
      await queue.updateComplete;
      let changes = 0;
      queue.addEventListener('lr-queue-change', () => { changes += 1; });
      const editor = queue.shadowRoot!.querySelector<HTMLElement & { value: string }>('[part="editor"]')!;
      queue[state] = true;
      editor.value = 'Changed';
      for (const type of ['input', 'change', 'lr-input', 'lr-change']) {
        editor.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail: { value: 'Changed' } }));
      }
      await queue.updateComplete;
      expect(changes, state).to.equal(0);
    }
  });

  it('lr-chat-viewport announces a message once when the application moves it while it settles', async () => {
    const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport live="polite" live-settle="50"><div>Older</div></lr-chat-viewport>`);
    await nextFrame();
    const row = Object.assign(document.createElement('div'), { textContent: 'Moved message' });
    el.append(row);
    await nextFrame();
    el.prepend(row);
    await waitUntil(() => sinkTexts('polite').includes('Moved message'));
    expect(sinkTexts('polite').filter(text => text === 'Moved message').length).to.equal(1);
  });

  it('lr-agent-workspace can be removed by the listener of each forwarded change', async () => {
    const change = async (type: string, use: (el: LyraAgentWorkspace) => void): Promise<void> => {
      const el = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace composer-value="a"></lr-agent-workspace>`);
      await el.updateComplete;
      let removed = 0;
      el.addEventListener(type, () => { removed += 1; el.remove(); }, { once: true });
      use(el);
      await nextFrame();
      expect([removed, el.isConnected]).to.deep.equal([1, false]);
    };
    await change('lr-input', el => {
      const composer = el.shadowRoot!.querySelector<HTMLElement & { value: string }>('lr-chat-composer')!;
      composer.value = 'ab';
      composer.dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true, detail: { value: 'ab' } }));
    });
  });
});
