import { html, nothing, type TemplateResult } from 'lit';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import { finiteNumber, finiteRange } from '../../../internal/numbers.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { styleMap } from '../../../internal/style-map.js';
import type { ThumbnailCue } from './video-thumbnails.js';

export interface VideoThumbnailPreviewSource {
  cues(): readonly ThumbnailCue[];
  /** The cue shown now. */
  active(): ThumbnailCue | undefined;
  /** Shows another cue, or none, with the next update. */
  activate(cue: ThumbnailCue | undefined): void;
  duration(): number;
}

interface ThumbnailGeometry {
  readonly trackLeft: number;
  readonly trackWidth: number;
  readonly boundsLeft: number;
  readonly boundsRight: number;
  readonly scale: number;
  readonly half: number;
}

/** The preview that follows the pointer along the timeline of a video. */
export class VideoThumbnailPreview {
  /** Latest scrub offset as a percentage of the timeline track; updated imperatively without
   *  re-rendering the host while the pointer stays within the same thumbnail cue. */
  private offsetPercent = 50;
  private pendingClientX?: number;
  private lastAvailable?: number;
  private geometry?: ThumbnailGeometry | undefined;
  private readonly moveFrame = new OwnedFrame(this.host);
  private readonly resizeFrame = new OwnedFrame(this.host);

  constructor(
    private readonly host: LyraElement,
    private readonly source: VideoThumbnailPreviewSource,
  ) {}

  /** Whether an update of the player has to place the preview again. */
  get active(): boolean {
    return Boolean(this.source.active()) || this.resize.active;
  }

  release(): void {
    this.moveFrame.cancel();
    this.resizeFrame.cancel();
    this.geometry = undefined;
    this.lastAvailable = undefined;
    this.pendingClientX = undefined;
    this.resize.clear();
  }

  /** Keeps the scrub preview inside the player: the timeline sits inset from the player edge,
   *  and the wrapper clips anything that overhangs it. Coalesced per frame so resize bursts do not
   *  thrash layout. */
  private readonly resize = new OwnedResizeObserver(this.host, () => {
    this.geometry = undefined;
    if (!this.resizeFrame.pending) {
      this.resizeFrame.schedule(() => this.position());
    }
  });

  private onImageLoad = (): void => {
    this.geometry = undefined;
    this.position();
  };

  private writeOffset(
    thumbnail: HTMLElement,
    geometry: ThumbnailGeometry,
  ): void {
    const { trackLeft, trackWidth, boundsLeft, boundsRight, scale, half } = geometry;
    const centre = trackLeft + (this.offsetPercent / 100) * trackWidth;
    const clamped = Math.min(Math.max(centre, boundsLeft + half), Math.max(boundsLeft + half, boundsRight - half));
    thumbnail.style.setProperty('inset-inline-start', `${(clamped - trackLeft) / scale}px`);
  }

  position = (): void => {
    const thumbnail = this.host.renderRoot.querySelector<HTMLElement>('[part="thumbnail"]');
    const timeline = this.host.renderRoot.querySelector<HTMLElement>('[part="timeline"]');
    const wrapper = this.host.renderRoot.querySelector<HTMLElement>('[part~="video-wrapper"]');
    if (!thumbnail || !timeline || !wrapper) {
      this.resize.clear();
      this.geometry = undefined;
      this.lastAvailable = undefined;
      return;
    }
    // Phase 1 (read-only): gather all box, style, and transform measurements before any style
    // mutation so positioning never triggers intermediate forced style/layout flushes.
    const view = this.host.ownerDocument.defaultView;
    if (!view) return;
    const available = wrapper.clientWidth;
    if (available <= 0) return;
    if (!this.resize.active) this.resize.observe(wrapper);
    const cueWidth = this.source.active()?.width;
    const style = view.getComputedStyle(thumbnail);
    const parsedMax = parseFloat(style.maxInlineSize);
    let cap = parsedMax;
    if (
      this.lastAvailable !== undefined &&
      available > this.lastAvailable &&
      Number.isFinite(parsedMax) &&
      parsedMax <= this.lastAvailable + 0.5
    ) {
      const tokenCap = resolveCssTokenLength(style.getPropertyValue('--lr-size-16rem').trim(), {
        host: thumbnail,
      });
      if (tokenCap !== undefined) cap = tokenCap;
    }
    const maximum = Math.min(available, finiteNumber(cap, available));
    const border =
      finiteNumber(parseFloat(style.borderInlineStartWidth), 0) +
      finiteNumber(parseFloat(style.borderInlineEndWidth), 0);
    const thumbnailScale =
      cueWidth !== undefined
        ? Math.min(1, Math.max(0, maximum - border) / cueWidth)
        : undefined;
    const width =
      thumbnailScale !== undefined && cueWidth !== undefined
        ? cueWidth * thumbnailScale + border
        : Math.min(thumbnail.offsetWidth, maximum);
    const track = timeline.getBoundingClientRect();
    const bounds = wrapper.getBoundingClientRect();
    const scale = layoutScale(timeline).x;

    // Phase 2 (write-only): apply computed custom properties and clamped inline offset together.
    const availableCss = `${available}px`;
    if (this.lastAvailable !== available) {
      thumbnail.style.setProperty('--_lr-video-thumbnail-available-inline-size', availableCss);
      this.lastAvailable = available;
    }
    if (thumbnailScale !== undefined) {
      const scaleCss = String(thumbnailScale);
      if (thumbnail.style.getPropertyValue('--_lr-video-thumbnail-scale') !== scaleCss) {
        thumbnail.style.setProperty('--_lr-video-thumbnail-scale', scaleCss);
      }
    }
    if (width <= 0 || track.width <= 0) return;
    // Rects are visual pixels and offsetWidth/inset are layout pixels: clamp in visual pixels,
    // then divide the offset by the ancestor scale before writing it.
    const geometry = {
      trackLeft: track.left,
      trackWidth: track.width,
      boundsLeft: bounds.left,
      boundsRight: bounds.right,
      scale,
      half: (width * scale) / 2,
    };
    this.geometry = geometry;
    this.writeOffset(thumbnail, geometry);
  };

  readonly onPointerMove = (event: PointerEvent): void => {
    // Without thumbnails or a valid duration nothing follows the pointer: skip the layout read
    // and the render.
    if (this.source.cues().length === 0 || this.source.duration() <= 0) {
      this.moveFrame.cancel();
      this.pendingClientX = undefined;
      if (this.source.active()) {
        this.geometry = undefined;
        this.source.activate(undefined);
      }
      return;
    }
    this.pendingClientX = event.clientX;
    // Entering thumbnail preview resolves immediately so the preview cue renders in the current
    // update; continuous pointer movement while a preview is open coalesces per animation frame.
    if (!this.source.active()) {
      this.moveFrame.cancel();
      this.applyPointerMove();
      return;
    }
    if (!this.moveFrame.pending) {
      this.moveFrame.schedule(() => this.applyPointerMove());
    }
  };

  private applyPointerMove(): void {
    const clientX = this.pendingClientX;
    this.pendingClientX = undefined;
    if (clientX === undefined || this.source.cues().length === 0 || this.source.duration() <= 0) {
      if (this.source.active()) {
        this.geometry = undefined;
        this.source.activate(undefined);
      }
      return;
    }
    const timeline = this.host.renderRoot.querySelector<HTMLElement>('[part="timeline"]');
    if (!timeline) return;
    const cached = this.geometry;
    const { left: trackLeft, width: trackWidth } = timeline.getBoundingClientRect();
    if (cached && (cached.trackLeft !== trackLeft || cached.trackWidth !== trackWidth)) {
      this.geometry = undefined;
    }
    if (trackWidth <= 0) {
      this.geometry = undefined;
      this.source.activate(undefined);
      return;
    }
    const ratio = finiteRange((clientX - trackLeft) / trackWidth, 0, 0, 1);
    const time = ratio * this.source.duration();
    const nextCue = this.source.cues().find((cue) => time >= cue.start && time < cue.end);
    this.offsetPercent = ratio * 100;
    if (nextCue !== this.source.active()) {
      this.geometry = undefined;
      this.source.activate(nextCue);
      return;
    }
    if (!nextCue) return;
    const thumbnail = this.host.renderRoot.querySelector<HTMLElement>('[part="thumbnail"]');
    if (!thumbnail) return;
    if (this.geometry) this.writeOffset(thumbnail, this.geometry);
    else this.position();
  }

  readonly onPointerLeave = (): void => {
    this.moveFrame.cancel();
    this.pendingClientX = undefined;
    this.geometry = undefined;
    this.source.activate(undefined);
  };

  render(): TemplateResult | typeof nothing {
    const cue = this.source.active();
    if (!cue) return nothing;
    const crop = cue.width !== undefined && cue.height !== undefined;
    const frameStyle = crop
      ? {
          width: `calc(${cue.width}px * var(--_lr-video-thumbnail-scale, 1))`,
          height: `calc(${cue.height}px * var(--_lr-video-thumbnail-scale, 1))`,
        }
      : {};
    const imageStyle = crop
      ? { transform: `scale(var(--_lr-video-thumbnail-scale, 1)) translate(${-cue.x!}px, ${-cue.y!}px)` }
      : {};
    return html`<div
        part="thumbnail"
        ?data-sprite=${crop}
        aria-hidden="true"
      ><div style=${styleMap(frameStyle)}><img src=${cue.src} alt="" style=${styleMap(imageStyle)} @load=${this.onImageLoad}></div></div>`;
  }
}
