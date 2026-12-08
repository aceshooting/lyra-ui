// The assembled catalogs must be what lyra-ui's current build would assemble: a stale dist silently
// falls back to English for every message added since. Re-assembles into a scratch directory and
// reports each locale module that is missing, stale or surplus, with the message keys that differ.
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTranslations } from './build.mjs';
import { isMainModule } from '../../lyra-ui/scripts/is-main-module.mjs';

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));

function files(directory, prefix = '') {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(join(directory, entry.name), `${prefix}${entry.name}/`) : [`${prefix}${entry.name}`]);
}

/** Message keys a catalog module registers, read by running it against a recording stand-in for the localization entry. */
export function catalogKeys(source) {
  const registered = [];
  // Only the module's leading import statements are removed; message text may contain the same words.
  const imports = /^\s*import\s*(?:\{[^}]*\}\s*from\s*)?(?:"[^"]*"|'[^']*')\s*;?/u;
  let body = source;
  for (let match; (match = imports.exec(body));) body = body.slice(match[0].length);
  try {
    // registerLyraLocale(locale, strings) and registerLyraLocaleDelta(locale, parent, strings): a regional delta lists only its own differences and inherits the rest from its parent at runtime, so it is compared with its own fresh assembly, never against the full key set.
    const record = (...args) => { registered.push(...Object.keys(args.find(arg => arg !== null && typeof arg === 'object') ?? {})); };
    new Function('registerLyraLocale', 'registerLyraLocaleDelta', body)(record, record);
  } catch { return undefined; }
  return new Set(registered);
}

/** Compare an assembled tree with a fresh assembly; returns one finding string per problem. */
export function staleCatalogs(actual, expected) {
  const findings = [];
  const have = new Set(files(actual));
  const want = files(expected);
  for (const file of want) {
    if (!have.has(file)) { findings.push(`${file}: missing from the assembled catalogs`); continue; }
    const fresh = readFileSync(join(expected, file), 'utf8');
    const built = readFileSync(join(actual, file), 'utf8');
    if (fresh === built) continue;
    const a = catalogKeys(built);
    const b = catalogKeys(fresh);
    const missing = a && b ? [...b].filter(key => !a.has(key)) : [];
    findings.push(`${file}: stale${missing.length ? `, missing message keys ${missing.join(', ')}` : ''}`);
  }
  const wanted = new Set(want);
  for (const file of have) if (!wanted.has(file) && file !== 'side-effect-only.d.ts') findings.push(`${file}: no longer emitted by lyra-ui`);
  return findings;
}

if (isMainModule(import.meta.url)) {
  const dist = join(packageDir, 'dist');
  const source = join(packageDir, '..', 'lyra-ui', 'dist', 'translations');
  if (!existsSync(source)) {
    console.log('lyra-translations freshness check skipped: build lyra-ui first.');
  } else if (!existsSync(dist)) {
    console.error('lyra-ui is built but its catalogs are not assembled; run `pnpm --filter @aceshooting/lyra-translations assemble`.');
    process.exitCode = 1;
  } else {
    const scratch = mkdtempSync(join(packageDir, '.fresh-'));
    try {
      buildTranslations({ target: scratch });
      const findings = staleCatalogs(dist, scratch);
      if (findings.length) {
        console.error(`lyra-translations dist is stale against lyra-ui's build (${findings.length}); run \`pnpm --filter @aceshooting/lyra-translations build\`:\n${findings.slice(0, 40).map(line => `  ${line}`).join('\n')}${findings.length > 40 ? `\n  ... ${findings.length - 40} more` : ''}`);
        process.exitCode = 1;
      } else console.log(`lyra-translations catalogs are current (${relative(packageDir, dist)}).`);
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  }
}
