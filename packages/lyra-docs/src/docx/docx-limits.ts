import { DOCX_ZIP_LIMITS } from '@aceshooting/lyra-ui/utils/docx-zip-admission.js';

/** Shared DOCX input, metadata, search, image and table bounds. */
export const DOCX_LIMITS = Object.freeze({
  styleId: 128, styleLabel: 128, styles: 256, fonts: 128, fontFamily: 64,
  href: 2048, text: 4096, query: 256, matches: 100, context: 48,
  imagePoints: 1440, imageTitle: 256, imageDescription: 2048,
  tableRows: 20, tableColumns: 20, tableCells: 400,
  inputBytes: DOCX_ZIP_LIMITS.input, xmlNodes: DOCX_ZIP_LIMITS.nodes,
});
