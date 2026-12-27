/**
 * `#version 300 es` instanced WebGL2 shaders for raw zero-dependency graph rendering.
 * - Compile-time `#define PICKING_MODE` and `#define FORCED_COLORS` specialization eliminates
 *   per-fragment uniform branching and unused varyings.
 * - Flat uniform-location structs populated once at program link time eliminate per-frame string
 *   Map lookups and bind immutable texture unit / focal-length uniforms once.
 */

/** @internal Segments of a curved edge ribbon; even, because the shader can split the ribbon in the middle. */
export const EDGE_CURVE_SEGMENTS = 8;

const COMMON_UNPACK_GLSL = `
vec4 fetchTexel(sampler2D tex, int index, int sub) {
  int col = (index & 1023) * 2 + sub;
  int row = index >> 10;
  return texelFetch(tex, ivec2(col, row), 0);
}
#ifndef PICKING_MODE
vec3 unpackRgb24(float packed) {
  // An exact integer: adding 0.5 would round white up to 2^24, which is black.
  int v = int(packed);
  return vec3(float((v >> 16) & 255), float((v >> 8) & 255), float(v & 255)) / 255.0;
}
#else
vec3 encodePickId(int id) {
  return vec3(float((id >> 16) & 255), float((id >> 8) & 255), float(id & 255)) / 255.0;
}
#endif
`;

/** @internal Injects compile-time `#define <NAME> 1` directives directly after `#version 300 es`. */
export function specializeGl2Shader(source: string, defines: readonly string[]): string {
  if (defines.length === 0) return source;
  const header = defines.map((name) => `#define ${name} 1`).join('\n');
  return source.replace('#version 300 es\n', `#version 300 es\n${header}\n`);
}

/** @internal */
export const NODE_VERTEX_SHADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

layout(location = 1) in float aLocalId;

uniform sampler2D uNodeTex;
uniform mat4 uViewProj;
uniform vec2 uViewport;
uniform float uFocalLength;
uniform float uDpr;
uniform int uSizeMode;
uniform int uBatchSize;
uniform int uItemCount;

#ifndef PICKING_MODE
#ifdef FORCED_COLORS
uniform vec4 uForeground;
#endif
uniform vec4 uAccent;
uniform vec4 uFocus;
uniform float uDimmedOpacity;
uniform int uHoverIndex;
uniform int uFocusIndex;

flat out vec4 vColor;
flat out vec4 vRingColor;
flat out vec2 vInnerOuterR2;
flat out float vExpandable;
flat out float vHasRing;
flat out float vAa;
#else
uniform float uMinPickRadius;
flat out vec3 vPickColor;
#endif

flat out float vShape;
flat out float vPadFactor;

${COMMON_UNPACK_GLSL}

void main() {
  int id = gl_InstanceID * uBatchSize + int(aLocalId + 0.5);
  if (id >= uItemCount) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  vec4 t0 = fetchTexel(uNodeTex, id, 0);
  float radius = max(t0.w, 0.0);
  vec4 clip = uViewProj * vec4(t0.xyz, 1.0);
  if (clip.w <= 0.0 || radius <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }

  float screenRadiusPx = uSizeMode == 1
    ? (radius * uViewport.y * 0.5 * uFocalLength) / clip.w
    : radius;

  #ifdef PICKING_MODE
  screenRadiusPx = max(screenRadiusPx + 2.0, uMinPickRadius);
  float padFactor = 1.06;
  float quadPx = screenRadiusPx * padFactor;
  vec2 ndcScale = (quadPx * 2.0) / max(uViewport, vec2(1.0));
  if (abs(clip.x) > clip.w * (1.0 + ndcScale.x) || abs(clip.y) > clip.w * (1.0 + ndcScale.y)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  vec4 t1 = fetchTexel(uNodeTex, id, 1);
  int shape = int(t1.z + 0.5) & 3;
  gl_Position = clip;
  gl_PointSize = clamp(quadPx * 2.0 * uDpr, 1.0, 256.0);
  vPadFactor = padFactor;
  vShape = float(shape);
  vPickColor = encodePickId(id + 1);
  #else
  vec4 t1 = fetchTexel(uNodeTex, id, 1);
  int shapeBits = int(t1.z + 0.5);
  int shape = shapeBits & 3;
  int expandable = (shapeBits >> 3) & 1;
  int state = int(t1.w + 0.5);

  bool selected = (state & 1) != 0;
  bool dimmed = (state & 2) != 0;
  bool hovered = (state & 4) != 0 || id == uHoverIndex;
  bool focused = (state & 8) != 0 || id == uFocusIndex;
  bool hasRing = selected || hovered || focused;

  float padFactor = hasRing ? 1.35 : 1.06;
  float quadPx = max(screenRadiusPx, 1.0) * padFactor;
  vec2 ndcScale = (quadPx * 2.0) / max(uViewport, vec2(1.0));
  if (abs(clip.x) > clip.w * (1.0 + ndcScale.x) || abs(clip.y) > clip.w * (1.0 + ndcScale.y)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  gl_Position = clip;
  gl_PointSize = clamp(quadPx * 2.0 * uDpr, 1.0, 256.0);

  float aa = max(1.25 / max(screenRadiusPx, 1.0), 0.02);
  float innerR = max(1.0 - aa, 0.0);
  float outerR = 1.0 + aa;
  vPadFactor = padFactor;
  vShape = float(shape);
  vExpandable = float(expandable);
  vAa = aa;
  vInnerOuterR2 = vec2(innerR * innerR, outerR * outerR);

  #ifdef FORCED_COLORS
  vec3 baseRgb = uForeground.rgb;
  float alpha = t1.y;
  #else
  vec3 baseRgb = unpackRgb24(t1.x);
  float alpha = (dimmed && !hasRing) ? t1.y * uDimmedOpacity : t1.y;
  #endif
  vColor = vec4(baseRgb, alpha);
  vHasRing = hasRing ? 1.0 : 0.0;
  vRingColor = focused ? uFocus : uAccent;
  #endif
}
`;

/** @internal */
export const NODE_FRAGMENT_SHADER = `#version 300 es
precision highp float;
precision highp int;

flat in float vShape;
flat in float vPadFactor;

#ifdef PICKING_MODE
flat in vec3 vPickColor;
#else
flat in vec4 vColor;
flat in vec4 vRingColor;
flat in vec2 vInnerOuterR2;
flat in float vExpandable;
flat in float vHasRing;
flat in float vAa;
#endif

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
  vec2 uv = vec2(gl_PointCoord.x * 2.0 - 1.0, 1.0 - gl_PointCoord.y * 2.0) * vPadFactor;

  #ifdef PICKING_MODE
  if (vShape < 0.5) {
    if (dot(uv, uv) > 1.0) discard;
  } else if (nodeSdf(uv, vShape) > 0.0) {
    discard;
  }
  fragColor = vec4(vPickColor, 1.0);
  #else
  if (vShape < 0.5 && vHasRing < 0.5) {
    float r2 = dot(uv, uv);
    if (r2 > vInnerOuterR2.y) discard;
    float alpha = r2 < vInnerOuterR2.x
      ? vColor.a
      : (1.0 - smoothstep(vInnerOuterR2.x, vInnerOuterR2.y, r2)) * vColor.a;
    if (alpha <= 0.002) discard;
    vec3 rgb = vColor.rgb;
    if (vExpandable > 0.5 && r2 < 1.0) {
      vec2 badge = uv - vec2(0.62, 0.62);
      if (dot(badge, badge) < 0.0576) {
        float crossMask = (abs(badge.x) < 0.05 && abs(badge.y) < 0.13) || (abs(badge.y) < 0.05 && abs(badge.x) < 0.13) ? 1.0 : 0.0;
        rgb = mix(vec3(1.0), vec3(0.12), crossMask);
        alpha = 1.0;
      }
    }
    fragColor = vec4(rgb, alpha);
    return;
  }

  float d = nodeSdf(uv, vShape);
  float aa = vAa;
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
    vec2 badge = uv - vec2(0.62, 0.62);
    if (dot(badge, badge) < 0.0576) {
      float crossMask = (abs(badge.x) < 0.05 && abs(badge.y) < 0.13) || (abs(badge.y) < 0.05 && abs(badge.x) < 0.13) ? 1.0 : 0.0;
      rgb = mix(vec3(1.0), vec3(0.12), crossMask);
      totalAlpha = 1.0;
    }
  }
  fragColor = vec4(rgb, totalAlpha);
  #endif
}
`;

const EDGE_VERTEX_SHADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

layout(location = 0) in vec2 aRib;
layout(location = 1) in float aLocalId;

uniform sampler2D uNodeTex;
uniform sampler2D uEdgeTex;
uniform mat4 uViewProj;
uniform vec2 uViewport;
uniform float uFocalLength;
uniform int uSizeMode;
uniform int uNodeCount;
uniform int uBatchSize;
uniform int uItemCount;

#ifndef PICKING_MODE
#ifdef FORCED_COLORS
uniform vec4 uForeground;
#endif
uniform vec4 uAccent;
uniform float uDimmedOpacity;
uniform int uHoverIndex;

// Times w, so that the fragment shader gets lengths that are linear on the screen.
out float vAlongW;
out float vCrossW;
flat out float vEdgeLenPx;
flat out vec2 vDash;
flat out float vDirected;
flat out float vArrowLenPx;
flat out float vHalfWidthPx;
flat out vec4 vColor;
#else
flat out vec3 vPickColor;
#endif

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

vec4 curvePoint(vec4 a, vec4 c, vec4 b, float t) {
  return mix(mix(a, c, t), mix(c, b, t), t);
}

vec2 toScreen(vec4 clip) {
  return (clip.xy / clip.w) * uViewport * 0.5;
}

// Positive in front of a plane just behind the near plane, where w is still positive: a ribbon cut there
// is finite, and the hardware clips the short rest.
float nearSide(vec4 clip) {
  return clip.z + 1.5 * clip.w;
}

// Maps the ribbon parameter u to the parts of the curve in front of the camera, -1 when there are none.
// ga, gc and gb are the nearSide() values of the start, control and end points.
float frontParameter(float u, float ga, float gc, float gb, out vec2 range) {
  range = vec2(0.0, 1.0);
  if (ga >= 0.0 && gb >= 0.0 && gc >= 0.0) return u;
  float curve = ga - 2.0 * gc + gb;
  float slope = gc - ga;
  // Equal to slope * slope - curve * ga, whose two large halves cancel when ga or gb is far behind the camera.
  float disc = gc * gc - ga * gb;
  // An end exactly on the plane shows nothing by itself.
  bool bothHidden = ga <= 0.0 && gb <= 0.0;
  if (disc <= 0.0 || (bothHidden && gc <= 0.0)) return bothHidden ? -1.0 : u;
  float q = -(slope + (slope < 0.0 ? -sqrt(disc) : sqrt(disc)));
  float first = q == 0.0 ? 0.0 : ga / q;
  float second = curve == 0.0 ? -1.0 : q / curve;
  vec2 roots = clamp(vec2(min(first, second), max(first, second)), 0.0, 1.0);
  if (bothHidden) range = roots;
  else if (ga >= 0.0 && gb >= 0.0) {
    // The middle is behind the camera: the segment between the two parts lies behind the near plane.
    float column = floor(u * ${EDGE_CURVE_SEGMENTS}.0 + 0.5);
    return column < ${EDGE_CURVE_SEGMENTS / 2}.0
      ? roots.x * column / ${EDGE_CURVE_SEGMENTS / 2 - 1}.0
      : mix(roots.y, 1.0, (column - ${EDGE_CURVE_SEGMENTS / 2}.0) / ${EDGE_CURVE_SEGMENTS / 2}.0);
  } else {
    float cut = first >= 0.0 && first <= 1.0 ? first : clamp(second, 0.0, 1.0);
    if (ga < 0.0) range.x = cut; else range.y = cut;
  }
  return mix(range.x, range.y, u);
}

void main() {
  int id = gl_InstanceID * uBatchSize + int(aLocalId + 0.5);
  if (id >= uItemCount) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 e0 = fetchTexel(uEdgeTex, id, 0);
  float widthPx = e0.z;
  int flags = int(e0.w + 0.5);
  bool directed = (flags & 1) != 0;
  bool dangling = (flags & 2) != 0;

  #ifdef PICKING_MODE
  if (widthPx <= 0.0 || dangling) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  #else
  if (widthPx <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float dashOn = float((flags >> 2) & 255);
  float dashOff = float((flags >> 10) & 255);
  #endif

  vec4 e1 = fetchTexel(uEdgeTex, id, 1);
  int srcIdx = int(e0.x + 0.5);
  int tgtIdx = int(e0.y + 0.5);
  vec4 nSrc = fetchTexel(uNodeTex, srcIdx, 0);
  vec4 nTgt = fetchTexel(uNodeTex, tgtIdx, 0);

  vec3 a = nSrc.xyz;
  vec3 b = dangling ? (a + vec3(14.0, 14.0, 0.0)) : nTgt.xyz;
  float curvature = (dangling || srcIdx == tgtIdx) ? 0.0 : e1.z;

  float side = aRib.y;
  // A quadratic curve keeps its form in clip space, and so does a straight edge with its midpoint as control.
  vec4 clipA = uViewProj * vec4(a, 1.0);
  vec4 clipB = uViewProj * vec4(b, 1.0);
  vec4 clipC = abs(curvature) > 1e-4 ? uViewProj * vec4(curveControl(a, b, curvature), 1.0) : (clipA + clipB) * 0.5;
  if (
    (clipA.x < -clipA.w * 1.1 && clipB.x < -clipB.w * 1.1 && clipC.x < -clipC.w * 1.1) ||
    (clipA.x > clipA.w * 1.1 && clipB.x > clipB.w * 1.1 && clipC.x > clipC.w * 1.1) ||
    (clipA.y < -clipA.w * 1.1 && clipB.y < -clipB.w * 1.1 && clipC.y < -clipC.w * 1.1) ||
    (clipA.y > clipA.w * 1.1 && clipB.y > clipB.w * 1.1 && clipC.y > clipC.w * 1.1)
  ) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  // A cut curve is measured from the end closer to the camera plane: seen from an end far away, the cut
  // is so close to 1 that 32 bits round it to the other end, and nothing would be left to draw.
  float sideA = nearSide(clipA);
  float sideC = nearSide(clipC);
  float sideB = nearSide(clipB);
  bool turned = min(sideA, min(sideC, sideB)) < 0.0 && abs(sideA) > abs(sideB);
  vec4 from = turned ? clipB : clipA;
  vec4 to = turned ? clipA : clipB;
  float sideFrom = turned ? sideB : sideA;
  float sideTo = turned ? sideA : sideB;
  vec2 range;
  float t = frontParameter(turned ? 1.0 - aRib.x : aRib.x, sideFrom, sideC, sideTo, range);
  if (t < 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 clipP = curvePoint(from, clipC, to, t);
  vec4 clipD = mix(clipC - from, to - clipC, t) * (turned ? -1.0 : 1.0);
  vec4 clipStart = curvePoint(from, clipC, to, turned ? range.y : range.x);
  vec4 clipEnd = curvePoint(from, clipC, to, turned ? range.x : range.y);
  vec2 screenA = toScreen(clipStart);
  vec2 screenB = toScreen(clipEnd);
  // The derivative of xy / w, times a positive factor.
  vec2 tangent = (clipD.xy * clipP.w - clipP.xy * clipD.w) * uViewport / (clipP.w * clipP.w);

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

  #ifdef PICKING_MODE
  float halfWidthPx = max(widthPx * 0.5 + 2.0, 6.0);
  vec2 ndcOffset = (perp * side * halfWidthPx * 2.0) / max(uViewport, vec2(1.0));
  gl_Position = vec4(clipP.xy + ndcOffset * clipP.w, clipP.z + 0.0002 * clipP.w, clipP.w);
  vPickColor = encodePickId(uNodeCount + id + 1);
  #else
  int state = int(e1.w + 0.5);
  bool selected = (state & 1) != 0;
  bool dimmed = (state & 2) != 0;
  bool hovered = (state & 4) != 0 || (uNodeCount + id) == uHoverIndex;

  // Distances are measured on the screen, so perspective and the number of segments do not move them.
  float edgeLenPx = length(screenB - screenA);
  float alongPx = length(toScreen(clipP) - screenA);
  if (abs(curvature) > 1e-4) {
    edgeLenPx = alongPx = 0.0;
    vec2 last = screenA;
    vec2 unused;
    for (int column = 1; column <= ${EDGE_CURVE_SEGMENTS}; column++) {
      float u = float(column) / ${EDGE_CURVE_SEGMENTS}.0;
      vec2 next = toScreen(curvePoint(from, clipC, to, frontParameter(turned ? 1.0 - u : u, sideFrom, sideC, sideTo, unused)));
      edgeLenPx += length(next - last);
      if (u <= aRib.x + 1e-3) alongPx = edgeLenPx;
      last = next;
    }
  }
  edgeLenPx = max(edgeLenPx, 1.0);
  float tgtRadiusPx = uSizeMode == 1
    ? (max(nTgt.w, 0.0) * uViewport.y * 0.5 * uFocalLength) / clipB.w
    : max(nTgt.w, 0.0);
  bool arrow = directed && !dangling && (turned ? range.x == 0.0 : range.y == 1.0);
  float effectiveLenPx = arrow ? max(edgeLenPx - tgtRadiusPx, 1.0) : edgeLenPx;

  float strokePx = selected ? max(widthPx, 3.0) : widthPx;
  float arrowLenPx = arrow ? max(7.0, strokePx * 3.0) : 0.0;
  float halfWidthPx = max(strokePx * 0.5, arrow ? arrowLenPx * 0.45 : 0.75);

  vec2 ndcOffset = (perp * side * halfWidthPx * 2.0) / max(uViewport, vec2(1.0));
  gl_Position = vec4(clipP.xy + ndcOffset * clipP.w, clipP.z + 0.0002 * clipP.w, clipP.w);

  vAlongW = alongPx * clipP.w;
  vEdgeLenPx = effectiveLenPx;
  vCrossW = side * halfWidthPx * clipP.w;
  vHalfWidthPx = max(strokePx * 0.5, 0.5);
  vArrowLenPx = arrowLenPx;
  vDirected = arrow ? 1.0 : 0.0;
  vDash = dangling ? vec2(4.0, 3.0) : vec2(dashOn, dashOff);

  #ifdef FORCED_COLORS
  vec3 rgb = (selected || hovered) ? uAccent.rgb : uForeground.rgb;
  float alpha = e1.y;
  #else
  vec3 rgb = (selected || hovered) ? uAccent.rgb : unpackRgb24(e1.x);
  float alpha = (dimmed && !selected && !hovered) ? e1.y * uDimmedOpacity : e1.y;
  #endif
  vColor = vec4(rgb, alpha);
  #endif
}
`;

const EDGE_FRAGMENT_SHADER = `#version 300 es
precision highp float;
precision highp int;

#ifdef PICKING_MODE
flat in vec3 vPickColor;
out vec4 fragColor;

void main() {
  fragColor = vec4(vPickColor, 1.0);
}
#else
in float vAlongW;
in float vCrossW;
flat in float vEdgeLenPx;
flat in vec2 vDash;
flat in float vDirected;
flat in float vArrowLenPx;
flat in float vHalfWidthPx;
flat in vec4 vColor;

out vec4 fragColor;

void main() {
  float alongPx = vAlongW * gl_FragCoord.w;
  if (alongPx > vEdgeLenPx) discard;
  float dist = abs(vCrossW * gl_FragCoord.w);
  float limit = vHalfWidthPx;
  bool inArrow = vDirected > 0.5 && alongPx >= (vEdgeLenPx - vArrowLenPx);
  if (inArrow) {
    float frac = clamp((vEdgeLenPx - alongPx) / max(vArrowLenPx, 1.0), 0.0, 1.0);
    limit = max(limit, frac * vArrowLenPx * 0.42);
  } else if (vDash.x > 0.0 && vDash.y > 0.0) {
    float period = vDash.x + vDash.y;
    if (mod(alongPx, period) > vDash.x) discard;
  }
  float aa = 0.75;
  float alpha = (1.0 - smoothstep(limit - aa, limit + aa, dist)) * vColor.a;
  if (alpha <= 0.002) discard;
  fragColor = vec4(vColor.rgb, alpha);
}
#endif
`;

/** @internal Dedicated 1-varying `gl.LINES` vertex shader for straight, undirected, undashed, thin edges. */
export const EDGE_LINE_VERTEX_SHADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

layout(location = 0) in vec2 aRib;
layout(location = 1) in float aLocalId;

uniform sampler2D uNodeTex;
uniform sampler2D uEdgeTex;
uniform mat4 uViewProj;
uniform int uNodeCount;
#ifdef FORCED_COLORS
uniform vec4 uForeground;
#endif
uniform vec4 uAccent;
uniform float uDimmedOpacity;
uniform int uBatchSize;
uniform int uItemCount;
uniform int uHoverIndex;

flat out vec4 vColor;

${COMMON_UNPACK_GLSL}

void main() {
  int id = gl_InstanceID * uBatchSize + int(aLocalId + 0.5);
  if (id >= uItemCount) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 e0 = fetchTexel(uEdgeTex, id, 0);
  if (e0.z <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 nSrc = fetchTexel(uNodeTex, int(e0.x + 0.5), 0);
  vec4 nTgt = fetchTexel(uNodeTex, int(e0.y + 0.5), 0);
  vec4 clipA = uViewProj * vec4(nSrc.xyz, 1.0);
  vec4 clipB = uViewProj * vec4(nTgt.xyz, 1.0);
  float dA = clipA.z + clipA.w;
  float dB = clipB.z + clipB.w;
  if (dA < 0.0 && dB < 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  if (dA < 0.0) {
    clipA = mix(clipA, clipB, (-dA) / (dB - dA));
  } else if (dB < 0.0) {
    clipB = mix(clipB, clipA, (-dB) / (dA - dB));
  }
  if (clipA.w <= 0.0 || clipB.w <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 clipEnd = aRib.x < 0.5 ? clipA : clipB;
  gl_Position = vec4(clipEnd.xy, clipEnd.z + 0.0002 * clipEnd.w, clipEnd.w);
  vec4 e1 = fetchTexel(uEdgeTex, id, 1);
  int state = int(e1.w + 0.5);
  bool selected = (state & 1) != 0;
  bool dimmed = (state & 2) != 0;
  bool hovered = (state & 4) != 0 || (uNodeCount + id) == uHoverIndex;
  #ifdef FORCED_COLORS
  vec3 rgb = (selected || hovered) ? uAccent.rgb : uForeground.rgb;
  float alpha = e1.y;
  #else
  vec3 rgb = (selected || hovered) ? uAccent.rgb : unpackRgb24(e1.x);
  float alpha = (dimmed && !selected && !hovered) ? e1.y * uDimmedOpacity : e1.y;
  #endif
  vColor = vec4(rgb, alpha);
}
`;

/** @internal */
export const EDGE_LINE_FRAGMENT_SHADER = `#version 300 es
precision highp float;

flat in vec4 vColor;
out vec4 fragColor;

void main() {
  fragColor = vColor;
}
`;

export interface Gl2NodeUniforms {
  readonly uViewProj: WebGLUniformLocation | null;
  readonly uViewport: WebGLUniformLocation | null;
  readonly uDpr: WebGLUniformLocation | null;
  readonly uSizeMode: WebGLUniformLocation | null;
  readonly uForeground: WebGLUniformLocation | null;
  readonly uAccent: WebGLUniformLocation | null;
  readonly uFocus: WebGLUniformLocation | null;
  readonly uDimmedOpacity: WebGLUniformLocation | null;
  readonly uBatchSize: WebGLUniformLocation | null;
  readonly uItemCount: WebGLUniformLocation | null;
  readonly uHoverIndex: WebGLUniformLocation | null;
  readonly uFocusIndex: WebGLUniformLocation | null;
}

export interface Gl2NodePickUniforms {
  readonly uViewProj: WebGLUniformLocation | null;
  readonly uViewport: WebGLUniformLocation | null;
  readonly uDpr: WebGLUniformLocation | null;
  readonly uSizeMode: WebGLUniformLocation | null;
  readonly uMinPickRadius: WebGLUniformLocation | null;
  readonly uBatchSize: WebGLUniformLocation | null;
  readonly uItemCount: WebGLUniformLocation | null;
}

export interface Gl2EdgeUniforms {
  readonly uViewProj: WebGLUniformLocation | null;
  readonly uViewport: WebGLUniformLocation | null;
  readonly uSizeMode: WebGLUniformLocation | null;
  readonly uNodeCount: WebGLUniformLocation | null;
  readonly uForeground: WebGLUniformLocation | null;
  readonly uAccent: WebGLUniformLocation | null;
  readonly uDimmedOpacity: WebGLUniformLocation | null;
  readonly uBatchSize: WebGLUniformLocation | null;
  readonly uItemCount: WebGLUniformLocation | null;
  readonly uHoverIndex: WebGLUniformLocation | null;
}

export interface Gl2EdgePickUniforms {
  readonly uViewProj: WebGLUniformLocation | null;
  readonly uViewport: WebGLUniformLocation | null;
  readonly uNodeCount: WebGLUniformLocation | null;
  readonly uBatchSize: WebGLUniformLocation | null;
  readonly uItemCount: WebGLUniformLocation | null;
}

export interface Gl2EdgeLineUniforms {
  readonly uViewProj: WebGLUniformLocation | null;
  readonly uNodeCount: WebGLUniformLocation | null;
  readonly uForeground: WebGLUniformLocation | null;
  readonly uAccent: WebGLUniformLocation | null;
  readonly uDimmedOpacity: WebGLUniformLocation | null;
  readonly uBatchSize: WebGLUniformLocation | null;
  readonly uItemCount: WebGLUniformLocation | null;
  readonly uHoverIndex: WebGLUniformLocation | null;
}

interface CompiledGl2Program {
  readonly program: WebGLProgram;
  uniform(name: string): WebGLUniformLocation | null;
  dispose(gl: WebGL2RenderingContext | null): void;
}

export interface BoundGl2Program<U> {
  readonly program: WebGLProgram;
  readonly u: U;
  dispose(gl: WebGL2RenderingContext | null): void;
}

function linkProgram(
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string,
): WebGLProgram {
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
  return program;
}

/** @internal */
export function compileGl2Program(
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string,
): CompiledGl2Program {
  const compiled = linkProgram(gl, vertexSource, fragmentSource);
  const uniforms = new Map<string, WebGLUniformLocation | null>();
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

function bindProgramWithUniforms<U>(
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string,
  defines: readonly string[],
  hasEdgeTex: boolean,
  focalLength: number | null,
  resolveUniforms: (loc: (name: string) => WebGLUniformLocation | null) => U,
): BoundGl2Program<U> {
  const compiled = linkProgram(
    gl,
    specializeGl2Shader(vertexSource, defines),
    specializeGl2Shader(fragmentSource, defines),
  );
  const loc = (name: string) => gl.getUniformLocation(compiled, name);
  gl.useProgram(compiled);
  gl.uniform1i(loc('uNodeTex'), 0);
  if (hasEdgeTex) gl.uniform1i(loc('uEdgeTex'), 1);
  if (focalLength !== null) gl.uniform1f(loc('uFocalLength'), focalLength);
  const u = resolveUniforms(loc);
  gl.useProgram(null);
  return {
    program: compiled,
    u,
    dispose(context: WebGL2RenderingContext | null): void {
      if (context && !context.isContextLost()) context.deleteProgram(compiled);
    },
  };
}

export function compileGl2NodeProgram(
  gl: WebGL2RenderingContext,
  focalLength: number,
  forcedColors: boolean,
): BoundGl2Program<Gl2NodeUniforms> {
  const defines = forcedColors ? ['FORCED_COLORS'] : [];
  return bindProgramWithUniforms(gl, NODE_VERTEX_SHADER, NODE_FRAGMENT_SHADER, defines, false, focalLength, (loc) => ({
    uViewProj: loc('uViewProj'),
    uViewport: loc('uViewport'),
    uDpr: loc('uDpr'),
    uSizeMode: loc('uSizeMode'),
    uForeground: forcedColors ? loc('uForeground') : null,
    uAccent: loc('uAccent'),
    uFocus: loc('uFocus'),
    uDimmedOpacity: forcedColors ? null : loc('uDimmedOpacity'),
    uBatchSize: loc('uBatchSize'),
    uItemCount: loc('uItemCount'),
    uHoverIndex: loc('uHoverIndex'),
    uFocusIndex: loc('uFocusIndex'),
  }));
}

export function compileGl2NodePickProgram(
  gl: WebGL2RenderingContext,
  focalLength: number,
): BoundGl2Program<Gl2NodePickUniforms> {
  return bindProgramWithUniforms(gl, NODE_VERTEX_SHADER, NODE_FRAGMENT_SHADER, ['PICKING_MODE'], false, focalLength, (loc) => ({
    uViewProj: loc('uViewProj'),
    uViewport: loc('uViewport'),
    uDpr: loc('uDpr'),
    uSizeMode: loc('uSizeMode'),
    uMinPickRadius: loc('uMinPickRadius'),
    uBatchSize: loc('uBatchSize'),
    uItemCount: loc('uItemCount'),
  }));
}

export function compileGl2EdgeProgram(
  gl: WebGL2RenderingContext,
  focalLength: number,
  forcedColors: boolean,
): BoundGl2Program<Gl2EdgeUniforms> {
  const defines = forcedColors ? ['FORCED_COLORS'] : [];
  return bindProgramWithUniforms(gl, EDGE_VERTEX_SHADER, EDGE_FRAGMENT_SHADER, defines, true, focalLength, (loc) => ({
    uViewProj: loc('uViewProj'),
    uViewport: loc('uViewport'),
    uSizeMode: loc('uSizeMode'),
    uNodeCount: loc('uNodeCount'),
    uForeground: forcedColors ? loc('uForeground') : null,
    uAccent: loc('uAccent'),
    uDimmedOpacity: forcedColors ? null : loc('uDimmedOpacity'),
    uBatchSize: loc('uBatchSize'),
    uItemCount: loc('uItemCount'),
    uHoverIndex: loc('uHoverIndex'),
  }));
}

export function compileGl2EdgePickProgram(
  gl: WebGL2RenderingContext,
): BoundGl2Program<Gl2EdgePickUniforms> {
  return bindProgramWithUniforms(gl, EDGE_VERTEX_SHADER, EDGE_FRAGMENT_SHADER, ['PICKING_MODE'], true, null, (loc) => ({
    uViewProj: loc('uViewProj'),
    uViewport: loc('uViewport'),
    uNodeCount: loc('uNodeCount'),
    uBatchSize: loc('uBatchSize'),
    uItemCount: loc('uItemCount'),
  }));
}

export function compileGl2EdgeLineProgram(
  gl: WebGL2RenderingContext,
  forcedColors: boolean,
): BoundGl2Program<Gl2EdgeLineUniforms> {
  const defines = forcedColors ? ['FORCED_COLORS'] : [];
  return bindProgramWithUniforms(gl, EDGE_LINE_VERTEX_SHADER, EDGE_LINE_FRAGMENT_SHADER, defines, true, null, (loc) => ({
    uViewProj: loc('uViewProj'),
    uNodeCount: loc('uNodeCount'),
    uForeground: forcedColors ? loc('uForeground') : null,
    uAccent: loc('uAccent'),
    uDimmedOpacity: forcedColors ? null : loc('uDimmedOpacity'),
    uBatchSize: loc('uBatchSize'),
    uItemCount: loc('uItemCount'),
    uHoverIndex: loc('uHoverIndex'),
  }));
}
