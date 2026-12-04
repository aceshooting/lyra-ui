import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { createCatalog } from '../../src/catalog.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import type { LyraGenSettled } from '../../src/gen-view.class.js';
import type { LyraGenNode, LyraGenView } from '../../src/types.js';

const catalog = createCatalog({ id: 'settled', version: '1', components: { leaf: { tag: 'span', properties: {}, text: true } } });
const leaf = (id = 'leaf'): LyraGenNode => ({ id, type: 'leaf', text: 'x' });
const view = (revision: number, root: LyraGenNode = leaf(), surfaceId = 'settled'): LyraGenView => ({ version: '1', surfaceId, revision, catalog: { id: 'settled', version: '1' }, root });
const record = (element: LyraGenViewElement): LyraGenSettled[] => {
  const seen: LyraGenSettled[] = [];
  element.addEventListener('lr-gen-settled', event => seen.push((event as CustomEvent<LyraGenSettled>).detail));
  return seen;
};

describe('lr-gen-view revision settlement', () => {
  it('fires lr-gen-settled ready after lr-gen-ready and resolves whenSettled for a rendered revision', async () => {
    const element = document.createElement('lr-gen-view') as LyraGenViewElement;
    const order: string[] = [];
    element.addEventListener('lr-gen-ready', () => order.push('ready'));
    element.addEventListener('lr-gen-settled', event => order.push(`settled:${(event as CustomEvent<LyraGenSettled>).detail.outcome}`));
    element.catalog = catalog;
    element.document = view(0);
    document.body.append(element);
    try {
      expect(await element.whenSettled()).to.deep.equal({ surfaceId: 'settled', revision: 0, outcome: 'ready' });
      expect(order).to.deep.equal(['ready', 'settled:ready']);
      expect(await element.whenSettled(0)).to.deep.equal({ surfaceId: 'settled', revision: 0, outcome: 'ready' });
      expect(await element.whenSettled()).to.deep.equal({ surfaceId: 'settled', revision: 0, outcome: 'ready' });
    } finally { element.remove(); }
  });

  it('reports a revision replaced before it settled as superseded and the replacement as ready', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog}></lr-gen-view>`);
    const seen = record(element);
    element.document = view(1);
    const first = element.whenSettled(1);
    await element.updateComplete;
    element.document = view(2, leaf('other'));
    const second = element.whenSettled(2);
    expect((await first).outcome).to.satisfy((outcome: string) => outcome === 'superseded' || outcome === 'ready');
    expect(await second).to.deep.equal({ surfaceId: 'settled', revision: 2, outcome: 'ready' });
    await waitUntil(() => seen.some(detail => detail.revision === 2), 'revision 2 settled');
    expect(seen.map(detail => detail.revision)).to.deep.equal([...new Set(seen.map(detail => detail.revision))]);
    expect(seen.at(-1)).to.deep.equal({ surfaceId: 'settled', revision: 2, outcome: 'ready' });
  });

  it('reports a rejected revision as error, and a waiter for a lower never-rendered revision as superseded', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog}></lr-gen-view>`);
    const seen = record(element);
    const early = element.whenSettled(5);
    element.document = { ...view(6), root: { id: 'x', type: 'unknown' } } as LyraGenView;
    expect(await element.whenSettled(6)).to.deep.equal({ surfaceId: 'settled', revision: 6, outcome: 'error' });
    expect(await early).to.deep.equal({ surfaceId: 'settled', revision: 5, outcome: 'superseded' });
    expect(seen).to.deep.equal([{ surfaceId: 'settled', revision: 6, outcome: 'error' }]);
  });

  it('reports a pending revision as interrupted when the element disconnects', async () => {
    const element = document.createElement('lr-gen-view') as LyraGenViewElement;
    element.catalog = catalog;
    element.document = view(0);
    const seen = record(element);
    document.body.append(element);
    element.remove();
    expect(await element.whenSettled()).to.deep.equal({ surfaceId: 'settled', revision: 0, outcome: 'interrupted' });
    expect(seen).to.deep.equal([{ surfaceId: 'settled', revision: 0, outcome: 'interrupted' }]);
    document.body.append(element);
    try {
      await waitUntil(() => seen.length === 2, 'reconnected revision settled');
      expect(seen[1]).to.deep.equal({ surfaceId: 'settled', revision: 0, outcome: 'ready' });
    } finally { element.remove(); }
  });
});
