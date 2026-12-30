import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { HYDRATION_FIXTURE_ENGINES, freePorts, parseEngines, runEngine } from './hydration-fixtures.mjs';
import { SSR_RENDER_COMMAND, SSR_WARM_COMMAND, fixtureModules, ssrFixturePlugin } from './wtr-ssr-fixture-plugin.mjs';

test('runs every engine by default and narrows to a requested, deduplicated subset', () => {
  assert.deepEqual(parseEngines(undefined), ['chromium', 'firefox', 'webkit']);
  assert.deepEqual(parseEngines(' '), [...HYDRATION_FIXTURE_ENGINES]);
  assert.deepEqual(parseEngines('webkit, chromium,webkit'), ['webkit', 'chromium']);
});

test('rejects unknown or empty engine lists instead of silently running fewer engines', () => {
  assert.throws(() => parseEngines('chromium,edge'), /HYDRATION_FIXTURE_BROWSERS accepts/);
  assert.throws(() => parseEngines(','), /HYDRATION_FIXTURE_BROWSERS accepts/);
});

test('the fixture plugin ignores foreign commands and rejects a malformed render payload before starting a worker', async () => {
  const plugin = ssrFixturePlugin();
  assert.equal(await plugin.executeCommand({ command: 'send-mouse', payload: {} }), undefined);
  await assert.rejects(
    plugin.executeCommand({ command: SSR_RENDER_COMMAND, payload: { template: { kind: 'primitive', value: 1 } } }),
    /expects a serialized template payload/,
  );
  assert.notEqual(SSR_WARM_COMMAND, SSR_RENDER_COMMAND);
  await plugin.serverStop();
});

test('names every module that the elements of a test import statically, once and without the lazy ones or paths outside dist', () => {
  const root = mkdtempSync(join(tmpdir(), 'lyra-fixture-modules-'));
  const dist = join(root, 'dist');
  try {
    mkdirSync(join(dist, 'components'), { recursive: true });
    mkdirSync(join(dist, 'internal'));
    writeFileSync(join(root, 'outside.js'), 'export const outside=1;');
    writeFileSync(join(dist, 'components/lr-one.js'), 'export*from"../internal/shared.js";import{html}from"lit";import"./lr-two.js";import"../../outside.js";const late=()=>import("../internal/late.js");');
    writeFileSync(join(dist, 'components/lr-two.js'), 'import{a}from"../internal/shared.js";import"./lr-one.js";');
    for (const name of ['shared', 'late']) writeFileSync(join(dist, `internal/${name}.js`), 'export const a=1;');
    assert.deepEqual(fixtureModules('html`<lr-one></lr-one><lr-unknown></lr-unknown>`', dist), [
      '/dist/components/lr-one.js', '/dist/components/lr-two.js', '/dist/internal/shared.js',
    ]);
    assert.deepEqual(fixtureModules('html`<p></p>`', dist), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('holds every port probe open until all ports are assigned', async () => {
  const opened = [];
  const ports = await freePorts(3, {
    open() {
      assert.ok(opened.every((server) => server.listening), 'an earlier probe was released too soon');
      opened.push(createServer());
      return opened.at(-1);
    },
  });
  assert.equal(new Set(ports).size, 3);
  assert.ok(opened.every((server) => !server.listening), 'the probes are released for the engines');
});

test('reports an engine whose command cannot start as a failed run', async () => {
  const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter() });
  const run = runEngine('webkit', 1, { spawn: () => child });
  child.emit('error', new Error('spawn pnpm ENOENT'));
  const { engine, code, output } = await run;
  assert.deepEqual({ engine, code, output }, { engine: 'webkit', code: 1, output: 'spawn pnpm ENOENT\n' });
});
