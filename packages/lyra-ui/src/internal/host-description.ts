import type { ReactiveControllerHost } from 'lit';
import type { HostDescriptionController } from './aria-controls.js';

let Bridge: typeof HostDescriptionController | undefined;
let loading: Promise<void> | undefined;

const importBridge = (): Promise<typeof import('./aria-controls.js')> => import('./aria-controls.js');
let importer = importBridge;

/** Loads the relationship bridge once per page; a failed load is forgotten, so it can be tried again. */
const loadBridge = (): Promise<void> => (loading ??= importer().then(
  (module) => { Bridge = module.HostDescriptionController; },
  () => { loading = undefined; },
));

/**
 * Forwards a host's `aria-describedby` to its internal control with the bridge of
 * `aria-controls.ts`, fetched by the first described host on the page. The owner returns
 * {@link pending} from `scheduleUpdate()`, so a described control never renders, opens or takes focus
 * without its description, and calls {@link sync} from `updated()` and on a reconnect.
 */
export class HostDescription {
  private bridge?: HostDescriptionController;
  /** The description an update already waited for. A failed load is not repeated for it, so typing
   *  into a described control does not start and await one request per keystroke. */
  private attempted?: string;

  constructor(
    private readonly host: ReactiveControllerHost & HTMLElement & {
      ariaDescribedByElements?: readonly Element[] | null;
    },
    private readonly target: () => HTMLElement | null,
  ) {
    host.addController({ hostConnected: () => { this.attempted = undefined; } });
  }

  /** Whether the host has a description that is not forwarded yet. */
  get missing(): boolean {
    return !this.bridge && (this.host.hasAttribute('aria-describedby') || Boolean(this.host.ariaDescribedByElements?.length));
  }

  /** The load an update has to wait for, if any: one per description and per connection. */
  pending(): Promise<void> | undefined {
    if (Bridge || !this.missing) return undefined;
    const description = this.host.getAttribute('aria-describedby') ?? '';
    if (!loading && this.attempted === description) return undefined;
    this.attempted = description;
    return loadBridge();
  }

  sync(): void {
    if (!this.host.isConnected || !this.missing) return;
    // Registering with a connected, rendered host forwards the description at once.
    if (Bridge) this.bridge = new Bridge(this.host, this.target);
    // The description arrived while the update already waited for something else.
    else void this.pending()?.then(() => { if (Bridge) this.sync(); });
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
