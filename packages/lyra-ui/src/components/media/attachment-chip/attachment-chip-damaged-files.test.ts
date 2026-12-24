import { expect, fixture, html } from '@open-wc/testing';
import type { LyraAttachmentChip } from '../../lr-attachment-chip.js';
import '../../lr-attachment-chip.js';

const image = (name: string): File => new File(['x'], name, { type: 'image/png' });
const thumbnail = (el: LyraAttachmentChip): HTMLImageElement | null => el.shadowRoot!.querySelector('img');
const replaceUrl = async (name: 'createObjectURL' | 'revokeObjectURL', value: unknown, check: () => Promise<void>): Promise<void> => {
  const native = URL[name];
  Object.defineProperty(URL, name, { configurable: true, writable: true, value });
  try { await check(); } finally { Object.defineProperty(URL, name, { configurable: true, writable: true, value: native }); }
};

it('renders a file value that is not a file as an unnamed attachment and recovers', async () => {
  const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip name="Host name"></lr-attachment-chip>`);
  (el as { file: unknown }).file = 5;
  await el.updateComplete;
  expect(thumbnail(el) === null).to.equal(true);
  expect(el.shadowRoot!.textContent).to.not.include('Host name');
  el.file = image('photo.png');
  await el.updateComplete;
  expect(el.shadowRoot!.textContent).to.include('photo.png');
  expect(thumbnail(el)!.src).to.match(/^blob:/);
});

it('shows the file name without a thumbnail where object URLs are unavailable', async () => {
  await replaceUrl('createObjectURL', undefined, async () => {
    const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip .file=${image('photo.png')}></lr-attachment-chip>`);
    expect(thumbnail(el) === null).to.equal(true);
    expect(el.shadowRoot!.textContent).to.include('photo.png');
  });
});

it('replaces the thumbnail even when the previous object URL cannot be revoked', async () => {
  const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip .file=${image('first.png')}></lr-attachment-chip>`);
  const first = thumbnail(el)!.src;
  await replaceUrl('revokeObjectURL', () => { throw new Error('denied'); }, async () => {
    el.file = image('second.png');
    await el.updateComplete;
  });
  expect(thumbnail(el)!.src).to.not.equal(first);
  expect(el.shadowRoot!.textContent).to.include('second.png');
  URL.revokeObjectURL(first);
});

it('leaves a placeholder it has no value for as written in an authored action label', async () => {
  const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip name="photo.png" remove-label="Remove {label} at {percent}"></lr-attachment-chip>`);
  const labels = [...el.shadowRoot!.querySelectorAll('button')].map((button) => button.getAttribute('aria-label'));
  expect(labels).to.include('Remove photo.png at {percent}');
});

it('names an image record that carries no bytes without giving it a thumbnail', async () => {
  const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip></lr-attachment-chip>`);
  (el as { file: unknown }).file = { name: 'record.png', type: 'image/png', size: 4 };
  await el.updateComplete;
  expect(el.shadowRoot!.textContent).to.include('record.png');
  expect(thumbnail(el) === null).to.equal(true);
});

it('does not schedule an update when its own size is assigned again', async () => {
  const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip size="s" .file=${image('a.png')}></lr-attachment-chip>`);
  el.size = 's';
  expect(el.isUpdatePending).to.equal(false);
  el.size = 'l';
  expect(el.isUpdatePending).to.equal(true);
  await el.updateComplete;
  expect(el.size).to.equal('l');
});
