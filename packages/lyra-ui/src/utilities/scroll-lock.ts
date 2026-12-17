/**
 * `lockScroll()` — a ref-counted document scroll lock, safe to acquire concurrently.
 */
export { lockScroll } from '../internal/scroll-lock.js';
