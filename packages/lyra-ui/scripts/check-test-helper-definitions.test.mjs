import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkTestHelperDefinitions, directMouseImports, localHelperDefinitions, missingMouseReset } from './check-test-helper-definitions.mjs';

test('identifies new local copies of shared test helpers', () => {
  const source = 'function sinkTexts() {}\nasync function nextFrame() {}\nfunction fixture() {}';
  assert.deepEqual(localHelperDefinitions(source, 'src/example.test.ts'), [
    'src/example.test.ts:sinkTexts', 'src/example.test.ts:nextFrame',
  ]);
});

test('identifies copies bound to const and let as well as declarations', () => {
  const source = [
    'const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));',
    'const twoFrames = async (): Promise<void> => {};',
    'let enterForcedColors = async function () { return true; };',
    'const stubClipboard = target => target;',
    "const nextFrameCount = 3;",
    'const glyphRect = rect;',
    "it('x', () => { const resolveInShadow = (declaration: string) => declaration; });",
  ].join('\n');
  assert.deepEqual(localHelperDefinitions(source, 'src/example.test.ts'), [
    'src/example.test.ts:nextFrame', 'src/example.test.ts:twoFrames', 'src/example.test.ts:enterForcedColors',
    'src/example.test.ts:stubClipboard', 'src/example.test.ts:resolveInShadow',
  ]);
});

test('reports mouse commands imported straight from the test runner', () => {
  const source = [
    "import { sendKeys, sendMouse as move } from '@web/test-runner-commands';",
    "import {\n  resetMouse,\n} from \"@web/test-runner-commands\";",
    "import { sendMouse } from '../../../test/wtr-mouse.js';",
    "import { executeServerCommand } from '@web/test-runner-commands';",
  ].join('\n');
  assert.deepEqual(directMouseImports(source, 'src/a.test.ts'), [
    'src/a.test.ts:sendMouse from @web/test-runner-commands',
    'src/a.test.ts:resetMouse from @web/test-runner-commands',
  ]);
});

test('reports a file that moves the mouse without ever resetting it', () => {
  assert.deepEqual(missingMouseReset("await hoverUntilMatched(el, 'x');", 'src/a.test.ts'), [
    'src/a.test.ts: moves the mouse but never calls resetMouse()',
  ]);
  assert.deepEqual(missingMouseReset("await sendMouse({ type: 'down' });\nafterEach(() => resetMouse());", 'src/a.test.ts'), []);
  assert.deepEqual(missingMouseReset("element.click();", 'src/a.test.ts'), []);
});

test('scans the shared helper tree but accepts each helper at its own definition', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-test-helpers-'));
  try {
    mkdirSync(join(root, 'src'));
    mkdirSync(join(root, 'test/contracts'), { recursive: true });
    writeFileSync(join(root, 'src/widget.test.ts'), 'function nextFrame() {}');
    writeFileSync(join(root, 'test/announcements.ts'), 'export function sinkTexts() {}');
    writeFileSync(join(root, 'test/contracts/widget.ts'), 'function sinkTexts() {}');
    assert.deepEqual(checkTestHelperDefinitions(root), [
      'src/widget.test.ts:nextFrame', 'test/contracts/widget.ts:sinkTexts',
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
