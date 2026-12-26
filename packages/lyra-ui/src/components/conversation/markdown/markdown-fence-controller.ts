import { nothing, render, type ReactiveController, type ReactiveControllerHost, type RootPart } from 'lit';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import type {
  MarkdownFence,
  MarkdownFenceContent,
  MarkdownFenceRenderer,
  MarkdownFenceRenderers,
} from '../../../internal/markdown-render-types.js';

/** Fences past this count in one document keep the ordinary code block. */
const MARKDOWN_FENCE_RENDER_MAX = 200;
export const MARKDOWN_FENCE_ATTRIBUTE = 'data-lr-fence';

type FenceRecord = Omit<MarkdownFence, 'host'>;
type FenceHost = HTMLElement & ReactiveControllerHost;

interface FenceControllerOptions {
  /** Unguessable per-instance prefix, so authored markup cannot claim a fence. */
  nonce(): string;
  contentVersion(): unknown;
  getContentRoot(): HTMLElement | null;
  getChangedRoots(): readonly ParentNode[];
  /** Rendered output replaced a code block, or the code block came back. */
  changed(deferred: boolean): void;
  failed(error: unknown): void;
  /** Whether a progressive parser still holds uncommitted markup referencing claimed ids. */
  hasHeldMarkup?: () => boolean;
}

/** One rendered fence. The output element outlives the parsed `<pre>` it stands in for. */
interface FenceMount {
  readonly id: number;
  readonly fence: MarkdownFence;
  readonly output: HTMLElement;
  readonly root: ShadowRoot;
  code: HTMLElement;
  renderer?: MarkdownFenceRenderer;
  part?: RootPart;
  /** Bumped on every renderer call, so only the latest deferred result lands. */
  run: number;
  shown: boolean;
}

function ownRenderer(renderers: MarkdownFenceRenderers | undefined, language: string): MarkdownFenceRenderer | undefined {
  if (!renderers || (typeof renderers !== 'object' && typeof renderers !== 'function') || !language) return undefined;
  for (const key of [language, language.toLowerCase()]) {
    try {
      if (Object.hasOwn(renderers, key)) {
        const candidate = renderers[key];
        if (typeof candidate === 'function') return candidate;
      }
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function isDeferred(value: unknown): value is PromiseLike<MarkdownFenceContent> {
  return typeof value === 'object' && value !== null && typeof (value as { then?: unknown }).then === 'function';
}

/**
 * Shows host-rendered output in place of the code blocks the host's `fenceRenderers` claim.
 *
 * The parser only stamps an id on a claimed `<pre>`; the output never passes through the parsed
 * markup or its sanitizer. It lives in its own shadow root beside the hidden `<pre>`, which keeps the
 * fence source in the document text that quotes, search and highlights walk, and keeps the output
 * out of it.
 */
export class MarkdownFenceController implements ReactiveController {
  private renderers?: MarkdownFenceRenderers;
  private ids = new Map<string, number>();
  private previousIds = new Map<string, number>();
  private readonly records = new Map<number, FenceRecord>();
  private nextId = 0;
  private mounts = new Set<FenceMount>();
  private contentVersion: unknown;
  private contentRoot: HTMLElement | null = null;
  private focused?: Element;

  constructor(private readonly host: FenceHost, private readonly options: FenceControllerOptions) {
    host.addController(this);
  }

  /** The claimed languages; a change of this set needs a reparse, a change of renderer does not. */
  static languages(renderers: MarkdownFenceRenderers | undefined): string {
    if (!renderers || (typeof renderers !== 'object' && typeof renderers !== 'function')) return '';
    let keys: string[];
    try {
      keys = Object.keys(renderers);
    } catch {
      return '';
    }
    const claimed: string[] = [];
    for (const key of keys) {
      try {
        if (typeof renderers[key] === 'function') claimed.push(key);
      } catch {
        // Ignore hostile or throwing getters.
      }
    }
    return claimed.sort().join('\n');
  }

  setRenderers(renderers: MarkdownFenceRenderers | undefined): void { this.renderers = renderers; }

  /** Disposes all mounts and releases retained fence records on permanent teardown. */
  reset(): void {
    for (const mount of [...this.mounts]) this.dispose(mount);
    this.ids.clear();
    this.previousIds.clear();
    this.records.clear();
    this.contentRoot = null;
    this.contentVersion = undefined;
    this.focused = undefined;
  }

  /** Starts a whole-document parse. An unchanged fence keeps its id, so its markup stays identical. */
  beginDocument(): void {
    this.previousIds = this.ids;
    this.ids = new Map();
  }

  /** Forgets fences the finished document no longer holds. */
  endDocument(): void {
    this.previousIds = new Map();
    const live = new Set(this.ids.values());
    for (const id of this.records.keys()) if (!live.has(id)) this.records.delete(id);
  }

  /** The attribute value for a fence some renderer claims, or `undefined` for an ordinary block. */
  claim(language: string, source: string, closed: boolean): string | undefined {
    if (!ownRenderer(this.renderers, language)) return undefined;
    const key = `${closed ? 1 : 0}${language}\n${source}`;
    let id = this.ids.get(key);
    if (id === undefined) {
      id = this.previousIds.get(key) ?? this.nextId++;
      this.ids.set(key, id);
      this.records.set(id, { language, source, closed });
    }
    return `${this.options.nonce()}:${id}`;
  }

  hostConnected(): void { for (const mount of this.mounts) mount.part?.setConnected(true); }
  hostDisconnected(): void { for (const mount of this.mounts) mount.part?.setConnected(false); }

  hostUpdate(): void {
    this.focused = undefined;
    if (this.mounts.size === 0 || !this.host.isConnected) return;
    const active = activeFocusFromHost(this.host);
    if (active && [...this.mounts].some((mount) => mount.shown && composedContains(mount.output, active))) this.focused = active;
  }

  hostUpdated(): void {
    if (!this.host.isConnected || (this.mounts.size === 0 && !this.renderers && this.ids.size === 0 && this.records.size === 0)) return;
    const root = this.options.getContentRoot();
    if (!root) return;
    const version = this.options.contentVersion();
    if (root !== this.contentRoot || version !== this.contentVersion) {
      const roots = root === this.contentRoot ? this.options.getChangedRoots() : [root];
      this.contentRoot = root;
      this.contentVersion = version;
      this.sync(root, roots);
    }
    for (const mount of [...this.mounts]) {
      const renderer = ownRenderer(this.renderers, mount.fence.language);
      if (renderer !== mount.renderer) this.run(mount, renderer);
    }
    const focused = this.focused;
    this.focused = undefined;
    // Moving an output into re-parsed markup drops focus inside it.
    if (!focused?.isConnected) return;
    const active = activeFocusFromHost(this.host);
    const { body, documentElement } = this.host.ownerDocument;
    if (!active || active === body || active === documentElement) (focused as HTMLElement).focus({ preventScroll: true });
  }

  private sync(root: HTMLElement, changed: readonly ParentNode[]): void {
    const detached: FenceMount[] = [];
    const mounted = new Set<Element>();
    for (const mount of this.mounts) {
      if (root.contains(mount.code)) mounted.add(mount.code);
      else detached.push(mount);
    }
    if (this.renderers) {
      const prefix = `${this.options.nonce()}:`;
      const selector = `pre[${MARKDOWN_FENCE_ATTRIBUTE}^="${prefix}"]`;
      for (const candidate of changed) {
        const blocks = [
          ...(candidate.nodeType === 1 && (candidate as Element).matches(selector) ? [candidate as HTMLElement] : []),
          ...candidate.querySelectorAll<HTMLElement>(selector),
        ];
        for (const code of blocks) {
          if (mounted.has(code)) continue;
          const id = Number(code.getAttribute(MARKDOWN_FENCE_ATTRIBUTE)!.slice(prefix.length));
          const kept = detached.findIndex((mount) => mount.id === id);
          if (kept >= 0) {
            const [mount] = detached.splice(kept, 1);
            mount!.code = code;
            if (mount!.shown) this.show(mount!);
          } else {
            const record = this.records.get(id);
            if (!record || this.mounts.size - detached.length >= MARKDOWN_FENCE_RENDER_MAX) continue;
            this.mounts.add(this.create(id, record, code));
          }
          mounted.add(code);
        }
      }
    }
    for (const mount of detached) this.dispose(mount);
    this.prune();
  }

  /** Drops ids and records no longer backed by a live mount once no uncommitted markup holds them. */
  private prune(): void {
    if (this.options.hasHeldMarkup?.()) return;
    const live = new Set<number>();
    for (const mount of this.mounts) live.add(mount.id);
    for (const [key, id] of this.ids) if (!live.has(id)) this.ids.delete(key);
    for (const [key, id] of this.previousIds) if (!live.has(id)) this.previousIds.delete(key);
    for (const id of this.records.keys()) if (!live.has(id)) this.records.delete(id);
  }

  private create(id: number, record: FenceRecord, code: HTMLElement): FenceMount {
    const output = code.ownerDocument.createElement('div');
    output.setAttribute('data-lr-fence-output', '');
    const root = output.attachShadow({ mode: 'open' });
    return { id, fence: Object.freeze({ ...record, host: this.host }), output, root, code, run: 0, shown: false };
  }

  private run(mount: FenceMount, renderer: MarkdownFenceRenderer | undefined): void {
    mount.renderer = renderer;
    const run = ++mount.run;
    if (!renderer) { this.commit(mount, nothing, false); return; }
    const current = (): boolean => run === mount.run && this.mounts.has(mount);
    const fail = (error: unknown, deferred: boolean): void => {
      this.commit(mount, nothing, deferred);
      this.options.failed(error);
    };
    try {
      const result = renderer(mount.fence);
      if (!isDeferred(result)) { this.commit(mount, result, false); return; }
      result.then(
        (content) => {
          if (!current()) return;
          try { this.commit(mount, content, true); } catch (error) { fail(error, true); }
        },
        (error: unknown) => { if (current()) fail(error, true); },
      );
    } catch (error) { fail(error, false); }
  }

  private commit(mount: FenceMount, content: MarkdownFenceContent, deferred: boolean): void {
    const empty = content === undefined || content === null || content === nothing;
    if (empty && !mount.shown && !mount.part) return;
    // Read before rendering: clearing the output removes a focused element inside it.
    const hadFocus = empty && composedContains(mount.output, activeFocusFromHost(this.host));
    mount.part = render(empty ? nothing : content, mount.root);
    mount.part.setConnected(this.host.isConnected);
    if (empty === !mount.shown) return;
    if (empty) this.hide(mount, hadFocus);
    else this.show(mount);
    this.options.changed(deferred);
  }

  private show(mount: FenceMount): void {
    const { code, output } = mount;
    const hadFocus = activeFocusFromHost(this.host) === code;
    code.after(output);
    code.hidden = true;
    mount.shown = true;
    if (hadFocus) this.options.getContentRoot()?.focus({ preventScroll: true });
  }

  private hide(mount: FenceMount, hadFocus: boolean): void {
    mount.output.remove();
    mount.code.hidden = false;
    mount.shown = false;
    if (hadFocus) mount.code.focus({ preventScroll: true });
  }

  private dispose(mount: FenceMount): void {
    this.mounts.delete(mount);
    mount.run++;
    mount.output.remove();
    mount.part?.setConnected(false);
  }
}

/** The output standing in for the code block that holds `node`, if a renderer replaced it. */
export function markdownFenceOutputFor(node: Node | null): Element | null {
  const element = node?.nodeType === 1 ? (node as Element) : node?.parentElement;
  const output = element?.closest('pre[hidden]')?.nextElementSibling;
  return output?.hasAttribute('data-lr-fence-output') ? output : null;
}
