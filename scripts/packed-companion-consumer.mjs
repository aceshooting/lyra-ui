import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { attwCommandArguments } from './packed-attw.mjs';
import { packedManifest, writePackedUiOverride } from './packed-tarball-input.mjs';

/** lyra-docs as consumers install it: publint, ATTW, no workspace: leak, the packed lyra-ui accepted, entries load without the engine. */
export async function verifyPackedDocsPackage({ workspace, uiTarball, docsTarball, run, pnpm, root }) {
  const manifest = packedManifest(docsTarball);
  const ranges = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']
    .flatMap((section) => Object.values(manifest[section] ?? {}));
  assert.deepEqual(ranges.filter((range) => String(range).startsWith('workspace:')), [], 'lyra-docs leaks workspace: ranges');
  const uiVersion = packedManifest(uiTarball).version;
  const uiRange = manifest.dependencies?.['@aceshooting/lyra-ui'] ?? manifest.peerDependencies?.['@aceshooting/lyra-ui'];
  assert.ok([uiVersion, `^${uiVersion}`].includes(uiRange), `lyra-docs requires @aceshooting/lyra-ui ${uiRange}, packed beside ${uiVersion}`);
  await run(pnpm, ['exec', 'publint', 'run', '--strict', '--pack=false', docsTarball], root, 'lyra-docs publint package check');
  const typed = Object.keys(manifest.exports).filter((entry) => !entry.endsWith('.css') && entry !== './package.json');
  await run(pnpm, attwCommandArguments(typed, docsTarball), root, 'lyra-docs Are The Types Wrong check');

  // The optional engine is not installed here, so any eager engine import fails these loads.
  const fixtureDir = join(workspace, 'docs-consumer');
  await mkdir(fixtureDir, { recursive: true });
  const uiSpecifier = `file:${relative(fixtureDir, uiTarball)}`;
  await writeFile(join(fixtureDir, 'package.json'), JSON.stringify({
    name: 'lr-packed-docs-consumer', private: true, type: 'module',
    dependencies: { '@aceshooting/lyra-docs': `file:${relative(fixtureDir, docsTarball)}`, '@aceshooting/lyra-ui': uiSpecifier },
  }));
  await writePackedUiOverride(fixtureDir, uiSpecifier);
  await writeFile(join(fixtureDir, 'load.mjs'), `globalThis.customElements = { get: () => undefined, define: () => { throw new Error('Unexpected registration'); } };
const { createDocxSession } = await import('@aceshooting/lyra-docs/docx');
const { LyraDocxEditor } = await import('@aceshooting/lyra-docs/docx/editor.class');
if (typeof createDocxSession !== 'function' || typeof LyraDocxEditor !== 'function') throw new Error('Missing lyra-docs export');
const { createXlsxSession } = await import('@aceshooting/lyra-docs/xlsx');
const { LyraXlsxEditor } = await import('@aceshooting/lyra-docs/xlsx/editor.class');
if (typeof createXlsxSession !== 'function' || typeof LyraXlsxEditor !== 'function') throw new Error('Missing lyra-docs xlsx export');
await import('@aceshooting/lyra-docs');
import.meta.resolve('@aceshooting/lyra-docs/docx/editor');
import.meta.resolve('@aceshooting/lyra-docs/xlsx/editor');
`);
  await run(pnpm, ['install', '--ignore-scripts', '--config.auto-install-peers=false'], fixtureDir, 'lyra-docs fixture install');
  await run(process.execPath, ['load.mjs'], fixtureDir, 'lyra-docs entry load check');
}

/** Shared companion checks: no workspace: leak, and a lyra-ui peer range that accepts the lyra-ui packed beside it. */
function verifyPackedCompanionManifest({ label, manifest, uiTarball }) {
  const ranges = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']
    .flatMap((section) => Object.values(manifest[section] ?? {}));
  assert.deepEqual(ranges.filter((range) => String(range).startsWith('workspace:')), [], `${label} leaks workspace: ranges`);
  const uiVersion = packedManifest(uiTarball).version;
  const uiRange = manifest.peerDependencies?.['@aceshooting/lyra-ui'];
  assert.equal(uiRange, `^${uiVersion}`, `${label} requires @aceshooting/lyra-ui ${uiRange}, packed beside ${uiVersion}`);
  assert.equal(manifest.version, uiVersion, `${label} must be versioned with the lyra-ui packed beside it`);
  return uiVersion;
}

/** lyra-translations as consumers install it: catalogs register through the installed lyra-ui, and the lazy loader reaches them. */
export async function verifyPackedTranslationsPackage({ workspace, uiTarball, translationsTarball, run, pnpm, root }) {
  verifyPackedCompanionManifest({ label: 'lyra-translations', manifest: packedManifest(translationsTarball), uiTarball });
  await run(pnpm, ['exec', 'publint', 'run', '--strict', '--pack=false', translationsTarball], root, 'lyra-translations publint package check');
  const fixtureDir = join(workspace, 'translations-consumer');
  await mkdir(fixtureDir, { recursive: true });
  const uiSpecifier = `file:${relative(fixtureDir, uiTarball)}`;
  await writeFile(join(fixtureDir, 'package.json'), JSON.stringify({
    name: 'lr-packed-translations-consumer', private: true, type: 'module',
    dependencies: { '@aceshooting/lyra-translations': `file:${relative(fixtureDir, translationsTarball)}`, '@aceshooting/lyra-ui': uiSpecifier },
  }));
  await writePackedUiOverride(fixtureDir, uiSpecifier);
  await writeFile(join(fixtureDir, 'load.mjs'), `import '@aceshooting/lyra-translations/fr.js';
import '@aceshooting/lyra-translations/ar/docx-editor.js';
import '@aceshooting/lyra-translations/es/xlsx-editor.js';
import '@aceshooting/lyra-translations/it/live-chat.js';
import { getRegisteredLyraLocaleKeys, getRegisteredLyraLocales, resolveLyraString } from '@aceshooting/lyra-ui/localization.js';
import { loadLyraLocale } from '@aceshooting/lyra-ui/locale-loader.js';
await loadLyraLocale('de');
const registered = getRegisteredLyraLocales();
for (const locale of ['fr', 'ar', 'es', 'it', 'de']) {
  if (!registered.includes(locale)) throw new Error('the packed ' + locale + ' catalog did not register through lyra-ui');
}
for (const locale of ['fr', 'ar', 'de']) {
  if (!getRegisteredLyraLocaleKeys(locale).includes('docxEditorLabel')) {
    throw new Error('the packed ' + locale + ' catalog did not register DOCX editor messages');
  }
}
for (const locale of ['fr', 'es', 'de']) {
  if (!getRegisteredLyraLocaleKeys(locale).includes('xlsxEditorLabel')) {
    throw new Error('the packed ' + locale + ' catalog did not register XLSX editor messages');
  }
}
for (const locale of ['fr', 'it', 'de']) {
  if (!getRegisteredLyraLocaleKeys(locale).includes('liveSend')) {
    throw new Error('the packed ' + locale + ' catalog did not register live-chat messages');
  }
}
if (getRegisteredLyraLocaleKeys('ar').some(key => !key.startsWith('docxEditor'))) {
  throw new Error('importing the DOCX editor family registered messages from another family');
}
if (getRegisteredLyraLocaleKeys('es').some(key => !key.startsWith('xlsxEditor'))) {
  throw new Error('importing the XLSX editor family registered messages from another family');
}
if (getRegisteredLyraLocaleKeys('it').some(key => !key.startsWith('live'))) {
  throw new Error('importing the live-chat family registered messages from another family');
}
await import('@aceshooting/lyra-translations/ar/forms.js');
const arabicHost = { getAttribute: name => name === 'lang' ? 'ar' : null };
if (resolveLyraString(arabicHost, 'openCalendar') !== 'فتح التقويم') {
  throw new Error('the packed Arabic forms catalog did not translate its calendar action');
}
// Assembled so the export-reachability lint reads these deliberately absent subpaths as non-literals.
for (const specifier of ['translations/fr.js', 'custom-elements.json'].map((subpath) => '@aceshooting/lyra-ui/' + subpath)) {
  let resolved;
  try { resolved = import.meta.resolve(specifier); } catch { resolved = undefined; }
  if (resolved) throw new Error(specifier + ' must not resolve from lyra-ui');
}
for (const subpath of ['en-GB/layout.js', 'nonexistent.js', 'fr.d.ts']) {
  const refusal = await import('@aceshooting/lyra-translations/' + subpath).then(() => 'loaded', (error) => error.code);
  if (refusal !== 'ERR_PACKAGE_PATH_NOT_EXPORTED') throw new Error(subpath + ' must not be exported: ' + refusal);
}
`);
  await run(pnpm, ['install', '--ignore-scripts', '--config.auto-install-peers=false'], fixtureDir, 'lyra-translations fixture install');
  await run(process.execPath, ['load.mjs'], fixtureDir, 'lyra-translations load check');
  const manifest = packedManifest(translationsTarball);
  const typed = ['./fr.js', './en-GB/forms.js'];
  assert.ok(typed.every((entry) => manifest.exports[entry]?.types), 'the sampled lyra-translations entries are typed exports');
  await run(pnpm, attwCommandArguments(typed, translationsTarball), root, 'lyra-translations Are The Types Wrong check');
}

/** lyra-ide as consumers install it: every data file resolves through its export, and the manifest field points at the manifest. */
export async function verifyPackedIdePackage({ workspace, uiTarball, ideTarball, run, pnpm, root }) {
  const manifest = packedManifest(ideTarball);
  const uiVersion = verifyPackedCompanionManifest({ label: 'lyra-ide', manifest, uiTarball });
  await run(pnpm, ['exec', 'publint', 'run', '--strict', '--pack=false', ideTarball], root, 'lyra-ide publint package check');
  const fixtureDir = join(workspace, 'ide-consumer');
  await mkdir(fixtureDir, { recursive: true });
  const uiSpecifier = `file:${relative(fixtureDir, uiTarball)}`;
  await writeFile(join(fixtureDir, 'package.json'), JSON.stringify({
    name: 'lr-packed-ide-consumer', private: true, type: 'module',
    dependencies: { '@aceshooting/lyra-ide': `file:${relative(fixtureDir, ideTarball)}`, '@aceshooting/lyra-ui': uiSpecifier },
  }));
  await writePackedUiOverride(fixtureDir, uiSpecifier);
  await writeFile(join(fixtureDir, 'load.mjs'), `import { readFile } from 'node:fs/promises';
const read = async (specifier) => JSON.parse(await readFile(new URL(import.meta.resolve(specifier)), 'utf8'));
const cem = await read('@aceshooting/lyra-ide/custom-elements.json');
if (!Array.isArray(cem.modules) || cem.modules.length === 0) throw new Error('the packed Custom Elements Manifest has no modules');
const webTypes = await read('@aceshooting/lyra-ide/web-types.json');
if (webTypes.version !== ${JSON.stringify(uiVersion)}) throw new Error('web-types describes ' + webTypes.version);
if (!(await read('@aceshooting/lyra-ide/vscode-html-data.json')).tags?.length) throw new Error('vscode-html-data has no tags');
if (!(await read('@aceshooting/lyra-ide/vscode-css-data.json')).properties?.length) throw new Error('vscode-css-data has no properties');
// lyra-ui's own customElements target: the slim manifest lists exactly lyra-ui's tags from the full one,
// and every module it names ships in the lyra-ui tarball.
const uiPackageUrl = new URL(import.meta.resolve('@aceshooting/lyra-ui/package.json'));
const uiPackage = JSON.parse(await readFile(uiPackageUrl, 'utf8'));
if (uiPackage.customElements !== 'custom-elements.slim.json') throw new Error('lyra-ui customElements points at ' + uiPackage.customElements);
const slimUrl = new URL(import.meta.resolve('@aceshooting/lyra-ui/custom-elements.slim.json'));
if (slimUrl.href !== new URL(uiPackage.customElements, uiPackageUrl).href) throw new Error('the slim manifest export and customElements disagree');
const slim = JSON.parse(await readFile(slimUrl, 'utf8'));
const tagsOf = (manifest, own) => manifest.modules.filter((module) => own(module.path))
  .flatMap((module) => (module.declarations ?? []).filter((declaration) => declaration.customElement).map((declaration) => declaration.tagName)).sort();
const slimTags = tagsOf(slim, () => true);
const fullTags = tagsOf(cem, (path) => path.startsWith('src/'));
if (slimTags.length === 0 || JSON.stringify(slimTags) !== JSON.stringify(fullTags)) {
  throw new Error('the slim manifest lists ' + slimTags.length + ' tags, the full lyra-ui manifest ' + fullTags.length);
}
if (/"description":/.test(JSON.stringify(slim))) throw new Error('the slim manifest carries descriptions');
for (const module of slim.modules) {
  try { await readFile(new URL(module.path, uiPackageUrl)); } catch { throw new Error('the slim manifest names a module lyra-ui does not ship: ' + module.path); }
}
`);
  await run(pnpm, ['install', '--ignore-scripts', '--config.auto-install-peers=false'], fixtureDir, 'lyra-ide fixture install');
  await run(process.execPath, ['load.mjs'], fixtureDir, 'lyra-ide data load check');
}
