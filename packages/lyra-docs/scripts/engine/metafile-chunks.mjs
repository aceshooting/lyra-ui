import assert from 'node:assert/strict';
import path from 'node:path';

export function metafileChunks(files) {
  const entry = files.get('browser.mjs');
  assert(entry, 'Missing locked browser entry for emf-converter');
  const locked = new Set(files.values());

  return {
    plugin: {
      name: 'lyra-docx-metafile-chunks',
      enforce: 'pre',
      resolveId(id, importer) {
        if (id === 'emf-converter') return entry;
        if (!locked.has(importer)) return;
        const file = path.resolve(path.dirname(importer), id);
        assert(id.startsWith('./') && locked.has(file), `Unlocked metafile module: ${id}`);
        return file;
      },
    },
    // Preserve the upstream browser graph and avoid recombining its large decoder tables.
    groups: [...locked].map(file => ({
      name: file === entry ? 'metafile-browser' : `metafile-${path.basename(file, '.mjs')}`,
      test: id => id === file,
    })),
  };
}
