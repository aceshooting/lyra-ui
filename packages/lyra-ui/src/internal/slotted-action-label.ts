import { composedAccessibilityText } from './accessibility-visibility.js';
import { hasAuthoredExclusion, isAccessibilitySubtreeExcluded } from './accessibility-exposure.js';
import { isClosedDetailsBranchBounded, isShadowRootNode } from './dom-guards.js';
import { attributeOf, getRootNodeOf, isConnectedOf, localNameOf, nodeTypeOf, parentElementOf, parentNodeOf } from './safe-dom-read.js';
import { tag } from './prefix.js';

/** The wrappers of the default slot in `lr-chip` and `lr-tag`, and their generated actions. */
const LABEL_PARTS = ['label', 'content'];
const ACTION_PARTS = ['remove-button', 'toggle-button'];

function hasPart(element: Element, parts: readonly string[]): boolean {
  const names = attributeOf(element, 'part');
  return names !== null && names.split(/\s+/).some((name) => parts.includes(name));
}

const UNBOUNDED = (): boolean => true;

/** The composed parent of a node: its parent element, or the host of the shadow root holding it. */
function sourceParent(node: Node): Element | null {
  const element = parentElementOf(node);
  if (element) return element;
  const parent = parentNodeOf(node);
  return isShadowRootNode(parent) ? parent.host : null;
}

/**
 * Whether label content forwarded into a host from outside it is still exposed where it lives:
 * connected, outside every authored hidden/inert/`aria-hidden`/`display: none` branch and outside a
 * closed `<details>` body. `cache` memoizes each composed ancestor's answer for one extraction, so
 * sibling nodes sharing ancestors read each computed style once.
 */
function isLabelSourceAvailable(node: Node, cache?: Map<Element, boolean>): boolean {
  const target = nodeTypeOf(node) === 1 ? (node as Element) : sourceParent(node);
  if (!target || !isConnectedOf(target)) return false;
  const visited: Element[] = [];
  let available = true;
  for (let current: Element | null = target; current; ) {
    const known = cache?.get(current);
    if (known !== undefined) {
      available = known;
      break;
    }
    visited.push(current);
    const parent = sourceParent(current);
    if (
      isAccessibilitySubtreeExcluded(current) ||
      (parent !== null && isClosedDetailsBranchBounded(parent, current, UNBOUNDED))
    ) {
      available = false;
      break;
    }
    current = parent;
  }
  for (const element of visited) cache?.set(element, available);
  return available;
}

/**
 * The accessible text of a host's default-slot label nodes, given without `flatten` because a
 * forwarding slot can itself be hidden, used to name the host's own action
 * control (a remove or toggle button). The presentation state of the host's shadow wrapper around the
 * default slot must not erase the label, while authored hidden label branches still prune. A label
 * can refer to an element with a chip or tag in it, this host included: their generated actions take
 * their name from the same text, so they are left out and the label itself is read.
 * `preferLightDom` samples before layout (a first render or a reconnect), when an element-wrapped
 * label reports as unrendered and would otherwise drop out of the name.
 * Visibility inherited from outside the host is ignored, so the name survives a closed popup.
 */
export function slottedActionLabel(
  host: HTMLElement,
  renderRoot: Node | undefined,
  nodes: readonly Node[],
  preferLightDom: boolean,
): string {
  // The host's own text has no state of its own to read, so it needs no computed style.
  const plain = nodes.every((node) => nodeTypeOf(node) === 3 && parentNodeOf(node) === host);
  if (plain && hasAuthoredExclusion(host)) return '';
  const availability = new Map<Element, boolean>();
  const ownsAction = (element: Element): boolean => {
    const root = getRootNodeOf(element);
    return root === renderRoot ||
      (isShadowRootNode(root) && [tag('chip'), tag('tag')].includes(localNameOf(root.host)));
  };
  // A template can split one phrase into several text nodes, so neighbours are read together; only
  // a forwarding slot, which renders no box of its own, needs its own options.
  const isSlot = (node: Node): boolean => nodeTypeOf(node) === 1 && localNameOf(node) === 'slot';
  const runs: Node[][] = [];
  for (const node of nodes) {
    const run = runs.at(-1);
    if (run && !isSlot(node) && !isSlot(run[0]!)) run.push(node);
    else runs.push([node]);
  }
  return runs
    .map((run) =>
      composedAccessibilityText(run, {
        ancestorBoundary: host,
        skipRootAncestorValidation: plain,
        isSubtreeExcluded: (element, excluded) =>
          excluded && !(hasPart(element, LABEL_PARTS) && ownsAction(element)),
        shouldPrune: (element) => hasPart(element, ACTION_PARTS) && ownsAction(element),
        requireRendered: !preferLightDom && !isSlot(run[0]!),
        shouldPruneNode: (candidate) =>
          !host.contains(candidate) && !isLabelSourceAvailable(candidate, availability),
        ignoreInheritedVisibility: true,
      }),
    )
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The aggregate `role="group"` an interactive host takes while a host `aria-label` names it. An
 * authored role always wins: the group role is only written while the host has none, and only a
 * role this helper wrote is ever removed.
 */
export class HostGroupRole {
  private managed = false;

  constructor(private readonly host: Element) {}

  /** Writes or releases the managed group role. */
  sync(needed: boolean): void {
    if (!needed) this.release();
    else if (!this.host.hasAttribute('role')) {
      this.host.setAttribute('role', 'group');
      this.managed = true;
    }
  }

  /** Removes the group role this helper wrote, leaving any authored role alone. */
  release(): void {
    if (this.managed && this.host.getAttribute('role') === 'group') this.host.removeAttribute('role');
    this.managed = false;
  }
}
