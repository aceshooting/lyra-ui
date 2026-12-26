import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { CSS_NUMBER_SOURCE } from './css-number.js';
import { OwnedResizeObserver, readInlineSize } from './owned-observer.js';

/** Relative CSS length units whose resolved pixel width can change without resizing a container. */
type RelativeBreakpointUnit = 'rem' | 'em' | 'vw' | 'vh';

const RELATIVE_UNIT_RE = new RegExp(`^(?:${CSS_NUMBER_SOURCE})(r?em|v[wh])$`, 'i');

/** @internal Returns the relative CSS length unit of a breakpoint expression, or `undefined` when static. */
export function relativeBreakpointUnit(
  raw: number | string | undefined,
): RelativeBreakpointUnit | undefined {
  if (typeof raw !== 'string') return undefined;
  const unit = RELATIVE_UNIT_RE.exec(raw.trim())?.[1]?.toLowerCase();
  if (unit === 'rem' || unit === 'em' || unit === 'vw' || unit === 'vh') return unit;
  return undefined;
}

function createMetricProbe(ownerDocument: Document, unit: 'rem' | 'em'): HTMLSpanElement {
  const probe = ownerDocument.createElement('span');
  probe.setAttribute('aria-hidden', 'true');
  const style = probe.style;
  style.all = 'initial';
  style.display = 'block';
  style.position = 'fixed';
  style.insetBlockStart = '0';
  style.insetInlineStart = '0';
  style.blockSize = '0';
  style.overflow = 'hidden';
  style.visibility = 'hidden';
  style.pointerEvents = 'none';
  style.fontSize = 'inherit';
  style.inlineSize = unit === 'rem' ? '1rem' : '1em';
  return probe;
}

/**
 * Watches relative CSS unit changes (`rem`, `em`, `vw`, `vh`) for container-basis breakpoints so
 * root or host font-size updates and viewport resizes re-evaluate thresholds even when the host's
 * own border box does not change. Arms zero probes and zero observers when all configured values
 * are static (`px` or bare numbers).
 *
 * @internal
 */
export class RelativeBreakpointUnitObserver implements ReactiveController {
  private readonly observer: OwnedResizeObserver;
  private needRem = false;
  private needEm = false;
  private needViewport = false;
  private remProbe?: HTMLSpanElement;
  private emProbe?: HTMLSpanElement;
  private remSize?: number;
  private emSize?: number;
  private resizeView?: Window;

  constructor(
    private readonly host: ReactiveControllerHost & Element,
    private readonly onChange: () => void,
    private readonly options?: { readonly renderRoot?: () => ParentNode | null },
  ) {
    this.observer = new OwnedResizeObserver(host, (entries) => this.handleResize(entries));
    host.addController(this);
  }

  /** Reconfigures watched relative units from one or more active breakpoint expressions. */
  configure(...values: ReadonlyArray<number | string | undefined>): void {
    let needRem = false;
    let needEm = false;
    let needViewport = false;
    for (const value of values) {
      const unit = relativeBreakpointUnit(value);
      if (unit === 'rem') needRem = true;
      else if (unit === 'em') needEm = true;
      else if (unit === 'vw' || unit === 'vh') needViewport = true;
    }
    this.needRem = needRem;
    this.needEm = needEm;
    this.needViewport = needViewport;
    this.sync();
  }

  hostConnected(): void {
    this.sync();
  }

  hostDisconnected(): void {
    this.teardown();
  }

  /** Releases probes and listeners tied to a previous owner document on adoption. */
  adopted(): void {
    this.teardown();
  }

  private readonly onViewportResize = (): void => {
    if (!this.host.isConnected) return;
    this.onChange();
  };

  private handleResize(entries: ResizeObserverEntry[]): void {
    let changed = false;
    for (const entry of entries) {
      const size = readInlineSize(entry);
      if (size === undefined) continue;
      if (entry.target === this.remProbe) {
        if (this.remSize === undefined) {
          this.remSize = size;
        } else if (this.remSize !== size) {
          this.remSize = size;
          changed = true;
        }
      } else if (entry.target === this.emProbe) {
        if (this.emSize === undefined) {
          this.emSize = size;
        } else if (this.emSize !== size) {
          this.emSize = size;
          changed = true;
        }
      }
    }
    if (changed) this.onChange();
  }

  private sync(): void {
    if (!this.host.isConnected) {
      this.teardown();
      return;
    }
    const ownerDocument = this.host.ownerDocument;
    const ownerWindow = ownerDocument.defaultView;

    if (this.needViewport && ownerWindow) {
      if (this.resizeView !== ownerWindow) {
        this.resizeView?.removeEventListener('resize', this.onViewportResize);
        this.resizeView = ownerWindow;
        ownerWindow.addEventListener('resize', this.onViewportResize);
      }
    } else if (this.resizeView) {
      this.resizeView.removeEventListener('resize', this.onViewportResize);
      this.resizeView = undefined;
    }

    const remParent = this.needRem ? (ownerDocument.body ?? ownerDocument.documentElement) : null;
    const emParent = this.needEm ? (this.options?.renderRoot?.() ?? this.host.shadowRoot ?? this.host) : null;

    let probesChanged = false;
    if ((this.remProbe?.parentNode ?? null) !== remParent || (this.remProbe && this.remProbe.ownerDocument !== ownerDocument)) {
      this.remProbe?.remove();
      this.remProbe = undefined;
      this.remSize = undefined;
      if (remParent) {
        this.remProbe = createMetricProbe(ownerDocument, 'rem');
        remParent.appendChild(this.remProbe);
        const initialRem = ownerWindow
          ? Number.parseFloat(ownerWindow.getComputedStyle(ownerDocument.documentElement).fontSize)
          : Number.NaN;
        if (Number.isFinite(initialRem) && initialRem > 0) this.remSize = initialRem;
      }
      probesChanged = true;
    }
    if ((this.emProbe?.parentNode ?? null) !== emParent || (this.emProbe && this.emProbe.ownerDocument !== ownerDocument)) {
      this.emProbe?.remove();
      this.emProbe = undefined;
      this.emSize = undefined;
      if (emParent) {
        this.emProbe = createMetricProbe(ownerDocument, 'em');
        emParent.appendChild(this.emProbe);
        const initialEm = ownerWindow
          ? Number.parseFloat(ownerWindow.getComputedStyle(this.host).fontSize)
          : Number.NaN;
        if (Number.isFinite(initialEm) && initialEm > 0) this.emSize = initialEm;
      }
      probesChanged = true;
    }

    if (!this.remProbe && !this.emProbe) {
      this.observer.clear();
      return;
    }
    if (probesChanged || !this.observer.active) {
      this.observer.clear();
      if (this.remProbe) this.observer.observe(this.remProbe);
      if (this.emProbe) this.observer.observe(this.emProbe);
    }
  }

  private teardown(): void {
    this.observer.clear();
    this.remProbe?.remove();
    this.remProbe = undefined;
    this.remSize = undefined;
    this.emProbe?.remove();
    this.emProbe = undefined;
    this.emSize = undefined;
    this.resizeView?.removeEventListener('resize', this.onViewportResize);
    this.resizeView = undefined;
  }
}
