import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import '../../lr-notebook-viewer.js';
import type { LyraNotebookViewer } from '../../lr-notebook-viewer.js';

type Notebook = Exclude<LyraNotebookViewer['notebook'], string | undefined>;
type Output = NonNullable<Notebook['cells'][number]['outputs']>[number];

const doc = (data: unknown): Notebook => ({
  nbformat: 4, nbformat_minor: 5,
  cells: [{ cell_type: 'code', source: 'x', outputs: [{ output_type: 'display_data', data }] as Output[] }],
});
const alertText = (el: LyraNotebookViewer): string | undefined => el.shadowRoot!.querySelector('[part="error"]')?.textContent?.trim();

async function mount(notebook: Notebook | string): Promise<LyraNotebookViewer> {
  const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer></lr-notebook-viewer>`);
  const loaded = oneEvent(el, 'lr-load');
  el.notebook = notebook;
  await loaded;
  await el.updateComplete;
  return el;
}

describe('lr-notebook-viewer search and input edges', () => {
  it('searches JSON output delivered as serialized text', async () => {
    const el = await mount(doc({ 'application/json': '{"city":"Reykjavik"}' }));
    expect(await el.search('reykjavik')).to.equal(1);
    expect(await el.search('oslo')).to.equal(0);
  });

  it('keeps a quoted attribute value hidden when whitespace follows its equals sign', async () => {
    const el = await mount(doc({ 'text/html': '<p title= "left > hidden">shown</p>' }));
    expect(await el.search('shown')).to.equal(1);
    expect(await el.search('hidden')).to.equal(0);
  });

  it('rejects serialized notebooks that are not an object', async () => {
    for (const source of ['null', '5', '"text"']) {
      const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer></lr-notebook-viewer>`);
      const failed = oneEvent(el, 'lr-render-error');
      el.notebook = source;
      await failed;
      await el.updateComplete;
      expect(alertText(el)).to.not.equal(undefined);
      expect(await el.search('text')).to.equal(0);
    }
  });

  it('fetches its source once when inline authority is dropped repeatedly in one task', async () => {
    const native = window.fetch;
    let requests = 0;
    window.fetch = async () => { requests += 1; return new Response(JSON.stringify(doc({ 'text/plain': 'from source' }))); };
    try {
      const el = await mount(doc({ 'text/plain': 'inline' }));
      el.src = 'https://example.test/book.ipynb';
      el.notebook = undefined;
      el.notebook = doc({ 'text/plain': 'inline again' });
      el.notebook = undefined;
      el.notebook = undefined;
      await oneEvent(el, 'lr-load');
      expect(requests).to.equal(1);
      expect(await el.search('from source')).to.equal(1);
    } finally {
      window.fetch = native;
    }
  });
});
