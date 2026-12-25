import { BinaryWorkBudget } from '../binary-reader.js';
import { LyraResourceLimitError } from '../resource-loader.js';

/** Pixels one bitmap may decode to; checked before memory is taken for them. */
export const MAX_BITMAP_PIXELS = 16_777_216;
const MAX_TOTAL_PIXELS = 4 * MAX_BITMAP_PIXELS;
const MAX_BITMAPS = 10_000;
const MAX_INPUT_BYTES = 128 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;
const MAX_MILLISECONDS = 5_000;

/** Ceilings shared by every metafile of one document, so many small pictures cost no more than a large one. */
export class MetafileBudget {
  readonly bitmaps = new BinaryWorkBudget(MAX_BITMAPS, 'The drawing contains too many bitmaps.');
  readonly pixels = new BinaryWorkBudget(MAX_TOTAL_PIXELS, 'The bitmaps of the drawing are too large.');
  /** Inflated bytes of the metafiles themselves. */
  readonly input = new BinaryWorkBudget(MAX_INPUT_BYTES, 'The pictures of the document are too large.');
  /** Bytes of finished pictures. */
  readonly output = new BinaryWorkBudget(MAX_OUTPUT_BYTES, 'The pictures of the drawing are too large.');
  private readonly deadline: number;

  constructor(milliseconds = MAX_MILLISECONDS) {
    this.deadline = performance.now() + milliseconds;
  }

  /** Throws once the document has used up its time. */
  checkTime(): void {
    if (performance.now() > this.deadline) throw new LyraResourceLimitError('The drawing takes too long to read.');
  }
}
