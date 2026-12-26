import {
  FormControlCoreController,
  reflectFormName,
  type FormControlHost,
  type FormControlOptions,
} from './form-control-controller-core.js';
import { registerServerControlLoader } from './lyra-element.js';

export { FormControlCoreController, reflectFormName, type FormControlHost, type FormControlOptions };

function loadServerControlSupport(): Promise<void> {
  return import('./server-control-edits.js').then((mod) => {
    mod.installServerControlSupport();
  });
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
