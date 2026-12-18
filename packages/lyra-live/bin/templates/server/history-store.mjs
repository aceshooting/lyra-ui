// A ConversationStore (see @aceshooting/lyra-live/history.js) that keeps one JSON file per
// conversation in a directory. Bounded: the newest records per conversation and the most recently
// updated conversations are kept, older ones are dropped. Each write goes to a temporary file that
// is renamed over the old one, so a crash never leaves half a file. Writes are serialized within
// this process; run one server process per directory. Swap this for your database when you outgrow it.
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const ID = /^[A-Za-z0-9_-]{8,64}$/u;
const SUFFIX = '.json';

/**
 * @param {{ directory: string, maxConversations?: number, maxRecordsPerConversation?: number }} options
 * @returns {import('@aceshooting/lyra-live/history.js').ConversationStore}
 */
export function jsonFileConversationStore({ directory, maxConversations = 500, maxRecordsPerConversation = 50 }) {
  let queue = Promise.resolve();
  /** Run `work` after every earlier write, whatever its outcome. */
  const serialized = work => {
    const next = queue.then(work, work);
    queue = next.catch(() => {});
    return next;
  };
  const fileOf = id => join(directory, `${id}${SUFFIX}`);

  async function load(id) {
    if (!ID.test(id)) return [];
    try {
      const records = JSON.parse(await readFile(fileOf(id), 'utf8'));
      return Array.isArray(records) ? records : [];
    } catch (error) {
      if (error?.code === 'ENOENT') return [];
      throw error;
    }
  }

  async function save(id, records) {
    const temporary = join(directory, `.${id}.${randomUUID()}.tmp`);
    await writeFile(temporary, JSON.stringify(records), { flag: 'wx' });
    await rename(temporary, fileOf(id));
  }

  async function conversations() {
    let names;
    try {
      names = await readdir(directory);
    } catch (error) {
      if (error?.code === 'ENOENT') return [];
      throw error;
    }
    const ids = names.filter(name => name.endsWith(SUFFIX) && !name.startsWith('.')).map(name => name.slice(0, -SUFFIX.length)).filter(id => ID.test(id));
    const summaries = await Promise.all(ids.map(async id => summarize(id, await load(id))));
    return summaries.filter(Boolean).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  function summarize(conversationId, records) {
    const first = records[0];
    const last = records.at(-1);
    if (!first || !last) return undefined;
    const priced = records.filter(record => typeof record.costUsd === 'number');
    return {
      conversationId,
      createdAt: first.createdAt,
      updatedAt: last.createdAt,
      mode: first.mode,
      provider: last.provider,
      model: last.model,
      firstPrompt: first.prompt,
      turns: records.length,
      ...(priced.length ? { costUsd: priced.reduce((sum, record) => sum + record.costUsd, 0) } : {}),
    };
  }

  return {
    append(record) {
      return serialized(async () => {
        if (!ID.test(record?.conversationId ?? '')) throw new TypeError('Invalid conversation id.');
        await mkdir(directory, { recursive: true });
        const records = [...(await load(record.conversationId)), record].slice(-maxRecordsPerConversation);
        await save(record.conversationId, records);
        const all = await conversations();
        await Promise.all(all.slice(maxConversations).map(summary => rm(fileOf(summary.conversationId), { force: true })));
      });
    },
    async list({ limit, offset, mode }) {
      const all = await conversations();
      return all.filter(summary => !mode || summary.mode === mode).slice(offset, offset + limit);
    },
    read(conversationId) {
      return load(conversationId);
    },
    async export(conversationId) {
      return JSON.stringify(await load(conversationId), null, 2);
    },
    delete(conversationId) {
      return serialized(async () => {
        if (ID.test(conversationId)) await rm(fileOf(conversationId), { force: true });
      });
    },
  };
}
