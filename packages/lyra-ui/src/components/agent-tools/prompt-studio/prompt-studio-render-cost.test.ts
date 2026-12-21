import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import '../../lr-prompt-studio.js';
import type { LyraPromptStudio, PromptStudioMessage } from '../../lr-prompt-studio.js';
import { messages } from '../../../../test/prompt-studio-fixtures.js';

it('normalizes a large message collection once per render while retaining keyed row output', async () => {
  const largeMessages: PromptStudioMessage[] = Array.from({ length: 1_000 }, (_, index) => ({
    id: `message-${index}`,
    role: 'user',
    content: `Message ${index}`,
  }));
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio reorderable .messages=${largeMessages}></lr-prompt-studio>
  `);
  const firstBefore = el.shadowRoot!.querySelector<HTMLElement>('[data-message-id="message-0"]')!;
  const seam = el as unknown as { uniqueMessages: () => PromptStudioMessage[] };
  const inherited = seam.uniqueMessages;
  let normalizations = 0;
  seam.uniqueMessages = () => {
    normalizations += 1;
    return inherited.call(el);
  };
  try {
    el.heading = 'Updated heading';
    await el.updateComplete;

    expect(normalizations).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[part="message"]').length).to.equal(1_000);
    const firstAfter = el.shadowRoot!.querySelector<HTMLElement>('[data-message-id="message-0"]')!;
    expect((firstAfter) === (firstBefore)).to.equal(true);
    expect(firstAfter.querySelector<HTMLTextAreaElement>('[part="message-content"]')!.value).to.equal('Message 0');

    normalizations = 0;
    const reordered = oneEvent(el, 'lr-message-reorder-request');
    firstAfter.querySelector<HTMLButtonElement>('[part="move-message-down"]')!.click();
    await reordered;
    await el.updateComplete;

    // One normalization validates the accepted reorder and one supplies its following render;
    // neither the change proposal nor individual rows may rescan the full collection.
    expect(normalizations).to.equal(2);
    const moved = el.shadowRoot!.querySelector<HTMLElement>('[data-message-id="message-0"]')!;
    expect((moved) === (firstBefore)).to.equal(true);
    expect(moved.querySelector<HTMLTextAreaElement>('[part="message-content"]')!.value).to.equal('Message 0');
  } finally {
    Reflect.deleteProperty(seam, 'uniqueMessages');
  }
});

it('does not re-snapshot the unchanged variables when a message is edited', async () => {
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio .messages=${messages} .variables=${[{ name: 'audience', value: 'learners' }]}></lr-prompt-studio>
  `);
  const before = el.variables;
  const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="message-content"]')!;
  textarea.value = 'Edited';
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  expect(el.messages[0]!.content).to.equal('Edited');
  expect(el.variables === before).to.equal(true);
});

it('reuses unchanged message previews while editing a different message', async () => {
  const longContent = 'Hello {{audience}}. '.repeat(40);
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio
      .messages=${[
        { id: 'long', role: 'system', content: longContent },
        { id: 'short', role: 'user', content: 'Hi {{audience}}' },
      ]}
      .variables=${[{ name: 'audience', value: 'team' }]}
    ></lr-prompt-studio>
  `);
  const original = RegExp.prototype.exec;
  let placeholderScans = 0;
  RegExp.prototype.exec = function (text: string): RegExpExecArray | null {
    if (this.source.includes('([^{}]+)')) placeholderScans++;
    return original.call(this, text);
  };
  try {
    el.heading = 'Updated heading';
    await el.updateComplete;
    expect(placeholderScans).to.equal(0);

    const short = el.shadowRoot!.querySelectorAll<HTMLTextAreaElement>('[part="message-content"]')[1]!;
    short.value = 'Updated {{audience}}';
    short.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(placeholderScans).to.be.lessThan(10);
    expect(el.shadowRoot!.querySelectorAll('[part="preview"] pre')[0]!.textContent).to.include('Hello team.');
    expect(el.shadowRoot!.querySelectorAll('[part="preview"] pre')[1]!.textContent).to.equal('Updated team');
  } finally {
    RegExp.prototype.exec = original;
  }
});

it('retires previews from older accepted edits instead of retaining the editing history', async () => {
  const content = 'Hello {{audience}}. '.repeat(40);
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio .messages=${[{ id: 'one', role: 'user', content }]}
      .variables=${[{ name: 'audience', value: 'team' }]}></lr-prompt-studio>
  `);
  const original = RegExp.prototype.exec;
  let scans = 0;
  RegExp.prototype.exec = function (text: string): RegExpExecArray | null {
    if (this.source.includes('([^{}]+)')) scans++;
    return original.call(this, text);
  };
  try {
    for (const next of ['Changed once', 'Changed twice', content]) {
      el.messages = [{ id: 'one', role: 'user', content: next }];
      await el.updateComplete;
    }
    expect(scans).to.be.greaterThan(40);
    expect(el.shadowRoot!.querySelector('[part="preview"] pre')!.textContent).to.include('Hello team.');
  } finally {
    RegExp.prototype.exec = original;
  }
});

it('keeps the shared substitution ceiling when identical message previews are reused', async () => {
  const content = '{{x}}'.repeat(6_000);
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio
      .messages=${[
        { id: 'first', role: 'system', content },
        { id: 'second', role: 'user', content },
      ]}
      .variables=${[{ name: 'x', value: 'a' }]}
    ></lr-prompt-studio>
  `);
  expect(el.shadowRoot!.querySelector('[part="preview"]')?.textContent).to.include('Preview unavailable');
});
