#!/usr/bin/env node
/**
 * Language-neutral JSON artifacts generated from the built catalogs: per catalog a portable catalog
 * description, its JSON Schema 2020-12 structural schema and its JSON generation prompt, plus a
 * saved-dashboard template and an index. Agents outside JavaScript (for example Python) read these
 * files; nothing here is authored by hand.
 *
 *   node scripts/build-artifacts.mjs           check the committed files (default)
 *   node scripts/build-artifacts.mjs --write   regenerate them after a catalog or prompt change
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const packageDirectory = fileURLToPath(new URL('../', import.meta.url));
export const ARTIFACT_SCHEMA_VERSION = 1;
export const artifactDirectory = path.join(packageDirectory, 'artifacts');

const json = file => JSON.parse(readFileSync(path.join(packageDirectory, file), 'utf8'));
// Large machine-read files stay compact for the package size; the index and template stay readable.
const text = value => `${JSON.stringify(value, null, 2)}\n`;
const compact = value => `${JSON.stringify(value)}\n`;

/** Every artifact file name mapped to its exact content. */
export async function buildArtifacts(dist = new URL('../dist/', import.meta.url)) {
  const load = name => import(new URL(name, dist).href);
  const { catalogPresetNames, catalogPresets, createCatalog, initialCatalog, liveDashboardCatalog } = await load('catalog.js');
  const { buildCatalogPrompt, exportCatalogArtifact, exportCatalogJsonSchema } = await load('prompts.js');
  const { validateView } = await load('runtime.js');
  const { validateDashboardDefinition } = await load('persistence.js');

  // The saved-dashboard template wraps the `lyra-gen init` starter view and its declared queries.
  const starterView = json('bin/templates/init/dashboard-view.json');
  const starter = createCatalog({ ...liveDashboardCatalog, id: starterView.catalog.id, version: starterView.catalog.version, queries: json('bin/templates/init/queries.json') });
  const catalogs = [['full', initialCatalog], ...catalogPresetNames.map(name => [name, catalogPresets[name]]), ['starter-dashboard', starter]];

  const files = new Map();
  const entries = catalogs.map(([name, catalog]) => {
    const names = { catalog: `${name}.catalog.json`, schema: `${name}.schema.json`, prompt: `${name}.prompt.json` };
    files.set(names.catalog, compact(exportCatalogArtifact(catalog)));
    files.set(names.schema, compact(exportCatalogJsonSchema(catalog)));
    files.set(names.prompt, compact({
      format: 'lyra-gen-prompt', schemaVersion: ARTIFACT_SCHEMA_VERSION,
      catalog: { id: catalog.id, version: catalog.version }, output: 'view', syntax: 'json',
      text: buildCatalogPrompt(catalog),
    }));
    return { name, catalog: { id: catalog.id, version: catalog.version }, roles: Object.keys(catalog.components).length, files: names };
  });

  const byName = Object.fromEntries(catalogs);
  const samples = readdirSync(path.join(packageDirectory, 'examples/fixtures')).filter(file => file.endsWith('.json')).sort().map(file => {
    const relative = `examples/fixtures/${file}`;
    const sample = json(relative);
    const result = validateView(sample.view, byName.full);
    assert.ok(result.ok, `${relative} must validate against the full catalog`);
    return { catalog: 'full', path: relative, pointer: '/view' };
  });

  const template = validateDashboardDefinition({
    format: 'lyra-dashboard', version: 1, title: 'Live traffic', view: starterView,
    dataSources: Object.keys(starter.queries).sort().map(id => ({ id, source: id })),
  }, starter);
  files.set('saved-dashboard.template.json', text({
    format: 'lyra-gen-saved-dashboard-template', schemaVersion: ARTIFACT_SCHEMA_VERSION, catalog: 'starter-dashboard', definition: template,
  }));

  files.set('index.json', text({
    format: 'lyra-gen-artifacts', schemaVersion: ARTIFACT_SCHEMA_VERSION,
    description: 'Generated from the reviewed catalogs. Schemas cover structure only: render-side validation still checks references, accessible names and other cross-field rules.',
    catalogs: entries, samples, savedDashboardTemplate: 'saved-dashboard.template.json',
  }));
  return new Map([...files].sort(([a], [b]) => a.localeCompare(b, 'en')));
}

/** Names of missing, changed or unexpected artifact files; empty when the committed set is fresh. */
export function findStaleArtifacts(expected, directory = artifactDirectory) {
  const present = existsSync(directory) ? readdirSync(directory).sort() : [];
  const stale = [...expected].filter(([name, content]) => !present.includes(name) || readFileSync(path.join(directory, name), 'utf8') !== content).map(([name]) => name);
  return [...stale, ...present.filter(name => !expected.has(name))];
}

export function writeArtifacts(expected, directory = artifactDirectory) {
  rmSync(directory, { recursive: true, force: true });
  mkdirSync(directory, { recursive: true });
  for (const [name, content] of expected) writeFileSync(path.join(directory, name), content);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  assert.ok(args.length <= 1 && args.every(argument => argument === '--write' || argument === '--check'), 'Use --write, --check, or no argument.');
  const dist = process.env.LYRA_GEN_ARTIFACTS_DIST ? pathToFileURL(`${process.env.LYRA_GEN_ARTIFACTS_DIST.replace(/\/$/u, '')}/`) : undefined;
  const expected = await buildArtifacts(dist);
  if (args[0] === '--write') { writeArtifacts(expected); console.log(`Wrote ${expected.size} artifacts.`); }
  else {
    const stale = findStaleArtifacts(expected);
    if (stale.length) { console.error(`Stale lyra-gen artifacts: ${stale.join(', ')}. Run pnpm --filter @aceshooting/lyra-gen artifacts after pnpm build.`); process.exitCode = 1; }
    else console.log(`${expected.size} artifacts are fresh.`);
  }
}
