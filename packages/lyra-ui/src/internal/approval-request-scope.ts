const forwarded = new WeakSet<Element>();

/**
 * Marks a nested approval surface whose decisions its owner re-emits. The surface then dispatches
 * `lr-approval-decision-request` inside the owner's shadow tree only, so no listener outside it, a
 * capturing one included, ever sees two requests for one decision. It does not report opening and
 * closing a review, which its owner has no event for.
 */
export function forwardApprovalRequests(surface: Element | undefined): void {
  if (surface) forwarded.add(surface);
}

/** Whether an owner re-emits the decisions of `surface`. */
export const approvalRequestsAreForwarded = (surface: Element): boolean => forwarded.has(surface);
