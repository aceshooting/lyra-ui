import { finiteRange } from '../../../internal/numbers.js';
import { capturePointer, releasePointer, togglePointerGesture } from '../../../internal/pointer-capture.js';
import { editorBitmapBox } from './image-editor-bitmap-box.js';

/** Drags the split divider on `canvas` and returns the disposer. `onActive` reports when a captured
 *  drag starts and ends, so the caller can reuse per-drag work across its frames. */
export function attachEditorComparisonDrag(
  canvas: HTMLCanvasElement,
  setPosition: (position: number) => void,
  rtl: boolean,
  onActive?: (active: boolean) => void,
): () => void {
  let active: number | undefined;
  const previousTouchAction = canvas.style.getPropertyValue('touch-action');
  const previousPriority = canvas.style.getPropertyPriority('touch-action');
  canvas.style.setProperty('touch-action', 'none');

  function move(event: PointerEvent): void {
    if (active !== event.pointerId) return;
    const bitmap = editorBitmapBox(canvas);
    if (!(bitmap.width > 0)) return;
    const percentage = (event.clientX - bitmap.x) / bitmap.width * 100;
    setPosition(Math.round(finiteRange(rtl ? 100 - percentage : percentage, 50, 0, 100)));
  }

  function start(event: PointerEvent): void {
    if (active !== undefined || !event.isPrimary || event.button !== 0 || !canvas.width || !canvas.height) return;
    active = event.pointerId;
    if (!capturePointer(canvas, event.pointerId)) {
      // A pointer that already ended (or a synthetic one) cannot be captured and sends no release:
      // apply the press alone instead of waiting for a pointerup that never arrives.
      move(event);
      active = undefined;
      return;
    }
    onActive?.(true);
    move(event);
  }

  function stop(event: PointerEvent): void {
    if (active !== event.pointerId) return;
    active = undefined;
    onActive?.(false);
  }

  canvas.addEventListener('pointerdown', start);
  togglePointerGesture(canvas, true, move, stop);
  return () => {
    canvas.removeEventListener('pointerdown', start);
    togglePointerGesture(canvas, false, move, stop);
    if (active !== undefined) {
      releasePointer(canvas, active);
      active = undefined;
      onActive?.(false);
    }
    if (canvas.style.getPropertyValue('touch-action') === 'none' && !canvas.style.getPropertyPriority('touch-action')) {
      if (previousTouchAction) canvas.style.setProperty('touch-action', previousTouchAction, previousPriority);
      else canvas.style.removeProperty('touch-action');
    }
  };
}
