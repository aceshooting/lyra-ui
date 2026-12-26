/**
 * Destination checks for hosts: whether a URL is reviewable, and whether a navigation target is
 * approved. A generated view is admitted only by `validateView()`, which runs every content check.
 */
export { isReviewedUrl, validateNavigationDestination } from './content-admission.js';
