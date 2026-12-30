/** Reads and writes of a server-rendered root's native controls, held until the hydrating update ends. */
export interface HeldServerControls {
  /** Releases the controls. After a completed update (`rendered`) it also replays the visitor's edits. */
  release(rendered: boolean): void;
  /** Set by a provisional hold: settles when the full one has loaded or cannot load. */
  readonly pending?: Promise<void>;
  /**
   * Called right before the hydrating render, and before the served markup is dropped. Takes the
   * visitor's newest choices, which that render can overwrite, and lets the full hold, once loaded,
   * replace a provisional one with what the component wrote so far.
   */
  handOver(): HeldServerControls | undefined;
}

type NativeControl = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
type NativeState = string | boolean;

const isSelect = (node: NativeControl): node is HTMLSelectElement => node.localName === 'select';
const isFile = (node: NativeControl): boolean => node.type === 'file';
const stateProperty = (node: NativeControl): 'checked' | 'value' =>
  node.type === 'checkbox' || node.type === 'radio' ? 'checked' : 'value';
const readState = (node: NativeControl): NativeState =>
  (node as HTMLInputElement)[stateProperty(node)];
/** What the visitor sees, also while the property of a held control answers with the served state. */
const nativeState = (node: NativeControl): NativeState =>
  Reflect.get(Object.getPrototypeOf(node) as object, stateProperty(node), node) as NativeState;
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

const CONTROL_IDENTITY_ATTRIBUTES = ['id', 'part', 'name', 'type'] as const;

function controlIdentityKey(node: NativeControl): string {
  return [
    node.localName,
    ...CONTROL_IDENTITY_ATTRIBUTES.map((name) => node.getAttribute(name) ?? '\x01'),
  ].join('\0');
}

/** The control a client render put in the place of a removed server one. */
function counterpart(root: ShadowRoot, node: NativeControl, occurrenceIndex: number): NativeControl | undefined {
  let seen = 0;
  for (const candidate of root.querySelectorAll<NativeControl>(node.localName)) {
    if (!CONTROL_IDENTITY_ATTRIBUTES.every((name) => candidate.getAttribute(name) === node.getAttribute(name))) {
      continue;
    }
    if (seen === occurrenceIndex) return candidate;
    seen += 1;
  }
  return undefined;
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

interface HeldValueEntry {
  readonly node: HTMLInputElement | HTMLTextAreaElement;
  readonly property: 'checked' | 'value';
  readonly shown: NativeState;
  readonly served: NativeState;
  picked: NativeState;
  readonly occurrenceIndex: number;
  held: NativeState;
}

interface InspectedValueEntry {
  readonly entry: HeldValueEntry;
  readonly edited: NativeState;
  readonly wanted: NativeState;
  readonly expected: NativeState;
  readonly target: NativeControl | undefined;
}

/**
 * Keeps what a visitor entered into a server-rendered native control before its component arrived.
 * The hydrating render otherwise writes the server's value back over it. The control keeps its text,
 * caret and focus, and once that render is complete the component receives the native `input` event
 * (and `change` and `blur` when the visitor has already left), so value, form value, validity and
 * interaction state are those of real typing. A different value the application assigned before the
 * first update wins.
 *
 * Loaded by `server-control-gate.ts` for server-rendered fields only.
 */
export function holdServerControls(
  root: ShadowRoot,
  activeElementIn: (root: Document | ShadowRoot) => Element | null,
): HeldServerControls | undefined {
  const valueEntries: HeldValueEntry[] = [];
  const deferredReleases: ((rendered: boolean) => void)[] = [];
  const selects = new Map<HTMLSelectElement, string>();
  const signatureCounts = new Map<string, number>();
  const active = activeElementIn(root);

  for (const node of root.querySelectorAll<NativeControl>('input, textarea, select')) {
    if (node.type === 'hidden') continue;
    const key = controlIdentityKey(node);
    const occurrenceIndex = signatureCounts.get(key) ?? 0;
    signatureCounts.set(key, occurrenceIndex + 1);

    const shown = shownState(node);
    // Lyra's server renderer writes a textarea's text; Lit's own leaves it empty, and only the host's
    // `value` attribute tells what the component rendered there.
    const served = node.localName === 'textarea' && shown === '' ? root.host.getAttribute('value') ?? '' : shown;
    if (isSelect(node)) {
      selects.set(node, node.value);
      deferredReleases.push((rendered) => {
        const chosen = selects.get(node)!;
        if (chosen === shown) return;
        const target = node.isConnected ? node : counterpart(root, node, occurrenceIndex);
        if (!rendered || !target || target.disabled || (target.value !== chosen && target.value !== served)) return;
        target.value = chosen;
        if ((target as HTMLSelectElement).value === chosen) replay(target, false);
      });
      continue;
    }
    // A picked file cannot be written by script, so nothing can overwrite it either.
    if (isFile(node)) {
      deferredReleases.push((rendered) => {
        if (rendered && node.isConnected && (node as HTMLInputElement).files?.length) replay(node, false);
      });
      continue;
    }
    // Until the hydrating render is over, the component sees the server's state and its writes are
    // kept aside: typed text, the caret and a running composition stay as the visitor left them.
    const property = stateProperty(node);
    const picked = readState(node);
    // Marks an untouched box dirty, so removing its served `checked` attribute cannot flip it.
    if (property === 'checked' && picked === shown) writeState(node, shown);
    const entry: HeldValueEntry = {
      node: node as HTMLInputElement | HTMLTextAreaElement,
      property,
      shown,
      served,
      picked,
      occurrenceIndex,
      held: served,
    };
    Object.defineProperty(node, property, {
      configurable: true,
      get: () => entry.held,
      set: (next: unknown) => {
        entry.held = property === 'checked' ? Boolean(next) : String(next ?? '');
      },
    });
    valueEntries.push(entry);
  }
  if (!valueEntries.length && !deferredReleases.length) return undefined;

  const hold: HeldServerControls = {
    handOver: () => {
      for (const entry of valueEntries) if (root.contains(entry.node)) entry.picked = nativeState(entry.node);
      for (const node of selects.keys()) if (root.contains(node)) selects.set(node, node.value);
      return hold;
    },
    release: (rendered) => {
      // Phase 1a: unwrap every held control and identify radio groups whose selection the
      // application overrode (or whose visitor-chosen option is now disabled/readonly) before
      // replaying any edit, so a stale radio edit cannot overwrite a later sibling's app choice.
      const overriddenRadioGroups = new Map<HTMLFormElement | null, Set<string>>();
      const markRadioGroupOverridden = (form: HTMLFormElement | null, name: string): void => {
        let names = overriddenRadioGroups.get(form);
        if (!names) overriddenRadioGroups.set(form, (names = new Set()));
        names.add(name);
      };
      const isRadioGroupOverridden = (form: HTMLFormElement | null, name: string): boolean =>
        Boolean(name && overriddenRadioGroups.get(form)?.has(name));

      const inspected: InspectedValueEntry[] = [];
      for (const entry of valueEntries) {
        const { node, property, shown, served, picked, occurrenceIndex } = entry;
        delete (node as unknown as Record<string, unknown>)[property];
        // Checking the radio that replaced a removed one can clear the removed one in Chromium.
        const edited = property === 'checked' && !node.isConnected ? picked : readState(node);
        const wanted = sanitized(node, entry.held);
        const expected = sanitized(node, served);
        const target = node.isConnected ? node : counterpart(root, node, occurrenceIndex);
        if (node.type === 'radio' && node.name !== '') {
          const form = ((target as HTMLInputElement | undefined)?.form ?? node.form) ?? null;
          const appChanged =
            wanted !== expected ||
            (target !== undefined && target !== node && readState(target) !== expected);
          const pickedBlocked =
            edited === true &&
            shown === false &&
            (!target || target.disabled || (target as HTMLInputElement).readOnly);
          if (appChanged || pickedBlocked) markRadioGroupOverridden(form, node.name);
        }
        inspected.push({ entry, edited, wanted, expected, target });
      }

      // Phase 1b: commit all application writes and collect surviving visitor edits.
      const pendingReplays: Array<InspectedValueEntry & { readonly target: NativeControl }> = [];
      for (const item of inspected) {
        const { entry, edited, wanted, expected, target } = item;
        const { node, shown } = entry;
        if (!target) continue;
        const isRadio = node.type === 'radio';
        const radioForm = isRadio ? (((target as HTMLInputElement).form ?? node.form) ?? null) : null;
        const radioOverridden = isRadio && isRadioGroupOverridden(radioForm, node.name);
        if (target === node) {
          if (radioOverridden) {
            if (readState(node) !== entry.held) writeState(node, entry.held);
            continue;
          }
          if (edited === shown || wanted !== expected || node.disabled || (node as HTMLInputElement).readOnly) {
            // A previously checked radio cleared by a visitor clicking an enabled sibling keeps
            // the visitor's choice unless the group itself was overridden.
            if (!(isRadio && edited === false && shown === true && wanted === expected)) {
              if (readState(node) !== wanted) writeState(node, entry.held);
            }
            continue;
          }
        } else if (radioOverridden) {
          continue;
        }
        // A replaced control lost the focus; the hydration module, when there is one, moved it already.
        if (rendered && node === active && target !== node && !activeElementIn(root)) target.focus({ preventScroll: true });
        if (!rendered || edited === shown) continue;
        pendingReplays.push({ ...item, target });
      }

      // Phase 2: replay visitor edits only after every control's DOM state has settled.
      for (const { entry, edited, expected, target } of pendingReplays) {
        const { node } = entry;
        if (target !== node) {
          if (readState(target) !== expected || target.disabled || (target as HTMLInputElement).readOnly) continue;
          writeState(target, edited);
          try {
            (target as HTMLInputElement).setSelectionRange(node.selectionStart, node.selectionEnd);
          } catch {
            // This input type has no selection.
          }
        }
        // Of a radio set only the newly picked one reports; the browser cleared the others itself.
        if (node.type === 'radio' && edited === false) continue;
        replay(target, activeElementIn(root) === target);
      }

      for (const release of deferredReleases) release(rendered);
    },
  };
  return hold;
}
