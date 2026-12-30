import { clamp, finiteInteger, finiteRange } from '../../../internal/numbers.js';
import { drawEditorMarkup, type EditorMarkup } from './image-editor-markup.js';

export interface EditorCropRect { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

export interface EditorSettings {
  adjustments: {
    exposure: number;
    contrast: number;
    highlights: number;
    shadows: number;
    saturation: number;
    vibrance: number;
    warmth: number;
    tint: number;
    vignette: number;
  };
  aspect: number;
  freeCrop: boolean;
  cropScale: number;
  cropX: number;
  cropY: number;
  straighten: number;
  turns: number;
  flipX: boolean;
  flipY: boolean;
}

export function defaultEditorSettings(): EditorSettings {
  return {
    adjustments: {
      exposure: 0,
      contrast: 0,
      highlights: 0,
      shadows: 0,
      saturation: 0,
      vibrance: 0,
      warmth: 0,
      tint: 0,
      vignette: 0,
    },
    aspect: 0,
    freeCrop: false,
    cropScale: 100,
    cropX: 50,
    cropY: 50,
    straighten: 0,
    turns: 0,
    flipX: false,
    flipY: false,
  };
}

export function editorImageGeometry(
  sourceWidth: number,
  sourceHeight: number,
  settings: EditorSettings,
  maxEdge?: number,
) {
  const turns = (finiteInteger(settings.turns, 0) % 4 + 4) % 4;
  const swapAxes = turns % 2 === 1;
  const orientedWidth = swapAxes ? sourceHeight : sourceWidth;
  const orientedHeight = swapAxes ? sourceWidth : sourceHeight;
  const originalAspect = orientedWidth / orientedHeight;
  const requestedAspect = finiteRange(settings.aspect, 0, 0);
  // Clamp to aspect ratios that can retain at least one source pixel on both axes.
  const aspect = clamp(requestedAspect || originalAspect, 1 / orientedHeight, orientedWidth);
  const baseWidth = Math.min(orientedWidth, orientedHeight * aspect);
  const baseHeight = Math.min(orientedHeight, orientedWidth / aspect);
  const minimumScale = 1 / Math.min(baseWidth, baseHeight);
  const scale = Math.min(1, Math.max(minimumScale, finiteRange(settings.cropScale, 100, 1, 100) / 100));
  const cropWidth = baseWidth * scale;
  const cropHeight = baseHeight * scale;
  const cropLeft = (orientedWidth - cropWidth) * finiteRange(settings.cropX, 50, 0, 100) / 100;
  const cropTop = (orientedHeight - cropHeight) * finiteRange(settings.cropY, 50, 0, 100) / 100;
  const longestEdge = Math.max(cropWidth, cropHeight);
  const edgeLimit = finiteInteger(maxEdge ?? Math.ceil(longestEdge), Math.ceil(longestEdge), 1);
  const outputScale = Math.min(1, edgeLimit / longestEdge);

  return {
    turns,
    orientedWidth,
    orientedHeight,
    cropLeft,
    cropTop,
    cropWidth,
    cropHeight,
    width: Math.max(1, Math.round(cropWidth * outputScale)),
    height: Math.max(1, Math.round(cropHeight * outputScale)),
  };
}

const quarterTurns = [
  [1, 0, 0, 1],
  [0, 1, -1, 0],
  [-1, 0, 0, -1],
  [0, -1, 1, 0],
] as const;

/** A neutral or split preview can become a pixel-adjustment target on its next draw.
 * Browsers select the context attributes on first acquisition. */
export function getEditorContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  return canvas.getContext('2d', { willReadFrequently: true });
}

/** Frees a discarded working canvas's backing store now instead of at an unpredictable collection. */
export function releaseEditorCanvas(canvas: HTMLCanvasElement | undefined): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

/** Keeps the adjusted pixels of a preview that is drawn again, so that markup and crop handles move without computing them anew. */
export class AdjustedImage {
  #frame?: { readonly image: HTMLImageElement; readonly key: string; canvas?: HTMLCanvasElement; matrix?: DOMMatrix } | undefined;

  draw(target: CanvasRenderingContext2D, image: HTMLImageElement, settings: EditorSettings,
    geometry: ReturnType<typeof editorImageGeometry>, previewCrop?: EditorCropRect): DOMMatrix {
    const { adjustments, straighten, flipX, flipY } = settings;
    const paint = (context: CanvasRenderingContext2D): DOMMatrix => {
      const matrix = drawEditorImage(context, image, settings, geometry);
      applyAdjustments(context, geometry.width, geometry.height, adjustments, previewCrop);
      return matrix;
    };
    // Only the vignette depends on the crop rectangle.
    const key = JSON.stringify([geometry, adjustments, straighten, flipX, flipY, adjustments.vignette ? previewCrop : null]);
    if (this.#frame?.image !== image || this.#frame.key !== key) {
      // The first time goes straight to the preview: a slider asks for each picture once.
      this.release();
      this.#frame = { image, key };
      return paint(target);
    }
    const frame = this.#frame;
    if (!frame.canvas) {
      const canvas = target.canvas.ownerDocument.createElement('canvas');
      canvas.width = geometry.width;
      canvas.height = geometry.height;
      const context = getEditorContext(canvas);
      if (!context) return paint(target);
      frame.matrix = paint(context);
      frame.canvas = canvas;
    }
    target.drawImage(frame.canvas, 0, 0);
    return frame.matrix!;
  }

  release(): void {
    releaseEditorCanvas(this.#frame?.canvas);
    this.#frame = undefined;
  }
}

/** Draws the edited image, then any markup on top of the adjusted pixels. Returns the matrix
 * that maps source-image pixels to canvas pixels. */
export function renderEditorImage(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  settings: EditorSettings,
  maxEdge?: number,
  previewCrop?: EditorCropRect,
  markup?: EditorMarkup,
  adjusted?: AdjustedImage,
): DOMMatrix {
  const sourceWidth = image.naturalWidth;
  const sourceHeight = image.naturalHeight;
  if (sourceWidth === 0 || sourceHeight === 0) throw new Error('Image has no decoded dimensions');

  const geometry = editorImageGeometry(sourceWidth, sourceHeight, settings, maxEdge);
  canvas.width = geometry.width;
  canvas.height = geometry.height;
  const context = getEditorContext(canvas);
  if (!context) throw new Error('Image canvas is unavailable');

  let matrix: DOMMatrix;
  if (adjusted && Object.values(settings.adjustments).some(value => value !== 0)) {
    matrix = adjusted.draw(context, image, settings, geometry, previewCrop);
  } else {
    adjusted?.release();
    matrix = drawEditorImage(context, image, settings, geometry);
    applyAdjustments(context, geometry.width, geometry.height, settings.adjustments, previewCrop);
  }
  if (markup) drawEditorMarkup(context, matrix, markup, sourceWidth, sourceHeight);
  return matrix;
}

function drawEditorImage(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  settings: EditorSettings,
  geometry: ReturnType<typeof editorImageGeometry>,
): DOMMatrix {
  const sourceWidth = image.naturalWidth;
  const sourceHeight = image.naturalHeight;
  const scaleX = geometry.width / geometry.cropWidth;
  const scaleY = geometry.height / geometry.cropHeight;
  context.setTransform(scaleX, 0, 0, scaleY, -geometry.cropLeft * scaleX, -geometry.cropTop * scaleY);
  context.translate(geometry.orientedWidth / 2, geometry.orientedHeight / 2);
  const angle = finiteRange(settings.straighten, 0, -10, 10) * Math.PI / 180;
  if (angle) {
    // Inverse-rotate the output rectangle. Both projected spans must fit the source.
    const ratio = geometry.orientedWidth / geometry.orientedHeight;
    const cover = Math.cos(angle) + Math.abs(Math.sin(angle)) * Math.max(ratio, 1 / ratio);
    context.rotate(angle);
    context.scale(cover, cover);
  }
  context.scale(settings.flipX ? -1 : 1, settings.flipY ? -1 : 1);
  const [a, b, c, d] = quarterTurns[geometry.turns]!;
  context.transform(a, b, c, d, 0, 0);
  context.drawImage(image, -sourceWidth / 2, -sourceHeight / 2);
  const matrix = context.getTransform().translate(-sourceWidth / 2, -sourceHeight / 2);
  context.resetTransform();
  return matrix;

}

/** Preview resolution is capped independently of full-resolution export. */
export function normalizeEditorPreviewEdge(value: number): number {
  return finiteInteger(value, 1024, 1, 4096);
}

const comparisonFrames = new WeakMap<HTMLCanvasElement, {
  image: HTMLImageElement;
  settings: EditorSettings;
  edge: number;
  markup: EditorMarkup | undefined;
}>();

/** Concrete dark and light divider colours; the caller resolves them from its overlay tokens. */
export interface EditorDividerPaint {
  readonly dark: string;
  readonly light: string;
}

const defaultDivider: EditorDividerPaint = { dark: '#000', light: '#fff' };

/** Compose the neutral and adjusted portions of the same crop on one preview surface. */
export function renderEditorComparison(
  canvas: HTMLCanvasElement,
  scratch: HTMLCanvasElement,
  image: HTMLImageElement,
  settings: EditorSettings,
  maxEdge: number,
  position: number,
  rtl: boolean,
  markup?: EditorMarkup,
  divider: EditorDividerPaint = defaultDivider,
): void {
  const frame = comparisonFrames.get(scratch);
  if (frame?.image !== image || frame.settings !== settings || frame.edge !== maxEdge || frame.markup !== markup) {
    renderEditorImage(scratch, image, settings, maxEdge, undefined, markup);
    comparisonFrames.set(scratch, { image, settings, edge: maxEdge, markup });
  }
  const { width, height } = scratch;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const context = getEditorContext(canvas);
  if (!context) throw new Error('Image canvas is unavailable');

  const ratio = finiteRange(position, 50, 0, 100) / 100;
  const split = Math.round(width * (rtl ? 1 - ratio : ratio));
  context.clearRect(0, 0, width, height);
  context.drawImage(scratch, 0, 0);
  if (ratio > 0) {
    context.save();
    context.beginPath();
    context.rect(rtl ? split : 0, 0, rtl ? width - split : split, height);
    context.clip();
    context.clearRect(0, 0, width, height);
    const geometry = editorImageGeometry(image.naturalWidth, image.naturalHeight, settings, maxEdge);
    drawEditorImage(context, image, settings, geometry);
    context.restore();
  }
  if (split > 0 && split < width) {
    // Adjacent dark and light pixels keep the divider visible over bright and dark photo regions.
    context.fillStyle = divider.dark;
    context.fillRect(split - 1, 0, 1, height);
    context.fillStyle = divider.light;
    context.fillRect(split, 0, 1, height);
  }
}

function applyAdjustments(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  adjustments: EditorSettings['adjustments'],
  previewCrop?: EditorCropRect,
): void {
  const exposure = finiteRange(adjustments.exposure, 0, -100, 100) / 100;
  const contrast = finiteRange(adjustments.contrast, 0, -100, 100) / 100;
  const highlights = finiteRange(adjustments.highlights, 0, -100, 100) / 100;
  const shadows = finiteRange(adjustments.shadows, 0, -100, 100) / 100;
  const saturation = finiteRange(adjustments.saturation, 0, -100, 100) / 100;
  const vibrance = finiteRange(adjustments.vibrance, 0, -100, 100) / 100;
  const warmth = finiteRange(adjustments.warmth, 0, -100, 100) / 100;
  const tint = finiteRange(adjustments.tint, 0, -100, 100) / 100;
  const vignette = finiteRange(adjustments.vignette, 0, 0, 100) / 100;
  if (!(exposure || contrast || highlights || shadows || saturation || vibrance || warmth || tint || vignette)) {
    return;
  }

  const frame = context.getImageData(0, 0, width, height);
  const { data } = frame;
  const exposureGain = 2 ** exposure;
  const contrastGain = 2 ** contrast;
  // Inside the retained rectangle, the vignette is centered and scaled as in the cropped export.
  // The surrounding context keeps its full-frame treatment while the crop handles are visible.
  const left = (previewCrop?.x ?? 0) * width;
  const top = (previewCrop?.y ?? 0) * height;
  const cropWidth = (previewCrop?.width ?? 1) * width;
  const cropHeight = (previewCrop?.height ?? 1) * height;
  for (let y = 0; y < height; y++) {
    const verticalDistance = (2 * (y + 0.5) / height - 1) ** 2;
    const cropRow = previewCrop !== undefined && y + 0.5 >= top && y + 0.5 < top + cropHeight;
    const cropVerticalDistance = cropRow ? (2 * (y + 0.5 - top) / cropHeight - 1) ** 2 : verticalDistance;
    for (let x = 0; x < width; x++) {
      const index = (y * width + x) * 4;
      if (data[index + 3] === 0) continue;
      const red = data[index]! / 255;
      const green = data[index + 1]! / 255;
      const blue = data[index + 2]! / 255;
      const luma = red * 0.2126 + green * 0.7152 + blue * 0.0722;
      const highlightWeight = luma ** 2;
      const shadowWeight = (1 - luma) ** 2;
      const light = (luma * exposureGain - 0.5) * contrastGain + 0.5
        + 0.3 * (highlights * highlightWeight + shadows * shadowWeight);
      const chroma = Math.max(red, green, blue) - Math.min(red, green, blue);
      const colorGain = exposureGain * contrastGain * (1 + saturation) * (1 + vibrance * (1 - chroma));
      const inCrop = cropRow && x + 0.5 >= left && x + 0.5 < left + cropWidth;
      const radialDistance = inCrop
        ? ((2 * (x + 0.5 - left) / cropWidth - 1) ** 2 + cropVerticalDistance) / 2
        : ((2 * (x + 0.5) / width - 1) ** 2 + verticalDistance) / 2;
      const vignetteGain = 1 - 0.85 * vignette * radialDistance ** 2;

      data[index] = 255 * vignetteGain * (light + (red - luma) * colorGain + 0.16 * warmth + 0.06 * tint);
      data[index + 1] = 255 * vignetteGain * (light + (green - luma) * colorGain - 0.12 * tint);
      data[index + 2] = 255 * vignetteGain * (light + (blue - luma) * colorGain - 0.16 * warmth + 0.06 * tint);
    }
  }
  context.putImageData(frame, 0, 0);
}
