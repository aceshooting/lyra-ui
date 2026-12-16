import { LYRA_3D_FIELD_OF_VIEW, orbitNearPlane, type Lyra3dOrbitCamera } from '../core/orbit.js';
import type { Lyra3dWorldPoint } from '../core/contract.js';
import type { Lyra3dViewport } from '../core/viewport.js';
import type { GraphSpatialAppearance } from './spatial-appearance.js';
export interface GraphSpatialData {
  readonly nodeCount: number;
  readonly source: Uint32Array;
  readonly target: Uint32Array;
  readonly sizes?: Float32Array;
  readonly directed?: Uint8Array;
  readonly spatialAppearance: GraphSpatialAppearance;
}
export type GraphPositionLookup = (row: number) => Lyra3dWorldPoint | null;
export function spatialNodeWorldRadius(data: GraphSpatialData, row: number, point: Lyra3dWorldPoint, viewport: Lyra3dViewport): number {
  const diameter = data.sizes?.[row] ?? viewport.style.pointSize;
  if (data.spatialAppearance.sizeUnits === 'world') return diameter / 2;
  const projection = viewport.project(point); return projection ? diameter / (2 * projection.scale) : 0;
}
export function spatialEdgeSegments(data: GraphSpatialData, edge: number): number {
  return !data.spatialAppearance.dangling?.[edge] && (data.source[edge] === data.target[edge] || !!data.spatialAppearance.edgeCurvatures?.[edge]) ? 16 : 1;
}
/** World-space quadratic control; equal axis magnitudes choose X, then Y, then Z. */
function spatialCurveControl(a: Lyra3dWorldPoint, b: Lyra3dWorldPoint, curvature: number): Lyra3dWorldPoint {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const length = Math.hypot(dx, dy, dz);
  let nx: number, ny: number, nz: number;
  if (Math.abs(dx) <= Math.abs(dy) && Math.abs(dx) <= Math.abs(dz)) { nx = 0; ny = dz; nz = -dy; }
  else if (Math.abs(dy) <= Math.abs(dz)) { nx = -dz; ny = 0; nz = dx; }
  else { nx = dy; ny = -dx; nz = 0; }
  const normal = Math.hypot(nx, ny, nz), scale = normal > 0 ? 2 * curvature * length / normal : 0;
  return { x: (a.x + b.x) / 2 + nx * scale, y: (a.y + b.y) / 2 + ny * scale, z: (a.z + b.z) / 2 + nz * scale };
}
/** Samples an ordinary quadratic edge without clamping finite derived world coordinates. */
export function spatialCurvePoint(a: Lyra3dWorldPoint, b: Lyra3dWorldPoint, curvature: number, t: number): Lyra3dWorldPoint {
  if (t <= 0) return { ...a };
  if (t >= 1) return { ...b };
  if (!curvature || (a.x === b.x && a.y === b.y && a.z === b.z)) return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
  const c = spatialCurveControl(a, b, curvature), u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y, z: u * u * a.z + 2 * u * t * c.z + t * t * b.z };
}
/** Endpoints and analytic interior axis extrema for bounds of the continuous curve. */
export function spatialCurveExtrema(a: Lyra3dWorldPoint, b: Lyra3dWorldPoint, curvature: number): Lyra3dWorldPoint[] {
  const points = [{ ...a }, { ...b }];
  if (!curvature) return points;
  const c = spatialCurveControl(a, b, curvature);
  for (const axis of ['x', 'y', 'z'] as const) {
    const denominator = a[axis] - 2 * c[axis] + b[axis];
    const t = denominator === 0 ? 0 : (a[axis] - c[axis]) / denominator;
    if (t > 0 && t < 1) points.push(spatialCurvePoint(a, b, curvature, t));
  }
  return points;
}
/**
 * Expands `extent` (min x/y/z then max x/y/z) by the interior axis extrema of one curved edge
 * without allocating. Matches `spatialCurveExtrema()` minus its endpoints, which callers bound.
 */
export function accumulateSpatialCurveExtrema(ax: number, ay: number, az: number, bx: number, by: number, bz: number, curvature: number, extent: Float64Array): void {
  if (!curvature || (ax === bx && ay === by && az === bz)) return;
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const length = Math.hypot(dx, dy, dz);
  let nx: number, ny: number, nz: number;
  if (Math.abs(dx) <= Math.abs(dy) && Math.abs(dx) <= Math.abs(dz)) { nx = 0; ny = dz; nz = -dy; }
  else if (Math.abs(dy) <= Math.abs(dz)) { nx = -dz; ny = 0; nz = dx; }
  else { nx = dy; ny = -dx; nz = 0; }
  const normal = Math.hypot(nx, ny, nz), scale = normal > 0 ? 2 * curvature * length / normal : 0;
  const cx = (ax + bx) / 2 + nx * scale, cy = (ay + by) / 2 + ny * scale, cz = (az + bz) / 2 + nz * scale;
  for (let axis = 0; axis < 3; axis++) {
    const a = axis === 0 ? ax : axis === 1 ? ay : az, c = axis === 0 ? cx : axis === 1 ? cy : cz, b = axis === 0 ? bx : axis === 1 ? by : bz;
    const denominator = a - 2 * c + b, t = denominator === 0 ? 0 : (a - c) / denominator;
    if (!(t > 0 && t < 1)) continue;
    const u = 1 - t;
    const x = u * u * ax + 2 * u * t * cx + t * t * bx, y = u * u * ay + 2 * u * t * cy + t * t * by, z = u * u * az + 2 * u * t * cz + t * t * bz;
    extent[0] = Math.min(extent[0]!, x); extent[1] = Math.min(extent[1]!, y); extent[2] = Math.min(extent[2]!, z);
    extent[3] = Math.max(extent[3]!, x); extent[4] = Math.max(extent[4]!, y); extent[5] = Math.max(extent[5]!, z);
  }
}
/** Samples the same world path used by edge paint, arrows, labels and directional particles. */
export function spatialEdgePoint(data: GraphSpatialData, edge: number, t: number, position: GraphPositionLookup, viewport: Lyra3dViewport): Lyra3dWorldPoint | null {
  const source = data.source[edge]!; const a = position(source); if (!a) return null;
  if (data.spatialAppearance.dangling?.[edge]) return { x: a.x + 28 * t, y: a.y - 28 * t, z: a.z };
  if (source === data.target[edge]) { const radius = spatialNodeWorldRadius(data, source, a, viewport) * 1.6; return { x: a.x + Math.sin(t * Math.PI * 2) * radius, y: a.y - (1 - Math.cos(t * Math.PI * 2)) * radius, z: a.z }; }
  const b = position(data.target[edge]!); return b ? spatialCurvePoint(a, b, data.spatialAppearance.edgeCurvatures?.[edge] ?? 0, t) : null;
}

/** Bound expanded GPU attributes independently of the logical edge ceiling. */
export const GRAPH_MAX_SPATIAL_PRIMITIVES = 2_000_000;
export function spatialPrimitiveCount(data: GraphSpatialData): number {
  let count = 0;
  for (let edge = 0; edge < data.source.length; edge++) {
    count += spatialEdgeSegments(data, edge) + (data.directed?.[edge] ? 1 : 0);
    if (count > GRAPH_MAX_SPATIAL_PRIMITIVES) throw new RangeError('Graph spatial geometry exceeds its primitive limit');
  }
  return count;
}

/**
 * Camera math for the spatial graph shaders. Vertices project world positions with camera uniforms,
 * so a pure camera change uploads no geometry attributes. Eye space has x right, y down and z the
 * positive distance along the view; screen points are CSS pixels from the viewport top-left.
 * Full viewport size is in CSS pixels, with its perspective depth range.
 */
export interface GraphSpatialView { readonly width: number; readonly height: number; readonly near: number; readonly far: number }

const TAN_HALF_FOV = Math.tan(LYRA_3D_FIELD_OF_VIEW / 2);
/** Window-depth bias that makes an edge lose an exact depth tie against a node glyph, in both the
 * pick pass and the opaque paint pass, independently of GPU rounding. About eight 24-bit ULPs. */
const GRAPH_EDGE_DEPTH_BIAS = 2 ** -21;
/** Arrow heads are isosceles triangles whose half-angle is this many radians. */
export const GRAPH_ARROW_HALF_ANGLE = 0.45;

/** The depth range the viewport's perspective camera uses for `camera`. */
export function graphSpatialView(width: number, height: number, camera: Lyra3dOrbitCamera): GraphSpatialView {
  const near = orbitNearPlane(camera);
  return { width: Math.max(1, width), height: Math.max(1, height), near, far: Math.max(near * 10, camera.distance * 4 + 1e4) };
}
/** CSS pixels per world unit at eye depth `depth`. */
export function graphScale(depth: number, view: GraphSpatialView): number {
  return view.height / (2 * TAN_HALF_FOV * depth);
}
/** Unit vector along which eye depth decreases: painter order is ascending `dot(point, forward)`. */
export function graphViewForward(camera: Pick<Lyra3dOrbitCamera, 'yaw' | 'pitch'>): [number, number, number] {
  const cp = Math.cos(camera.pitch);
  return [cp * Math.sin(camera.yaw), Math.sin(camera.pitch), cp * Math.cos(camera.yaw)];
}

const SQUARE = Math.sqrt(Math.PI) / 2;
const DIAMOND = Math.sqrt(Math.PI / 2);
const glsl = (value: number) => { const text = String(value); return /[.e]/u.test(text) ? text : `${text}.0`; };
/** Shared uniforms and helpers; `lyraView` is (width, height, near, far) of the full viewport. */
export const graphSpatialProjectionChunk = `
uniform vec4 lyraView; uniform float worldSizes;
vec3 lyraGraphEye(vec3 point){ vec4 eye=modelViewMatrix*vec4(point,1.0); return vec3(eye.x,-eye.y,-eye.z); }
float lyraGraphScale(float depth){ return lyraView.y/(2.0*${glsl(TAN_HALF_FOV)}*depth); }
float lyraGraphNdcDepth(float depth){ float near=lyraView.z,far=lyraView.w; return (far+near)/(far-near)-(2.0*far*near)/((far-near)*depth); }
vec3 lyraGraphScreen(vec3 eye){ float scale=lyraGraphScale(eye.z); return vec3(lyraView.x*0.5+eye.x*scale,lyraView.y*0.5+eye.y*scale,lyraGraphNdcDepth(eye.z)); }
bool lyraGraphClip(inout vec3 a, inout vec3 b){
  float near=lyraView.z;
  if(a.z<near && b.z<near) return false;
  if(a.z<near){ float t=(near-a.z)/(b.z-a.z); a=vec3(a.xy+(b.xy-a.xy)*t,near); }
  else if(b.z<near){ float t=(near-b.z)/(a.z-b.z); b=vec3(b.xy+(a.xy-b.xy)*t,near); }
  return true;
}
vec3 lyraGraphCurveControl(vec3 start, vec3 end, float curvature){
  vec3 delta=end-start, magnitude=abs(delta);
  vec3 basis=magnitude.x<=magnitude.y && magnitude.x<=magnitude.z?vec3(1.0,0.0,0.0):magnitude.y<=magnitude.z?vec3(0.0,1.0,0.0):vec3(0.0,0.0,1.0);
  vec3 normal=cross(delta,basis); float normalLength=length(normal);
  return (start+end)*0.5+(normalLength>0.0?normal*(2.0*curvature*length(delta)/normalLength):vec3(0.0));
}
vec3 lyraGraphPathPoint(vec3 start, vec3 end, float loopRadius, float t, float centreDepth, float curvature){
  if(loopRadius<=0.0){
    if(t<=0.0) return start; if(t>=1.0) return end;
    if(curvature==0.0 || all(equal(start,end))) return start+(end-start)*t;
    float u=1.0-t; return u*u*start+2.0*u*t*lyraGraphCurveControl(start,end,curvature)+t*t*end;
  }
  if(t<=0.0 || t>=1.0) return start;
  float radius=worldSizes>0.5?loopRadius:centreDepth<lyraView.z?0.0:loopRadius/lyraGraphScale(centreDepth);
  float angle=t*${glsl(Math.PI * 2)};
  return start+vec3(sin(angle)*radius,-(1.0-cos(angle))*radius,0.0);
}
vec3 lyraGraphPathPoint(vec3 start, vec3 end, float loopRadius, float t, float centreDepth){ return lyraGraphPathPoint(start,end,loopRadius,t,centreDepth,0.0); }
`;

/** Node glyph vertex stage; the fragment stage is `graphSpatialNodeFragment`. */
export const graphSpatialNodeVertexChunk = `
uniform vec2 viewportSize; uniform float markerArm;
flat varying float pickDepth;
varying vec2 offset; varying float radius; varying float shape; varying vec2 flags;
varying vec4 fill; varying vec4 ring; varying vec4 marker;
void graphSpatialNodeVertex(vec3 centre, float size, float glyph, vec2 state, vec4 paintFill, vec4 paintRing, vec4 paintMarker, vec3 pickId){
  vec3 eye=lyraGraphEye(centre);
  bool shown=eye.z>=lyraView.z;
  float r=shown?min(max(lyraView.x,lyraView.y)*2.0,worldSizes>0.5?size*lyraGraphScale(eye.z):size):0.0;
  float body=glyph>1.5?r*${glsl(DIAMOND)}:glyph>0.5?r*${glsl(SQUARE)}:r;
  float hit=glyph>1.5?max(12.0,r)*${glsl(DIAMOND)}:glyph>0.5?max(12.0,r*${glsl(SQUARE)}):max(12.0,r);
  vec2 extent=shown?vec2(max(max(body,state.x>0.5?r+5.0:0.0),state.y>0.5?r+markerArm:0.0),hit):vec2(0.0);
  radius=r; shape=glyph; flags=state; pickDepth=lyraGraphNdcDepth(eye.z)*0.5+0.5;
  #ifdef PICKING
    offset=position.xy*extent.y; fill=vec4(pickId,1.0);
  #else
    offset=position.xy*extent.x; fill=paintFill;
  #endif
  ring=paintRing; marker=paintMarker;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(centre,1.0);
  gl_Position.xy+=offset*2.0/viewportSize*gl_Position.w;
  // Glyphs and strokes share a mixed instanced draw. Keep their homogeneous coordinates in the
  // same screen-space convention; each glyph quad has constant eye depth and clip-space w.
  if(shown) gl_Position=vec4(gl_Position.xyz/gl_Position.w,1.0);
}
`;

/**
 * Stroke vertex stage. `path` is (t0, t1, loop radius, arrow inset), `stroke` is (paint width,
 * pick width, arrow flag), widths in CSS pixels. Screen expansion, near clipping, dash offsets,
 * arrow placement and pick depth all derive from the current camera here.
 */
export const graphSpatialEdgeVertexChunk = `
uniform vec4 viewWindow;
varying vec4 tint; varying vec2 pattern; flat varying float patternRow; varying vec3 arrowUv; varying vec3 cap; varying float strokeRadius; flat varying vec2 depthEnds;
float lyraGraphPathOffset(vec3 start, vec3 end, float loopRadius, float t0, float centreDepth, float curvature){
  float offset=0.0; int count=int(t0*16.0+0.5);
  vec3 previous=lyraGraphEye(start);
  for(int i=0;i<16;i++){
    if(i>=count) break;
    vec3 next=lyraGraphEye(lyraGraphPathPoint(start,end,loopRadius,float(i+1)/16.0,centreDepth,curvature));
    vec3 a=previous, b=next;
    if(lyraGraphClip(a,b)) offset+=length(lyraGraphScreen(b).xy-lyraGraphScreen(a).xy);
    previous=next;
  }
  return offset;
}
void graphSpatialEdgeVertex(vec3 start, vec3 end, vec4 path, vec3 stroke, vec4 color, vec3 pickId, float dashRow, float curvature){
  #ifdef PICKING
    float width=stroke.y; tint=vec4(pickId,1.0);
  #else
    float width=stroke.x; tint=color;
    if(color.a<=0.0) width=0.0;
  #endif
  strokeRadius=width*0.5; depthEnds=vec2(0.0); pattern=vec2(0.0); patternRow=dashRow; arrowUv=vec3(uv,stroke.z); cap=vec3(0.0);
  gl_Position=vec4(2.0,2.0,2.0,1.0);
  if(width<=0.0) return;
  float centreDepth=path.z>0.0?lyraGraphEye(start).z:0.0;
  vec3 a=lyraGraphEye(lyraGraphPathPoint(start,end,path.z,path.x,centreDepth,curvature));
  vec3 b=lyraGraphEye(lyraGraphPathPoint(start,end,path.z,path.y,centreDepth,curvature));
  vec3 screenStart; vec3 screenEnd;
  if(stroke.z>0.5){
    if(b.z<lyraView.z) return;
    lyraGraphClip(a,b);
    vec3 tail=lyraGraphScreen(a), head=lyraGraphScreen(b);
    vec2 toward=head.xy-tail.xy; float reach=length(toward);
    if(curvature!=0.0 && path.z<=0.0){
      vec3 tangent=mat3(modelViewMatrix)*(2.0*(end-lyraGraphCurveControl(start,end,curvature)));
      tangent=vec3(tangent.x,-tangent.y,-tangent.z);
      toward=tangent.xy*b.z-b.xy*tangent.z; reach=length(toward);
    }
    if(!(reach>0.0)) return;
    vec2 direction=toward/reach;
    float height=width/(2.0*tan(${glsl(GRAPH_ARROW_HALF_ANGLE)}));
    vec2 tip=head.xy-direction*(worldSizes>0.5?path.w*lyraGraphScale(b.z):path.w);
    screenStart=vec3(tip-direction*height,head.z); screenEnd=vec3(tip,head.z);
  } else {
    if(!lyraGraphClip(a,b)) return;
    screenStart=lyraGraphScreen(a); screenEnd=lyraGraphScreen(b);
    #ifdef PICKING
      depthEnds=vec2(lyraGraphNdcDepth(a.z+0.001),lyraGraphNdcDepth(b.z+0.001))*0.5+0.5+${glsl(GRAPH_EDGE_DEPTH_BIAS)};
    #else
      if((path.z>0.0 || curvature!=0.0) && path.x>0.0) pattern.y=lyraGraphPathOffset(start,end,path.z,path.x,centreDepth,curvature);
    #endif
  }
  vec2 delta=screenEnd.xy-screenStart.xy; float span=length(delta);
  if(span<0.0001) return;
  vec3 point=mix(screenStart,screenEnd,uv.x);
  pattern.y+=uv.x*span;
  cap=vec3(uv.x*span,position.y*width*0.5,span);
  #ifdef PICKING
    point.z=(depthEnds.x+(depthEnds.y-depthEnds.x)*uv.x)*2.0-1.0;
    point.xy+=delta/span*(uv.x*2.0-1.0)*width*0.5;
    cap.x+=(uv.x*2.0-1.0)*width*0.5;
    cap.z=span;
  #else
    point.z+=${glsl(2 * GRAPH_EDGE_DEPTH_BIAS)};
  #endif
  point.xy+=vec2(-delta.y,delta.x)/span*position.y*width*0.5;
  vec2 ndc=(point.xy-viewWindow.xy)/viewWindow.zw*2.0-1.0;
  gl_Position=vec4(ndc.x,-ndc.y,point.z,1.0);
}
void graphSpatialEdgeVertex(vec3 start, vec3 end, vec4 path, vec3 stroke, vec4 color, vec3 pickId, float dashRow){ graphSpatialEdgeVertex(start,end,path,stroke,color,pickId,dashRow,0.0); }
`;
