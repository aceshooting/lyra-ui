import { BufferAttribute, Mesh, MeshStandardMaterial, Points, PointsMaterial, type Object3D } from 'three';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { readPlyPlan } from '../admission.js';
import type { ModelParserContext } from '../model-parser-common.js';
import { plyAttributes, plyScalarKind } from './ply-attributes.js';

export function parse({ input, admission, manager }: ModelParserContext): Object3D {
  const properties = readPlyPlan(admission).elements[0]!.properties.flatMap(property => property.kind === 'scalar' ? [property] : []);
  // The loader stores a whole attribute in the type of its first field, so mixed ones are read field by field.
  const mixed = plyAttributes(properties).filter(({ fields, kind }) =>
    kind !== plyScalarKind(properties.find(property => property.name === fields[0])!.scalar));
  const column = (field: string): string => `ply ${field}`;
  const loader = new PLYLoader(manager);
  loader.setCustomPropertyNameMapping(Object.fromEntries(mixed.flatMap(({ fields }) => fields.map(field => [column(field), [field]]))));
  const geometry = loader.parse(input.bytes.buffer);
  for (const { name, fields, kind } of mixed) {
    if (!geometry.hasAttribute(name)) continue;
    const { count } = geometry.getAttribute(name), array = new (kind === 'f64' ? Float64Array : Float32Array)(count * fields.length);
    fields.forEach((field, component) => {
      if (count === 0) return;
      const values = geometry.getAttribute(column(field));
      for (let row = 0; row < count; row++) array[row * fields.length + component] = values.getX(row);
      geometry.deleteAttribute(column(field));
    });
    geometry.setAttribute(name, new BufferAttribute(array, fields.length));
    if (name === 'position') geometry.computeBoundingSphere();
  }
  const hasColors = geometry.hasAttribute('color');
  return !geometry.index ? new Points(geometry, new PointsMaterial({ vertexColors: hasColors })) : new Mesh(geometry, new MeshStandardMaterial({ vertexColors: hasColors, flatShading: !geometry.hasAttribute('normal') }));
}
