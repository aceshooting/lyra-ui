#!/usr/bin/env node
/**
 * Generate (`--write`) or verify (`--check`, default) `packages/lyra-live/custom-elements.json`
 * using the shared companion manifest generator, and enforce bidirectional parity between every
 * rendered `part=` surface under `src/live-chat*.ts` and `LyraLiveChatElement`'s `@csspart` JSDoc.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateCompanionManifest } from '../../lyra-ui/scripts/generate-companion-manifests.mjs';

const packageDir = resolve(fileURLToPath(new URL('..', import.meta.url)));
const srcDir = join(packageDir, 'src');

/** Collect every static `part="..."` and `part: '...'` token rendered by `src/live-chat*.ts`. */
export function renderedLiveChatParts(directory = srcDir) {
  const parts = new Set();
  for (const name of readdirSync(directory)) {
    if (!name.startsWith('live-chat') || !name.endsWith('.ts') || name.endsWith('.test.ts') || name.endsWith('.styles.ts')) continue;
    const source = readFileSync(join(directory, name), 'utf8');
    for (const match of source.matchAll(/(?<![\w[-])part\s*=\s*["']([^"']+)["']/gu)) {
      for (const token of match[1].trim().split(/\s+/u)) {
        if (token) parts.add(token);
      }
    }
    for (const match of source.matchAll(/\bpart\s*:\s*['"]([a-z][a-z0-9-]*)['"]/gu)) {
      parts.add(match[1]);
    }
  }
  return parts;
}

const args = process.argv.slice(2);
if (args.some(arg => arg !== '--write' && arg !== '--check')) {
  console.error('Usage: node scripts/manifest.mjs [--write | --check]');
  process.exit(2);
}

const write = args.includes('--write');
const { path: file, manifest, text } = await generateCompanionManifest('lyra-live');
const declaration = (manifest.modules ?? [])
  .flatMap(mod => mod.declarations ?? [])
  .find(decl => decl.customElement && decl.tagName === 'lr-live-chat');

const errors = [];
if (!declaration) {
  errors.push('custom-elements.json does not declare <lr-live-chat>.');
} else {
  const documented = new Set((declaration.cssParts ?? []).map(part => part.name));
  const rendered = renderedLiveChatParts();
  for (const part of [...rendered].sort()) {
    if (!documented.has(part)) errors.push(`rendered part "${part}" is missing @csspart JSDoc on LyraLiveChatElement`);
  }
  for (const part of [...documented].sort()) {
    if (!rendered.has(part)) errors.push(`documented @csspart "${part}" is not rendered in src/live-chat*.ts`);
  }
}

if (write) {
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  } else {
    writeFileSync(file, text);
    console.log(`Generated custom-elements.json for <lr-live-chat> (${text.length} bytes).`);
  }
} else {
  if (!existsSync(file) || readFileSync(file, 'utf8') !== text) {
    errors.push('custom-elements.json is stale; run `pnpm --filter @aceshooting/lyra-live manifest`.');
  }
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  } else {
    console.log('lyra-live manifest and @csspart parity passed.');
  }
}
