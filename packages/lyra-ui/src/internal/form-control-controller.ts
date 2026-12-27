import {
  FormControlCoreController,
  type FormControlHost,
  type FormControlOptions,
} from './form-control-controller-core.js';
import { activeElementIn } from './active-element.js';
import { registerServerControlLoader, type HeldServerControls } from './lyra-element.js';

export type { FormControlHost, FormControlOptions };

function loadServerControlSupport(): Promise<void> {
  return import('./server-control-edits.js').then((mod) => {
    mod.installServerControlSupport();
  });
}

type ServerField = HTMLInputElement | HTMLTextAreaElement;

/**
 * Keeps the component's writes away from the served fields from its first connect on, while
 * `server-control-edits.ts` loads. When that never arrives, `release` gives an edited field the
 * visitor's text or choice and the focus, unless the application assigned another value.
 */
function gateServerEdits(root: ShadowRoot): HeldServerControls | undefined {
  const fields = (): ServerField[] => [...root.querySelectorAll<ServerField>('input, textarea')];
  const focusedField = activeElementIn(root);
  const gates = fields().flatMap((node, index) => {
    if (node.type === 'file' || node.type === 'hidden') return [];
    const property = node.type === 'checkbox' || node.type === 'radio' ? 'checked' : 'value';
    const field = node as unknown as Record<string, unknown>;
    const probe = node.cloneNode() as HTMLInputElement;
    if (property === 'value') probe.value = node.defaultValue;
    const served = property === 'value' ? probe.value : (node as HTMLInputElement).defaultChecked;
    const gate = { node, index, property, field, served, picked: field[property], written: undefined as unknown };
    Object.defineProperty(node, property, {
      configurable: true,
      get: () => gate.written ?? served,
      set: (next: unknown) => { gate.written = next; },
    });
    return gate;
  });
  if (!gates.length) return undefined;
  const open = (): void => { for (const { field, property } of gates) delete field[property]; };
  return {
    handOver: (hold) => {
      open();
      const held = hold(root);
      for (const { field, property, written } of gates) if (written !== undefined) field[property] = written;
      return held;
    },
    release: (rendered) => {
      const active = activeElementIn(root);
      open();
      if (!rendered) return;
      const rendition = fields();
      for (const { node, index, property, field, served, picked, written } of gates) {
        // Checking the radio that replaced a removed one can clear the removed one in Chromium.
        const edit = property === 'checked' && !node.isConnected ? picked : field[property];
        const target = node.isConnected ? node : rendition[index];
        if (target?.type !== node.type) continue;
        const value = target as unknown as Record<string, unknown>;
        const focused = node === (node.isConnected ? active : focusedField);
        if (focused && target !== node && !activeElementIn(root)) target.focus({ preventScroll: true });
        const wanted = target === node ? written ?? served : value[property];
        if (edit === served || wanted !== served || target.disabled || target.readOnly) {
          if (value[property] !== wanted) value[property] = wanted;
          continue;
        }
        if (target !== node) {
          value[property] = edit;
          // Reading `null` marks a type without a selection, which would refuse one.
          if (node.selectionStart !== null) target.setSelectionRange(node.selectionStart, node.selectionEnd);
        }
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
    registerServerControlLoader(loadServerControlSupport, gateServerEdits);
    super(host, options);
  }
}
