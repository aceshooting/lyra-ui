#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { isMainModule } from '../packages/lyra-ui/scripts/is-main-module.mjs';

/**
 * `name@version` of every package the lockfile resolves, without its peer suffix. The lockfile can
 * hold two YAML documents, pnpm's own packages and then the workspace's; both count.
 */
function lockedPackages(lockfile) {
  const sections = [...`${lockfile}\nend:`.matchAll(/^packages:\n([\s\S]*?)(?=^\S)/gmu)].map(([, body]) => body);
  if (sections.length === 0) throw new Error('pnpm-lock.yaml has no packages section.');
  return new Set([...sections.join('').matchAll(/^ {2}'?(@?[^@'\s]+@[^('\s]+?)(?:\([^\n]*\))?'?:$/gmu)].map(([, id]) => id));
}

/**
 * pnpm appends each version it installs before the minimum release age to `minimumReleaseAgeExclude`
 * and never removes one. Keep only the versions the lockfile still resolves.
 */
export function pruneReleaseAgeExcludes(workspace, lockfile) {
  const locked = lockedPackages(lockfile);
  return workspace.replace(/^minimumReleaseAgeExclude:\n((?: +[^\n]*\n)+)/mu, (_, body) => {
    const kept = body.split('\n').slice(0, -1).flatMap((line) => {
      const entry = /^( +- )(['"]?)(@?[^@'"]+)@([^'"]+)\2$/u.exec(line);
      if (!entry) return [line]; // A comment or an unversioned exclusion is a deliberate choice.
      const [, indent, quote, name, versions] = entry;
      const used = versions.split(' || ').filter((version) => locked.has(`${name}@${version}`));
      return used.length ? [`${indent}${quote}${name}@${used.join(' || ')}${quote}`] : [];
    });
    return kept.length ? `minimumReleaseAgeExclude:\n${kept.join('\n')}\n` : '';
  });
}

if (isMainModule(import.meta.url)) {
  const file = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url));
  const workspace = readFileSync(file('pnpm-workspace.yaml'), 'utf8');
  const pruned = pruneReleaseAgeExcludes(workspace, readFileSync(file('pnpm-lock.yaml'), 'utf8'));
  if (pruned !== workspace) writeFileSync(file('pnpm-workspace.yaml'), pruned);
  console.log(pruned === workspace ? 'Release-age exclusions are current.' : 'Pruned unused release-age exclusions.');
}
