import { own, type LyraGenEditStringKey } from './gen-view-helpers.js';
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
  localize(key: LyraGenEditStringKey): string;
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

function focusableToolbarButtons(toolbar: HTMLElement): HTMLButtonElement[] {
  return [...toolbar.querySelectorAll<HTMLButtonElement>('button')].filter(button => !button.disabled);
}

/** Manages opt-in direct-manipulation toolbars attached to rendered dashboard panels. */
export class PanelEditController {
  private readonly bars = new Map<string, HTMLElement>();
  private targets = new Map<string, EditablePanelTarget>();
  private currentCtx?: GenViewEditContext;
  private editingNodeId?: string;
  private focusInputNodeId?: string;
  private restoreButtonNodeId?: string;
  private lastSurfaceKey?: string;

  /** Detach all edit toolbars and clear transient inline-edit state. */
  clear(): void {
    for (const bar of this.bars.values()) bar.remove();
    this.bars.clear();
    this.targets.clear();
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
    const surfaceKey = `${ctx.view.surfaceId}:${ctx.view.revision}`;
    if (this.lastSurfaceKey !== surfaceKey) {
      this.editingNodeId = undefined;
      this.focusInputNodeId = undefined;
      this.restoreButtonNodeId = undefined;
      this.lastSurfaceKey = surfaceKey;
    }
    const targets = collectEditablePanels(ctx.view, ctx.catalog);
    this.targets = targets;
    if (this.editingNodeId && !targets.has(this.editingNodeId)) this.editingNodeId = undefined;

    for (const [id, bar] of [...this.bars]) {
      const record = ctx.nodes.get(id);
      if (!targets.has(id) || !record?.ready) {
        bar.remove();
        this.bars.delete(id);
      }
    }

    for (const [id, target] of targets) {
      const record = ctx.nodes.get(id);
      if (!record?.ready || record.node.type === LYRA_GEN_ISOLATED_TYPE) continue;
      let bar = this.bars.get(id);
      if (!bar) {
        bar = ctx.ownerDocument.createElement('div');
        bar.setAttribute('part', 'edit-controls');
        bar.setAttribute('role', 'toolbar');
        bar.dataset['genEditFor'] = id;
        bar.addEventListener('keydown', event => this.onToolbarKeydown(bar!, event));
        this.bars.set(id, bar);
      }
      if (target.usesActionsSlot) bar.setAttribute('slot', 'actions');
      else bar.removeAttribute('slot');
      const toolbarLabel = target.currentTitle
        ? `${ctx.localize('genViewEditToolbar')}: ${target.currentTitle}`
        : ctx.localize('genViewEditToolbar');
      bar.setAttribute('aria-label', toolbarLabel);
      this.renderToolbarContents(ctx, bar, target);
      const host = record.childMount ?? record.element;
      if (bar.parentNode !== host) host.prepend(bar);
    }

    if (this.focusInputNodeId) {
      const input = this.bars.get(this.focusInputNodeId)?.querySelector<HTMLInputElement>('[part="edit-title-input"]');
      this.focusInputNodeId = undefined;
      input?.focus();
      input?.select();
    } else if (this.restoreButtonNodeId) {
      const button = this.bars.get(this.restoreButtonNodeId)?.querySelector<HTMLButtonElement>('[part~="edit-title"]');
      this.restoreButtonNodeId = undefined;
      button?.focus();
    }
  }

  private onToolbarKeydown(bar: HTMLElement, event: KeyboardEvent): void {
    const ctx = this.currentCtx;
    if (!ctx || bar.dataset['genEditMode'] === 'title') return;
    const buttons = focusableToolbarButtons(bar);
    if (buttons.length === 0) return;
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
      buttons[nextIndex]!.focus();
    }
  }

  private renderToolbarContents(ctx: GenViewEditContext, bar: HTMLElement, target: EditablePanelTarget): void {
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
        return;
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

      input.addEventListener('keydown', event => {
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
      return;
    }

    const expectedCount = target.canEditTitle ? 4 : 3;
    if (bar.dataset['genEditMode'] === 'actions' && bar.children.length === expectedCount) {
      const earlier = bar.querySelector<HTMLButtonElement>('[part~="edit-move-earlier"]');
      const later = bar.querySelector<HTMLButtonElement>('[part~="edit-move-later"]');
      const titleBtn = bar.querySelector<HTMLButtonElement>('[part~="edit-title"]');
      const remove = bar.querySelector<HTMLButtonElement>('[part~="edit-remove"]');
      if (earlier) { earlier.disabled = !target.prevSiblingId; this.labelButton(earlier, ctx.localize('genViewEditMoveEarlier'), false); }
      if (later) { later.disabled = !target.nextSiblingId; this.labelButton(later, ctx.localize('genViewEditMoveLater'), false); }
      if (titleBtn) this.labelButton(titleBtn, ctx.localize('genViewEditTitle'), false);
      if (remove) this.labelButton(remove, ctx.localize('genViewEditRemove'), false);
      return;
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
