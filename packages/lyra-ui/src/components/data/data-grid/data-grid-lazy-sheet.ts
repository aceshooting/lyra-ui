import { isServer } from 'lit';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import type { LyraElement } from '../../../internal/lyra-element.js';

/** A style sheet that grids share and load once per page, when a grid first needs it. */
export interface GridSheetSource {
  css?: string;
  readonly load: () => Promise<string>;
}

/** Sheets of the optional controls around the grid body. */
export const GRID_CONTROL_SHEETS: Readonly<Record<'pager' | 'toolbar', GridSheetSource>> = {
  pager: { load: () => import('./data-grid-pager.styles.js').then((mod) => mod.dataGridPagerStyles.cssText) },
  toolbar: { load: () => import('./data-grid-toolbar.styles.js').then((mod) => mod.dataGridToolbarStyles.cssText) },
};

/**
 * One grid's use of a lazily loaded sheet. A control waits for its sheet before it first appears,
 * except where the server already rendered it (the hydrating update must match that markup). When
 * the import fails the control appears unstyled, and later updates try the import again.
 */
export class DataGridLazySheet {
  #shown = false;
  pending?: Promise<void>;

  constructor(
    private readonly host: LyraElement,
    private readonly source: GridSheetSource,
    private readonly needed: () => boolean,
    private readonly requestRender: () => void,
  ) {}

  /** Whether the control may render. Once true it stays true, so a rendered control never vanishes. */
  get ready(): boolean {
    if (isServer || this.source.css !== undefined || (this.host.hydratingServerShadow === true && !this.host.hasUpdated)) {
      this.#shown = true;
    }
    return this.#shown;
  }

  adopt(): void {
    if (this.source.css !== undefined && this.host.shadowRoot && this.needed()) {
      adoptStyles(this.host.shadowRoot, this.source.css);
    }
  }

  /** Adopts the sheet, or starts loading it when the control is needed. */
  ensure(): void {
    if (!this.needed() || !this.host.isConnected) return;
    if (this.source.css !== undefined) {
      this.adopt();
      return;
    }
    if (this.pending) return;
    const settled = (): void => {
      this.adopt();
      if (this.#shown) return;
      this.#shown = true;
      if (this.host.isConnected && this.needed()) this.requestRender();
    };
    const load: Promise<void> = this.source.load()
      .then((css) => { this.source.css = css; })
      .then(settled, settled)
      .finally(() => {
        if (this.pending === load) this.pending = undefined;
      });
    this.pending = load;
  }
}
