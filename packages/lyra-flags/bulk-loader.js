/**
 * Builds a lazy-retry loader closure shared across bulk flag entries.
 * Calls `loadTable()` on first use and caches the promise; if it rejects, clears the cache so a
 * subsequent call can retry.
 * @template T
 * @param {() => Promise<T>} loadTable
 * @returns {() => Promise<T>}
 */
export function createLazyTableLoader(loadTable) {
  let pending;
  return () => {
    if (!pending) {
      const attempt = loadTable();
      pending = attempt;
      void attempt.catch(() => {
        if (pending === attempt) pending = undefined;
      });
    }
    return pending;
  };
}
