import assert from 'node:assert/strict';
import { test } from 'node:test';
import { run } from './process.mjs';

test('captured child output is returned and included in failure diagnostics', async () => {
  assert.equal(await run(process.execPath, ['-e', "process.stdout.write('ready')"], process.cwd(), 'probe',
    { capture: true }), 'ready');
  await assert.rejects(run(process.execPath, ['-e', "process.stderr.write('failure'); process.exit(3)"],
    process.cwd(), 'probe', { capture: true }), /probe failed with exit code 3\nfailure/);
});

test('large captured output is complete when the child exits with output still in the pipes', async () => {
  const size = 1024 * 1024;
  // The grandchild inherits the pipes and writes after its parent has exited.
  const script = (code) => `
    const { spawn } = require('node:child_process');
    spawn(process.execPath, ['-e', ${JSON.stringify(`setTimeout(() => process.stdout.write('x'.repeat(${size}) + 'END'), 200)`)}],
      { stdio: ['ignore', 'inherit', 'inherit'] }).unref();
    process.exit(${code});`;
  const output = await run(process.execPath, ['-e', script(0)], process.cwd(), 'probe', { capture: true });
  assert.equal(output.length, size + 3);
  assert.ok(output.endsWith('END'));
  await assert.rejects(run(process.execPath, ['-e', script(4)], process.cwd(), 'probe', { capture: true }), (error) => {
    assert.match(error.message, /^probe failed with exit code 4\n/u);
    assert.equal(error.message.endsWith('END'), true);
    return true;
  });
});

test('a command that cannot be started rejects once', async () => {
  await assert.rejects(run('lyra-missing-command', [], process.cwd(), 'probe', { capture: true }), { code: 'ENOENT' });
});
