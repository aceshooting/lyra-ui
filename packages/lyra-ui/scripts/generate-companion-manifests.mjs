#!/usr/bin/env node
import { isMainModule } from './is-main-module.mjs';

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cli as analyzeManifest } from '@custom-elements-manifest/analyzer/cli.js';
import { compactManifest } from './manifest-compact.mjs';
import {
  COMPANION_MANIFESTS,
  companionTagSince,
  unreleasedCompanionSinceFindings,
} from './companion-manifests.mjs';

const packagesDir = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const repoRoot = path.dirname(packagesDir);

export { COMPANION_MANIFESTS };

/**
 * Whether `<directory>@<version>` is already a Git tag. When the repository carries release tags
 * for `<directory>` and the current package version is untagged (a release commit), companion
 * elements may no longer carry `since: "unreleased"`. Clones without tags return `true`.
 */
export function isCompanionVersionTagged(directory, version, root = repoRoot) {
  const listed = spawnSync('git', ['tag', '--list', `${directory}@*`], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  if (listed.status !== 0) return true;
  const tags = listed.stdout.split(/\r?\n/u).map((tag) => tag.trim()).filter(Boolean);
  if (tags.length === 0) return true;
  return tags.includes(`${directory}@${version}`);
}

export async function generateCompanionManifest(directory) {
  const cwd = path.join(packagesDir, directory);
  const analyzed = await analyzeManifest({ argv: ['analyze', '--litelement', '--quiet'], cwd, noWrite: true });
  const companion = COMPANION_MANIFESTS.find((candidate) => candidate.directory === directory);
  for (const module of analyzed.modules ?? []) {
    for (const declaration of module.declarations ?? []) {
      if (declaration.customElement && companion?.tags.includes(declaration.tagName)) {
        declaration.status = companion.status;
        declaration.since = companionTagSince(companion, declaration.tagName);
      }
    }
  }
  const manifest = compactManifest(analyzed);
  return { path: path.join(cwd, 'custom-elements.json'), manifest, text: `${JSON.stringify(manifest)}\n` };
}

export function declaredTags(manifest) {
  return (manifest.modules ?? []).flatMap((module) => module.declarations ?? [])
    .filter((declaration) => declaration.customElement && declaration.tagName)
    .map((declaration) => declaration.tagName)
    .sort();
}

if (isMainModule(import.meta.url)) {
  const check = process.argv.includes('--check');
  let failed = false;
  for (const { directory, tags } of COMPANION_MANIFESTS) {
    const { path: file, manifest, text } = await generateCompanionManifest(directory);
    const found = declaredTags(manifest);
    if (JSON.stringify(found) !== JSON.stringify([...tags].sort())) {
      console.error(`${directory}: expected tags ${tags.join(', ')} but the manifest declares ${found.join(', ') || 'none'}.`);
      failed = true;
    }
    const { version } = JSON.parse(readFileSync(path.join(packagesDir, directory, 'package.json'), 'utf8'));
    const isTagged = isCompanionVersionTagged(directory, version);
    for (const finding of unreleasedCompanionSinceFindings(manifest, { directory, version, isTagged })) {
      console.error(finding);
      failed = true;
    }
    if (check) {
      if (!existsSync(file) || readFileSync(file, 'utf8') !== text) {
        console.error(`${directory}/custom-elements.json is stale; run pnpm manifest:companions.`);
        failed = true;
      }
    } else {
      writeFileSync(file, text);
      console.log(`Generated ${directory}/custom-elements.json for ${found.join(', ')} (${text.length} bytes).`);
    }
  }
  if (failed) process.exitCode = 1;
}
