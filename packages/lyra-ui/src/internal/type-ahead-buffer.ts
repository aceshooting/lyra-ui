import { DebounceController } from './debounce-controller.js';
import { resolveIntlLocale } from './intl-cache.js';

/** Per-item folded-label memo for `TypeAheadBuffer.match()`: an item's label is case-folded once per
 *  label and locale rather than on every keystroke. */
export type TypeAheadMemo = WeakMap<object, { label: string; locale: string; folded: string }>;

/** Folds a key or label for comparison; `locale` is already resolved. */
export type TypeAheadFold = (text: string, locale: string) => string;

const lowerCase: TypeAheadFold = (text, locale) => text.toLocaleLowerCase(resolveIntlLocale(locale));

/** A listbox type-ahead buffer: printable keys accumulate and clear 500 ms after the last one, on the
 *  realm the host lives in, so "b" then "a" narrows to "ba" and an adopted host never clears a buffer
 *  that belongs to another document. `fold` (default: locale lower-casing) applies to each key and,
 *  memoized, to each candidate label; pass `foldSearchText` for accent-insensitive matching. */
export class TypeAheadBuffer {
  text = '';
  readonly #keys: string[] = [];
  readonly #reset: DebounceController<Window>;

  constructor(private readonly host: Element, private readonly fold: TypeAheadFold = lowerCase) {
    this.#reset = new DebounceController<Window>(
      500,
      (armedIn) => {
        if (host.ownerDocument.defaultView === armedIn) {
          this.text = '';
          this.#keys.length = 0;
        }
      },
      () => host.ownerDocument.defaultView,
    );
  }

  /** Appends one key (case-folded for `locale`), restarts the reset timer and returns the buffer. */
  add(key: string, locale: string): string {
    this.#reset.cancel();
    const folded = this.fold(key, resolveIntlLocale(locale));
    this.#keys.push(folded);
    this.text += folded;
    const view = this.host.ownerDocument.defaultView;
    if (view) this.#reset.push(view);
    return this.text;
  }

  /** Printable, unmodified keys only (one code point, so also letters outside the basic plane); composition must finish before a list moves. */
  accepts(event: KeyboardEvent): boolean {
    return !event.defaultPrevented && !event.isComposing && event.keyCode !== 229 &&
      !event.altKey && !event.ctrlKey && !event.metaKey && /^.$/su.test(event.key);
  }

  /** Finds the next prefix match, starting at `current` while narrowing a multi-key prefix and
   *  after `current` on a single-key search or repeated single-character fallback, wrapping across
   *  available entries. An optional `memo` (object items only) caches each item's folded label per
   *  label and locale. */
  match<T>(
    items: readonly T[],
    current: number,
    label: (item: T) => string,
    locale: string,
    isAvailable: (item: T) => boolean = () => true,
    memo?: TypeAheadMemo,
  ): number | null {
    if (!this.text || items.length === 0) return null;
    const resolvedLocale = resolveIntlLocale(locale);
    const foldedLabel = (item: T): string => {
      const text = label(item);
      if (memo && typeof item === 'object' && item !== null) {
        const cached = memo.get(item);
        if (cached?.label === text && cached.locale === resolvedLocale) return cached.folded;
        const folded = this.fold(text, resolvedLocale);
        memo.set(item, { label: text, locale: resolvedLocale, folded });
        return folded;
      }
      return this.fold(text, resolvedLocale);
    };
    const scan = (prefix: string, startOffset: number): number | null => {
      for (let step = 0; step < items.length; step++) {
        const index = ((current + startOffset + step) % items.length + items.length) % items.length;
        const item = items[index];
        // `isAvailable` may read styles, so only a match asks.
        if (item !== undefined && foldedLabel(item).startsWith(prefix) && isAvailable(item)) return index;
      }
      return null;
    };
    const multiKey = this.#keys.length > 1;
    const primary = scan(this.text, multiKey && current >= 0 ? 0 : 1);
    if (primary !== null) return primary;
    const firstKey = this.#keys[0];
    if (multiKey && firstKey && this.#keys.every((key) => key === firstKey)) {
      return scan(firstKey, 1);
    }
    return null;
  }

  /** Preserve a pending lookup when labels can arrive after the next key's timeout. */
  snapshot(): TypeAheadBuffer {
    const copy = new TypeAheadBuffer(this.host, this.fold);
    copy.text = this.text;
    for (const key of this.#keys) copy.#keys.push(key);
    return copy;
  }

  clear(): void {
    this.#reset.cancel();
    this.text = '';
    this.#keys.length = 0;
  }
}
