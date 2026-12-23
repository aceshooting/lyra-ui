import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-document-preview.js';
import type { LyraDocumentPreview } from './document-preview.class.js';

const preview = async (text: string): Promise<HTMLElement> => {
  const el = await fixture<LyraDocumentPreview>(html`<lr-document-preview
    style="--lr-document-preview-max-height: 300px" mime-type="text/plain" .data=${new Blob([text])}></lr-document-preview>`);
  await waitUntil(() => el.shadowRoot!.querySelector('pre.text') !== null);
  return el.shadowRoot!.querySelector<HTMLElement>('pre.text')!;
};

it('keeps the exact text of a long file while laying out only the blocks near the viewport', async () => {
  const wide = 'w'.repeat(600);
  const text = `${Array.from({ length: 20_050 }, (_, line) => (line === 3 ? wide : `line ${line}, value`)).join('\n')}\n\n`;
  const pre = await preview(text);
  expect(pre.textContent === text).to.equal(true);
  const chunks = [...pre.querySelectorAll<HTMLElement>('.text-chunk')];
  expect(chunks.length).to.equal(101);
  expect(getComputedStyle(chunks.at(-1)!).contentVisibility).to.equal('auto');
  // Chromium sizes a block to its longest line in the frame after it becomes visible.
  await waitUntil(() => chunks[0]!.getBoundingClientRect().width > pre.clientWidth, 'a long line is not reachable');
  const first = chunks[0]!.getBoundingClientRect();
  const lineHeight = Number.parseFloat(getComputedStyle(pre).lineHeight);
  expect(first.height).to.be.closeTo(200 * lineHeight, 2);
});

it('leaves a short file as one text node', async () => {
  const pre = await preview('a\nb\n');
  expect(pre.textContent).to.equal('a\nb\n');
  expect(pre.querySelectorAll('.text-chunk').length).to.equal(0);
});
