import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-drop-zone.js';
import '../../lr-file-input.js';
import type { LyraDropZone } from '../../lr-drop-zone.js';
import type { LyraFileInput } from '../../lr-file-input.js';

function createDragEvent(type: 'dragover' | 'drop', files: File[]): { event: Event; transfer: DataTransfer } {
  const transfer = {
    dropEffect: 'copy',
    files,
    items: files.map((file) => ({ kind: 'file', type: file.type, getAsFile: () => file })),
    types: ['Files'],
  } as unknown as DataTransfer;
  const event = new Event(type, { bubbles: true, cancelable: true, composed: true });
  Object.defineProperty(event, 'dataTransfer', { value: transfer });
  return { event, transfer };
}

describe('disabled lr-file-input inside lr-drop-zone', () => {
  it('sets dropEffect none on dragover and prevents drops from leaking to an enclosing drop zone', async () => {
    const zone = await fixture<LyraDropZone>(html`
      <lr-drop-zone>
        <lr-file-input disabled label="Upload"></lr-file-input>
      </lr-drop-zone>
    `);
    const input = zone.querySelector<LyraFileInput>('lr-file-input')!;
    await Promise.all([zone.updateComplete, input.updateComplete]);
    const zoneDrops: unknown[] = [];
    const inputChanges: unknown[] = [];
    zone.addEventListener('lr-files', (event) => zoneDrops.push((event as CustomEvent).detail));
    input.addEventListener('lr-change', (event) => inputChanges.push((event as CustomEvent).detail));

    const target = input.shadowRoot!.querySelector<HTMLElement>('[part="dropzone"]')!;
    const file = new File(['hello'], 'note.txt', { type: 'text/plain' });

    const over = createDragEvent('dragover', [file]);
    target.dispatchEvent(over.event);
    expect(over.transfer.dropEffect, 'disabled file input advertises dropEffect none').to.equal('none');

    const drop = createDragEvent('drop', [file]);
    target.dispatchEvent(drop.event);
    await Promise.all([zone.updateComplete, input.updateComplete]);
    expect(drop.transfer.dropEffect).to.equal('none');
    expect(inputChanges).to.have.lengthOf(0);
    expect(zoneDrops, 'drop on disabled nested file input does not leak to enclosing drop zone').to.have.lengthOf(0);
  });
});
