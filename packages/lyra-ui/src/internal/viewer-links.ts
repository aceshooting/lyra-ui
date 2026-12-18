import { safeDocumentNavigationUrl } from './safe-url.js';
import { ref } from 'lit/directives/ref.js';
import { isElementNode, isHtmlElement } from './dom-guards.js';

/** Policy for hyperlinks embedded in a document preview. */
export type LyraViewerLinks = 'off' | 'event' | 'native';

interface LinkHost extends HTMLElement {
  readonly links: LyraViewerLinks;
}

const destinations = new WeakMap<Element, string>();
const shapes = new WeakSet<Element>();
const rejected = new WeakSet<Element>();
const linkSelector = 'a,area';

function destination(host: LinkHost, raw: string): string | undefined {
  const safe = safeDocumentNavigationUrl(raw);
  if (!safe) return undefined;
  try {
    const url = new URL(safe, host.ownerDocument.baseURI);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password) return url.href;
  } catch { /* Invalid document references are passive. */ }
  return undefined;
}

/** Replace all browser navigation surfaces, including context-menu and drag targets. */
function neutralize(element: Element, output: boolean): string {
  const live = output ? element.getAttribute('data-viewer-href')
    : element.getAttribute('href') ?? element.getAttribute('xlink:href');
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
  for (const link of root.querySelectorAll(linkSelector)) {
    neutralize(link, false);
    affordance(link, false);
  }
  for (const shape of root.querySelectorAll<HTMLElement>('[title]')) {
    shape.removeAttribute('title');
    affordance(shape, false);
  }
}

type Surface = 'slides' | 'markdown' | 'output';

/** A single activation gate per viewer. Rendering and policy changes never dispatch activations. */
export class ViewerLinks {
  private activating = false;
  private shapeClick?: { event: Event; current: () => boolean; shape: Element };
  private peer?: object;

  constructor(
    private readonly host: LinkHost,
    private readonly source: () => object | undefined,
    private readonly notify: (href: string) => boolean,
  ) {}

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
  }

  resetPresentation(): void {
    this.peer = undefined;
    this.shapeClick = undefined;
  }

  /** Follow lazy Markdown upgrades, recycled virtual rows and renderer-owned slide replacements. */
  surface(surface: Surface, shapeLabel = ''): ReturnType<typeof ref> {
    const source = this.source();
    let release: (() => void) | undefined;
    return ref(element => {
      release?.();
      if (!element) return;
      const current = (): boolean => !!source && element.isConnected && this.host.isConnected && source === this.source();
      const active = (): boolean => current() && (this.host.links === 'event' || this.host.links === 'native');
      const refresh = (root: ParentNode): void => {
        for (const link of root.querySelectorAll(linkSelector)) {
          const raw = neutralize(link, surface === 'output');
          const href = active() && destination(this.host, raw);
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
          if (!node.textContent?.trim()) node.setAttribute('aria-label', shapeLabel);
          affordance(node, !!this.peer && active() && !rejected.has(node));
        }
      };
      const intercept = (event: Event): void => {
        const key = event.type === 'keydown';
        if (key && (event as KeyboardEvent).key !== 'Enter' && (event as KeyboardEvent).key !== ' ') return;
        const path = event.composedPath();
        const target = path.slice(0, path.indexOf(element)).find((node): node is Element =>
          isElementNode(node) && (node.matches(linkSelector) || shapes.has(node)));
        if (target && !shapes.has(target)) {
          const raw = neutralize(target, surface === 'output');
          const accepted = !event.defaultPrevented && (key ? (event as KeyboardEvent).key === 'Enter' :
            (event as MouseEvent).button === (event.type === 'auxclick' ? 1 : 0));
          if (key && !accepted) return;
          event.preventDefault();
          event.stopImmediatePropagation();
          const href = accepted && destination(this.host, raw);
          if (href) this.activate(href, current);
          return;
        }
        if (surface !== 'slides') return;
        if (!this.peer || !target || rejected.has(target) || !active() || event.defaultPrevented) {
          event.stopImmediatePropagation();
          return;
        }
        if (event.type === 'click') {
          if ((event as MouseEvent).button === 0) this.shapeClick = { event, current, shape: target };
          return;
        }
        if (target && isHtmlElement(target) && (key || (event as MouseEvent).button === 1)) {
          event.preventDefault();
          event.stopImmediatePropagation();
          target.click();
        }
      };
      const types = ['click', 'auxclick', 'keydown'];
      for (const type of types) element.addEventListener(type, intercept, true);
      let disposed = false;
      const observer = new MutationObserver(() => refresh(element.shadowRoot ?? element));
      const observe = (): void => {
        if (disposed) return;
        const root = element.shadowRoot ?? element;
        observer.observe(root, { subtree: true, childList: true, attributeFilter: ['href', 'xlink:href'] });
        refresh(root);
      };
      if (surface === 'markdown' && !element.shadowRoot) {
        void customElements.whenDefined(element.localName).then(() => queueMicrotask(observe));
      } else observe();
      release = () => {
        disposed = true;
        observer.disconnect();
        for (const type of types) element.removeEventListener(type, intercept, true);
      };
    });
  }
}
