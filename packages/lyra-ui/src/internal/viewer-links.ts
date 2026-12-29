import { nothing, type ElementPart } from 'lit';
import { AsyncDirective } from 'lit/async-directive.js';
import { directive, type DirectiveResult } from 'lit/directive.js';
import { ownRegistry } from './definition-registry.js';
import { safeDocumentNavigationUrl } from './safe-url.js';
import { isElementNode, isHtmlElement } from './dom-guards.js';
import { MARKUP_LINK_SELECTOR, markupLinkHref } from './markup-links.js';

/** Policy for hyperlinks embedded in a document preview. */
export type LyraViewerLinks = 'off' | 'event' | 'native';

interface LinkHost extends HTMLElement {
  readonly links: LyraViewerLinks;
}

const destinations = new WeakMap<Element, string>();
const shapes = new WeakSet<Element>();
const rejected = new WeakSet<Element>();
const SURFACE_EVENTS = ['click', 'auxclick', 'keydown'] as const;

/** The web page a document's hyperlink opens, or `undefined` for a link that stays passive: another
 *  scheme, credentials, a malformed address, or a relative one when no `base` is given. */
export function externalDocumentHref(raw: string | null, base?: string, URLCtor: typeof URL = URL): string | undefined {
  const safe = safeDocumentNavigationUrl(raw);
  if (!safe) return undefined;
  try {
    const url = new URLCtor(safe, base);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password) return url.href;
  } catch { /* A relative address without a base. */ }
  return undefined;
}

const destination = (host: LinkHost, raw: string): string | undefined =>
  externalDocumentHref(raw, host.ownerDocument.baseURI, host.ownerDocument.defaultView?.URL);

/** Whether `element` is a link, or was one before its address was taken away. */
const isLink = (element: Element): boolean =>
  destinations.has(element) || element.localName === 'a' || element.localName === 'area' || markupLinkHref(element) !== null;

const linksIn = (root: ParentNode): Element[] => [...root.querySelectorAll(MARKUP_LINK_SELECTOR)].filter(isLink);

/** Replace all browser navigation surfaces, including context-menu and drag targets. */
function neutralize(element: Element, output: boolean): string {
  const live = output ? element.getAttribute('data-viewer-href')
    : markupLinkHref(element);
  const raw = live ?? destinations.get(element) ?? '';
  destinations.set(element, raw);
  for (const attr of ['href', 'xlink:href', 'target', 'rel', 'download', 'ping', 'title', 'accesskey',
    'draggable', 'data-viewer-href', 'referrerpolicy', 'attributionsrc']) element.removeAttribute(attr);
  return raw;
}

function affordance(element: Element, enabled: boolean): void {
  if (enabled) {
    element.setAttribute('role', 'link');
    element.setAttribute('tabindex', '0');
  } else {
    element.removeAttribute('role');
    element.removeAttribute('tabindex');
  }
  if ('style' in element) (element as HTMLElement | SVGElement).style.cursor = enabled ? 'pointer' : '';
}

/** The peer's public thumbnail is separate from the viewer shadow tree and always decorative. */
export function disableThumbnailLinks(root: HTMLElement): void {
  root.inert = true;
  for (const link of linksIn(root)) {
    neutralize(link, false);
    affordance(link, false);
  }
  for (const shape of root.querySelectorAll<HTMLElement>('[title]')) {
    shape.removeAttribute('title');
    affordance(shape, false);
  }
}

type Surface = 'slides' | 'markdown' | 'output';

interface SurfaceBinding {
  readonly element: Element;
  readonly gate: ViewerLinks;
  readonly surface: Surface;
  source: object | undefined;
  links: LyraViewerLinks;
  shapeLabel: string;
  peer: object | undefined;
  view: (Window & typeof globalThis) | null;
  observedRoot?: ParentNode;
  observer?: MutationObserver;
  wasConnected: boolean;
  disposed: boolean;
  refresh(): void;
  sync(
    source: object | undefined,
    links: LyraViewerLinks,
    shapeLabel: string,
    peer: object | undefined,
  ): void;
  dispose(): void;
}

class ViewerLinkSurfaceDirective extends AsyncDirective {
  private binding?: SurfaceBinding;
  private element?: Element;
  private gate?: ViewerLinks;
  private surface?: Surface;
  private shapeLabel = '';

  override render(_gate: ViewerLinks, _surface: Surface, _shapeLabel: string) {
    return nothing;
  }

  override update(
    part: ElementPart,
    [gate, surface, shapeLabel]: [ViewerLinks, Surface, string],
  ) {
    const element = part.element;
    this.element = element;
    this.gate = gate;
    this.surface = surface;
    this.shapeLabel = shapeLabel;
    if (
      this.binding &&
      !this.binding.disposed &&
      this.binding.element === element &&
      this.binding.gate === gate &&
      this.binding.surface === surface
    ) {
      this.binding.sync(gate.currentSource(), gate.currentLinks(), shapeLabel, gate.currentPeer());
      return nothing;
    }
    this.binding?.dispose();
    this.binding = gate.attachSurface(element, surface, shapeLabel);
    return nothing;
  }

  protected override disconnected(): void {
    this.binding?.dispose();
    this.binding = undefined;
  }

  protected override reconnected(): void {
    if (this.element && this.gate && this.surface) {
      this.binding = this.gate.attachSurface(this.element, this.surface, this.shapeLabel);
    }
  }
}

const viewerLinkSurface = directive(ViewerLinkSurfaceDirective);

/** A single activation gate per viewer. Rendering and policy changes never dispatch activations. */
export class ViewerLinks {
  private activating = false;
  private shapeClick?: { event: Event; current: () => boolean; shape: Element };
  private peer?: object;
  private readonly bindings = new WeakMap<Element, SurfaceBinding>();
  private readonly slideBindings = new Set<SurfaceBinding>();

  constructor(
    private readonly host: LinkHost,
    private readonly source: () => object | undefined,
    private readonly notify: (href: string) => boolean,
  ) {}

  /** @internal */
  currentSource(): object | undefined {
    return this.source();
  }

  /** @internal */
  currentLinks(): LyraViewerLinks {
    return this.host.links;
  }

  /** @internal */
  currentPeer(): object | undefined {
    return this.peer;
  }

  private activate(href: string, current: () => boolean): void {
    const { host } = this;
    const mode = host.links;
    if (this.activating || !current() || (mode !== 'event' && mode !== 'native')) return;
    this.activating = true;
    try {
      const doc = host.ownerDocument;
      if (this.notify(href) && mode === 'native' && host.links === mode && current() && host.ownerDocument === doc) {
        doc.defaultView?.open(href, '_blank', 'noopener,noreferrer');
      }
    } finally {
      this.activating = false;
    }
  }

  private syncSlideBindings(): void {
    const source = this.source();
    const links = this.host.links;
    for (const binding of this.slideBindings) {
      binding.sync(source, links, binding.shapeLabel, this.peer);
    }
  }

  /**
   * PPTX 1.4 routes shape clicks through an instance method, including clicks on transparent
   * overlays. Never invoke the original URL branch. Unknown peer implementations keep shape
   * clicks blocked in capture. Only a click dispatched inside the live slide can authorize a
   * callback, even though thumbnail and slide renderers share the same peer.
   */
  guardPresentation(viewer: object, navigate: (index: number) => void): void {
    this.peer = undefined;
    const guarded = (target: { slideIndex?: number; url?: string }): void => {
      const click = this.shapeClick;
      if (viewer !== this.peer || !click?.event.eventPhase || click.event.defaultPrevented || !click.current()) return;
      this.shapeClick = undefined;
      if (this.host.links === 'off') return;
      if (typeof target.slideIndex === 'number') navigate(target.slideIndex);
      else if (typeof target.url === 'string') {
        // The peer first reveals a shape's real URL here. Never infer it from its author tooltip.
        const href = destination(this.host, target.url);
        if (href) this.activate(href, click.current);
        else {
          rejected.add(click.shape);
          affordance(click.shape, false);
        }
      }
    };
    try {
      if ('handleNavigate' in viewer && typeof viewer.handleNavigate === 'function'
        && Reflect.set(viewer, 'handleNavigate', guarded) && viewer.handleNavigate === guarded) this.peer = viewer;
    } catch { /* An incompatible peer keeps shape activation disabled. */ }
    this.syncSlideBindings();
  }

  resetPresentation(): void {
    this.peer = undefined;
    this.shapeClick = undefined;
    this.syncSlideBindings();
  }

  /** @internal */
  attachSurface(element: Element, surface: Surface, shapeLabel: string): SurfaceBinding {
    const existing = this.bindings.get(element);
    if (existing && !existing.disposed && existing.surface === surface) {
      existing.sync(this.source(), this.host.links, shapeLabel, this.peer);
      return existing;
    }
    existing?.dispose();

    const gate = this;
    const current = (): boolean =>
      !!binding.source && element.isConnected && gate.host.isConnected && binding.source === gate.source();
    const active = (): boolean =>
      current() && (gate.host.links === 'event' || gate.host.links === 'native');

    const refreshRoot = (root: ParentNode): void => {
      binding.wasConnected = element.isConnected;
      for (const link of linksIn(root)) {
        const raw = neutralize(link, surface === 'output');
        const href = active() && destination(gate.host, raw);
        affordance(link, !!href);
        if (!link.textContent?.trim()) {
          if (href) link.setAttribute('aria-label', href);
          else link.removeAttribute('aria-label');
        }
        if (surface !== 'slides' && 'style' in link) {
          (link as HTMLElement | SVGElement).style.textDecorationLine = href ? 'underline' : '';
          if (surface === 'markdown' && link.localName === 'a') link.part.toggle('link', !!href);
        }
      }
      if (surface !== 'slides') return;
      // The peer marks linked shapes with a pointer and a tooltip, internal runs with role=link.
      for (const node of root.querySelectorAll<HTMLElement>('[title], [data-viewer-shape]')) {
        if (!shapes.has(node) && node.style.cursor !== 'pointer') continue;
        shapes.add(node);
        node.removeAttribute('title');
        node.dataset['viewerShape'] = '';
        if (!node.textContent?.trim()) node.setAttribute('aria-label', binding.shapeLabel);
        affordance(node, !!gate.peer && active() && !rejected.has(node));
      }
    };

    const intercept = (event: Event): void => {
      const key = event.type === 'keydown';
      if (key && (event as KeyboardEvent).key !== 'Enter' && (event as KeyboardEvent).key !== ' ') return;
      const path = event.composedPath();
      const target = path.slice(0, path.indexOf(element)).find((node): node is Element =>
        isElementNode(node) && (isLink(node) || shapes.has(node)));
      if (target && !shapes.has(target)) {
        const raw = neutralize(target, surface === 'output');
        const accepted = !event.defaultPrevented && (key ? (event as KeyboardEvent).key === 'Enter' :
          (event as MouseEvent).button === (event.type === 'auxclick' ? 1 : 0));
        if (key && !accepted) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        const href = accepted && destination(gate.host, raw);
        if (href) gate.activate(href, current);
        return;
      }
      if (surface !== 'slides') return;
      if (!gate.peer || !target || rejected.has(target) || !active() || event.defaultPrevented) {
        event.stopImmediatePropagation();
        return;
      }
      if (event.type === 'click') {
        if ((event as MouseEvent).button === 0) gate.shapeClick = { event, current, shape: target };
        return;
      }
      if (target && isHtmlElement(target) && (key || (event as MouseEvent).button === 1)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        target.click();
      }
    };

    const attachObserverToRoot = (observer: MutationObserver, root: ParentNode): void => {
      if (binding.disposed || binding.observer !== observer) return;
      if (binding.observedRoot !== root) {
        observer.disconnect();
        binding.observedRoot = root;
        observer.observe(root, { subtree: true, childList: true, attributeFilter: ['href', 'xlink:href'] });
      }
      refreshRoot(root);
    };

    const bindObserver = (): void => {
      binding.observer?.disconnect();
      binding.observer = undefined;
      binding.observedRoot = undefined;
      if (binding.disposed) return;
      const view = element.ownerDocument.defaultView as (Window & typeof globalThis) | null;
      binding.view = view;
      const ObserverCtor = view?.MutationObserver;
      if (typeof ObserverCtor !== 'function') {
        refreshRoot(element.shadowRoot ?? element);
        return;
      }
      const observer = new ObserverCtor(() => {
        if (!binding.disposed) binding.refresh();
      });
      binding.observer = observer;
      if (surface === 'markdown' && !element.shadowRoot) {
        refreshRoot(element);
        const registry = ownRegistry(element);
        if (registry && typeof registry.whenDefined === 'function') {
          const resolveUpgradedRoot = (): void => {
            if (binding.disposed || binding.observer !== observer || element.ownerDocument.defaultView !== view) return;
            if (element.shadowRoot) {
              attachObserverToRoot(observer, element.shadowRoot);
              return;
            }
            const updateComplete = (element as Element & { updateComplete?: Promise<unknown> }).updateComplete;
            if (updateComplete && typeof updateComplete.then === 'function') {
              void updateComplete.then(() => {
                if (binding.disposed || binding.observer !== observer || element.ownerDocument.defaultView !== view) return;
                attachObserverToRoot(observer, element.shadowRoot ?? element);
              }, () => undefined);
            } else {
              attachObserverToRoot(observer, element);
            }
          };
          void registry.whenDefined(element.localName).then(() => {
            if (binding.disposed || binding.observer !== observer || element.ownerDocument.defaultView !== view) return;
            if (element.shadowRoot) attachObserverToRoot(observer, element.shadowRoot);
            else queueMicrotask(resolveUpgradedRoot);
          }, () => undefined);
          return;
        }
      }
      attachObserverToRoot(observer, element.shadowRoot ?? element);
    };

    const binding: SurfaceBinding = {
      element,
      gate,
      surface,
      source: this.source(),
      links: this.host.links,
      shapeLabel,
      peer: this.peer,
      view: element.ownerDocument.defaultView as (Window & typeof globalThis) | null,
      wasConnected: false,
      disposed: false,
      refresh() {
        if (binding.disposed) return;
        const currentView = element.ownerDocument.defaultView as (Window & typeof globalThis) | null;
        if (currentView !== binding.view) {
          bindObserver();
          return;
        }
        if (surface === 'markdown' && element.shadowRoot && binding.observer && binding.observedRoot !== element.shadowRoot) {
          attachObserverToRoot(binding.observer, element.shadowRoot);
          return;
        }
        refreshRoot(element.shadowRoot ?? element);
      },
      sync(nextSource, nextLinks, nextShapeLabel, nextPeer) {
        if (binding.disposed) return;
        const currentView = element.ownerDocument.defaultView as (Window & typeof globalThis) | null;
        const viewChanged = currentView !== binding.view;
        const shadowAttached = surface === 'markdown' && !!element.shadowRoot && binding.observedRoot !== element.shadowRoot;
        const connectedChanged = element.isConnected !== binding.wasConnected;
        const changed =
          binding.source !== nextSource ||
          binding.links !== nextLinks ||
          binding.shapeLabel !== nextShapeLabel ||
          (surface === 'slides' && binding.peer !== nextPeer) ||
          viewChanged ||
          shadowAttached ||
          connectedChanged;
        binding.source = nextSource;
        binding.links = nextLinks;
        binding.shapeLabel = nextShapeLabel;
        binding.peer = nextPeer;
        if (!changed) return;
        if (viewChanged) bindObserver();
        else binding.refresh();
      },
      dispose() {
        if (binding.disposed) return;
        binding.disposed = true;
        binding.observer?.disconnect();
        binding.observer = undefined;
        binding.observedRoot = undefined;
        for (const type of SURFACE_EVENTS) element.removeEventListener(type, intercept, true);
        if (gate.bindings.get(element) === binding) gate.bindings.delete(element);
        gate.slideBindings.delete(binding);
      },
    };

    for (const type of SURFACE_EVENTS) element.addEventListener(type, intercept, true);
    this.bindings.set(element, binding);
    if (surface === 'slides') this.slideBindings.add(binding);
    bindObserver();
    if (!element.isConnected) {
      // Lit commits element directives on a cloned DocumentFragment before inserting it into the
      // live tree; re-sync once after insertion so link affordances reflect connected state.
      queueMicrotask(() => {
        if (!binding.disposed && element.isConnected && !binding.wasConnected) binding.refresh();
      });
    }
    return binding;
  }

  /** Follow lazy Markdown upgrades, recycled virtual rows and renderer-owned slide replacements. */
  surface(surface: Surface, shapeLabel = ''): DirectiveResult<typeof ViewerLinkSurfaceDirective> {
    return viewerLinkSurface(this, surface, shapeLabel);
  }
}
