import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-attachment-chip.js';
import type { LyraAttachmentChip } from '../../lr-attachment-chip.js';

const button = (el: LyraAttachmentChip): HTMLButtonElement | null => el.shadowRoot!.querySelector('[part="preview-button"]');

it('never previews the previous file under the name of the new one', async () => {
  const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip .file=${new File(['a'], 'a.txt')}></lr-attachment-chip>`);
  const previews: { name: string; src: string }[] = [];
  el.addEventListener('lr-preview-request', (event) => previews.push(event.detail));
  button(el)!.click();
  el.addEventListener('click', () => { el.file = new File(['b'], 'b.txt'); }, { capture: true, once: true });
  button(el)!.click();
  expect(previews.map(({ name }) => name)).to.deep.equal(['a.txt']);
  await el.updateComplete;
  button(el)!.click();
  expect(previews.map(({ name }) => name)).to.deep.equal(['a.txt', 'b.txt']);
  expect(await (await fetch(previews[1]!.src)).text()).to.equal('b');
});

it('releases a removed file', async () => {
  const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip .file=${new File(['a'], 'a.txt')}></lr-attachment-chip>`);
  el.file = undefined;
  await el.updateComplete;
  expect((el as unknown as { fileFactsCache?: unknown }).fileFactsCache === undefined).to.equal(true);
});
