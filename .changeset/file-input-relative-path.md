---
"@aceshooting/lyra-ui": minor
---

`lr-file-input` gains `relativePathOf(file)`, which returns the `/`-separated path of a file read out of a dropped folder relative to the drop root (starting with the folder's own name, like `photos/2024/beach.jpg`), so a folder drop no longer loses the files' structure. Any other file reports its `File.webkitRelativePath` — the native `directory` picker's equivalent path — or `''` for a loose file. The `File` objects and the form value are unchanged.
