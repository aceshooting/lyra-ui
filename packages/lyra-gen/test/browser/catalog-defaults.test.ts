import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { createCatalog } from '../../src/catalog.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import type { LyraGenView } from '../../src/types.js';

describe('host-owned default properties', () => {
  const seen: Record<string, unknown>[] = [];
  const catalog = createCatalog({ id: 'defaults', version: '1', components: {
    note: {
      tag: 'p',
      properties: { title: { type: 'string', maxLength: 64 }, lang: { type: 'string', maxLength: 8 }, hidden: { type: 'boolean' } },
      defaults: { title: 'Default title', lang: 'en', hidden: false },
      hostOwned: ['lang'],
      text: true,
      prepareProperties: props => { seen.push({ ...props }); return props; },
    },
  } });
  const document = (props: Record<string, string>): LyraGenView => ({ version: '1', surfaceId: 'd', revision: 0, catalog: { id: catalog.id, version: catalog.version }, root: { id: 'n', type: 'note', props, text: 'Note' } });

  it('fills omitted props, lets the node override a plain default and lets the host own the rest', async () => {
    const omitted = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${document({})}></lr-gen-view>`);
    await waitUntil(() => omitted.shadowRoot!.querySelector('[data-gen-id="n"]'));
    const target = omitted.shadowRoot!.querySelector<HTMLElement>('[data-gen-id="n"]')!;
    expect(target.title).to.equal('Default title');
    expect(seen.at(-1)).to.deep.include({ title: 'Default title', lang: 'en', hidden: false });

    const own = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${document({ title: 'Mine', lang: 'fr' })}></lr-gen-view>`);
    await waitUntil(() => own.shadowRoot!.querySelector('[data-gen-id="n"]'));
    expect(own.shadowRoot!.querySelector<HTMLElement>('[data-gen-id="n"]')!.title).to.equal('Mine');
    expect(seen.at(-1)).to.deep.include({ title: 'Mine', lang: 'en' });
  });
});
