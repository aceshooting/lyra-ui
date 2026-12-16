import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fullSha = value => typeof value === 'string' && value.length === 40 && /^[a-f0-9]{40}$/u.test(value);
const git = (root, args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 }).trim();

// Preparation installs dependencies and runs generators, package builds and the docs build from the
// candidate tree. Everything those steps execute under Node or a shell, and everything that decides
// what they execute, must equal trusted main.
const EXECUTABLE = /\.(?:[cm]?[jt]s|[jt]sx|sh|py)$/u;
const TOOLING_DIRECTORY = /^(?:scripts|\.storybook|packages\/[^/]+\/(?:scripts|bin))\//u;
const WORKSPACE_ROOT_FILE = /^(?:packages\/[^/]+\/)?[^/]+$/u;
const INSTALL_INPUT = /^(?:patches\/.+|pnpm-workspace\.yaml|pnpm-lock\.yaml|\.nvmrc|(?:packages\/[^/]+\/)?(?:\.npmrc|\.?pnpmfile\.[cm]?js))$/u;
const PACKAGE_MANIFEST = /^(?:packages\/[^/]+\/)?package\.json$/u;
// Docs content: only ever bundled for a browser, never loaded by Node.
const DOCS_CONTENT = /^\.storybook\/(?:[^/]+\.stories\.js|token-preview\.generated\.js)$/u;
// Manifest fields that describe the package to its consumers. Generation rewrites some of them. Every
// other field (scripts, bin, imports, dependencies, pnpm settings, unknown ones) is protected.
const DESCRIPTIVE_FIELDS = new Set([
  'version', 'description', 'keywords', 'license', 'author', 'repository', 'homepage', 'bugs', 'files', 'exports',
  'sideEffects', 'main', 'types', 'customElements', 'web-types', 'jsdelivr', 'unpkg', 'publishConfig',
]);

function protectedPath(file, mode = '') {
  if (INSTALL_INPUT.test(file) || PACKAGE_MANIFEST.test(file)) return true;
  if (DOCS_CONTENT.test(file) && mode !== '120000') return false;
  const executable = EXECUTABLE.test(file) || ['100755', '120000'].includes(mode);
  if (!executable) return false;
  // In the repository and package roots: shell scripts and the configuration files tools discover by
  // name. Other modules there are published source.
  return TOOLING_DIRECTORY.test(file) || (WORKSPACE_ROOT_FILE.test(file) &&
    (['100755', '120000'].includes(mode) || /(?:\.(?:sh|py)|(?:^|\/)(?:\.[^/]+|[^/]+\.config)\.[cm]?[jt]s)$/u.test(file)));
}

/** What must match for one file: its bytes, or the protected fields of a package manifest. */
function authorityContent(file, bytes) {
  if (!PACKAGE_MANIFEST.test(file)) return bytes.toString('latin1');
  const fields = Object.entries(JSON.parse(bytes.toString('utf8'))).filter(([field]) => !DESCRIPTIVE_FIELDS.has(field));
  return JSON.stringify(fields.sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)));
}

export function validateCandidateSource(root, { workflowSha, candidateSha }) {
  assert.ok(fullSha(workflowSha) && fullSha(candidateSha), 'Preparation requires complete lowercase commit SHAs');
  assert.equal(git(root, ['cat-file', '-t', candidateSha]), 'commit', 'Candidate must be a commit');
  assert.equal(git(root, ['rev-parse', `${candidateSha}^{commit}`]), candidateSha);
  assert.equal(git(root, ['rev-parse', 'refs/lyra-preparation-origin/main']), workflowSha, 'Main advanced; dispatch again');
  git(root, ['merge-base', '--is-ancestor', workflowSha, candidateSha]);
  assert.ok(git(root, ['for-each-ref', '--contains', candidateSha, '--format=%(refname)', 'refs/lyra-preparation-origin/']),
    'Candidate must be reachable from a freshly fetched origin branch');
  return candidateSha;
}

const blob = (root, oid) => execFileSync('git', ['cat-file', 'blob', oid], { cwd: root, maxBuffer: 128 * 1024 * 1024 });

function authorityTree(root, commit) {
  assert.ok(fullSha(commit), 'Authority requires a complete commit SHA');
  return new Map(git(root, ['ls-tree', '-rz', commit]).split('\0').filter(Boolean).flatMap(line => {
    const [header, file] = line.split('\t');
    const [mode, kind, oid] = header.split(' ');
    if (!protectedPath(file, mode)) return [];
    assert.equal(kind, 'blob');
    assert.ok(['100644', '100755'].includes(mode), `Non-regular preparation authority ${file}`);
    // Manifests are compared by their protected fields, everything else by blob identity.
    if (!PACKAGE_MANIFEST.test(file)) return [[file, { mode, oid }]];
    return [[file, { mode, fields: authorityContent(file, blob(root, oid)) }]];
  }));
}

export function assertPreparationAuthority(root, workflowSha, sourceSha) {
  assert.equal(git(root, ['rev-parse', 'HEAD']), sourceSha, 'Preparation source HEAD changed');
  const trusted = authorityTree(root, workflowSha);
  const candidate = authorityTree(root, sourceSha);
  assert.deepEqual(candidate, trusted, 'Candidate changes trusted preparation tooling');
  const actual = [];
  function walk(relative, recursive = true) {
    const directory = join(root, relative);
    if (!lstatSync(directory, { throwIfNoEntry: false })?.isDirectory()) return;
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const file = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) { if (recursive) walk(file); }
      else {
        const stat = lstatSync(join(root, file));
        const mode = stat.isSymbolicLink() ? '120000' : stat.mode & 0o111 ? '100755' : '100644';
        if (protectedPath(file, mode)) actual.push(file);
      }
    }
  }
  walk('', false);
  for (const directory of ['scripts', '.storybook', 'patches']) walk(directory);
  for (const entry of readdirSync(join(root, 'packages'), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    walk(`packages/${entry.name}`, false);
    for (const directory of ['scripts', 'bin']) walk(`packages/${entry.name}/${directory}`);
  }
  assert.deepEqual(actual.sort(), [...trusted.keys()].sort(), 'Preparation tooling file inventory changed');
  for (const [file, expected] of trusted) {
    const stat = lstatSync(join(root, file));
    assert.ok(stat.isFile() && !stat.isSymbolicLink(), `Non-regular preparation tooling ${file}`);
    assert.equal(stat.mode & 0o111 ? '100755' : '100644', expected.mode, `Preparation tooling mode changed ${file}`);
    assert.equal(authorityContent(file, readFileSync(join(root, file))) === (expected.fields ?? authorityContent(file, blob(root, expected.oid))),
      true, `Preparation tooling ${expected.fields === undefined ? 'bytes' : 'fields'} changed ${file}`);
  }
}

export function preparationReceipt({ workflowSha, sourceSha, candidateSha = '', sourceContracts = '' }) {
  assert.ok(fullSha(workflowSha) && fullSha(sourceSha));
  assert.equal(sourceSha, candidateSha === '' ? workflowSha : candidateSha, 'Preparation receipt source identity differs from selected source');
  return {
    workflowCommit: workflowSha, workflowRef: 'refs/heads/main', sourceCommit: sourceSha,
    candidateCommit: candidateSha || null, mode: 'source',
    sourceContractsSha256: createHash('sha256').update(sourceContracts).digest('hex'),
  };
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  assert.equal(process.env.GITHUB_ACTIONS, 'true', 'Use the hosted generation workflow');
  assert.equal(process.env.GITHUB_REF, 'refs/heads/main', 'Generation requires main');
  const [command, root, workflowSha, sourceSha] = process.argv.slice(2);
  if (command === 'validate') {
    validateCandidateSource(root, { workflowSha, candidateSha: sourceSha });
    // Before switching HEAD, compare committed authority without trusting candidate code.
    assert.deepEqual(authorityTree(root, sourceSha), authorityTree(root, workflowSha), 'Candidate changes trusted preparation tooling');
  } else if (command === 'verify') assertPreparationAuthority(root, workflowSha, sourceSha);
  else throw new Error('Expected validate or verify');
}
