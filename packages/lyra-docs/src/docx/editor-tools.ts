import { html, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import type { AnnouncementSink } from '@aceshooting/lyra-ui/utilities/announcer.js';
import type { LyraElement } from '@aceshooting/lyra-ui/utilities/lyra-element.js';
import { AvailabilityMemo } from './availability-memo.js';
import { returnFocusAfterHide, trackDeferredFocusReturn } from './deferred-focus-return.js';
import { internalDocxLeaseActive } from './session-bridge.js';
import type {
  DocxCommand, DocxEdit, DocxRefusalCode, DocxResult, DocxRevision, DocxSelectionLease, DocxSession,
  DocxCommandAvailability, DocxSnapshot,
} from './types.js';
import { permanentTooltipNames, toolIcons, type ToolIcon, type FileTool } from './editor-icons.js';
import { tooltipTag } from './editor-tags.js';

/** Narrow host surface shared by DOCX editor controllers without importing `LyraDocxEditor`. */
export type EditorToolsHost = Pick<
  LyraElement,
  'isConnected' | 'shadowRoot' | 'renderRoot' | 'ownerDocument' | 'updateComplete' | 'strings' | 'requestUpdate'
> & Pick<
  DocxSession,
  | 'can'
  | 'canInsertImage'
  | 'canReplaceImage'
  | 'execute'
  | 'replaceImage'
  | 'selectImage'
  | 'paragraphStyles'
  | 'fontFamilies'
  | 'outline'
  | 'inspectDocument'
  | 'review'
  | 'find'
  | 'selectMatch'
  | 'replaceMatch'
  | 'save'
> & {
  focusEditor(): DocxResult<void>;
  openCommands(): void;
};

export const isToolActivationKey = (event: KeyboardEvent): boolean =>
  (event.key === 'Enter' || event.key === ' ') && !event.isComposing && event.keyCode !== 229;
export type EditorPopover = HTMLElement & { open: boolean; show(): Promise<void>; hide(options?: { focusTrigger?: boolean }): Promise<void> };
export interface CommandIntent {
  session: DocxSession | null;
  revision: DocxRevision | null;
  selectionVersion: number;
  lease: DocxSelectionLease | null;
}
const maxRememberedAvailability = 256;
export const refused = <T>(code: DocxRefusalCode): DocxResult<T> => ({ ok: false, code });

/** Services tied to the current document. Read them at use time, including after any await. */
export interface ToolDocument {
  readonly session: DocxSession | null;
  readonly snapshot: Readonly<DocxSnapshot> | null;
  readonly sourceReadSequence: number;
  readonly mount: HTMLElement | null;
  readonly effectiveLocale: string;
  readonly politeSink: AnnouncementSink | null;
  readonly assertiveSink: AnnouncementSink | null;
  readonly localize: (key: string, fallback?: string, values?: Record<string, string | number>) => string;
  commandOwnerCurrent(owner: DocxSession | null, sequence: number): boolean;
  syncSession(): void;
  releaseToolbarSelection(): void;
  reportEditRefusal(code: DocxRefusalCode): void;
  clearEditError(): void;
}

/**
 * A tool owns its drafts, but the editor still renders them in the same Lit update. Supply both
 * values to requestUpdate because the field lives here, outside the host. Retain the field name
 * so the editor can distinguish an overlay-only update from changes to the rest of the toolbar.
 */
const draftOptions = { state: true, attribute: false } as const;
export function toolState(prototype: object, name: string): void {
  const key = Symbol(name);
  type Owner = { host: EditorToolsHost; [key]: unknown };
  Object.defineProperty(prototype, name, {
    configurable: true,
    enumerable: true,
    get(this: Owner) { return this[key]; },
    set(this: Owner, value: unknown) {
      const previous = this[key];
      this[key] = value;
      this.host.requestUpdate(name, previous, draftOptions, true, value);
    },
  });
}

export async function settleCommand(operation: () => Promise<DocxResult<DocxRevision>>): Promise<DocxResult<DocxRevision>> {
  try { return await operation(); }
  catch { return refused('engine-failed'); }
}

/** Shared toolbar availability, tooltips and focus ownership across transient editor surfaces. */
export class EditorTools {
  constructor(readonly host: EditorToolsHost, readonly doc: ToolDocument) {}

  @toolState toolbarKey = 'bold';
  cancelDocumentPanelFocus: (() => void) | null = null;
  /** The trigger whose panel is open; its tooltip stays quiet until the panel closes. */
  @toolState openPanelTrigger: string | null = null;
  cancelTableFocusReturn: (() => void) | null = null;
  cancelImageFocusReturn: (() => void) | null = null;
  cancelInsertionFocusReturn: (() => void) | null = null;
  lastUsable = new Map<string, boolean>();
  private readonly availabilityMemo = new AvailabilityMemo<DocxCommandAvailability>();
  private readonly activeFocusReturns = new Set<() => void>();

  cancelFocusReturns(): void {
    for (const cancel of [...this.activeFocusReturns]) cancel();
    this.activeFocusReturns.clear();
  }

  /** Focused element in this editor's own shadow root; null once detached, which cannot hold focus. */
  ownFocus(): Element | null {
    return this.host.isConnected ? this.host.shadowRoot?.activeElement ?? null : null;
  }

  /** Native input's transient `busy` keeps a control's last state instead of disabling it per keystroke. */
  usable(key: string, availability: DocxCommandAvailability | undefined): boolean {
    if (availability?.reason === 'busy' && this.doc.snapshot?.activity === null) return this.lastUsable.get(key) ?? false;
    const enabled = Boolean(availability?.enabled);
    // Keys can carry typed text (a link draft, for example); keep only a bounded recent set.
    if (!this.lastUsable.has(key) && this.lastUsable.size >= maxRememberedAvailability) this.lastUsable.clear();
    this.lastUsable.set(key, enabled);
    return enabled;
  }

  available(action: DocxCommand | DocxEdit): boolean {
    const key = JSON.stringify(action);
    const snapshot = this.doc.snapshot;
    return this.usable(key, snapshot ? this.availabilityMemo.get(snapshot, key, () => this.host.can(action)) : this.host.can(action));
  }

  findEditorPopover(part: string): EditorPopover | null {
    return this.host.renderRoot.querySelector<EditorPopover>(`[part="${part}"]`);
  }

  trackFocusReturn(onCancel?: () => void) {
    const focus = trackDeferredFocusReturn(this.host.ownerDocument, () => {
      this.activeFocusReturns.delete(focus.cancel);
      onCancel?.();
    });
    this.activeFocusReturns.add(focus.cancel);
    return focus;
  }

  beginFocusReturn(slot: 'cancelTableFocusReturn' | 'cancelImageFocusReturn' | 'cancelInsertionFocusReturn' | 'cancelDocumentPanelFocus') {
    this[slot]?.();
    const focus = this.trackFocusReturn(() => { if (this[slot] === focus.cancel) this[slot] = null; });
    this[slot] = focus.cancel;
    return focus;
  }

  /** Hide a popover, then return focus unless the user, the session, the dialog generation or the selection moved on. */
  hideThenReturnFocus(
    popover: EditorPopover, focus: ReturnType<typeof trackDeferredFocusReturn>, session: DocxSession | null,
    selectionVersion: number | undefined, sameGeneration: () => boolean, returnToEditor: boolean, triggerSelector: string,
  ): void {
    returnFocusAfterHide(
      popover.hide({ focusTrigger: false }), focus,
      () => this.host.isConnected && this.doc.session === session && sameGeneration() && !popover.open &&
        session?.snapshot().selection.version === selectionVersion,
      () => {
        if (returnToEditor) this.host.focusEditor();
        else this.host.renderRoot.querySelector<HTMLElement>(triggerSelector)?.focus();
      },
    );
  }

  /**
   * After the next render, focus the first of `selectors` that is present when focus was dropped
   * (to the page or a now-disabled control, or with `fromDocument` to the editing surface) and `still()` holds.
   */
  recoverLostFocus(selectors: readonly string[], still: () => boolean, fromDocument = false): void {
    const owner = this.doc.session, sequence = this.doc.sourceReadSequence, doc = this.host.ownerDocument;
    if (!doc) return;
    const isLost = (): boolean => {
      const active = doc.activeElement;
      let lost = !active || active === doc.body || active === doc.documentElement || (fromDocument && Boolean(this.doc.mount?.contains(active)));
      // A composed control disables its inner element only in its own later render, so every level is checked.
      for (let level = active; level && !lost; level = level.shadowRoot?.activeElement ?? null)
        lost = Boolean(level.matches?.(':disabled')) || Boolean(level.closest?.('[disabled]'));
      return lost;
    };
    void this.host.updateComplete.then(async () => {
      if (!this.doc.commandOwnerCurrent(owner, sequence) || this.host.ownerDocument !== doc || !still() || !isLost()) return;
      for (const selector of selectors) {
        const target = this.host.renderRoot.querySelector<HTMLElement & { updateComplete?: Promise<unknown> }>(selector);
        if (!target) continue;
        if (target.updateComplete) {
          await target.updateComplete;
          if (!this.doc.commandOwnerCurrent(owner, sequence) || this.host.ownerDocument !== doc || !still() || !isLost()) return;
          if (!target.isConnected || target.hasAttribute('disabled')) continue;
        }
        target.focus();
        return;
      }
    });
  }

  canNavigate(replacing = false): boolean {
    const snapshot = this.doc.snapshot;
    return snapshot?.status === 'ready' && !snapshot.composing && snapshot.activity === null &&
      (!replacing || !snapshot.readOnly);
  }

  renderTooltip(name: ToolIcon, content = this.doc.localize(toolIcons[name].label)): TemplateResult {
    // Image replacement explains its accepted formats in the same bubble, never in a second native title tooltip.
    if (name === 'image-replace') return staticHtml`<${tooltipTag} for="tool-image-replace" top-layer
      ?disabled=${this.openPanelTrigger === 'tool-image-replace'}>${content}<br>${this.doc.localize('docxEditorReplaceImageHint')}</${tooltipTag}>`;
    return staticHtml`<${tooltipTag} for=${`tool-${name}`} content=${content} top-layer
      ?disabled=${this.openPanelTrigger === `tool-${name}`}></${tooltipTag}>`;
  }

  renderTooltips(fileTools: readonly FileTool[], includeEditing = true): TemplateResult {
    const names: readonly ToolIcon[] = includeEditing ? permanentTooltipNames : ['commands', 'outline', 'checks', 'review', 'image-replace'];
    return html`<div class="tooltips">${fileTools.map(name => this.renderTooltip(name))}
      ${names.map(name => this.renderTooltip(name))}</div>`;
  }

  intentValid(intent: CommandIntent | null): boolean {
    const snapshot = this.doc.session?.snapshot();
    return Boolean(intent && this.host.isConnected && intent.session === this.doc.session &&
      (intent.lease === null || internalDocxLeaseActive(this.doc.session, intent.lease)) &&
      snapshot?.revision?.documentId === intent.revision?.documentId && snapshot?.revision?.value === intent.revision?.value &&
      snapshot?.selection.version === intent.selectionVersion);
  }
}
