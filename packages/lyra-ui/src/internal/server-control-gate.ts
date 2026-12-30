import { LitElement } from 'lit';
import { activeElementIn } from './active-element.js';
import { registerServerControlGate } from './lyra-element.js';
import type { HeldServerControls } from './server-control-edits.js';

type ServerField = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/** What makes the field of a client render the same field as the server's. */
const IDENTITY = ['id', 'part', 'name', 'type'];

/** What the field showed when the parser created it, before any visitor edit. */
function servedState(node: ServerField, property: 'checked' | 'value'): unknown {
  if (node.localName === 'select') {
    const { options } = node as HTMLSelectElement;
    return ([...options].find((option) => option.defaultSelected) ?? options[0])?.value ?? '';
  }
  const input = node as HTMLInputElement;
  if (property === 'checked') return input.defaultChecked;
  const probe = input.cloneNode() as HTMLInputElement;
  probe.value = input.defaultValue;
  return probe.value;
}

let hold: ((root: ShadowRoot) => HeldServerControls | undefined) | undefined;
let holdLoad: Promise<void> | undefined;

/** Loads the full hold. After a failure the next server-rendered root tries again. */
function loadHold(): Promise<void> {
  holdLoad ??= import('./server-control-edits.js').then(
    (mod) => { hold = (root) => mod.holdServerControls(root, activeElementIn); },
    () => { holdLoad = undefined; },
  );
  return holdLoad;
}

/**
 * Keeps the component's writes away from the served fields from its first connect on, while
 * `server-control-edits.ts` loads. When that never arrives, `release` gives an edited field, or the
 * one a client render put in its place, the visitor's text or choice and the focus, unless the
 * application assigned another value.
 */
function gateServerEdits(root: ShadowRoot): HeldServerControls | undefined {
  if (hold) return hold(root);
  const fields = (): ServerField[] => [...root.querySelectorAll<ServerField>('input, textarea, select')];
  const focusedField = activeElementIn(root);
  const gates = fields().flatMap((node, index) => {
    if (node.type === 'file' || node.type === 'hidden') return [];
    const property = node.type === 'checkbox' || node.type === 'radio' ? 'checked' : 'value';
    const field = node as unknown as Record<string, unknown>;
    const served = servedState(node, property);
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
  const gated: HeldServerControls = {
    pending: loadHold(),
    handOver: () => {
      if (!hold) {
        // The field itself still knows the newest choice; its own property answers with the served one.
        for (const gate of gates) {
          if (root.contains(gate.node)) gate.picked = Reflect.get(Object.getPrototypeOf(gate.node) as object, gate.property, gate.node);
        }
        return gated;
      }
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
      /** Radios that the application chose, or that the visitor chose and cannot have any more. */
      const settled: HTMLInputElement[] = [];
      gates.map(({ node, index, property, field, served, picked, written }) => {
        const kept = node.isConnected;
        const target = (kept ? node : rendition[index]) as HTMLInputElement | undefined;
        if (!target || IDENTITY.some((name) => target.getAttribute(name) !== node.getAttribute(name))) return undefined;
        const value = target as unknown as Record<string, unknown>;
        const select = node.localName === 'select';
        const radio = node.type === 'radio';
        // Checking the radio that replaced a removed one can clear the removed one in Chromium, and
        // a render selects an option without writing the value of its select.
        const edit = select || (property === 'checked' && !kept) ? picked : field[property];
        let wanted = value[property];
        if (kept && (!select || wanted === picked)) wanted = written ?? served;
        const refused = wanted !== served || target.disabled || target.readOnly;
        if (radio && (wanted !== served || (edit && refused))) settled.push(target);
        return () => {
          const focused = node === (kept ? active : focusedField);
          if (focused && !kept && !activeElementIn(root)) target.focus({ preventScroll: true });
          const overruled = radio && settled.some(({ name, form }) => name === target.name && form === target.form);
          // Of a radio group only the picked one reports; the browser cleared the other itself.
          if (radio && !edit && served && !overruled) return;
          if (edit !== served && !refused && !overruled) {
            if (value[property] !== edit) value[property] = edit;
            if (value[property] === edit) {
              const { selectionStart, selectionEnd } = node as HTMLInputElement;
              // `null` marks a type without a selection, which would refuse one; a select has none.
              if (!kept && selectionStart != null) target.setSelectionRange(selectionStart, selectionEnd);
              target.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
              if (!focused || select) target.dispatchEvent(new Event('change', { bubbles: true }));
              return;
            }
          }
          if (value[property] !== wanted) value[property] = wanted;
        };
      }).forEach((apply) => apply?.());
    },
  };
  return gated;
}

/**
 * Called by components that render native form controls. Only server-rendered fields need the full
 * hold, so a client-only page never loads it. Where the hydration entry patched Lit, fields are about
 * to hydrate: the load starts with the component's definition instead of its first connect, and runs
 * beside that of the hydration chunk, which the first update waits for anyway.
 */
export function installServerControlSupport(): void {
  registerServerControlGate(gateServerEdits);
  if (Object.hasOwn(LitElement, 'observedAttributes')) void loadHold();
}
