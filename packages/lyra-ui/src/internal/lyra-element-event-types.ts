// The types of `LyraElement.emit()` and of its listeners.

export interface LyraEmitOptions {
  /** Set only for events whose listener may veto an operation before it runs. */
  cancelable?: boolean | undefined;
}

export type LyraEventMap = Record<string, Event>;

/** A listener for one event of `Host`, as a function or an object. */
export type InstanceListener<Host, E> = ((this: Host, event: E) => unknown) | { handleEvent(event: E): void };

/**
 * Public event-detail view: collection paths and their containing records are recursively readonly.
 * Components may construct a mutable local value before `emit()`; listeners always receive the
 * detached, frozen runtime snapshot represented by this type.
 */
export type LyraEventDetailSnapshot<Value> = Value extends (
  ...args: never[]
) => unknown
  ? Value
  : Value extends Element | Blob | AbortSignal | Error
  ? Value
  : Value extends DOMRectReadOnly
  ? Readonly<{
      x: number;
      y: number;
      width: number;
      height: number;
      top: number;
      right: number;
      bottom: number;
      left: number;
    }>
  : Value extends ReadonlyMap<infer Key, infer Entry>
  ? ReadonlyMap<
      LyraEventDetailSnapshot<Key>,
      LyraEventDetailSnapshot<Entry>
    >
  : Value extends ReadonlySet<infer Entry>
  ? ReadonlySet<LyraEventDetailSnapshot<Entry>>
  : Value extends readonly unknown[]
  ? { readonly [Key in keyof Value]: LyraEventDetailSnapshot<Value[Key]> }
  : Value extends object
  ? { readonly [Key in keyof Value]: LyraEventDetailSnapshot<Value[Key]> }
  : Value;

/**
 * The trailing `emit()` arguments for one entry of a component's event map.
 *
 * The map entry is the single source of truth: `CustomEvent<{ id: string }>` makes `detail`
 * **required** and typed, while `CustomEvent<null>` (or an optional detail) makes it omittable.
 * The runtime normalizes an omitted detail to the platform's canonical `null`. Entries that are
 * not `CustomEvent` at all — the native re-emits some components list
 * as `input: Event` / `load: Event` — keep the permissive shape, since there is no declared detail
 * to check against.
 *
 * The tuple wrappers (`[Events[K]] extends [CustomEvent<…>]`) stop the conditional from
 * distributing over a union-typed map entry, which would otherwise turn one required `detail` into
 * a union of argument lists that no call site can satisfy.
 */
export type LyraEmitArgs<Events, K extends keyof Events & string> = [
  Events[K]
] extends [CustomEvent<infer Detail>]
  ? null extends Detail
    ? [detail?: Detail, options?: LyraEmitOptions]
    : undefined extends Detail
    ? [detail?: Detail, options?: LyraEmitOptions]
    : [detail: Detail, options?: LyraEmitOptions]
  : [detail?: unknown, options?: LyraEmitOptions];

/** The `CustomEvent` `emit()` returns for one entry of a component's event map. */
export type LyraEmittedEvent<Events, K extends keyof Events & string> = [
  Events[K]
] extends [CustomEvent<infer Detail>]
  ? CustomEvent<Detail>
  : CustomEvent<unknown>;
