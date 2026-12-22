import { createInputMemo } from '../../../internal/input-memo.js';
import { getCollator, resolveIntlLocale } from '../../../internal/intl-cache.js';
import { foldSearchText, prepareNeedle } from '../../../internal/search-haystack.js';
import type { TableSortDirection } from '../table/table.class.js';
import { FRESHNESS_RANK, type LibraryDocument } from './document-library-support.js';
import type { LibraryDocumentSortKey } from './document-library-types.js';

function isAsciiSearchLocale(intlLocale: string): boolean {
  const primary = intlLocale.slice(0, 2).toLowerCase();
  return primary !== 'tr' && primary !== 'az' && primary !== 'lt';
}

function isAsciiText(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    if (text.charCodeAt(index) > 0x7f) return false;
  }
  return true;
}

function foldDocumentText(text: string, locale: string, asciiSafe: boolean): string {
  if (!text) return '';
  if (asciiSafe && isAsciiText(text)) return text.toLowerCase();
  return foldSearchText(text, locale);
}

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
    haystacks: ReadonlyMap<LibraryDocument, string>;
  };
  private readonly documentTags = new WeakMap<LibraryDocument, ReadonlySet<string>>();
  private readonly documentDates = new WeakMap<LibraryDocument, Date | undefined>();
  private readonly documentDateMs = new WeakMap<LibraryDocument, number>();
  private sortKeyCache: LibraryDocumentSortKey = 'name';
  private sortDirSign: 1 | -1 = 1;
  private sortCollator: Intl.Collator = getCollator('en', { numeric: true });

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
    const asciiSafe = isAsciiSearchLocale(locale);
    if (query.includes('\u0000')) {
      const fields = [document.name, document.owner ?? '', ...(document.tags ?? [])];
      return fields.some((value) => foldDocumentText(value, locale, asciiSafe).includes(query));
    }
    if (this.corpusMemo?.documents !== documents || this.corpusMemo.locale !== locale) {
      const haystacks = new Map<LibraryDocument, string>();
      for (const row of documents) {
        let joined = `${foldDocumentText(row.name, locale, asciiSafe)}\u0000${foldDocumentText(row.owner ?? '', locale, asciiSafe)}`;
        const tags = row.tags;
        if (tags && tags.length > 0) {
          for (let index = 0; index < tags.length; index += 1) {
            joined += `\u0000${foldDocumentText(tags[index]!, locale, asciiSafe)}`;
          }
        }
        haystacks.set(row, joined);
      }
      this.corpusMemo = { documents, locale, haystacks };
    }
    return this.corpusMemo.haystacks.get(document)?.includes(query) === true;
  };

  private matchesTagFilter(document: LibraryDocument): boolean {
    const required = this.host.tagFilter;
    if (required.length === 0) return true;
    const rawTags = document.tags;
    if (!rawTags || rawTags.length === 0) return false;
    if (required.length === 1) return rawTags.includes(required[0]!);
    if (rawTags.length <= 6) {
      for (let index = 0; index < required.length; index += 1) {
        if (!rawTags.includes(required[index]!)) return false;
      }
      return true;
    }
    let tags = this.documentTags.get(document);
    if (!tags) {
      tags = new Set(rawTags);
      this.documentTags.set(document, tags);
    }
    return required.every((tag) => tags.has(tag));
  }

  documentDate(document: LibraryDocument): Date | undefined {
    if (!this.documentDates.has(document)) {
      const normalized = this.normalizeDateValue(document.updatedAt);
      this.documentDates.set(document, normalized);
      this.documentDateMs.set(document, normalized?.getTime() ?? 0);
    }
    return this.documentDates.get(document);
  }

  private documentTimeMs(document: LibraryDocument): number {
    const cached = this.documentDateMs.get(document);
    if (cached !== undefined) return cached;
    return this.documentDate(document)?.getTime() ?? 0;
  }

  sortValue(document: LibraryDocument): string | number {
    switch (this.host.sortKey) {
      case 'freshness':
        return document.freshness ? FRESHNESS_RANK[document.freshness] : 3;
      case 'updatedAt':
        return this.documentTimeMs(document);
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
    const key = this.sortKeyCache;
    const dir = this.sortDirSign;
    if (key === 'updatedAt') {
      const la = this.documentTimeMs(a);
      const lb = this.documentTimeMs(b);
      return la === lb ? 0 : (la < lb ? -1 : 1) * dir;
    }
    if (key === 'freshness') {
      const la = a.freshness ? FRESHNESS_RANK[a.freshness] : 3;
      const lb = b.freshness ? FRESHNESS_RANK[b.freshness] : 3;
      return la === lb ? 0 : (la < lb ? -1 : 1) * dir;
    }
    const la = key === 'name' ? a.name : key === 'owner' ? (a.owner ?? '') : key === 'version' ? (a.version ?? '') : '';
    const lb = key === 'name' ? b.name : key === 'owner' ? (b.owner ?? '') : key === 'version' ? (b.version ?? '') : '';
    if (la === lb) return 0;
    return this.sortCollator.compare(la, lb) * dir;
  }

  private readonly sortedCorpusMemo = createInputMemo(
    (
      documents: readonly LibraryDocument[],
      key: LibraryDocumentSortKey,
      direction: TableSortDirection,
      locale: string,
    ): LibraryDocument[] => {
      this.sortKeyCache = key;
      this.sortDirSign = direction === 'asc' ? 1 : -1;
      if (key === 'updatedAt') {
        for (const row of documents) this.documentDate(row);
      } else if (key !== 'freshness') {
        this.sortCollator = getCollator(locale, { numeric: true });
      }
      return [...documents].sort(this.readComparator());
    },
  );

  private readonly filteredSortedMemo = createInputMemo(
    (
      sorted: readonly LibraryDocument[],
      query: string,
      tags: readonly string[],
      filter: DocumentLibraryLocalHost['filter'],
      _locale: string,
      _refresh: number,
    ): LibraryDocument[] => {
      if (query === '' && tags.length === 0) return sorted as LibraryDocument[];
      const match = filter ?? this.defaultFilter;
      return sorted.filter(
        (document) => (query === '' || match(document, query)) && this.matchesTagFilter(document),
      );
    },
  );

  get sortedDocuments(): LibraryDocument[] {
    const rawLocale = this.readLocale();
    const sorted = this.sortedCorpusMemo(
      this.readDocuments(),
      this.host.sortKey,
      this.host.sortDir,
      rawLocale,
    );
    const intlLocale = resolveIntlLocale(rawLocale);
    const term = this.host.searchTerm ?? '';
    const query = this.host.filter
      ? term.trim().toLocaleLowerCase(intlLocale)
      : prepareNeedle(term, intlLocale);
    return this.filteredSortedMemo(
      sorted,
      query,
      this.host.tagFilter,
      this.host.filter,
      intlLocale,
      this.host.filter ? this.readExplicitRefresh() : 0,
    );
  }

  get matchingDocuments(): LibraryDocument[] {
    return this.sortedDocuments;
  }

  private readonly documentIdSetMemo = createInputMemo((documents: readonly LibraryDocument[]) => {
    const ids = new Set<string>();
    for (const document of documents) ids.add(document.id);
    return ids;
  });

  get documentIdSet(): ReadonlySet<string> {
    return this.documentIdSetMemo(this.readDocuments());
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
