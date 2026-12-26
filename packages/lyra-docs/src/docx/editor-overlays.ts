import { html, nothing, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { styleMap } from '@aceshooting/lyra-ui/utilities/style-map.js';
import { tag } from '@aceshooting/lyra-ui/utilities/prefix.js';
import { formatNumber } from '@aceshooting/lyra-ui/utilities/format.js';
import { loadDocumentControls } from './editor-controls.js';
import { internalDocxCharts, internalDocxSelectedImageElement } from './session-bridge.js';
import type { DocxChartPlacement } from './eigenpal-charts.js';
import type { DocxChartModel } from './chart-model.js';
import { captureImageToolIntent, imageResizeUnchanged } from './image-tools.js';
import type { DocxSession } from './types.js';
import { type EditorTools, toolState, settleCommand } from './editor-tools.js';
import type { EditorImages } from './editor-images.js';
import { liteChartTag } from './editor-tags.js';

const imageHandles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
type ImageHandle = typeof imageHandles[number];
interface ImageFrame { left: number; top: number; width: number; height: number }
interface ImageClip extends ImageFrame { frame: ImageFrame }
interface ChartLayer {
  clip: ImageFrame;
  charts: readonly { placement: DocxChartPlacement; frame: ImageFrame; chrome?: number; measured?: boolean }[];
}
/** Office's default series colors, so document charts look as their author saw them in Word. */
const officeSeriesColors = ['#4472C4', '#ED7D31', '#A5A5A5', '#FFC000', '#5B9BD5', '#70AD47'] as const;
interface ImageDrag {
  pointerId: number;
  handle: ImageHandle;
  x: number;
  y: number;
  start: ImageFrame;
  intent: NonNullable<ReturnType<typeof captureImageToolIntent>>;
}
const chartDatasets = new WeakMap<DocxChartModel, readonly object[]>();
function datasets(model: DocxChartModel): readonly object[] {
  const known = chartDatasets.get(model);
  if (known) return known;
  const created = model.series.map((series, index) => ({ ...series, color: officeSeriesColors[index % officeSeriesColors.length] }));
  chartDatasets.set(model, created);
  return created;
}

export class EditorOverlays {
  private readonly host = this.tools.host;
  private readonly doc = this.tools.doc;

  constructor(
    private readonly tools: EditorTools,
    private readonly images: Pick<EditorImages, 'imageDialog'>,
  ) {}

  @toolState private imageClip: ImageClip | null = null;
  @toolState private imagePreview: (ImageFrame & { widthPoints: number; heightPoints: number }) | null = null;
  imageDrag: ImageDrag | null = null;
  private imageFrameRequest = 0;
  /** The session that last requested the chart painter, so a frame never requests it twice. */
  private chartControlSession: DocxSession | null = null;
  private imageFrameObserver: ResizeObserver | null = null;
  private observedImage: HTMLElement | null = null;
  @toolState chartLayer: ChartLayer | null = null;
  private surfaceObserver: ResizeObserver | null = null;
  private observedSurface: Element | null = null;
  private observedChartDocument: Element | null = null;
  private observedChartViewport: Element | null = null;

  disconnect(): void {
    this.cancelImageDrag();
    this.host.ownerDocument?.defaultView?.cancelAnimationFrame(this.imageFrameRequest);
    this.imageFrameRequest = 0;
    this.chartControlSession = null;
    this.imageFrameObserver?.disconnect();
    this.imageFrameObserver = null;
    this.observedImage = null;
    this.imageClip = null;
    this.surfaceObserver?.disconnect();
    this.surfaceObserver = null;
    this.observedSurface = null;
    this.observedChartDocument = null;
    this.observedChartViewport = null;
    this.chartLayer = null;
  }

  private imageHandlesAvailable(): boolean {
    const snapshot = this.doc.snapshot;
    return Boolean(snapshot?.image) && snapshot?.status === 'ready' && !snapshot.readOnly && !snapshot.composing &&
      snapshot.activity === null && this.images.imageDialog === null && this.tools.available({ type: 'delete-image' });
  }

  onScroll = (): void => {
    if (this.imageClip || this.imageDrag || this.observedImage || this.doc.snapshot?.image ||
        this.chartLayer || this.observedSurface ||
        (this.doc.snapshot?.status === 'ready' && internalDocxCharts(this.doc.session).length > 0)) {
      this.scheduleImageFrame();
    }
  };

  scheduleImageFrame = (): void => {
    const view = this.host.ownerDocument.defaultView;
    if (!view || this.imageFrameRequest) return;
    this.imageFrameRequest = view.requestAnimationFrame(() => {
      this.imageFrameRequest = 0;
      this.syncImageFrame();
      this.syncCharts();
    });
  };

  /** Track the painted selected image in document-part coordinates, clipped to the visible viewport. */
  private syncImageFrame(): void {
    if (!this.host.isConnected) return;
    const image = this.imageHandlesAvailable() || this.imageDrag ? internalDocxSelectedImageElement(this.doc.session) : null;
    if (image !== this.observedImage) {
      this.imageFrameObserver?.disconnect();
      this.observedImage = image;
      const Observer = this.host.ownerDocument.defaultView?.ResizeObserver;
      if (image && Observer) {
        this.imageFrameObserver ??= new Observer(() => this.scheduleImageFrame());
        this.imageFrameObserver.observe(image);
        const documentPart = this.host.renderRoot.querySelector('[part="document"]');
        if (documentPart) this.imageFrameObserver.observe(documentPart);
      }
    }
    // Without a selected image there is nothing to measure, so the clip is read only for one.
    const next = (() => {
      const clip = image ? this.overlayClip() : null;
      if (!image || !clip) return null;
      const box = image.getBoundingClientRect();
      if (!box.width || !box.height) return null;
      const round = (value: number) => Math.round(value * 100) / 100;
      return {
        left: clip.left, top: clip.top, width: clip.width, height: clip.height,
        frame: { left: round(box.left - clip.x), top: round(box.top - clip.y), width: round(box.width), height: round(box.height) },
      };
    })();
    const previous = this.imageClip;
    if (next === previous || (next && previous && next.left === previous.left && next.top === previous.top &&
        next.width === previous.width && next.height === previous.height && next.frame.left === previous.frame.left &&
        next.frame.top === previous.frame.top && next.frame.width === previous.frame.width && next.frame.height === previous.frame.height)) return;
    this.imageClip = next;
    if (!next && this.imageDrag) this.cancelImageDrag();
  }

  /** The visible document viewport in document-part coordinates, plus its viewport-space origin. */
  private overlayClip(): (ImageFrame & { x: number; y: number }) | null {
    const documentPart = this.host.renderRoot.querySelector<HTMLElement>('[part="document"]');
    const viewport = this.doc.mount?.querySelector<HTMLElement>('[data-lr-docx-viewport]');
    if (!documentPart || !viewport) return null;
    const outer = documentPart.getBoundingClientRect(), view = viewport.getBoundingClientRect();
    const x = view.left + viewport.clientLeft, y = view.top + viewport.clientTop;
    const round = (value: number) => Math.round(value * 100) / 100;
    return { x, y, left: round(x - outer.left - documentPart.clientLeft + documentPart.scrollLeft),
      top: round(y - outer.top - documentPart.clientTop + documentPart.scrollTop), width: round(viewport.clientWidth), height: round(viewport.clientHeight) };
  }

  /** Paint supported charts over the engine's chart placeholders, following scroll, zoom and reflow. */
  private syncCharts(): void {
    if (!this.host.isConnected) return;
    const placements = this.doc.snapshot?.status === 'ready' ? internalDocxCharts(this.doc.session) : [];
    // The chart painter is requested once per session while it is undefined; only a load that just
    // defined it schedules a re-measure. A defined or failed painter never re-arms the frame loop.
    const session = this.doc.session;
    if (placements.length && session && this.chartControlSession !== session && !customElements.get(tag('lite-chart'))) {
      this.chartControlSession = session;
      void loadDocumentControls('lite-chart').then(([loaded]) => {
        if (!loaded) {
          if (this.chartControlSession === session) this.chartControlSession = null;
          return;
        }
        if (this.host.isConnected && this.doc.session === session && this.chartLayer && customElements.get(tag('lite-chart'))) this.scheduleImageFrame();
      }, () => {
        if (this.chartControlSession === session) this.chartControlSession = null;
      });
    }
    const surface = placements.length ? this.doc.mount?.querySelector('[data-lr-docx-surface]') ?? null : null;
    const documentPart = surface ? this.host.renderRoot.querySelector('[part="document"]') : null;
    const viewport = surface ? this.doc.mount?.querySelector('[data-lr-docx-viewport]') ?? null : null;
    if (surface !== this.observedSurface || documentPart !== this.observedChartDocument || viewport !== this.observedChartViewport) {
      this.surfaceObserver?.disconnect();
      this.observedSurface = surface;
      this.observedChartDocument = documentPart;
      this.observedChartViewport = viewport;
      const Observer = this.host.ownerDocument.defaultView?.ResizeObserver;
      if (surface && Observer) {
        this.surfaceObserver ??= new Observer(() => this.scheduleImageFrame());
        this.surfaceObserver.observe(surface);
        if (documentPart && documentPart !== surface) this.surfaceObserver.observe(documentPart);
        if (viewport && viewport !== surface && viewport !== documentPart) this.surfaceObserver.observe(viewport);
      }
    }
    const clip = placements.length ? this.overlayClip() : null;
    const previous = this.chartLayer;
    let next: ChartLayer | null = null;
    if (clip && this.doc.mount) {
      const painted = new Map<string, Element>();
      for (const node of this.doc.mount.querySelectorAll('[data-drawing-node-id]')) painted.set(node.getAttribute('data-drawing-node-id')!, node);
      const previousById = previous ? new Map(previous.charts.map(entry => [entry.placement.drawingId, entry])) : null;
      let rendered: Map<string, HTMLElement> | null = null;
      const renderedHost = (drawingId: string): HTMLElement | undefined => {
        if (!rendered) {
          rendered = new Map<string, HTMLElement>();
          for (const node of this.host.renderRoot.querySelectorAll<HTMLElement>('[part="chart"][data-drawing-id]')) {
            rendered.set(node.getAttribute('data-drawing-id')!, node);
          }
        }
        return rendered.get(drawingId);
      };
      const round = (value: number) => Math.round(value * 100) / 100;
      const measureChrome = (placement: DocxChartPlacement, width: number): { chrome: number; measured: boolean } => {
        const cached = previousById?.get(placement.drawingId);
        if (cached?.measured && cached.placement === placement && cached.frame.width === width) {
          return { chrome: cached.chrome!, measured: true };
        }
        const model = placement.model;
        const host = renderedHost(placement.drawingId);
        const titleHeight = model.title ? Math.ceil(host?.querySelector<HTMLElement>('.chart-title')?.getBoundingClientRect().height ?? 0) : 0;
        const legend = model.series.length > 1
          ? host?.querySelector(tag('lite-chart'))?.shadowRoot?.querySelector<HTMLElement>('[part="legend"]') ?? null : null;
        const legendBox = legend?.getBoundingClientRect().height ?? 0;
        const margin = (value: string) => { const parsed = parseFloat(value); return Number.isFinite(parsed) ? parsed : 0; };
        const legendStyle = legend && legendBox > 0 ? getComputedStyle(legend) : null;
        const legendHeight = legendBox > 0 ? Math.ceil(legendBox + margin(legendStyle!.marginTop) + margin(legendStyle!.marginBottom)) : 0;
        const measured = (!model.title || titleHeight > 0) && (model.series.length <= 1 || legendHeight > 0);
        return { chrome: (model.title ? titleHeight || 20 : 0) + (model.series.length > 1 ? legendHeight || 24 : 0), measured };
      };
      const charts = placements.flatMap(placement => {
        const box = painted.get(placement.drawingId)?.getBoundingClientRect();
        if (!box?.width || !box.height) return [];
        const width = round(box.width);
        return [{ placement, frame: { left: round(box.left - clip.x), top: round(box.top - clip.y),
          width, height: round(box.height) }, ...measureChrome(placement, width) }];
      });
      if (charts.length) next = { clip: { left: clip.left, top: clip.top, width: clip.width, height: clip.height }, charts };
    }
    const same = (a: ImageFrame, b: ImageFrame) => a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
    if (next === previous || (next && previous && same(next.clip, previous.clip) && next.charts.length === previous.charts.length &&
        next.charts.every((chart, index) => chart.placement === previous.charts[index]!.placement &&
          chart.chrome === previous.charts[index]!.chrome && chart.measured === previous.charts[index]!.measured &&
          same(chart.frame, previous.charts[index]!.frame)))) return;
    this.chartLayer = next;
  }

  renderCharts(): TemplateResult | typeof nothing {
    const layer = this.chartLayer;
    if (!layer) return nothing;
    const px = (value: number) => `${value}px`;
    return html`<div class="overlay-layer" inert aria-hidden="true"
      style=${styleMap({ left: px(layer.clip.left), top: px(layer.clip.top), width: px(layer.clip.width), height: px(layer.clip.height) })}>
      ${layer.charts.map(({ placement: { drawingId, model }, frame, chrome }) => {
        const reserved = chrome ?? (model.title ? 20 : 0) + (model.series.length > 1 ? 24 : 0);
        return staticHtml`<div part="chart" data-chart-type=${model.type} data-drawing-id=${drawingId}
        style=${styleMap({ left: px(frame.left), top: px(frame.top), width: px(frame.width), height: px(frame.height) })}>
        ${model.title ? html`<div class="chart-title">${model.title}</div>` : nothing}
        <${liteChartTag} .strings=${this.host.strings} type=${model.type} ?stacked=${model.stacked} ?with-legend=${model.series.length > 1}
          height=${px(Math.max(32, frame.height - reserved))}
          label=${model.title || this.doc.localize('docxEditorChart')} .labels=${model.labels}
          .datasets=${datasets(model)}></${liteChartTag}>
      </div>`;
      })}
    </div>`;
  }

  private startImageDrag(event: PointerEvent, handle: ImageHandle): void {
    if (event.button !== 0 || this.imageDrag || !event.isPrimary) return;
    event.preventDefault();
    event.stopPropagation();
    const frame = this.imageClip?.frame;
    if (!frame || !this.imageHandlesAvailable()) return;
    this.doc.releaseToolbarSelection();
    const intent = captureImageToolIntent(this.doc.session);
    if (!intent) return;
    const target = event.currentTarget as HTMLElement;
    try {
      target.setPointerCapture?.(event.pointerId);
    } catch {
      intent.release();
      return;
    }
    this.imageDrag = { pointerId: event.pointerId, handle, x: event.clientX, y: event.clientY, start: { ...frame }, intent };
    this.imagePreview = { ...frame, ...intent.image };
  }

  private moveImageDrag(event: PointerEvent): void {
    const drag = this.imageDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.preventDefault();
    if (!drag.intent.valid(this.doc.session)) { this.cancelImageDrag(); return; }
    const { start, handle, intent } = drag;
    if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY) || start.width <= 0 || start.height <= 0) return;
    const scaleX = intent.image.widthPoints / start.width, scaleY = intent.image.heightPoints / start.height;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    const east = handle.includes('e'), west = handle.includes('w'), south = handle.includes('s'), north = handle.includes('n');
    let width = start.width + (east ? dx : west ? -dx : 0);
    let height = start.height + (south ? dy : north ? -dy : 0);
    // Corners keep the picture's proportions like word processors do; Shift inverts that choice.
    if ((handle.length === 2) !== event.shiftKey) {
      const ratio = start.height / start.width;
      if (handle === 'n' || handle === 's') width = height / ratio;
      else if (handle === 'e' || handle === 'w') height = width * ratio;
      else if (Math.abs(width / start.width - 1) >= Math.abs(height / start.height - 1)) height = width * ratio;
      else width = height / ratio;
      const minWidth = Math.max(1 / scaleX, 1 / scaleY / ratio);
      const maxWidth = Math.min(1440 / scaleX, 1440 / scaleY / ratio);
      if (minWidth <= maxWidth) {
        width = Math.min(Math.max(width, minWidth), maxWidth);
        height = width * ratio;
      } else {
        width = Math.min(Math.max(width, 1 / scaleX), 1440 / scaleX);
        height = Math.min(Math.max(height, 1 / scaleY), 1440 / scaleY);
      }
    } else {
      width = Math.min(Math.max(width, 1 / scaleX), 1440 / scaleX);
      height = Math.min(Math.max(height, 1 / scaleY), 1440 / scaleY);
    }
    const points = (value: number) => Math.min(1440, Math.max(1, Math.round(value * 100) / 100));
    this.imagePreview = {
      left: west ? start.left + start.width - width : start.left, top: north ? start.top + start.height - height : start.top,
      width, height, widthPoints: points(width * scaleX), heightPoints: points(height * scaleY),
    };
  }

  private async endImageDrag(event: PointerEvent): Promise<void> {
    const drag = this.imageDrag, preview = this.imagePreview;
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.preventDefault();
    this.imageDrag = null;
    this.imagePreview = null;
    if (!preview) { drag.intent.release(); return; }
    const action = { type: 'resize-image', widthPoints: preview.widthPoints, heightPoints: preview.heightPoints } as const;
    if (imageResizeUnchanged(action, drag.intent.image)) { drag.intent.release(); return; }
    const session = this.doc.session, sequence = this.doc.sourceReadSequence;
    const result = await settleCommand(() => drag.intent.execute(session, action));
    if (!this.doc.commandOwnerCurrent(session, sequence)) return;
    this.doc.syncSession();
    if (!this.doc.commandOwnerCurrent(session, sequence)) return;
    if (result.ok) {
      this.doc.clearEditError();
      if (this.host.isConnected && this.doc.session === session) this.host.focusEditor();
    } else this.doc.reportEditRefusal(result.code);
  }

  cancelImageDrag(): void {
    const drag = this.imageDrag;
    this.imageDrag = null;
    this.imagePreview = null;
    drag?.intent.release();
  }

  renderImageHandles(): TemplateResult | typeof nothing {
    const clip = this.imageClip;
    if (!clip) return nothing;
    const box = this.imagePreview ?? clip.frame;
    const px = (value: number) => `${value}px`;
    const preview = this.imagePreview;
    const dimension = (value: number) => formatNumber(value, this.doc.effectiveLocale, { maximumFractionDigits: 1 });
    return html`<div class="image-layer" style=${styleMap({ left: px(clip.left), top: px(clip.top), width: px(clip.width), height: px(clip.height) })}>
      <div part="image-frame" data-dragging=${preview ? 'true' : 'false'}
        style=${styleMap({ left: px(box.left), top: px(box.top), width: px(box.width), height: px(box.height) })}>
        ${imageHandles.map(handle => html`<span part="image-handle" data-handle=${handle} aria-hidden="true"
          @pointerdown=${(event: PointerEvent) => this.startImageDrag(event, handle)}
          @pointermove=${(event: PointerEvent) => this.moveImageDrag(event)}
          @pointerup=${(event: PointerEvent) => this.endImageDrag(event)}
          @pointercancel=${() => this.cancelImageDrag()}
          @lostpointercapture=${() => { if (this.imageDrag) this.cancelImageDrag(); }}></span>`)}
        ${preview ? html`<span part="image-size" aria-hidden="true">${this.doc.localize('docxEditorImageDimensions', undefined,
          { width: dimension(preview.widthPoints), height: dimension(preview.heightPoints) })}</span>` : nothing}
      </div>
    </div>`;
  }
}
