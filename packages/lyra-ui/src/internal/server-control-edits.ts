import { activeElementIn } from './active-element.js';
import { registerServerControlSupport, type HeldServerControls } from './lyra-element.js';

type NativeControl = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
type NativeState = string | boolean;

const isSelect = (node: NativeControl): node is HTMLSelectElement => node.localName === 'select';
const isFile = (node: NativeControl): boolean => node.type === 'file';
const stateProperty = (node: NativeControl): 'checked' | 'value' =>
  node.type === 'checkbox' || node.type === 'radio' ? 'checked' : 'value';
const readState = (node: NativeControl): NativeState =>
  (node as HTMLInputElement)[stateProperty(node)];
const writeState = (node: NativeControl, state: NativeState): void => {
  (node as unknown as Record<string, NativeState>)[stateProperty(node)] = state;
};

/** `value` as this control would store it: trimmed, clamped or rejected by its type. */
function sanitized(node: NativeControl, value: NativeState): NativeState {
  if (isSelect(node) || typeof value === 'boolean') return value;
  const probe = node.cloneNode() as HTMLInputElement;
  probe.value = value;
  return probe.value;
}

/** What the control showed when the parser created it, before any visitor edit. */
function shownState(node: NativeControl): NativeState {
  if (isSelect(node)) {
    return ([...node.options].find((option) => option.defaultSelected) ?? node.options[0])?.value ?? '';
  }
  return stateProperty(node) === 'checked'
    ? (node as HTMLInputElement).defaultChecked
    : sanitized(node, isFile(node) ? '' : node.defaultValue);
}

/** The control a client render put in the place of a removed server one. */
function counterpart(root: ShadowRoot, node: NativeControl): NativeControl | undefined {
  return [...root.querySelectorAll<NativeControl>(node.localName)].find((candidate) =>
    ['id', 'part', 'name', 'type'].every((name) => candidate.getAttribute(name) === node.getAttribute(name)));
}

/** Dispatches what the edit would have fired had the component been listening. */
function replay(node: NativeControl, focused: boolean): void {
  const view = node.ownerDocument.defaultView;
  if (!view) return;
  const init = { bubbles: true, composed: true };
  const text = !isSelect(node) && !isFile(node) && stateProperty(node) === 'value' && node.type !== 'range';
  node.dispatchEvent(text ? new view.InputEvent('input', init) : new view.Event('input', init));
  // A focused text control is still being edited; its `change` follows when the visitor leaves it.
  if (text && focused) return;
  node.dispatchEvent(new view.Event('change', { bubbles: true }));
  if (!text || focused) return;
  node.dispatchEvent(new view.FocusEvent('blur', { composed: true }));
  node.dispatchEvent(new view.FocusEvent('focusout', init));
}

function holdServerControls(root: ShadowRoot): HeldServerControls | undefined {
  const releases: ((rendered: boolean) => void)[] = [];
  for (const node of root.querySelectorAll<NativeControl>('input, textarea, select')) {
    if (node.type === 'hidden') continue;
    const shown = shownState(node);
    // Lyra's server renderer writes a textarea's text; Lit's own leaves it empty, and only the host's
    // `value` attribute tells what the component rendered there.
    const served = node.localName === 'textarea' && shown === '' ? root.host.getAttribute('value') ?? '' : shown;
    if (isSelect(node)) {
      const chosen = node.value;
      if (chosen === shown) continue;
      releases.push((rendered) => {
        const target = node.isConnected ? node : counterpart(root, node);
        if (!rendered || !target || target.disabled || (target.value !== chosen && target.value !== served)) return;
        target.value = chosen;
        if ((target as HTMLSelectElement).value === chosen) replay(target, false);
      });
      continue;
    }
    // A picked file cannot be written by script, so nothing can overwrite it either.
    if (isFile(node)) {
      releases.push((rendered) => {
        if (rendered && node.isConnected && (node as HTMLInputElement).files?.length) replay(node, false);
      });
      continue;
    }
    // Until the hydrating render is over, the component sees the server's state and its writes are
    // kept aside: typed text, the caret and a running composition stay as the visitor left them.
    const property = stateProperty(node);
    let held: NativeState = served;
    const picked = readState(node);
    // Marks an untouched box dirty, so removing its served `checked` attribute cannot flip it.
    if (property === 'checked' && picked === shown) writeState(node, shown);
    Object.defineProperty(node, property, {
      configurable: true,
      get: () => held,
      set: (next: unknown) => { held = property === 'checked' ? Boolean(next) : String(next ?? ''); },
    });
    releases.push((rendered) => {
      delete (node as unknown as Record<string, unknown>)[property];
      // Checking the radio that replaced a removed one can clear the removed one in Chromium.
      const edited = property === 'checked' && !node.isConnected ? picked : readState(node);
      const wanted = sanitized(node, held);
      const expected = sanitized(node, served);
      const target = node.isConnected ? node : counterpart(root, node);
      if (!target) return;
      if (target === node && (edited === shown || wanted !== expected || node.disabled || (node as HTMLInputElement).readOnly)) {
        // Newer data from the application, or a control nobody may edit, wins over an edit.
        if (edited !== wanted) writeState(node, held);
        return;
      }
      if (!rendered || edited === shown) return;
      if (target !== node) {
        if (readState(target) !== expected || target.disabled || (target as HTMLInputElement).readOnly) return;
        writeState(target, edited);
        try {
          (target as HTMLInputElement).setSelectionRange(node.selectionStart, node.selectionEnd);
        } catch {
          // This input type has no selection.
        }
      }
      // Of a radio set only the newly picked one reports; the browser cleared the others itself.
      if (node.type === 'radio' && edited === false) return;
      replay(target, activeElementIn(root) === target);
    });
  }
  if (!releases.length) return undefined;
  return { release: (rendered) => { for (const release of releases) release(rendered); } };
}

/**
 * Keeps what a visitor entered into a server-rendered native control before its component arrived.
 * The hydrating render otherwise writes the server's value back over it. The control keeps its text,
 * caret and focus, and once that render is complete the component receives the native `input` event
 * (and `change` and `blur` when the visitor has already left), so value, form value, validity and
 * interaction state are those of real typing. A different value the application assigned before the
 * first update wins.
 */
export function installServerControlSupport(): void {
  registerServerControlSupport(holdServerControls);
}
