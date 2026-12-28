import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraCombobox } from '../../lr-combobox.js';
import type { DocumentLibraryCursorSource, DocumentLibrarySource, LibraryDocument, LyraDocumentLibrary } from './document-library.class.js';
import type { LyraTable } from '../table/table.class.js';
import type { LyraCheckbox } from '../../lr-checkbox.js';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../lr-document-library.js';

const table = (el: LyraDocumentLibrary): LyraTable<LibraryDocument> => el.shadowRoot!.querySelector<LyraTable<LibraryDocument>>('lr-table')!;
const ready = async (el: LyraDocumentLibrary, id: string): Promise<void> => {
  await waitUntil(() => el.cursorNavigation.status === 'ready' && table(el).rows[0]?.id === id, `${id} did not load`);
  await el.updateComplete;
  await table(el).updateComplete;
};
/** Two batches, `first` then `second`; each request records the tags it was sent. */
const cursorSource = (seen: string[][] = []): DocumentLibraryCursorSource => ({
  revision: 'r1', scope: 'documents',
  query: async request => {
    seen.push([...request.query.tagFilter]);
    const id = request.cursor ? 'second' : 'first';
    return { rows: [{ key: id, value: { id, name: id, tags: ['ops'] } }], nextCursor: request.cursor ? null : 'more' };
  },
});

describe('lr-document-library cursor transitions', () => {
  it('abandons a restart whose provider changes the filter while it is read', async () => {
    const seen: string[][] = [];
    const provider = cursorSource(seen);
    let interfere = false;
    const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library></lr-document-library>`);
    Object.defineProperty(provider, 'scope', { get: () => {
      if (interfere) { interfere = false; el.tagFilter = ['ops']; }
      return 'documents';
    } });
    el.cursorSource = provider;
    await ready(el, 'first');
    interfere = true;
    expect(await el.restartCursorSource()).to.equal(false);
    el.requestUpdate();
    await waitUntil(() => seen.at(-1)?.join() === 'ops', 'the newer filter was not queried');
    await ready(el, 'first');
    expect(el.tagFilter).to.deep.equal(['ops']);
  });

  it('keeps a selection or source assigned while the previous selection is read', async () => {
    const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library></lr-document-library>`);
    const reading = (onRead: () => void): string[] => {
      let armed = false;
      const ids = new Proxy(['old'], { getOwnPropertyDescriptor: (target, key) => {
        if (armed && key === '0') { armed = false; onRead(); }
        return Reflect.getOwnPropertyDescriptor(target, key);
      } });
      el.selectedDocumentIds = ids;
      armed = true;
      return ids;
    };
    reading(() => { el.selectedDocumentIds = ['new']; });
    el.cursorSource = cursorSource();
    await ready(el, 'first');
    expect(el.selectedDocumentIds).to.deep.equal(['new']);

    el.cursorSource = undefined;
    await el.updateComplete;
    const replacement = cursorSource();
    reading(() => { el.cursorSource = replacement; });
    el.cursorSource = cursorSource();
    await waitUntil(() => el.cursorSource === replacement);
    el.requestUpdate();
    await ready(el, 'first');

    el.cursorSource = undefined;
    await el.updateComplete;
    Reflect.set(el, 'selectedDocumentIds', 'not a list');
    el.cursorSource = cursorSource();
    await waitUntil(() => el.cursorNavigation.status === 'error', 'an unreadable selection was accepted');
  });

  it('loads once a valid selection replaces one that was invalid before the cursor source', async () => {
    const seen: string[][] = [];
    const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library></lr-document-library>`);
    Reflect.set(el, 'selectedDocumentIds', 'not a list');
    el.cursorSource = cursorSource(seen);
    await waitUntil(() => el.cursorNavigation.status === 'error');
    expect(seen.length).to.equal(0);
    el.selectedDocumentIds = ['first'];
    await ready(el, 'first');
    expect(el.selectedDocumentIds).to.deep.equal(['first']);
    el.selectedDocumentIds = ['second'];
    await el.updateComplete;
    expect(seen.length).to.equal(1);
    expect(el.cursorNavigation.status).to.equal('ready');
  });

  it('keeps a source failure after the selection changes', async () => {
    let calls = 0;
    const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library .cursorSource=${{
      revision: 1, scope: 'documents', query: async () => { calls += 1; throw new Error('Unavailable'); },
    }}></lr-document-library>`);
    await waitUntil(() => el.cursorNavigation.status === 'error' && calls === 1);
    el.selectedDocumentIds = ['first'];
    await el.updateComplete;
    expect([el.cursorNavigation.status, calls]).to.deep.equal(['error', 1]);

    Reflect.set(el, 'cursorSource', undefined);
    await el.updateComplete;
    Reflect.set(el, 'selectedDocumentIds', 'not a list');
    el.cursorSource = { revision: 1, scope: '', query: async () => { calls += 1; return { rows: [], nextCursor: null }; } };
    await waitUntil(() => el.cursorNavigation.status === 'error');
    el.selectedDocumentIds = ['first'];
    await el.updateComplete;
    expect([el.cursorNavigation.status, calls]).to.deep.equal(['error', 1]);
  });

  for (const mode of ['cursor', 'counted']) it(`refuses a ticked row above the selection limit and keeps a ${mode} library usable`, async () => {
    const full = Array.from({ length: 10_000 }, (_value, index) => `kept-${index}`);
    const record = (id: string, order: number) => ({ key: id, order, value: { id, name: id } });
    const counted: DocumentLibrarySource = {
      revision: 1, query: async () => ({ total: 1, rows: [record('first', 0)], tags: { total: 0, values: [], unavailableSelected: [] } }),
      lookup: async keys => keys.map(key => record(key, key === 'first' ? 0 : Number(key.slice(5)) + 1)), locate: async () => null,
    };
    const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library .cursorSource=${mode === 'cursor' ? cursorSource() : undefined}
      .dataSource=${mode === 'counted' ? counted : undefined} .selectedDocumentIds=${full}></lr-document-library>`);
    const boxes = () => [...table(el).shadowRoot!.querySelectorAll<LyraCheckbox>('lr-checkbox')];
    const loaded = async (): Promise<void> => {
      await waitUntil(() => table(el).rows[0]?.id === 'first' && boxes().length === 2 && boxes().every(box => !box.disabled), 'no usable rows');
      await el.updateComplete;
      await table(el).updateComplete;
    };
    await loaded();
    const changes: number[] = [];
    el.addEventListener('lr-selection-change', event => changes.push((event as CustomEvent<{ documentIds: readonly string[] }>).detail.documentIds.length));
    const tick = (): void => {
      for (const box of boxes()) {
        box.checked = true;
        box.dispatchEvent(new CustomEvent('lr-change', { detail: { checked: true }, bubbles: true, composed: true }));
      }
    };
    tick();
    expect(changes).to.deep.equal([]);
    expect(el.selectedDocumentIds.length).to.equal(10_000);
    expect(boxes().map(box => box.checked), 'the header and the row').to.deep.equal([false, false]);
    await waitUntil(() => sinkTexts().some(text => text.includes('10,000')), 'the limit was not announced');
    await loaded();
    expect(table(el).error).to.equal(false);
    el.selectedDocumentIds = ['kept-0'];
    await loaded();
    tick();
    await waitUntil(() => changes.length > 0, 'no selection change');
    expect(changes[0]).to.equal(2);
  });

  it('reports an error for a null cursor source and recovers with a valid one', async () => {
    const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library></lr-document-library>`);
    for (const invalid of [null, 7]) {
      Reflect.set(el, 'cursorSource', invalid);
      await waitUntil(() => el.cursorNavigation.status === 'error', `${String(invalid)} was not rejected`);
      expect(table(el).rows.length).to.equal(0);
      el.cursorSource = cursorSource();
      await ready(el, 'first');
    }
  });
});

describe('lr-document-library filter events', () => {
  it('publishes an empty search term when the counted library has none', async () => {
    const counted: DocumentLibrarySource = { revision: 1,
      query: async () => ({ total: 1, rows: [{ key: 'first', order: 0, value: { id: 'first', name: 'first', tags: ['ops'] } }],
        tags: { total: 1, values: [{ key: 'ops', label: 'Operations' }], unavailableSelected: [] } }),
      lookup: async () => [], locate: async () => null };
    const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library
      .query=${undefined as unknown as string} .dataSource=${counted}></lr-document-library>`);
    await waitUntil(() => table(el).rows[0]?.id === 'first');
    await el.updateComplete;
    const combobox = el.shadowRoot!.querySelector<LyraCombobox>('lr-combobox')!;
    const published = oneEvent(el, 'lr-filter-change');
    combobox.value = ['ops'];
    combobox.dispatchEvent(new Event('change', { bubbles: true }));
    const { detail } = await published as CustomEvent<{ searchTerm: string; tags: readonly string[] }>;
    expect(detail.searchTerm).to.equal('');
    expect(detail.tags).to.deep.equal(['ops']);
  });

  it('keeps the selection when a checkbox reports no checked state', async () => {
    const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library
      .documents=${[{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]} .selectedDocumentIds=${['a']}></lr-document-library>`);
    await table(el).updateComplete;
    const changes: unknown[] = [];
    el.addEventListener('lr-selection-change', event => changes.push((event as CustomEvent).detail.documentIds));
    const boxes = [...table(el).shadowRoot!.querySelectorAll('lr-checkbox')];
    expect(boxes.length).to.be.at.least(3);
    for (const box of boxes) {
      for (const detail of [null, { checked: 'yes' }]) box.dispatchEvent(new CustomEvent('lr-change', { detail, bubbles: true, composed: true }));
    }
    expect(changes).to.deep.equal([]);
    expect(el.selectedDocumentIds).to.deep.equal(['a']);
    boxes[0]!.dispatchEvent(new CustomEvent('lr-change', { detail: { checked: false }, bubbles: true, composed: true }));
    expect(changes).to.deep.equal([[]]);
    el.selectedDocumentIds = ['a'];
    changes.length = 0;
    boxes.at(-1)!.dispatchEvent(new CustomEvent('lr-change', { detail: { checked: true }, bubbles: true, composed: true }));
    expect(changes).to.deep.equal([['a', 'b']]);
  });
});
