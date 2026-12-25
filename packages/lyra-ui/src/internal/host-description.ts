import type { ReactiveControllerHost } from 'lit';
import type { HostDescriptionController } from './aria-controls.js';

let Bridge: typeof HostDescriptionController | undefined;
let loading: Promise<void> | undefined;

/** Loads the relationship bridge once per page; a failed load is tried again by the next update. */
const loadBridge = (): Promise<void> => (loading ??= import('./aria-controls.js').then(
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

  constructor(
    private readonly host: ReactiveControllerHost & HTMLElement & {
      ariaDescribedByElements?: readonly Element[] | null;
    },
    private readonly target: () => HTMLElement | null,
  ) {}

  /** Whether the host has a description that is not forwarded yet. */
  get missing(): boolean {
    return !this.bridge && (this.host.hasAttribute('aria-describedby') || Boolean(this.host.ariaDescribedByElements?.length));
  }

  /** The load an update has to wait for, if any. */
  pending(): Promise<void> | undefined {
    return !Bridge && this.missing ? loadBridge() : undefined;
  }

  sync(): void {
    // Registering with a connected, rendered host forwards the description at once.
    if (Bridge && this.host.isConnected && this.missing) this.bridge = new Bridge(this.host, this.target);
  }

  adopted(): void {
    this.bridge?.adopted();
    this.sync();
  }
}
