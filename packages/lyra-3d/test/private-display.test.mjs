import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test from 'node:test';
import { privateDisplay } from './browser/private-display.mjs';

test('a test display that ends at once is reported at once, with its exit code', { skip: process.platform === 'win32' }, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'lyra-3d-display-'));
  const { PATH, DISPLAY } = process.env;
  t.after(async () => {
    process.env.PATH = PATH;
    if (DISPLAY !== undefined) process.env.DISPLAY = DISPLAY;
    await rm(directory, { recursive: true, force: true });
  });
  await writeFile(join(directory, 'Xvfb'), '#!/bin/sh\nexit 3\n', { mode: 0o755 });
  process.env.PATH = `${directory}${delimiter}${PATH}`;
  delete process.env.DISPLAY;
  const start = performance.now(), listeners = process.listenerCount('exit');
  await assert.rejects(privateDisplay(), /Xvfb ended before it named a display \(exit code 3\)/);
  assert.ok(performance.now() - start < 4000, 'the startup limit of 5 seconds is not waited for');
  assert.equal(process.listenerCount('exit'), listeners, 'nothing waits to stop a display that has ended');
});
