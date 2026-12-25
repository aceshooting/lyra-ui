import { isFiniteNumber, isPositiveInteger, ownDataField } from './validation.mjs';

const fail = () => { throw new TypeError('Scene GL operation unavailable.'); };
// The typed-array brand survives realms (a context from another frame returns its own arrays).
const typedArrayTag = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Uint8Array.prototype), Symbol.toStringTag).get;
const attributeMethods = new Map([['Float32Array', 'vertexAttrib4fv'], ['Int32Array', 'vertexAttribI4iv'], ['Uint32Array', 'vertexAttribI4uiv']]);
const capabilities = ['BLEND', 'CULL_FACE', 'DEPTH_TEST', 'STENCIL_TEST', 'SCISSOR_TEST',
  'POLYGON_OFFSET_FILL', 'SAMPLE_ALPHA_TO_COVERAGE', 'SAMPLE_COVERAGE', 'RASTERIZER_DISCARD', 'DITHER'];
const scalars = ['CURRENT_PROGRAM', 'VERTEX_ARRAY_BINDING', 'ARRAY_BUFFER_BINDING',
  'DRAW_FRAMEBUFFER_BINDING', 'READ_FRAMEBUFFER_BINDING', 'COLOR_WRITEMASK', 'COLOR_CLEAR_VALUE',
  'DEPTH_WRITEMASK', 'DEPTH_FUNC', 'DEPTH_RANGE', 'DEPTH_CLEAR_VALUE',
  'STENCIL_FUNC', 'STENCIL_REF', 'STENCIL_VALUE_MASK', 'STENCIL_WRITEMASK',
  'STENCIL_FAIL', 'STENCIL_PASS_DEPTH_FAIL', 'STENCIL_PASS_DEPTH_PASS',
  'STENCIL_BACK_FUNC', 'STENCIL_BACK_REF', 'STENCIL_BACK_VALUE_MASK', 'STENCIL_BACK_WRITEMASK',
  'STENCIL_BACK_FAIL', 'STENCIL_BACK_PASS_DEPTH_FAIL', 'STENCIL_BACK_PASS_DEPTH_PASS', 'STENCIL_CLEAR_VALUE',
  'BLEND_EQUATION_RGB', 'BLEND_EQUATION_ALPHA', 'BLEND_SRC_RGB', 'BLEND_DST_RGB',
  'BLEND_SRC_ALPHA', 'BLEND_DST_ALPHA', 'BLEND_COLOR', 'CULL_FACE_MODE', 'FRONT_FACE',
  'POLYGON_OFFSET_FACTOR', 'POLYGON_OFFSET_UNITS', 'SAMPLE_COVERAGE_VALUE', 'SAMPLE_COVERAGE_INVERT',
  'LINE_WIDTH', 'VIEWPORT', 'SCISSOR_BOX'];
const tupleLengths = { COLOR_WRITEMASK: 4, COLOR_CLEAR_VALUE: 4, DEPTH_RANGE: 2,
  BLEND_COLOR: 4, VIEWPORT: 4, SCISSOR_BOX: 4 };
const bindingValidators = [['CURRENT_PROGRAM', 'isProgram'], ['VERTEX_ARRAY_BINDING', 'isVertexArray'], ['ARRAY_BUFFER_BINDING', 'isBuffer']];
const activeQueryTargets = ['ANY_SAMPLES_PASSED', 'ANY_SAMPLES_PASSED_CONSERVATIVE', 'TRANSFORM_FEEDBACK_PRIMITIVES_WRITTEN'];

function createContextGuard(gl, checkAfter = false) {
  let lost = false;
  const liveContext = () => {
    if (lost) return false;
    if (gl.isContextLost()) { lost = true; return false; }
    return true;
  };
  const invoke = (name, ...args) => {
    if (!liveContext()) fail();
    const result = gl[name](...args);
    if (checkAfter && !liveContext()) fail();
    return result;
  };
  return { get lost() { return lost; }, liveContext, invoke };
}

function assertPreflightClear(gl, invoke) {
  for (const name of activeQueryTargets) {
    if (invoke('getQuery', gl[name], gl.CURRENT_QUERY) !== null) fail();
  }
  const timer = invoke('getExtension', 'EXT_disjoint_timer_query_webgl2');
  if (timer && invoke('getQuery', timer.TIME_ELAPSED_EXT, gl.CURRENT_QUERY) !== null) fail();
  // ACTIVE remains true while feedback is paused; never end or resume another owner's operation.
  if (invoke('getParameter', gl.TRANSFORM_FEEDBACK_ACTIVE)) fail();
}

function captureScalarState(gl, invoke, freezeTuples = false) {
  const state = Object.create(null);
  for (const name of scalars) {
    const value = invoke('getParameter', gl[name]), length = tupleLengths[name];
    state[name] = length ? (freezeTuples ? Object.freeze(Array.from({ length }, (_, index) => value[index])) : Array.from({ length }, (_, index) => value[index])) : value;
  }
  return state;
}

function assertBoundObjectsValid(state, invoke) {
  for (const [name, validator] of bindingValidators) {
    if (state[name] !== null && !invoke(validator, state[name])) fail();
  }
}

function rejectThenable(result) {
  if (result !== null && (typeof result === 'object' || typeof result === 'function') && typeof result.then === 'function') {
    void Promise.resolve(result).catch(() => undefined);
    fail();
  }
}

function rasterOperations(gl, state) {
  const operations = capabilities.map((name, index) => [state.enabled[index] ? 'enable' : 'disable', gl[name]]);
  operations.push(['colorMask', ...state.COLOR_WRITEMASK], ['clearColor', ...state.COLOR_CLEAR_VALUE],
    ['depthMask', state.DEPTH_WRITEMASK], ['depthFunc', state.DEPTH_FUNC], ['depthRange', ...state.DEPTH_RANGE],
    ['clearDepth', state.DEPTH_CLEAR_VALUE]);
  for (const [face, suffix] of [[gl.FRONT, ''], [gl.BACK, '_BACK']]) {
    operations.push(['stencilFuncSeparate', face, state[`STENCIL${suffix}_FUNC`], state[`STENCIL${suffix}_REF`], state[`STENCIL${suffix}_VALUE_MASK`]],
      ['stencilMaskSeparate', face, state[`STENCIL${suffix}_WRITEMASK`]],
      ['stencilOpSeparate', face, state[`STENCIL${suffix}_FAIL`], state[`STENCIL${suffix}_PASS_DEPTH_FAIL`], state[`STENCIL${suffix}_PASS_DEPTH_PASS`]]);
  }
  operations.push(['clearStencil', state.STENCIL_CLEAR_VALUE], ['blendEquationSeparate', state.BLEND_EQUATION_RGB, state.BLEND_EQUATION_ALPHA],
    ['blendFuncSeparate', state.BLEND_SRC_RGB, state.BLEND_DST_RGB, state.BLEND_SRC_ALPHA, state.BLEND_DST_ALPHA],
    ['blendColor', ...state.BLEND_COLOR], ['cullFace', state.CULL_FACE_MODE], ['frontFace', state.FRONT_FACE],
    ['polygonOffset', state.POLYGON_OFFSET_FACTOR, state.POLYGON_OFFSET_UNITS],
    ['sampleCoverage', state.SAMPLE_COVERAGE_VALUE, state.SAMPLE_COVERAGE_INVERT],
    ['lineWidth', state.LINE_WIDTH], ['viewport', ...state.VIEWPORT], ['scissor', ...state.SCISSOR_BOX]);
  return operations;
}

/**
 * Restores the declared state around trusted, synchronous point operations.
 * Work uses only owned programs, VAOs and array buffers plus admitted scalar raster state.
 * Native resource mutation, map/style reentry and asynchronous GL work are excluded;
 * host notifications must be deferred until after the operation returns.
 */
export function createPointGlEnvelope(gl, options) {
  if (typeof options?.isCurrent !== 'function' ||
      typeof gl?.isContextLost !== 'function' || typeof gl.bindVertexArray !== 'function' ||
      typeof gl.getQuery !== 'function') fail();
  const isCurrent = options.isCurrent;
  const guard = createContextGuard(gl, true);
  const { liveContext, invoke } = guard;
  let disposed = false, running = false;
  function current() {
    if (disposed || !liveContext()) return false;
    const result = isCurrent();
    return !disposed && Boolean(result) && liveContext();
  }
  function baseline() {
    if (!current()) fail();
    assertPreflightClear(gl, invoke);
    if (!current()) fail();
  }
  function capture() {
    const state = captureScalarState(gl, invoke);
    state.enabled = capabilities.map(name => invoke('isEnabled', gl[name]));
    assertBoundObjectsValid(state, invoke);
    return state;
  }
  function restore(state) {
    let failed = false;
    const attempt = work => {
      try { work(); } catch { failed = true; }
    };
    for (const name of ['DRAW_FRAMEBUFFER_BINDING', 'READ_FRAMEBUFFER_BINDING']) {
      attempt(() => { if (invoke('getParameter', gl[name]) !== state[name]) failed = true; });
    }
    // Native/default VAO element bindings are untouched; restore the VAO before generic ARRAY_BUFFER.
    attempt(() => invoke('bindVertexArray', state.VERTEX_ARRAY_BINDING));
    attempt(() => invoke('bindBuffer', gl.ARRAY_BUFFER, state.ARRAY_BUFFER_BINDING));
    for (const [method, ...args] of rasterOperations(gl, state)) attempt(() => invoke(method, ...args));
    attempt(() => invoke('useProgram', state.CURRENT_PROGRAM));
    return !failed && liveContext();
  }
  return Object.freeze({
    run(work) {
      if (running || disposed || guard.lost || typeof work !== 'function') fail();
      running = true;
      let state, result, failed = false;
      try {
        baseline(); state = capture();
        if (!current()) fail();
        result = work();
        rejectThenable(result);
        if (!current()) fail();
      } catch { failed = true; }
      finally {
        if (state) {
          try {
            if (!restore(state)) failed = true;
          } catch { failed = true; }
        }
        running = false;
      }
      if (failed) fail();
      return result;
    },
    dispose() { disposed = true; }
  });
}

/**
 * Restores only the pack-buffer binding. Fence polls, buffer readback and deletion of owned,
 * unbound handles touch no other context state, so they skip the complete inventory.
 */
export function createTerrainReadbackGlEnvelope(gl, options) {
  const isCurrent = options?.isCurrent;
  if (typeof isCurrent !== 'function' || typeof gl?.isContextLost !== 'function') fail();
  const { liveContext, invoke } = createContextGuard(gl, false);
  let disposed = false, running = false;
  const check = () => { if (disposed || !liveContext() || !isCurrent() || disposed || !liveContext()) fail(); };
  return Object.freeze({
    run(work) {
      if (running || disposed || typeof work !== 'function') fail();
      running = true;
      try {
        check();
        const packBuffer = invoke('getParameter', gl.PIXEL_PACK_BUFFER_BINDING);
        try {
          const result = work();
          rejectThenable(result); check();
          return result;
        } finally { if (liveContext()) invoke('bindBuffer', gl.PIXEL_PACK_BUFFER, packBuffer); }
      } catch { return fail(); }
      finally { running = false; }
    },
    dispose() { disposed = true; }
  });
}

const bufferTargets = ['COPY_READ_BUFFER', 'COPY_WRITE_BUFFER', 'PIXEL_PACK_BUFFER', 'PIXEL_UNPACK_BUFFER', 'UNIFORM_BUFFER'];
const textureTargets = ['TEXTURE_2D', 'TEXTURE_CUBE_MAP', 'TEXTURE_3D', 'TEXTURE_2D_ARRAY'];
const textureParameters = ['TEXTURE_BINDING_2D', 'TEXTURE_BINDING_CUBE_MAP', 'TEXTURE_BINDING_3D', 'TEXTURE_BINDING_2D_ARRAY'];
const pixelParameters = ['PACK_ALIGNMENT', 'PACK_ROW_LENGTH', 'PACK_SKIP_PIXELS', 'PACK_SKIP_ROWS',
  'UNPACK_ALIGNMENT', 'UNPACK_ROW_LENGTH', 'UNPACK_IMAGE_HEIGHT', 'UNPACK_SKIP_PIXELS',
  'UNPACK_SKIP_ROWS', 'UNPACK_SKIP_IMAGES', 'UNPACK_FLIP_Y_WEBGL', 'UNPACK_PREMULTIPLY_ALPHA_WEBGL', 'UNPACK_COLORSPACE_CONVERSION_WEBGL'];
const positiveInteger = isPositiveInteger;
const ownField = (value, key) => ownDataField(value, key, fail);
function copyTuple(value, length) {
  const result = Array.from({ length }, (_, index) => value[index]);
  if (!result.every(isFiniteNumber)) fail();
  return Object.freeze(result);
}

function createGlColorReader(gl, liveContext) {
  return function color(name) {
    if (!(name in gl)) return Object.freeze({ present: false });
    if (!liveContext()) fail();
    const value = Reflect.get(gl, name, gl);
    if (value !== 'srgb' && value !== 'display-p3') fail();
    return Object.freeze({ present: true, value });
  };
}

function readCompleteLimits(gl, invoke) {
  const result = Object.create(null);
  for (const name of ['MAX_DRAW_BUFFERS', 'MAX_COLOR_ATTACHMENTS', 'MAX_UNIFORM_BUFFER_BINDINGS', 'MAX_VERTEX_ATTRIBS', 'MAX_COMBINED_TEXTURE_IMAGE_UNITS']) {
    const value = invoke('getParameter', gl[name]);
    if (!positiveInteger(value)) fail();
    result[name] = value;
  }
  return Object.freeze(result);
}

function captureCompleteState(gl, liveContext, invoke, counts, color, captureElementBuffers) {
  const state = captureScalarState(gl, invoke, true);
  assertBoundObjectsValid(state, invoke);
  if (captureElementBuffers) {
    const readElementBuffer = () => {
      const buffer = invoke('getParameter', gl.ELEMENT_ARRAY_BUFFER_BINDING);
      if (buffer !== null && !invoke('isBuffer', buffer)) fail();
      return buffer;
    };
    const entry = readElementBuffer();
    let defaultBuffer = entry;
    if (state.VERTEX_ARRAY_BINDING !== null) {
      try {
        invoke('bindVertexArray', null);
        defaultBuffer = readElementBuffer();
      } finally {
        if (liveContext()) invoke('bindVertexArray', state.VERTEX_ARRAY_BINDING);
      }
    }
    state.elementBuffers = Object.freeze({ entry, defaultBuffer });
  }
  state.enabled = Object.freeze(capabilities.map(name => invoke('isEnabled', gl[name])));
  state.RENDERBUFFER_BINDING = invoke('getParameter', gl.RENDERBUFFER_BINDING);
  state.READ_BUFFER = invoke('getParameter', gl.READ_BUFFER);
  const drawBufferCount = state.DRAW_FRAMEBUFFER_BINDING === null ? 1 : counts.MAX_DRAW_BUFFERS;
  state.drawBuffers = Object.freeze(Array.from({ length: drawBufferCount }, (_, index) => invoke('getParameter', gl.DRAW_BUFFER0 + index)));
  state.buffers = Object.freeze(bufferTargets.map(name => invoke('getParameter', gl[`${name}_BINDING`])));
  state.ubos = Object.freeze(Array.from({ length: counts.MAX_UNIFORM_BUFFER_BINDINGS }, (_, index) => {
    const buffer = invoke('getIndexedParameter', gl.UNIFORM_BUFFER_BINDING, index);
    const start = invoke('getIndexedParameter', gl.UNIFORM_BUFFER_START, index), size = invoke('getIndexedParameter', gl.UNIFORM_BUFFER_SIZE, index);
    if (!Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(size) || size < 0 || (buffer === null && (start !== 0 || size !== 0))) fail();
    return Object.freeze({ buffer, start, size });
  }));
  state.attributes = Object.freeze(Array.from({ length: counts.MAX_VERTEX_ATTRIBS }, (_, index) => {
    const value = invoke('getVertexAttrib', index, gl.CURRENT_VERTEX_ATTRIB);
    const type = attributeMethods.get(typedArrayTag.call(value));
    if (!type || value.length !== 4) fail();
    return Object.freeze({ method: type, value: copyTuple(value, 4) });
  }));
  state.ACTIVE_TEXTURE = invoke('getParameter', gl.ACTIVE_TEXTURE);
  const units = [];
  try {
    for (let index = 0; index < counts.MAX_COMBINED_TEXTURE_IMAGE_UNITS; index++) {
      if (!liveContext()) fail();
      invoke('activeTexture', gl.TEXTURE0 + index);
      units.push(Object.freeze({ textures: Object.freeze(textureParameters.map(name => invoke('getParameter', gl[name]))),
        sampler: invoke('getParameter', gl.SAMPLER_BINDING) }));
    }
  } finally {
    if (liveContext()) invoke('activeTexture', state.ACTIVE_TEXTURE);
  }
  state.units = Object.freeze(units);
  state.pixels = Object.freeze(pixelParameters.map(name => invoke('getParameter', gl[name])));
  state.drawingColor = color('drawingBufferColorSpace');
  state.unpackColor = color('unpackColorSpace');
  return state;
}

function validateLegalBuffers(gl, state, limits) {
  const draw = state.DRAW_FRAMEBUFFER_BINDING;
  if (draw === null) {
    if ((state.drawBuffers[0] !== gl.BACK && state.drawBuffers[0] !== gl.NONE) ||
        state.drawBuffers.slice(1).some(value => value !== gl.NONE)) fail();
  } else if (state.drawBuffers.some((value, index) => value !== gl.NONE && value !== gl.COLOR_ATTACHMENT0 + index)) fail();
  const read = state.READ_BUFFER;
  if (state.READ_FRAMEBUFFER_BINDING === null) {
    if (read !== gl.BACK && read !== gl.NONE) fail();
  } else if (read !== gl.NONE && (!Number.isSafeInteger(read) || read < gl.COLOR_ATTACHMENT0 || read >= gl.COLOR_ATTACHMENT0 + limits.MAX_COLOR_ATTACHMENTS)) fail();
}

function applyUploadBaseline(gl, invoke, state, disableScissor) {
  invoke('bindBuffer', gl.PIXEL_PACK_BUFFER, null); invoke('bindBuffer', gl.PIXEL_UNPACK_BUFFER, null);
  for (let index = 0; index < state.units.length; index++) invoke('bindSampler', index, null);
  invoke('activeTexture', gl.TEXTURE0);
  for (const name of pixelParameters) {
    const value = name.endsWith('ALIGNMENT') ? 4 : name === 'UNPACK_COLORSPACE_CONVERSION_WEBGL' ? gl.NONE :
      name === 'UNPACK_FLIP_Y_WEBGL' || name === 'UNPACK_PREMULTIPLY_ALPHA_WEBGL' ? false : 0;
    invoke('pixelStorei', gl[name], value);
  }
  invoke('disable', gl.RASTERIZER_DISCARD);
  if (disableScissor) invoke('disable', gl.SCISSOR_TEST);
}

function restoreCompleteState(gl, liveContext, state, color, restoreElementBuffers) {
  let failed = false;
  const attempt = work => {
    if (!liveContext()) { failed = true; return false; }
    try { work(); return true; } catch { failed = true; return false; }
  };
  const call = (name, ...args) => attempt(() => gl[name](...args));
  const drawBound = call('bindFramebuffer', gl.DRAW_FRAMEBUFFER, state.DRAW_FRAMEBUFFER_BINDING);
  const readBound = call('bindFramebuffer', gl.READ_FRAMEBUFFER, state.READ_FRAMEBUFFER_BINDING);
  if (drawBound) call('drawBuffers', state.DRAW_FRAMEBUFFER_BINDING === null ? [state.drawBuffers[0]] : [...state.drawBuffers]);
  if (readBound) call('readBuffer', state.READ_BUFFER);
  call('bindRenderbuffer', gl.RENDERBUFFER, state.RENDERBUFFER_BINDING);
  for (let index = 0; index < state.ubos.length; index++) {
    const { buffer, start, size } = state.ubos[index];
    if (buffer !== null && size > 0) call('bindBufferRange', gl.UNIFORM_BUFFER, index, buffer, start, size);
    else call('bindBufferBase', gl.UNIFORM_BUFFER, index, buffer);
  }
  for (let index = 0; index < bufferTargets.length; index++) call('bindBuffer', gl[bufferTargets[index]], state.buffers[index]);
  for (let index = 0; index < state.units.length; index++) {
    const selected = call('activeTexture', gl.TEXTURE0 + index);
    if (selected) for (let targetIndex = 0; targetIndex < textureTargets.length; targetIndex++) call('bindTexture', gl[textureTargets[targetIndex]], state.units[index].textures[targetIndex]);
    call('bindSampler', index, state.units[index].sampler);
  }
  call('activeTexture', state.ACTIVE_TEXTURE);
  for (let index = 0; index < state.attributes.length; index++) call(state.attributes[index].method, index, state.attributes[index].value);
  if (restoreElementBuffers) {
    if (call('bindVertexArray', null)) call('bindBuffer', gl.ELEMENT_ARRAY_BUFFER, state.elementBuffers.defaultBuffer);
    if (state.VERTEX_ARRAY_BINDING !== null && call('bindVertexArray', state.VERTEX_ARRAY_BINDING)) {
      call('bindBuffer', gl.ELEMENT_ARRAY_BUFFER, state.elementBuffers.entry);
    }
  } else call('bindVertexArray', state.VERTEX_ARRAY_BINDING);
  call('bindBuffer', gl.ARRAY_BUFFER, state.ARRAY_BUFFER_BINDING);
  for (const [method, ...args] of rasterOperations(gl, state)) call(method, ...args);
  for (let index = 0; index < pixelParameters.length; index++) call('pixelStorei', gl[pixelParameters[index]], state.pixels[index]);
  attempt(() => {
    const actual = color('drawingBufferColorSpace');
    if (actual.present !== state.drawingColor.present || actual.value !== state.drawingColor.value) fail();
  });
  attempt(() => {
    const actual = color('unpackColorSpace');
    if (actual.present !== state.unpackColor.present) fail();
    if (actual.present && actual.value !== state.unpackColor.value) {
      if (!Reflect.set(gl, 'unpackColorSpace', state.unpackColor.value, gl)) fail();
    }
  });
  call('useProgram', state.CURRENT_PROGRAM);
  return !failed;
}

/** Complete raw-state inventory for terrain point sampling. */
export function createTerrainPointGlEnvelope(gl, options) {
  const epoch = ownField(options, 'epoch'), isCurrent = ownField(options, 'isCurrent');
  if (!positiveInteger(epoch) || typeof isCurrent !== 'function' ||
      typeof gl?.isContextLost !== 'function' || typeof gl.getIndexedParameter !== 'function' ||
      typeof gl.bindVertexArray !== 'function' || typeof gl.getQuery !== 'function') fail();
  const guard = createContextGuard(gl, false);
  const { liveContext, invoke } = guard;
  const color = createGlColorReader(gl, liveContext);
  let disposed = false, active, limits;
  const local = token => !disposed && !guard.lost && active === token;
  const current = token => {
    if (!local(token)) return false;
    const admitted = isCurrent();
    return local(token) && Boolean(admitted) && liveContext();
  };
  const check = token => { if (!current(token)) fail(); };
  return Object.freeze({
    run(work) {
      if (disposed || guard.lost || active || typeof work !== 'function') fail();
      const token = {}; active = token;
      let state, result, failed = false;
      try {
        if (!liveContext()) fail();
        check(token); assertPreflightClear(gl, invoke); check(token);
        limits ??= readCompleteLimits(gl, invoke);
        state = captureCompleteState(gl, liveContext, invoke, limits, color, true);
        check(token);
        validateLegalBuffers(gl, state, limits);
        applyUploadBaseline(gl, invoke, state, true);
        check(token);
        result = work();
        rejectThenable(result);
        check(token);
      } catch { failed = true; }
      finally {
        try { if (state && !restoreCompleteState(gl, liveContext, state, color, true)) failed = true; }
        catch { failed = true; }
        active = undefined;
      }
      if (failed) fail();
      return result;
    },
    dispose() { disposed = true; }
  });
}

/** Complete raw-state inventory with target admission for optional Three.js companion verification. */
function createThreeModelGlEnvelope(gl, options) {
  const epoch = ownField(options, 'epoch'), isCurrent = ownField(options, 'isCurrent');
  const targetMetadata = ownField(options, 'targetMetadata');
  if (!positiveInteger(epoch) || typeof isCurrent !== 'function' || typeof targetMetadata !== 'function' ||
      typeof gl?.isContextLost !== 'function' || typeof gl.getIndexedParameter !== 'function' ||
      typeof gl.bindVertexArray !== 'function' || typeof gl.getQuery !== 'function') fail();
  const guard = createContextGuard(gl, false);
  const { liveContext, invoke } = guard;
  const color = createGlColorReader(gl, liveContext);
  let disposed = false, active, limits;
  const local = token => !disposed && !guard.lost && active === token;
  function current(token) {
    if (!local(token)) return false;
    const admitted = isCurrent();
    return local(token) && Boolean(admitted) && liveContext();
  }
  function check(token) { if (!current(token)) fail(); }
  function target(token, state, operation) {
    const supplied = targetMetadata();
    check(token);
    const draw = ownField(supplied, 'draw'), width = ownField(supplied, 'width'), height = ownField(supplied, 'height');
    const outputPolicy = ownField(supplied, 'outputPolicy');
    if (draw !== state.DRAW_FRAMEBUFFER_BINDING || !positiveInteger(width) || !positiveInteger(height) ||
        (outputPolicy !== 'default-srgb' && outputPolicy !== 'unsupported')) fail();
    if (outputPolicy === 'default-srgb' && (draw !== null || !state.drawingColor.present || state.drawingColor.value !== 'srgb')) fail();
    if (operation === 'frame' && outputPolicy !== 'default-srgb') fail();
    validateLegalBuffers(gl, state, limits);
    const viewport = copyTuple(state.VIEWPORT, 4), scissor = copyTuple(state.SCISSOR_BOX, 4), depthRange = copyTuple(state.DEPTH_RANGE, 2);
    if (![...viewport, ...scissor].every(Number.isSafeInteger) || viewport[2] < 0 || viewport[3] < 0 || scissor[2] < 0 || scissor[3] < 0 ||
        depthRange.some(value => value < 0 || value > 1)) fail();
    if (invoke('getParameter', gl.DRAW_FRAMEBUFFER_BINDING) !== draw) fail();
    check(token);
    return Object.freeze({ draw, read: state.READ_FRAMEBUFFER_BINDING, width, height, viewport, scissor,
      scissorTest: state.enabled[capabilities.indexOf('SCISSOR_TEST')],
      drawBuffers: Object.freeze(draw === null ? [state.drawBuffers[0]] : [...state.drawBuffers]),
      readBuffer: state.READ_BUFFER, depthRange, depthFunc: state.DEPTH_FUNC, outputPolicy });
  }
  return Object.freeze({
    run(operation, work) {
      if (disposed || guard.lost || active || !['construct', 'frame', 'dispose'].includes(operation) || typeof work !== 'function') fail();
      const token = {}; active = token;
      let state, result, failed = false;
      try {
        if (!liveContext()) fail();
        check(token); assertPreflightClear(gl, invoke); check(token);
        limits ??= readCompleteLimits(gl, invoke);
        state = captureCompleteState(gl, liveContext, invoke, limits, color, false);
        check(token);
        const paintTarget = target(token, state, operation);
        applyUploadBaseline(gl, invoke, state, false);
        check(token);
        const entry = Object.freeze({ epoch, target: paintTarget, isCurrent() {
          try { return current(token); } catch { return false; }
        } });
        result = work(entry);
        rejectThenable(result);
        check(token);
      } catch { failed = true; }
      finally {
        try { if (state && !restoreCompleteState(gl, liveContext, state, color, false)) failed = true; }
        catch { failed = true; }
        active = undefined;
      }
      if (failed) fail();
      return result;
    },
    dispose() { disposed = true; }
  });
}

/** Dispatches to the profile-specific GL state envelope; kept tree-shakeable for production scene bundles. */
export function createSceneGlEnvelope(gl, options) {
  if (options?.profile === 'three-model') return createThreeModelGlEnvelope(gl, options);
  if (options?.profile === 'terrain-point') return createTerrainPointGlEnvelope(gl, options);
  if (options?.profile === 'terrain-readback') return createTerrainReadbackGlEnvelope(gl, options);
  if (options?.profile === 'point') return createPointGlEnvelope(gl, options);
  fail();
}
