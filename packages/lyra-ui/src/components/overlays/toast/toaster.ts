import type { LyraToast, LyraToastOptions } from './toast.class.js';
import type { LyraToastItem } from './toast-item.class.js';
import { getToastRegion } from '../../../internal/toast-region.js';
import { mapFeatureLoader } from '../../../internal/map-feature-loader-core.js';
import { defineElement, tag } from '../../../internal/prefix.js';

export type { LyraToastOptions } from './toast.class.js';

export interface ToastHandle {
  /** Resolves to the created toast item. */
  item: Promise<LyraToastItem>;
  /** Dismiss the toast early. */
  dismiss: () => void;
}

/**
 * Dynamically imports and registers `<lr-toast>`/`<lr-toast-item>` exactly once. Deferred to the
 * first actual `toast()` call so merely importing this helper (or the package root, which
 * re-exports it) never pulls the element class implementations into an eagerly loaded bundle --
 * only actually showing a toast does. Idempotent and safe to race: every caller shares the same
 * pending/settled promise.
 */
const registerToastElements = /* @__PURE__ */ mapFeatureLoader(async (): Promise<void> => {
  const [{ LyraToast }, { LyraToastItem }] = await Promise.all([import('./toast.class.js'), import('./toast-item.class.js')]);
  defineElement('toast-item', LyraToastItem);
  defineElement('toast', LyraToast);
});

/**
 * Show a toast. Ergonomic convenience over `<lr-toast>.create()` that mounts
 * and reuses a region per placement and active native-modal context — the drop-in for
 * `react-hot-toast`. Native-modal notifications are discarded when their modal closes.
 *
 * @example toast('Saved');
 * @example toast({ message: 'Deleted', variant: 'danger', action: { label: 'Undo', onClick: undo } });
 */
export function toast(input: LyraToastOptions | string): ToastHandle {
  const opts: LyraToastOptions = typeof input === 'string' ? { message: input } : input;
  // An action must remain available until the user can reach it. Callers can
  // still opt into a finite duration explicitly; the convenience API makes
  // only the omitted-duration/action combination persistent.
  const ownerDocument = opts.ownerDocument ?? document;
  const normalized: LyraToastOptions = {
    ...opts,
    ownerDocument,
    duration: opts.duration ?? (opts.action ? 0 : undefined),
    // Read now: the caller can reuse its objects while the elements register.
    action: opts.action && { label: opts.action.label, onClick: opts.action.onClick },
  };
  const item: Promise<LyraToastItem> = registerToastElements().then(() => {
    const registry = ownerDocument.defaultView?.customElements;
    if (!registry?.get(tag('toast')) || !registry.get(tag('toast-item'))) {
      throw new TypeError('Toast elements are not registered in the requested owner document.');
    }
    return getToastRegion<LyraToast>(normalized.placement, ownerDocument).create(normalized);
  });
  // Contains a fire-and-forget failure; awaiting `item` still rejects.
  item.catch(() => undefined);

  return {
    item,
    dismiss: () => {
      void item.then((el) => el.hide(), () => undefined);
    },
  };
}
