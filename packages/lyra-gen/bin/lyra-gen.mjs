#!/usr/bin/env node
import { lstat, mkdir, open, readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { answerBlocksCatalog, dashboardCatalog, initialCatalog, liveDashboardCatalog, selectCatalogPreset } from '../dist/catalog.js';
import { buildCatalogPrompt, exportCatalogJsonSchema } from '../dist/prompts.js';
import { buildLinesPrompt } from '../dist/prompts-lines.js';
import { LINES_HEADER, encodeLines } from '../dist/lines.js';
import { validateView } from '../dist/runtime.js';
import { parseJson } from '../dist/schema.js';
import { createReplayRecord, parseGeneratedSource, replayRecord } from '../dist/replay.js';
import { evaluateSemantics, summarizeMeasurements } from '../dist/evaluation.js';

const MAX_FILE_BYTES = 1_048_576;
const emit = value => process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
const failure = (code, message) => { emit({ ok: false, diagnostics: [{ code, severity: 'error', path: '', message }] }); process.exitCode = 1; };
class JsonInputError extends Error {
  constructor(result) { super('Invalid JSON input.'); this.result = result; }
}
function readJson(text) {
  const result = parseJson(text, { maxBytes: MAX_FILE_BYTES, maxStringLength: 262144 });
  if (!result.ok) throw new JsonInputError(result);
  return result.value;
}
async function readBounded(path) {
  if (path === '-') {
    const chunks = []; let length = 0;
    for await (const chunk of process.stdin) {
      length += chunk.length;
      if (length > MAX_FILE_BYTES) throw new Error('file-size');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
  }
  const handle = await open(path, 'r');
  try {
    if (!(await handle.stat()).isFile()) throw new Error('not-file');
    const bytes = Buffer.alloc(MAX_FILE_BYTES + 1);
    let total = 0;
    while (total < bytes.length) {
      const result = await handle.read(bytes, total, bytes.length - total, null);
      if (!result.bytesRead) break;
      total += result.bytesRead;
    }
    if (total > MAX_FILE_BYTES) throw new Error('file-size');
    return bytes.subarray(0, total).toString('utf8');
  } finally { await handle.close(); }
}
function argumentsFor(args) {
  const flags = {}; const positional = [];
  for (let i = 0; i < args.length; i++) {
    const value = args[i];
    if (value.startsWith('--')) {
      const key = value.slice(2);
      if (!['format', 'iterations', 'fixtures', 'model', 'provider', 'source', 'surface', 'revision', 'preset', 'catalog'].includes(key) || Object.hasOwn(flags, key) || !args[i + 1] || args[i + 1].startsWith('--')) throw new Error('arguments');
      flags[key] = args[++i];
    } else positional.push(value);
  }
  return { flags, positional };
}
function formatFor(value, fallback = 'json') {
  const format = value ?? fallback;
  if (!['json', 'markup', 'lines'].includes(format)) throw new Error('format');
  return format;
}
function catalogFor(flags) {
  if (flags.catalog && flags.preset) throw new Error('arguments');
  if (flags.preset) return selectCatalogPreset(flags.preset);
  if (!flags.catalog || flags.catalog === 'initial') return { ok: true, value: initialCatalog };
  if (flags.catalog === 'blocks') return { ok: true, value: answerBlocksCatalog(initialCatalog) };
  if (flags.catalog === 'dashboard') return { ok: true, value: dashboardCatalog(initialCatalog) };
  if (flags.catalog === 'live-dashboard') return { ok: true, value: liveDashboardCatalog };
  return selectCatalogPreset(flags.catalog);
}
function detectFormat(text) {
  const trimmed = text.trimStart();
  if (trimmed.startsWith(`${LINES_HEADER} `)) return 'lines';
  if (trimmed.startsWith('<')) return 'markup';
  return 'json';
}
function sourceFor(text, flags) {
  const format = formatFor(flags.format, detectFormat(text));
  let surfaceId = flags.surface ?? 'generated-view';
  let revision = Number(flags.revision ?? 0);
  let source = text;
  if (format === 'json') {
    const parsed = readJson(text);
    const view = parsed && typeof parsed === 'object' && parsed.view && parsed.oracle && typeof parsed.id === 'string'
      ? parsed.view : parsed;
    if (view !== parsed) source = JSON.stringify(view);
    surfaceId = flags.surface ?? view?.surfaceId ?? surfaceId;
    revision = Number(flags.revision ?? view?.revision ?? revision);
  }
  if (!Number.isSafeInteger(revision) || revision < 0) throw new Error('revision');
  return { text: source, format, surfaceId, revision };
}
async function benchmark(flags) {
  const iterations = Number(flags.iterations ?? 100);
  if (!Number.isSafeInteger(iterations) || iterations < 1 || iterations > 10000) throw new Error('iterations');
  const formats = flags.format === 'all' ? ['json', 'markup', 'lines'] : flags.format === 'both' || !flags.format ? ['json', 'markup'] : [formatFor(flags.format)];
  const directory = flags.fixtures ? resolve(flags.fixtures) : fileURLToPath(new URL('../examples/fixtures/', import.meta.url));
  const files = (await readdir(directory)).filter(name => name.endsWith('.json')).sort();
  if (!files.length || files.length > 100) throw new Error('fixtures');
  const results = [];
  for (const name of files) {
    const scenario = readJson(await readBounded(resolve(directory, name)));
    if (!scenario.id || !scenario.view || !scenario.markup || !scenario.oracle) throw new Error('fixture-shape');
    for (const format of formats) {
      let text;
      if (format === 'json') text = JSON.stringify(scenario.view);
      else if (format === 'markup') text = scenario.markup;
      else {
        const encoded = encodeLines(scenario.view, initialCatalog);
        if (!encoded.ok) throw new Error('fixture-lines');
        text = encoded.value;
      }
      const parsing = [], validation = [];
      let validCount = 0, semanticPass = true;
      let diagnostics = [];
      for (let index = 0; index < iterations; index++) {
        const start = performance.now();
        const parsed = parseGeneratedSource(text, format, initialCatalog, { surfaceId: scenario.view.surfaceId, revision: scenario.view.revision });
        const parsedAt = performance.now();
        const validated = parsed.ok ? validateView(parsed.value, initialCatalog) : parsed;
        const validatedAt = performance.now();
        parsing.push(parsedAt - start); validation.push(validatedAt - parsedAt);
        if (validated.ok) {
          validCount++;
          semanticPass &&= evaluateSemantics(validated.value, scenario.oracle).ok;
        } else { semanticPass = false; diagnostics = validated.diagnostics; }
      }
      results.push({ scenario: scenario.id, format, bytes: Buffer.byteLength(text), iterations, validCount, semanticPass, diagnostics, parseMs: summarizeMeasurements(parsing), validateMs: summarizeMeasurements(validation) });
    }
  }
  const ok = results.every(result => result.validCount === iterations && result.semanticPass);
  emit({ version: '1', kind: 'offline', ok, catalog: { id: initialCatalog.id, version: initialCatalog.version }, providerLatencyMs: null, renderMs: null, tokenUsage: null, costUsd: null, results });
  if (!ok) process.exitCode = 1;
}
const INIT_FILES = ['index.html', 'main.js', 'dashboard-view.json', 'queries.json'];
async function init(directory) {
  const target = resolve(directory ?? 'lyra-gen-app');
  const templates = new URL('./templates/init/', import.meta.url);
  const metadata = readJson(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  // A published manifest names a concrete Lyra UI peer range; pin the CDN to it. A workspace link has none.
  const uiRange = String(metadata.peerDependencies?.['@aceshooting/lyra-ui'] ?? '');
  const lyraUiPin = /^[\^~]?\d+\.\d+\.\d+$/u.test(uiRange) ? `@${uiRange}` : '';
  const existing = [];
  for (const name of INIT_FILES) {
    // Not followed: a dangling link is an occupied name too.
    try { await lstat(join(target, name)); existing.push(name); } catch (error) { if (error?.code !== 'ENOENT' && error?.code !== 'ENOTDIR') throw error; }
  }
  if (existing.length) {
    emit({ ok: false, diagnostics: [{ code: 'init.exists', severity: 'error', path: '', message: `Refusing to overwrite: ${existing.join(', ')}` }] });
    process.exitCode = 1; return;
  }
  await mkdir(target, { recursive: true });
  for (const name of INIT_FILES) {
    const text = (await readFile(new URL(name, templates), 'utf8')).replaceAll('__LYRA_GEN_VERSION__', metadata.version).replaceAll('__LYRA_UI_PIN__', lyraUiPin);
    await writeFile(join(target, name), text, { flag: 'wx' });
  }
  emit({ ok: true, directory: target, files: INIT_FILES, next: 'Serve the directory with any static server and open index.html.' });
}
async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === 'help' || command === '--help') {
    process.stdout.write('lyra-gen prompt [--catalog name|--preset name] [--format json|markup|lines]\nlyra-gen schema [--catalog name|--preset name]\nlyra-gen validate <file|-> [--catalog name|--preset name] [--format json|markup|lines]\nlyra-gen record <file|-> [--catalog name|--preset name] [--format json|markup|lines] [--source id] [--model exact-id --provider id]\nlyra-gen replay <file|-> [--catalog name|--preset name]\nlyra-gen benchmark [--iterations 100] [--format json|markup|lines|both|all] [--fixtures directory]\nlyra-gen init [directory]\n');
    return;
  }
  const { flags, positional } = argumentsFor(args);
  const allowed = {
    prompt: ['format', 'preset', 'catalog'],
    schema: ['preset', 'catalog'],
    validate: ['format', 'surface', 'revision', 'preset', 'catalog'],
    record: ['format', 'surface', 'revision', 'source', 'model', 'provider', 'preset', 'catalog'],
    replay: ['preset', 'catalog'],
    benchmark: ['iterations', 'fixtures', 'format'],
    init: [],
  };
  if (!Object.hasOwn(allowed, command) || Object.keys(flags).some(key => !allowed[command].includes(key))) throw new Error('arguments');
  if (command === 'init') { if (positional.length > 1) throw new Error('arguments'); await init(positional[0]); return; }
  if (['validate', 'record', 'replay'].includes(command) ? positional.length !== 1 : positional.length !== 0) throw new Error('arguments');
  const selected = catalogFor(flags);
  if (!selected.ok) { emit(selected); process.exitCode = 1; return; }
  const catalog = selected.value;
  if (command === 'prompt') {
    const format = formatFor(flags.format);
    const maxCharacters = flags.catalog === 'dashboard' ? 262_144 : undefined;
    const prompt = format === 'lines'
      ? buildLinesPrompt(catalog, maxCharacters ? { maxCharacters } : {})
      : buildCatalogPrompt(catalog, { format, ...(maxCharacters ? { maxCharacters } : {}) });
    process.stdout.write(`${prompt}\n`); return;
  }
  if (command === 'schema') { emit(exportCatalogJsonSchema(catalog)); return; }
  if (command === 'benchmark') { await benchmark(flags); return; }
  const text = await readBounded(positional[0]);
  if (command === 'replay') {
    const result = replayRecord(readJson(text), catalog);
    emit(result); if (!result.ok) process.exitCode = 1; return;
  }
  const source = sourceFor(text, flags);
  const parsed = parseGeneratedSource(source.text, source.format, catalog, source);
  const result = parsed.ok ? validateView(parsed.value, catalog) : parsed;
  if (command === 'validate') { emit(result); if (!result.ok) process.exitCode = 1; return; }
  if (!result.ok) { emit(result); process.exitCode = 1; return; }
  if (Boolean(flags.model) !== Boolean(flags.provider)) throw new Error('model-provider');
  const metadata = readJson(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  emit(createReplayRecord({ ...source, source: { kind: flags.model ? 'provider' : 'file', id: flags.source ?? 'local-input' }, model: flags.model ? { id: flags.model, provider: flags.provider } : null, package: { name: metadata.name, version: metadata.version }, catalog }));
}
main().catch(error => {
  if (error instanceof JsonInputError) { emit(error.result); process.exitCode = 1; }
  else failure('cli.input', 'Command failed. Check arguments, bounded input, and file format. Run lyra-gen help for usage.');
});
