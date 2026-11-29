import { finiteRange } from '../../../internal/numbers.js';
import { editorBitmapBox } from './image-editor-bitmap-box.js';

export function attachEditorComparisonDrag(
  canvas: HTMLCanvasElement,
  setPosition: (position: number) => void,
  rtl: boolean,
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
    canvas.setPointerCapture(event.pointerId);
    move(event);
  }

  function stop(event: PointerEvent): void {
    if (active === event.pointerId) active = undefined;
  }

  canvas.addEventListener('pointerdown', start);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);
  canvas.addEventListener('lostpointercapture', stop);
  return () => {
    canvas.removeEventListener('pointerdown', start);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', stop);
    canvas.removeEventListener('pointercancel', stop);
    canvas.removeEventListener('lostpointercapture', stop);
    if (active !== undefined && canvas.hasPointerCapture(active)) canvas.releasePointerCapture(active);
    if (canvas.style.getPropertyValue('touch-action') === 'none' && !canvas.style.getPropertyPriority('touch-action')) {
      if (previousTouchAction) canvas.style.setProperty('touch-action', previousTouchAction, previousPriority);
      else canvas.style.removeProperty('touch-action');
    }
  };
}
