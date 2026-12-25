import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createKeyStorage } from './key-storage.js';

/** An in-memory `Storage` shim with the Web Storage surface the key storage uses. */
class MemoryStorage implements Storage {
  private readonly map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
  keys(): string[] {
    return [...this.map.keys()];
  }
}

class FullStorage extends MemoryStorage {
  override setItem(): void {
    throw new Error('quota exceeded');
  }
}

const KEY = 'sk-test-secret-value';

test('toggling remember moves the key and forget clears both', () => {
  const session = new MemoryStorage();
  const local = new MemoryStorage();
  const keys = createKeyStorage({ session, local });
  keys.set('openai', KEY, true);
  assert.equal(local.length, 1);
  assert.equal(keys.remembered('openai'), true);
  assert.equal(keys.get('openai'), KEY);

  keys.set('openai', KEY, false);
  assert.equal(local.length, 0, 'switching back to session-only removes the localStorage entry');
  assert.equal(session.length, 1, 'sessionStorage keeps the key');
  assert.equal(keys.remembered('openai'), false);
  assert.equal(keys.get('openai'), KEY);

  keys.set('openai', KEY, true);
  keys.forget('openai');
  assert.equal(local.length, 0);
  assert.equal(session.length, 0);
  assert.equal(keys.get('openai'), null);
  assert.equal(keys.remembered('openai'), false);
});

test('a remembered key survives a new session', () => {
  const local = new MemoryStorage();
  createKeyStorage({ session: new MemoryStorage(), local }).set('anthropic', KEY, true);
  const later = createKeyStorage({ session: new MemoryStorage(), local });
  assert.equal(later.get('anthropic'), KEY);
  assert.equal(later.remembered('anthropic'), true);
});

test('storage key names never include the key value and are namespaced per provider', () => {
  const session = new MemoryStorage();
  const local = new MemoryStorage();
  const keys = createKeyStorage({ namespace: 'site', session, local });
  keys.set('openai', KEY, true);
  keys.set('mistral', 'other-secret', false);
  const names = [...session.keys(), ...local.keys()];
  assert.ok(names.length >= 2);
  for (const name of names) {
    assert.ok(!name.includes(KEY) && !name.includes('other-secret'));
    assert.ok(name.startsWith('site:'));
  }
  assert.equal(keys.get('mistral'), 'other-secret');
  assert.equal(keys.get('openai'), KEY);
});

test('providers are isolated from each other and from another namespace', () => {
  const session = new MemoryStorage();
  const local = new MemoryStorage();
  createKeyStorage({ session, local }).set('openai', KEY, false);
  const other = createKeyStorage({ namespace: 'other', session, local });
  assert.equal(other.get('openai'), null);
  assert.equal(createKeyStorage({ session, local }).get('mistral'), null);
});

test('an empty key clears the entry and a malformed provider id throws', () => {
  const session = new MemoryStorage();
  const keys = createKeyStorage({ session, local: new MemoryStorage() });
  keys.set('openai', KEY, false);
  keys.set('openai', '   ', false);
  assert.equal(keys.get('openai'), null);
  assert.equal(session.length, 0);
  assert.throws(() => keys.set('bad id', KEY, false), TypeError);
  assert.throws(() => keys.get('x'.repeat(65)), TypeError);
});

test('a failing storage still keeps the key for this page', () => {
  const keys = createKeyStorage({ session: new FullStorage(), local: new FullStorage() });
  keys.set('openai', KEY, true);
  assert.equal(keys.get('openai'), KEY);
  keys.forget('openai');
  assert.equal(keys.get('openai'), null);
});

test('without Web Storage the keys live in memory only', () => {
  const keys = createKeyStorage({ session: null, local: null });
  keys.set('openai', KEY, true);
  assert.equal(keys.get('openai'), KEY);
  assert.equal(keys.remembered('openai'), false);
});

test('a quota-exceeded setItem removes stale stored keys so get() returns the new in-memory key', () => {
  const session = new MemoryStorage();
  const local = new MemoryStorage();
  const keys = createKeyStorage({ session, local });
  keys.set('openai', 'old-key', true);
  assert.equal(keys.get('openai'), 'old-key');
  assert.equal(keys.remembered('openai'), true);

  session.setItem = () => { throw new Error('QuotaExceededError'); };
  local.setItem = () => { throw new Error('QuotaExceededError'); };
  keys.set('openai', 'new-key', true);
  assert.equal(keys.get('openai'), 'new-key');
  assert.equal(keys.remembered('openai'), false);
});

test('page storages that are absent or throw leave the key in memory, and an unusable namespace is refused', t => {
  const names = ['sessionStorage', 'localStorage'] as const;
  const own = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name));
  t.after(() => names.forEach((name, index) => (own[index] ? Object.defineProperty(globalThis, name, own[index]) : Reflect.deleteProperty(globalThis, name))));
  const refuse = (): never => { throw new DOMException('denied', 'SecurityError'); };
  const broken = { getItem: refuse, setItem: refuse, removeItem: refuse };
  for (const descriptor of [{ get: refuse }, { value: undefined }, { value: broken }]) {
    for (const name of names) Object.defineProperty(globalThis, name, { configurable: true, ...descriptor });
    const keys = createKeyStorage();
    keys.set('openai', KEY, true);
    assert.equal(keys.get('openai'), KEY);
    assert.equal(keys.remembered('openai'), false);
    keys.set('openai', undefined as unknown as string, true);
    assert.equal(keys.get('openai'), null, 'a key that is no text forgets the provider');
  }
  assert.throws(() => createKeyStorage({ namespace: 'two words' }), TypeError);
});
