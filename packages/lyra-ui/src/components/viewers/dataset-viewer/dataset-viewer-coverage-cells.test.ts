import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraDatasetViewer } from '../../lr-dataset-viewer.js';
import '../../lr-dataset-viewer.js';
import { LyraResourceLimitError } from '../../../internal/resource-loader.js';

async function rejected(table: unknown, maxBytes?: number): Promise<{ viewer: LyraDatasetViewer; error: unknown }> {
  const viewer = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer
    .strings=${{ documentPreviewFailedToLoad: 'Cannot display input' }}></lr-dataset-viewer>`);
  if (maxBytes !== undefined) viewer.maxBytes = maxBytes;
  await viewer.updateComplete;
  const failed = oneEvent(viewer, 'lr-render-error');
  Reflect.set(viewer, 'table', table);
  const event = await failed as CustomEvent<{ error: unknown }>;
  await waitUntil(() => viewer.shadowRoot!.querySelector('[part="error"]') !== null, 'table admission error');
  expect(viewer.shadowRoot!.querySelectorAll('[part="table"]').length).to.equal(0);
  return { viewer, error: event.detail.error };
}

describe('dataset table cell admission', () => {
  it('rejects a row that is not a record', async () => {
    const { error, viewer } = await rejected({ fields: ['Name'], rows: [{ Name: 'Ada' }, 42] });
    expect(error instanceof TypeError).to.equal(true);
    expect(viewer.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal('Cannot display input');
  });

  it('rejects a cell that is not a scalar without echoing the value, then accepts a replacement', async () => {
    const { error, viewer } = await rejected({ fields: ['Name', 'Meta'], rows: [{ Name: 'Ada', Meta: { secret: 'Private-Token-9' } }] });
    expect(error instanceof TypeError).to.equal(true);
    expect((error as Error).message).to.not.contain('Private-Token-9');
    viewer.table = { fields: ['Name', 'Meta'], rows: [{ Name: 'Ada', Meta: 'ok' }] };
    await waitUntil(() => viewer.shadowRoot!.querySelector('[part="table"]') !== null, 'valid replacement table');
    expect(await viewer.search('ok')).to.equal(1);
  });

  it('rejects a cell longer than the remaining byte budget', async () => {
    const { error } = await rejected({ fields: ['Name'], rows: [{ Name: 'x'.repeat(64) }] }, 16);
    expect(error instanceof LyraResourceLimitError).to.equal(true);
  });

  it('counts encoded bytes, so multi-byte text within the character budget still overflows', async () => {
    // "Name" takes four of sixteen bytes; ten two-byte characters fit by length but not by bytes.
    const { error } = await rejected({ fields: ['Name'], rows: [{ Name: 'é'.repeat(10) }] }, 16);
    expect(error instanceof LyraResourceLimitError).to.equal(true);
  });

  it('admits the same multi-byte text once the byte budget allows it', async () => {
    const viewer = await fixture<LyraDatasetViewer>(html`<lr-dataset-viewer max-bytes="64"></lr-dataset-viewer>`);
    let errors = 0;
    viewer.addEventListener('lr-render-error', () => { errors++; });
    viewer.table = { fields: ['Name'], rows: [{ Name: 'é'.repeat(10) }] };
    await waitUntil(() => viewer.shadowRoot!.querySelector('[part="table"]') !== null, 'multi-byte table');
    expect(errors).to.equal(0);
    expect(viewer.table!.rows[0]!['Name']).to.equal('é'.repeat(10));
  });
});
