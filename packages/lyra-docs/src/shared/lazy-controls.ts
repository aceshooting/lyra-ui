/**
 * Shared lazy custom-element loader registry for companion editors.
 * Each loader is retired only after it succeeds; a failed load keeps its entry so a later request
 * retries, and concurrent requests for the same name share one in-flight attempt.
 */
export function createControlLoader(): {
  readonly provide: (entries: Readonly<Record<string, () => Promise<unknown>>>) => void;
  readonly load: (...names: string[]) => Promise<boolean[]>;
} {
  const loaders = new Map<string, () => Promise<unknown>>();
  const inFlight = new Map<string, Promise<boolean>>();
  return {
    provide(entries) {
      for (const [name, load] of Object.entries(entries)) loaders.set(name, load);
    },
    load(...names) {
      return Promise.all(names.map(name => {
        const pending = inFlight.get(name);
        if (pending) return pending;
        const load = loaders.get(name);
        if (!load) return Promise.resolve(true);
        const attempt = Promise.resolve().then(load).then(() => {
          if (loaders.get(name) === load) loaders.delete(name);
          return true;
        }, () => false).finally(() => { inFlight.delete(name); });
        inFlight.set(name, attempt);
        return attempt;
      }));
    },
  };
}
