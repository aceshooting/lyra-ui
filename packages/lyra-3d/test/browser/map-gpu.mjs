import { createSceneGlEnvelope } from '../../../lyra-map/src/scene/gl-state.mjs';
import { createBorrowedRendererEpoch } from '../../src/map/borrowed-renderer.ts';
import { createModelPlacementTransform } from '../../src/map/model-placement.ts';
import { createOwnedGlEpoch } from '../../src/map/owned-gl-context.ts';

function check(value, label) {
  if (!value) throw new Error(label);
}

function rejected(work, label) {
  try { work(); } catch (error) {
    if (error instanceof TypeError) return;
    throw error;
  }
  throw new Error(label);
}

function hostState(gl) {
  const vao = gl.createVertexArray(), buffer = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.viewport(4, 4, 56, 56);
  gl.scissor(6, 6, 52, 52);
  gl.clearColor(0, 0, 1, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.SCISSOR_TEST);
  gl.enable(gl.BLEND);
  gl.activeTexture(gl.TEXTURE3);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 8);
  const pixel = (x, y) => {
    const rgba = new Uint8Array(4);
    gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    return rgba.join(',');
  };
  function verify(phase, center = '0,0,255,255') {
    check(gl.getParameter(gl.VERTEX_ARRAY_BINDING) === vao && gl.getParameter(gl.ARRAY_BUFFER_BINDING) === buffer &&
      gl.getParameter(gl.CURRENT_PROGRAM) === null && gl.isEnabled(gl.BLEND) && gl.isEnabled(gl.SCISSOR_TEST) &&
      gl.getParameter(gl.ACTIVE_TEXTURE) === gl.TEXTURE3 && gl.getParameter(gl.UNPACK_ALIGNMENT) === 8 &&
      gl.getParameter(gl.VIEWPORT).join(',') === '4,4,56,56' && gl.getParameter(gl.SCISSOR_BOX).join(',') === '6,6,52,52' &&
      gl.getParameter(gl.COLOR_CLEAR_VALUE).join(',') === '0,0,1,1', `Host state changed during ${phase}`);
    const samples = [pixel(32, 32), pixel(16, 48)];
    check(samples[0] === center && samples[1] === '0,0,255,255', `Unexpected pixels during ${phase}: ${samples}`);
    check(!gl.isContextLost() && gl.getError() === gl.NO_ERROR, `GL error during ${phase}`);
    return samples;
  }
  return { verify, dispose() {
    gl.deleteBuffer(buffer);
    gl.deleteVertexArray(vao);
    check(gl.getError() === gl.NO_ERROR, 'Host cleanup failed');
  } };
}

// The Three adapter currently owns initialization and retirement only. Draw through the
// separate model capability, projecting synthetic east/north metres directly into clip space.
function drawTriangle(gl) {
  const program = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, '#version 300 es\n' + source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  attach(gl.VERTEX_SHADER, 'layout(location=0) in vec3 position; void main(){ gl_Position=vec4(position,1.); }');
  attach(gl.FRAGMENT_SHADER, 'precision highp float; out vec4 color; void main(){ color=vec4(0.,1.,0.,1.); }');
  gl.linkProgram(program);
  check(gl.getProgramParameter(program, gl.LINK_STATUS), 'Shader link failed');
  gl.useProgram(program);
  gl.bindVertexArray(gl.createVertexArray());
  const transform = createModelPlacementTransform();
  const positions = [[-0.75, 0, 0.75], [0.75, 0, 0.75], [0, 0, -0.75]].flatMap(transform.point);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array([0, 1, 2]), gl.STATIC_DRAW);
  gl.drawElements(gl.TRIANGLES, 3, gl.UNSIGNED_INT, 0);
}

async function exercise(gl, epoch, loss) {
  const { canvas } = gl;
  const { verify, dispose } = hostState(gl);
  verify('setup');
  const leases = new Set();
  function reserve() {
    const lease = { release() { check(leases.delete(lease), 'Lease released twice'); } };
    leases.add(lease);
    return lease;
  }
  const budget = { reserveHandle: reserve, reservePayload: reserve };
  function settled({ handles }) {
    check(!leases.size && !handles.releaseFailures && Object.values(handles.live).every(n => !n), 'Leaked GL resources');
  }
  let outputPolicy = 'default-srgb';
  const isCurrent = () => !gl.isContextLost();
  const envelope = createSceneGlEnvelope(gl, {
    profile: 'three-model', epoch, isCurrent,
    targetMetadata: () => ({ draw: null, width: canvas.width, height: canvas.height, outputPolicy }),
  });
  const host = { gl, canvas, isCurrent, withThreeState: envelope.run };
  const renderer = createBorrowedRendererEpoch(host, budget);
  verify('Three construction');
  check(renderer.handles.live.texture > 0 && leases.size > renderer.handles.live.texture, 'Missing Three allocations');
  renderer.dispose();
  settled(renderer);
  verify('Three disposal');
  outputPolicy = 'unsupported';
  let entered = false;
  rejected(() => envelope.run('frame', () => { entered = true; }), 'Unsupported target admitted');
  check(!entered, 'Callback entered for unsupported target');
  verify('rejected frame');
  outputPolicy = 'default-srgb';

  const owner = createOwnedGlEpoch({ epoch, gl, canvas, isCurrent, profile: 'model-draw', budget });
  envelope.run('frame', entry => owner.run(entry, drawTriangle));
  const green = '0,255,0,255';
  const samples = verify('indexed draw', green);
  check(owner.handles.live.buffer === 2 && leases.size === 8, 'Expected six handles and two buffer payloads');
  envelope.run('dispose', entry => owner.run(entry, () => owner.sweep()));
  owner.retire();
  settled(owner);
  verify('draw disposal', green);
  if (loss) {
    const pending = createBorrowedRendererEpoch(host, budget);
    verify('second Three construction', green);
    await transition(canvas, 'webglcontextlost', () => loss.loseContext());
    check(gl.isContextLost(), 'No WebGL loss');
    pending.lose();
    pending.dispose();
    settled(pending);
    check(pending.handles.invalidatedByLoss.texture > 0, 'Lost textures still owned');
  } else dispose();
  envelope.dispose();
  if (loss) {
    await transition(canvas, 'webglcontextrestored', () => loss.restoreContext());
    rejected(() => envelope.run('frame', () => {}), 'Retired epoch reused after restoration');
  }
  return samples;
}

function rendererName(gl) {
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  return debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'unknown';
}

function transition(canvas, type, change) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Timed out waiting for ${type}`)), 10000);
    canvas.addEventListener(type, event => {
      event.preventDefault();
      clearTimeout(timeout);
      // Calling restoreContext before dispatch of the loss event completes is invalid.
      setTimeout(resolve, 0);
    }, { once: true });
    change();
  });
}

export async function run() {
  const unavailable = document.createElement('canvas');
  check(unavailable.getContext('2d'), 'Missing 2D context');
  rejected(() => createSceneGlEnvelope(unavailable.getContext('webgl2'), {
    profile: 'three-model', epoch: 1, isCurrent: () => true, targetMetadata: () => ({}),
  }), 'Missing WebGL2 accepted');

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const gl = canvas.getContext('webgl2', { antialias: false });
  check(gl, 'WebGL2 required for the drawing check');
  const renderer = rendererName(gl);
  const loss = gl.getExtension('WEBGL_lose_context');
  check(loss, 'Missing context-loss extension');
  const beforeLoss = await exercise(gl, 1, loss);
  check(rendererName(gl) === renderer, 'Renderer changed after restoration');
  const afterRestore = await exercise(gl, 2);
  return { renderer, beforeLoss, afterRestore };
}
