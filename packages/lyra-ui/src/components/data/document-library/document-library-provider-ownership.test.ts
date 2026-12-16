import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { DocumentLibraryCursorSource, DocumentLibrarySource, LibraryDocument, LyraDocumentLibrary } from './document-library.class.js';
import type { LyraTable } from '../table/table.class.js';
import '../../lr-document-library.js';

describe('document library cursor source ownership', () => {
  for (const member of ['revision', 'scope'] as const) {
    it(`continues with the current provider when reading ${member} replaces a binding`, async () => {
      const library = await fixture<LyraDocumentLibrary>(html`<lr-document-library></lr-document-library>`);
      const calls: string[] = [];
      const current: DocumentLibraryCursorSource = {
        revision: 1, scope: 'current', query: async () => {
          calls.push('current');
          return { rows: [{ key: 'current', value: { id: 'current', name: 'Current document' } }], nextCursor: null };
        },
      };
      const previous: DocumentLibraryCursorSource = {
        get revision() {
          if (member === 'revision') library.cursorSource = current;
          return 1;
        },
        get scope() {
          if (member === 'scope') library.cursorSource = current;
          return 'previous';
        },
        query: async () => { calls.push('previous'); return { rows: [], nextCursor: null }; },
      };
      library.cursorSource = previous;
      await waitUntil(() => library.cursorNavigation.status === 'ready');
      expect(calls).to.deep.equal(['current']);
      expect(library.cursorSource === current).to.be.true;
      expect(library.shadowRoot!.querySelector<LyraTable<LibraryDocument>>('lr-table')?.rows.map(row => row.id)).to.deep.equal(['current']);
    });
  }
});

describe('document library counted source across a real reconnect', () => {
  for (const outcome of ['pending', 'failing'] as const) {
    it(`shows no pre-disconnect rows or facets while the replayed page is ${outcome}`, async () => {
      let hold = false, fail = false;
      const source: DocumentLibrarySource = {
        revision: 1,
        query: async () => {
          if (hold) await new Promise<void>(() => undefined);
          if (fail) throw new Error('unavailable');
          return { total: 1, rows: [{ key: 'p1', order: 0, value: { id: 'p1', name: 'Policy', tags: ['sec'] } }],
            tags: { total: 1, values: [{ key: 'sec', label: 'Security Policy' }], unavailableSelected: [] } };
        },
        lookup: async () => [],
        locate: async () => null,
      };
      const library = await fixture<LyraDocumentLibrary>(html`<lr-document-library .dataSource=${source}></lr-document-library>`);
      const rows = () => library.shadowRoot!.querySelector<LyraTable<LibraryDocument>>('lr-table')?.rows.map(row => row.id) ?? [];
      await waitUntil(() => rows()[0] === 'p1', 'the first page loaded');
      const parent = library.parentNode!;
      library.remove();
      await new Promise(resolve => setTimeout(resolve));
      if (outcome === 'pending') hold = true; else fail = true;
      parent.appendChild(library);
      await library.updateComplete;
      await new Promise(resolve => setTimeout(resolve, 30));
      await library.updateComplete;
      expect(rows()).to.deep.equal([]);
      expect(library.shadowRoot!.textContent).to.not.include('Security Policy');
    });
  }
});
