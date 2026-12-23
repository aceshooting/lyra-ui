/**
 * `#version 300 es` instanced WebGL2 shaders for raw zero-dependency graph rendering.
 * - Instanced SDF node program: circles, area-matched squares, diamonds, AA, selection/focus rings.
 * - Instanced edge ribbon program: fetches live endpoints from `NodeDataTexture` via `texelFetch`,
 *   supports straight + quadratic curved ribbons, dashes, dangling stubs, and directed arrowheads.
 */

const COMMON_UNPACK_GLSL = `
vec4 fetchTexel(sampler2D tex, int index, int sub) {
  int col = (index & 1023) * 2 + sub;
  int row = index >> 10;
  return texelFetch(tex, ivec2(col, row), 0);
}
vec3 unpackRgb24(float packed) {
  int v = int(packed + 0.5);
  return vec3(float((v >> 16) & 255), float((v >> 8) & 255), float(v & 255)) / 255.0;
}
vec3 encodePickId(int id) {
  return vec3(float((id >> 16) & 255), float((id >> 8) & 255), float(id & 255)) / 255.0;
}
`;

export const NODE_VERTEX_SHADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

layout(location = 0) in vec2 aCorner;

uniform sampler2D uNodeTex;
uniform mat4 uViewProj;
uniform vec2 uViewport;
uniform float uFocalLength;
uniform float uDpr;
uniform int uSizeMode;
uniform int uPickMode;
uniform int uForcedColors;
uniform vec4 uForeground;
uniform vec4 uAccent;
uniform vec4 uFocus;
uniform float uDimmedOpacity;

out vec2 vUv;
out vec4 vColor;
out vec4 vRingColor;
out float vShape;
out float vExpandable;
out float vHasRing;
out vec3 vPickColor;

${COMMON_UNPACK_GLSL}

void main() {
  int id = gl_InstanceID;
  vec4 t0 = fetchTexel(uNodeTex, id, 0);
  vec4 t1 = fetchTexel(uNodeTex, id, 1);
  vec3 worldPos = t0.xyz;
  float radius = max(t0.w, 0.0);
  int shapeBits = int(t1.z + 0.5);
  int shape = shapeBits & 3;
  int expandable = (shapeBits >> 3) & 1;
  int state = int(t1.w + 0.5);

  vec4 clip = uViewProj * vec4(worldPos, 1.0);
  if (clip.w <= 0.0 || radius <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  float screenRadiusPx = uSizeMode == 1
    ? (radius * uViewport.y * 0.5 * uFocalLength) / clip.w
    : radius;
  if (uPickMode == 1) {
    screenRadiusPx = max(screenRadiusPx + 2.0, 12.0);
  }
  float padFactor = uPickMode == 1 ? 1.0 : 1.35;
  float quadPx = max(screenRadiusPx, 1.0) * padFactor;
  vec2 ndcOffset = (aCorner * quadPx * 2.0) / max(uViewport, vec2(1.0));
  gl_Position = vec4(clip.xy + ndcOffset * clip.w, clip.z, clip.w);

  vUv = aCorner * padFactor;
  vShape = float(shape);
  vExpandable = float(expandable);
  vPickColor = encodePickId(id + 1);

  bool selected = (state & 1) != 0;
  bool dimmed = (state & 2) != 0;
  bool hovered = (state & 4) != 0;
  bool focused = (state & 8) != 0;

  vec3 baseRgb = uForcedColors == 1 ? uForeground.rgb : unpackRgb24(t1.x);
  float alpha = t1.y;
  if (dimmed && !selected && !hovered && !focused && uForcedColors == 0) {
    alpha *= uDimmedOpacity;
  }
  vColor = vec4(baseRgb, alpha);
  vHasRing = (selected || hovered || focused) ? 1.0 : 0.0;
  vRingColor = focused ? uFocus : uAccent;
}
`;

export const NODE_FRAGMENT_SHADER = `#version 300 es
precision highp float;
precision highp int;

uniform int uPickMode;

in vec2 vUv;
in vec4 vColor;
in vec4 vRingColor;
in float vShape;
in float vExpandable;
in float vHasRing;
in vec3 vPickColor;

out vec4 fragColor;

float nodeSdf(vec2 p, float shape) {
  if (shape < 0.5) {
    return length(p) - 1.0;
  }
  if (shape < 1.5) {
    vec2 q = abs(p) - vec2(0.8862269);
    return max(q.x, q.y);
  }
  return (abs(p.x) + abs(p.y)) * 0.70710678 - 0.8862269;
}

void main() {
  float d = nodeSdf(vUv, vShape);
  if (uPickMode == 1) {
    if (d > 0.0) discard;
    fragColor = vec4(vPickColor, 1.0);
    return;
  }
  float aa = max(fwidth(d), 0.02);
  float fillMask = 1.0 - smoothstep(-aa, aa, d);
  float ringMask = 0.0;
  if (vHasRing > 0.5) {
    float ringDist = abs(d - 0.14) - 0.11;
    ringMask = 1.0 - smoothstep(-aa, aa, ringDist);
  }
  float totalAlpha = max(fillMask * vColor.a, ringMask * vRingColor.a);
  if (totalAlpha <= 0.002) discard;

  vec3 rgb = mix(vColor.rgb, vRingColor.rgb, clamp(ringMask, 0.0, 1.0));
  if (vExpandable > 0.5 && fillMask > 0.5) {
    vec2 badge = vUv - vec2(0.62, 0.62);
    float bd = length(badge) - 0.24;
    if (bd < 0.0) {
      float crossMask = (abs(badge.x) < 0.05 && abs(badge.y) < 0.13) || (abs(badge.y) < 0.05 && abs(badge.x) < 0.13) ? 1.0 : 0.0;
      rgb = mix(vec3(1.0), vec3(0.12), crossMask);
      totalAlpha = 1.0;
    }
  }
  fragColor = vec4(rgb, totalAlpha);
}
`;

export const EDGE_VERTEX_SHADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

layout(location = 0) in vec2 aRib;

uniform sampler2D uNodeTex;
uniform sampler2D uEdgeTex;
uniform mat4 uViewProj;
uniform vec2 uViewport;
uniform float uFocalLength;
uniform int uSizeMode;
uniform int uNodeCount;
uniform int uPickMode;
uniform int uForcedColors;
uniform vec4 uForeground;
uniform vec4 uAccent;
uniform float uDimmedOpacity;

out float vAlongPx;
out float vEdgeLenPx;
out float vCross;
out vec2 vDash;
out float vDirected;
out float vArrowLenPx;
out float vHalfWidthPx;
out vec4 vColor;
out vec3 vPickColor;

${COMMON_UNPACK_GLSL}

vec3 curveControl(vec3 a, vec3 b, float curvature) {
  vec3 diff = b - a;
  float len = length(diff);
  if (len <= 1e-5) return a;
  vec3 dir = diff / len;
  vec3 refAxis = abs(dir.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 normal = normalize(cross(dir, refAxis));
  return (a + b) * 0.5 + normal * (len * curvature * 0.5);
}

void main() {
  int id = gl_InstanceID;
  vec4 e0 = fetchTexel(uEdgeTex, id, 0);
  vec4 e1 = fetchTexel(uEdgeTex, id, 1);

  float widthPx = e0.z;
  int flags = int(e0.w + 0.5);
  bool directed = (flags & 1) != 0;
  bool dangling = (flags & 2) != 0;
  float dashOn = float((flags >> 2) & 255);
  float dashOff = float((flags >> 10) & 255);

  if (widthPx <= 0.0 || (uPickMode == 1 && dangling)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  int srcIdx = int(e0.x + 0.5);
  int tgtIdx = int(e0.y + 0.5);
  vec4 nSrc = fetchTexel(uNodeTex, srcIdx, 0);
  vec4 nTgt = fetchTexel(uNodeTex, tgtIdx, 0);

  vec3 a = nSrc.xyz;
  vec3 b = dangling ? (a + vec3(14.0, 14.0, 0.0)) : nTgt.xyz;
  float curvature = (dangling || srcIdx == tgtIdx) ? 0.0 : e1.z;

  float t = aRib.x;
  float side = aRib.y;
  vec3 worldPos;
  vec3 worldNext;
  if (abs(curvature) > 1e-4) {
    vec3 ctrl = curveControl(a, b, curvature);
    float omt = 1.0 - t;
    worldPos = omt * omt * a + 2.0 * omt * t * ctrl + t * t * b;
    float t2 = clamp(t + (t < 0.99 ? 0.01 : -0.01), 0.0, 1.0);
    float omt2 = 1.0 - t2;
    vec3 samplePos = omt2 * omt2 * a + 2.0 * omt2 * t2 * ctrl + t2 * t2 * b;
    worldNext = t < 0.99 ? samplePos : (worldPos + (worldPos - samplePos));
  } else {
    worldPos = mix(a, b, t);
    worldNext = t < 0.99 ? b : (b + (b - a));
  }

  vec4 clipA = uViewProj * vec4(a, 1.0);
  vec4 clipB = uViewProj * vec4(b, 1.0);
  vec4 clipP = uViewProj * vec4(worldPos, 1.0);
  vec4 clipN = uViewProj * vec4(worldNext, 1.0);
  if (clipP.w <= 0.0 || clipA.w <= 0.0 || clipB.w <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  vec2 screenA = (clipA.xy / clipA.w) * uViewport * 0.5;
  vec2 screenB = (clipB.xy / clipB.w) * uViewport * 0.5;
  vec2 screenP = (clipP.xy / clipP.w) * uViewport * 0.5;
  vec2 screenN = (clipN.xy / clipN.w) * uViewport * 0.5;

  vec2 tangent = screenN - screenP;
  float tanLen = length(tangent);
  if (tanLen <= 1e-4) {
    tangent = screenB - screenA;
    tanLen = length(tangent);
  }
  if (tanLen <= 1e-4) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec2 dir = tangent / tanLen;
  vec2 perp = vec2(-dir.y, dir.x);

  float edgeLenPx = max(length(screenB - screenA), 1.0);
  float tgtRadiusPx = uSizeMode == 1
    ? (max(nTgt.w, 0.0) * uViewport.y * 0.5 * uFocalLength) / clipB.w
    : max(nTgt.w, 0.0);
  float effectiveLenPx = directed && !dangling ? max(edgeLenPx - tgtRadiusPx, 1.0) : edgeLenPx;

  int state = int(e1.w + 0.5);
  bool selected = (state & 1) != 0;
  bool dimmed = (state & 2) != 0;
  bool hovered = (state & 4) != 0;

  float strokePx = selected ? max(widthPx, 3.0) : widthPx;
  float arrowLenPx = directed && !dangling ? max(7.0, strokePx * 3.0) : 0.0;
  float halfWidthPx = uPickMode == 1
    ? max(strokePx * 0.5 + 3.0, 12.0)
    : max(strokePx * 0.5, directed && !dangling ? arrowLenPx * 0.45 : 0.75);

  vec2 ndcOffset = (perp * side * halfWidthPx * 2.0) / max(uViewport, vec2(1.0));
  gl_Position = vec4(clipP.xy + ndcOffset * clipP.w, clipP.z + 0.0002 * clipP.w, clipP.w);

  vAlongPx = t * edgeLenPx;
  vEdgeLenPx = effectiveLenPx;
  vCross = side * halfWidthPx;
  vHalfWidthPx = max(strokePx * 0.5, 0.5);
  vArrowLenPx = arrowLenPx;
  vDirected = (directed && !dangling) ? 1.0 : 0.0;
  vDash = dangling ? vec2(4.0, 3.0) : vec2(dashOn, dashOff);
  vPickColor = encodePickId(uNodeCount + id + 1);

  vec3 rgb = (selected || hovered) ? uAccent.rgb : (uForcedColors == 1 ? uForeground.rgb : unpackRgb24(e1.x));
  float alpha = e1.y;
  if (dimmed && !selected && !hovered && uForcedColors == 0) {
    alpha *= uDimmedOpacity;
  }
  vColor = vec4(rgb, alpha);
}
`;

export const EDGE_FRAGMENT_SHADER = `#version 300 es
precision highp float;
precision highp int;

uniform int uPickMode;

in float vAlongPx;
in float vEdgeLenPx;
in float vCross;
in vec2 vDash;
in float vDirected;
in float vArrowLenPx;
in float vHalfWidthPx;
in vec4 vColor;
in vec3 vPickColor;

out vec4 fragColor;

void main() {
  if (uPickMode == 1) {
    fragColor = vec4(vPickColor, 1.0);
    return;
  }
  if (vAlongPx > vEdgeLenPx) discard;
  float dist = abs(vCross);
  float limit = vHalfWidthPx;
  bool inArrow = vDirected > 0.5 && vAlongPx >= (vEdgeLenPx - vArrowLenPx);
  if (inArrow) {
    float frac = clamp((vEdgeLenPx - vAlongPx) / max(vArrowLenPx, 1.0), 0.0, 1.0);
    limit = max(limit, frac * vArrowLenPx * 0.42);
  } else if (vDash.x > 0.0 && vDash.y > 0.0) {
    float period = vDash.x + vDash.y;
    if (mod(vAlongPx, period) > vDash.x) discard;
  }
  float aa = max(fwidth(dist), 0.6);
  float alpha = (1.0 - smoothstep(limit - aa, limit + aa, dist)) * vColor.a;
  if (alpha <= 0.002) discard;
  fragColor = vec4(vColor.rgb, alpha);
}
`;

export interface CompiledGl2Program {
  readonly program: WebGLProgram;
  uniform(name: string): WebGLUniformLocation | null;
  dispose(gl: WebGL2RenderingContext | null): void;
}

export function compileGl2Program(
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string,
): CompiledGl2Program {
  const compile = (type: number, source: string): WebGLShader => {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Unable to allocate WebGL2 shader');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader) ?? 'Shader compilation failed';
      gl.deleteShader(shader);
      throw new Error(log);
    }
    return shader;
  };
  const vert = compile(gl.VERTEX_SHADER, vertexSource);
  let frag: WebGLShader | null = null;
  let program: WebGLProgram | null = null;
  try {
    frag = compile(gl.FRAGMENT_SHADER, fragmentSource);
    program = gl.createProgram();
    if (!program) throw new Error('Unable to allocate WebGL2 program');
    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program) ?? 'Program link failed';
      throw new Error(log);
    }
  } catch (error) {
    if (program) gl.deleteProgram(program);
    gl.deleteShader(vert);
    if (frag) gl.deleteShader(frag);
    throw error;
  }
  gl.deleteShader(vert);
  gl.deleteShader(frag);

  const uniforms = new Map<string, WebGLUniformLocation | null>();
  const compiled = program;
  return {
    program: compiled,
    uniform(name: string): WebGLUniformLocation | null {
      if (uniforms.has(name)) return uniforms.get(name)!;
      const location = gl.getUniformLocation(compiled, name);
      uniforms.set(name, location);
      return location;
    },
    dispose(context: WebGL2RenderingContext | null): void {
      uniforms.clear();
      if (context && !context.isContextLost()) context.deleteProgram(compiled);
    },
  };
}
