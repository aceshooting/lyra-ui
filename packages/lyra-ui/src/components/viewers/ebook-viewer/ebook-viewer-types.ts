// Public table-of-contents and event types of `lr-ebook-viewer`.

/** One flattened entry of an EPUB's own navigation document (`book.navigation.toc`). `level`
 *  starts at 1 for a top-level entry and increases with nesting depth. */
export interface EbookTocItem {
  id: string;
  label: string;
  href: string;
  level: number;
}
