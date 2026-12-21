import type { LyraToolbarAction } from "../src/internal/toolbar-actions.js";

export class ClosedToolbarProvider extends HTMLElement {
  private readonly trigger: HTMLButtonElement;
  private unavailable = false;
  readonly action: LyraToolbarAction;

  constructor() {
    super();
    const root = this.attachShadow({ mode: "closed" });
    this.trigger = document.createElement("button");
    this.trigger.textContent = "Closed action";
    root.append(this.trigger);
    const host = this;
    this.action = {
      id: "closed-action",
      get disabled() {
        return host.unavailable;
      },
      focus(options) {
        host.trigger.focus(options);
      },
      setTabIndex(tabIndex) {
        host.trigger.tabIndex = tabIndex;
      },
      matchesEventPath(path) {
        return path.includes(host.trigger);
      },
    };
  }

  getToolbarActions(): readonly LyraToolbarAction[] {
    return [this.action];
  }

  get actionTabIndex(): number {
    return this.trigger.tabIndex;
  }

  get actionFocused(): boolean {
    return (
      this.trigger.getRootNode() instanceof ShadowRoot &&
      (this.trigger.getRootNode() as ShadowRoot).activeElement === this.trigger
    );
  }

  setUnavailable(value: boolean): void {
    this.unavailable = value;
    this.dispatchEvent(
      new CustomEvent("lr-toolbar-actions-change", {
        bubbles: true,
        composed: true,
      })
    );
  }
}

/** The native control inside a composed `<lr-icon-button>`: the node that actually paints and that
 *  the toolbar leases the roving tab stop of. `[part~="...-button"]` is the icon-button HOST, which
 *  owns the part names, the accessible name and the activation API but no tab stop of its own. */
export const composedControl = (host: Element): HTMLButtonElement =>
  host.shadowRoot!.querySelector('[part~="button"]') as HTMLButtonElement;

/** `<lr-copy-button>`'s built-in trigger is likewise a composed `<lr-icon-button>`. */
export const copyControl = (copy: Element): HTMLButtonElement =>
  composedControl(copy.shadowRoot!.querySelector('[part~="base"]') as Element);
