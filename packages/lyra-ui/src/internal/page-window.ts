import { OuterScroller } from './outer-scroller.js';

/** Lets the rows of a viewer follow what scrolls around it, and gives the printed pages every row. */
export class PageWindow extends OuterScroller {
  printing = false;
  private view: Window | undefined;

  constructor(private readonly host: HTMLElement & { requestUpdate(): void }) {
    super();
  }

  override follow(list: Parameters<OuterScroller['follow']>[0]): void {
    if (!this.view) {
      this.view = this.host.ownerDocument.defaultView ?? undefined;
      this.view?.addEventListener('beforeprint', this.onPrint);
      this.view?.addEventListener('afterprint', this.onPrint);
    }
    super.follow(list);
  }

  override disconnect(): void {
    super.disconnect();
    // A print in progress has taken the list away, and still has to end.
    if (this.printing && this.host.isConnected) return;
    this.view?.removeEventListener('beforeprint', this.onPrint);
    this.view?.removeEventListener('afterprint', this.onPrint);
    this.view = undefined;
    this.printing = false;
  }

  /** The browser takes the pages when `beforeprint` ends, so the rows are rendered inside it. */
  private readonly onPrint = (event: Event): void => {
    this.printing = event.type === 'beforeprint';
    this.host.requestUpdate();
    if (this.printing) (this.host as unknown as { performUpdate(): void }).performUpdate();
  };
}
