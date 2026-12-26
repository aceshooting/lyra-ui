import type {
  BufferAttribute,
  BufferGeometry,
  Color,
  InstancedMesh,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Line,
  LineBasicMaterial,
  LineSegments,
  Material,
  Mesh,
  MeshPhongMaterial,
  Object3D,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Texture,
} from 'three';

function hasBrand(value: unknown, flag: string): boolean {
  return value !== null && typeof value === 'object' && (value as Record<string, unknown>)[flag] === true;
}

export function isThreeObject3D(value: unknown): value is Object3D {
  return hasBrand(value, 'isObject3D');
}

export function isThreeBufferGeometry(value: unknown): value is BufferGeometry {
  return hasBrand(value, 'isBufferGeometry');
}

export function isThreeMaterial(value: unknown): value is Material {
  return hasBrand(value, 'isMaterial');
}

export function isThreeBufferAttribute(value: unknown): value is BufferAttribute {
  return hasBrand(value, 'isBufferAttribute');
}

export function isThreeInterleavedBufferAttribute(value: unknown): value is InterleavedBufferAttribute {
  return hasBrand(value, 'isInterleavedBufferAttribute');
}

export function isThreeInterleavedBuffer(value: unknown): value is InterleavedBuffer {
  return hasBrand(value, 'isInterleavedBuffer');
}

export function isThreePoints(value: unknown): value is Points {
  return hasBrand(value, 'isPoints');
}

export function isThreePointsMaterial(value: unknown): value is PointsMaterial {
  return hasBrand(value, 'isPointsMaterial');
}

export function isThreeLine(value: unknown): value is Line {
  return hasBrand(value, 'isLine');
}

export function isThreeLineSegments(value: unknown): value is LineSegments {
  return hasBrand(value, 'isLineSegments');
}

export function isThreeLineBasicMaterial(value: unknown): value is LineBasicMaterial {
  return hasBrand(value, 'isLineBasicMaterial');
}

export function isThreeMesh(value: unknown): value is Mesh {
  return hasBrand(value, 'isMesh');
}

export function isThreeMeshPhongMaterial(value: unknown): value is MeshPhongMaterial {
  return hasBrand(value, 'isMeshPhongMaterial');
}

export function isThreeColor(value: unknown): value is Color {
  return hasBrand(value, 'isColor');
}

export function isThreeTexture(value: unknown): value is Texture {
  return hasBrand(value, 'isTexture');
}

export function isThreePerspectiveCamera(value: unknown): value is PerspectiveCamera {
  return hasBrand(value, 'isPerspectiveCamera');
}

export function isThreeInstancedMesh(value: unknown): value is InstancedMesh {
  return hasBrand(value, 'isInstancedMesh');
}
