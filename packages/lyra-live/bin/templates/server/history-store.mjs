// A ConversationStore (see @aceshooting/lyra-live/history.js) that keeps one JSON file per
// conversation in a directory. Bounded: the newest records per conversation and the conversations
// stored to most recently are kept, older ones are dropped. That order comes from the file times,
// not from the records' createdAt, which a browser-mode page sends. With an `identify` hook in
// server.mjs a file also names its owner, and nobody else can list, read, extend or delete it.
// Each write goes to a temporary file that is renamed over the old one, so a crash never leaves
// half a file. Writes are serialized within this process; run one server process per directory.
// Swap this for your database when you outgrow it.
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LiveHistoryConflictError } from '@aceshooting/lyra-live/history.js';

const ID = /^[A-Za-z0-9_-]{8,64}$/u;
const SUFFIX = '.json';

const isPlainObject = value => typeof value === 'object' && value !== null && !Array.isArray(value);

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
  let queue = Promise.resolve();
  let lastStored = 0;
  /** Run `work` after every earlier write, whatever its outcome. */
  const serialized = work => {
    const next = queue.then(work, work);
    queue = next.catch(() => {});
    return next;
  };
  const fileOf = id => join(directory, `${id}${SUFFIX}`);

  /** A stored conversation: `{ owner, records }`, or only the list of records when nobody owns it. */
  async function load(id) {
    if (!ID.test(id)) return undefined;
    try {
      const stored = JSON.parse(await readFile(fileOf(id), 'utf8'));
      if (Array.isArray(stored)) return { owner: null, records: stored };
      return Array.isArray(stored?.records) ? { owner: stored.owner ?? null, records: stored.records } : undefined;
    } catch (error) {
      if (error?.code === 'ENOENT' || error instanceof SyntaxError) return undefined;
      throw error;
    }
  }

  /** The records `scope` may see: any owner's without a scope, else only its own. */
  async function recordsOf(id, scope) {
    const stored = await load(id);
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
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => {});
      throw error;
    }
  }

  /** Every conversation file id and its mtime, the one stored to last first (without reading file bodies). */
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
      return file ? [{ id, storedAt: file.mtimeMs }] : [];
    }));
    return found.flat().sort((a, b) => b.storedAt - a.storedAt);
  }

  /** Every readable conversation, the one stored to last first; corrupt files are skipped. */
  async function conversations() {
    const entries = await fileEntries();
    const found = await Promise.all(entries.map(async ({ id, storedAt }) => {
      const stored = await load(id).catch(() => undefined);
      return stored?.records.length ? [{ id, storedAt, ...stored }] : [];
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
        const stored = await load(record.conversationId);
        if (stored && !sameOwner(stored.owner, owner)) throw new LiveHistoryConflictError();
        await save(record.conversationId, owner, [...(stored?.records ?? []), record].slice(-maxRecordsPerConversation));
        const dropped = (await fileEntries()).slice(maxConversations);
        await Promise.all(dropped.map(({ id }) => rm(fileOf(id), { force: true })));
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
      return JSON.stringify(await recordsOf(conversationId, scope), null, 2);
    },
    delete(conversationId, scope) {
      return serialized(async () => {
        if (!ID.test(conversationId) || (scope && !(await recordsOf(conversationId, scope)).length)) return;
        await rm(fileOf(conversationId), { force: true });
      });
    },
  };
}
