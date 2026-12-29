import { tag } from '@aceshooting/lyra-ui/utilities/prefix.js';
import { loadDocumentControls } from './editor-controls.js';
import { type EditorTools, isToolActivationKey } from './editor-tools.js';
import type { EditorCommands } from './editor-commands.js';
import type { EditorDocumentPanels } from './editor-document-panels.js';
import type { EditorFormatting } from './editor-formatting.js';
import type { EditorImageInsertion } from './editor-image-insertion.js';
import type { EditorImages } from './editor-images.js';
import type { EditorOverlays } from './editor-overlays.js';
import type { EditorSearch } from './editor-search.js';
import type { EditorTables } from './editor-tables.js';

/** Controls the open document's toolbar, panels and dialogs render, loaded on demand. */
export const documentControls = [
  'checkbox', 'color-picker', 'combobox', 'input', 'number-input', 'option', 'popover', 'select', 'swatch-picker', 'textarea',
] as const;

/**
 * Inner control events stay inside the editor, which documents only its own events: every composed
 * `lr-*` event the editor's own controls (buttons, fields, pickers, panels, tooltips, the command
 * palette, chart painters and icons) can raise. Events from consumer-slotted icons pass through.
 */
export const innerEvents = [
  'input', 'change', 'beforeinput', 'invalid',
  'lr-input', 'lr-input-settled', 'lr-change', 'lr-change-request', 'lr-show', 'lr-after-show', 'lr-hide',
  'lr-after-hide', 'lr-activate', 'lr-select', 'lr-filter', 'lr-create', 'lr-clear', 'lr-invalid',
  'lr-option-change', 'lr-options-request', 'lr-options-error', 'lr-source-error', 'lr-retry-request', 'lr-query-change',
  'lr-close', 'lr-close-request', 'lr-error', 'lr-load', 'lr-zoom-request', 'lr-zoom', 'lr-category-activate', 'lr-datum-activate',
  'lr-legend-visibility-change', 'lr-legend-visibility-change-request', 'lr-source-category-select', 'lr-source-point-select',
] as const;

export interface EditorKeyboardActions {
  readonly retainToolbarSelection: () => void;
  readonly pendingAction: () => 'new' | 'open' | null;
  readonly clearPendingAction: () => void;
  readonly effectiveDirection: () => 'ltr' | 'rtl';
  readonly showFind: () => void;
}

/** Keyboard chord dispatch, Escape layering, roving toolbar focus and inner-event containment. */
export class EditorKeyboard {
  private readonly host = this.tools.host;
  private readonly doc = this.tools.doc;

  constructor(
    private readonly tools: EditorTools,
    private readonly controllers: {
      readonly commands: EditorCommands | null;
      cancelCommandsOpening(): boolean;
      readonly search: EditorSearch | null;
      readonly formatting: EditorFormatting | null;
      readonly tables: EditorTables | null;
      readonly insertion: EditorImageInsertion | null;
      readonly images: EditorImages | null;
      readonly overlays: EditorOverlays | null;
      readonly panels: EditorDocumentPanels | null;
    },
    private readonly actions: EditorKeyboardActions,
  ) {}

  handoffImageInsertion = (event: Event): void => {
    const cancelInsert = Boolean(this.controllers.insertion?.dialogActive);
    const resetReplace = Boolean(this.controllers.images?.replacementPending);
    if (!cancelInsert && !resetReplace) return;
    const tool = event.composedPath().find((node): node is HTMLElement =>
      node instanceof HTMLElement && this.host.renderRoot.contains(node) && node.hasAttribute('data-tool-key'));
    if (!tool) return;
    if (cancelInsert && tool.getAttribute('data-tool-key') !== 'image-insert') this.controllers.insertion?.cancelImageInsertion(false);
    if (resetReplace) this.controllers.images?.resetImageReplacement();
  };

  onHostKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    const { commands, search, formatting, tables, insertion, images, overlays, panels } = this.controllers;
    const snapshot = this.doc.snapshot;
    const documentTarget = event.composedPath().some(node => node === this.doc.mount ||
      node instanceof Node && Boolean(this.doc.mount?.contains(node)));
    // The editor owns chords only while its document or its command trigger has focus.
    const mod = event.ctrlKey !== event.metaKey;
    if (!event.defaultPrevented && !event.repeat && !event.isComposing && event.keyCode !== 229 &&
        mod && !event.altKey && !event.shiftKey) {
      const key = event.key.toLowerCase();
      const commandTrigger = event.composedPath().some(node => node instanceof HTMLElement &&
        node.getAttribute('part') === 'commands-button');
      if (key === 'k' && (documentTarget || commandTrigger) && !snapshot?.composing && !snapshot?.activity) {
        event.preventDefault(); event.stopPropagation(); this.host.openCommands(); return;
      }
      if (documentTarget && !commands?.commandsOpen && key === 'f' && this.tools.canNavigate()) {
        event.preventDefault(); event.stopPropagation(); if (search) search.showFind(); else this.actions.showFind(); return;
      }
      if (documentTarget && !commands?.commandsOpen && key === 's' && this.tools.canNavigate()) {
        event.preventDefault(); event.stopPropagation(); void this.host.save(); return;
      }
    }
    // A held modifier shapes the drag itself, so Escape ends the drag whatever else is pressed.
    if (event.key === 'Escape' && overlays?.imageDrag) {
      event.preventDefault(); event.stopPropagation(); overlays.cancelImageDrag(); return;
    }
    // One press answers one layer: a held key must not run on into the prompt or the toolbar behind it.
    const escape = event.key === 'Escape' && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    if (escape && this.controllers.cancelCommandsOpening()) { event.preventDefault(); event.stopPropagation(); return; }
    if (escape && insertion?.dialogActive &&
        event.composedPath().some(node => node instanceof HTMLElement && node.getAttribute('part') === 'image-insert-dialog')) {
      event.preventDefault(); event.stopPropagation(); insertion.cancelImageInsertion(true); return;
    }
    if (escape && insertion?.waitingForActivation) insertion.cancelImageInsertion(false);
    if (escape && images?.replacementPending) images.resetImageReplacement();
    if (isToolActivationKey(event)) this.handoffImageInsertion(event);
    if (event.altKey && event.key === 'F10' && !event.repeat && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      this.actions.retainToolbarSelection();
      const targets = this.enabledToolbarButtons();
      const first = targets.find(target => target.getAttribute('data-tool-key') === 'bold') ?? targets[0];
      // Without an enabled editing tool, the first file or navigation button is the way into the toolbar.
      (first ?? this.enabledToolbarButtons(['file-actions', 'navigation-tools'].flatMap(part =>
        [...this.host.renderRoot.querySelectorAll<HTMLElement>(`[part="${part}"] > ${tag('button')}`)]))[0])?.focus();
      if (first) this.tools.toolbarKey = first.getAttribute('data-tool-key') ?? 'bold';
      return;
    }
    if ((event.isComposing || event.keyCode === 229) && event.composedPath().some(node => node instanceof HTMLElement &&
      ['table-insert-popover', 'table-format-popover', 'image-resize-popover', 'image-description-popover', 'image-insert-dialog'].includes(node.getAttribute('part') ?? ''))) return;
    if (escape && images?.imageDialog && event.composedPath().some(node => node instanceof HTMLElement &&
      node.getAttribute('part') === `image-${images.imageDialog}-popover`)) {
      event.preventDefault(); event.stopPropagation(); images.closeImageDialog(false); return;
    }
    if (escape && tables?.dialogOpen && event.composedPath().some(node => node instanceof HTMLElement &&
      node.getAttribute('part') === 'table-insert-popover')) {
      event.preventDefault();
      event.stopPropagation();
      tables.closeDialog(false);
      return;
    }
    if (escape && this.actions.pendingAction() && !this.overlayOpen()) {
      event.preventDefault();
      this.actions.clearPendingAction();
      this.host.focusEditor();
      return;
    }
    if (escape && event.composedPath().some(node => node instanceof HTMLElement &&
      node.getAttribute('part') === 'link-popover' && (node as HTMLElement & { open?: boolean }).open === true)) {
      event.preventDefault();
      formatting?.closeLinkEditor();
      return;
    }
    if (escape && search?.findOpen && event.composedPath().some(node => node instanceof HTMLElement &&
      node.getAttribute('part') === 'find')) {
      event.preventDefault();
      search.findOpen = false;
      this.host.focusEditor();
      return;
    }
    const openPanel = panels?.documentPanel ?? null;
    if (escape && openPanel && panels && event.composedPath().some(node => node instanceof HTMLElement &&
      node.getAttribute('part') === 'document-panel')) {
      event.preventDefault();
      panels.closeDocumentPanel();
      this.host.renderRoot.querySelector<HTMLElement>(`#tool-${openPanel}`)?.focus();
      return;
    }
    // A picker or panel closes itself on any Escape, so these two only record where focus goes afterwards.
    if (formatting && event.key === 'Escape' && event.composedPath().some(node => node instanceof HTMLElement &&
      ['paragraph-style', 'font-family'].includes(node.getAttribute('part') ?? '') &&
      Boolean((node as HTMLElement & { open?: boolean }).open))) {
      formatting.pickerFocusReturn = true;
      return;
    }
    // An open tool panel closes itself and returns focus to its trigger, even while its trigger keeps focus.
    if (formatting && event.key === 'Escape' && ['text-color-popover', 'highlight-popover', 'line-spacing-popover', 'table-format-popover'].some(part =>
      Boolean(this.host.renderRoot.querySelector<HTMLElement & { open?: boolean }>(`[part="${part}"]`)?.open))) {
      formatting.pickerFocusReturn = false;
      return;
    }
    const toolbarTarget = event.composedPath().find(node => node instanceof HTMLElement &&
      node.hasAttribute('data-tool-key') && this.host.renderRoot.contains(node));
    if (toolbarTarget && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey &&
      ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      const targets = this.enabledToolbarButtons();
      if (targets.length === 0) return;
      event.preventDefault();
      const current = Math.max(0, targets.indexOf(toolbarTarget as HTMLElement));
      const forward = this.actions.effectiveDirection() === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? targets.length - 1 :
        event.key === forward ? (current + 1) % targets.length : (current - 1 + targets.length) % targets.length;
      const target = targets[next];
      if (target) {
        this.tools.toolbarKey = target.getAttribute('data-tool-key') ?? 'bold';
        target.focus();
      }
      return;
    }
    // An open tooltip or popup takes Escape first (it closes without moving focus); the next Escape leaves the toolbar.
    if (escape && !this.overlayOpen() && this.tools.ownFocus()?.closest('[part="toolbar"]')) {
      event.preventDefault();
      this.doc.releaseToolbarSelection();
      this.host.focusEditor();
    }
  };

  /** Contains an event raised by one of the editor's own shadow-tree controls; slotted light-DOM content keeps its events. */
  stopInnerEvent = (event: Event): void => {
    let node = event.composedPath()[0] as Node | undefined;
    for (let depth = 0; node && depth < 64; depth++) {
      const root = node.getRootNode();
      if (root === this.host.renderRoot) { event.stopPropagation(); return; }
      node = (root as Partial<ShadowRoot>).host;
    }
  };

  /** Whether one of the editor's own popups (a tooltip, panel, picker list or the command palette) is open and owns Escape. */
  private overlayOpen(): boolean {
    if (this.controllers.commands?.commandsOpen) return true;
    const selector = ['tooltip', 'popover', 'select', 'combobox', 'color-picker'].map(name => tag(name)).join(', ');
    for (const node of this.host.renderRoot.querySelectorAll?.(selector) ?? [])
      if ((node as Element & { open?: unknown }).open === true) return true;
    return false;
  }

  /** A trigger's tooltip would otherwise cover its open panel and take Escape from it. */
  onToolbarPanelShow = (event: Event): void => {
    const panel = event.target as Element | null;
    if (panel?.localName !== tag('popover') || event.defaultPrevented) return;
    // Retries a document control whose earlier load failed; a no-op once they are defined.
    void loadDocumentControls(...documentControls);
    this.tools.openPanelTrigger = panel.querySelector(':scope > [slot="trigger"]')?.id ?? null;
    for (const tooltip of this.host.renderRoot.querySelectorAll<HTMLElement & { open: boolean; hide(): Promise<void> }>(tag('tooltip')))
      if (tooltip.open) void tooltip.hide();
  };

  onToolbarPanelHidden = (event: Event): void => {
    const panel = event.target as Element | null;
    if (panel?.localName === tag('popover') && panel.querySelector(':scope > [slot="trigger"]')?.id === this.tools.openPanelTrigger)
      this.tools.openPanelTrigger = null;
  };

  onToolbarFocusIn = (event: FocusEvent): void => {
    const target = event.composedPath().find(node => node instanceof HTMLElement &&
      node.hasAttribute('data-tool-key') && this.host.renderRoot.contains(node)) as HTMLElement | undefined;
    if (target) this.tools.toolbarKey = target.getAttribute('data-tool-key') ?? 'bold';
  };

  enabledToolbarButtons(
    buttons: Iterable<HTMLElement> = this.host.renderRoot.querySelectorAll<HTMLElement>('[data-tool-key]'),
  ): HTMLElement[] {
    return [...buttons]
      .filter(button => !button.hasAttribute('disabled') && !button.hidden && !button.inert &&
        !button.closest('[inert]') && button.getAttribute('aria-hidden') !== 'true');
  }
}
