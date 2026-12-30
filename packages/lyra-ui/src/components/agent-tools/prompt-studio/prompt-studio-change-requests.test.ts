import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-prompt-studio.js';
import type { LyraPromptStudio } from '../../lr-prompt-studio.js';
import { messages, versions, reorderMessages } from '../../../../test/prompt-studio-fixtures.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';

it('does not propose or accept a message that cannot fit before Add repaints', async function () {
  this.timeout(60_000); // It mounts 10,000 message editors to reach the limit.
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio></lr-prompt-studio>`);
  const add = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="add-message"]')!;
  const events: string[] = [];
  el.addEventListener('lr-change-request', () => events.push('request'));
  el.addEventListener('lr-change', () => events.push('change'));
  expectDevWarning(collectionTruncationWarningKey('lr-prompt-studio', 'messages'));
  // Click the current button during the same turn as a host replacement.
  el.messages = Array.from({ length: 10_000 }, (_, index) => ({ id: String(index), role: 'user' as const, content: '' }));
  const full = el.messages;
  add.click();
  const unchanged = el.messages === full;
  await el.updateComplete;
  expect(add.disabled).to.equal(true);
  el.messages = messages;
  await el.updateComplete;
  expect(add.disabled).to.equal(false);
  expect(full.length).to.equal(10_000);
  expect(events).to.deep.equal([]);
  expect(unchanged).to.equal(true);
  add.click();
  expect(events).to.deep.equal(['request', 'change']);
  expect(el.messages.length).to.equal(messages.length + 1);
});


it('notifies accepted prompt state only after its cancelable request', async () => {
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio .messages=${messages}></lr-prompt-studio>`);
  const seen: string[] = [];
  el.addEventListener('lr-change-request', (event) => {
    seen.push('request');
    expect(event.cancelable).to.equal(true);
    expect(el.messages[0]!.content).to.equal(messages[0]!.content);
    expect(Object.isFrozen((event as CustomEvent).detail.messages)).to.equal(true);
  });
  el.addEventListener('lr-change', (event) => {
    seen.push('change');
    expect(event.cancelable).to.equal(false);
    expect(el.messages[0]!.content).to.equal('Accepted text');
    event.preventDefault();
    expect(event.defaultPrevented).to.equal(false);
  });
  const textarea = el.shadowRoot!.querySelector('textarea')!;
  textarea.value = 'Accepted text';
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  expect(seen).to.deep.equal(['request', 'change']);
});

it('does not overwrite host prompt state or recurse during a change request', async () => {
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio .messages=${messages}></lr-prompt-studio>`);
  const textarea = el.shadowRoot!.querySelector('textarea')!;
  let requests = 0;
  let changes = 0;
  el.addEventListener('lr-change-request', () => {
    requests++;
    if (requests === 1) textarea.dispatchEvent(new Event('input', { bubbles: true }));
    el.messages = [{ id: 'host', role: 'user', content: 'Host replacement' }];
  });
  el.addEventListener('lr-change', () => changes++);
  textarea.value = 'Proposed text';
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  expect(requests).to.equal(1);
  expect(changes).to.equal(0);
  expect(el.messages.map(message => message.content)).to.deep.equal(['Host replacement']);
});


it('restores every native prompt field after a veto without an accepted notification', async () => {
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio .messages=${messages} .variables=${[{ name: 'audience', value: 'developers' }]}></lr-prompt-studio>
  `);
  let changes = 0;
  let requests = 0;
  el.addEventListener('lr-change-request', event => { requests++; event.preventDefault(); });
  el.addEventListener('lr-change', () => changes++);
  const fields = [...el.shadowRoot!.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    '[part="message-role"], [part="message-content"], [part="variable"] input',
  )];
  for (const field of fields) {
    const accepted = field.value;
    field.value = field.localName === 'select' ? 'tool' : 'Rejected';
    field.dispatchEvent(new Event(field.localName === 'select' ? 'change' : 'input', { bubbles: true }));
    await el.updateComplete;
    expect(field.value).to.equal(accepted);
  }
  expect(requests).to.equal(fields.length);
  expect(changes).to.equal(0);
});

it('guards stale save, run, version, and reorder actions and preserves messages identity on variable edits', async () => {
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio
    reorderable
    .messages=${reorderMessages}
    .variables=${[{ name: 'audience', value: 'team' }]}
    .versions=${versions}
  ></lr-prompt-studio>`);
  let events = 0;
  for (const name of ['lr-save', 'lr-run', 'lr-version-select']) el.addEventListener(name, () => { events += 1; });
  const save = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="save"]')!;
  const run = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="run"]')!;
  const version = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="version"]')!;
  el.disabled = true;
  save.click();
  run.click();
  version.click();
  el.disabled = false;
  el.running = true;
  run.click();
  el.running = false;
  el.versions = [{ id: 'v2', label: 'Staging', messages }];
  version.click();
  expect(events).to.equal(0);

  await el.updateComplete;
  let reordered = 0;
  el.addEventListener('lr-message-reorder-request', () => { el.reorderable = false; }, { once: true });
  el.addEventListener('lr-change', () => { reordered += 1; }, { once: true });
  el.shadowRoot!.querySelector<HTMLButtonElement>('[data-message-id="system"] [part="move-message-down"]')!.click();
  expect(reordered).to.equal(0);
  expect(el.messages.map((message) => message.id)).to.deep.equal(['system', 'user', 'assistant']);

  const messagesBefore = el.messages;
  const variableValue = el.shadowRoot!.querySelectorAll<HTMLInputElement>('[part="variable"] input')[1]!;
  variableValue.value = 'engineers';
  variableValue.dispatchEvent(new InputEvent('input', { bubbles: true }));
  await el.updateComplete;
  expect(el.messages).to.equal(messagesBefore);
  expect(el.variables[0]!.value).to.equal('engineers');
  expect(el.shadowRoot!.querySelector('[part="remove-message"] svg')).to.exist;
});

it('aborts state mutation and lr-change when a request listener disconnects the studio', async () => {
  const editEl = await fixture<LyraPromptStudio>(html`<lr-prompt-studio .messages=${messages}></lr-prompt-studio>`);
  let editChanges = 0;
  editEl.addEventListener('lr-change-request', () => editEl.remove(), { once: true });
  editEl.addEventListener('lr-change', () => { editChanges += 1; });
  const textarea = editEl.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="message-content"]')!;
  textarea.value = 'Detached edit';
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  await editEl.updateComplete;
  expect(editChanges).to.equal(0);
  expect(editEl.messages[0]!.content).to.equal(messages[0]!.content);
  expect(textarea.value).to.equal(messages[0]!.content);

  const moveEl = await fixture<LyraPromptStudio>(html`<lr-prompt-studio reorderable .messages=${reorderMessages}></lr-prompt-studio>`);
  let reorderChangeRequests = 0;
  let reorderChanges = 0;
  moveEl.addEventListener('lr-message-reorder-request', () => moveEl.remove(), { once: true });
  moveEl.addEventListener('lr-change-request', () => { reorderChangeRequests += 1; });
  moveEl.addEventListener('lr-change', () => { reorderChanges += 1; });
  moveEl.shadowRoot!.querySelector<HTMLButtonElement>('[data-message-id="system"] [part="move-message-down"]')!.click();
  await moveEl.updateComplete;
  expect(reorderChangeRequests).to.equal(0);
  expect(reorderChanges).to.equal(0);
  expect(moveEl.messages.map((message) => message.id)).to.deep.equal(['system', 'user', 'assistant']);
});
