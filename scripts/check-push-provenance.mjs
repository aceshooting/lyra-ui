import { execFileSync } from 'node:child_process';
import {
  findProvenanceFindings,
  findProvenancePathFindings,
  isTrackedTextPath,
} from '../packages/lyra-ui/scripts/check-provenance.mjs';

const BUFFER = 256 * 1024 * 1024;
const MAXIMUM_BLOB = 4 * 1024 * 1024;
const git = (cwd, args, options) => execFileSync('git', args, {
  cwd,
  env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_NO_REPLACE_OBJECTS: '1' },
  maxBuffer: BUFFER,
  ...options,
});

function committedFiles(cwd, commit) {
  return git(cwd, ['ls-tree', '-rlz', '--full-tree', commit], { encoding: 'utf8' })
    .split('\0').filter(Boolean).flatMap((record) => {
      const separator = record.indexOf('\t');
      const [mode, , object, size] = record.slice(0, separator).split(/\s+/u);
      if (mode !== '100644' && mode !== '100755') return [];
      return [{ path: record.slice(separator + 1), object, size: Number(size) }];
    });
}

function readBlobs(cwd, entries) {
  if (entries.length === 0) return [];
  const output = git(cwd, ['cat-file', '--batch'], { input: entries.map((entry) => `${entry.object}\n`).join('') });
  let offset = 0;
  return entries.map(({ path, object, size }) => {
    const headerEnd = output.indexOf(10, offset);
    if (output.toString('utf8', offset, headerEnd) !== `${object} blob ${size}`) {
      throw new Error(`Could not read committed contents of ${path}.`);
    }
    const start = headerEnd + 1;
    offset = start + size + 1;
    return { path, source: output.toString('utf8', start, start + size) };
  });
}

/** Check the files a pushed commit changed (all of them when paths is null) against the provenance policy. */
export async function checkPushProvenance({ cwd, commit, paths = null, report = console.error }) {
  if (paths?.length === 0) return 0;
  const selected = paths && new Set(paths);
  const entries = committedFiles(cwd, commit).filter(({ path }) => !selected || selected.has(path));
  const findings = entries.flatMap(({ path }) => findProvenancePathFindings({ file: path }));
  const blobs = readBlobs(cwd, entries.filter(({ path, size }) => isTrackedTextPath(path) && size <= MAXIMUM_BLOB));
  for (const { path, source } of blobs) {
    if (!source.includes('\0')) findings.push(...findProvenanceFindings({ file: path, source }));
  }
  for (const { file, line, label } of findings) report(`${file}:${line}: ${label}`);
  if (findings.length > 0) report('Keep request ids in commit messages or private notes, not in tracked files.');
  return findings.length > 0 ? 2 : 0;
}
