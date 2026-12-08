import type { LyraVirtualListIndexedSource } from '../../layout/virtual-list/virtual-list.class.js';

/** A frozen one-based page-number source for `<lr-virtual-list>`, keyed by page number. */
export function createPageNumberSource(count: number): LyraVirtualListIndexedSource<number> {
  return Object.freeze({
    count,
    itemAt: (index: number) => index + 1,
    keyAt: (index: number) => index + 1,
    indexOfKey: (key: string | number) => typeof key === 'number' ? key - 1 : -1,
  });
}

/** Lifecycle state shared by page-addressed viewers and `<lr-page-rail>`. */
export type LyraPageViewerStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Atomic, readonly state for a page-addressed document. `identity` changes at the start of every
 * load transaction, including a same-URL or same-page-count replacement, so consumers can discard
 * cached thumbnails without trying to infer document identity from `src`.
 */
export interface LyraPageViewerSnapshot {
  readonly identity: number;
  readonly status: LyraPageViewerStatus;
  readonly page: number;
  readonly pageCount: number;
}

/** Owns the atomic snapshot and identity shared by page-addressed viewers. */
export class PageViewerSnapshotController {
  private identity = 0;
  private current: LyraPageViewerSnapshot = Object.freeze({
    identity: 0,
    status: 'idle',
    page: 1,
    pageCount: 0,
  });

  get value(): LyraPageViewerSnapshot { return this.current; }

  advance(): void { this.identity++; }

  reset(): void {
    this.advance();
    this.current = Object.freeze({ identity: this.identity, status: 'idle', page: 1, pageCount: 0 });
  }

  publish(status: LyraPageViewerSnapshot['status'], page: number, pageCount: number): LyraPageViewerSnapshot | null {
    const snapshot: LyraPageViewerSnapshot = Object.freeze({
      identity: this.identity,
      status,
      page: status === 'ready' ? page : 1,
      pageCount: status === 'ready' ? pageCount : 0,
    });
    const previous = this.current;
    if (
      previous.identity === snapshot.identity
      && previous.status === snapshot.status
      && previous.page === snapshot.page
      && previous.pageCount === snapshot.pageCount
    ) return null;
    this.current = snapshot;
    return snapshot;
  }
}
