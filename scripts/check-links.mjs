// Checks the links of every tracked Markdown file with lychee. The default run is offline (see
// lychee.toml): relative links, root-relative links and heading fragments must resolve, which
// costs well under a second. `--external` also requests every http(s) URL; it needs the network and
// is run by .github/workflows/external-links.yml, never per push. Any broken link fails the check.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isMainModule } from '../packages/lyra-ui/scripts/is-main-module.mjs';
import { runPinnedTool } from './lib/pinned-tool.mjs';
import { trackedFiles } from './lib/tracked-files.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Remote links: tolerate rate limiting and slow hosts, and check pages rather than their fragments.
const EXTERNAL_ARGS = Object.freeze([
  '--offline=false',
  '--include-fragments=none',
  '--max-retries', '3',
  '--retry-wait-time', '5',
  '--timeout', '30',
  '--accept', '100..=103,200..=299,429',
]);

export function linkInputs(files) {
  // lychee.toml excludes this package-root fragment; passing it explicitly still emits a warning.
  return files.filter(file => file !== 'packages/lyra-ui/llms/00-llms-txt-intro.md');
}

/** Tracked Markdown files to check. Throws rather than let an empty list pass as "no broken links". */
export function trackedMarkdown(root = ROOT) {
  const files = linkInputs(trackedFiles(root, ['*.md']));
  if (files.length === 0) throw new Error('git lists no tracked Markdown files, so no links were checked.');
  return files;
}

export function lycheeArgs({ external = false, root = ROOT } = {}) {
  return ['--config', 'lychee.toml', '--root-dir', root, ...(external ? EXTERNAL_ARGS : []), '--files-from', '-'];
}

// Generated skill links point at the release tag before the release workflow creates it.
// Consult the canonical remote even on shallow checkouts. A failed lookup is a check failure.
export function pendingDocsTag(root, remote = 'https://github.com/aceshooting/lyra-ui.git') {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  const sha = git('rev-parse', 'HEAD').trim();
  const read = file => JSON.parse(git('show', sha + ':packages/lyra-ui/' + file));
  const { version } = read('package.json');
  const { history } = read('scripts/fixtures/component-metadata/history.json');
  if (history.taggedCurrent !== null || history.current.version !== version) return undefined;
  const tag = 'lyra-ui@' + version;
  if (git('ls-remote', '--tags', '--refs', remote, 'refs/tags/' + tag).trim()) return undefined;
  return { sha, tag };
}

export function snapshotDocsRemap(root, directory, { sha, tag }) {
  // Use only tracked content from the exact commit, including in a dirty checkout.
  const archive = join(directory, 'docs.tar');
  execFileSync('git', ['archive', '--format=tar', '--output=' + archive, sha, 'packages/lyra-ui/llms'], { cwd: root });
  execFileSync('tar', ['-xf', archive, '-C', directory]);
  const escapedTag = tag.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  return '^https://github\\.com/aceshooting/lyra-ui/blob/' + escapedTag
    + '/(packages/lyra-ui/llms/[^?#]+\\.md(?:#.*)?)$ ' + pathToFileURL(directory).href + '/$1';
}

export async function checkLinks({ external = false, root = ROOT } = {}) {
  const input = trackedMarkdown(root).join('\n') + '\n';
  const check = (online, remap = []) => runPinnedTool('lychee', [...lycheeArgs({ external: online, root }), ...remap], {
    cwd: root, input,
  });
  const pending = external && pendingDocsTag(root);
  if (!pending) return check(external);
  const directory = mkdtempSync(join(tmpdir(), 'lyra-link-docs-'));
  try {
    const remap = ['--remap', snapshotDocsRemap(root, directory, pending)];
    // The local pass verifies heading fragments. Remote pages retain their usual HTTP checks.
    const offline = await check(false, remap);
    return offline || await check(true, remap);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

if (isMainModule(import.meta.url)) {
  process.exitCode = await checkLinks({ external: process.argv.includes('--external') });
}
