---
"@aceshooting/lyra-docs": patch
---

Harden the DOCX editor's document checks, downloads, focus, keyboard and localization:

- Document admission refuses SVG pictures that carry HTML elements, a root outside the SVG namespace, resource attributes such as `srcset` or `poster`, escaped CSS, or any `url()` that is not a `#fragment` of the same picture. Relationship parts are checked whatever the letter case of their path.
- `fetchDocxBytes()` and `openUrl()` refuse URLs without a host and responses whose final URL cannot be parsed, and no longer wait on a body whose cancellation hangs. `openUrl()` validates its options before it cancels the current source, and judges custom-scheme pages by the owner window's location.
- An open document with charts no longer measures its layout on every frame.
- Color, highlight, line-spacing and link panels close when another document opens or the editor disconnects. An aborted open reports no `lr-error` and emits `lr-change` with a `null` snapshot, and a lost session is reported once.
- Escape closes an open tooltip, panel, picker list or the command palette before it dismisses the discard prompt or leaves the toolbar. Alt+F10 and the Enter shortcuts of the tool fields ignore repeated, composing, modified and already handled keys.
- Opening Review with the pointer moves focus to its heading. Refused color picks no longer move focus later, closing the link panel does not take focus from where the user moved it, replacing matches from the find bar keeps focus there instead of moving it into the document, and cancelling a reply keeps focus in Review.
- Color palettes apply only from an enabled swatch, not from their padding, and reopen on the last applied color.
- Events from the editor's own controls stay inside it; events from slotted icons pass through.
- `strings` and `locale` reach every composed control, and open command palette rows follow a new catalog in the same update.
- Forced-colors mode keeps the applied color bars, the current match and matched text visible, document targets follow the motion tokens, and Replace image shows its accepted formats in one tooltip.
- Document operations accept a real `AbortSignal` from any realm and refuse signal-like objects with `invalid-option`. Plain options, arrays and image nodes from another realm are accepted.
- Search, match selection and replacement return `busy` while native input settles or a save or command runs. Edit batches publish one state change after they commit, and text composition revokes retained selections.
- Commands that use a retained selection are refused once that selection moves, but not when focus only moves to a toolbar.
- Fragment text omits deleted, moved-away and compatibility-fallback content. Body checks accept any level for the first heading.
- Image titles and descriptions store CR and CRLF as LF, so later image insertion keeps working.
- Block moves that would leave a table as the last body block are refused.
- Refused tracking changes keep the previous author, unchanged cell shading also compares the pattern, and charts read sparse indexes, multi-level categories and cell-linked titles correctly.
