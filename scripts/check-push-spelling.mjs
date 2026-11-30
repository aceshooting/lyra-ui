import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { trackedFindings } from './check-spelling.mjs';
import { PINNED_TOOLS, pinnedToolPath } from './lib/pinned-tool.mjs';

const BATCH_SIZE = 16 * 1024 * 1024;
const CONFIG_FILES = new Set(['_typos.toml', '.typos.toml', 'typos.toml', 'Cargo.toml', 'pyproject.toml']);
const IGNORE_FILES = new Set(['.gitignore', '.ignore']);

const isPolicyFile = (path) => CONFIG_FILES.has(path) || IGNORE_FILES.has(basename(path));
const git = (cwd, args, options) => execFileSync('git', args, {
  cwd,
  env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_NO_REPLACE_OBJECTS: '1' },
  ...options,
});

function committedFiles(cwd, commit) {
  const output = git(cwd, ['ls-tree', '-rlz', '--full-tree', commit], {
    encoding: 'utf8', maxBuffer: BATCH_SIZE,
  });
  return output.split('\0').filter(Boolean).flatMap(record => {
    const separator = record.indexOf('\t');
    const [mode, , object, size] = record.slice(0, separator).split(/\s+/u);
    if (mode !== '100644' && mode !== '100755') return [];
    return [{ path: record.slice(separator + 1), object, size: Number(size) }];
  });
}

function materializeBatch(cwd, snapshot, entries, size) {
  // Read raw blobs so checkout filters and archive attributes do not transform or omit files.
  const output = git(cwd, ['cat-file', '--batch'], {
    input: entries.map(entry => `${entry.object}\n`).join(''),
    maxBuffer: size,
  });
  let offset = 0;
  for (const { path, object, size } of entries) {
    const headerEnd = output.indexOf(10, offset);
    if (output.toString('utf8', offset, headerEnd) !== `${object} blob ${size}`) {
      throw new Error(`Could not read committed contents of ${path}.`);
    }
    const dataStart = headerEnd + 1;
    const dataEnd = dataStart + size;
    if (output[dataEnd] !== 10) throw new Error(`Incomplete committed contents of ${path}.`);
    const file = join(snapshot, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, output.subarray(dataStart, dataEnd));
    offset = dataEnd + 1;
  }
}

function materialize(cwd, snapshot, entries) {
  let batch = [];
  let bytes = 0;
  for (const entry of entries) {
    const entryBytes = entry.size + 128;
    if (batch.length > 0 && bytes + entryBytes > BATCH_SIZE) {
      materializeBatch(cwd, snapshot, batch, bytes);
      batch = [];
      bytes = 0;
    }
    batch.push(entry);
    bytes += entryBytes;
  }
  if (batch.length > 0) materializeBatch(cwd, snapshot, batch, bytes);
}

/** Check selected files at the pushed commit. A null path list requests the entire tree. */
export async function checkPushSpelling({ cwd, commit, paths = null, report = console.error }) {
  if (paths?.length === 0) return 0;
  const tool = await pinnedToolPath('typos', { allowDownload: false });
  if (!tool) {
    report(`Skipping local spelling check. typos ${PINNED_TOOLS.typos.version} is unavailable and CI runs the full check. Run pnpm check:spelling to prepare the local tool.`);
    return 0;
  }

  const changed = paths && !paths.some(isPolicyFile) ? new Set(paths) : null;
  const entries = committedFiles(cwd, commit).filter(({ path }) => !changed || changed.has(path) || isPolicyFile(path));
  const tracked = new Set(entries.map(({ path }) => path).filter(path => !changed || changed.has(path)));
  if (tracked.size === 0) return 0;

  const snapshot = mkdtempSync(join(tmpdir(), 'lyra-push-spelling-'));
  try {
    // Git-aware walking enables the tracked .gitignore files without reading the live checkout.
    mkdirSync(join(snapshot, '.git'));
    materialize(cwd, snapshot, entries);
    const result = spawnSync(tool === 'typos' ? tool : resolve(tool), [
      '--format', 'json', '--no-ignore-global', '--no-ignore-parent',
    ], { cwd: snapshot, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit'] });
    if (result.error) throw result.error;
    if (result.status !== 0 && result.status !== 2) return 1;
    const findings = trackedFindings(result.stdout, tracked);
    for (const finding of findings) report(finding);
    return findings.length > 0 ? 2 : 0;
  } finally {
    rmSync(snapshot, { recursive: true });
  }
}
