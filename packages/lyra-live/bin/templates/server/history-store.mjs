// A ConversationStore (see @aceshooting/lyra-live/history.js) that keeps one JSON file per
// conversation in a directory. Bounded: the newest records per conversation and the conversations
// stored to most recently are kept, older ones are dropped. That order comes from the file times,
// not from the records' createdAt, which a browser-mode page sends. With an `identify` hook in
// server.mjs a file also names its owner, and nobody else can list, read, extend or delete it.
// Each write goes to a temporary file that is renamed over the old one, so a crash never leaves
// half a file. Writes are serialized within this process; run one server process per directory.
// Swap this for your database when you outgrow it.
import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LiveHistoryConflictError } from '@aceshooting/lyra-live/history.js';

const ID = /^[A-Za-z0-9_-]{8,64}$/u;
const SUFFIX = '.json';

const isPlainObject = value => typeof value === 'object' && value !== null && !Array.isArray(value);
const isStoredRecord = item => isPlainObject(item) && typeof item.id === 'string' && typeof item.conversationId === 'string' && (item.mode === 'hosted' || item.mode === 'byok');
const isStoredOwner = value => value === null || typeof value === 'string' || isPlainObject(value);

/** Validate a parsed conversation file; refuse unknown shapes and extra envelope keys. */
function parseDocument(stored) {
  if (Array.isArray(stored)) {
    if (!stored.every(isStoredRecord)) throw new Error('Unrecognized conversation file.');
    return { owner: null, records: stored };
  }
  if (!isPlainObject(stored)) throw new Error('Unrecognized conversation file.');
  const keys = Object.keys(stored);
  if (!keys.length || keys.some(key => key !== 'owner' && key !== 'records')) {
    throw new Error('Unrecognized conversation file.');
  }
  if (!Array.isArray(stored.records) || !stored.records.every(isStoredRecord)) {
    throw new Error('Unrecognized conversation file.');
  }
  if (Object.hasOwn(stored, 'owner') && !isStoredOwner(stored.owner)) {
    throw new Error('Unrecognized conversation file.');
  }
  return { owner: stored.owner ?? null, records: stored.records };
}

/** Canonical value equality for owners (`null`/`undefined` = nobody); independent of object key order. */
function sameOwner(a, b) {
  const left = a ?? null;
  const right = b ?? null;
  if (left === right) return true;
  if (typeof left !== typeof right || left === null || right === null) return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((item, i) => sameOwner(item, right[i]));
  }
  if (!isPlainObject(left) || !isPlainObject(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key => Object.hasOwn(right, key) && sameOwner(left[key], right[key]));
}

/**
 * @param {{ directory: string, maxConversations?: number, maxRecordsPerConversation?: number }} options
 * @returns {import('@aceshooting/lyra-live/history.js').ConversationStore}
 */
export function jsonFileConversationStore({ directory, maxConversations = 500, maxRecordsPerConversation = 50 }) {
  const conversationLimit = maxConversations >= 1 ? Math.floor(maxConversations) : 1;
  const recordLimit = maxRecordsPerConversation >= 1 ? Math.floor(maxRecordsPerConversation) : 1;
  let queue = Promise.resolve();
  let lastStored = 0;
  /** Run `work` after every earlier write, whatever its outcome. */
  const serialized = work => {
    const next = queue.then(work, work);
    queue = next.catch(() => {});
    return next;
  };
  const fileOf = id => join(directory, `${id}${SUFFIX}`);
  /** Where a conversation to be dropped waits until all of them can be; never listed. */
  const asideOf = id => join(directory, `.${id}.evicted`);
  /** Cached file classification keyed by id and invalidated by `(storedAt, size)`. */
  const entryKinds = new Map();
  let swept = false;

  /**
   * A stored conversation: `{ owner, records }`, or only the list of records when nobody owns it.
   * Missing files return `undefined`; corrupt or unrecognized JSON throws so foreign files are
   * never overwritten, deleted or evicted.
   */
  async function load(id, file = fileOf(id)) {
    if (!ID.test(id)) return undefined;
    let raw;
    try {
      raw = await readFile(file, 'utf8');
    } catch (error) {
      if (error?.code === 'ENOENT') return undefined;
      throw error;
    }
    let stored;
    try {
      stored = JSON.parse(raw);
    } catch {
      throw new Error('Unrecognized conversation file.');
    }
    return parseDocument(stored);
  }

  /** The records `scope` may see: any owner's without a scope, else only its own. */
  async function recordsOf(id, scope, file) {
    const stored = await load(id, file);
    return stored && (!scope || sameOwner(stored.owner, scope.owner)) ? stored.records : [];
  }

  async function save(id, owner, records) {
    const temporary = join(directory, `.${id}.${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, JSON.stringify(owner === null ? records : { owner, records }), { flag: 'wx', mode: 0o600 });
      // Strictly increasing, so two writes within one clock tick keep their order.
      lastStored = Math.max(Date.now(), lastStored + 1);
      await utimes(temporary, new Date(lastStored), new Date(lastStored));
      await rename(temporary, fileOf(id));
      const info = await stat(fileOf(id)).catch(() => undefined);
      if (info) entryKinds.set(id, { storedAt: info.mtimeMs, size: info.size, kind: 'document' });
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => {});
      throw error;
    }
  }

  /**
   * Drop the conversations `ids`, given newest first: all of them or, when one cannot be removed, none.
   * They are renamed first, oldest first, and deleted once every one of them could be.
   */
  async function evict(ids) {
    const aside = [];
    try {
      for (const id of ids.toReversed()) {
        if ((await lstat(fileOf(id))).isDirectory()) throw new Error('A stored conversation cannot be removed.');
        await rename(fileOf(id), asideOf(id));
        aside.push(id);
      }
    } catch (error) {
      for (const id of aside) await rename(asideOf(id), fileOf(id)).catch(() => {});
      throw error;
    }
    for (const id of aside) {
      await rm(asideOf(id), { force: true }).catch(() => {});
      entryKinds.delete(id);
    }
  }

  /** Before the first write: delete the dropped conversations that a crash left behind. */
  async function sweep() {
    if (swept) return;
    swept = true;
    const names = await readdir(directory).catch(() => []);
    for (const name of names) if (name.startsWith('.') && name.endsWith('.evicted')) await rm(join(directory, name), { force: true }).catch(() => {});
  }

  /** Every conversation-shaped entry with its metadata, the one stored to last first. */
  async function fileEntries() {
    let names;
    try {
      names = await readdir(directory);
    } catch (error) {
      if (error?.code === 'ENOENT') return [];
      throw error;
    }
    const ids = names.filter(name => name.endsWith(SUFFIX) && !name.startsWith('.')).map(name => name.slice(0, -SUFFIX.length)).filter(id => ID.test(id));
    const found = await Promise.all(ids.map(async id => {
      const file = await stat(fileOf(id)).catch(() => undefined);
      return file ? [{ id, storedAt: file.mtimeMs, size: file.size, isDirectory: file.isDirectory() }] : [];
    }));
    return found.flat().sort((a, b) => b.storedAt - a.storedAt);
  }

  /** Classify an entry from what was written, cached by `(storedAt, size)` so later writes skip re-reads. */
  async function classifyEntry(entry) {
    if (entry.isDirectory) return 'document';
    const cached = entryKinds.get(entry.id);
    if (cached && cached.storedAt === entry.storedAt && cached.size === entry.size) return cached.kind;
    try {
      const stored = await load(entry.id);
      if (!stored) return 'foreign';
      entryKinds.set(entry.id, { storedAt: entry.storedAt, size: entry.size, kind: 'document' });
      return 'document';
    } catch {
      entryKinds.set(entry.id, { storedAt: entry.storedAt, size: entry.size, kind: 'foreign' });
      return 'foreign';
    }
  }

  /** Every readable conversation, the one stored to last first; foreign and corrupt files are skipped. */
  async function conversations() {
    const entries = await fileEntries();
    const live = new Set(entries.map(({ id }) => id));
    for (const id of entryKinds.keys()) if (!live.has(id)) entryKinds.delete(id);
    const found = await Promise.all(entries.map(async entry => {
      if (entry.isDirectory) return [];
      try {
        const stored = await load(entry.id);
        if (!stored) return [];
        entryKinds.set(entry.id, { storedAt: entry.storedAt, size: entry.size, kind: 'document' });
        return stored.records.length ? [{ id: entry.id, storedAt: entry.storedAt, ...stored }] : [];
      } catch {
        entryKinds.set(entry.id, { storedAt: entry.storedAt, size: entry.size, kind: 'foreign' });
        return [];
      }
    }));
    return found.flat().sort((a, b) => b.storedAt - a.storedAt);
  }

  function summarize(conversationId, records) {
    const first = records[0];
    const last = records.at(-1);
    const priced = records.filter(record => typeof record.costUsd === 'number');
    const costUsd = priced.reduce((sum, record) => sum + record.costUsd, 0);
    return {
      conversationId,
      createdAt: first.createdAt,
      updatedAt: last.createdAt,
      mode: first.mode,
      provider: last.provider,
      model: last.model,
      firstPrompt: first.prompt,
      turns: records.length,
      // A sum beyond the range of a number would be written as null.
      ...(priced.length && Number.isFinite(costUsd) ? { costUsd } : {}),
    };
  }

  return {
    append(record, { owner = null } = {}) {
      return serialized(async () => {
        if (!ID.test(record?.conversationId ?? '')) throw new TypeError('Invalid conversation id.');
        await mkdir(directory, { recursive: true, mode: 0o700 });
        await sweep();
        const stored = await load(record.conversationId);
        if (stored && !sameOwner(stored.owner, owner)) throw new LiveHistoryConflictError();
        // Check both directions inside the serialized write, since another turn may have arrived.
        if (stored?.records.some(({ mode }) => mode !== record.mode)) throw new LiveHistoryConflictError();
        // Only a new conversation needs room. The others are listed first, so nothing is written to a
        // folder whose size cannot be checked. Foreign files are neither counted nor evicted.
        const others = [];
        if (!stored) {
          for (const entry of await fileEntries()) {
            if (entry.id !== record.conversationId && (await classifyEntry(entry)) === 'document') {
              others.push(entry.id);
            }
          }
        }
        await save(record.conversationId, owner, [...(stored?.records ?? []), record].slice(-recordLimit));
        try {
          await evict(others.slice(conversationLimit - 1));
        } catch (error) {
          // The folder stays within its limit: without room, the new conversation is not kept.
          await rm(fileOf(record.conversationId), { force: true }).catch(() => {});
          entryKinds.delete(record.conversationId);
          throw error;
        }
      });
    },
    async list({ limit, offset, mode }, scope) {
      const visible = (await conversations()).filter(({ owner }) => !scope || sameOwner(owner, scope.owner));
      return visible.map(({ id, records }) => summarize(id, records)).filter(summary => !mode || summary.mode === mode).slice(offset, offset + limit);
    },
    read(conversationId, scope) {
      return recordsOf(conversationId, scope);
    },
    async export(conversationId, scope) {
      // Compact, as clients refuse an export over 32 MiB and indentation can multiply its size.
      return JSON.stringify(await recordsOf(conversationId, scope));
    },
    delete(conversationId, scope) {
      return serialized(async () => {
        if (!ID.test(conversationId)) return;
        for (const file of [fileOf(conversationId), asideOf(conversationId)]) {
          const stored = await load(conversationId, file);
          if (stored && (!scope || sameOwner(stored.owner, scope.owner))) {
            await rm(file, { force: true });
            entryKinds.delete(conversationId);
          }
        }
      });
    },
  };
}
