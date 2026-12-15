import { requestThenCommit } from './request-commit.js';

/** A normalized record a proposal acts on: the caller's object plus its unambiguous id key. */
export interface ProposalSubject {
  readonly source: object;
  readonly rebindKey?: string;
}

/**
 * The current normalized record for a proposal's subject after new data arrived: the same caller
 * object, else the record with the same unambiguous id, else undefined (the subject is gone and
 * the gesture is abandoned).
 */
export function rebindSubject<I extends ProposalSubject>(items: readonly I[], previous: ProposalSubject): I | undefined {
  return items.find(item => item.source === previous.source) ??
    (previous.rebindKey ? items.find(item => item.rebindKey === previous.rebindKey) : undefined);
}

/** One cancelable change request of a time component. */
export interface ProposalRequest<D> {
  readonly host: { readonly isConnected: boolean };
  readonly detail: D;
  /** Dispatches the request: `(detail, init: { cancelable: true }) => this.emit('lr-x', detail, init)`. */
  readonly emit: (detail: D, init: { cancelable: true }) => Event;
  /** Unless prevented, keeps the proposal shown as pending and announces it. Skipped once disconnected. */
  readonly commit: () => void;
  /** A prevented request: restore the original placement and announce the cancellation. Skipped once disconnected. */
  readonly vetoed: () => void;
}

/** Emits a proposal's request through `requestThenCommit()`; returns whether it was committed. */
export function requestProposal<D>(request: ProposalRequest<D>): boolean {
  let committed = false;
  const event = requestThenCommit({
    requestDetail: request.detail,
    emitRequest: request.emit,
    commit: () => {
      if (!request.host.isConnected) return;
      committed = true;
      request.commit();
    },
  });
  if (event.defaultPrevented && request.host.isConnected) request.vetoed();
  return committed;
}
