import assert from 'node:assert/strict';

const DISABLED_METAFILE = '\0lyra-docx-disabled-metafile';
const DISABLED_TIFF = '\0lyra-docx-disabled-tiff';

/**
 * Stub out optional metafile (`emf-converter`) and TIFF (`utif2`) decoders that the Lyra DOCX
 * adapter never invokes: `eigenpal-adapter.ts` supplies a raster-only `imageDecodePort` (keeping
 * Windows metafiles as unparsed placeholders) and `admission.ts` rejects TIFF images before open.
 */
export function metafileChunks(files) {
  const entry = files.get('browser.mjs');
  assert(entry, 'Missing locked browser entry for emf-converter');

  return {
    plugin: {
      name: 'lyra-docx-metafile-chunks',
      enforce: 'pre',
      resolveId(id) {
        if (id === 'emf-converter') return DISABLED_METAFILE;
        if (id === 'utif2') return DISABLED_TIFF;
      },
      load(id) {
        if (id === DISABLED_METAFILE) {
          return 'export async function convertMetafileToDataUrl() { return null; }\n';
        }
        if (id === DISABLED_TIFF) {
          return 'const disabled = { decode() { return []; }, decodeImage() {}, toRGBA8() { return new Uint8Array(0); } };\nexport default disabled;\n';
        }
      },
    },
    groups: [],
  };
}
