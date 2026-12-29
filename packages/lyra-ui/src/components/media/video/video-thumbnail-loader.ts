import { discardBody, readResponseText, resolveOwnerFetchTarget } from '../../../internal/resource-loader.js';
import type { ThumbnailCue } from './video-thumbnails.js';

const MAX_THUMBNAIL_BYTES = 256 * 1024;

/** Loads the timeline thumbnails of a video. Only the newest request may show its cues. */
export class VideoThumbnailLoader {
  private generation = 0;
  private abort?: AbortController;

  /** `show` receives the cues of the current source, and an empty list whenever there are none. */
  constructor(
    private readonly host: HTMLElement & { readonly thumbnails: string },
    private readonly show: (cues: ThumbnailCue[]) => void,
  ) {}

  /** Ends the current request without a result. */
  cancel(): void {
    this.generation += 1;
    this.abort?.abort();
    this.abort = undefined;
  }

  /** Drops the shown cues and loads those of the host's current `thumbnails`. */
  async load(): Promise<void> {
    this.cancel();
    const { generation, host } = this;
    this.show([]);
    const source = host.thumbnails;
    const fetchTarget = resolveOwnerFetchTarget(host, source);
    const AbortControllerCtor = fetchTarget?.view.AbortController;
    if (!fetchTarget || !AbortControllerCtor) return;
    const controller = new AbortControllerCtor();
    this.abort = controller;
    const isCurrent = (): boolean => generation === this.generation && host.isConnected
      && host.thumbnails === source && host.ownerDocument.defaultView === fetchTarget.view;
    try {
      const response = await fetchTarget.view.fetch(fetchTarget.url, { signal: controller.signal });
      if (!isCurrent() || !response.ok) {
        discardBody(response);
        return;
      }
      const text = await readResponseText(response, MAX_THUMBNAIL_BYTES);
      if (!isCurrent()) return;
      const { parseThumbnailVtt } = await import('./video-thumbnails.js');
      if (!isCurrent()) return;
      this.show(parseThumbnailVtt(text, fetchTarget.url, fetchTarget.view.URL, fetchTarget.view.location));
    } catch {
      if (isCurrent()) this.show([]);
    } finally {
      if (generation === this.generation) this.abort = undefined;
    }
  }
}
