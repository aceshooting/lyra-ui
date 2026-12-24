import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { attachMentionTrigger, type LyraMentionPopover } from '../../lr-mention-popover.js';
import type { LyraRichTextEditor } from './rich-text-editor.class.js';
import '../../lr-rich-text-editor.js';

const items = [{ suggestionId: 'ada', label: 'Ada' }, { suggestionId: 'grace', label: 'Grace' }];

async function setup(value = ''): Promise<{ el: LyraRichTextEditor; popover: LyraMentionPopover; dispose: () => void }> {
  const host = await fixture<HTMLDivElement>(html`<div>
    <lr-rich-text-editor label="Comment" .value=${value}></lr-rich-text-editor>
    <lr-mention-popover></lr-mention-popover>
  </div>`);
  const el = host.querySelector<LyraRichTextEditor>('lr-rich-text-editor')!;
  const popover = host.querySelector<LyraMentionPopover>('lr-mention-popover')!;
  expect(await el.editorReady).to.equal(true);
  await el.updateComplete;
  const dispose = attachMentionTrigger(el, popover, { trigger: '@', items });
  return { el, popover, dispose };
}

const focusedPart = (el: LyraRichTextEditor): string | null => el.shadowRoot!.activeElement?.getAttribute('part') ?? null;

describe('<lr-rich-text-editor> with <lr-mention-popover>', () => {
  it('opens at the caret, moves into the list and inserts the chosen label as plain text', async () => {
    const { el, popover, dispose } = await setup();
    try {
      el.focus();
      await sendKeys({ type: 'Hi @A' });
      await waitUntil(() => popover.open, 'popover opens');
      expect(popover.query).to.equal('A');
      expect(popover.anchor === el).to.equal(true);
      const caret = el.caretRect()!;
      const listbox = popover.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
      await waitUntil(() => Math.abs(listbox.getBoundingClientRect().left - caret.left) < 4, 'listbox follows the caret');
      expect(caret.left - el.getBoundingClientRect().left).to.be.greaterThan(16);

      let edits = 0;
      el.addEventListener('input', () => edits++);
      await sendKeys({ press: 'ArrowDown' });
      await waitUntil(() => popover.shadowRoot!.activeElement !== null, 'option focused');
      expect(el.value).to.equal('<p>Hi @A</p>');
      await sendKeys({ press: 'Enter' });
      await waitUntil(() => el.value === '<p>Hi @Grace</p>', 'completion inserted');
      expect(edits).to.equal(1);
      await waitUntil(() => !popover.open, 'popover closes');
      await waitUntil(() => focusedPart(el) === 'content', 'focus returns to the content');
      expect(el.textBeforeCaret(6)).to.equal('@Grace');
      await sendKeys({ type: '!' });
      await waitUntil(() => el.value === '<p>Hi @Grace!</p>', 'typing continues after the completion');
    } finally {
      dispose();
    }
  });

  it('shares the list between two triggers and leaves addresses alone', async () => {
    const { el, popover } = await setup();
    const dispose = attachMentionTrigger(el, popover, [
      { trigger: '@', wordStart: true, items },
      { trigger: '#', closing: ';', items: [{ suggestionId: '7', label: 'Seven' }] },
    ]);
    try {
      el.focus();
      await sendKeys({ type: 'me@a' });
      expect(popover.open).to.equal(false);
      await sendKeys({ type: ' #S' });
      await waitUntil(() => popover.open, 'the second trigger opens the list');
      expect(popover.items.map(item => item.label)).to.deep.equal(['Seven']);
      await sendKeys({ press: 'Enter' });
      await waitUntil(() => el.value === '<p>me@a #Seven;</p>', 'its closing text follows the label');
      await sendKeys({ type: ' @G' });
      await waitUntil(() => popover.open, 'the first trigger opens it again');
      expect(popover.items.map(item => item.label)).to.deep.equal(['Ada', 'Grace']);
    } finally {
      dispose();
    }
  });

  it('consumes Enter and Escape before the editor acts on them', async () => {
    const { el, popover, dispose } = await setup();
    try {
      el.focus();
      await sendKeys({ type: '@G' });
      await waitUntil(() => popover.open, 'popover opens');
      expect(popover.query).to.equal('G');
      await sendKeys({ press: 'Enter' });
      await waitUntil(() => el.value === '<p>@Grace</p>', 'first match inserted without splitting the paragraph');
      expect(focusedPart(el)).to.equal('content');

      await sendKeys({ type: ' @' });
      await waitUntil(() => popover.open, 'popover reopens');
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => !popover.open, 'Escape closes the popover');
      expect(el.value).to.equal('<p>@Grace @</p>');
      expect(focusedPart(el)).to.equal('content');
    } finally {
      dispose();
    }
  });

  it('follows caret moves and selections, pauses for composition, honours a veto and stops after dispose', async () => {
    const { el, popover, dispose } = await setup('<p>Ask @A</p><p>later</p>');
    try {
      el.focus();
      expect(popover.open).to.equal(false);
      await sendKeys({ press: 'End' });
      await waitUntil(() => popover.open, 'moving the caret after a trigger opens the popover');
      expect(popover.query).to.equal('A');
      await sendKeys({ press: 'ArrowLeft' });
      await waitUntil(() => popover.query === '', 'moving the caret back recomputes the query');
      expect(popover.open).to.equal(true);
      await sendKeys({ press: 'ArrowLeft' });
      await waitUntil(() => !popover.open, 'moving the caret before the trigger closes it');
      await sendKeys({ press: 'End' });
      await waitUntil(() => popover.open, 'reopens at the end of the line');
      el.select();
      await waitUntil(() => !popover.open, 'a selected range closes it');
      expect(el.textBeforeCaret(10)).to.equal('');

      el.focus();
      await sendKeys({ press: 'End' });
      await sendKeys({ type: ' @' });
      await waitUntil(() => popover.open, 'a fresh trigger opens it');
      expect(popover.query).to.equal('');
      const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
      content.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, composed: true }));
      expect(popover.open).to.equal(false);
      content.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, composed: true }));
      await waitUntil(() => popover.open, 'composition end resumes');

      const before = el.value;
      popover.addEventListener('lr-mention-select', (event) => event.preventDefault(), { once: true });
      await sendKeys({ press: 'Enter' });
      await waitUntil(() => !popover.open, 'a vetoed selection still closes');
      expect(el.value).to.equal(before);

      dispose();
      await sendKeys({ type: 'G' });
      await waitUntil(() => el.value.endsWith('@G</p>'), 'typing reaches the editor');
      expect(popover.open).to.equal(false);
    } finally {
      dispose();
    }
  });

  it('waits for matches, honours an escape, reuses closing text and undoes a completion in one step', async () => {
    const { el, popover } = await setup('<p>{{}}</p>');
    const dispose = attachMentionTrigger(el, popover, [
      { trigger: '{{', closing: '}}', escape: '\\', requireMatches: true, items: [] },
      { trigger: '/', requireMatches: true, items: [{ suggestionId: 'sign', label: 'sign', insertText: 'Regards', replaceTrigger: true }] },
    ]);
    try {
      el.focus();
      await sendKeys({ press: 'End' });
      await sendKeys({ press: 'ArrowLeft' });
      await sendKeys({ press: 'ArrowLeft' });
      await waitUntil(() => el.textAfterCaret(9) === '}}', 'the caret is inside the braces');
      await waitUntil(() => el.textBeforeCaret(9) === '{{');
      expect(popover.open).to.equal(false);
      popover.items = [{ suggestionId: 'input', label: 'Workflow input', insertText: 'input' }];
      await waitUntil(() => popover.open, 'opens once a candidate matches');
      await sendKeys({ press: 'Enter' });
      await waitUntil(() => el.value === '<p>{{input}}</p>', 'the closing text is reused');
      expect([el.textBeforeCaret(20), el.textAfterCaret(20)]).to.deep.equal(['{{input}}', '']);
      el.undo();
      expect(el.value).to.equal('<p>{{}}</p>');
      el.redo();
      await sendKeys({ press: 'End' });
      await sendKeys({ type: ' /si' });
      await waitUntil(() => popover.open, 'the command list opens');
      await sendKeys({ press: 'Enter' });
      await waitUntil(() => el.value === '<p>{{input}} Regards</p>', 'the trigger is replaced too');
      await sendKeys({ type: ' \\{{' });
      await waitUntil(() => el.value.endsWith('\\{{</p>'));
      expect(popover.open).to.equal(false);
    } finally {
      dispose();
    }
  });

  it('never opens while the editor is read-only', async () => {
    const { el, popover, dispose } = await setup('<p>See @A</p>');
    try {
      el.readonly = true;
      await el.updateComplete;
      el.focus();
      el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
      expect(popover.open).to.equal(false);
    } finally {
      dispose();
    }
  });
});
