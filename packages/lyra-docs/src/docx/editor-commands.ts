import type { LyraCommand } from '@aceshooting/lyra-ui/components/layout/command-palette/command-palette.class.js';
import { loadDocumentControls } from './editor-controls.js';
import { DOCX_COMMAND_CATALOG, buildDocxCommandAction, type DocxCommandDescriptor } from './command-catalog.js';
import { type EditorTools, type CommandIntent, toolState, settleCommand } from './editor-tools.js';
import type { DocxDocumentPanelKind } from './editor-chrome.js';
import type { DocxCommandAvailability, DocxRefusalCode, DocxResult, DocxRevision } from './types.js';

type EditorCommandPalette = HTMLElement & { open: boolean; openPalette(): void; close(): void };

export interface EditorCommandsActions {
  readonly isOpenInProgress: () => boolean;
  readonly hasUnsavedContent: () => boolean;
  readonly acceptFileRequest: (action: 'new' | 'open', source: 'toolbar' | 'command-palette') => boolean;
  readonly openFilePicker: () => void;
  readonly performFileAction: (action: 'new' | 'open') => void;
  readonly showDocumentPanel: (panel: DocxDocumentPanelKind, intent?: CommandIntent) => void;
  readonly showFind: () => void;
}

/** Command-palette lifecycle, retained selection intent and availability projection for the DOCX editor. */
export class EditorCommands {
  private readonly host = this.tools.host;
  private readonly doc = this.tools.doc;

  constructor(
    private readonly tools: EditorTools,
    private readonly actions: EditorCommandsActions,
  ) {}

  @toolState commandsOpen = false;
  commandIntent: CommandIntent | null = null;
  commandRows: readonly LyraCommand[] = [];
  commandSources = new Map<LyraCommand, DocxCommandDescriptor>();
  selectedCommand: DocxCommandDescriptor | null = null;
  private selectedFileSequence = 0;
  private commandGeneration = 0;
  /** From the request until the palette is shown. */
  private opening = false;

  /** The command palette once its element is defined; it loads on the first `openCommands()`. */
  private palette(): EditorCommandPalette | null {
    const palette = this.host.renderRoot?.querySelector<EditorCommandPalette>('[part="command-palette"]') ?? null;
    return palette && typeof palette.openPalette === 'function' ? palette : null;
  }

  reset(): void {
    this.commandGeneration++;
    this.commandsOpen = false;
    this.opening = false;
    this.selectedCommand = null;
    this.commandIntent?.lease?.release();
    this.commandIntent = null;
    this.commandRows = [];
    this.commandSources.clear();
    this.palette()?.close();
  }

  /** Gives up a palette that is still loading; false when none is. An open one closes itself. */
  cancelOpening(): boolean {
    if (!this.opening) return false;
    this.reset();
    return true;
  }

  commandIntentValid(selectionBound = true): boolean {
    const intent = this.commandIntent;
    if (!intent || !this.host.isConnected || intent.session !== this.doc.session) return false;
    if (!selectionBound) return true;
    const state = this.doc.session?.snapshot();
    return (state?.revision?.documentId ?? null) === (intent.revision?.documentId ?? null) &&
      (state?.revision?.value ?? null) === (intent.revision?.value ?? null) &&
      (state?.selection.version ?? 0) === intent.selectionVersion;
  }

  commandAvailability(item: DocxCommandDescriptor): DocxCommandAvailability {
    const state = this.doc.snapshot;
    // New and Open replace the whole document, so a selection that settles after the palette
    // opened (a late caret from the click that preceded the shortcut) must not disable them.
    const documentWide = item.intent === 'new' || item.intent === 'open';
    if (!this.commandIntentValid(!documentWide)) return { enabled: false, reason: 'stale-selection' };
    if (this.actions.isOpenInProgress() || state?.activity) return { enabled: false, reason: 'busy' };
    if (state?.composing) return { enabled: false, reason: 'composing' };
    if (item.intent === 'new' || item.intent === 'open') return { enabled: true };
    if (state?.status !== 'ready') return { enabled: false, reason: 'not-ready' };
    if (item.action) {
      if (state.readOnly) return { enabled: false, reason: 'read-only' };
      if (!this.commandIntent?.lease && item.action !== 'undo' && item.action !== 'redo')
        return { enabled: false, reason: 'no-selection' };
      return this.host.can(item.action);
    }
    return { enabled: true };
  }

  private reasonText(reason: DocxRefusalCode): string {
    const key = reason === 'read-only' ? 'docxEditorReasonReadOnly' : reason === 'busy' ? 'docxEditorReasonBusy' :
      reason === 'composing' ? 'docxEditorReasonComposing' : reason === 'not-ready' || reason === 'destroyed' ? 'docxEditorReasonNotReady' :
      reason.startsWith('stale-') ? 'docxEditorReasonStale' : reason === 'no-selection' ? 'docxEditorReasonSelection' : 'docxEditorReasonUnsupported';
    return this.doc.localize(key);
  }

  refresh(): void {
    if (!this.commandsOpen) return;
    const sources = new Map<LyraCommand, DocxCommandDescriptor>();
    this.commandRows = Object.freeze(DOCX_COMMAND_CATALOG.map(item => {
      const availability = this.commandAvailability(item);
      const description = this.doc.localize(item.descriptionKey);
      const row: LyraCommand = Object.freeze({ commandId: item.id, label: this.doc.localize(item.labelKey),
        group: this.doc.localize(`docxEditorCommand${item.group[0]!.toUpperCase()}${item.group.slice(1)}`),
        description: availability.enabled ? description : this.doc.localize('docxEditorCommandUnavailable', undefined,
          { description, reason: this.reasonText(availability.reason ?? 'unsupported') }),
        disabled: !availability.enabled, ...(item.shortcut ? { shortcut: item.shortcut } : {}) });
      sources.set(row, item);
      return row;
    }));
    this.commandSources = sources;
  }

  /** Open searchable commands for this editor, retaining the original document selection. */
  openCommands(initialIntent?: CommandIntent): void {
    const snapshot = this.doc.snapshot;
    if (!this.host.isConnected || this.commandsOpen || snapshot?.composing || snapshot?.activity || this.actions.isOpenInProgress()) {
      initialIntent?.lease?.release();
      return;
    }
    let intent = initialIntent;
    if (!intent) {
      this.doc.releaseToolbarSelection();
      const owner = this.doc.session, retained = owner?.retainSelection();
      if (!this.host.isConnected || this.doc.session !== owner) { if (retained?.ok) retained.value.release(); return; }
      const state = owner?.snapshot();
      intent = { session: owner, revision: state?.revision ?? null,
        selectionVersion: state?.selection.version ?? 0, lease: retained?.ok ? retained.value : null };
    } else if (intent.session !== this.doc.session) {
      intent.lease?.release();
      return;
    }
    this.commandIntent = intent;
    this.commandsOpen = true;
    this.opening = true;
    this.selectedCommand = null;
    this.refresh();
    const generation = ++this.commandGeneration;
    const active = () => generation === this.commandGeneration && this.host.isConnected && this.commandsOpen;
    void Promise.all([this.host.updateComplete, loadDocumentControls('command-palette')]).then(async ([, [loaded]]) => {
      if (!active()) return;
      // The palette loads on first use; a failed load leaves the commands closed and retries next time.
      if (!loaded || !this.palette()) {
        this.reset();
        this.doc.assertiveSink?.announce(this.doc.localize('agentQuestionFormLoadFailed'));
        return;
      }
      await (this.palette() as EditorCommandPalette & { updateComplete?: Promise<unknown> }).updateComplete;
      if (!active()) return;
      const palette = this.palette();
      // Return the modal to its command trigger; refocusing the document can collapse its retained selection.
      this.host.renderRoot.querySelector<HTMLElement>('[part="commands-button"]')?.focus({ preventScroll: true });
      if (generation !== this.commandGeneration || !this.host.isConnected || !this.commandsOpen) return;
      this.opening = false;
      palette?.openPalette();
      if (!palette?.open) this.reset();
    });
  }

  onCommandSelected = (event: CustomEvent<{ command: LyraCommand }>): void => {
    event.stopPropagation();
    const item = this.commandSources.get(event.detail.command);
    if (!item || !this.commandAvailability(item).enabled) return;
    if (item.intent === 'new' || item.intent === 'open') {
      this.selectedCommand = null;
      if (!this.actions.acceptFileRequest(item.intent, 'command-palette') || !this.commandAvailability(item).enabled) return;
      // A browser file picker needs the user's activation while the command selection is being dispatched.
      if (item.intent === 'open' && !this.actions.hasUnsavedContent()) { this.actions.openFilePicker(); return; }
      this.selectedFileSequence = this.doc.sourceReadSequence;
    }
    this.selectedCommand = item;
  };

  onCommandsHidden = async (event: Event): Promise<void> => {
    event.stopPropagation();
    if (!this.commandsOpen) return;
    const item = this.selectedCommand, intent = this.commandIntent;
    const available = item && this.commandAvailability(item).enabled;
    this.commandsOpen = false;
    this.selectedCommand = null;
    this.commandIntent = null;
    this.commandSources.clear();
    this.commandRows = [];
    this.commandGeneration++;
    if (!item || !intent || !available) { intent?.lease?.release(); return; }
    const action = buildDocxCommandAction(item.id);
    if (action && intent.session) {
      const owner = intent.session, sequence = this.doc.sourceReadSequence, generation = this.commandGeneration;
      let result: DocxResult<DocxRevision>;
      try { result = await settleCommand(() => owner.execute(action, { expectedRevision: intent.revision ?? undefined,
        selection: intent.lease ?? undefined })); }
      finally { intent.lease?.release(); }
      if (!this.doc.commandOwnerCurrent(owner, sequence) || generation !== this.commandGeneration) return;
      this.doc.syncSession();
      if (!this.doc.commandOwnerCurrent(owner, sequence) || generation !== this.commandGeneration) return;
      if (!result.ok) this.doc.reportEditRefusal(result.code);
      else { this.doc.clearEditError(); this.host.focusEditor(); }
      return;
    }
    if (item.intent === 'outline' || item.intent === 'checks' || item.intent === 'review') {
      this.actions.showDocumentPanel(item.intent, intent); return;
    }
    intent.lease?.release();
    if (item.intent === 'new' || item.intent === 'open') {
      if (this.selectedFileSequence === this.doc.sourceReadSequence) this.actions.performFileAction(item.intent);
    } else if (item.intent === 'save') void this.host.save();
    else if (item.intent === 'find') this.actions.showFind();
  };
}
