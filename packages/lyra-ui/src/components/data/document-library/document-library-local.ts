import { createInputMemo } from '../../../internal/input-memo.js';
import { getCollator, resolveIntlLocale } from '../../../internal/intl-cache.js';
import { foldSearchText, prepareNeedle } from '../../../internal/search-haystack.js';
import { compareNullable } from '../../../internal/sort-compare.js';
import type { TableSortDirection } from '../table/table.class.js';
import { FRESHNESS_RANK, type LibraryDocument } from './document-library-support.js';
import type { LibraryDocumentSortKey } from './document-library-types.js';

export interface DocumentLibraryLocalHost {
  readonly searchTerm: string;
  readonly tagFilter: readonly string[];
  readonly sortKey: LibraryDocumentSortKey;
  readonly sortDir: TableSortDirection;
  readonly filter?: (document: LibraryDocument, query: string) => boolean;
}

/** Memoized local search, tag-facet, date-cache, and sort projection for in-memory inventories. */
export class DocumentLibraryLocalProjection {
  private corpusMemo?: {
    documents: readonly LibraryDocument[];
    locale: string;
    fields: ReadonlyMap<LibraryDocument, readonly string[]>;
  };
  private readonly documentTags = new WeakMap<LibraryDocument, ReadonlySet<string>>();
  private readonly documentDates = new WeakMap<LibraryDocument, Date | undefined>();
  private sortLocale = 'en';

  constructor(
    private readonly host: DocumentLibraryLocalHost,
    private readonly readLocale: () => string,
    private readonly readDocuments: () => readonly LibraryDocument[],
    private readonly readExplicitRefresh: () => number,
    private readonly normalizeDateValue: (value: Date | string | undefined) => Date | undefined,
    private readonly readComparator: () => (a: LibraryDocument, b: LibraryDocument) => number,
  ) {}

  private defaultFilter = (document: LibraryDocument, query: string): boolean => {
    const documents = this.readDocuments();
    const locale = this.readLocale();
    if (this.corpusMemo?.documents !== documents || this.corpusMemo.locale !== locale) {
      const fields = new Map<LibraryDocument, readonly string[]>();
      for (const row of documents) {
        fields.set(
          row,
          [row.name, row.owner ?? '', ...(row.tags ?? [])].map((value) => foldSearchText(value, locale)),
        );
      }
      this.corpusMemo = { documents, locale, fields };
    }
    return this.corpusMemo.fields.get(document)!.some((value) => value.includes(query));
  };

  private matchesTagFilter(document: LibraryDocument): boolean {
    if (this.host.tagFilter.length === 0) return true;
    let tags = this.documentTags.get(document);
    if (!tags) {
      tags = new Set(document.tags ?? []);
      this.documentTags.set(document, tags);
    }
    return this.host.tagFilter.every((tag) => tags.has(tag));
  }

  documentDate(document: LibraryDocument): Date | undefined {
    if (!this.documentDates.has(document)) {
      this.documentDates.set(document, this.normalizeDateValue(document.updatedAt));
    }
    return this.documentDates.get(document);
  }

  sortValue(document: LibraryDocument): string | number {
    switch (this.host.sortKey) {
      case 'freshness':
        return document.freshness ? FRESHNESS_RANK[document.freshness] : 3;
      case 'updatedAt':
        return this.documentDate(document)?.getTime() ?? 0;
      case 'name':
        return document.name;
      case 'version':
        return document.version ?? '';
      case 'owner':
        return document.owner ?? '';
      default:
        return '';
    }
  }

  compare(a: LibraryDocument, b: LibraryDocument): number {
    return compareNullable(
      this.sortValue(a),
      this.sortValue(b),
      this.host.sortDir === 'asc' ? 1 : -1,
      this.sortLocale,
    );
  }

  private readonly matchMemo = createInputMemo(
    (
      documents: readonly LibraryDocument[],
      query: string,
      _tags: readonly string[],
      filter: DocumentLibraryLocalHost['filter'],
      _locale: string,
      _refresh: number,
    ): LibraryDocument[] => {
      const match = filter ?? this.defaultFilter;
      return documents.filter(
        (document) => (query === '' || match(document, query)) && this.matchesTagFilter(document),
      );
    },
  );

  get matchingDocuments(): LibraryDocument[] {
    const locale = resolveIntlLocale(this.readLocale());
    const term = this.host.searchTerm ?? '';
    const query = this.host.filter
      ? term.trim().toLocaleLowerCase(locale)
      : prepareNeedle(term, locale);
    return this.matchMemo(
      this.readDocuments(),
      query,
      this.host.tagFilter,
      this.host.filter,
      locale,
      this.host.filter ? this.readExplicitRefresh() : 0,
    );
  }

  private readonly sortMemo = createInputMemo(
    (
      rows: LibraryDocument[],
      key: LibraryDocumentSortKey,
      _direction: TableSortDirection,
      locale: string,
    ): LibraryDocument[] => {
      this.sortLocale = locale;
      if (key === 'updatedAt') {
        for (const row of rows) this.documentDate(row);
      }
      return [...rows].sort(this.readComparator());
    },
  );

  get sortedDocuments(): LibraryDocument[] {
    return this.sortMemo(
      this.matchingDocuments,
      this.host.sortKey,
      this.host.sortDir,
      this.readLocale(),
    );
  }

  private readonly documentTagIndex = createInputMemo(
    (documents: readonly LibraryDocument[], locale: string) => {
      const tags = new Set<string>();
      for (const document of documents) {
        for (const tag of document.tags ?? []) tags.add(tag);
      }
      return { sorted: [...tags].sort(getCollator(locale).compare), tags };
    },
  );

  get allTags(): string[] {
    return this.documentTagIndex(this.readDocuments(), this.readLocale()).sorted;
  }

  get tagSet(): ReadonlySet<string> {
    return this.documentTagIndex(this.readDocuments(), this.readLocale()).tags;
  }

  private readonly selectedIdSetFor = createInputMemo((ids: readonly string[]) => new Set(ids));

  selectedIdSet(ids: readonly string[]): ReadonlySet<string> {
    return this.selectedIdSetFor(ids);
  }
}
