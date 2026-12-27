<!-- GENERATED from llms/utility/lr-resize-observer.md -->

# `lr-resize-observer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-resize-observer.js';` (stable alias, registers tag)
- **Class** `LyraResizeObserver`, unregistered from `@aceshooting/lyra-ui/components/utility/resize-observer/resize-observer.class.js`
- **Family** `components/utility/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 1 part, 0 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-resize-observer`

Lifecycle-managed wrapper around the native `ResizeObserver`. It observes all element children in
the default slot and emits a composed event, while adding no layout of its own.

**Properties:** `disabled: boolean = false` (reflected) and `box: 'content-box' | 'border-box' |
'device-pixel-content-box' = 'content-box'` (reflected).

**Events:** `lr-resize` with a frozen `Readonly<{ entries: readonly ResizeObserverEntry[] }>`
detail. The sequence is detached and bounded while each native observer entry retains identity.
If a target rejects observation both with the requested box and without options, the other
targets can still be observed.
Because this event bubbles and is composed, a listener on a layout ancestor can distinguish its
own resize event from an observed child's event with `event.target === event.currentTarget`.

**Slots:** default observed elements. **CSS parts:** `base`.

---
