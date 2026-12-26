import { LyraDocxEditor } from '../src/docx/docx-editor.class.js';
import { EditorCommands } from '../src/docx/editor-commands.js';
import { EditorDocumentPanels } from '../src/docx/editor-document-panels.js';
import { EditorFormatting } from '../src/docx/editor-formatting.js';
import { EditorImageInsertion } from '../src/docx/editor-image-insertion.js';
import { EditorImages } from '../src/docx/editor-images.js';
import { EditorOverlays } from '../src/docx/editor-overlays.js';
import { EditorSearch } from '../src/docx/editor-search.js';
import { EditorTables } from '../src/docx/editor-tables.js';
import type { DocxImageDirection, DocxRefusalCode, DocxResult, DocxSession } from '../src/docx/types.js';

/**
 * A real, unconnected `LyraDocxEditor` for driving the editor's handlers in Node. Tests replace only the
 * private collaborators a handler reads and assert what the handler does with them.
 */

export const refusal = (code: DocxRefusalCode): DocxResult<never> => ({ ok: false, code });
export const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0));
export const session = (value: Record<string, unknown> = {}) => value as unknown as DocxSession;

export type Stub = (...args: never[]) => unknown;

/** The private surface these tests read and replace, named as the element declares it. */
interface Host {
  isConnected: boolean;
  renderRoot: unknown;
  session: DocxSession | null;
  sourceReadSequence: number;
  announcementsArmed: boolean;
  politeSink: unknown;
  assertiveSink: unknown;
  currentSnapshot: unknown;
  editError: unknown;
  mount: unknown;
  openInProgress: boolean;
  onFileSelected(event: unknown): void;
  newFromToolbar(): void;
  render(): unknown;
  [name: string]: unknown;
}

interface Commands {
  commandsOpen: boolean;
  selectedCommand: unknown;
  commandSources: unknown;
  commandIntent: unknown;
  commandAvailability(item: unknown): unknown;
  onCommandSelected(event: unknown): void;
  [name: string]: unknown;
}

interface Keyboard {
  onHostKeyDown(event: KeyboardEvent): void;
  onToolbarPanelShow(event: unknown): void;
  onToolbarPanelHidden(event: unknown): void;
  onToolbarFocusIn(event: unknown): void;
  handoffImageInsertion(event: Event): void;
  stopInnerEvent(event: Event): void;
  [name: string]: unknown;
}

interface Tools {
  doc: { localize: Stub };
  toolbarKey: string;
  openPanelTrigger: string | null;
  [name: string]: unknown;
}

interface Images {
  imageIntent: unknown;
  imageDialog: unknown;
  imageDialogGeneration: number;
  imageNavigationEmpty: boolean;
  imageReplacementIntent: unknown;
  navigateImage(direction: DocxImageDirection): void;
  openImageDialog(event: Event, kind: 'resize' | 'description'): void;
  runImageEdit(action: unknown, fromDialog?: boolean): Promise<void>;
  onImageActivationKey(event: KeyboardEvent): void;
  prepareImageReplacement(): void;
  replacementFeedback(code: DocxRefusalCode): string;
  [name: string]: unknown;
}

interface Insertion {
  insertionIntent: unknown;
  insertionGeneration: number;
  awaitingPicker: boolean;
  insertionError: unknown;
  insertionBytes: unknown;
  insertionWidth: string;
  insertionHeight: string;
  insertionKeepRatio: boolean;
  phase: string;
  openImageInsertionPicker(): void;
  cancelImageInsertion(returnFocus: boolean): void;
  readImageInsertionFile(event: Event): Promise<void>;
  insertionFeedback(code: DocxRefusalCode): string;
  onImageInsertionKey(event: KeyboardEvent): void;
  [name: string]: unknown;
}

interface Overlays {
  imageDrag: unknown;
  imagePreview: unknown;
  imageFrameRequest: number;
  chartLayer: unknown;
  endImageDrag(event: PointerEvent): Promise<void>;
  scheduleImageFrame(): void;
  renderCharts(): unknown;
  [name: string]: unknown;
}

export interface Internals extends Host {
  tools: Tools;
  images: Images;
  insertion: Insertion;
  overlays: Overlays;
  commands: Commands;
  keyboard: Keyboard;
  panels: Record<string, unknown>;
  search: Record<string, unknown>;
  formatting: Record<string, unknown>;
  tables: Record<string, unknown>;
}

/** Fixtures can seed fields from several tools at once. */
export type EditorState = Partial<Host & Tools & Images & Insertion & Overlays & Commands & Keyboard>;

/** A real element that was never connected: its fields and handlers exist, rendering never starts. */
export function editor(state: EditorState = {}) {
  const element = new LyraDocxEditor();
  Object.defineProperty(element, 'isConnected', { value: true, writable: true, configurable: true });
  Object.defineProperty(element, 'updateComplete', { get: () => Promise.resolve(true), configurable: true });
  const internals = element as unknown as Internals & {
    controllers: Record<string, unknown> & { attach(ctors: object): void };
  };
  internals.controllers.attach({
    EditorSearch, EditorTables, EditorImages, EditorImageInsertion, EditorOverlays, EditorFormatting, EditorDocumentPanels, EditorCommands,
  });
  const controllers = [internals.tools, internals.images, internals.insertion, internals.overlays,
    internals.commands, internals.keyboard, internals.panels, internals.search, internals.formatting, internals.tables];
  const owner = (name: string) => controllers.find(controller => name in controller) ?? internals;
  for (const [name, value] of Object.entries(state)) owner(name)[name] = value;
  const stub = (name: string, implementation: Stub) => {
    const target = owner(name);
    if (!(name in target)) throw new Error(`Unknown editor stub ${name}`);
    target[name] = implementation;
    if (name === 'localize') internals.tools.doc.localize = implementation;
  };
  return { i: internals, stub };
}
