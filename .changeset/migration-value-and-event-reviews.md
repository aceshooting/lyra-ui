---
"@aceshooting/lyra-ui": patch
---

`lyra-ui-migrate` and the migration guide report more differences from Web Awesome and Shoelace. `<wa-tag-input>`, `<wa-video-playlist>`, `<wa-mutation-observer>` and `<sl-mutation-observer>` are now reported instead of renamed: their arrays are frozen, or their change event can report an empty selection. A write of `anchor` on `<wa-popover>` is reported, because a virtual element belongs on `virtualElement`. The advice for `wa-dialog`, `wa-drawer` and `wa-lightbox` says that the detail of `lr-hide` has `reason` and no `source`.
