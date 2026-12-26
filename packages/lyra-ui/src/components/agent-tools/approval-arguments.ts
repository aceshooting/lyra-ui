import { html, nothing, type TemplateResult } from 'lit';
import { loadLazyChildren, trackLazyChildLoad } from '../../internal/lazy-children.js';
import { tag } from '../../internal/prefix.js';

type ApprovalArgumentsHost = HTMLElement & {
  readonly renderRoot?: ParentNode | null;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
};

/** The arguments as plain text, or `undefined` when they have no complete text form. */
function argumentsText(args: unknown): string | undefined {
  try {
    return JSON.stringify(args, function (this: Record<string, unknown>, key, value: unknown) {
      // The value itself, not what its own `toJSON()` chose to report about it.
      const raw = this[key];
      if (raw instanceof Map || raw instanceof Set) return [...raw];
      if (raw === undefined || typeof raw === 'bigint' || typeof raw === 'function' || typeof raw === 'symbol' ||
        (typeof raw === 'number' && !Number.isFinite(raw))) return String(raw);
      return raw instanceof Date ? value : raw;
    }, 2);
  } catch {
    return undefined;
  }
}

/**
 * Keeps the arguments of a proposed call visible while its approval is possible. The JSON viewer
 * registers on first use: until then approval waits, and when it cannot be loaded the arguments
 * appear as plain text. Arguments that have no text form either keep approval blocked.
 */
export class ApprovalArguments {
  /** `unknown` until the first update, so the first client render equals the server's. */
  #view: 'unknown' | 'loading' | 'viewer' | 'text' = 'unknown';
  #announced = false;
  #rendered?: () => void;

  constructor(
    private readonly host: ApprovalArgumentsHost,
    private readonly owner: string,
    private readonly message: () => string,
    private readonly announce: (message: string) => void,
  ) {}

  /** Loads the viewer the host has just rendered. Call after every update, with `active` while the
   *  arguments are on screen. */
  sync(args: unknown, active: boolean): void {
    const { host } = this;
    this.#rendered?.();
    this.#rendered = undefined;
    if (!active) return;
    const work = loadLazyChildren(this.owner, host.renderRoot);
    if (work) trackLazyChildLoad(host, work.then(() => this.#loaded()));
    // Not inside this update: Lit reports a request made while an update completes.
    if (this.#settle(work !== undefined)) queueMicrotask(() => { this.#requestRender(); });
    const blocked = this.#view === 'text' && this.blocked(args);
    if (blocked && !this.#announced) this.announce(this.message());
    this.#announced = blocked;
  }

  /** Resolves once Approve accepts input again, so the host's `updateComplete` covers it. */
  async #loaded(): Promise<void> {
    if (!this.#settle(false)) return;
    const rendered = new Promise<void>((resolve) => { this.#rendered = resolve; });
    this.#requestRender();
    await rendered;
    await this.host.renderRoot?.querySelector<HTMLElement & { updateComplete?: Promise<unknown> }>('[part="approve-button"]')?.updateComplete;
  }

  #requestRender(): void {
    this.host.requestUpdate('approvalArguments', null);
  }

  /** Records what the reviewer sees; returns whether the host has to render again for it. */
  #settle(loading: boolean): boolean {
    const viewer = this.host.renderRoot?.querySelector(tag('json-viewer'));
    const previous = this.#view;
    // A retry behind the text keeps the text: the arguments never disappear again.
    this.#view = !viewer ? 'unknown' : viewer.matches(':defined') ? 'viewer' : loading && previous !== 'text' ? 'loading' : 'text';
    const plain = (view: typeof previous): boolean => view === 'unknown' || view === 'viewer';
    return this.#view !== previous && !(plain(this.#view) && plain(previous));
  }

  /** Whether the reviewer cannot see `args` now, so approving them must not be possible. */
  blocked(args: unknown): boolean {
    return this.#view === 'loading' || (this.#view === 'text' && argumentsText(args) === undefined);
  }

  /** The plain-text form while the viewer is missing. */
  render(args: unknown, label: string): TemplateResult | typeof nothing {
    if (this.#view !== 'text') return nothing;
    const text = argumentsText(args);
    return text === undefined
      ? html`<p class="arguments-error">${this.message()}</p>`
      : html`<pre class="arguments-text" role="group" aria-label=${label}>${text}</pre>`;
  }
}
