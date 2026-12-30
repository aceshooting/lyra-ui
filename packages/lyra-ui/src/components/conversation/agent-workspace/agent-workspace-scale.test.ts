import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';
import '../../lr-agent-workspace.js';
import type { LyraAgentWorkspace } from './agent-workspace.class.js';

it('retains newest tools and maps unread source positions through the retained message tail', async function () {
  this.timeout(30000); // Budget for a heavily loaded multi-browser host; the asserted bounds are unchanged.
  for (const property of ['messages', 'tools']) expectDevWarning(collectionTruncationWarningKey('lr-agent-workspace', property));
  const messages = Array.from({ length: 12000 }, (_, i) => ({ id: `m${i}`, role: 'assistant', text: '' }));
  Object.defineProperty(messages, '11990', { get: () => { throw new Error('must not read accessor'); } });
  messages[11992] = { ...messages[11991]! };
  const tools = Array.from({ length: 12000 }, (_, i) => ({ id: `t${i}`, name: `Tool ${i}`, args: {}, status: 'success' }));
  const host = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace without-composer .messages=${messages} .tools=${tools} .unreadStartIndex=${11995}><div slot="details">Custom</div></lr-agent-workspace>`);
  const viewport = host.shadowRoot!.querySelector('lr-chat-viewport') as HTMLElement & { unreadStartIndex: number };
  expect(viewport.unreadStartIndex).to.equal(495);
  expect(host.tools.at(-1)?.id).to.equal('t11999');
  host.unreadStartIndex = 0; await host.updateComplete; expect(viewport.unreadStartIndex).to.equal(0);
  host.unreadStartIndex = 12000; await host.updateComplete; expect(viewport.unreadStartIndex).to.equal(500);
  const loss = publicCollectionTruncation(host, 'messages')!;
  expect(host.shadowRoot!.querySelector('[part="input-limit"]')?.textContent ?? '').to.contain('12,000');
  recordScaleMeasurement('lr-agent-workspace', 'n=12000 source offsets', { retained: loss.retained, mounted: host.shadowRoot!.querySelectorAll('lr-chat-message').length });
});

it('says that the transcript shows the newest 500 messages, and announces it once', async function () {
  this.timeout(30000); // As above: every step mounts or renders 500 messages.
  const messages = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `m${i}`, role: 'assistant' as const, text: '' }));
  const host = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace without-composer .messages=${messages(500)}></lr-agent-workspace>`);
  const notice = () => host.shadowRoot!.querySelector('[part="input-limit"]')?.textContent ?? null;
  const announced: string[] = [];
  const sink = (host as unknown as { inputAnnouncements: { announcePolite(text: string): void } }).inputAnnouncements;
  const announce = sink.announcePolite.bind(sink);
  sink.announcePolite = (text) => { announced.push(text); announce(text); };
  expect(notice()).to.equal(null);
  for (const count of [501, 502]) { host.messages = messages(count); await host.updateComplete; }
  expect(notice()).to.equal('Conversation: only 500 of 502 entries are retained.');
  expect(announced).to.deep.equal(['Conversation: only 500 of 501 entries are retained.']);
  host.messages = messages(3); await host.updateComplete;
  expect(notice()).to.equal(null);
});

it('announces only the notices that are new', async function () {
  this.timeout(30000); // As above.
  expectDevWarning(collectionTruncationWarningKey('lr-agent-workspace', 'selectedRetrievalChunkIds'));
  const messages = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `m${i}`, role: 'assistant' as const, text: '' }));
  const host = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace without-composer retrieval-loading .messages=${messages(500)}></lr-agent-workspace>`);
  const announced: string[] = [];
  (host as unknown as { inputAnnouncements: { announcePolite(text: string): void } }).inputAnnouncements.announcePolite = (text) => { announced.push(text); };
  host.selectedRetrievalChunkIds = Array.from({ length: 10_001 }, (_, i) => String(i)); await host.updateComplete;
  for (const count of [501, 502]) { host.messages = messages(count); await host.updateComplete; }
  expect(announced).to.deep.equal([
    'Retrieved context: only 10,000 of 10,001 entries are retained.',
    'Conversation: only 500 of 501 entries are retained.',
  ]);
});

it('does not evaluate assigned slot fallbacks and restores them after removal and reconnect', async () => {
  const host = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace without-composer .messages=${[{ id: 'm', role: 'assistant', text: '' }]} .tools=${[{ id: 't', name: 'Tool', args: {}, status: 'success' }]}><div slot="messages">Custom messages</div><div slot="details">Custom details</div></lr-agent-workspace>`);
  expect(host.shadowRoot!.querySelectorAll('lr-chat-message,lr-tool-timeline').length).to.equal(0);
  host.querySelector('[slot="messages"]')!.remove(); host.querySelector('[slot="details"]')!.remove();
  await nextFrame(); await host.updateComplete;
  expect(host.shadowRoot!.querySelectorAll('lr-chat-message,lr-tool-timeline').length).to.equal(2);
  const parent = host.parentElement!; host.remove();
  const replacement = document.createElement('div'); replacement.slot = 'messages'; host.append(replacement); parent.append(host);
  await nextFrame(); await host.updateComplete;
  expect(host.shadowRoot!.querySelectorAll('lr-chat-message').length).to.equal(0);
});

it('does not repeat a visible localized notice when a second collection reaches its limit', async function () {
  this.timeout(30000); // Each change renders the newest 500 messages.
  expectDevWarning(collectionTruncationWarningKey('lr-agent-workspace', 'selectedRetrievalChunkIds'));
  const strings = { agentWorkspaceInputLimit: 'Retained part of the input.' };
  const host = await fixture<LyraAgentWorkspace>(html`<lr-agent-workspace without-composer retrieval-loading .strings=${strings}></lr-agent-workspace>`);
  const announced: string[] = [];
  (host as unknown as { inputAnnouncements: { announcePolite(text: string): void } }).inputAnnouncements.announcePolite = (text) => { announced.push(text); };
  for (const count of [501, 502]) {
    host.messages = Array.from({ length: count }, (_, i) => ({ id: `m${i}`, role: 'assistant' as const, text: '' }));
    await host.updateComplete;
  }
  const ids = Array.from({ length: 10_001 }, (_, i) => String(i));
  host.selectedRetrievalChunkIds = ids;
  await host.updateComplete;
  const notes = () => [...host.shadowRoot!.querySelectorAll('[part="input-limit"]')].map(note => note.textContent);
  expect(notes()).to.deep.equal([strings.agentWorkspaceInputLimit]);
  expect(announced).to.deep.equal([strings.agentWorkspaceInputLimit]);
  host.messages = [];
  host.selectedRetrievalChunkIds = [];
  await host.updateComplete;
  expect(notes()).to.deep.equal([]);
  host.selectedRetrievalChunkIds = ids;
  await host.updateComplete;
  expect(announced).to.deep.equal([strings.agentWorkspaceInputLimit, strings.agentWorkspaceInputLimit]);
});
