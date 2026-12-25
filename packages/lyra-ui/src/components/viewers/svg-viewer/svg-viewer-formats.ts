/** Metafile and Visio types that the SVG viewer draws besides `image/svg+xml`. */
export const DRAWING_MIME_TYPES: readonly string[] = [
  'image/emf',
  'image/x-emf',
  'application/emf',
  'application/x-emf',
  'image/wmf',
  'image/x-wmf',
  'application/x-msmetafile',
  'application/vnd.ms-visio.drawing',
  'application/vnd.ms-visio.drawing.main+xml',
  'application/vnd.ms-visio.drawing.macroenabled.main+xml',
];

export const DRAWING_EXTENSIONS: readonly string[] = ['.emf', '.wmf', '.vsdx', '.vsdm'];

/** Whether a file name ends in one of the drawing extensions. */
export function isDrawingName(name: string): boolean {
  const lower = name.toLowerCase();
  return DRAWING_EXTENSIONS.some((extension) => lower.endsWith(extension));
}
