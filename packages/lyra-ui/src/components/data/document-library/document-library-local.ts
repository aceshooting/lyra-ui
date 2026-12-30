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
  readonly query: string;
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
  private ascendingCorpusMemo?: {
    documents: readonly LibraryDocument[];
    key: LibraryDocumentSortKey;
    locale: string;
    ascending: LibraryDocument[];
    equalWithPrev: Uint8Array;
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
    private readonly defaultComparator?: (a: LibraryDocument, b: LibraryDocument) => number,
  ) {}

  private ensureHaystacks(documents: readonly LibraryDocument[], locale: string): ReadonlyMap<LibraryDocument, string> {
    if (this.corpusMemo?.documents === documents && this.corpusMemo.locale === locale) {
      return this.corpusMemo.haystacks;
    }
    const asciiSafe = isAsciiSearchLocale(locale);
    const haystacks = new Map<LibraryDocument, string>();
    for (let i = 0; i < documents.length; i += 1) {
      const row = documents[i]!;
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
    return haystacks;
  }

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
    return this.documentDateMs.get(document) ?? this.documentDate(document)?.getTime() ?? 0;
  }

  private sortField(document: LibraryDocument, key: LibraryDocumentSortKey): string {
    return key === 'name' ? document.name : key === 'owner' ? (document.owner ?? '') : (document.version ?? '');
  }

  compare(a: LibraryDocument, b: LibraryDocument): number {
    const key = this.sortKeyCache;
    const dir = this.sortDirSign;
    if (key === 'updatedAt' || key === 'freshness') {
      const la = key === 'updatedAt' ? this.documentTimeMs(a) : (a.freshness ? FRESHNESS_RANK[a.freshness] : 3);
      const lb = key === 'updatedAt' ? this.documentTimeMs(b) : (b.freshness ? FRESHNESS_RANK[b.freshness] : 3);
      return la === lb ? 0 : (la < lb ? -1 : 1) * dir;
    }
    const la = this.sortField(a, key);
    const lb = this.sortField(b, key);
    return la === lb ? 0 : this.sortCollator.compare(la, lb) * dir;
  }

  private bucketSort(buckets: readonly LibraryDocument[][], n: number): { ascending: LibraryDocument[]; equalWithPrev: Uint8Array } {
    const ascending: LibraryDocument[] = new Array(n);
    const equalWithPrev = new Uint8Array(n);
    let out = 0;
    for (const bucket of buckets) {
      for (let i = 0; i < bucket.length; i += 1) {
        if (i > 0) equalWithPrev[out] = 1;
        ascending[out++] = bucket[i]!;
      }
    }
    return { ascending, equalWithPrev };
  }

  private sortAscendingFast(
    documents: readonly LibraryDocument[],
    key: LibraryDocumentSortKey,
    locale: string,
  ): { ascending: LibraryDocument[]; equalWithPrev: Uint8Array } {
    const n = documents.length;
    if (n <= 1) return { ascending: [...documents], equalWithPrev: new Uint8Array(n) };
    if (key === 'freshness') {
      const buckets: LibraryDocument[][] = [[], [], [], []];
      for (const doc of documents) buckets[doc.freshness ? FRESHNESS_RANK[doc.freshness] : 3]!.push(doc);
      return this.bucketSort(buckets, n);
    }
    if (key === 'updatedAt') {
      const times = new Float64Array(n);
      const idx = Array.from({ length: n }, (_, i) => ((times[i] = this.documentTimeMs(documents[i]!)), i));
      idx.sort((a, b) => times[a]! - times[b]!);
      const equalWithPrev = new Uint8Array(n);
      const ascending = idx.map((k, i) => {
        if (i > 0 && times[k] === times[idx[i - 1]!]) equalWithPrev[i] = 1;
        return documents[k]!;
      });
      return { ascending, equalWithPrev };
    }
    const collator = getCollator(locale, { numeric: true });
    this.sortCollator = collator;
    const keys = documents.map((doc) => this.sortField(doc, key));
    const unique = new Set<string>();
    const cap = n >>> 1;
    let lowCard = n >= 16;
    for (const k of keys) {
      if (lowCard) {
        unique.add(k);
        if (unique.size > cap) lowCard = false;
      }
    }
    if (lowCard) {
      const distinct = [...unique].sort(collator.compare);
      const rankByText = new Map<string, number>();
      let groups = 0;
      for (let i = 0; i < distinct.length; i += 1) {
        if (i > 0 && collator.compare(distinct[i - 1]!, distinct[i]!) !== 0) groups += 1;
        rankByText.set(distinct[i]!, groups);
      }
      const buckets: LibraryDocument[][] = Array.from({ length: groups + 1 }, () => []);
      for (let i = 0; i < n; i += 1) buckets[rankByText.get(keys[i]!)!]!.push(documents[i]!);
      return this.bucketSort(buckets, n);
    }
    const idx = Array.from({ length: n }, (_, i) => i);
    idx.sort((a, b) => (keys[a] === keys[b] ? 0 : collator.compare(keys[a]!, keys[b]!)));
    const equalWithPrev = new Uint8Array(n);
    const ascending = idx.map((k, i) => {
      if (i > 0 && (keys[k] === keys[idx[i - 1]!] || collator.compare(keys[idx[i - 1]!]!, keys[k]!) === 0)) {
        equalWithPrev[i] = 1;
      }
      return documents[k]!;
    });
    return { ascending, equalWithPrev };
  }

  private stableReverse(ascending: readonly LibraryDocument[], equalWithPrev: Uint8Array): LibraryDocument[] {
    const result: LibraryDocument[] = new Array(ascending.length);
    let out = 0;
    for (let end = ascending.length; end > 0;) {
      let start = end - 1;
      while (start > 0 && equalWithPrev[start] === 1) start -= 1;
      for (let i = start; i < end; i += 1) result[out++] = ascending[i]!;
      end = start;
    }
    return result;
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
      const comparator = this.readComparator();
      if (this.defaultComparator && comparator !== this.defaultComparator) {
        if (key === 'updatedAt') for (const row of documents) this.documentDate(row);
        else if (key !== 'freshness') this.sortCollator = getCollator(locale, { numeric: true });
        return [...documents].sort(comparator);
      }
      const memoLocale = key === 'updatedAt' || key === 'freshness' ? '' : locale;
      let asc = this.ascendingCorpusMemo;
      if (!asc || asc.documents !== documents || asc.key !== key || asc.locale !== memoLocale) {
        asc = { documents, key, locale: memoLocale, ...this.sortAscendingFast(documents, key, locale) };
        this.ascendingCorpusMemo = asc;
      }
      return direction === 'asc' ? asc.ascending : this.stableReverse(asc.ascending, asc.equalWithPrev);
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
      if (filter && query !== '') {
        return sorted.filter((doc) => {
          // A Date remains mutable inside a frozen document record.
          const input = doc.updatedAt instanceof Date
            ? Object.freeze({ ...doc, updatedAt: new Date(doc.updatedAt.getTime()) })
            : doc;
          return filter(input, query) && this.matchesTagFilter(doc);
        });
      }
      const hasTags = tags.length > 0;
      if (query === '') return sorted.filter((doc) => this.matchesTagFilter(doc));
      const locale = this.readLocale();
      if (query.includes('\u0000')) {
        const asciiSafe = isAsciiSearchLocale(locale);
        return sorted.filter((doc) =>
          (!hasTags || this.matchesTagFilter(doc)) &&
          [doc.name, doc.owner ?? '', ...(doc.tags ?? [])].some((v) => foldDocumentText(v, locale, asciiSafe).includes(query)),
        );
      }
      const haystacks = this.ensureHaystacks(this.readDocuments(), locale);
      return sorted.filter((doc) => (!hasTags || this.matchesTagFilter(doc)) && haystacks.get(doc)?.includes(query) === true);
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
    const term = this.host.query ?? '';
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
