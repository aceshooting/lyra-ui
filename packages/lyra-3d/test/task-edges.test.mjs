import assert from 'node:assert/strict';
import test from 'node:test';
import { serveLyra3dTask, startLyra3dTask } from '../dist/core/index.js';
import { settle, waitUntil } from './wait-until.mjs';

test('a worker-side kernel that throws a non-Error reports its text', async () => {
  const posted = [];
  const listeners = [];
  serveLyra3dTask(() => ({ step() { throw 'plain failure'; } }), {
    postMessage: (message) => posted.push(message),
    addEventListener: (_type, listener) => listeners.push(listener),
  });
  listeners[0]({ data: { type: 'start', input: {} } });
  await waitUntil(() => posted.length > 0, 'the error report');
  assert.deepEqual(posted, [{ type: 'error', message: 'plain failure' }]);
});

test('stopping from inside an output callback ends the main-thread task without another slice', async () => {
  let steps = 0;
  let task;
  const outputs = [];
  task = startLyra3dTask({
    input: {},
    kernel: () => ({ step: () => ({ done: false, output: new Float32Array([++steps]) }) }),
    sliceMs: 1,
    onOutput(output) { outputs.push(output[0]); task.stop(); },
  });
  await waitUntil(() => outputs.length === 1, 'the first output');
  const seen = steps;
  await settle();
  assert.equal(outputs.length, 1);
  assert.equal(steps, seen, 'no step runs after stop');
  assert.doesNotThrow(() => task.update({}));
});

test('worker-side factory, update and flush failures are reported as error messages, never thrown', async () => {
  const serve = (factory, postMessage) => {
    const posted = [], listeners = [];
    serveLyra3dTask(factory, { postMessage: postMessage ?? ((message) => posted.push(message)), addEventListener: (_type, listener) => listeners.push(listener) });
    return { posted, send: (data) => listeners[0]({ data }) };
  };
  const factoryFailure = serve(() => { throw new Error('bad input'); });
  assert.doesNotThrow(() => factoryFailure.send({ type: 'start', input: {} }));
  assert.deepEqual(factoryFailure.posted, [{ type: 'error', message: 'bad input' }]);
  factoryFailure.send({ type: 'update', input: {} }); await settle();
  assert.equal(factoryFailure.posted.length, 1, 'a failed start keeps no kernel');

  const updateFailure = serve(() => ({ step: () => ({ done: true }), update() { throw new Error('bad update'); } }));
  updateFailure.send({ type: 'start', input: {} }); await settle();
  assert.doesNotThrow(() => updateFailure.send({ type: 'update', input: {} }));
  assert.deepEqual(updateFailure.posted.at(-1), { type: 'error', message: 'bad update' });

  const sent = [];
  let refuse = false, step = 0;
  const flushFailure = serve(() => ({ step: () => (++step <= 3 ? { done: false, output: new Float32Array([step]) } : { done: true }) }),
    (message) => { if (refuse && message.type === 'output') throw new Error('could not clone'); sent.push(message); });
  flushFailure.send({ type: 'start', input: {} });
  await waitUntil(() => step === 4, 'the kernel to finish');
  refuse = true;
  assert.doesNotThrow(() => flushFailure.send({ type: 'ack' }));
  assert.deepEqual(sent.at(-1), { type: 'error', message: 'could not clone' });
});

test('a main-thread update that throws stops the task and reports through onError', async () => {
  const errors = [];
  let steps = 0;
  const task = startLyra3dTask({
    input: {},
    kernel: () => ({ step: () => ({ done: false, output: new Float32Array([++steps]) }), update() { throw new Error('bad update'); } }),
    sliceMs: 1, onOutput() {}, onError: (error) => errors.push(error.message),
  });
  // The kernel never finishes, so a failing assertion must still stop it or the process stays alive.
  try {
    assert.doesNotThrow(() => task.update({}));
    assert.deepEqual(errors, ['bad update']);
    const seen = steps; await settle();
    assert.equal(steps, seen, 'no further slices run');
  } finally { task.stop(); }
});
