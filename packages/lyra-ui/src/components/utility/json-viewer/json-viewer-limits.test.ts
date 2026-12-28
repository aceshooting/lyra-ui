import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraJsonViewer } from './json-viewer.class.js';
import '../../lr-json-viewer.js';

it('uses the default node budget when unset and admits a bounded raised budget', async () => {
  const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer expand-depth="0"></lr-json-viewer>`);
  const seam = el as unknown as { maxNodes: number; dataSnapshot: unknown[] };
  expect(seam.maxNodes).to.equal(5000);
  seam.maxNodes = 7000;
  el.data = Array.from({ length: 6000 }, (_, index) => index);
  await el.updateComplete;
  expect(seam.dataSnapshot.length).to.equal(6000);
  seam.maxNodes = 100;
  await el.updateComplete;
  expect(seam.dataSnapshot.length).to.equal(99);
  seam.maxNodes = NaN;
  await el.updateComplete;
  expect(seam.dataSnapshot.length).to.equal(4999);
  expect(el.shadowRoot!.querySelector('[part="limit"]') !== null).to.equal(true);
});

for (const depth of [98, 99, 100, 101]) {
  it(`shows a shared object in full near the top although it is first met at depth ${depth}`, async () => {
    const shared = { inner: { list: [1, 2] } };
    let deep: unknown = shared;
    for (let level = 0; level < depth; level++) deep = [deep];
    const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer expand-depth="0" .data=${{ deep, near: shared }}></lr-json-viewer>`);
    const seam = el as unknown as { dataSnapshot: { near: unknown } };
    expect(JSON.stringify(seam.dataSnapshot.near)).to.equal('{"inner":{"list":[1,2]}}');
  });
}

it('keeps a cycle in the data finite', async () => {
  const loop: Record<string, unknown> = {};
  loop['self'] = [loop];
  const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer expand-depth="0" .data=${loop}></lr-json-viewer>`);
  const seam = el as unknown as { dataSnapshot: { self: unknown[] } };
  expect(seam.dataSnapshot.self[0] === seam.dataSnapshot).to.equal(true);
});

it('gives a changed aria-label to its windowed rows', async () => {
  const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer aria-label="First" expand-depth="2" max-height="200px"
    .data=${Array.from({ length: 400 }, (_, index) => index)}></lr-json-viewer>`);
  const labelled = (label: string): boolean => el.shadowRoot!.querySelector(`[aria-label="${label}"]`) !== null
    || el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector(`[aria-label="${label}"]`) != null;
  await waitUntil(() => labelled('First'), 'the first name');
  el.setAttribute('aria-label', 'Second');
  await waitUntil(() => labelled('Second') && !labelled('First'), 'the second name');
});

it('counts a shared object like an equal one that is not shared', async () => {
  const project = async (count: number, share: boolean): Promise<string> => {
    const items = () => Array.from({ length: count }, () => ({ v: 1 }));
    const first = items();
    let deep: unknown = first;
    for (let level = 0; level < 98; level++) deep = [deep];
    const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer expand-depth="0" .data=${{ deep, near: share ? first : items(), last: 'x' }}></lr-json-viewer>`);
    const { near, last } = (el as unknown as { dataSnapshot: { near: unknown; last?: string } }).dataSnapshot;
    return JSON.stringify([near, last ?? null]);
  };
  for (const count of [100, 3000]) expect(await project(count, true) === await project(count, false), `${count} items`).to.equal(true);
});
