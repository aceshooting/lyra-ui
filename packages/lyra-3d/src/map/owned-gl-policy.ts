import { inspectTypedArray, viewTypedArray } from '../core/typed-arrays.js';

export const refuse = (): never => { throw new Error('Borrowed graphics capability unavailable'); };

export const integer = (value: unknown, maximum = Number.MAX_SAFE_INTEGER): number => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > maximum) return refuse();
  return value;
};
export const selectionSnapshot = (value: unknown): number[] => {
  if (!Array.isArray(value) || value.length > 32) return refuse();
  return Array.from({ length: value.length }, (_, index) => {
    const field = Object.getOwnPropertyDescriptor(value, String(index));
    if (!field || !Object.hasOwn(field, 'value')) return refuse();
    return integer(field.value);
  });
};
export const glName = (value: unknown): string => {
  if (typeof value !== 'string' || value.length === 0 || value.length > 16384 || value.includes('\0')) return refuse();
  return value;
};
export const typed = (value: unknown, tags: readonly ('Float32Array' | 'Uint32Array' | 'Int32Array')[]) => {
  const checked = inspectTypedArray(value, tags);
  if (!checked) return refuse();
  return { bytes: checked.byteLength, length: checked.length, values: viewTypedArray(checked) };
};

export function contextSnapshot(method: string, value: unknown) {
  const result = value as Record<string, unknown> | null;
  if (!result) return refuse();
  const copy: Record<string, number | boolean> = {};
  const fields = method === 'getContextAttributes' ? ['alpha', 'depth', 'stencil', 'antialias', 'premultipliedAlpha', 'preserveDrawingBuffer', 'failIfMajorPerformanceCaveat', 'desynchronized'] : ['precision', 'rangeMin', 'rangeMax'];
  for (const key of fields) {
    const field = result[key];
    if (field === undefined) continue;
    if (typeof field !== 'boolean' && (typeof field !== 'number' || !Number.isFinite(field))) return refuse();
    copy[key] = field;
  }
  return Object.freeze(copy);
}

const drawMethods = new Set(`
  createBuffer deleteBuffer bindBuffer bufferData bufferSubData getBufferParameter createVertexArray
  deleteVertexArray bindVertexArray enableVertexAttribArray disableVertexAttribArray vertexAttribPointer
  vertexAttribDivisor createShader deleteShader shaderSource compileShader getShaderParameter getShaderInfoLog
  createProgram deleteProgram attachShader linkProgram getProgramParameter getProgramInfoLog useProgram
  getActiveUniform getUniformLocation getActiveAttrib getAttribLocation bindAttribLocation uniform1f uniform2f
  uniform3f uniform4f uniform1fv uniform2fv uniform3fv uniform4fv uniform1i uniform1iv uniformMatrix3fv
  uniformMatrix4fv drawElements
`.trim().split(/\s+/));
const deletes = {
  deleteTexture: 'texture', deleteFramebuffer: 'framebuffer', deleteBuffer: 'buffer', deleteProgram: 'program',
  deleteShader: 'shader', deleteVertexArray: 'vao', deleteRenderbuffer: 'renderbuffer', deleteSampler: 'sampler'
} as const;
const nullBinds = new Set(['bindBuffer', 'bindFramebuffer', 'bindRenderbuffer', 'bindSampler', 'bindTexture', 'bindVertexArray', 'useProgram']);
// Exact argument counts; the capability never forwards missing or surplus arguments.
const scalar = new Map(Object.entries({
  enable: 1, disable: 1, blendEquation: 1, blendFunc: 2, blendFuncSeparate: 4, blendColor: 4,
  colorMask: 4, clearColor: 4, depthMask: 1, depthFunc: 1, clearDepth: 1,
  stencilMask: 1, stencilFunc: 3, stencilOp: 3, clearStencil: 1, cullFace: 1, frontFace: 1, polygonOffset: 2,
  lineWidth: 1, scissor: 4, viewport: 4, pixelStorei: 2, drawBuffers: 1, readBuffer: 1, depthRange: 2
}));
export const reads = Object.freeze(`
  VERSION MAX_COMBINED_TEXTURE_IMAGE_UNITS MAX_TEXTURE_IMAGE_UNITS MAX_VERTEX_TEXTURE_IMAGE_UNITS
  MAX_TEXTURE_SIZE MAX_CUBE_MAP_TEXTURE_SIZE MAX_VERTEX_ATTRIBS MAX_VERTEX_UNIFORM_VECTORS MAX_VARYING_VECTORS
  MAX_FRAGMENT_UNIFORM_VECTORS MAX_SAMPLES SAMPLES MAX_UNIFORM_BUFFER_BINDINGS SCISSOR_BOX VIEWPORT
`.trim().split(/\s+/));

const baseConstants = `
  TEXTURE0 TEXTURE_2D TEXTURE_CUBE_MAP TEXTURE_CUBE_MAP_POSITIVE_X TEXTURE_CUBE_MAP_NEGATIVE_X
  TEXTURE_CUBE_MAP_POSITIVE_Y TEXTURE_CUBE_MAP_NEGATIVE_Y TEXTURE_CUBE_MAP_POSITIVE_Z
  TEXTURE_CUBE_MAP_NEGATIVE_Z TEXTURE_2D_ARRAY TEXTURE_3D RGBA UNSIGNED_BYTE TEXTURE_MIN_FILTER
  TEXTURE_MAG_FILTER NEAREST FRAMEBUFFER DRAW_FRAMEBUFFER READ_FRAMEBUFFER BACK VERTEX_SHADER FRAGMENT_SHADER
  HIGH_FLOAT MEDIUM_FLOAT DEPTH_TEST CULL_FACE BLEND POLYGON_OFFSET_FILL SCISSOR_TEST STENCIL_TEST
  SAMPLE_ALPHA_TO_COVERAGE LEQUAL LESS CCW FUNC_ADD ONE ZERO ALWAYS KEEP PACK_ALIGNMENT UNPACK_ALIGNMENT
  UNPACK_FLIP_Y_WEBGL UNPACK_PREMULTIPLY_ALPHA_WEBGL UNPACK_COLORSPACE_CONVERSION_WEBGL BROWSER_DEFAULT_WEBGL
  PACK_ROW_LENGTH PACK_SKIP_PIXELS PACK_SKIP_ROWS UNPACK_ROW_LENGTH UNPACK_IMAGE_HEIGHT UNPACK_SKIP_PIXELS
  UNPACK_SKIP_ROWS UNPACK_SKIP_IMAGES FUNC_SUBTRACT FUNC_REVERSE_SUBTRACT MIN MAX SRC_COLOR ONE_MINUS_SRC_COLOR
  SRC_ALPHA ONE_MINUS_SRC_ALPHA DST_ALPHA ONE_MINUS_DST_ALPHA DST_COLOR ONE_MINUS_DST_COLOR SRC_ALPHA_SATURATE
  CONSTANT_COLOR ONE_MINUS_CONSTANT_COLOR CONSTANT_ALPHA ONE_MINUS_CONSTANT_ALPHA REPEAT CLAMP_TO_EDGE
  MIRRORED_REPEAT LINEAR NEAREST_MIPMAP_NEAREST LINEAR_MIPMAP_NEAREST NEAREST_MIPMAP_LINEAR LINEAR_MIPMAP_LINEAR
  NEVER EQUAL GREATER NOTEQUAL GEQUAL
`.trim().split(/\s+/);
const drawConstants = `
  ARRAY_BUFFER ELEMENT_ARRAY_BUFFER STATIC_DRAW BUFFER_SIZE FLOAT UNSIGNED_INT UNSIGNED_SHORT TRIANGLES LINES
  COMPILE_STATUS LINK_STATUS ACTIVE_UNIFORMS ACTIVE_ATTRIBUTES FLOAT_VEC2 FLOAT_VEC3 FLOAT_VEC4 FLOAT_MAT2
  FLOAT_MAT3 FLOAT_MAT4 INT BOOL CW COLOR_ATTACHMENT0
`.trim().split(/\s+/);

export function deleteKind(method: string) {
  return Object.hasOwn(deletes, method) ? deletes[method as keyof typeof deletes] : undefined;
}

export function acceptsNullBinding(method: string, args: unknown[]): boolean {
  return nullBinds.has(method) && args[method === 'useProgram' || method === 'bindVertexArray' ? 0 : 1] === null;
}

export function isDrawMethod(method: string): boolean {
  return drawMethods.has(method);
}

/** The policy reads native constants. The context owns all method calls and handle state. */
export function createGlPolicy(raw: Record<string, unknown>, modelDraw: boolean) {
  const constants = new Set([...reads, ...baseConstants]);
  const allowed = new Set([
    ...Object.keys(deletes), ...scalar.keys(), ...nullBinds,
    'createTexture', 'createFramebuffer', 'getParameter', 'getContextAttributes', 'getShaderPrecisionFormat', 'isContextLost',
    'getExtension', 'getSupportedExtensions', 'texParameteri', 'texImage2D', 'texImage3D', 'activeTexture'
  ]);
  if (modelDraw) {
    for (const method of drawMethods) allowed.add(method);
    for (const name of drawConstants) constants.add(name);
  }
  const enumIs = (value: unknown, names: readonly string[]) => names.some(name => typeof raw[name] === 'number' && raw[name] === value);

  function checkScalar(method: string, args: unknown[]) {
    if (args.length !== scalar.get(method)) return refuse();
    if (modelDraw && method === 'frontFace' && !enumIs(args[0], ['CW', 'CCW'])) return refuse();
    if ((method === 'enable' || method === 'disable') && !enumIs(args[0], ['BLEND', 'CULL_FACE', 'DEPTH_TEST', 'POLYGON_OFFSET_FILL', 'SCISSOR_TEST', 'STENCIL_TEST', 'SAMPLE_ALPHA_TO_COVERAGE'])) return refuse();
    if (method === 'pixelStorei') {
      const name = args[0], value = args[1];
      if (enumIs(name, ['PACK_ALIGNMENT', 'UNPACK_ALIGNMENT'])) {
        if (![1, 2, 4, 8].includes(value as number)) return refuse();
      } else if (enumIs(name, ['UNPACK_FLIP_Y_WEBGL', 'UNPACK_PREMULTIPLY_ALPHA_WEBGL'])) { if (value !== false && value !== true && value !== 0 && value !== 1) return refuse(); }
      else if (enumIs(name, ['UNPACK_COLORSPACE_CONVERSION_WEBGL'])) { if (value !== 0 && !enumIs(value, ['BROWSER_DEFAULT_WEBGL'])) return refuse(); }
      else if (enumIs(name, ['PACK_ROW_LENGTH', 'PACK_SKIP_PIXELS', 'PACK_SKIP_ROWS', 'UNPACK_ROW_LENGTH', 'UNPACK_IMAGE_HEIGHT', 'UNPACK_SKIP_PIXELS', 'UNPACK_SKIP_ROWS', 'UNPACK_SKIP_IMAGES'])) integer(value);
      else return refuse();
    } else if (method !== 'drawBuffers' && method !== 'readBuffer' && method !== 'depthRange') {
      const flags = method === 'colorMask' || method === 'depthMask';
      if (!args.every(value => flags ? typeof value === 'boolean' : typeof value === 'number' && Number.isFinite(value))) return refuse();
    }
  }

  function uniformSnapshot(method: string, args: unknown[], location: { type: number; size: number }): unknown[] {
    const matrix = method === 'uniformMatrix3fv' ? 3 : method === 'uniformMatrix4fv' ? 4 : 0;
    const components = matrix ? matrix * matrix : Number(method[7]);
    const integerUniform = method === 'uniform1i' || method === 'uniform1iv';
    const typeNames = matrix ? [matrix === 3 ? 'FLOAT_MAT3' : 'FLOAT_MAT4'] : integerUniform ? ['INT', 'BOOL'] :
      [components === 1 ? 'FLOAT' : `FLOAT_VEC${components}`];
    if (!enumIs(location.type, typeNames)) return refuse();
    const vector = method.endsWith('v'), expected = components * (vector ? location.size : 1);
    const finiteUniform = (value: unknown): number => {
      if (typeof value !== 'number' || !Number.isFinite(value) || !integerUniform && !Number.isFinite(Math.fround(value)) || integerUniform &&
        (!Number.isInteger(value) || value < -2147483648 || value > 2147483647 || enumIs(location.type, ['BOOL']) && value !== 0 && value !== 1)) return refuse();
      return value;
    };
    if (vector) {
      if (args.length !== (matrix ? 3 : 2) || matrix && args[1] !== false) return refuse();
      const values = args[matrix ? 2 : 1];
      const snapshot = integerUniform ? new Int32Array(expected) : new Float32Array(expected);
      if (Array.isArray(values)) {
        if (values.length !== expected) return refuse();
        for (let index = 0; index < expected; index++) {
          const field = Object.getOwnPropertyDescriptor(values, String(index));
          if (!field || !Object.hasOwn(field, 'value')) return refuse(); snapshot[index] = finiteUniform(field.value);
        }
      } else {
        const view = typed(values, integerUniform ? ['Int32Array', 'Float32Array'] : ['Float32Array']);
        if (view.length !== expected) return refuse();
        for (let index = 0; index < view.length; index++) snapshot[index] = finiteUniform(view.values[index]);
      }
      return matrix ? [args[0], false, snapshot] : [args[0], snapshot];
    }
    if (location.size !== 1 || args.length !== components + 1) return refuse();
    for (let i = 1; i < args.length; i++) finiteUniform(args[i]);
    return args;
  }

  return { allowed, constants, enumIs, checkScalar, uniformSnapshot };
}
