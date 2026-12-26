import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, oneEvent } from '@open-wc/testing';
import type { LyraTransferManager } from '../../src/components/lr-transfer-manager.js';

it('adopts a populated transfer queue and dispatches its row and bulk actions after hydration', async () => {
  const archive = { id: 'photos', name: 'Travel photos.zip', status: 'active', bytesDone: 18, bytesTotal: 72 } as const;
  const notes = { id: 'notes', name: 'Notes.txt', status: 'cancelled', bytesDone: 0, detail: 'Cancelled from another device' } as const;
  const manager = await ssrFixture<LyraTransferManager>(html`<lr-transfer-manager .transfers=${[archive, notes]}></lr-transfer-manager>`);
  const row = manager.shadowRoot!.querySelector('[data-id="photos"]')!;
  expect(row.textContent).to.contain(archive.name);
  const pause = oneEvent(manager, 'lr-transfer-pause');
  row.querySelector<HTMLButtonElement>('[data-action="pause"]')!.click();
  expect((await pause).detail.ids).to.deep.equal([archive.id]);
  expect(manager.transfers[0]?.status).to.equal('active');
  expect(manager.shadowRoot!.querySelector('[data-id="notes"] [part="detail"]')?.textContent).to.equal(notes.detail);
  const clear = oneEvent(manager, 'lr-transfer-clear');
  manager.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="clear"]')!.click();
  expect((await clear).detail.ids).to.deep.equal([notes.id]);
  expect(manager.transfers.length).to.equal(2);
});

it('shows slotted row content before scripts run and keeps it through hydration', async () => {
  const row = (id: string) => ({ id, name: `${id}.txt`, status: 'active', bytesDone: 1, bytesTotal: 2 }) as const;
  const template = html`<lr-transfer-manager .transfers=${[row('a'), row('b')]}>
    <span slot="icon-a">I</span><label slot="content-a">Album <input name="album"></label>
  </lr-transfer-manager>`;
  const server = await ssrStaticDocument(template);
  expect(server.querySelector('label')!.assignedSlot?.name).to.equal('content-a');
  expect(server.querySelector('span')!.assignedSlot?.name).to.equal('icon-a');

  const manager = await ssrFixture<LyraTransferManager>(template);
  expect([...manager.shadowRoot!.querySelectorAll('slot')].map(slot => slot.name)).to.deep.equal(['icon-a', 'content-a']);
  expect(manager.querySelector('label')!.getClientRects().length).to.be.greaterThan(0);
});
