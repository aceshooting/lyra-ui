import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-docx-viewer.js';
import type { LyraDocxViewer } from '../../lr-docx-viewer.js';
import { buildDoc } from '../../../../test/legacy-office-fixtures.js';
import { docExample } from '../../../../test/fixtures/legacy-office-examples.js';
import { useLibrary } from '../../../../test/docx-viewer-fixtures.js';

const load = async (data: ArrayBuffer): Promise<LyraDocxViewer> => {
  const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer name="Memo"></lr-docx-viewer>`);
  // Neither peer is installed: the binary reader must not ask for them.
  useLibrary(el, { mammoth: null, DOMPurify: null });
  el.data = data;
  return el;
};

it('opens a binary Word document without peers, with outline and search', async () => {
  const el = await load(buildDoc({ paragraphs: [{ text: 'First part\r', style: 1 }, { text: 'Body text\r' }] }));
  await waitUntil(() => el.shadowRoot!.querySelector('[part="content"]') !== null);
  expect(el.shadowRoot!.querySelector('[part="content"] h1')?.id).to.equal('first-part');
  expect(el.getHeadingTree()).to.deep.equal([{ id: 'first-part', label: 'First part', level: 1 }]);
  const changed = oneEvent(el, 'lr-search-change');
  void el.search('body');
  expect((await changed).detail.matchCount).to.equal(1);
  await expect(el).to.be.accessible();
});

it('shows a metafile picture as a decoded image', async () => {
  const el = await load(docExample());
  await waitUntil(() => el.shadowRoot!.querySelector('[part="content"] img') !== null);
  const image = el.shadowRoot!.querySelector<HTMLImageElement>('[part="content"] img')!;
  expect(image.src.startsWith('data:image/svg+xml;base64,')).to.equal(true);
  await image.decode();
  expect(image.naturalWidth).to.be.greaterThan(0);
});

it('shows the localized load error for an encrypted document', async () => {
  const el = await fixture<LyraDocxViewer>(html`<lr-docx-viewer></lr-docx-viewer>`);
  const failed = oneEvent(el, 'lr-render-error');
  el.data = buildDoc({ paragraphs: [{ text: 'Text\r' }], patch: (file) => { file[0x0b] = 0x03; } });
  await failed;
  await el.updateComplete;
  const error = el.shadowRoot!.querySelector('[part="error"]')?.textContent.trim() ?? '';
  expect(error).to.not.equal('');
  expect(error).to.not.contain('encrypted');
});
