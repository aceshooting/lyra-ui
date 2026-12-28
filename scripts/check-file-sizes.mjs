#!/usr/bin/env node
// Keeps authored files small enough to read and edit whole: one that outgrows a reader's context gets
// edited from excerpts. Limits are UTF-8 bytes, so no tokenizer is needed; authored code and prose here
// measure about four bytes per token, so the sweet spot of 2 to 40 KiB is roughly 500 to 10k tokens.
//   soft limit  reported, never failing: the size to aim for when writing or splitting a file
//   hard limit  failing unless recorded in file-size-baseline.json, which may only shrink
// Both limits measure a script's code without comments when judging whether it must be split: a
// component's API documentation has to sit in the class file, and must not force a harmful split.
// When code fits under the hard limit but the whole file (comments included) exceeds it, the file
// may be recorded in file-size-baseline.json via --write-baseline so documentation stays intact
// while the recorded ceiling prevents unbounded total growth.
// The lower bound covers only source modules, and only those nothing needs to be separate: a tiny
// module with zero or one static importer fails (pure single-target re-export shims are never
// exempted by a sibling test). Exempt by rule: public entries, index files, worker entries, lazily
// imported modules, type declarations, a component's own stylesheet, a non-shim module with its own
// test, and one whose single importer would outgrow the soft limit. Anything else needs a reason in
// SMALL_MODULE_EXCEPTIONS.
// Generated files, recorded fixtures, changelogs and archived evidence are out of scope: nobody edits them.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule } from '../packages/lyra-ui/scripts/is-main-module.mjs';
import { commentBytes, parseModule } from '../packages/lyra-ui/scripts/lib/ast.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const baselinePath = join(root, 'scripts/file-size-baseline.json');

export const SOFT_LIMIT = 40 * 1024;
export const HARD_LIMIT = 80 * 1024;
/** Recorded ceilings round up to this step, so a small fix in an oversized file still fits. */
export const CEILING_STEP = 2 * 1024;
export const SMALL_SOFT_LIMIT = 2 * 1024;
export const SMALL_HARD_LIMIT = 1024;
/** Repo-relative path -> why this tiny single-importer module must stay a file of its own. */
export const SMALL_MODULE_EXCEPTIONS = Object.freeze({
  'packages/lyra-map/src/scene/native-frame-hook.mjs':
    'built as its own tiny dependency-free chunk by packages/lyra-map/scripts/build.mjs and checked by check-package.mjs',
  'packages/lyra-ui/src/components/agent-tools/agent-question/agent-question-children.ts':
    'a test replaces a loader in this record, and the registration check lists its lazy edge by path',
  'packages/lyra-ui/src/components/media/image-viewer/image-viewer-panorama.ts':
    'pre-existing re-export shim for internal/media-panorama.ts referenced by src/lyra.ts and tests',
  'packages/lyra-ui/src/components/viewers/model-viewer/model-viewer-loader.ts':
    'tests replace this engine loader, and the package exports generator names the module',
});
/** A file must fall below this share of its ceiling before the ceiling has to be recorded again. */
const SHRINK_SLACK = 0.9;

const AUTHORED = /\.(?:ts|tsx|js|mjs|cjs|css|md|mdx|sh|py|rs)$/u;
const OUT_OF_SCOPE = [
  /(?:^|\/)(?:fixtures?|dist|vendor|patches)\//u,
  /^docs\/(?:archive|changelog)\//u,
  /^plugins\/lyra-ui\/skills\/lyra-ui\/references\//u,
  /^packages\/lyra-ui\/skills\/lyra-ui\/references\//u,
  /(?:^|\/)CHANGELOG\.md$/u,
  /\.generated\.[a-z]+$/u,
];
const GENERATED_HEADER = /GENERATED (?:FILE|by |from )|Generated (?:from|by)|<generated:/u;

/** @param {string} file repo-relative path @param {string} source its text */
export function inScope(file, source) {
  return AUTHORED.test(file) && !OUT_OF_SCOPE.some((pattern) => pattern.test(file)) &&
    !GENERATED_HEADER.test(source.split(/\r?\n/u, 6).join('\n'));
}

const ceilingFor = (bytes) => Math.ceil(bytes / CEILING_STEP) * CEILING_STEP;

/** Compares measured sizes (`{file: {total, code}}`, in bytes) with the recorded ceilings of oversized files. */
export function compareFileSizes(sizes, ceilings) {
  const findings = [];
  for (const [file, { total, code }] of Object.entries(sizes)) {
    const ceiling = ceilings[file];
    if (total <= HARD_LIMIT) continue;
    if (ceiling === undefined) {
      findings.push(code > HARD_LIMIT
        ? `${file}: ${code} bytes of code exceeds the ${HARD_LIMIT}-byte hard limit; split it by responsibility`
        : `${file}: its code fits, but the whole file is ${total} bytes; run check-file-sizes.mjs --write-baseline to record it`);
    } else if (total > ceiling) {
      findings.push(`${file}: ${total} bytes exceeds its recorded ceiling of ${ceiling}; move code out instead of adding to it`);
    }
  }
  for (const [file, ceiling] of Object.entries(ceilings)) {
    const bytes = sizes[file]?.total;
    if (bytes === undefined || bytes <= HARD_LIMIT) {
      findings.push(`${file}: no longer oversized; run check-file-sizes.mjs --write-baseline to drop its ceiling`);
    } else if (bytes < ceiling * SHRINK_SLACK) {
      findings.push(`${file}: shrank to ${bytes} bytes; run check-file-sizes.mjs --write-baseline to lower its ceiling of ${ceiling}`);
    }
  }
  return findings;
}

/** The ceilings to record. An existing one never rises, and only a first recording may add a file whose code is too large. */
export function nextCeilings(sizes, ceilings) {
  const findings = ceilings ? compareFileSizes(sizes, ceilings).filter((finding) => finding.includes(' exceeds ')) : [];
  if (findings.length) throw new Error(`Refusing to raise file size ceilings:\n${findings.join('\n')}`);
  return Object.fromEntries(Object.entries(sizes).filter(([, { total }]) => total > HARD_LIMIT)
    .map(([file, { total }]) => [file, ceilingFor(total)]).sort(([a], [b]) => (a < b ? -1 : 1)));
}

export function measureFileSizes(repositoryRoot = root) {
  const listed = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd: repositoryRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (listed.status !== 0) throw new Error(`git ls-files failed: ${listed.error?.message ?? listed.stderr}`);
  const sizes = {};
  for (const file of new Set(listed.stdout.split('\0'))) {
    const absolute = join(repositoryRoot, file);
    if (!AUTHORED.test(file) || !existsSync(absolute)) continue;
    const source = readFileSync(absolute, 'utf8');
    if (!inScope(file, source)) continue;
    const total = Buffer.byteLength(source);
    const measured = total > SOFT_LIMIT && /\.(?:ts|tsx|js|mjs|cjs)$/u.test(file);
    sizes[file] = { total, code: measured ? total - commentBytes(file, source) : total };
  }
  return sizes;
}

const SOURCE_MODULE = /^packages\/[^/]+\/src\/.*\.(?:ts|mjs)$/u;
const NOT_A_SMALL_MODULE = /(?:\.d\.ts|\.(?:test|stories|worker)\.(?:ts|mjs)|(?:^|\/)index\.(?:ts|mjs))$/u;
const IMPORT = /(?:\bfrom|\bimport)\s*(\(?)\s*['"](\.{1,2}\/[^'"]+)['"]/gu;
const SINGLE_REEXPORT_STMT = /^export\s+(?:type\s+)?(?:\*|\{[^}]*\})\s+from\s+['"][^'"]+['"]$/u;

/** True when comment-stripped `source` is solely one `export ... from '...'` re-export shim. */
export function isSingleTargetReexport(source) {
  const stripped = source
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/\/\/.*$/gmu, '')
    .trim();
  if (!stripped) return false;
  const statements = stripped.split(';').map((part) => part.trim()).filter(Boolean);
  return statements.length === 1 && SINGLE_REEXPORT_STMT.test(statements[0]);
}

/** A module's code; an import in a comment loads nothing. */
function withoutComments(file, source) {
  let code = '';
  let from = 0;
  for (const { start, end } of parseModule(file, source).comments) {
    code += source.slice(from, start);
    from = end;
  }
  return code + source.slice(from);
}

/**
 * Tiny source modules that nothing needs to be separate.
 * @param {Record<string, string>} sources repo-relative path -> text of every module under a package's src
 * @param {(file: string) => boolean} isPublicEntry whether a package export points at this module
 */
export function smallModuleFindings(sources, isPublicEntry, exceptions = SMALL_MODULE_EXCEPTIONS) {
  const importers = new Map();
  const separate = new Set();
  for (const [file, source] of Object.entries(sources)) {
    if (/\.(?:test|stories)\.(?:ts|mjs)$/u.test(file)) continue;
    for (const [, lazy, specifier] of withoutComments(file, source).matchAll(IMPORT)) {
      const target = posix.normalize(posix.join(posix.dirname(file), specifier)).replace(/\.js$/u, '.ts');
      if (lazy) separate.add(target);
      importers.set(target, (importers.get(target) ?? new Set()).add(file));
    }
  }
  // The style gates find a component's own sheet by its `*.styles.ts` name.
  const ownSheet = (file) => file.endsWith('.styles.ts') && sources[file].includes('css`');
  const ownTest = (file) =>
    ['.test.ts', '.property.test.ts', '.test.mjs'].some((suffix) => {
      const testPath = file.replace(/\.(?:ts|mjs)$/u, suffix);
      return testPath !== file && Boolean(sources[testPath]);
    });
  // Never feed an importer that is itself due for a split.
  const fits = (file) => {
    const [importer] = importers.get(file);
    return Buffer.byteLength(sources[importer]) + Buffer.byteLength(sources[file]) <= SOFT_LIMIT;
  };
  const candidateBase = (file) => sources[file] !== undefined && Buffer.byteLength(sources[file]) < SMALL_HARD_LIMIT &&
    !NOT_A_SMALL_MODULE.test(file) && !separate.has(file) && !ownSheet(file) && !isPublicEntry(file);
  const orphaned = (file) => candidateBase(file) && (importers.get(file)?.size ?? 0) === 0;
  const singleImporter = (file) => candidateBase(file) && importers.get(file)?.size === 1 &&
    (!ownTest(file) || isSingleTargetReexport(sources[file])) && fits(file);
  const small = (file) => orphaned(file) || singleImporter(file);
  const findings = Object.keys(sources).filter((file) => small(file) && !exceptions[file])
    .map((file) => (orphaned(file)
      ? `${file}: under ${SMALL_HARD_LIMIT} bytes with zero shipped importers; delete the dead module or export it`
      : `${file}: under ${SMALL_HARD_LIMIT} bytes with one importer; move it into ${[...importers.get(file)][0]}`));
  for (const file of Object.keys(exceptions)) {
    if (!small(file)) findings.push(`${file}: no longer needs its SMALL_MODULE_EXCEPTIONS entry; remove it`);
  }
  return findings;
}

function readSmallModuleInputs(sizes) {
  const sources = {};
  const entries = new Set();
  for (const file of Object.keys(sizes)) {
    if (!SOURCE_MODULE.test(file)) continue;
    sources[file] = readFileSync(join(root, file), 'utf8');
  }
  for (const name of new Set(Object.keys(sources).map((file) => file.split('/')[1]))) {
    const manifest = readFileSync(join(root, 'packages', name, 'package.json'), 'utf8');
    for (const [, target] of manifest.matchAll(/"\.\/(?:dist|src)\/([^"*]+?)(?:\.d)?\.(?:js|ts|mjs)"/gu)) {
      entries.add(`packages/${name}/src/${target}`);
    }
  }
  return { sources, isPublicEntry: (file) => entries.has(file.replace(/\.(?:ts|mjs)$/u, '')) };
}

if (isMainModule(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length > 1 || args.some((arg) => !['--write-baseline', '--list'].includes(arg))) {
    throw new Error('Usage: node scripts/check-file-sizes.mjs [--write-baseline|--list]');
  }
  const sizes = measureFileSizes();
  const recorded = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')).ceilings : undefined;
  if (args[0] === '--write-baseline') {
    writeFileSync(baselinePath, `${JSON.stringify({ version: 1, ceilings: nextCeilings(sizes, recorded) }, null, 2)}\n`);
  }
  const ceilings = JSON.parse(readFileSync(baselinePath, 'utf8')).ceilings;
  const large = Object.entries(sizes).filter(([, { code }]) => code > SOFT_LIMIT).sort((a, b) => b[1].code - a[1].code);
  if (args[0] === '--list') for (const [file, { total, code }] of large) console.log(`${code}\t${total}\t${file}`);
  const { sources, isPublicEntry } = readSmallModuleInputs(sizes);
  const findings = [...compareFileSizes(sizes, ceilings), ...smallModuleFindings(sources, isPublicEntry)];
  const small = Object.entries(sources).filter(([file, source]) =>
    !NOT_A_SMALL_MODULE.test(file) && Buffer.byteLength(source) < SMALL_SOFT_LIMIT).map(([file]) => file);
  if (args[0] === '--list') for (const file of small) console.log(`${sizes[file].code}\t${sizes[file].total}\t${file}`);
  if (findings.length) {
    console.error(`File size check failed:\n${findings.map((finding) => `  ${finding}`).join('\n')}`);
    process.exit(1);
  }
  console.log(`File sizes: ${Object.keys(sizes).length} authored files; ${large.length} above the soft limit, ` +
    `${large.filter(([, { code }]) => code > HARD_LIMIT).length} of them above the hard limit; ${Object.keys(ceilings).length} recorded ceilings. ${small.length} source modules below ${SMALL_SOFT_LIMIT} bytes.`);
}
