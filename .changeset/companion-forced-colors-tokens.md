---
'@aceshooting/lyra-gen': patch
'@aceshooting/lyra-docs': patch
---

- `<lr-gen-devtools>` and generated boards read the shared size tokens and logical container queries; under forced colors the devtools buttons and tree rows outline hover and press without covering the focus ring.
- The docx editor uses a logical container query and the shared font-weight token, gives its image handles a pressed state, and outlines hovered and pressed find results, outline targets and image handles under forced colors.
- A selected `<lr-gen-devtools>` tree row shows a pressed state.
