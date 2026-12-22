function compareText(left, right) {
  const a = String(left ?? '');
  const b = String(right ?? '');
  return a < b ? -1 : a > b ? 1 : 0;
}

export function normalizeSourcePath(path = '') {
  return path.replace(/^\//, '').replace(/\.js$/, '.ts');
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort(compareText)
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function sortRecords(records, keys) {
  records.sort((left, right) => {
    for (const key of keys) {
      const result = compareText(left?.[key], right?.[key]);
      if (result !== 0) return result;
    }
    return compareText(stableStringify(left), stableStringify(right));
  });
}

function sortManifest(manifest) {
  sortRecords(manifest.modules, ['path']);
  for (const module of manifest.modules) {
    sortRecords(module.declarations ?? [], ['kind', 'name', 'tagName']);
    sortRecords(module.exports ?? [], ['kind', 'name']);

    for (const declaration of module.declarations ?? []) {
      sortRecords(declaration.members ?? [], ['kind', 'name', 'attribute']);
      sortRecords(declaration.attributes ?? [], ['name', 'fieldName']);
      sortRecords(declaration.events ?? [], ['name']);
      sortRecords(declaration.cssParts ?? [], ['name']);
      sortRecords(declaration.slots ?? [], ['name']);
    }
  }
}

export function sortManifestPlugin() {
  return {
    name: 'lr-sort-manifest',
    // Sort all manifest collections once at the end of the pipeline for byte-stable output.
    packageLinkPhase({ customElementsManifest }) {
      sortManifest(customElementsManifest);
    },
  };
}
