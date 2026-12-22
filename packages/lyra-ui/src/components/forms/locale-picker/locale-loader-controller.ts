import type { ReactiveControllerHost } from 'lit';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import type { LyraLocaleLoader } from '../../../internal/locale-loader.js';

export interface LocaleLoaderOptions {
  readonly host: ReactiveControllerHost & HTMLElement;
  readonly localizeMessage: (key: 'loading' | 'statusError') => string;
  readonly emitLoadError: (value: string, error: unknown) => void;
  readonly onLoadFailureChanged: (previous: string | undefined, next: string | undefined) => void;
}

/** Coordinates generation-guarded async `localeLoader` requests, retry state, and live announcements. */
export class LocaleLoaderController {
  private readonly announcements: AnnouncementSinkController;
  private _generation = 0;
  private _loadingTag?: string;
  private _loadFailureTag?: string;

  constructor(private readonly options: LocaleLoaderOptions) {
    this.announcements = new AnnouncementSinkController(options.host);
  }

  get generation(): number {
    return this._generation;
  }

  get loadingTag(): string | undefined {
    return this._loadingTag;
  }

  get loadFailureTag(): string | undefined {
    return this._loadFailureTag;
  }

  adopted(): void {
    this.announcements.adopted();
  }

  cancel(): void {
    this.announcements.releaseChannel('polite');
    this._generation += 1;
    const prevFailure = this._loadFailureTag;
    const changed = this._loadingTag !== undefined || this._loadFailureTag !== undefined;
    this._loadingTag = undefined;
    this._loadFailureTag = undefined;
    if (prevFailure !== undefined) this.options.onLoadFailureChanged(prevFailure, undefined);
    if (changed) this.options.host.requestUpdate();
  }

  run(
    tag: string,
    loader: LyraLocaleLoader,
    ownsSelection: (operation: number) => boolean,
    onSuccess: () => void,
  ): void {
    this.cancel();
    const operation = this._generation;
    this._loadingTag = tag;
    this.announcements.announcePolite(this.options.localizeMessage('loading'));
    this.options.host.requestUpdate();

    void Promise.resolve()
      .then(() => {
        if (!ownsSelection(operation)) return;
        return loader(tag);
      })
      .then(
        () => {
          if (ownsSelection(operation)) onSuccess();
        },
        (error: unknown) => {
          if (!ownsSelection(operation)) return;
          const prevFailure = this._loadFailureTag;
          this._loadingTag = undefined;
          this._loadFailureTag = tag;
          this.options.onLoadFailureChanged(prevFailure, tag);
          this.announcements.announcePolite(this.options.localizeMessage('statusError'));
          this.options.host.requestUpdate();
          this.options.emitLoadError(tag, error);
        },
      );
  }
}
