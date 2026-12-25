import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-prompt-input.js';
import type { LyraPromptInput, LyraPromptInputAttachment } from './prompt-input.class.js';

const suggestions = [{ suggestionId: 'ada', label: 'Ada' }, { suggestionId: 'alan', label: 'Alan' }];

async function openSuggestions(): Promise<{ el: LyraPromptInput; input: HTMLTextAreaElement; popover: HTMLElementTagNameMap['lr-mention-popover'] }> {
  const el = await fixture<LyraPromptInput>(html`<lr-prompt-input .mentionItems=${suggestions}></lr-prompt-input>`);
  const input = el.input!;
  await focusByKeyboard(input);
  await sendKeys({ type: '@a' });
  await el.updateComplete;
  const popover = el.shadowRoot!.querySelector('lr-mention-popover')!;
  await waitUntil(() => popover.open);
  return { el, input, popover };
}

const choose = (popover: Element, suggestionId: string, index: number): boolean =>
  popover.dispatchEvent(new CustomEvent('lr-mention-select', { detail: { suggestionId, index, label: suggestionId }, bubbles: true, composed: true }));

describe('prompt input boundaries', () => {
  it('discloses queued attachments dropped beyond the shared limit', async () => {
    const attachments = Array.from({ length: 6_000 }, (_, index) => ({ id: `f${index}`, name: `File ${index}` }));
    const el = await fixture<LyraPromptInput>(html`<lr-prompt-input
      .strings=${{ promptInputCollectionLimit: 'Some prompt items are not shown' }}></lr-prompt-input>`);
    expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
    el.queue = ['one', 'two'].map((id) => ({ id, value: id, attachments }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim()).to.equal('Some prompt items are not shown');
    el.queue = [];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
  });

  it('treats malformed queues and attachments as absent', async () => {
    const el = await fixture<LyraPromptInput>(html`<lr-prompt-input .queue=${[{ id: 'one', value: 'Queued' }]}></lr-prompt-input>`);
    await waitUntil(() => el.shadowRoot!.querySelector('lr-prompt-queue') !== null);
    for (const queue of [null, 'queued', 7]) {
      (el as unknown as { queue: unknown }).queue = queue;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('lr-prompt-queue') === null, String(queue)).to.equal(true);
    }
    el.attachments = [null, { name: 'nameless' }, { attachmentId: 'a', name: 'notes.txt' }, { attachmentId: 'a', name: 'copy.txt' }] as unknown as LyraPromptInputAttachment[];
    await el.updateComplete;
    const chips = [...el.shadowRoot!.querySelectorAll('lr-attachment-chip')];
    expect(chips.length).to.equal(1);
  });

  it('ignores a choice that no longer matches the list and one made after editing was locked', async () => {
    const { el, popover } = await openSuggestions();
    choose(popover, 'ada', 1);
    choose(popover, 'missing', 9);
    expect(el.value).to.equal('@a');
    expect(popover.open).to.equal(true);
    el.readonly = true;
    choose(popover, 'ada', 0);
    expect(el.value).to.equal('@a');
    el.readonly = false;
    await el.updateComplete;
    expect(el.value).to.equal('@a');
  });

  it('keeps suggestions open while the caret stays and closes them once text is selected', async () => {
    const { input, popover } = await openSuggestions();
    await sendKeys({ press: 'Shift' });
    expect(popover.open).to.equal(true);
    input.setSelectionRange(0, 2);
    await waitUntil(() => !popover.open, 'a range selection ends the suggestion session');
    expect(input.value).to.equal('@a');
  });

  it('opens nothing for ordinary text and reports it once', async () => {
    const el = await fixture<LyraPromptInput>(html`<lr-prompt-input .mentionItems=${suggestions}></lr-prompt-input>`);
    const values: string[] = [];
    el.addEventListener('lr-input', (event) => { values.push(event.detail.value); });
    await focusByKeyboard(el.input!);
    await sendKeys({ type: 'a@' });
    await el.updateComplete;
    expect(values).to.deep.equal(['a', 'a@']);
    expect(el.shadowRoot!.querySelector('lr-mention-popover')?.open ?? false).to.equal(false);
  });
});
