// A gate or test that nothing runs looks like coverage and is none. Every check-*.mjs command and
// every *.test.mjs in this directory must be named by a package script, a workflow or another script.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptsDir, '..', '..', '..');
const listFiles = (dir, pattern) => readdirSync(dir).filter((file) => pattern.test(file)).map((file) => path.join(dir, file));

test('every check and test script is run by something', () => {
  const own = [...listFiles(scriptsDir, /\.mjs$/), ...listFiles(path.join(scriptsDir, 'lib'), /\.mjs$/)];
  const callers = [
    path.join(scriptsDir, '..', 'package.json'),
    path.join(repoRoot, 'package.json'),
    ...listFiles(path.join(repoRoot, '.github', 'workflows'), /\.ya?ml$/),
    ...listFiles(path.join(repoRoot, 'scripts'), /\.(?:mjs|sh)$/),
    ...own,
  ].map((file) => ({ file, text: readFileSync(file, 'utf8') }));
  const targets = own.filter((file) => /^check-.*\.mjs$|\.test\.mjs$/.test(path.basename(file)));
  assert.ok(targets.length > 100, 'the script inventory must not be empty');

  const unrun = targets.filter((file) => {
    const name = path.basename(file);
    // Its own test imports a check without running it on the repository.
    const ownTest = name.replace(/\.mjs$/, '.test.mjs');
    return !callers.some((caller) =>
      caller.file !== file && path.basename(caller.file) !== ownTest && caller.text.includes(`/${name}`));
  }).map((file) => path.relative(scriptsDir, file));
  assert.deepEqual(unrun, []);
});
