import {
  FormControlCoreController,
  type FormControlHost,
  type FormControlOptions,
} from './form-control-controller-core.js';
import { installServerControlSupport } from './server-control-gate.js';

export type { FormControlHost, FormControlOptions };

/**
 * Shared FACE setup and validation, independent of a control's value and reset model.
 * Keeps what a visitor entered into server-rendered native controls until the
 * component has hydrated; see `server-control-gate.ts`. Controls that never render native `<input>`,
 * `<textarea>`, or `<select>` elements can extend {@link FormControlCoreController} directly.
 */
export class FormControlController extends FormControlCoreController {
  constructor(host: FormControlHost, options: FormControlOptions = {}) {
    installServerControlSupport();
    super(host, options);
  }
}
