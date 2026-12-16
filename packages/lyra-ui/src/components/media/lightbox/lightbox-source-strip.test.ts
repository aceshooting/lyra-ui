import { expect, waitUntil } from '@open-wc/testing';
import type { ReactiveController, ReactiveControllerHost } from 'lit';
import type { LyraSourceRecord } from '../../../data-sources.js';
import { LightboxSourceController } from './lightbox-source.js';
import type { LyraLightboxImage, LyraLightboxSource } from './lightbox-types.js';

const src = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/%3E';
const record = (index: number, caption: string): LyraSourceRecord<LyraLightboxImage> =>
  ({ key: String(index), order: index, value: { src, caption } });

describe('lightbox source: thumbnail strip binding', () => {
  let control: LightboxSourceController;
  let dispose: () => void;

  beforeEach(() => {
    const controllers = new Set<ReactiveController>();
    const host = Object.assign(document.createElement('div'), {
      addController: (value: ReactiveController) => controllers.add(value),
      removeController: (value: ReactiveController) => controllers.delete(value),
      requestUpdate: () => {}, updateComplete: Promise.resolve(true),
    }) satisfies HTMLElement & ReactiveControllerHost;
    document.body.append(host);
    control = new LightboxSourceController(host, () => {});
    dispose = () => { host.remove(); controllers.forEach(value => value.hostDisconnected?.()); };
  });
  afterEach(() => dispose());

  /** A source whose `count` runs `onRead` with the number of reads so far. */
  const counted = (caption: string, onRead: (read: number) => number): LyraLightboxSource => {
    let reads = 0;
    return { revision: 1, images: { get count() { return onRead(++reads); }, itemAt: index => record(index, caption) } };
  };
  const plain = (caption: string): LyraLightboxSource => counted(caption, () => 3);

  it('has no descriptor before the strip is requested, nor for an empty source', () => {
    control.update(plain('First'), 'en');
    expect(control.thumbnailAt(0)).to.equal(undefined);
    control.requestThumbnails(0, 3);
    expect(control.thumbnailAt(2)?.caption).to.equal('First');
    control.update(undefined, 'en');
    control.requestThumbnails(0, 3);
    expect(control.thumbnailAt(2)).to.equal(undefined);
  });

  it('keeps the current image when the source fails only as the strip binds', async () => {
    let failing = false;
    control.update(counted('First', () => failing ? -1 : 3), 'en');
    control.select(0);
    await waitUntil(() => control.state === 'ready');
    failing = true;
    control.requestThumbnails(0, 3);
    expect(control.thumbnailAt(0)).to.equal(undefined);
    expect(control.state).to.equal('ready');
    expect(control.image?.caption).to.equal('First');
    failing = false;
    control.requestThumbnails(0, 3);
    expect(control.thumbnailAt(0)?.caption).to.equal('First');
  });

  it('never shows descriptors of a source replaced while its strip was binding', () => {
    let armed = false;
    control.update(counted('Old', () => {
      if (armed) { armed = false; control.update(plain('New'), 'en'); }
      return 3;
    }), 'en');
    armed = true;
    control.requestThumbnails(0, 3);
    expect(control.thumbnailAt(0)).to.equal(undefined);
    control.requestThumbnails(0, 3);
    expect(control.thumbnailAt(0)?.caption).to.equal('New');
  });

  it('reports lost authority when the window binding replaces the source', () => {
    const obsolete = counted('Old', read => {
      if (read === 2) control.update(plain('New'), 'fr');
      return 3;
    });
    expect(control.update(obsolete, 'en')).to.equal(false);
    control.requestThumbnails(0, 1);
    expect(control.thumbnailAt(0)?.caption).to.equal('New');
  });
});
