import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { findImportCycles } from './check-import-cycles.mjs';

test('findImportCycles detects static and type-only cycles across .ts and .mjs companion sources while ignoring dynamic import()', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-cycles-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const tsPkg = path.join(root, 'pkg-ts');
  fs.mkdirSync(path.join(tsPkg, 'src'), { recursive: true });
  fs.writeFileSync(path.join(tsPkg, 'src', 'a.ts'), "import type { B } from './b.js';\nexport type A = B;\n");
  fs.writeFileSync(path.join(tsPkg, 'src', 'b.ts'), "import type { A } from './a.js';\nexport type B = A;\n");
  fs.writeFileSync(path.join(tsPkg, 'src', 'lazy.ts'), "export const load = () => import('./a.js');\n");
  const tsResult = findImportCycles(tsPkg);
  assert.equal(tsResult.cycles.length, 1);
  assert.deepEqual(tsResult.cycles[0], ['src/a.ts', 'src/b.ts', 'src/a.ts']);

  const mjsPkg = path.join(root, 'pkg-mjs');
  fs.mkdirSync(path.join(mjsPkg, 'src'), { recursive: true });
  fs.writeFileSync(path.join(mjsPkg, 'src', 'x.mjs'), "import { y } from './y.mjs';\nexport const x = y;\n");
  fs.writeFileSync(path.join(mjsPkg, 'src', 'y.mjs'), "export const y = 1;\n");
  const mjsResult = findImportCycles(mjsPkg);
  assert.equal(mjsResult.files.length, 2);
  assert.deepEqual(mjsResult.cycles, []);
});
