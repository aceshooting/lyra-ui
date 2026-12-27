import { getPlainNumberFormat } from './intl-cache.js';
import type { DropSessionController, DropSessionState } from './drop-session-controller.js';
import type { FileIntakeRejected, FileIntakeResult } from './file-accept.js';
export {
  DEFAULT_MAX_FILE_SIZE_BYTES,
  type FileIntakeRejected,
  type FileIntakeResult,
} from './file-accept.js';

/** Frozen `lr-files` detail; `remaining*` is the allowance left under the limit (`null` while unset). */
export interface FileIntakeDetail {
  readonly files: readonly File[];
  readonly rejected: readonly FileIntakeRejected[];
  readonly remainingFiles: number | null;
  readonly remainingTotalSize: number | null;
}

export function freezeDetail(
  { files, rejected, remainingFiles, remainingTotalSize }: FileIntakeResult,
  extra: readonly FileIntakeRejected[] = [],
): FileIntakeDetail {
  return Object.freeze({
    files: Object.freeze([...files]),
    rejected: Object.freeze([...rejected, ...extra].map((item) => Object.freeze({ ...item }))),
    remainingFiles,
    remainingTotalSize,
  });
}

/** Drops an enclosing drop target must not process a second time. */
const claimedDrops = new WeakSet<Event>();

/** Runs one drop: files, plus folder contents while `multiple`, otherwise each folder as a `'directory'`
 *  rejection. A drop an inner file target already took only ends this target's drag session. */
export function handleDrop(
  host: Element,
  session: DropSessionController,
  e: DragEvent,
  multiple: boolean,
  emit: (files: File[], rejected: FileIntakeRejected[]) => void,
): void {
  if (claimedDrops.has(e)) return session.reset();
  const drop = session.beginDrop(e);
  if (!drop) return;
  claimedDrops.add(e);
  const { token, folders, overLimit } = drop;
  const folderNames = folders.length ? new Set(folders.map((folder) => folder.name)) : undefined;
  // A dropped folder also appears in `dataTransfer.files` as an empty, typeless pseudo-file.
  const files = drop.files.filter((file) => file.type || !folderNames?.has(file.name));
  const FileCtor = host.ownerDocument.defaultView?.File ?? globalThis.File;
  const failure = (name: string, reason: 'directory' | 'read' | 'limit'): FileIntakeRejected =>
    Object.freeze({ file: new FileCtor([], name), reason });
  if (overLimit && multiple) {
    emit([], [failure(folders[0]?.name ?? '', 'limit')]);
    return;
  }
  if (folders.length && multiple) {
    void session.readFolders(folders, token).then((result) => {
      if (!session.isCurrent(token) || result.status === 'cancelled') return;
      if (result.status === 'error' || result.status === 'limit') {
        emit([], [failure(result.name, result.status === 'limit' ? 'limit' : 'read')]);
        return;
      }
      const all = [...files, ...result.files];
      if (all.length) emit(all, []);
    });
    return;
  }
  const rejectedFolders = folders.map((folder) => failure(folder.name, 'directory'));
  if (files.length || rejectedFolders.length) emit(files, rejectedFolders);
}

/** Caller-owned outcome copy with `{count}` substituted; `undefined` falls back to the localized default. */
function outcomeText(override: string | undefined, fallback: () => string, count: string): string {
  return override == null ? fallback() : override.replace(/\{count\}/g, count);
}

/** Most rejection rows rendered and announced at once; the full list stays in the `lr-files` detail. */
const MAX_RENDERED_REJECTIONS = 20;

export type FileIntakeMessageKey =
  | 'dropzoneReleaseToAdd'
  | 'dropzoneRejectedType'
  | 'fileInputRejectedType'
  | 'fileInputRejectedSize'
  | 'fileInputRejectedCount'
  | 'fileInputFolderRejected'
  | 'fileInputRejectedRead'
  | 'fileInputRejectedLimit'
  | 'fileInputRejectedMaxFiles'
  | 'fileInputRejectedMaxTotalSize'
  | 'fileInputRejectionsMore'
  | 'fileInputAccepted'
  | 'fileInputRejected';

type IntakeMessage = (key: FileIntakeMessageKey, values?: Record<string, number | string>) => string;

export function dragInstruction(state: DropSessionState, localize: IntakeMessage): string {
  if (state === 'accept') return localize('dropzoneReleaseToAdd');
  if (state === 'reject') return localize('dropzoneRejectedType');
  return '';
}

const rejectionKeys = {
  type: 'fileInputRejectedType', size: 'fileInputRejectedSize', count: 'fileInputRejectedCount',
  directory: 'fileInputFolderRejected', read: 'fileInputRejectedRead', limit: 'fileInputRejectedLimit',
  maxFiles: 'fileInputRejectedMaxFiles', maxTotalSize: 'fileInputRejectedMaxTotalSize',
} as const satisfies Record<FileIntakeRejected['reason'], FileIntakeMessageKey>;

export function rejectionMessages(rejected: readonly FileIntakeRejected[], locale: string, localize: IntakeMessage): string[] {
  const shown = rejected.slice(0, MAX_RENDERED_REJECTIONS).map(({ reason, file }) => localize(rejectionKeys[reason], { filename: file.name }));
  const hidden = rejected.length - shown.length;
  if (hidden) shown.push(localize('fileInputRejectionsMore', { count: getPlainNumberFormat(locale).format(hidden), pluralCount: hidden }));
  return shown;
}

export function selectionMessage(
  { files, rejected }: FileIntakeDetail, locale: string, localize: IntakeMessage,
  acceptedMessage?: string, rejectedMessage?: string,
): string {
  const messages: string[] = [];
  const format = getPlainNumberFormat(locale);
  if (files.length) {
    const count = format.format(files.length);
    const text = outcomeText(acceptedMessage, () => localize('fileInputAccepted', { count, pluralCount: files.length }), count);
    if (text) messages.push(text);
  }
  if (rejected.length) {
    const count = format.format(rejected.length);
    const text = outcomeText(rejectedMessage, () => localize('fileInputRejected', { count, pluralCount: rejected.length }), count);
    if (text) messages.push(text);
  }
  return messages.join(' ');
}
