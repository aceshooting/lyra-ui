import type { ModelAttributeScalarKind, ModelScalarPlan } from '../model-prepared-types.js';

interface PlyProperty { readonly name: string; readonly scalar: ModelScalarPlan }
export interface PlyAttribute { readonly name: 'position' | 'normal' | 'uv' | 'color'; readonly fields: readonly string[]; readonly kind: ModelAttributeScalarKind }

export function plyScalarKind(type: ModelScalarPlan): ModelAttributeScalarKind {
  if (type.kind === 'float') return type.bytes === 8 ? 'f64' : 'f32';
  if (type.kind === 'signed') return type.bytes === 1 ? 'i8' : type.bytes === 2 ? 'i16' : 'i32';
  return type.bytes === 1 ? 'u8' : type.bytes === 2 ? 'u16' : 'u32';
}

/** The attributes of a vertex row. Fields of different types share a floating-point type that holds all their values. */
export function plyAttributes(properties: readonly PlyProperty[]): PlyAttribute[] {
  const attributes: PlyAttribute[] = [];
  const typeOf = (field: string): ModelScalarPlan | undefined => properties.find(property => property.name === field)?.scalar;
  const add = (name: PlyAttribute['name'], ...fields: string[]): void => {
    const kinds = fields.flatMap(field => { const type = typeOf(field); return type ? [plyScalarKind(type)] : []; });
    if (kinds.length < fields.length) return;
    const wide = kinds.some(kind => kind === 'f64' || kind === 'i32' || kind === 'u32');
    attributes.push({ name, fields, kind: kinds.every(kind => kind === kinds[0]) ? kinds[0]! : wide ? 'f64' : 'f32' });
  };
  add('position', 'x', 'y', 'z'); add('normal', 'nx', 'ny', 'nz');
  add('uv', typeOf('s') ? 's' : 'u', typeOf('t') ? 't' : 'v'); add('color', 'red', 'green', 'blue');
  return attributes;
}
