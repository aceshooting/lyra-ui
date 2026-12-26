import { noChange, render, type ChildPart } from 'lit';
import { directive, Directive } from 'lit/directive.js';
import { clearPart, getCommittedValue, insertPart, removePart, setCommittedValue } from 'lit/directive-helpers.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { extendsText } from '../../../internal/text-prefix.js';

/** The code of a top-level fence that is still open. */
interface MarkdownOpenFence {
  text: string;
  language: string;
  /** Identity of the copy-header frame, when code blocks have one. */
  frame?: string | undefined;
}

/** What the unsettled end of the document shows; its nodes are taken over by the block it settles into. */
export type MarkdownProvisional = { html: string } | { fence: MarkdownOpenFence };

/** Shared by a host and the directive: what to show after the settled blocks, and what one render touched. */
export interface MarkdownLiveView {
  provisional: MarkdownProvisional | null;
  /** Top-level elements the latest render added or changed. */
  touched: Element[];
  /** Set when that render removed settled blocks: `touched` cannot tell where. */
  reset: boolean;
  /** First node of the unsettled end. */
  provisionalStart: ChildNode | null;
}

interface Slot {
  part: ChildPart;
  shown?: MarkdownProvisional;
  /** The parsed markup behind `shown`, kept only while the slot still changes often. */
  source?: DocumentFragment | undefined;
  /** The growing text of an open fence. */
  code?: Text | undefined;
  settled: boolean;
}

const ELEMENT = 1, TEXT = 3;
let inert: Document | undefined;

/** Parses trusted (already sanitized) markup in a document without a window: nothing in it loads or runs. */
function parse(shown: MarkdownProvisional): DocumentFragment {
  inert ??= document.implementation.createHTMLDocument('');
  const root = inert.createDocumentFragment();
  if ('fence' in shown) {
    const { text, language, frame } = shown.fence;
    const pre = inert.createElement('pre');
    pre.setAttribute('part', 'code-block');
    pre.setAttribute('tabindex', '0');
    const code = inert.createElement('code');
    if (language) code.setAttribute('class', `language-${language}`);
    code.append(inert.createTextNode(text));
    pre.append(code);
    if (frame === undefined) root.append(pre);
    else {
      const box = inert.createElement('div');
      box.setAttribute('part', 'code-block-frame');
      box.setAttribute('data-lr-code-frame', frame);
      box.append(pre);
      root.append(box);
    }
    return root;
  }
  // Through Lit, so its Trusted Types policy covers this markup like every other.
  render(unsafeHTML(shown.html), root, { creationScope: inert });
  root.firstChild!.remove();
  return root;
}

/** Child nodes that came from the markup, without the copy header and fence output added to it later. */
function authored(nodes: Iterable<ChildNode>): ChildNode[] {
  return [...nodes].filter((node) => node.nodeType !== ELEMENT || !(
    (node as Element).hasAttribute('data-lr-fence-output') ||
    (node as Element).hasAttribute('data-lr-code-chrome') && (node as Element).getAttribute('part') === 'code-block-header'));
}

/** Whether a change needs a new element: controllers are bound to these, or the attribute runs script. */
function needsReplacement(before: Element, after: Element): boolean {
  if (before.localName !== after.localName || before.namespaceURI !== after.namespaceURI) return true;
  for (const name of ['data-lr-code-frame', 'data-lr-fence']) {
    const previous = before.getAttribute(name);
    if (previous !== null && previous !== after.getAttribute(name)) return true;
  }
  if (before.hasAttribute('data-lr-code-frame') &&
    before.querySelector('code')?.getAttribute('class') !== after.querySelector('code')?.getAttribute('class')) return true;
  return [...before.attributes, ...after.attributes].some(({ name }) =>
    /^(?:on|srcdoc$)/i.test(name) && before.getAttribute(name) !== after.getAttribute(name));
}

function patchAttributes(live: Element, before: Element, after: Element): void {
  for (const { namespaceURI, localName, name, value } of after.attributes) {
    if (before.getAttributeNS(namespaceURI, localName) === value) continue;
    // A style attribute written as text would need 'unsafe-inline'; the CSSOM does not.
    if (name === 'style') (live as HTMLElement).style.cssText = value;
    else live.setAttributeNS(namespaceURI, name, value);
  }
  for (const { namespaceURI, localName } of before.attributes) {
    if (!after.hasAttributeNS(namespaceURI, localName)) live.removeAttributeNS(namespaceURI, localName);
  }
}

/** Rewrites only the differing middle, so a selection in the unchanged text keeps its offsets. */
function patchText(live: CharacterData, data: string): void {
  const old = live.data;
  const shared = Math.min(old.length, data.length);
  let start = 0, end = 0;
  if (extendsText(data, old)) start = old.length;
  else {
    while (start < shared && old.charCodeAt(start) === data.charCodeAt(start)) start++;
    while (end < shared - start && old.charCodeAt(old.length - 1 - end) === data.charCodeAt(data.length - 1 - end)) end++;
  }
  if (start === old.length) live.appendData(data.slice(start));
  else live.replaceData(start, old.length - start - end, data.slice(start, data.length - end));
}

/** Brings `live`, rendered from `before`, to the state of `after`; returns the node now in its place. */
function patchNode(live: ChildNode, before: ChildNode, after: ChildNode): ChildNode {
  if (live.nodeType === after.nodeType && before.nodeType === after.nodeType) {
    if (after.nodeType !== ELEMENT) {
      patchText(live as CharacterData, (after as CharacterData).data);
      return live;
    }
    const children = authored(live.childNodes);
    if (children.length === before.childNodes.length && !needsReplacement(before as Element, after as Element)) {
      patchAttributes(live as Element, before as Element, after as Element);
      patchChildren(live, null, children, before, after);
      return live;
    }
  }
  const fresh = live.ownerDocument!.importNode(after, true);
  live.replaceWith(fresh);
  return fresh;
}

/** Patches a run of siblings and returns the elements among them that changed. */
function patchChildren(parent: Node, end: ChildNode | null, live: readonly ChildNode[], before: Node, after: Node): Element[] {
  const touched: Element[] = [];
  const olds = [...before.childNodes], news = [...after.childNodes];
  for (let index = 0; index < Math.max(olds.length, news.length); index++) {
    const next = news[index];
    if (!next) { live[index]!.remove(); continue; }
    const previous = olds[index];
    if (previous?.isEqualNode(next)) continue;
    const node = previous ? patchNode(live[index]!, previous, next)
      : parent.insertBefore(parent.ownerDocument!.importNode(next, true), end);
    if (node.nodeType === ELEMENT) touched.push(node as Element);
  }
  return touched;
}

function slotNodes(slot: Slot): ChildNode[] {
  const nodes: ChildNode[] = [];
  for (let node = slot.part.startNode!.nextSibling; node && node !== slot.part.endNode; node = node.nextSibling) nodes.push(node);
  return nodes;
}

function show(slot: Slot, next: MarkdownProvisional, settled: boolean): Element[] {
  const { shown } = slot;
  const settling = settled && !slot.settled;
  slot.settled = settled;
  let touched: Element[] = [];
  if (shown && 'fence' in shown && 'fence' in next && slot.code?.isConnected &&
    shown.fence.language === next.fence.language && shown.fence.frame === next.fence.frame &&
    slot.code.data === shown.fence.text) {
    // The common step of a long code block: only its new characters are written.
    if (next.fence.text !== shown.fence.text) patchText(slot.code, next.fence.text);
    // The parsed markup still holds the earlier text: a later patch must compare with the new one.
    slot.source = undefined;
    slot.shown = next;
    return touched;
  }
  if (!shown || 'fence' in shown || 'fence' in next || shown.html !== next.html) {
    const source = parse(next);
    const nodes = slotNodes(slot);
    const children = authored(nodes);
    const before = shown && (slot.source ?? parse(shown));
    const parent = slot.part.startNode!.parentNode!;
    const end = slot.part.endNode as ChildNode | null;
    if (before && before.childNodes.length === children.length) touched = patchChildren(parent, end, children, before, source);
    else {
      for (const node of nodes) node.remove();
      const fresh = parent.ownerDocument!.importNode(source, true);
      touched = [...fresh.children];
      parent.insertBefore(fresh, end);
    }
    slot.source = settled ? undefined : source;
    const code = 'fence' in next ? slotNodes(slot).find((node): node is HTMLElement => node.nodeType === ELEMENT)?.querySelector('code')?.firstChild : undefined;
    slot.code = code?.nodeType === TEXT ? code as Text : undefined;
  }
  if (settled) slot.source = undefined;
  slot.shown = next;
  return settling ? slotNodes(slot).filter((node): node is Element => node.nodeType === ELEMENT) : touched;
}

/**
 * Renders settled Markdown groups followed by the unsettled end of the document. A group keeps its
 * nodes for life: a later render of it (highlighted code, resolved references, or the unsettled end
 * becoming final) changes only the nodes that differ, so selection, focus and scroll offsets hold.
 */
class ProgressiveMarkdownBlocks extends Directive {
  private slots: Slot[] = [];
  private revision?: number;
  private blocks?: readonly { html: string }[];
  private provisional?: MarkdownProvisional | null;
  render(blocks: readonly { html: string }[], _revision: number, _start: number, _view?: MarkdownLiveView): unknown {
    return blocks.map((block) => unsafeHTML(block.html));
  }
  override update(
    part: ChildPart,
    [blocks, revision, start, view]: [readonly { html: string }[], number, number, MarkdownLiveView?],
  ): typeof noChange {
    const mounted = getCommittedValue(part) === this.slots;
    const provisional = view?.provisional ?? null;
    if (view) { view.touched = []; view.reset = false; }
    if (mounted && this.blocks === blocks && this.revision === revision && this.provisional === provisional) return noChange;
    if (!mounted) {
      clearPart(part);
      this.slots = [];
    }
    const total = blocks.length + (provisional ? 1 : 0);
    const { slots } = this;
    while (slots.length > total) {
      const slot = slots.pop()!;
      removePart(slot.part);
      if (view && slot.settled) view.reset = true;
    }
    const safeStart = Number.isFinite(start) ? Math.trunc(start) : 0;
    let from = mounted && this.blocks === blocks ? Math.max(0, Math.min(safeStart, slots.length)) : 0;
    // The former unsettled end sits right behind the settled groups and is due whatever `start` says.
    while (from > 0 && !slots[from - 1]!.settled) from--;
    if (this.revision === revision && this.blocks === blocks && mounted) from = Math.max(from, Math.min(blocks.length, slots.length));
    this.blocks = blocks; this.revision = revision; this.provisional = provisional;
    const touched: Element[] = [];
    for (let index = from; index < total; index++) {
      const slot = slots[index] ??= { part: insertPart(part), settled: false };
      const settled = index < blocks.length;
      touched.push(...show(slot, settled ? { html: blocks[index]!.html } : provisional!, settled));
    }
    if (view) {
      view.touched = touched;
      view.provisionalStart = provisional ? slots[total - 1]!.part.startNode as ChildNode : null;
    }
    setCommittedValue(part, slots);
    return noChange;
  }
}
export const progressiveMarkdownBlocks = directive(ProgressiveMarkdownBlocks);
