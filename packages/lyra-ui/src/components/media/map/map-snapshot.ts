import {
  getOwnDataDescriptor,
  isPlainDataRecord,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import {
  LyraMapImageExportError,
  type LyraMapImageExportOptions,
  type LyraMapImageExportErrorCode,
} from './map-image-export-error.js';
import type { MapImageExportController, MapImageExportHost, MapImageExportRequest } from './map-image-export-controller.js';
import { loadMapImageExportRuntime } from './map-feature-loader.js';
import type { LyraMapImageExportErrorDetail } from './map-types.js';
import type { MapHost, MapServices } from './map-session-context.js';

declare module './map-session-context.js' {
  interface MapServices { readonly image: MapSnapshot; }
}

type Session = Pick<MapServices, 'connection' | 'map' | 'styleGeneration' | 'drawing'
  | 'peerEvents' | 'resources' | 'view'>;

export class MapSnapshot {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  #exportController?: MapImageExportController;
  pendingExportIssue = false;

  publishExportIssue(value: boolean): void {
    const { view } = this.session;
    this.pendingExportIssue = value;
    view.scheduleAfterUpdate(() => { view.exportIssue = this.pendingExportIssue; }, 'map-export-feedback');
  }

  /** Localized feedback for a failed export, plus its frozen sanitized public event. */
  #reportExportFailure(code: LyraMapImageExportErrorCode): void {
    const { view } = this.session;
    // A rejected concurrent call is not a failed export: the admitted one is still running.
    if (code !== 'cancelled' && code !== 'busy') {
      this.publishExportIssue(true);
      view.announcements.announceAssertive(view.localize('mapExportUnavailable'));
    }
    view.emit('lr-map-export-error', Object.freeze({ code } satisfies LyraMapImageExportErrorDetail));
  }

  cancelImageExport(): void {
    this.#exportController?.cancel();
  }

  exportImage(options?: LyraMapImageExportOptions): Promise<Blob> {
    const session = this.session;
    const map = session.map, style = session.styleGeneration, connection = session.connection;
    if (!map || !this.host.isConnected) {
      if (this.host.isConnected) this.#reportExportFailure('not-ready');
      return Promise.reject(new LyraMapImageExportError('not-ready'));
    }
    let admitted: unknown, invalid = false;
    if (options !== undefined) {
      try {
        if (!isPlainDataRecord(options)) throw new TypeError('Invalid export options.');
        const keys = Reflect.ownKeys(options);
        if (keys.length > 2 || keys.some(key => key !== 'type' && key !== 'attribution')) throw new TypeError('Invalid export options.');
        const snapshot: Record<string, unknown> = {};
        for (const key of keys) {
          const descriptor = getOwnDataDescriptor(options, key);
          if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) throw new TypeError('Invalid export options.');
          snapshot[String(key)] = descriptor.value;
        }
        admitted = Object.freeze(snapshot);
      } catch { invalid = true; }
    }
    const request: MapImageExportRequest = { map, style, connection, options: admitted, invalid };
    const run = (runtime: NonNullable<typeof loadMapImageExportRuntime.loaded>): Promise<Blob> =>
      (this.#exportController ??= new runtime.MapImageExportController(this.#imageExportHost())).export(request);
    const runtime = loadMapImageExportRuntime.loaded;
    if (runtime) return run(runtime);
    return loadMapImageExportRuntime().then(run, () => {
      const current = this.host.isConnected && session.map === map && session.styleGeneration === style && session.connection === connection;
      if (current) this.#reportExportFailure('capture-failed');
      throw new LyraMapImageExportError(current ? 'capture-failed' : 'cancelled');
    });
  }

  #imageExportHost(): MapImageExportHost {
    const session = this.session;
    const { resources, drawing } = session;
    return {
      element: this.host,
      current: (map, style, connection) => this.host.isConnected && session.map === map && session.styleGeneration === style && session.connection === connection,
      generations: () => [resources.generation, drawing.epoch],
      pending: () => this.host.isUpdatePending || resources.preparingFeatures || drawing.pending,
      onRender: (map, listener) => session.peerEvents.subscribe(map, 'render', listener),
      clearFeedback: () => { this.publishExportIssue(false); },
      fail: code => { this.#reportExportFailure(code); },
    };
  }
}
