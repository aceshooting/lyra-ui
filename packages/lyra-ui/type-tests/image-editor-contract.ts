import type {
  LyraImageEditor,
  LyraImageEditorAdjustments,
  LyraImageEditorEditState,
} from '../src/components/lr-image-editor.js';

declare const editor: LyraImageEditor;
declare const canvas: HTMLCanvasElement;
type PreviewOptions = Pick<LyraImageEditor, 'previewCanvas'>;
const omitted: PreviewOptions = {};
const cleared: PreviewOptions = { previewCanvas: undefined };
const external: PreviewOptions = { previewCanvas: canvas };
editor.previewCanvas = canvas;
delete editor.previewCanvas;
editor.previewCanvas = undefined;
editor.previewCanvas = canvas;
void [omitted, cleared, external];

const snapshot: LyraImageEditorEditState = editor.editState;
const adjustments: LyraImageEditorAdjustments = snapshot.adjustments;
editor.editState = { ...snapshot, adjustments: { ...adjustments, exposure: 12 } };
// @ts-expect-error The returned edit snapshot is readonly.
snapshot.cropX = 23;
// @ts-expect-error The nested adjustment snapshot is readonly.
snapshot.adjustments.exposure = 7;
// @ts-expect-error The independently exported adjustment type is readonly too.
adjustments.warmth = 10;
