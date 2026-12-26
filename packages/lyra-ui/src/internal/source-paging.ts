import { finiteInteger } from './numbers.js';

/** Provider rows per page when `sourcePageSize` is unset or unusable. */
const DEFAULT_SOURCE_PAGE_SIZE = 100;
/** Largest provider page a host requests. */
const MAX_SOURCE_PAGE_SIZE = 500;

/** A host's `sourcePageSize`, normalized to 1..500 (100 when not a finite number). */
export function normalizeSourcePageSize(value: number): number {
  return finiteInteger(value, DEFAULT_SOURCE_PAGE_SIZE, 1, MAX_SOURCE_PAGE_SIZE);
}

/** A host's `sourcePageNumber`: at least 1, bounded so its last record offset stays a safe integer. */
export function normalizeSourcePageNumber(value: number, pageSize: number): number {
  return finiteInteger(value, 1, 1, Math.floor(Number.MAX_SAFE_INTEGER / normalizeSourcePageSize(pageSize)));
}

/** The number, from 1, of the page holding the record at zero-based `index`. */
export function sourcePageNumberOfRecord(index: number, pageSize: number): number {
  return Math.floor(index / normalizeSourcePageSize(pageSize)) + 1;
}

/** The zero-based index of the first record of page `pageNumber`. */
export function sourcePageStart(pageNumber: number, pageSize: number): number {
  return (pageNumber - 1) * pageSize;
}

/**
 * Makes `page`, the name this position had while it counted from 0, throw on `payload`. Read as
 * `undefined` it would reach a backend as a missing page and return the first page again and again.
 * The accessor is not enumerable, so copying or serializing the payload still works.
 */
export function rejectZeroBasedPage<T extends { readonly pageNumber: number }>(payload: T): T {
  return Object.defineProperty(payload, 'page', {
    get(): never {
      throw new TypeError("'page' was removed because it counted from 0; use 'pageNumber', which starts at 1.");
    },
  });
}

/**
 * Remembers the query inputs (search, filters, sort, page size, ...) of the last provider request.
 * {@link changed} reports when any input differs by identity from the previous call, which is when
 * a host returns to the first page; the first call after {@link clear} never reports a change.
 */
export class SourceQueryInputs {
  private last?: readonly unknown[];

  /** The inputs of the last request, or `undefined` before the first one and after a clear. */
  get current(): readonly unknown[] | undefined {
    return this.last;
  }

  changed(inputs: readonly unknown[]): boolean {
    const last = this.last;
    this.last = inputs;
    return last !== undefined && (last.length !== inputs.length || inputs.some((value, index) => value !== last[index]));
  }

  clear(): void {
    this.last = undefined;
  }
}
