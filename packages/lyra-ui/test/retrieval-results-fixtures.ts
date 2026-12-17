import type { LyraRetrievalResults } from '../src/components/lr-retrieval-results.js';
import type { LyraVirtualList } from '../src/components/layout/virtual-list/virtual-list.class.js';
import type { LyraCheckbox } from '../src/components/forms/checkbox/checkbox.class.js';
import type { RetrievalChunk } from '../src/ai/types.js';

export type SelectionDetail = { selectedChunkIds: string[]; chunks: RetrievalChunk[] };

export const chunks: RetrievalChunk[] = [
  {
    id: 'c1',
    text: 'Marie Curie won the Nobel Prize in Physics in 1903.',
    score: 0.6,
    source: { id: 's1', name: 'curie-bio.pdf' },
  },
  {
    id: 'c2',
    text: 'Radium and polonium were both discovered by Marie and Pierre Curie in 1898.',
    score: 0.92,
    source: { id: 's1', name: 'curie-bio.pdf' },
    metadata: { author: 'M. Curie', section: 'Discoveries' },
  },
  {
    id: 'c3',
    text: 'Unrelated background text about the periodic table.',
    score: 0.2,
    source: { id: 's2', name: 'chemistry-101.pdf' },
  },
];

// Rendered content lives inside the internal `<lr-virtual-list>`'s own shadow root whenever
// virtualized, exactly like `<lr-thread-list>`'s own data mode -- `querySelector(All)` never
// crosses that boundary, so reaching a row requires walking through it explicitly.
export function vlist(el: LyraRetrievalResults): LyraVirtualList {
  return el.shadowRoot!.querySelector('lr-virtual-list') as LyraVirtualList;
}

export function flatRows(el: LyraRetrievalResults): Element[] {
  return [...el.shadowRoot!.querySelectorAll('[part="row"]')];
}

// `<lr-checkbox>`'s own click handler lives on its internal `[part="base"]` span, not the host --
// a bare `.click()` on the custom element itself fires a `click` event at the host, which nothing
// inside its shadow root is listening for (see `checkbox.test.ts`'s own tests for the same idiom).
export function clickCheckbox(checkbox: LyraCheckbox): void {
  (checkbox.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).click();
}
