import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createServer } from 'node:net';
import test from 'node:test';
import { HYDRATION_FIXTURE_ENGINES, freePorts, parseEngines, runEngine } from './hydration-fixtures.mjs';
import { SSR_RENDER_COMMAND, SSR_WARM_COMMAND, ssrFixturePlugin } from './wtr-ssr-fixture-plugin.mjs';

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
