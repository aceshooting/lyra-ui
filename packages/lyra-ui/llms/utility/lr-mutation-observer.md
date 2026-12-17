## `lr-mutation-observer`

Lifecycle-managed wrapper around the native `MutationObserver`. All element children in the default
slot are observed and their mutation records are emitted as a composed event; the wrapper itself
adds no layout.

**Properties:** `disabled: boolean = false` (reflected), `childList: boolean = false` (attribute
`child-list`; **changed in 8.0.0** from Lyra's former `true` default, so opt in explicitly when
needed; reflected), `attr: string | null = null` (reflected; `*` observes every attribute; otherwise a
space-separated filter), `attrOldValue: boolean = false` (`attr-old-value`), `charData: boolean =
false` (`char-data`), and `charDataOldValue: boolean = false` (`char-data-old-value`); all four
mapped attributes reflect. Plus `withoutSubtree: boolean = false` (attribute `without-subtree`;
observes only the slotted elements themselves, not their descendants), and programmatic
`attributeFilter: string[] = []` (neither reflects). The native subtree option defaults to true;
set `without-subtree` to observe only the slotted elements themselves. Attribute observation is
enabled by `attr`, `attr-old-value` or `attributeFilter`; `attr="*"` selects all attributes.


The browser capability is optional. A missing or throwing owner-window lookup, or an unavailable or
throwing constructor, leaves that rebuild inert rather than leaking an exception. Individual
`observe` and `disconnect` failures are contained, so later valid targets and later rebuilds can still observe.
Callbacks from a retired document are ignored after disconnect or adoption. `attributeFilter` is
snapshotted into a bounded own-data copy when configuring the observer (examining at most its first
10,000 direct data entries; assign a new array to re-snapshot); malformed or accessor-backed entries
are skipped, a valid prefix remains active, and an entirely unusable value falls back to an empty
filter. A new array with the same names does not rebuild the observer.

**Events:** `lr-mutation`; its detail and bounded readonly record sequence are frozen. Changing the observed options delivers any records already queued under the old options first.
`detail.records` and mapped `detail.mutationList` reference the same sequence, while each native
`MutationRecord` retains identity.

**Slots:** default observed elements. **CSS parts:** `base`.

---
