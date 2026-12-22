import { nothing, render, type RootPart } from 'lit';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { repeat } from 'lit/directives/repeat.js';
import { composedParentElement, deepActiveElementIn } from '../../../internal/active-element.js';
import { tag } from '../../../internal/prefix.js';
import { VIRTUAL_LIST_ROW_ATTRIBUTE } from './virtual-list-attributes.js';
import type { LyraVirtualListRowProjection } from './virtual-list-types.js';
import { domKeyToken, rowIdentity, type VirtualListKey } from './virtual-list-measurements.js';

/** lit-html binds attribute VALUES, never attribute NAMES, and the reserved row attribute is
 *  derived from `tag()` rather than typed out — so the light template splices it in as a static
 *  value. It is a module-level constant on purpose: `lit/static-html.js` caches a call site's
 *  expanded template by static-value identity, and a fresh `unsafeStatic()` per render would miss
 *  that cache on every frame. */
const ROW_ATTRIBUTE_STATIC = unsafeStatic(VIRTUAL_LIST_ROW_ATTRIBUTE);

/** Text of the trailing comment node that bounds the light-DOM render part. */
const PROJECTION_ANCHOR_MARKER = `${tag('virtual-list')}-projection`;

export interface RenderedWindowEntry<T> {
  readonly item: T;
  readonly index: number;
  readonly identity: string;
  readonly key: VirtualListKey;
}

export interface VirtualListProjectionHost<T> extends HTMLElement {
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly rowProjection: LyraVirtualListRowProjection;
  readonly renderItem: (item: T, index: number) => unknown;
}

export interface VirtualListProjectionDeps<T> {
  readonly itemCount: () => number;
  readonly isIndexed: () => boolean;
  readonly isUniformUnkeyed: () => boolean;
  readonly itemAt: (index: number) => T;
  readonly keyOf: (item: T, index: number) => VirtualListKey;
  readonly indexByIdentity: (identity: string) => number | undefined;
  readonly renderRange: () => readonly [number, number];
}

/**
 * Owns `row-projection="light"` light-DOM rendering / teardown and focus-retention commit
 * bracketing for `<lr-virtual-list>`.
 */
export class VirtualListProjectionController<T> {
  private readonly host: VirtualListProjectionHost<T>;
  private readonly deps: VirtualListProjectionDeps<T>;
  /** The internal identity each mounted `[part="row"]` wrapper was rendered for. */
  private readonly rowIdentityByElement = new WeakMap<Element, string>();
  /** lit-html caches the light-DOM root part on this trailing marker. */
  private projectionAnchor?: Comment;
  private projectionPart?: RootPart;
  /**
   * `@lit-labs/ssr` renders the shadow window without a DOM commit. Projecting on the server would
   * leave that window empty. `seedFirstRenderState()` enables projection on connect for fresh
   * mounts and one task after the first render for hydration.
   */
  projectionDeferred = true;
  /** A blur during a keyed move can be transient. */
  private _committingRows = false;
  private rowCommitFocus: Element | null = null;

  constructor(host: VirtualListProjectionHost<T>, deps: VirtualListProjectionDeps<T>) {
    this.host = host;
    this.deps = deps;
  }

  get active(): boolean {
    return !this.projectionDeferred && this.host.rowProjection === 'light';
  }

  get committingRows(): boolean {
    return this._committingRows;
  }

  recordRowIdentity(element: Element, identity: string): void {
    this.rowIdentityByElement.set(element, identity);
  }

  /**
   * Both sides key slots by row identity, so reordering preserves assignments. Slot names match
   * literally, including spaces and colons. The prefix avoids the default slot.
   */
  rowSlotName(identity: string): string {
    return `${tag('virtual-list')}-row-${identity}`;
  }

  /**
   * Slotted rows must be direct host children. A trailing anchor bounds Lit's part so it preserves
   * existing server children and later appends. `host: this.host` gives method listeners the same
   * receiver as in shadow mode.
   */
  syncRowProjection(windowed: readonly RenderedWindowEntry<T>[]): void {
    if (!this.active || !this.host.isConnected) {
      if (this.projectionAnchor !== undefined) this.teardownRowProjection();
      return;
    }
    const anchor = this.ensureProjectionAnchor();
    this.commitRows(() => {
      this.projectionPart = render(this.renderProjectedRows(windowed), this.host, {
        renderBefore: anchor,
        host: this.host,
      });
    });
  }

  /**
   * Render `nothing` to detach directives before removing the start marker and anchor. Lit
   * caches its root part on `renderBefore`, so discarding the anchor starts the next
   * projection fresh. Consumer children, measurements and scroll state survive reconnects.
   * Projected row DOM state does not.
   */
  teardownRowProjection(): void {
    const anchor = this.projectionAnchor;
    const part = this.projectionPart;
    this.projectionAnchor = undefined;
    this.projectionPart = undefined;
    if (anchor === undefined) return;
    if (part !== undefined) {
      const container = anchor.parentNode;
      if (container !== null) {
        render(nothing, container as HTMLElement, {
          renderBefore: anchor,
          host: this.host,
        });
      }
      const start = part.startNode;
      start?.parentNode?.removeChild(start);
    }
    anchor.parentNode?.removeChild(anchor);
  }

  /** Follow slots back to this list's shadow row, including from projected content. */
  rowContaining(node: EventTarget | null): Element | null {
    if (!node || typeof (node as Element).getAttribute !== 'function') return null;
    for (
      let current: Element | null = node as Element;
      current && current !== this.host;
      current = composedParentElement(current)
    ) {
      if (current.getAttribute('part') === 'row' && current.getRootNode() === this.host.renderRoot) {
        return current;
      }
    }
    return null;
  }

  /**
   * Retain focus outside the window. Array identities follow moves in O(1) until removed. Indexed
   * and uniform-unkeyed identities resolve in O(1) from the row's index and verified identity.
   */
  focusedRowOutsideWindow(includeInside = false): number {
    const node = this.rowContaining(deepActiveElementIn(this.host.ownerDocument));
    if (!node) return -1;
    const n = this.deps.itemCount();
    let index: number;
    if (this.deps.isIndexed()) {
      index = Number(node.getAttribute('data-row-index'));
      if (
        !Number.isInteger(index) ||
        index < 0 ||
        index >= n ||
        node.getAttribute('data-row-key') !==
          domKeyToken(this.deps.keyOf(this.deps.itemAt(index), index))
      ) {
        return -1;
      }
    } else if (this.deps.isUniformUnkeyed()) {
      index = Number(node.getAttribute('data-row-index'));
      if (
        !Number.isInteger(index) ||
        index < 0 ||
        index >= n ||
        this.rowIdentityByElement.get(node) !== rowIdentity(domKeyToken(index), 0)
      ) {
        return -1;
      }
    } else {
      const identity = this.rowIdentityByElement.get(node);
      index = identity === undefined ? -1 : (this.deps.indexByIdentity(identity) ?? -1);
      if (index < 0 || index >= n) return -1;
    }
    const [renderStart, renderEnd] = this.deps.renderRange();
    return includeInside || index < renderStart || index > renderEnd ? index : -1;
  }

  /**
   * Moving a focused node in either projection drops focus synchronously. Restore the control after
   * commit without scrolling the retained row into view.
   */
  beginRowCommit(): void {
    const active = deepActiveElementIn(this.host.ownerDocument);
    this.rowCommitFocus = active && this.rowContaining(active) ? active : null;
    this._committingRows = true;
  }

  endRowCommit(): void {
    const focused = this.rowCommitFocus;
    this.rowCommitFocus = null;
    this._committingRows = false;
    if (!focused?.isConnected) return;
    const ownerDocument = this.host.ownerDocument;
    const now = deepActiveElementIn(ownerDocument);
    const dropped =
      now === null || now === ownerDocument.body || now === ownerDocument.documentElement;
    if (!dropped || !this.rowContaining(focused)) return;
    (focused as HTMLElement).focus({ preventScroll: true });
  }

  commitRows(commit: () => void): void {
    this.beginRowCommit();
    try {
      commit();
    } finally {
      this.endRowCommit();
    }
  }

  private ensureProjectionAnchor(): Comment {
    const existing = this.projectionAnchor;
    if (
      existing !== undefined &&
      existing.parentNode === this.host &&
      existing.ownerDocument === this.host.ownerDocument
    ) {
      return existing;
    }
    if (existing !== undefined) this.teardownRowProjection();
    const anchor = this.host.ownerDocument.createComment(PROJECTION_ANCHOR_MARKER);
    this.host.append(anchor);
    this.projectionAnchor = anchor;
    this.projectionPart = undefined;
    return anchor;
  }

  private renderProjectedRows(windowed: readonly RenderedWindowEntry<T>[]): unknown {
    return repeat(
      windowed,
      (w) => w.identity,
      (w) => staticHtml`<div
          ${ROW_ATTRIBUTE_STATIC}
          slot=${this.rowSlotName(w.identity)}
          data-row-index=${w.index}
          data-row-key=${domKeyToken(w.key)}
        >${this.host.renderItem(w.item, w.index)}</div>`,
    );
  }
}
