const MAX_ENTRIES = 256;

/**
 * Memoizes capability answers for one published snapshot; transient (busy/composing) answers are never kept.
 * A `compute()` that reentrantly advances the memo to a newer snapshot keeps its answer out of that snapshot's cache.
 */
export class AvailabilityMemo<Availability extends { reason?: string }> {
  private owner: unknown = null;
  private readonly answers = new Map<string, Availability>();

  get(owner: unknown, key: string, compute: () => Availability): Availability {
    if (this.owner !== owner) { this.owner = owner; this.answers.clear(); }
    const known = this.answers.get(key);
    if (known) return known;
    const answer = compute();
    if (this.owner === owner && answer.reason !== 'busy' && answer.reason !== 'composing') {
      if (this.answers.size >= MAX_ENTRIES) this.answers.delete(this.answers.keys().next().value!);
      this.answers.set(key, answer);
    }
    return answer;
  }
}
