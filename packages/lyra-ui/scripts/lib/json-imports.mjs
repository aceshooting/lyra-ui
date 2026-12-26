/** The one second argument that Node and bundlers both understand. */
const JSON_ATTRIBUTE = /^\{\s*with\s*:\s*\{\s*type\s*:\s*(['"`])json\1\s*,?\s*\}\s*,?\s*\}\s*,?\s*$/u;

/**
 * Offsets of the dynamic JSON imports that fail somewhere. Node needs the literal attribute, and a
 * bundler skips an import whose second argument is a variable or an empty object. A plain import is
 * accepted only beside an import of the same specifier with the attribute: some development servers
 * serve JSON as JavaScript, which a browser refuses with the attribute.
 */
export function findUnsafeDynamicJsonImports(source) {
  const imports = [...source.matchAll(/\bimport\s*\(\s*(['"`])([^'"`]+\.json)\1\s*(?:,\s*([^)]*))?\)/gu)]
    .map(({ index, 2: specifier, 3: argument = '' }) => ({ index, specifier, argument: argument.trim() }));
  const attributed = new Set(imports.filter(({ argument }) => JSON_ATTRIBUTE.test(argument)).map(({ specifier }) => specifier));
  return imports
    .filter(({ specifier, argument }) => argument === '' ? !attributed.has(specifier) : !JSON_ATTRIBUTE.test(argument))
    .map(({ index }) => index);
}
