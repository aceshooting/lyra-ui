/** The `ref()` callbacks of the page rows, one per page and stable while that page is shown. A new callback for a page
 *  that is still shown would take its element away and give it back, which draws the page again. */
export class PdfPageRefs {
  readonly #callbacks = new Map<number, (element: Element | undefined) => void>();

  constructor(
    private readonly mount: (page: number, element: Element) => void,
    private readonly unmount: (page: number) => void,
  ) {}

  for(page: number): (element: Element | undefined) => void {
    const known = this.#callbacks.get(page);
    if (known) return known;
    const callback = (element: Element | undefined): void => {
      if (element) {
        // Moving the viewer takes the element away and gives it back to this same callback.
        this.#callbacks.set(page, callback);
        this.mount(page, element);
        return;
      }
      // After a clear the page may already have a newer callback, which must stay.
      if (this.#callbacks.get(page) === callback) this.#callbacks.delete(page);
      this.unmount(page);
    };
    this.#callbacks.set(page, callback);
    return callback;
  }

  clear(): void {
    this.#callbacks.clear();
  }
}
