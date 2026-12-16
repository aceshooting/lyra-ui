import assert from 'node:assert/strict';
import test from 'node:test';
import { applyTarget, createDrawFixture, prepareTriangle } from './map-owned-gl-draw-fixture.mjs';
import { fixture } from './map-owned-gl-context-fixture.mjs';

const draw = gl => gl.drawElements(gl.TRIANGLES, 3, gl.UNSIGNED_INT, 0);
const natives = (f, method) => f.calls.filter(call => call.method === method).length;

test('deleting a bound framebuffer is tracked as a return to the default framebuffer', () => {
  const f = createDrawFixture();
  f.owner.run(f.entry, gl => {
    prepareTriangle(gl, f.entry); const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer); assert.throws(() => draw(gl));
    gl.deleteFramebuffer(framebuffer); draw(gl);
  });
});

test('a target setter that throws leaves its state unknown until it is applied again', () => {
  let failing = ''; const f = createDrawFixture({ after(method) { if (method === failing) throw new Error('driver failure'); } });
  f.owner.run(f.entry, gl => {
    prepareTriangle(gl, f.entry); draw(gl); const { target } = f.entry;
    for (const [method, apply] of [['bindFramebuffer', () => gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null)], ['viewport', () => gl.viewport(...target.viewport)],
      ['scissor', () => gl.scissor(...target.scissor)], ['depthRange', () => gl.depthRange(...target.depthRange)], ['depthFunc', () => gl.depthFunc(target.depthFunc)],
      ['drawBuffers', () => gl.drawBuffers([gl.BACK])], ['readBuffer', () => gl.readBuffer(gl.BACK)], ['enable', () => gl.enable(gl.SCISSOR_TEST)]]) {
      failing = method; assert.throws(apply, /driver failure/); failing = '';
      assert.throws(() => draw(gl), undefined, method); applyTarget(gl, target); draw(gl);
    }
  });
});

test('a refused texture binding does not fix the texture target', () => {
  const f = fixture(); const original = f.gl.bindTexture; let failing = true;
  f.gl.bindTexture = function (...args) { if (failing) throw new Error('driver failure'); return original.apply(this, args); };
  f.owner.run(f.entry, gl => {
    const texture = gl.createTexture(); assert.throws(() => gl.bindTexture(gl.TEXTURE_2D, texture)); failing = false;
    assert.throws(() => gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST));
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, texture);
  });
});

test('draw buffer selections are copied without running accessors', () => {
  const f = fixture();
  f.owner.run(f.entry, gl => {
    const selections = [...f.entry.target.drawBuffers]; let reads = 0;
    const hostile = []; Object.defineProperty(hostile, '0', { enumerable: true, get() { reads++; return reads === 1 ? selections[0] : 0; } });
    assert.throws(() => gl.drawBuffers(hostile)); assert.equal(reads, 0); assert.equal(natives(f, 'drawBuffers'), 0);
    gl.drawBuffers(selections); const call = f.calls.find(row => row.method === 'drawBuffers');
    assert.notEqual(call.args[0], selections); assert.deepEqual(call.args[0], selections);
  });
});

test('scalar setters refuse missing, surplus and mistyped arguments before any native call', () => {
  const f = fixture();
  f.owner.run(f.entry, gl => {
    for (const [method, args] of [['viewport', [0, 0, 10]], ['viewport', [0, 0, 10, 10, 1]], ['scissor', [0, 0, 1]], ['depthRange', [0.1, 0.9, 1]], ['depthMask', [1]], ['depthMask', []],
      ['colorMask', [true, true, true]], ['colorMask', [1, 1, 1, 1]], ['clearColor', [0, 0, true, 0]], ['blendFunc', [1]], ['polygonOffset', [1]], ['lineWidth', []], ['bindFramebuffer', [gl.FRAMEBUFFER]], ['bindTexture', [gl.TEXTURE_2D]]]) {
      assert.throws(() => gl[method](...args), undefined, method); assert.equal(natives(f, method), 0, method);
    }
    gl.colorMask(true, false, true, true); gl.depthMask(false); gl.viewport(0, 0, 1, 1);
  });
});

test('uploads pass clean views and refuse storage detached by the reservation', () => {
  const detach = values => structuredClone(values.buffer, { transfer: [values.buffer] });
  let onReserve = () => {}; const f = createDrawFixture({ payload: () => onReserve() });
  f.owner.run(f.entry, gl => {
    const buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const doomed = new Float32Array([1, 2, 3]); onReserve = () => detach(doomed); const held = f.leases.size;
    assert.throws(() => gl.bufferData(gl.ARRAY_BUFFER, doomed, gl.STATIC_DRAW)); assert.equal(natives(f, 'bufferData'), 0); assert.equal(f.leases.size, held);
    onReserve = () => {}; const source = new Float32Array([1, 2, 3]);
    gl.bufferData(gl.ARRAY_BUFFER, source, gl.STATIC_DRAW); gl.bufferSubData(gl.ARRAY_BUFFER, 0, source);
    for (const [method, index] of [['bufferData', 1], ['bufferSubData', 2]]) { const view = f.callsOf(method)[0].args[index]; assert.notEqual(view, source); assert.deepEqual(view, source); }
  });
  const pixels = new Uint8Array(4); const textures = fixture({ payload: () => detach(pixels) });
  textures.owner.run(textures.entry, gl => {
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    assert.throws(() => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels)); assert.equal(natives(textures, 'texImage2D'), 0);
  });
});
