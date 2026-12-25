/** Largest bitmap side and area a chart PNG export allocates. */
export const PNG_SNAPSHOT_MAX_DIMENSION = 16384;
export const PNG_SNAPSHOT_MAX_PIXELS = 16777216;

const PNG_PREFIX = 'data:image/png;base64,';

/** Frees a temporary canvas's backing store without waiting for garbage collection. */
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

/** Encodes a finished snapshot, first painting `background` under it when one is supplied. */
export function encodeSnapshotPng(image: HTMLCanvasElement, background?: string): string {
  let output = image;
  try {
    if (background !== undefined) {
      output = image.ownerDocument.createElement('canvas');
      output.width = image.width;
      output.height = image.height;
      const context = output.getContext('2d');
      if (!context) throw new DOMException('The snapshot canvas could not acquire a 2D context.', 'OperationError');
      context.fillStyle = background;
      context.fillRect(0, 0, output.width, output.height);
      context.drawImage(image, 0, 0);
    }
    const data = output.toDataURL('image/png');
    if (!data.startsWith(PNG_PREFIX) || data.length <= PNG_PREFIX.length)
      throw new DOMException('The canvas could not encode a PNG.', 'OperationError');
    return data;
  } finally {
    if (output !== image) releaseCanvas(output);
  }
}
