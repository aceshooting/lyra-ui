import type { LyraGenEditStringKey } from './gen-view-helpers.js';
import { own } from './json-bytes.js';
import { LYRA_GEN_ISOLATED_TYPE } from './isolation.js';
import type { RenderedNode } from './rendered-node.js';
import type { LyraGenPatch, LyraGenPatchOperation } from './runtime.js';
import type { LyraGenCatalog, LyraGenNode, LyraGenView } from './types.js';


/** `lr-gen-patch-request` detail: a revision-checked patch proposal from opt-in direct-manipulation editing. */
export interface LyraGenPatchRequest {
  readonly surfaceId: string;
  readonly revision: number;
  readonly patch: LyraGenPatch;
}

export interface EditablePanelTarget {
  readonly node: LyraGenNode;
  readonly parentId: string;
  readonly prevSiblingId?: string;
  readonly nextSiblingId?: string;
  readonly canEditTitle: boolean;
  readonly currentTitle: string;
  readonly maxTitleLength: number;
  readonly usesActionsSlot: boolean;
}

export interface GenViewEditContext {
  readonly ownerDocument: Document;
  readonly editable: boolean;
  readonly rtl: boolean;
  readonly view: LyraGenView | undefined;
  readonly catalog: LyraGenCatalog | undefined;
  readonly nodes: ReadonlyMap<string, RenderedNode>;
  localize(key: LyraGenEditStringKey, values?: Record<string, string | number>): string;
  activeElement?(): Element | null;
  canEmit(): boolean;
  emitPatch(request: LyraGenPatchRequest): void;
}

const isPanelRole = (node: LyraGenNode, catalog: LyraGenCatalog): boolean =>
  node.type === 'panel' || own(catalog.components, node.type)?.tag === 'lr-widget';

/** Find direct-manipulation panel targets in an accepted view, skipping repeat-instantiated subtrees. */
function collectEditablePanels(view: LyraGenView, catalog: LyraGenCatalog): Map<string, EditablePanelTarget> {
  const targets = new Map<string, EditablePanelTarget>();
  const visit = (parent: LyraGenNode): void => {
    if (parent.repeat || !parent.children?.length) return;
    const panelChildren = parent.children.filter(child => child.type !== LYRA_GEN_ISOLATED_TYPE && isPanelRole(child, catalog));
    panelChildren.forEach((child, index) => {
      const definition = own(catalog.components, child.type);
      const labelSchema = own(definition?.properties, 'label');
      const canEditTitle = labelSchema !== undefined && 'type' in labelSchema && labelSchema.type === 'string';
      const maxTitleLength = canEditTitle && 'maxLength' in labelSchema && typeof labelSchema.maxLength === 'number' ? labelSchema.maxLength : 256;
      const rawLabel = own(child.props, 'label');
      const currentTitle = typeof rawLabel === 'string' ? rawLabel : '';
      const prev = index > 0 ? panelChildren[index - 1]!.id : undefined;
      const next = index < panelChildren.length - 1 ? panelChildren[index + 1]!.id : undefined;
      targets.set(child.id, {
        node: child,
        parentId: parent.id,
        ...(prev ? { prevSiblingId: prev } : {}),
        ...(next ? { nextSiblingId: next } : {}),
        canEditTitle,
        currentTitle,
        maxTitleLength,
        usesActionsSlot: definition?.tag === 'lr-widget',
      });
    });
    for (const child of parent.children) visit(child);
  };
  visit(view.root);
  return targets;
}

function buildPatchRequest(view: LyraGenView, operation: LyraGenPatchOperation): LyraGenPatchRequest {
  const patch: LyraGenPatch = Object.freeze({
    surfaceId: view.surfaceId,
    expectedRevision: view.revision,
    operations: Object.freeze([Object.freeze(operation)]),
  });
  return Object.freeze({ surfaceId: view.surfaceId, revision: view.revision, patch });
}

const ACTION_PARTS = ['edit-move-earlier', 'edit-move-later', 'edit-title', 'edit-remove'] as const;

function actionPartOf(button: HTMLButtonElement | undefined): string | undefined {
  if (!button) return undefined;
  const part = button.getAttribute('part') ?? '';
  return ACTION_PARTS.find(token => part.split(/\s+/u).includes(token));
}

function focusableToolbarButtons(toolbar: HTMLElement): HTMLButtonElement[] {
  return [...toolbar.querySelectorAll<HTMLButtonElement>('button')].filter(button => !button.disabled);
}

/** Manages opt-in direct-manipulation toolbars attached to rendered dashboard panels. */
export class PanelEditController {
  private readonly bars = new Map<string, HTMLElement>();
  private readonly activeActions = new Map<string, string>();
  private targets = new Map<string, EditablePanelTarget>();
  private lastTargetOrder: string[] = [];
  private currentCtx?: GenViewEditContext;
  private editingNodeId?: string;
  private focusInputNodeId?: string;
  private restoreButtonNodeId?: string;
  private lastSurfaceKey?: string;

  /** Detach all edit toolbars and clear transient inline-edit state. */
  clear(): void {
    for (const bar of this.bars.values()) bar.remove();
    this.bars.clear();
    this.activeActions.clear();
    this.targets.clear();
    this.lastTargetOrder = [];
    this.currentCtx = undefined;
    this.editingNodeId = undefined;
    this.focusInputNodeId = undefined;
    this.restoreButtonNodeId = undefined;
    this.lastSurfaceKey = undefined;
  }

  /** Return the mounted edit toolbar for a panel id so `placeChildren` can retain it in place. */
  toolbarFor(nodeId: string): HTMLElement | undefined {
    return this.bars.get(nodeId);
  }

  /** Reconcile direct-manipulation toolbars onto rendered dashboard panels. */
  sync(ctx: GenViewEditContext): void {
    this.currentCtx = ctx;
    if (!ctx.editable || !ctx.view || !ctx.catalog) {
      this.clear();
      return;
    }
    const active = ctx.activeElement ? ctx.activeElement() : ctx.ownerDocument.activeElement;
    const surfaceKey = `${ctx.view.surfaceId}:${ctx.view.revision}`;
    let closedFocusedEditorId: string | undefined;
    if (this.lastSurfaceKey !== surfaceKey) {
      if (this.editingNodeId && active && this.bars.get(this.editingNodeId)?.contains(active)) {
        closedFocusedEditorId = this.editingNodeId;
      }
      this.editingNodeId = undefined;
      this.focusInputNodeId = undefined;
      this.restoreButtonNodeId = closedFocusedEditorId;
      this.lastSurfaceKey = surfaceKey;
    }
    const targets = collectEditablePanels(ctx.view, ctx.catalog);
    this.targets = targets;
    if (this.editingNodeId && !targets.has(this.editingNodeId)) this.editingNodeId = undefined;

    let removedFocusedIndex = -1;
    for (const [id, bar] of [...this.bars]) {
      const record = ctx.nodes.get(id);
      if (!targets.has(id) || !record?.ready) {
        if (active && bar.contains(active) && removedFocusedIndex < 0) {
          removedFocusedIndex = this.lastTargetOrder.indexOf(id);
        }
        bar.remove();
        this.bars.delete(id);
        this.activeActions.delete(id);
      }
    }

    let rescueButton: HTMLButtonElement | undefined;
    const targetOrder: string[] = [];
    for (const [id, target] of targets) {
      const record = ctx.nodes.get(id);
      if (!record?.ready || record.node.type === LYRA_GEN_ISOLATED_TYPE) continue;
      targetOrder.push(id);
      let bar = this.bars.get(id);
      if (!bar) {
        bar = ctx.ownerDocument.createElement('div');
        bar.setAttribute('part', 'edit-controls');
        bar.setAttribute('role', 'toolbar');
        bar.dataset['genEditFor'] = id;
        bar.addEventListener('keydown', event => this.onToolbarKeydown(bar!, event));
        bar.addEventListener('focusin', event => this.onToolbarFocusIn(bar!, id, event));
        this.bars.set(id, bar);
      }
      if (target.usesActionsSlot) bar.setAttribute('slot', 'actions');
      else bar.removeAttribute('slot');
      const baseLabel = ctx.localize('genViewEditToolbar');
      const toolbarLabel = target.currentTitle
        ? ctx.localize('genViewEditToolbarNamed', { label: baseLabel, title: target.currentTitle })
        : baseLabel;
      bar.setAttribute('aria-label', toolbarLabel);
      const rescued = this.renderToolbarContents(ctx, bar, target, active);
      if (rescued) rescueButton = rescued;
      const host = record.childMount ?? record.element;
      if (bar.parentNode !== host) host.prepend(bar);
    }
    this.lastTargetOrder = targetOrder;

    if (this.focusInputNodeId) {
      const input = this.bars.get(this.focusInputNodeId)?.querySelector<HTMLInputElement>('[part="edit-title-input"]');
      this.focusInputNodeId = undefined;
      input?.focus();
      input?.select();
      return;
    }
    if (this.restoreButtonNodeId) {
      const restoreId = this.restoreButtonNodeId;
      this.restoreButtonNodeId = undefined;
      const restoreBar = this.bars.get(restoreId);
      const button = restoreBar?.querySelector<HTMLButtonElement>('[part~="edit-title"]')
        ?? (restoreBar ? focusableToolbarButtons(restoreBar)[0] : undefined);
      if (restoreBar && button) {
        this.syncToolbarTabindex(restoreBar, restoreId, button);
        button.focus({ preventScroll: true });
        return;
      }
    }
    if (rescueButton) {
      rescueButton.focus({ preventScroll: true });
    } else if (removedFocusedIndex >= 0 && targetOrder.length > 0) {
      const neighborIndex = Math.min(removedFocusedIndex, targetOrder.length - 1);
      const neighborId = targetOrder[neighborIndex]!;
      const neighborBar = this.bars.get(neighborId);
      const targetButton = neighborBar ? this.activeToolbarButton(neighborBar, neighborId) : undefined;
      targetButton?.focus({ preventScroll: true });
    }
  }

  private onToolbarFocusIn(bar: HTMLElement, id: string, event: FocusEvent): void {
    if (bar.dataset['genEditMode'] !== 'actions') return;
    const target = event.target as Element | null;
    if (target?.tagName === 'BUTTON' && !(target as HTMLButtonElement).disabled) {
      this.syncToolbarTabindex(bar, id, target as HTMLButtonElement);
    }
  }

  private activeToolbarButton(bar: HTMLElement, id: string): HTMLButtonElement | undefined {
    const enabled = focusableToolbarButtons(bar);
    if (!enabled.length) return undefined;
    const saved = this.activeActions.get(id);
    return (saved ? enabled.find(button => actionPartOf(button) === saved) : undefined) ?? enabled[0];
  }

  private syncToolbarTabindex(bar: HTMLElement, id: string, preferred?: HTMLButtonElement): HTMLButtonElement | undefined {
    const buttons = [...bar.querySelectorAll<HTMLButtonElement>('button')];
    const enabled = buttons.filter(button => !button.disabled);
    const chosen = (preferred && !preferred.disabled ? preferred : undefined)
      ?? this.activeToolbarButton(bar, id)
      ?? enabled[0];
    for (const button of buttons) {
      button.tabIndex = button === chosen ? 0 : -1;
    }
    const part = actionPartOf(chosen);
    if (part) this.activeActions.set(id, part);
    return chosen;
  }

  private onToolbarKeydown(bar: HTMLElement, event: KeyboardEvent): void {
    const ctx = this.currentCtx;
    if (!ctx || bar.dataset['genEditMode'] === 'title') return;
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) return;
    const buttons = focusableToolbarButtons(bar);
    const current = buttons.indexOf(event.target as HTMLButtonElement);
    if (current < 0) return;
    const forwardKey = ctx.rtl ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey = ctx.rtl ? 'ArrowRight' : 'ArrowLeft';
    let nextIndex = -1;
    if (event.key === forwardKey) nextIndex = (current + 1) % buttons.length;
    else if (event.key === backwardKey) nextIndex = (current - 1 + buttons.length) % buttons.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = buttons.length - 1;
    if (nextIndex >= 0) {
      event.preventDefault();
      const targetButton = buttons[nextIndex]!;
      const id = bar.dataset['genEditFor'] ?? '';
      this.syncToolbarTabindex(bar, id, targetButton);
      targetButton.focus();
    }
  }

  private renderToolbarContents(
    ctx: GenViewEditContext,
    bar: HTMLElement,
    target: EditablePanelTarget,
    active: Element | null,
  ): HTMLButtonElement | undefined {
    const doc = ctx.ownerDocument;
    const id = target.node.id;
    const isEditing = this.editingNodeId === id && target.canEditTitle;

    if (isEditing) {
      if (bar.dataset['genEditMode'] === 'title') {
        const input = bar.querySelector<HTMLInputElement>('[part="edit-title-input"]');
        const saveBtn = bar.querySelector<HTMLButtonElement>('[part~="edit-title-save"]');
        const cancelBtn = bar.querySelector<HTMLButtonElement>('[part~="edit-title-cancel"]');
        if (input) input.setAttribute('aria-label', ctx.localize('genViewEditTitleInput'));
        if (saveBtn) this.labelButton(saveBtn, ctx.localize('genViewEditTitleSave'), true);
        if (cancelBtn) this.labelButton(cancelBtn, ctx.localize('genViewEditTitleCancel'), true);
        return undefined;
      }
      bar.dataset['genEditMode'] = 'title';
      const input = doc.createElement('input');
      input.type = 'text';
      input.setAttribute('part', 'edit-title-input');
      input.setAttribute('aria-label', ctx.localize('genViewEditTitleInput'));
      input.maxLength = target.maxTitleLength;
      input.value = target.currentTitle;

      const commit = (): void => {
        const liveCtx = this.currentCtx;
        const liveTarget = this.targets.get(id);
        if (!liveCtx?.view || !liveTarget) return;
        const trimmed = input.value.trim();
        if (!trimmed || trimmed.length > liveTarget.maxTitleLength) return;
        this.editingNodeId = undefined;
        this.restoreButtonNodeId = id;
        if (trimmed !== liveTarget.currentTitle && liveCtx.canEmit()) {
          liveCtx.emitPatch(buildPatchRequest(liveCtx.view, { op: 'set', nodeId: id, prop: 'label', value: trimmed }));
        }
        this.sync(liveCtx);
      };
      const cancel = (): void => {
        const liveCtx = this.currentCtx;
        this.editingNodeId = undefined;
        this.restoreButtonNodeId = id;
        if (liveCtx) this.sync(liveCtx);
      };

      input.addEventListener('input', event => { event.stopPropagation(); });
      input.addEventListener('change', event => { event.stopPropagation(); });
      input.addEventListener('keydown', event => {
        if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.repeat) return;
        if (event.key === 'Enter') {
          event.preventDefault();
          event.stopPropagation();
          commit();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          cancel();
        }
      });

      const saveBtn = this.makeButton(doc, 'edit-action edit-title-save', ctx.localize('genViewEditTitleSave'), ctx.localize('genViewEditTitleSave'), false, commit);
      const cancelBtn = this.makeButton(doc, 'edit-action edit-title-cancel', ctx.localize('genViewEditTitleCancel'), ctx.localize('genViewEditTitleCancel'), false, cancel);
      bar.replaceChildren(input, saveBtn, cancelBtn);
      return undefined;
    }

    const expectedCount = target.canEditTitle ? 4 : 3;
    if (bar.dataset['genEditMode'] === 'actions' && bar.children.length === expectedCount) {
      const earlier = bar.querySelector<HTMLButtonElement>('[part~="edit-move-earlier"]');
      const later = bar.querySelector<HTMLButtonElement>('[part~="edit-move-later"]');
      const titleBtn = bar.querySelector<HTMLButtonElement>('[part~="edit-title"]');
      const remove = bar.querySelector<HTMLButtonElement>('[part~="edit-remove"]');
      const earlierDisabling = Boolean(earlier && active === earlier && !target.prevSiblingId);
      const laterDisabling = Boolean(later && active === later && !target.nextSiblingId);
      if (earlier) { earlier.disabled = !target.prevSiblingId; this.labelButton(earlier, ctx.localize('genViewEditMoveEarlier'), false); }
      if (later) { later.disabled = !target.nextSiblingId; this.labelButton(later, ctx.localize('genViewEditMoveLater'), false); }
      if (titleBtn) this.labelButton(titleBtn, ctx.localize('genViewEditTitle'), false);
      if (remove) this.labelButton(remove, ctx.localize('genViewEditRemove'), false);
      if (earlierDisabling) return this.syncToolbarTabindex(bar, id, later && !later.disabled ? later : undefined);
      if (laterDisabling) return this.syncToolbarTabindex(bar, id, earlier && !earlier.disabled ? earlier : undefined);
      const focusedButton = active && bar.contains(active) && active.tagName === 'BUTTON' ? active as HTMLButtonElement : undefined;
      this.syncToolbarTabindex(bar, id, focusedButton);
      return undefined;
    }

    bar.dataset['genEditMode'] = 'actions';
    const items: HTMLElement[] = [];

    items.push(this.makeButton(
      doc,
      'edit-action edit-move-earlier',
      ctx.localize('genViewEditMoveEarlier'),
      '↑',
      !target.prevSiblingId,
      () => {
        const liveCtx = this.currentCtx;
        const liveTarget = this.targets.get(id);
        if (!liveCtx?.view || !liveTarget?.prevSiblingId || !liveCtx.canEmit()) return;
        liveCtx.emitPatch(buildPatchRequest(liveCtx.view, { op: 'move', nodeId: id, parentId: liveTarget.parentId, before: liveTarget.prevSiblingId }));
      },
    ));

    items.push(this.makeButton(
      doc,
      'edit-action edit-move-later',
      ctx.localize('genViewEditMoveLater'),
      '↓',
      !target.nextSiblingId,
      () => {
        const liveCtx = this.currentCtx;
        const liveTarget = this.targets.get(id);
        if (!liveCtx?.view || !liveTarget?.nextSiblingId || !liveCtx.canEmit()) return;
        liveCtx.emitPatch(buildPatchRequest(liveCtx.view, { op: 'move', nodeId: id, parentId: liveTarget.parentId, after: liveTarget.nextSiblingId }));
      },
    ));

    if (target.canEditTitle) {
      items.push(this.makeButton(
        doc,
        'edit-action edit-title',
        ctx.localize('genViewEditTitle'),
        '✎',
        false,
        () => {
          const liveCtx = this.currentCtx;
          this.editingNodeId = id;
          this.focusInputNodeId = id;
          if (liveCtx) this.sync(liveCtx);
        },
      ));
    }

    items.push(this.makeButton(
      doc,
      'edit-action edit-remove',
      ctx.localize('genViewEditRemove'),
      '×',
      false,
      () => {
        const liveCtx = this.currentCtx;
        if (!liveCtx?.view || !liveCtx.canEmit()) return;
        liveCtx.emitPatch(buildPatchRequest(liveCtx.view, { op: 'remove', nodeId: id }));
      },
    ));

    bar.replaceChildren(...items);
    this.syncToolbarTabindex(bar, id);
    return undefined;
  }

  private labelButton(button: HTMLButtonElement, label: string, isText: boolean): void {
    button.setAttribute('aria-label', label);
    button.title = label;
    if (isText) button.textContent = label;
  }

  private makeButton(
    doc: Document,
    part: string,
    label: string,
    glyph: string,
    disabled: boolean,
    onClick: () => void,
  ): HTMLButtonElement {
    const button = doc.createElement('button');
    button.type = 'button';
    button.setAttribute('part', part);
    button.setAttribute('aria-label', label);
    button.title = label;
    button.disabled = disabled;
    const isTextButton = glyph === label;
    if (isTextButton) {
      button.textContent = label;
    } else {
      const icon = doc.createElement('span');
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = glyph;
      button.appendChild(icon);
    }
    button.addEventListener('click', event => {
      event.stopPropagation();
      onClick();
    });
    return button;
  }
}
