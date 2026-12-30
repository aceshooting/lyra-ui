import type { ReactiveControllerHost } from 'lit';
import type { HostDescriptionController } from './aria-controls.js';
import { observeLyraHostAttribute } from './host-attribute-observer.js';
import { getRootNodeOf } from './safe-dom-read.js';

let Bridge: typeof HostDescriptionController | undefined;
let loading: Promise<void> | undefined;

const importBridge = (): Promise<typeof import('./aria-controls.js')> => import('./aria-controls.js');
let importer = importBridge;

/** Loads the relationship bridge once per page; a failed load is forgotten, so it can be tried again. */
const loadBridge = (): Promise<void> => (loading ??= importer().then(
  (module) => { Bridge = module.HostDescriptionController; },
  () => { loading = undefined; },
));

/** The described-by elements of `element`; nothing where the property is missing or cannot be read. */
function described(element: HTMLElement): readonly Element[] | undefined {
  try {
    return 'ariaDescribedByElements' in element ? [...(element.ariaDescribedByElements ?? [])] : undefined;
  } catch { return undefined; }
}

function describe(element: HTMLElement, elements: readonly Element[]): boolean {
  try {
    element.ariaDescribedByElements = [...elements];
    return true;
  } catch { return false; }
}

const sameElements = (a: readonly Element[] | undefined, b: readonly Element[]): boolean =>
  a?.length === b.length && b.every((element, index) => element === a[index]);

/** Whether `target` can refer to `element`: it is in the tree of `target` or of a host around it. */
function reaches(target: Element, element: Element): boolean {
  const wanted = getRootNodeOf(element);
  let root: Node | undefined = getRootNodeOf(target);
  while (root && root !== wanted) root = (root as Partial<ShadowRoot>).host?.getRootNode();
  return root !== undefined;
}

/** Whether `target` still has the assigned `list`. An element that `target` cannot reach any more,
 *  because one of them was moved or removed, is missing from what it reads as. */
function keepsList(target: HTMLElement, list: readonly Element[]): boolean {
  const current = described(target);
  return current !== undefined && sameElements(current, list.filter((element) => current.includes(element) || reaches(target, element)));
}

/**
 * Forwards a host's `aria-describedby` to its internal control with the bridge of
 * `aria-controls.ts`, fetched by the first described host on the page. The owner returns
 * {@link pending} from `scheduleUpdate()`, so a described control does not render or open before the
 * bridge had its chance, and calls {@link sync} from `updated()` and on a reconnect. A control that
 * is rendered while the bridge is on its way, or could not be loaded, gets the elements directly, and
 * follows each change of the host's attribute at once, and each move of an id by the next focus.
 */
export class HostDescription {
  private bridge?: HostDescriptionController;
  /** The description an update already waited for. A failed load is not repeated for it, so typing
   *  into a described control does not start and await one request per keystroke. */
  private attempted?: readonly unknown[];

  /** The control that has the elements directly, with the list it reads as and its own state from before. */
  private direct?: { target: HTMLElement; list: readonly Element[]; attribute: string | null; own: readonly Element[] };

  /** Whether the host reads its description again on a focus, which {@link assign} starts. */
  private following = false;

  private stopObserving?: (() => void) | undefined;

  constructor(
    private readonly host: ReactiveControllerHost & HTMLElement & {
      ariaDescribedByElements?: readonly Element[] | null;
    },
    private readonly target: () => HTMLElement | null,
  ) {
    host.addController({
      hostConnected: () => {
        this.attempted = undefined;
        if (!this.bridge) this.stopObserving ??= observeLyraHostAttribute(host, 'aria-describedby', this.follow);
      },
      hostDisconnected: () => {
        this.unobserve();
        this.withdraw();
      },
    });
  }

  private unobserve(): void {
    this.stopObserving?.();
    this.stopObserving = undefined;
    // Nothing asks for the load again, and a removed help element must not stay in memory.
    this.attempted = undefined;
  }

  /** An update can wait for the bridge, so a control that is rendered already gets the change now. */
  private readonly follow = (): void => {
    if (this.bridge || !(this.host as { hasUpdated?: boolean }).hasUpdated) return;
    if (this.missing) this.assign();
    else this.withdraw();
  };

  /** Whether the host has a description that is not forwarded yet. */
  get missing(): boolean {
    return !this.bridge && (this.host.hasAttribute('aria-describedby') || Boolean(this.host.ariaDescribedByElements?.length));
  }

  /** The load an update has to wait for, if any: one per description and per connection. */
  pending(): Promise<void> | undefined {
    if (!this.missing) {
      this.withdraw();
      return undefined;
    }
    if (Bridge) return undefined;
    // A detached host is not observed, so a list assigned to it could outlive its description.
    if (this.host.isConnected && (this.host as { hasUpdated?: boolean }).hasUpdated) this.assign();
    const description = [this.host.getAttribute('aria-describedby'), ...(this.host.ariaDescribedByElements ?? [])];
    const { attempted } = this;
    if (!loading && attempted?.length === description.length && description.every((part, index) => part === attempted[index])) return undefined;
    this.attempted = description;
    return loadBridge();
  }

  sync(): void {
    if (!this.missing) {
      this.withdraw();
      return;
    }
    if (!this.host.isConnected) return;
    if (Bridge) {
      this.withdraw();
      // Registering with a connected, rendered host forwards the description at once.
      this.bridge = new Bridge(this.host, this.target);
      this.unobserve();
      return;
    }
    this.assign();
    // The description arrived while the update already waited for something else.
    void this.pending()?.then(() => { if (Bridge) this.sync(); });
  }

  /** Puts the describing elements before the control's own ones. */
  private assign(): void {
    this.withdraw();
    // An id can move to another element without a change of the host, so a focus reads it again,
    // before the control itself has the event. Only a host with a description listens.
    this.host.addEventListener('focus', this.follow, true);
    this.following = true;
    const target = this.target();
    const elements = described(this.host);
    const own = target ? described(target) : undefined;
    if (!target || !own || !elements?.length) return;
    const attribute = target.getAttribute('aria-describedby');
    if (!describe(target, [...new Set([...elements, ...own])])) return;
    const list = described(target) ?? own;
    // A control that kept its own list did not accept the other one.
    if (!sameElements(list, own)) this.direct = { target, list, attribute, own };
  }

  private withdraw(): void {
    // Nothing waits without a description, and its help elements must not stay in memory.
    if (this.attempted && !this.missing) this.attempted = undefined;
    if (!this.following) return;
    this.following = false;
    this.host.removeEventListener('focus', this.follow, true);
    const { direct } = this;
    this.direct = undefined;
    // An assigned list reads as an empty attribute; anything else was set since.
    if (direct?.target.getAttribute('aria-describedby') !== '' || !keepsList(direct.target, direct.list)) return;
    const { target, attribute, own } = direct;
    if (attribute === null) target.removeAttribute('aria-describedby');
    // An own list of elements reads as an empty attribute as well, and only the property restores it.
    else if (attribute !== '' || !describe(target, own)) target.setAttribute('aria-describedby', attribute);
  }

  adopted(): void {
    this.bridge?.adopted();
    this.sync();
  }
}

/** @internal Replaces the loader and forgets the loaded bridge, for tests of a failed load. */
export function __setHostDescriptionLoaderForTesting(loader: typeof importBridge | undefined): void {
  importer = loader ?? importBridge;
  Bridge = undefined;
  loading = undefined;
}
