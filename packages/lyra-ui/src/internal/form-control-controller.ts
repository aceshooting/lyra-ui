import {
  FormControlCoreController,
  type FormControlHost,
  type FormControlOptions,
} from './form-control-controller-core.js';
import { activeElementIn } from './active-element.js';
import { registerServerControlLoader, registerServerControlSupport, type HeldServerControls } from './lyra-element.js';

export type { FormControlHost, FormControlOptions };

function loadServerControlSupport(): Promise<void> {
  return import('./server-control-edits.js').then((mod) => {
    mod.installServerControlSupport();
  }, () => {
    registerServerControlSupport(keepServerEdits);
  });
}

type ServerField = HTMLInputElement | HTMLTextAreaElement;

/**
 * What remains without `server-control-edits.ts`: an edited field gets the visitor's text or choice
 * and the focus again after the first render, unless the application gave it another value.
 */
function keepServerEdits(root: ShadowRoot): HeldServerControls | undefined {
  const fields = (): ServerField[] => [...root.querySelectorAll<ServerField>('input, textarea')];
  const active = activeElementIn(root);
  const edits = fields().map((node, index) => {
    const { value, defaultValue, checked = false, defaultChecked = false } = node as HTMLInputElement;
    const caret = [node.selectionStart, node.selectionEnd] as const;
    return { node, index, caret, value, checked, served: defaultValue, edited: value !== defaultValue || checked !== defaultChecked };
  }).filter((edit) => edit.node.type !== 'file' && (edit.edited || edit.node === active));
  if (!edits.length) return undefined;
  return {
    release: (rendered) => {
      if (!rendered) return;
      const rendition = fields();
      for (const { node, index, caret, value, checked, served, edited } of edits) {
        const target = node.isConnected ? node : rendition[index];
        if (target?.type !== node.type || target.disabled || target.readOnly) continue;
        const focused = node === active;
        if (focused && target !== node && !activeElementIn(root)) target.focus({ preventScroll: true });
        if (!edited || (target.value !== served && target.value !== value)) continue;
        target.value = value;
        if (node.type === 'checkbox' || node.type === 'radio') (target as HTMLInputElement).checked = checked;
        // Reading `null` marks a type without a selection, which would refuse one.
        if (caret[0] !== null) target.setSelectionRange(...caret);
        target.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        if (!focused) target.dispatchEvent(new Event('change', { bubbles: true }));
      }
    },
  };
}

/**
 * Shared FACE setup and validation, independent of a control's value and reset model.
 * Registers a lazy loader for server-rendered native control edit preservation so non-hydrating
 * routes avoid eagerly bundling `server-control-edits.ts`, while hydrating shadow roots still load
 * and apply it before the first update. Controls that never render native `<input>`, `<textarea>`,
 * or `<select>` elements can extend {@link FormControlCoreController} directly.
 */
export class FormControlController extends FormControlCoreController {
  constructor(host: FormControlHost, options: FormControlOptions = {}) {
    registerServerControlLoader(loadServerControlSupport);
    super(host, options);
  }
}
