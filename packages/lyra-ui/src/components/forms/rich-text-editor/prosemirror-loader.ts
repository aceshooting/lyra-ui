import type * as PMCommands from 'prosemirror-commands';
import type * as PMHistory from 'prosemirror-history';
import type * as PMInputRules from 'prosemirror-inputrules';
import type * as PMKeymap from 'prosemirror-keymap';
import type * as PMModel from 'prosemirror-model';
import type * as PMSchemaList from 'prosemirror-schema-list';
import type * as PMState from 'prosemirror-state';
import type * as PMView from 'prosemirror-view';
import { createOptionalPeerLoader, unwrapOptionalPeerDefault } from '../../../internal/optional-peer-capabilities.js';
import { isObjectLike as isPeerObject } from '../../../internal/object-guards.js';

/** The ProseMirror packages `<lr-rich-text-editor>` edits with, each normalized to its API object. */
export interface ProseMirrorKit {
  readonly model: typeof PMModel;
  readonly state: typeof PMState;
  readonly view: typeof PMView;
  readonly commands: typeof PMCommands;
  readonly history: typeof PMHistory;
  readonly keymap: typeof PMKeymap;
  readonly inputrules: typeof PMInputRules;
  readonly schemaList: typeof PMSchemaList;
}

type KitModules = Record<keyof ProseMirrorKit, unknown>;

/** The callable (or constructible) members each package must expose. */
const REQUIRED: Readonly<Record<keyof ProseMirrorKit, readonly string[]>> = {
  model: ['Schema', 'DOMParser', 'DOMSerializer'],
  state: ['EditorState', 'TextSelection', 'AllSelection', 'Plugin'],
  view: ['EditorView'],
  commands: ['toggleMark', 'setBlockType', 'wrapIn', 'lift', 'baseKeymap', 'chainCommands', 'exitCode'],
  history: ['history', 'undo', 'redo', 'undoDepth', 'redoDepth'],
  keymap: ['keymap'],
  inputrules: ['inputRules', 'wrappingInputRule', 'textblockTypeInputRule', 'undoInputRule'],
  schemaList: ['wrapInList', 'splitListItem', 'sinkListItem', 'liftListItem'],
};

function hasMembers(candidate: unknown, names: readonly string[]): boolean {
  if (!isPeerObject(candidate)) return false;
  const record = candidate as Record<string, unknown>;
  // `baseKeymap` is a plain object; every other member is a function or class.
  return names.every((name) => name === 'baseKeymap'
    ? isPeerObject(record[name])
    : typeof record[name] === 'function');
}

/** Picks the module namespace when it carries the named API, otherwise its default export. */
function normalizeModule(module: unknown, names: readonly string[]): unknown {
  if (hasMembers(module, names)) return module;
  const fallback = unwrapOptionalPeerDefault(module);
  return hasMembers(fallback, names) ? fallback : null;
}

/** @internal Whether `value` is a complete, normalized ProseMirror kit. */
export function isProseMirrorKit(value: unknown): value is ProseMirrorKit {
  if (!isPeerObject(value)) return false;
  const record = value as Record<string, unknown>;
  return (Object.keys(REQUIRED) as (keyof ProseMirrorKit)[]).every((key) => hasMembers(record[key], REQUIRED[key]));
}

/** @internal Normalizes raw imported modules into a kit, or `null` when any package lacks its capability. */
export function normalizeProseMirrorModules(modules: KitModules): ProseMirrorKit | null {
  const kit: Partial<Record<keyof ProseMirrorKit, unknown>> = {};
  for (const key of Object.keys(REQUIRED) as (keyof ProseMirrorKit)[]) {
    const normalized = normalizeModule(modules[key], REQUIRED[key]);
    if (normalized === null) return null;
    kit[key] = normalized;
  }
  return kit as unknown as ProseMirrorKit;
}

async function importProseMirror(): Promise<ProseMirrorKit | null> {
  const [model, state, view, commands, history, keymap, inputrules, schemaList] = await Promise.all([
    import('prosemirror-model'),
    import('prosemirror-state'),
    import('prosemirror-view'),
    import('prosemirror-commands'),
    import('prosemirror-history'),
    import('prosemirror-keymap'),
    import('prosemirror-inputrules'),
    import('prosemirror-schema-list'),
  ]);
  return normalizeProseMirrorModules({ model, state, view, commands, history, keymap, inputrules, schemaList });
}

const prosemirror = /* @__PURE__ */ createOptionalPeerLoader<ProseMirrorKit>({
  load: importProseMirror,
  isCapability: isProseMirrorKit,
  warningKey: 'lyra-prosemirror-unavailable',
  warning: 'lr-rich-text-editor could not load its optional prosemirror-* peers.',
});

/**
 * The shared ProseMirror kit for `<lr-rich-text-editor>`. Resolves `null` when any of the eight
 * optional `prosemirror-*` peers is missing or lacks the API the editor calls, so the editor fails
 * closed instead of mounting a partial engine. A failed load is retried by the next call.
 */
export function loadProseMirror(importer?: () => Promise<unknown>): Promise<ProseMirrorKit | null> {
  return importer ? prosemirror.loadWith(importer) : prosemirror.get();
}

/** @internal Test seam: makes the shared ProseMirror import fail (or resolve) like missing peers. */
export function __setProseMirrorImporterForTesting(importer?: () => Promise<unknown>): void {
  prosemirror.override(importer);
}

/** @internal Forgets the shared load (tests). */
export function clearProseMirrorCache(): void {
  prosemirror.clear();
}
