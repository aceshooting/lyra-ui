import { fixture, html, waitUntil } from '@open-wc/testing';
import { registerLyraLocale } from '../../localization.js';
import { LYRA_DEFAULT_STRINGS } from '../../internal/localization.js';
import '../lr-embedding-explorer.js';
import '../lr-neighbor-list.js';
import type { LyraEmbeddingExplorer } from '../lr-embedding-explorer.js';
import type { LyraNeighborList } from '../lr-neighbor-list.js';

// A private-use catalog tag resolves to a fallback Intl locale, so memoized text must be keyed on
// the message locale's own catalog revision, not on the Intl locale's.
describe('retrieval memoized text under a re-registered private-use catalog', () => {
  it('relabels embedding points', async () => {
    registerLyraLocale('x-embp', { ...LYRA_DEFAULT_STRINGS, embeddingExplorerPoint: 'First {label}' });
    const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer locale="x-embp"
      .points=${[{ id: 'a', label: 'Alpha', x: 0, y: 0 }, { id: 'b', label: 'Beta', x: 1, y: 1 }]}></lr-embedding-explorer>`);
    const label = () => el.shadowRoot!.querySelector('[part~="point"]')?.getAttribute('aria-label') ?? '';
    await waitUntil(() => label().startsWith('First'), 'the first catalog labels the point');
    registerLyraLocale('x-embp', { ...LYRA_DEFAULT_STRINGS, embeddingExplorerPoint: 'Second {label}' });
    await waitUntil(() => label().startsWith('Second'), 'the re-registered catalog relabels the point');
  });

  it('relabels neighbor groups', async () => {
    registerLyraLocale('x-nbrg', { ...LYRA_DEFAULT_STRINGS, neighborGroupHeader: 'First {relation}' });
    const rows = [{ relation: 'links', direction: 'out', node: { id: 'n1', label: 'Node 1' } }];
    const el = await fixture<LyraNeighborList>(html`<lr-neighbor-list locale="x-nbrg" group-by-relation .rows=${rows}></lr-neighbor-list>`);
    const text = () => el.shadowRoot!.textContent ?? '';
    await waitUntil(() => text().includes('First links'), 'the first catalog names the group');
    registerLyraLocale('x-nbrg', { ...LYRA_DEFAULT_STRINGS, neighborGroupHeader: 'Second {relation}' });
    await waitUntil(() => text().includes('Second links'), 'the re-registered catalog renames the group');
  });
});
