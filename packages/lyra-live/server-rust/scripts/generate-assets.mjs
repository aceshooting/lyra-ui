#!/usr/bin/env node
// Writes the data the Rust server embeds, from the JavaScript sources it cannot run: the default
// system prompt and the catalog reference `read_element_docs` answers (both from lyra-gen and its
// built-in live dashboard catalog), and the English language names the turn's context block uses
// (from Intl.DisplayNames, as the Node handler does). Needs a built lyra-gen
// (`pnpm --filter @aceshooting/lyra-gen build`). `--check` compares instead of writing.
//
//   node packages/lyra-live/server-rust/scripts/generate-assets.mjs [--check]
//
// A host with its own catalog and prompt writes the same `catalog-docs.json` shape (see
// `catalogDocsAsset` below) and loads it with `CatalogDocs::from_json`.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = new URL('..', import.meta.url);
const repo = new URL('../../../', here);
const gen = new URL('packages/lyra-gen/dist/', repo);
const { liveDashboardCatalog } = await import(new URL('catalog.js', gen).href);
const { buildDashboardAgentPrompt } = await import(new URL('dashboard-prompt.js', gen).href);
const { lookupCatalogDocs } = await import(new URL('dashboard-input.js', gen).href);
const { listCatalogRoles } = await import(new URL('prompts.js', gen).href);

/**
 * The `read_element_docs` data for `catalog`: the role list (for ranked overview queries), the
 * plain overview, and every role and lowercase `type` alias answered as lyra-gen answers it.
 */
function catalogDocsAsset(catalog) {
  const roles = listCatalogRoles(catalog).map(({ role, aliases, summary }) => ({ role, aliases, summary }));
  const names = new Set();
  for (const { role, aliases } of roles) {
    names.add(role);
    for (const alias of aliases) names.add(alias.trim().toLowerCase());
  }
  const references = {};
  for (const name of [...names].sort()) references[name] = lookupCatalogDocs(catalog, { element: name });
  return { roles, overview: lookupCatalogDocs(catalog, { element: 'overview' }).content, references };
}

function languageNames() {
  const display = new Intl.DisplayNames(['en'], { type: 'language' });
  const tags = new Set();
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  for (const a of letters) for (const b of letters) tags.add(a + b);
  const { locales } = JSON.parse(readFileSync(new URL('packages/lyra-ui/locales.json', repo), 'utf8'));
  for (const { locale, defaultRegion } of locales) {
    tags.add(locale);
    if (defaultRegion) tags.add(`${locale.split('-')[0]}-${defaultRegion}`);
  }
  const names = {};
  for (const tag of [...tags].sort()) {
    let canonical;
    try {
      [canonical] = Intl.getCanonicalLocales(tag);
    } catch {
      continue;
    }
    const name = display.of(canonical);
    if (name && name !== canonical) names[canonical] = name;
  }
  return names;
}

const outputs = {
  'assets/system-prompt.txt': `${buildDashboardAgentPrompt(liveDashboardCatalog)}`,
  'assets/catalog-docs.json': `${JSON.stringify(catalogDocsAsset(liveDashboardCatalog))}\n`,
  'assets/language-names.json': `${JSON.stringify(languageNames(), null, 1)}\n`,
};

const check = process.argv.includes('--check');
let stale = 0;
for (const [file, text] of Object.entries(outputs)) {
  const path = fileURLToPath(new URL(file, here));
  if (!check) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
  else if (readFileSync(path, 'utf8') !== text) {
    stale++;
    console.error(`${file} is stale; run node packages/lyra-live/server-rust/scripts/generate-assets.mjs`);
  }
}
process.exitCode = stale ? 1 : 0;
