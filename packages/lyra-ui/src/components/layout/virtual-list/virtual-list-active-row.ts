import { isIndexedSource, type VirtualListKey } from './virtual-list-measurements.js';
import { indexOfSourceKey } from '../../../internal/virtual-list-source.js';
import type { LyraVirtualListSource } from './virtual-list-types.js';

type KeyFunction<T> = ((item: T, index: number) => string | number) | undefined;

/** Finds the row of `activeItemId`, once for each source, length, id and key function. */
export class ActiveRow<T> {
  #source?: LyraVirtualListSource<T> | undefined;
  #count = -1;
  #id: VirtualListKey = '';
  #keyFunction: KeyFunction<T>;
  #index = -1;

  constructor(
    private readonly count: () => number,
    private readonly inArray: (id: VirtualListKey, count: number) => number,
  ) {}

  forget(): void {
    this.#source = undefined;
    this.#keyFunction = undefined;
    this.#id = '';
  }

  indexIn(source: LyraVirtualListSource<T>, id: VirtualListKey, keyFunction: KeyFunction<T>): number {
    if (id === '') return -1;
    const count = this.count();
    if (this.#source === source && this.#count === count && Object.is(this.#id, id) && this.#keyFunction === keyFunction) {
      return this.#index;
    }
    this.#source = source;
    this.#count = count;
    this.#id = id;
    this.#keyFunction = keyFunction;
    this.#index = -1;
    if (!isIndexedSource(source)) this.#index = this.inArray(id, count);
    else if (!keyFunction) this.#index = indexOfSourceKey(source, id);
    return this.#index;
  }
}
