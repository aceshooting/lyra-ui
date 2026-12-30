import { html, nothing, svg, type TemplateResult, type PropertyValues } from 'lit';
import { guard } from 'lit/directives/guard.js';
import { repeat } from 'lit/directives/repeat.js';
import { styleMap } from '../../../internal/style-map.js';
import { nextId } from '../../../internal/a11y.js';
import { hullPathD, hullCentroidX, hullTopY } from './graph-hull.js';
import { finiteRange } from '../../../internal/numbers.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { admittedLinkDash, EXPAND_BADGE_OFFSET, EXPAND_BADGE_R, ownGraphText, sanitizeNodeColor, shapeHalfSide } from './graph-model.js';
import { hasD3Force, type D3Modules } from './graph-loader.js';
import type { GraphHost, GraphMessages } from './graph-host.js';
import { type GraphScene, type SimNode, FOCUS_HALO_PADDING, HULL_PADDING, NODE_LABEL_MIN_ZOOM, identitySet } from './graph-scene.js';
import type { GraphViewport } from './graph-viewport.js';
import type { GraphActions } from './graph-actions.js';

// WebKit does not pointer-hit-test a mathematically zero-length SVG line. A sub-pixel segment
// preserves the circular target created by the round, zoom-compensated 24px stroke in every engine.
const NODE_HIT_SEGMENT_HALF = 0.5;
function normalizeLinkDash(dash: unknown): string | undefined {
  return admittedLinkDash(dash)?.join(' ');
}

/** A square, centered on the origin, side ~= 1.772 * r (area-matched to the circle of radius r). */
function squarePath(r: number): string {
  const s = shapeHalfSide(r);
  return `M ${-s} ${-s} L ${s} ${-s} L ${s} ${s} L ${-s} ${s} Z`;
}

/** The same square as `squarePath()`, rotated 45 degrees: same side length, vertices at the
 *  half-diagonal distance (s * sqrt(2)) along each axis instead of the square's own corners. */
function diamondPath(r: number): string {
  const d = shapeHalfSide(r) * Math.SQRT2;
  return `M 0 ${-d} L ${d} 0 L 0 ${d} L ${-d} 0 Z`;
}

/** Lazily loaded SVG template, d3 bindings and direct position writes between Lit renders. */
export class GraphSvgRuntime {
  constructor(
    private readonly host: GraphHost,
    private readonly viewport: GraphViewport,
    private readonly scene: GraphScene,
    private readonly actions: GraphActions,
    private readonly messages: GraphMessages,
  ) {}

  readonly #arrowMarkerId = nextId('graph-arrow');
  /** Write transforms directly to the zoom group without a Lit update. */
  gEl?: SVGGElement;
  /** Node/link/label DOM elements, index-aligned with simNodes/simLinks, cached
   *  once per structural rebuild and written to directly by onTick(). */
  nodeEls: SVGElement[] = [];
  #nodeHitEls: SVGLineElement[] = [];
  #nodeLabelEls: (SVGTextElement | null)[] = [];
  #expandIndicatorEls: (SVGGElement | null)[] = [];
  #focusHaloEl?: SVGCircleElement;
  #communityHullEls: SVGPathElement[] = [];
  #communityHullHitEls: SVGPathElement[] = [];
  #communityLabelEls: SVGTextElement[] = [];
  private linkEls: SVGLineElement[] = [];
  readonly #nodesById = new Map<string, SVGElement>();
  readonly #linksById = new Map<string, SVGElement>();
  #linkHitEls: SVGLineElement[] = [];
  linkLabelEls: (SVGTextElement | null)[] = [];
  /** Per-simLink-index flip cache for the length declutter gate -- `onTick()` only writes
   *  `visibility` when the boolean actually changes, not every tick. */
  #linkLabelHiddenByLength: boolean[] = [];
  /** Cache stubs separately from simulated links, in danglingLinks order for tick updates. */
  danglingLinkEls: SVGLineElement[] = [];

  updateFocusHalo(): void {
    if (!this.#focusHaloEl) return;
    const node =
      this.host.focusNodeId != null
        ? this.scene.simNodeById.get(this.host.focusNodeId)
        : undefined;
    if (node) {
      this.#focusHaloEl.setAttribute('cx', String(node.x ?? 0));
      this.#focusHaloEl.setAttribute('cy', String(node.y ?? 0));
      this.#focusHaloEl.setAttribute(
        'r',
        String(this.scene.nodeRadius(node) + FOCUS_HALO_PADDING)
      );
      this.#focusHaloEl.removeAttribute('hidden');
    } else {
      this.#focusHaloEl.setAttribute('hidden', '');
    }
  }

  // Keep these attributes out of the template: a later keyed render can reuse a shape
  // after its selection changed twice without Lit seeing the intermediate value.
  #paintSelection(el: SVGElement, selected: boolean): void {
    const interactive = el.hasAttribute('tabindex');
    const pressed = this.host.selectionMode !== 'none';
    // A selected stroke must not make a zero-width link visible.
    el.toggleAttribute('data-selected', selected && el.getAttribute('stroke-width') !== '0');
    if (interactive && pressed) el.setAttribute('aria-pressed', String(selected));
    else el.removeAttribute('aria-pressed');
    if (interactive && !pressed && selected) el.setAttribute('aria-current', 'true');
    else el.removeAttribute('aria-current');
  }

  #syncVisuals(changed?: PropertyValues): void {
    for (const [property, elements, selection] of [
      ['selectedNodeIds', this.#nodesById, true],
      ['selectedEdgeIds', this.#linksById, true],
      ['dimmedNodeIds', this.#nodesById, false],
      ['dimmedEdgeIds', this.#linksById, false],
    ] as const) {
      if (changed && !changed.has(property)) continue;
      const after = identitySet(this.host[property]);
      const paint = (el: SVGElement | undefined, active: boolean) => {
        if (!el) return;
        if (selection) this.#paintSelection(el, active);
        else el.toggleAttribute('data-dimmed', active);
      };
      if (!changed) {
        for (const [id, el] of elements) paint(el, after.has(id));
        continue;
      }
      const before = identitySet((changed.get(property) as readonly string[] | undefined) ?? []);
      for (const id of before) if (!after.has(id)) paint(elements.get(id), false);
      for (const id of after) if (!before.has(id)) paint(elements.get(id), true);
    }
  }

  /** Bind drag and refresh tick targets after structural renders. Let zoom write directly to the SVG. */
  applyInteractions(changed: PropertyValues, reuseDrawing = false): void {
    if (!this.viewport.d3) return;
    if (this.host.renderer !== 'svg') return;
    if (reuseDrawing) {
      this.#syncVisuals(changed);
      return;
    }

    const svgEl = this.host.renderRoot.querySelector('svg');
    const reboundSurface = svgEl && svgEl !== this.viewport.zoomedEl;
    if (svgEl && reboundSurface) {
      // A removed canvas no longer needs resize notifications. Keep the shared observer for
      // container fit.
      this.viewport.syncHostResizeObserver();
      this.actions.canvasHover = undefined;
      this.actions.svgHover = undefined;
      this.viewport.zoomedEl = svgEl;
      // Both elements render unconditionally with the SVG.
      this.gEl = this.host.renderRoot.querySelector('g') as SVGGElement;
      this.#focusHaloEl = this.host.renderRoot.querySelector(
        '[part="focus-halo"]'
      ) as SVGCircleElement;
      const zoomBehavior = this.viewport.createZoom<SVGSVGElement>((transform) => {
        this.gEl?.setAttribute('transform', transform.toString());
        this.#updateHitAreaZoomScale(transform.k);
        this.updateEdgeLabelZoomGate(transform.k);
        this.updateNodeLabelZoomGate(transform.k);
        this.viewport.scheduleViewportChange();
      });
      this.viewport.zoomBehavior = zoomBehavior as unknown as typeof this.viewport.zoomBehavior;
      this.viewport.d3.select<SVGSVGElement, unknown>(svgEl).call(zoomBehavior);
      // Binding d3 does not fire a zoom event. Initialize the hit geometry and label gates at
      // the identity transform.
      this.#updateHitAreaZoomScale(1);
      this.updateEdgeLabelZoomGate(1);
      this.updateNodeLabelZoomGate(1);
    } else if (
      this.viewport.zoomBehavior &&
      (changed.has('minZoom') || changed.has('maxZoom'))
    ) {
      const bounds = this.viewport.effectiveZoomBounds;
      this.viewport.zoomBehavior.scaleExtent([bounds.min, bounds.max]);
    }

    // Changing either label mode or threshold must repaint at the current zoom without waiting
    // for a gesture.
    if (changed.has('nodeLabels') && this.viewport.zoomedEl) {
      this.updateNodeLabelZoomGate(this.viewport.d3.zoomTransform(this.viewport.zoomedEl).k);
    }
    if (changed.has('edgeLabelMinZoom') && this.viewport.zoomedEl) {
      this.updateEdgeLabelZoomGate(this.viewport.d3.zoomTransform(this.viewport.zoomedEl).k);
    }

    if (
      !(
        reboundSurface ||
        changed.has('simNodes') ||
        changed.has('simLinks') ||
        changed.has('nodeTypes') ||
        changed.has('withEdgeLabels') ||
        changed.has('nodeLabels') ||
        changed.has('communities')
      )
    ) {
      if (svgEl) this.#syncVisuals();
      return;
    }

    const nodeEls = Array.from(
      this.host.renderRoot.querySelectorAll('[part="node"]')
    ) as SVGElement[];
    this.nodeEls = nodeEls;
    this.#nodeHitEls = Array.from(
      this.host.renderRoot.querySelectorAll('[data-hit-area="node"]')
    ) as SVGLineElement[];
    this.#nodeLabelEls = nodeEls.map(
      (el) =>
        (el.parentElement?.querySelector(
          '[part="label"]'
        ) as SVGTextElement | null) ?? null
    );
    this.#expandIndicatorEls = nodeEls.map(
      (el) =>
        (el.parentElement?.querySelector(
          '[part="expand-indicator"]'
        ) as SVGGElement | null) ?? null
    );
    // Dangling stubs share the link part. Keep them out of the index-aligned resolved edge
    // cache.
    this.linkEls = Array.from(
      this.host.renderRoot.querySelectorAll('[part="link"]:not([data-dangling])')
    ) as SVGLineElement[];
    this.#nodesById.clear();
    this.#linksById.clear();
    this.scene.simNodes.forEach((node, i) => {
      const el = nodeEls[i];
      if (el) this.#nodesById.set(node.id, el);
    });
    this.scene.simLinks.forEach((link, i) => {
      const el = this.linkEls[i];
      if (el) this.#linksById.set(this.scene.linkKey(link), el);
    });
    this.#syncVisuals();
    this.#linkHitEls = Array.from(
      this.host.renderRoot.querySelectorAll('[data-hit-area="link"]')
    ) as SVGLineElement[];
    // Only labeled links get their own group. Check the line's next sibling to avoid borrowing
    // another link's label.
    this.linkLabelEls = this.linkEls.map((el) => {
      const next = el.nextElementSibling;
      return next?.getAttribute('part') === 'link-label' ? next as SVGTextElement : null;
    });
    this.#linkLabelHiddenByLength = [];
    this.danglingLinkEls = Array.from(
      this.host.renderRoot.querySelectorAll('[part="link"][data-dangling]')
    ) as SVGLineElement[];
    this.#communityHullEls = Array.from(
      this.host.renderRoot.querySelectorAll('[part="hull"]')
    ) as SVGPathElement[];
    this.#communityHullHitEls = Array.from(
      this.host.renderRoot.querySelectorAll('[data-hit-area="hull"]')
    ) as SVGPathElement[];
    this.#communityLabelEls = Array.from(
      this.host.renderRoot.querySelectorAll('[part="community-label"]')
    ) as SVGTextElement[];

    // Ticks and drags write positions that the template does not know, so it can skip a new one.
    if (!reboundSurface && (changed.has('simNodes') || changed.has('simLinks'))) this.#writePositions();

    if (this.host.layout === 'force' && hasD3Force(this.viewport.d3)) {
      const { simNodes } = this.scene;
      nodeEls.forEach((el, i) => {
        const id = simNodes[i]?.id;
        if (id == null) return;
        for (const dragTarget of [el, this.#nodeHitEls[i]]) {
          if (!dragTarget || this.scene.boundNodeEls.has(dragTarget)) continue;
          this.scene.boundNodeEls.add(dragTarget);
          this.viewport.d3!.select<Element, SimNode>(dragTarget).call(
            (this.viewport.d3 as D3Modules).drag<Element, SimNode>()
              .on('start', (event) => {
                this.viewport.isDragging = true;
                // Keep a node drag from also triggering the svg's own pan gesture, and end any
                // camera tween the way that pan gesture would.
                (event.sourceEvent as Event | undefined)?.stopPropagation();
                this.viewport.cancelCameraTween();
                if (!event.active) this.scene.startForceDrag();
                const n = this.scene.simNodeById.get(id);
                if (n) {
                  n.fx = n.x;
                  n.fy = n.y;
                }
              })
              .on('drag', (event) => {
                const n = this.scene.simNodeById.get(id);
                if (n) this.scene.moveForceDrag(n, event.x, event.y);
              })
              .on('end', (event) => {
                this.viewport.isDragging = false;
                if (!event.active) this.scene.simulation?.alphaTarget(0);
                const n = this.scene.simNodeById.get(id);
                if (n) {
                  this.scene.flushForceDrag(n);
                  n.fx = null;
                  n.fy = null;
                }
              })
          );
          this.#hasNodeDragBindings = true;
        }
      });
    } else if (this.#hasNodeDragBindings) {
      // A layout switch reuses node elements. Remove force drag listeners in layered mode so
      // presses can pan.
      this.#hasNodeDragBindings = false;
      for (const target of [...nodeEls, ...this.#nodeHitEls]) {
        const selection = this.viewport.d3.select<Element, SimNode>(target) as unknown as {
          on?(type: string, listener: null): unknown;
        };
        selection.on?.('.drag', null);
      }
    }
  }

  /** Whether any rendered node may still carry a d3-drag binding from a force layout. */
  #hasNodeDragBindings = false;

  /** Detaches drag bindings and drops cached SVG element arrays on confirmed disconnect. */
  releaseDetachedDom(): void {
    if (this.#hasNodeDragBindings && this.viewport.d3) {
      this.#hasNodeDragBindings = false;
      for (const target of [...this.nodeEls, ...this.#nodeHitEls]) {
        const selection = this.viewport.d3.select(target) as unknown as {
          on?(type: string, listener: null): unknown;
        };
        selection.on?.('.drag', null);
      }
    }
    this.gEl = undefined;
    this.#focusHaloEl = undefined;
    this.nodeEls = [];
    this.#nodesById.clear();
    this.#linksById.clear();
    this.#nodeHitEls = [];
    this.#nodeLabelEls = [];
    this.#expandIndicatorEls = [];
    this.#communityHullEls = [];
    this.#communityHullHitEls = [];
    this.#communityLabelEls = [];
    this.linkEls = [];
    this.#linkHitEls = [];
    this.linkLabelEls = [];
    this.#linkLabelHiddenByLength = [];
    this.danglingLinkEls = [];
  }

  /**
   * Invert zoom explicitly. WebKit paints non-scaling strokes correctly but hit-tests their
   * transformed widths.
   */
  #updateHitAreaZoomScale(zoom: number): void {
    const safeZoom = finiteRange(zoom, 1, Number.EPSILON);
    this.gEl?.style.setProperty(
      '--_lr-graph-hit-area-scale',
      String(1 / safeZoom)
    );
  }

  tick(): void {
    this.#writePositions();
    // Settling and dragging move screen positions even when the camera is fixed.
    this.viewport.scheduleViewportChange();
  }

  #writePositions(): void {
    this.scene.simNodes.forEach((n, i) => {
      const el = this.nodeEls[i];
      if (el) {
        if (el.tagName === 'circle') {
          el.setAttribute('cx', String(n.x ?? 0));
          el.setAttribute('cy', String(n.y ?? 0));
        } else {
          el.setAttribute('transform', `translate(${n.x ?? 0},${n.y ?? 0})`);
        }
      }
      const hit = this.#nodeHitEls[i];
      if (hit) {
        hit.setAttribute('x1', String((n.x ?? 0) - NODE_HIT_SEGMENT_HALF));
        hit.setAttribute('y1', String(n.y ?? 0));
        hit.setAttribute('x2', String((n.x ?? 0) + NODE_HIT_SEGMENT_HALF));
        hit.setAttribute('y2', String(n.y ?? 0));
      }
      const label = this.#nodeLabelEls[i];
      if (label) {
        label.setAttribute('x', String((n.x ?? 0) + this.scene.nodeRadius(n) + 2));
        label.setAttribute('y', String(n.y ?? 0));
      }
    });
    this.scene.simLinks.forEach((l, i) => {
      const line = this.linkEls[i];
      const coordinates = this.scene.linkCoordinates(l);
      for (const target of [line, this.#linkHitEls[i]]) {
        if (!target) continue;
        target.setAttribute('x1', String(coordinates.x1));
        target.setAttribute('y1', String(coordinates.y1));
        target.setAttribute('x2', String(coordinates.x2));
        target.setAttribute('y2', String(coordinates.y2));
      }
    });
    if (this.host.withEdgeLabels) {
      this.scene.simLinks.forEach((l, i) => {
        const labelEl = this.linkLabelEls[i];
        if (!labelEl) return;
        const label = ownGraphText(l, 'label');
        const pos = this.scene.edgeLabelPosition(l);
        labelEl.setAttribute('x', String(pos.x));
        labelEl.setAttribute('y', String(pos.y));
        const tooLong = this.scene.edgeLabelTooLong(l, label ?? '');
        if (this.#linkLabelHiddenByLength[i] !== tooLong) {
          this.#linkLabelHiddenByLength[i] = tooLong;
          labelEl.setAttribute('visibility', tooLong ? 'hidden' : 'visible');
        }
      });
    }
    this.scene.simNodes.forEach((n, i) => {
      const indicator = this.#expandIndicatorEls[i];
      if (indicator)
        indicator.setAttribute(
          'transform',
          `translate(${n.x ?? 0},${n.y ?? 0})`
        );
    });
    this.scene.danglingLinks.forEach((l, i) => {
      const line = this.danglingLinkEls[i];
      if (!line) return;
      const coordinates = this.scene.linkCoordinates(l);
      line.setAttribute('x1', String(coordinates.x1));
      line.setAttribute('y1', String(coordinates.y1));
      line.setAttribute('x2', String(coordinates.x2));
      line.setAttribute('y2', String(coordinates.y2));
    });
    this.updateFocusHalo();
    this.scene.visibleCommunities().forEach((entry, i) => {
      const hullEl = this.#communityHullEls[i];
      const hullHitEl = this.#communityHullHitEls[i];
      const labelEl = this.#communityLabelEls[i];
      if (!hullEl && !hullHitEl && !labelEl) return;
      const hull = this.scene.communityHull(entry.members);
      if (hullEl) hullEl.setAttribute('d', hullPathD(hull));
      if (hullHitEl) hullHitEl.setAttribute('d', hullPathD(hull));
      if (labelEl) {
        labelEl.setAttribute('x', String(hullCentroidX(hull)));
        labelEl.setAttribute('y', String(hullTopY(hull) - HULL_PADDING));
      }
    });
  }

  /** Hide all edge labels through one group attribute, without a Lit render. */
  updateEdgeLabelZoomGate(k: number): void {
    if (!this.gEl) return;
    if (k < this.scene.safeEdgeLabelMinZoom)
      this.gEl.setAttribute('data-edge-labels-hidden', '');
    else this.gEl.removeAttribute('data-edge-labels-hidden');
  }

  /** Only zoom mode hides node labels by scale. Clear stale state when switching modes. */
  updateNodeLabelZoomGate(k: number): void {
    if (!this.gEl) return;
    if (this.scene.resolvedNodeLabelsMode === 'zoom' && k < NODE_LABEL_MIN_ZOOM)
      this.gEl.setAttribute('data-node-labels-hidden', '');
    else this.gEl.removeAttribute('data-node-labels-hidden');
  }

  render(limitNotices: TemplateResult, hostOwnsGraphSemantics: boolean): TemplateResult {
    const activeItem = this.scene.normalizedGraphItem();
    const communityBase = this.scene.communityIndexBase();
    const linkBase = this.scene.linkIndexBase();
    const navigableIndexByLink = new Map(
      this.scene.navigableLinks().map((link, index) => [link, index])
    );
    const drawing = html`<div part="base"
        ><svg
          part="svg"
          role=${hostOwnsGraphSemantics ? nothing : 'group'}
          aria-label=${hostOwnsGraphSemantics
            ? nothing
            : this.host.label ??
              this.host.accessibleLabel ??
              this.messages.localize('graphDiagram', undefined, {
                nodeCount: getPlainNumberFormat(this.messages.locale()).format(
                  this.scene.simNodes.length
                ),
                linkCount: getPlainNumberFormat(this.messages.locale()).format(
                  this.scene.simLinks.length
                ),
              })}
          viewBox="0 0 ${this.viewport.safeWidth} ${this.viewport.safeHeight}"
          tabindex=${this.scene.graphItemCount() ? '-1' : '0'}
          @click=${(e: MouseEvent) => {
            if (e.target === e.currentTarget) this.actions.clearSelection();
          }}
          @keydown=${(e: KeyboardEvent) => {
            if (e.key === 'Escape') this.actions.clearSelection();
          }}
        >
          <defs>
            <marker
              id=${this.#arrowMarkerId}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
              markerUnits="strokeWidth"
            >
              <path part="arrowhead" d="M 0 0 L 10 5 L 0 10 z"></path>
            </marker>
          </defs>
          <g transform="">
            ${this.scene.visibleCommunities().map((entry, hullIndex) => {
              const itemIndex = communityBase + hullIndex;
              const hull = this.scene.communityHull(entry.members);
              const fill = sanitizeNodeColor(entry.community.color);
              const label = this.messages.localize('graphCommunity', undefined, {
                label: this.scene.communityText(entry.community),
                count: getPlainNumberFormat(this.messages.locale()).format(
                  entry.members.length
                ),
              });
              return svg`<g>
                <path
                  data-hit-area="hull"
                  aria-hidden="true"
                  focusable="false"
                  d=${hullPathD(hull)}
                  @click=${() => this.actions.onCommunityClick(entry.community)}
                ></path>
                <path
                  part="hull"
                  role="button"
                  tabindex=${activeItem === itemIndex ? '0' : '-1'}
                  aria-label=${label}
                  d=${hullPathD(hull)}
                  style=${styleMap(
                    fill ? { '--lr-graph-hull-fill': fill } : {}
                  )}
                  @click=${() => this.actions.onCommunityClick(entry.community)}
                  @focus=${() => this.actions.onGraphItemFocus(itemIndex)}
                  @keydown=${(e: KeyboardEvent) =>
                    this.actions.onGraphKeyDown(e, itemIndex, () =>
                      this.actions.onCommunityClick(entry.community)
                    )}
                ></path>
                <text part="community-label" aria-hidden="true" x=${hullCentroidX(
                  hull
                )} y=${hullTopY(hull) - HULL_PADDING}>${this.scene.communityText(
                entry.community
              )}</text>
              </g>`;
            })}
            ${repeat(this.scene.simLinks, (link) => this.scene.linkKey(link), (l) => {
              const navigableIndex = navigableIndexByLink.get(l) ?? -1;
              const interactive = navigableIndex >= 0;
              const itemIndex = interactive
                ? linkBase + navigableIndex
                : -1;
              const coordinates = this.scene.linkCoordinates(l);
              const color = sanitizeNodeColor(l.color);
              const dash = normalizeLinkDash(l.dash);
              const visibleLabel = ownGraphText(l, 'label');
              const labelPos =
                this.host.withEdgeLabels && visibleLabel
                  ? this.scene.edgeLabelPosition(l)
                  : undefined;
              const hitLineEl = svg`<line
                  data-hit-area="link"
                  ?data-inert=${!interactive}
                  aria-hidden="true"
                  focusable="false"
                  x1=${coordinates.x1}
                  y1=${coordinates.y1}
                  x2=${coordinates.x2}
                  y2=${coordinates.y2}
                  @click=${
                    interactive
                      ? (e: MouseEvent) => this.actions.onLinkClick(l, e)
                      : nothing
                  }
                  @mouseenter=${
                    interactive
                      ? (e: MouseEvent) => this.actions.onLinkEnter(l, e)
                      : nothing
                  }
                  @mouseleave=${
                    interactive
                      ? (e: MouseEvent) => this.actions.onLinkLeave(l, e)
                      : nothing
                  }
                ></line>`;
              const lineEl = svg`<line
                  part="link"
                  role=${interactive ? 'button' : nothing}
                  tabindex=${
                    interactive
                      ? activeItem === itemIndex
                        ? '0'
                        : '-1'
                      : nothing
                  }
                  aria-label=${
                    interactive ? this.scene.linkAccessibleText(l) : nothing
                  }
                  aria-hidden=${interactive ? nothing : 'true'}
                  stroke-width=${this.scene.safeLinkWidth(l)}
                  stroke-dasharray=${dash ?? nothing}
                  marker-end=${
                    l.directed && this.scene.safeLinkWidth(l) > 0 ? `url(#${this.#arrowMarkerId})` : nothing
                  }
                  style=${styleMap(color ? { '--lr-graph-edge-color': color } : {})}
                  x1=${coordinates.x1}
                  y1=${coordinates.y1}
                  x2=${coordinates.x2}
                  y2=${coordinates.y2}
                  @click=${
                    interactive
                      ? (e: MouseEvent) => this.actions.onLinkClick(l, e)
                      : nothing
                  }
                  @focus=${
                    interactive
                      ? () => this.actions.onGraphItemFocus(itemIndex)
                      : nothing
                  }
                  @keydown=${
                    interactive
                      ? (e: KeyboardEvent) =>
                          this.actions.onGraphKeyDown(e, itemIndex, (ev) =>
                            this.actions.onLinkClick(l, ev)
                          )
                      : nothing
                  }
                  @mouseenter=${
                    interactive
                      ? (e: MouseEvent) => this.actions.onLinkEnter(l, e)
                      : nothing
                  }
                  @mouseleave=${
                    interactive
                      ? (e: MouseEvent) => this.actions.onLinkLeave(l, e)
                      : nothing
                  }
                ><title>${this.scene.linkTooltipText(l)}</title></line>`;
              // Keep unlabeled links in their original parent. Only a drawn label needs a group.
              return labelPos
                ? svg`<g>${hitLineEl}${lineEl}<text part="link-label" aria-hidden="true" text-anchor="middle" x=${labelPos.x} y=${labelPos.y}>${visibleLabel}</text></g>`
                : svg`${hitLineEl}${lineEl}`;
            })}
            ${this.scene.danglingLinks.map((l) => {
              const source = l.source as SimNode;
              const target = l.target as SimNode;
              return svg`<line
                part="link"
                data-dangling
                aria-hidden="true"
                x1=${source.x ?? 0}
                y1=${source.y ?? 0}
                x2=${target.x ?? 0}
                y2=${target.y ?? 0}
              ></line>`;
            })}
            ${repeat(this.scene.simNodes, (node) => node.id, (n, nodeIndex) => {
              const shape = this.scene.nodeShape(n);
              const fill = this.scene.nodeFill(n);
              const itemIndex = nodeIndex;
              const tabindex = activeItem === itemIndex ? '0' : '-1';
              const label = this.scene.nodeAccessibleText(n);
              // Omit labels in none mode. Zoom mode keeps the text and toggles visibility
              // through the CSS gate.
              const visibleLabel =
                this.scene.resolvedNodeLabelsMode === 'none'
                  ? undefined
                  : ownGraphText(n, 'label');
              const title = svg`<title>${this.scene.nodeTooltipText(n)}</title>`;
              const hitEl = svg`<line
                data-hit-area="node"
                aria-hidden="true"
                focusable="false"
                x1=${(n.x ?? 0) - NODE_HIT_SEGMENT_HALF}
                y1=${n.y ?? 0}
                x2=${(n.x ?? 0) + NODE_HIT_SEGMENT_HALF}
                y2=${n.y ?? 0}
                @click=${(e: MouseEvent) => this.actions.onNodeClick(n, e)}
                @dblclick=${(e: MouseEvent) => this.actions.onNodeDblClick(n, e)}
                @mouseenter=${(e: MouseEvent) => this.actions.onNodeEnter(n, e)}
                @mouseleave=${(e: MouseEvent) => this.actions.onNodeLeave(n, e)}
              ></line>`;
              const shapeEl =
                shape === 'circle'
                  ? svg`<circle
                      part="node"
                      role="button"
                      tabindex=${tabindex}
                      aria-label=${label}
                      r=${this.scene.nodeRadius(n)}
                      cx=${n.x ?? 0}
                      cy=${n.y ?? 0}
                      style=${styleMap(fill ? { '--lr-graph-node-fill': fill } : {})}
                      @click=${(e: MouseEvent) => this.actions.onNodeClick(n, e)}
                      @dblclick=${(e: MouseEvent) => this.actions.onNodeDblClick(n, e)}
                      @focus=${() => this.actions.onGraphItemFocus(itemIndex)}
                      @keydown=${(e: KeyboardEvent) =>
                        this.actions.onGraphKeyDown(e, itemIndex, (ev) =>
                          this.actions.onNodeClick(n, ev)
                        )}
                      @mouseenter=${(e: MouseEvent) => this.actions.onNodeEnter(n, e)}
                      @mouseleave=${(e: MouseEvent) => this.actions.onNodeLeave(n, e)}
                    >${title}</circle>`
                  : svg`<path
                      part="node"
                      role="button"
                      tabindex=${tabindex}
                      aria-label=${label}
                      d=${
                        shape === 'square'
                          ? squarePath(this.scene.nodeRadius(n))
                          : diamondPath(this.scene.nodeRadius(n))
                      }
                      transform="translate(${n.x ?? 0},${n.y ?? 0})"
                      style=${styleMap(fill ? { '--lr-graph-node-fill': fill } : {})}
                      @click=${(e: MouseEvent) => this.actions.onNodeClick(n, e)}
                      @dblclick=${(e: MouseEvent) => this.actions.onNodeDblClick(n, e)}
                      @focus=${() => this.actions.onGraphItemFocus(itemIndex)}
                      @keydown=${(e: KeyboardEvent) =>
                        this.actions.onGraphKeyDown(e, itemIndex, (ev) =>
                          this.actions.onNodeClick(n, ev)
                        )}
                      @mouseenter=${(e: MouseEvent) => this.actions.onNodeEnter(n, e)}
                      @mouseleave=${(e: MouseEvent) => this.actions.onNodeLeave(n, e)}
                    >${title}</path>`;
              return svg`<g>
                ${hitEl}
                ${shapeEl}
                ${
                  visibleLabel
                    ? svg`<text part="label" aria-hidden="true" x=${
                        (n.x ?? 0) + this.scene.nodeRadius(n) + 2
                      } y=${n.y ?? 0}>${visibleLabel}</text>`
                    : ''
                }
                ${
                  n.expandable
                    ? svg`<g part="expand-indicator" aria-hidden="true" transform="translate(${
                        n.x ?? 0
                      },${n.y ?? 0})">
                      <circle r=${EXPAND_BADGE_R} cx=${
                        this.scene.nodeRadius(n) * EXPAND_BADGE_OFFSET
                      } cy=${
                        -this.scene.nodeRadius(n) * EXPAND_BADGE_OFFSET
                      }></circle>
                      <path d="M ${
                        this.scene.nodeRadius(n) * EXPAND_BADGE_OFFSET -
                        EXPAND_BADGE_R / 2
                      } ${-this.scene.nodeRadius(n) * EXPAND_BADGE_OFFSET} L ${
                        this.scene.nodeRadius(n) * EXPAND_BADGE_OFFSET +
                        EXPAND_BADGE_R / 2
                      } ${-this.scene.nodeRadius(n) * EXPAND_BADGE_OFFSET} M ${
                        this.scene.nodeRadius(n) * EXPAND_BADGE_OFFSET
                      } ${
                        -this.scene.nodeRadius(n) * EXPAND_BADGE_OFFSET -
                        EXPAND_BADGE_R / 2
                      } L ${this.scene.nodeRadius(n) * EXPAND_BADGE_OFFSET} ${
                        -this.scene.nodeRadius(n) * EXPAND_BADGE_OFFSET +
                        EXPAND_BADGE_R / 2
                      }"></path>
                    </g>`
                    : ''
                }
              </g>`;
            })}
            <circle
              part="focus-halo"
              aria-hidden="true"
              hidden
              r="0"
              cx="0"
              cy="0"
            ></circle>
          </g>
        </svg
        >${this.scene.renderDataList()}${limitNotices}</div>`;
    // A cursor or controlled state update reuses this template. Skip walking the
    // whole drawing, including community labels and the accessible list.
    return html`${guard([drawing], () => drawing)}`;
  }
}
