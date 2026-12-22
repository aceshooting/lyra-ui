/**
 * Where a bring-your-own-key page keeps provider keys: `sessionStorage` by default (gone when the
 * tab closes), `localStorage` only when the user opts in to "remember on this device", and a
 * "forget" that clears both. Storage entry names carry the namespace and the provider id, never the
 * key. A storage that throws (quota, privacy mode, a sandboxed frame) falls back to this page's
 * memory, so entering a key always works for the current page.
 */

/** Provider keys for the browser transport; the only place a key lives besides its connector. */
export interface LiveKeyStorage {
  /** The key for `provider`, or null when none is stored. */
  get(provider: string): string | null;
  /**
   * Store a key. `remember: true` also writes `localStorage`; `remember: false` keeps it in
   * `sessionStorage` and removes any remembered copy. An empty or blank key forgets the provider.
   */
  set(provider: string, key: string, remember: boolean): void;
  /** Whether the key for `provider` is remembered on this device (`localStorage`). */
  remembered(provider: string): boolean;
  /** Remove the key from both storages and from memory. */
  forget(provider: string): void;
}

/** Options for `createKeyStorage`. `null` disables a storage; omitted means the page's own. */
export interface KeyStorageOptions {
  /** Prefix of every storage entry name; default `'lyra-live'`. */
  namespace?: string;
  session?: Storage | null;
  local?: Storage | null;
}

const PROVIDER = /^[A-Za-z0-9_.-]{1,64}$/u;
const NAMESPACE = /^[A-Za-z0-9_.:-]{1,64}$/u;

/** The page's storage, or null where reading it throws (sandboxed frames, disabled storage) or it is absent. */
function pageStorage(name: 'sessionStorage' | 'localStorage'): Storage | null {
  try {
    return (globalThis as Partial<Record<typeof name, Storage>>)[name] ?? null;
  } catch {
    return null;
  }
}

function read(storage: Storage | null, name: string): string | null {
  try {
    return storage?.getItem(name) ?? null;
  } catch {
    return null;
  }
}

function write(storage: Storage | null, name: string, value: string): boolean {
  if (!storage) return false;
  try {
    storage.setItem(name, value);
    return true;
  } catch {
    return false;
  }
}

function remove(storage: Storage | null, name: string): void {
  try {
    storage?.removeItem(name);
  } catch {
    // A storage that cannot be written holds nothing of ours.
  }
}

/**
 * Create a key storage. Provider ids must match `^[A-Za-z0-9_.-]{1,64}$` (a `TypeError`
 * otherwise); entries are named `<namespace>:key:<provider>`.
 */
export function createKeyStorage(o: KeyStorageOptions = {}): LiveKeyStorage {
  const namespace = o.namespace ?? 'lyra-live';
  if (!NAMESPACE.test(namespace)) throw new TypeError('createKeyStorage needs a short namespace.');
  const session = o.session === undefined ? pageStorage('sessionStorage') : o.session;
  const local = o.local === undefined ? pageStorage('localStorage') : o.local;
  const memory = new Map<string, string>();
  const entry = (provider: string): string => {
    if (typeof provider !== 'string' || !PROVIDER.test(provider)) throw new TypeError('Invalid provider id.');
    return `${namespace}:key:${provider}`;
  };
  const forget = (provider: string): void => {
    const name = entry(provider);
    memory.delete(name);
    remove(session, name);
    remove(local, name);
  };
  return {
    get(provider) {
      const name = entry(provider);
      return read(session, name) ?? read(local, name) ?? memory.get(name) ?? null;
    },
    set(provider, key, remember) {
      const name = entry(provider);
      const value = typeof key === 'string' ? key.trim() : '';
      if (!value) {
        forget(provider);
        return;
      }
      memory.set(name, value);
      if (!write(session, name, value)) remove(session, name);
      if (remember) {
        if (!write(local, name, value)) remove(local, name);
      } else {
        remove(local, name);
      }
    },
    remembered(provider) {
      return read(local, entry(provider)) !== null;
    },
    forget,
  };
}
