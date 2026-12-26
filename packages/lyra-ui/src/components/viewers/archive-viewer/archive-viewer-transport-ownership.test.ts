import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { describeViewerByteTransportOwnership } from '../../../../test/contracts/viewer-transport-ownership.js';
import type { LyraArchiveViewer } from '../../lr-archive-viewer.js';
import '../../lr-archive-viewer.js';
import { assembleZip, zipEntry } from './fixtures/zip-builder.js';

async function bytes(fresh: boolean): Promise<ArrayBuffer> {
  return assembleZip([await zipEntry(fresh ? 'current.txt' : 'retired.txt', 'Document contents')]);
}

function names(element: LyraArchiveViewer): string[] {
  const list = element.shadowRoot?.querySelector('lr-virtual-list') as (HTMLElement & { items: { name: string }[] }) | null;
  return list?.items?.map(entry => entry.name) ?? [];
}

describeViewerByteTransportOwnership<LyraArchiveViewer>({
  tag: 'lr-archive-viewer',
  async mount() {
    const element = await fixture<LyraArchiveViewer>(html`<lr-archive-viewer
      .strings=${{ documentPreviewFailedToLoad: 'Document transport unavailable' }}></lr-archive-viewer>`);
    const errors: unknown[] = [];
    element.addEventListener('lr-render-error', event => { errors.push(event.detail.error); });
    return { element, errors };
  },
  bytes,
  async loaded(element) {
    await waitUntil(() => names(element).includes('current.txt'), 'the current archive listing is shown');
  },
  assertCurrent(element) {
    expect(names(element)).to.deep.equal(['current.txt']);
  },
});
