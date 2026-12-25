import { normalizeAutocorrect } from './converters.js';

/**
 * Backing state for a control whose `autocorrect` can be unset: the text of the native attribute,
 * `''` while unset. A boolean `autocorrect` accessor and a deprecated string `autoCorrect` accessor
 * read and write the same state. Bind the field with `autocorrect=${hint.text || nothing}`.
 */
export class AutocorrectHint {
  constructor(
    private readonly host: { requestUpdate(): void },
    private current: string,
  ) {}

  /** The native attribute text, or `''` while unset. */
  get text(): string { return this.current; }

  /** Whether the browser may autocorrect; an unset hint leaves it on. */
  get enabled(): boolean { return normalizeAutocorrect(this.current); }

  /** Writes a boolean, or attribute text as given; `null`, `undefined` and `''` unset the hint. */
  set(next: boolean | string | null | undefined): void {
    const text = typeof next === 'boolean' ? (next ? 'on' : 'off') : (next ?? '');
    if (text === this.current) return;
    this.current = text;
    // Unset and on read as the same boolean, so the accessor alone cannot see every change.
    this.host.requestUpdate();
  }
}
