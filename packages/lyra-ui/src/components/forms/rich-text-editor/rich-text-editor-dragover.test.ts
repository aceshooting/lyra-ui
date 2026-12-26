import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-rich-text-editor.js';
import type { LyraRichTextEditor } from './rich-text-editor.class.js';

function dispatchFileDragOver(target: EventTarget): { event: Event; transfer: { types: string[]; dropEffect: string } } {
  const transfer = { types: ['Files'], dropEffect: 'copy' };
  const event = new Event('dragover', { bubbles: true, cancelable: true, composed: true });
  Object.defineProperty(event, 'dataTransfer', { value: transfer });
  target.dispatchEvent(event);
  return { event, transfer };
}

describe('lr-rich-text-editor dragover suppression', () => {
  it('prevents file dragover navigation and reports dropEffect none on editable, disabled, and readonly editors', async () => {
    for (const template of [
      html`<lr-rich-text-editor label="Editable" value="<p>Hi</p>"></lr-rich-text-editor>`,
      html`<lr-rich-text-editor label="Disabled" disabled value="<p>Hi</p>"></lr-rich-text-editor>`,
      html`<lr-rich-text-editor label="Readonly" readonly value="<p>Hi</p>"></lr-rich-text-editor>`,
    ]) {
      const el = await fixture<LyraRichTextEditor>(template);
      expect(await el.editorReady).to.equal(true);
      await el.updateComplete;
      const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
      const { event, transfer } = dispatchFileDragOver(content);
      expect(event.defaultPrevented, `${el.label} calls preventDefault on file dragover`).to.equal(true);
      expect(transfer.dropEffect, `${el.label} sets dropEffect none`).to.equal('none');
    }
  });

  it('allows plain-text dragover on an editable editor while still blocking it when readonly or disabled', async () => {
    const el = await fixture<LyraRichTextEditor>(html`<lr-rich-text-editor label="Text" value="<p>Hi</p>"></lr-rich-text-editor>`);
    expect(await el.editorReady).to.equal(true);
    await el.updateComplete;
    const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;

    const editableTransfer = { types: ['text/plain'], dropEffect: 'copy' };
    const editableEvent = new Event('dragover', { bubbles: true, cancelable: true, composed: true });
    Object.defineProperty(editableEvent, 'dataTransfer', { value: editableTransfer });
    content.dispatchEvent(editableEvent);
    expect(editableTransfer.dropEffect).to.equal('copy');

    el.readonly = true;
    await el.updateComplete;
    const readonlyTransfer = { types: ['text/plain'], dropEffect: 'copy' };
    const readonlyEvent = new Event('dragover', { bubbles: true, cancelable: true, composed: true });
    Object.defineProperty(readonlyEvent, 'dataTransfer', { value: readonlyTransfer });
    content.dispatchEvent(readonlyEvent);
    expect(readonlyEvent.defaultPrevented).to.equal(true);
    expect(readonlyTransfer.dropEffect).to.equal('none');
  });
});
