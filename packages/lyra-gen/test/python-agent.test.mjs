/**
 * The Python agent example reads the generated artifacts without JavaScript. Its standard-library
 * unit tests run here when `python3` is available (skipped otherwise), and its schema validator must
 * accept and reject the same views as Ajv for every artifact schema.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';

const packageDirectory = fileURLToPath(new URL('../', import.meta.url));
const artifacts = new URL('../artifacts/', import.meta.url);
const json = url => JSON.parse(readFileSync(url, 'utf8'));
const python = spawnSync('python3', ['--version'], { encoding: 'utf8' });
const skip = python.error || python.status !== 0 ? 'python3 is not available' : false;
const run = (args, input) => spawnSync('python3', ['-I', '-B', ...args], { cwd: packageDirectory, input, encoding: 'utf8', env: { PATH: process.env.PATH ?? '' }, maxBuffer: 16 * 1024 * 1024 });

test('Python host unit tests pass with the fake provider', { skip }, () => {
  const result = run(['-m', 'unittest', 'discover', '-s', 'test/python', '-t', 'test/python', '-p', 'test_*.py']);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});

/** Valid views plus single-member corruptions of each, per catalog schema. */
function cases() {
  const index = json(new URL('index.json', artifacts));
  const views = index.samples.map(sample => {
    let value = json(new URL(`../${sample.path}`, import.meta.url));
    for (const segment of sample.pointer.split('/').slice(1)) value = value[segment];
    return { catalog: sample.catalog, view: value };
  });
  const template = json(new URL(index.savedDashboardTemplate, artifacts));
  views.push({ catalog: template.catalog, view: template.definition.view });
  const result = [];
  for (const { catalog, view } of views) {
    const firstChild = view.root.children?.[0];
    const corruptions = [
      view => { view.extra = 1; },
      view => { view.root.type = 'hologram'; },
      view => { delete view.root.id; },
      view => { view.revision = true; },
      view => { view.root.id = ''; },
      view => { if (firstChild) view.root.children[0].props = { ...view.root.children[0].props, bogusProperty: 1 }; },
      view => { if (firstChild) view.root.children[0].text = 7; },
      view => { view.catalog.version = 1; },
    ];
    result.push({ catalog, instance: view });
    for (const corrupt of corruptions) {
      const copy = structuredClone(view);
      corrupt(copy);
      result.push({ catalog, instance: copy });
    }
  }
  return result;
}

test('Python schema validation agrees with Ajv on every sample and corruption', { skip }, () => {
  const items = cases();
  const ajv = new Ajv2020({ strict: false, validateFormats: false });
  const compiled = new Map();
  const expected = items.map(({ catalog, instance }) => {
    if (!compiled.has(catalog)) compiled.set(catalog, ajv.compile(json(new URL(`${catalog}.schema.json`, artifacts))));
    return compiled.get(catalog)(instance);
  });
  assert.ok(expected.some(Boolean) && expected.some(value => !value), 'cases cover acceptance and rejection');
  const result = run(['test/python/validate_batch.py'], JSON.stringify(items));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), expected);
});
